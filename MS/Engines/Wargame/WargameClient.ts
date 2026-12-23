// WargameClient.ts -- talks to the wargame service (GeoCore `wargame`, contract 1). Every call is shaped like
// RoadNetworkEngine._esri: an AbortController and a timeout, never throws, returns { ok, data } or
// { ok: false, reason, error }. The key, when set, goes in X-API-Key. Availability changes are announced as a
// `wargame:status` event on document. The run stream is read over fetch (so the key can ride in a header) and
// falls back to polling by itself when no event arrives within streamWaitMs.

import type { Actual, ActualIn, Batch, BatchRequest, BranchRequest, Calibration, CompareResult, EndEvent, FindingDetail, FindingSet, GameEntry, GameInject, GameOrders, GameOverrule, GameRecord, GameRequest, GameStatus, Info, Picture, RunListItem, RunOptions, RunState, RunStatus, RunTracks, Scenario, StageEvent, ValidateResult, WhoAmI } from './WargameContract';

export const WARGAME_STATUS_EVENT = 'wargame:status';

export type WgAvailability = 'unknown' | 'available' | 'unavailable';
export type WgReason = 'timeout' | 'network' | 'unavailable' | 'bad-request' | 'auth' | 'not-found' | 'conflict' | 'server' | 'parse';
export type WgResult<T> = { ok: true; data: T; status: number } | { ok: false; reason: WgReason; error: string; status?: number; details?: string[] };

export interface ClientConfig {
  /** Base address: "/wargame" through the dev proxy, or "http://host:8748/wargame". */
  serverUrl: string;
  apiKey: string;
  timeoutMs: number;
  pollMs: number;
  streamWaitMs: number;
}

export interface WatchHandlers {
  onStage?: (e: StageEvent) => void;
  onFindings?: (set: FindingSet) => void;
  onStatus?: (s: RunStatus) => void;
  onEnd?: (e: EndEvent) => void;
  /** 'stream' while the event stream carries the run, 'poll' after the fallback took over. */
  onMode?: (m: 'stream' | 'poll') => void;
}

const TERMINAL = new Set(['done', 'failed', 'cancelled']);
/** 7 Dec 2026: three of the service's keep-alive comments (api.Config.KeepAlive, 15 s by default). */
const STREAM_SILENT_MS = 45000;

export class WargameClient {
  private _cfg: ClientConfig;
  private _avail: WgAvailability = 'unknown';

  constructor(cfg: ClientConfig) {
    this._cfg = { ...cfg };
  }

  setConfig(cfg: Partial<ClientConfig>): void {
    this._cfg = { ...this._cfg, ...cfg };
  }

  get availability(): WgAvailability {
    return this._avail;
  }

  get serverUrl(): string {
    return this._cfg.serverUrl;
  }

  private _url(path: string): string {
    return `${String(this._cfg.serverUrl || '/wargame').replace(/\/+$/, '')}/v1${path}`;
  }

  private _headers(json: boolean): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (json) h['Content-Type'] = 'application/json';
    if (this._cfg.apiKey) h['X-API-Key'] = this._cfg.apiKey;
    return h;
  }

  private _setAvail(state: WgAvailability, info: Info | null = null, reason = ''): void {
    if (state === this._avail && state !== 'available') return;
    const changed = state !== this._avail;
    this._avail = state;
    if (!changed) return;
    try {
      document.dispatchEvent(new CustomEvent(WARGAME_STATUS_EVENT, { detail: { state, info, reason }, bubbles: true }));
    } catch { /* no document (Node) */ }
  }

  /** One request. Never throws. */
  private async _req<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<WgResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, this._cfg.timeoutMs || 15000));
    let resp: Response;
    try {
      resp = await fetch(this._url(path), {
        method,
        signal: controller.signal,
        headers: this._headers(body !== undefined),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e: any) {
      clearTimeout(timer);
      this._setAvail('unavailable', null, e?.name === 'AbortError' ? 'timeout' : 'network');
      if (e?.name === 'AbortError') return { ok: false, reason: 'timeout', error: `No answer within ${this._cfg.timeoutMs} ms` };
      return { ok: false, reason: 'network', error: 'The wargame service could not be reached' };
    }
    clearTimeout(timer);
    let data: any = null;
    try {
      data = await resp.json();
    } catch {
      if (resp.ok) return { ok: false, reason: 'parse', error: 'The answer was not JSON', status: resp.status };
    }
    // a proxy with the service down (Vite's answers 500, others 502 / 503 / 504) sends no error of the service's shape
    if (resp.status >= 500 && !data?.error) {
      this._setAvail('unavailable', null, `HTTP ${resp.status}`);
      return { ok: false, reason: 'unavailable', error: 'The wargame service is not answering', status: resp.status };
    }
    if (!resp.ok) {
      const msg = String(data?.error?.message || `HTTP ${resp.status}`);
      const details = Array.isArray(data?.error?.details) ? data.error.details.map(String) : undefined;
      const reason: WgReason = resp.status === 400 ? 'bad-request' : resp.status === 401 || resp.status === 403 ? 'auth'
        : resp.status === 404 ? 'not-found' : resp.status === 409 ? 'conflict' : resp.status === 503 ? 'unavailable' : 'server';
      if (reason !== 'not-found' && reason !== 'bad-request' && reason !== 'conflict') this._setAvail(reason === 'auth' ? 'available' : 'unavailable', null, msg);
      return { ok: false, reason, error: msg, status: resp.status, details };
    }
    return { ok: true, data: data as T, status: resp.status };
  }

  /** The service's info; also sets availability. */
  async info(): Promise<WgResult<Info>> {
    const r = await this._req<Info>('GET', '/info');
    if (r.ok) this._setAvail('available', r.data);
    return r;
  }

  validate(sc: Scenario): Promise<WgResult<ValidateResult>> {
    return this._req<ValidateResult>('POST', '/scenarios/validate', sc);
  }

  start(sc: Scenario, options: RunOptions): Promise<WgResult<{ run: string; status: string }>> {
    return this._req('POST', '/runs', { scenario: sc, options });
  }

  list(): Promise<WgResult<{ runs: RunListItem[] }>> {
    return this._req('GET', '/runs');
  }

  status(id: string): Promise<WgResult<RunStatus>> {
    return this._req<RunStatus>('GET', `/runs/${encodeURIComponent(id)}`);
  }

  findings(id: string): Promise<WgResult<FindingSet>> {
    return this._req<FindingSet>('GET', `/runs/${encodeURIComponent(id)}/findings`);
  }

  /** One finding in full, with its sample runs (phase 2). */
  finding(id: string, fid: string): Promise<WgResult<FindingDetail>> {
    return this._req<FindingDetail>('GET', `/runs/${encodeURIComponent(id)}/findings/${encodeURIComponent(fid)}`);
  }

  /** The picture at a clock time, hours from H (phase 2): bands, units, the battle clock's lanes. */
  state(id: string, h: number): Promise<WgResult<RunState>> {
    return this._req<RunState>('GET', `/runs/${encodeURIComponent(id)}/state?h=${encodeURIComponent(String(Math.round(h * 1000) / 1000))}`);
  }

  /** 4 Dec 2026: each unit's way over the run's window (GET tracks), for the map and Play. */
  tracks(id: string): Promise<WgResult<RunTracks>> {
    return this._req<RunTracks>('GET', `/runs/${encodeURIComponent(id)}/tracks`);
  }

  /**
   * Phase 5: the courses of held runs side by side. weights (0 to 3 per measure id) only when the user set them: the
   * service never proposes any, and gives no ranking without them.
   */
  compare(runs: string[], weights?: Record<string, number> | null, rankUnchecked = false): Promise<WgResult<CompareResult>> {
    const body: { runs: string[]; weights?: Record<string, number>; rankUnchecked?: boolean } = { runs };
    if (weights && Object.keys(weights).length) body.weights = weights;
    // 4 Dec 2026: a course no gate checked is ranked only when the user asks
    if (rankUnchecked) body.rankUnchecked = true;
    return this._req<CompareResult>('POST', '/compare', body);
  }

  /**
   * 4 Dec 2026: a new run of a finished run's recorded scenario, seed, models and course over the runs its findings
   * rest on, so its runs are held again after the service restarted (the picture, the sample runs, Compare). Refused
   * (conflict, with the reason in details) when the data changed since, for a branch or a game's truth.
   */
  replay(id: string): Promise<WgResult<{ run: string; status: string; replayOf: string }>> {
    return this._req('POST', `/runs/${encodeURIComponent(id)}/replay`);
  }

  /**
   * Phase 7: a new run from a clock time of a run that has ended, with a new report, orders or a lever's change. The
   * answer names the branch; follow it like any run.
   */
  branch(id: string, req: BranchRequest): Promise<WgResult<{ run: string; status: string; parent: string }>> {
    return this._req('POST', `/runs/${encodeURIComponent(id)}/branch`, req);
  }

  stop(id: string): Promise<WgResult<{ run: string; status: string }>> {
    return this._req('POST', `/runs/${encodeURIComponent(id)}/stop`);
  }

  /** Cancel a queued or running run; delete a finished one. */
  cancel(id: string): Promise<WgResult<{ run: string; cancelled?: boolean; deleted?: boolean }>> {
    return this._req('DELETE', `/runs/${encodeURIComponent(id)}`);
  }

  // ── Phase 8: the caller's role and two-sided play ──

  /** The role of this key and the cell it plays (blue, red, white; "" for a role that plays none). */
  whoami(): Promise<WgResult<WhoAmI>> {
    return this._req<WhoAmI>('GET', '/whoami');
  }

  games(): Promise<WgResult<{ games: GameStatus[] }>> {
    return this._req('GET', '/games');
  }

  game(id: string): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('GET', `/games/${encodeURIComponent(id)}`);
  }

  /** White: a new game from a scenario (one course for Blue, a seed for the truth). */
  createGame(req: GameRequest): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', '/games', req);
  }

  /** A cell's picture (the service gives a cell its own only, never past the game clock); White may ask for any. */
  picture(id: string, side?: 'blue' | 'red' | 'truth', h?: number): Promise<WgResult<Picture>> {
    const q: string[] = [];
    if (side) q.push(`side=${side}`);
    if (h !== undefined && Number.isFinite(h)) q.push(`h=${encodeURIComponent(String(Math.round(h * 1000) / 1000))}`);
    return this._req<Picture>('GET', `/games/${encodeURIComponent(id)}/picture${q.length ? `?${q.join('&')}` : ''}`);
  }

  /** White's whole record (an analyst's once the game has ended). */
  record(id: string): Promise<WgResult<GameRecord>> {
    return this._req<GameRecord>('GET', `/games/${encodeURIComponent(id)}/record`);
  }

  gameOrders(id: string, req: GameOrders): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', `/games/${encodeURIComponent(id)}/orders`, req);
  }

  /** White: the game clock on to a time, or by hours (never back). */
  gameClock(id: string, req: { toH?: number; byH?: number }): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', `/games/${encodeURIComponent(id)}/clock`, req);
  }

  gameInject(id: string, req: GameInject): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', `/games/${encodeURIComponent(id)}/injects`, req);
  }

  gameOverrule(id: string, req: GameOverrule): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', `/games/${encodeURIComponent(id)}/overrules`, req);
  }

  gameEnd(id: string, why = ''): Promise<WgResult<GameStatus>> {
    return this._req<GameStatus>('POST', `/games/${encodeURIComponent(id)}/end`, { why });
  }

  // ── Phase 8, the analyst's side: batches, what happened, the calibration report ──

  /** Every combination of the values varied, each a run (planner, analyst, admin). Every variant is validated first. */
  startBatch(req: BatchRequest): Promise<WgResult<Batch>> {
    return this._req<Batch>('POST', '/batches', req);
  }

  batches(): Promise<WgResult<{ batches: Batch[] }>> {
    return this._req('GET', '/batches');
  }

  /** A batch with each variant's status and its decisions side by side. */
  batch(id: string): Promise<WgResult<Batch>> {
    return this._req<Batch>('GET', `/batches/${encodeURIComponent(id)}`);
  }

  /** What has been recorded as happening against a run's findings. */
  actuals(run: string): Promise<WgResult<{ run: string; actuals: Actual[] }>> {
    return this._req('GET', `/runs/${encodeURIComponent(run)}/actuals`);
  }

  /** Record what happened (one per finding; a later one replaces it). */
  recordActuals(run: string, actuals: ActualIn[]): Promise<WgResult<{ run: string; actuals: Actual[] }>> {
    return this._req('POST', `/runs/${encodeURIComponent(run)}/actuals`, { actuals });
  }

  /** Forecasts against results over every run this key may read; the service writes its proposals, never a doctrine file. */
  calibration(): Promise<WgResult<Calibration>> {
    return this._req<Calibration>('GET', '/calibration');
  }

  /**
   * 7 Dec 2026: how long an open stream may stay silent after its first event before polling takes over: three of the
   * service's keep-alive comments (one every 15 s by default), or streamWaitMs when that is longer.
   */
  private _silentMs(): number {
    return Math.max(STREAM_SILENT_MS, this._cfg.streamWaitMs || 0);
  }

  /**
   * Follow a game: the cell's stream (its status and entries so far, then each as it comes), and polling of the
   * status when no event comes within streamWaitMs or the stream breaks. Returns a function that stops following.
   */
  followGame(id: string, h: { onStatus?(st: GameStatus): void; onEntry?(e: GameEntry): void; onEnd?(st: GameStatus): void; onMode?(m: 'stream' | 'poll'): void }): () => void {
    let stopped = false;
    let ended = false;
    let polling = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const ctrl = new AbortController();
    const call = (f: (() => void) | undefined) => { try { f?.(); } catch (e) { console.warn('[Wargame] game handler', e); } };
    const poll = async () => {
      if (stopped || ended) return;
      const st = await this.game(id);
      if (stopped) return;
      if (st.ok) {
        call(() => h.onStatus?.(st.data));
        if (st.data.status === 'ended') { ended = true; call(() => h.onEnd?.(st.data)); return; }
      }
      pollTimer = setTimeout(poll, Math.max(500, this._cfg.pollMs || 1500));
    };
    const toPoll = () => {
      if (stopped || ended || polling) return;
      polling = true;
      ctrl.abort();
      call(() => h.onMode?.('poll'));
      void poll();
    };
    // 7 Dec 2026: the first event must come within streamWaitMs; after it, any bytes (keep-alives included) within
    // the silence limit, else the stream is taken as dead and polling carries on
    let wait = setTimeout(toPoll, Math.max(500, this._cfg.streamWaitMs || 5000));
    let gotEvent = false;
    const rearm = () => { clearTimeout(wait); wait = setTimeout(toPoll, this._silentMs()); };
    void (async () => {
      let resp: Response;
      try {
        resp = await fetch(this._url(`/games/${encodeURIComponent(id)}/events`), { headers: { ...this._headers(false), Accept: 'text/event-stream' }, signal: ctrl.signal });
      } catch {
        if (!stopped) toPoll();
        return;
      }
      if (!resp.ok || !resp.body || !/event-stream/.test(resp.headers.get('Content-Type') ?? '')) {
        if (!stopped) toPoll();
        return;
      }
      call(() => h.onMode?.('stream'));
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (gotEvent) rearm();
          buf += dec.decode(value, { stream: true });
          let cut: number;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            let event = '', data = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event: ')) event = line.slice(7).trim();
              else if (line.startsWith('data: ')) data += line.slice(6);
            }
            if (!event || !data) continue;
            if (!gotEvent) { gotEvent = true; rearm(); }
            let obj: any;
            try { obj = JSON.parse(data); } catch { continue; }
            if (event === 'status') call(() => h.onStatus?.(obj));
            else if (event === 'entry') call(() => h.onEntry?.(obj));
            else if (event === 'end') { ended = true; call(() => h.onEnd?.(obj)); return; }
          }
        }
      } catch {
        /* aborted or cut */
      }
      if (!stopped && !ended) toPoll();
    })();
    return () => {
      stopped = true;
      clearTimeout(wait);
      if (pollTimer) clearTimeout(pollTimer);
      ctrl.abort();
    };
  }

  /**
   * Follow a run: the event stream first (the current stage and findings arrive at once, then each new set), and
   * polling when no event comes within streamWaitMs or the stream breaks before the end. Returns a function that
   * stops following (the run itself goes on).
   */
  watch(id: string, h: WatchHandlers): () => void {
    let stopped = false;
    let lastRev = -1;
    let ended = false;
    let polling = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const ctrl = new AbortController();
    const findings = (set: FindingSet) => {
      if (!set || typeof set.rev !== 'number' || set.rev <= lastRev) return;
      lastRev = set.rev;
      try { h.onFindings?.(set); } catch (e) { console.warn('[Wargame] findings handler', e); }
    };
    const end = (e: EndEvent) => {
      if (ended) return;
      ended = true;
      try { h.onEnd?.(e); } catch (err) { console.warn('[Wargame] end handler', err); }
    };

    const poll = async () => {
      if (stopped || ended) return;
      const st = await this.status(id);
      if (stopped) return;
      if (st.ok) {
        try { h.onStatus?.(st.data); } catch { /* handler */ }
        if (st.data.rev > lastRev) {
          const f = await this.findings(id);
          if (!stopped && f.ok) findings(f.data);
        }
        if (TERMINAL.has(st.data.status)) {
          end({ status: st.data.status, message: st.data.message });
          return;
        }
      }
      pollTimer = setTimeout(poll, Math.max(250, this._cfg.pollMs || 1500));
    };
    const toPoll = () => {
      if (stopped || ended || polling) return;
      polling = true;
      ctrl.abort();
      try { h.onMode?.('poll'); } catch { /* handler */ }
      void poll();
    };

    // 7 Dec 2026: the first event must come within streamWaitMs; after it, any bytes (keep-alives included) within
    // the silence limit, else the stream is taken as dead and polling carries on
    let wait = setTimeout(toPoll, Math.max(500, this._cfg.streamWaitMs || 5000));
    let gotEvent = false;
    const rearm = () => { clearTimeout(wait); wait = setTimeout(toPoll, this._silentMs()); };
    void (async () => {
      let resp: Response;
      try {
        resp = await fetch(this._url(`/runs/${encodeURIComponent(id)}/events`), { headers: { ...this._headers(false), Accept: 'text/event-stream' }, signal: ctrl.signal });
      } catch {
        if (!stopped) toPoll();
        return;
      }
      if (!resp.ok || !resp.body || !/event-stream/.test(resp.headers.get('Content-Type') ?? '')) {
        if (!stopped) toPoll();
        return;
      }
      try { h.onMode?.('stream'); } catch { /* handler */ }
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (gotEvent) rearm();
          buf += dec.decode(value, { stream: true });
          let cut: number;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            let event = '', data = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event: ')) event = line.slice(7).trim();
              else if (line.startsWith('data: ')) data += line.slice(6);
            }
            if (!event || !data) continue;
            if (!gotEvent) { gotEvent = true; rearm(); }
            let obj: any;
            try { obj = JSON.parse(data); } catch { continue; }
            if (event === 'stage') { try { h.onStage?.(obj); } catch { /* handler */ } }
            else if (event === 'findings') findings(obj);
            else if (event === 'end') { end(obj); return; }
          }
        }
      } catch {
        /* aborted or cut */
      }
      if (!stopped && !ended) toPoll(); // the stream broke before the end: carry on by polling
    })();

    return () => {
      stopped = true;
      clearTimeout(wait);
      if (pollTimer) clearTimeout(pollTimer);
      ctrl.abort();
    };
  }
}
