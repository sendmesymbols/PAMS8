// Wargame.ts -- the Wargame board's engine (features.wargame, off by default; loaded lazily by SymbolEngine).
// It gathers a scenario from the plan on the map (WargameScenario), sends it to GeoCore's wargame service over HTTP
// (WargameClient), follows the run as its findings stream in, and lists them on the board (WargameBoard). It never
// turns another engine on by itself and changes nothing in the tools it reads. With the service out of reach it says
// so and nothing else in PAMS8 changes. Keys while it is on: Z opens and closes the board, Shift+Z walks its views,
// Esc closes it.

import { GroundGuideKeyNotice } from '../GroundGuide/GroundGuideKeyNotice';
import type { PlanRecord } from '../DeploymentBuilder/PlanCheck';
import { WargameBoard, type BoardState, type BoardView, type CompareView } from './WargameBoard';
import { WargameClient, type WgResult } from './WargameClient';
import type { CompareResult, FindingDetail, FindingSet, Info, LonLat, Problem, RunOptions, RunState, RunStatus, Scenario } from './WargameContract';
import { WargameMap } from './WargameMap';
import { aprcText, dataMatch, type DataMatch, type LocalVersions } from './WargameFormat';
import { buildScenario, planCentre, type Built } from './WargameScenario';
import Extent from '@arcgis/core/geometry/Extent';

export interface WargameOptions {
  /** The service: "/wargame" through the dev server's proxy, or "http://host:8748/wargame". */
  serverUrl: string;
  /** Sent as X-API-Key when set. */
  apiKey: string;
  timeoutMs: number;
  pollMs: number;
  /** Fall back to polling when no stream event arrives within this. */
  streamWaitMs: number;
  /** "auto" (until steady) or a whole number of runs from 1. */
  runs: 'auto' | number;
  /** auto's cap. */
  maxRuns: number;
  seed: number;
  /** How odds are shown ("n in 10"; the service's own unit). */
  inTimeShown: string;
  /** The service's dataset keys. */
  dataset: { bundle: string; orbat: string; doctrine: string };
  /** H, local time, when the Aprc gives none. */
  hLocal: string;
  /** D Day (YYYY-MM-DD) when the Aprc gives none; "" = none. */
  dDay: string;
  utcOffsetH: number;
  fromH: number;
  toH: number;
  ground: 'dry' | 'wet' | 'odds';
  pWet: number | null;
  visibility: 'odds' | 'clear' | 'haze' | 'fog';
  areaMarginM: number;
  /** Where PAMS8 reads its own copies, for the data-match light, and the example scenarios (index.json there). */
  local: { bundleUrl: string; orbatUrl: string; doctrineUrl: string; examplesUrl: string };
  /**
   * Phase 3: the user's own figures sent with every scenario (shown as "Your input" in every proof that uses one):
   * detect.meanTimeMin[.kind] (no book gives it), detect.nightRangeM.<kind>, detect.rangeM.<kind>, drone.<figure>.
   */
  inputs: Array<{ path: string; value: number; reason?: string }>;
}

/** One example scenario listed in the examples folder's index.json. */
export interface WargameExample { id: string; file: string; plan: string | null; name: string; kind: string; courses: number; about: string }

export const DEFAULT_WARGAME_OPTIONS: WargameOptions = {
  serverUrl: '/wargame',
  apiKey: '',
  timeoutMs: 15000,
  pollMs: 1500,
  streamWaitMs: 5000,
  runs: 'auto',
  maxRuns: 5000,
  seed: 7,
  inTimeShown: 'n in 10',
  dataset: { bundle: 'pk', orbat: 'pk', doctrine: 'pams' },
  hLocal: '05:30',
  dDay: '',
  utcOffsetH: 5,
  fromH: -6,
  toH: 24,
  ground: 'dry',
  pWet: null,
  visibility: 'odds',
  areaMarginM: 3000,
  local: { bundleUrl: '/terrain-bundle', orbatUrl: '/MS/Data/Orbat/PK', doctrineUrl: '/MS/Data', examplesUrl: '/MS/Data/Wargame/Examples' },
  inputs: [],
};

/** What the engine reads from the host; every hook may return null. */
export interface WargameHost {
  records: () => PlanRecord[];
  planCheck: () => unknown | null;
  guide: () => any | null;
  turnOnGuide: () => void;
  limits: () => unknown | null;
  /** H, D Day and the zone the Aprc holds, when it is on. */
  aprcClock: () => { hHour?: string; dDay?: string; utcOffsetH?: number } | null;
  threat: () => [number, number] | null;
  /** Place a Plan document's symbols on the map as ordinary symbols, as one undo step; returns the graphics made. */
  placePlan: (doc: unknown, label: string) => any[];
  /** Remove symbols by their ids, as one undo step. */
  removeSymbols: (ids: string[], label: string) => void;
  /** Show or hide symbols (and their labels). */
  setVisible: (graphics: any[], on: boolean) => void;
}

/** What rides in the plan file (registerPlanExtra 'wargame'): run ids and the last scenario, never findings. */
export interface WargamePlanExtra {
  runs: Array<{ run: string; name: string; createdAt: string }>;
  last: string | null;
  scenario: Scenario | null;
}

/** The doctrine files the service reads (GeoCore internal/wargame/data/doctrine Files). */
const DOCTRINE_FILES = ['MovementSpeeds.json', 'IpbDoctrine.json', 'OcokaDoctrine.json', 'PlanDoctrine.json',
  'MoveDoctrine.json', 'GunDoctrine.json', 'AdminDoctrine.json', 'WargameDoctrine.json'];

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
};

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((res) => {
    const t = setTimeout(() => res(null), ms);
    p.then((v) => { clearTimeout(t); res(v); }, () => { clearTimeout(t); res(null); });
  });
}

async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<Uint8Array | null> {
  try {
    const subtle = (globalThis as any).crypto?.subtle;
    if (!subtle) return null;
    return new Uint8Array(await subtle.digest('SHA-256', bytes));
  } catch {
    return null;
  }
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

async function fetchBytes(url: string, ms = 15000): Promise<ArrayBuffer | null> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, cache: 'no-store' });
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const parse = (b: ArrayBuffer | null): any => {
  if (!b) return null;
  try { return JSON.parse(new TextDecoder().decode(b)); } catch { return null; }
};

export default class Wargame {
  private readonly _host: WargameHost;
  private _opts: WargameOptions = structuredClone(DEFAULT_WARGAME_OPTIONS);
  private _enabled = false;
  private _client: WargameClient;
  private _board: WargameBoard;
  private _notice: GroundGuideKeyNotice | null = null;
  private _info: Info | null = null;
  private _local: LocalVersions | null = null;
  private _match: DataMatch | null = null;
  private _built: Built | null = null;
  /** The examples folder's list (null until read; [] when there is none) and the example in play, if any. */
  private _examples: WargameExample[] | null = null;
  private _exampleId: string | null = null;
  private _problems: Problem[] | null = null;
  private _runs: 'auto' | number = 'auto';
  private _run: RunStatus | null = null;
  private _set: FindingSet | null = null;
  private _mode: 'stream' | 'poll' | null = null;
  private _error: string | null = null;
  private _busy: BoardState['busy'] = '';
  private _unwatch: (() => void) | null = null;
  private _history: WargamePlanExtra['runs'] = [];
  private _lastScenario: Scenario | null = null;
  private _svcReason = '';
  private _keyBound = false;
  /** The example's plan placed on the map (ordinary symbols); its courses by pbPlanId, shown or hidden. */
  private _exGraphics: any[] = [];
  private _exShown = new Map<string, boolean>();
  private _exNames = new Map<string, string>();
  private readonly _getView: () => any;
  /** The map layer ms-wargame, the battle clock's time and its picture, and the finding opened. */
  private _map: WargameMap;
  private _mapOn = true;
  private _clockH = 0;
  private _state: RunState | null = null;
  private _stateBusy = false;
  private _stateErr: string | null = null;
  private _stateTimer: ReturnType<typeof setTimeout> | null = null;
  private _stateSeq = 0;
  private _detail: { id: string; data: FindingDetail | null; busy: boolean; error: string | null } | null = null;
  /** Phase 5: the last comparison of the run's courses, the weights the user set, and a short notice. */
  private _compare: CompareView = { data: null, busy: false, error: null, weights: {} };
  private _compareKey = '';
  private _boardNote: string | null = null;
  private _boardNoteTimer: ReturnType<typeof setTimeout> | null = null;
  private _aprcFallback: string | null = null;

  constructor(getView: () => any, host: WargameHost) {
    this._host = host;
    this._client = new WargameClient(this._clientCfg());
    this._getView = getView;
    this._map = new WargameMap(getView);
    this._board = new WargameBoard({
      gather: () => void this.gather(),
      run: () => void this.run(),
      stop: () => void this.stop(),
      cancel: () => void this.cancel(),
      close: () => this.openPanel(false),
      checkService: () => void this.checkService(),
      setRuns: (v) => { this._runs = v; this._render(); },
      viewChanged: (v) => this._onView(v),
      guideOn: () => { this._host.turnOnGuide(); this._error = null; this._render(); },
      example: (id) => { if (id) void this.useExample(id); else { this.clearExample(); void this.gather(); } },
      showCourse: (planId, on) => this.showCourse(planId, on),
      openFinding: (id) => void this.openFinding(id),
      clockH: (h) => this.setClock(h),
      toggleMap: () => { this._mapOn = !this._mapOn; this._draw(); this._render(); },
      compare: () => void this.compare(),
      setWeight: (m, w) => this.setWeight(m, w),
      copyAprc: () => void this.copyForAprc(),
    });
  }

  /**
   * Phase 5: compare the courses of the current run (POST /compare) with the weights the user set. Never proposes
   * weights; without any the comparison gives no ranking.
   */
  async compare(): Promise<CompareResult | null> {
    const id = this._run?.run;
    if (!id) {
      this._compare = { ...this._compare, data: null, error: 'No run to compare: play the courses first.' };
      this._render();
      return null;
    }
    this._compare = { ...this._compare, busy: true, error: null };
    this._render();
    const r = await this._client.compare([id], this._compare.weights);
    this._compareKey = `${id}|${this._set?.basedOn ?? 0}|${JSON.stringify(this._compare.weights)}`;
    this._compare = {
      ...this._compare, busy: false,
      data: r.ok ? r.data : this._compare.data,
      error: r.ok ? null : r.reason === 'conflict' ? 'The service no longer holds this run\'s runs (it restarted): play it again to compare.' : `Could not compare: ${r.error}`,
    };
    this._render();
    return r.ok ? r.data : null;
  }

  /** Phase 5: a measure's weight (0 to 3), or none (null); compares again. */
  setWeight(measure: string, w: number | null): void {
    const weights = { ...this._compare.weights };
    if (w == null || !Number.isFinite(w)) delete weights[measure];
    else weights[measure] = Math.max(0, Math.min(3, Math.round(w)));
    this._compare = { ...this._compare, weights };
    void this.compare();
  }

  /** Phase 5: the findings and the comparison as plain text for the Aprc, put on the clipboard; returns the text. */
  async copyForAprc(): Promise<string> {
    const text = aprcText(this._set, this._run, this._compare.data, this._built?.scenario?.clock.hLocal ?? this._opts.hLocal);
    if (!text) return '';
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // the clipboard is refused (no focus, no permission): fall back to a hidden text box
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch { /* nothing more to try */ }
    }
    // the clipboard refused it (no permission, the page not focused): the board shows the text to copy by hand
    this._aprcFallback = ok ? null : text;
    this._showNotice(ok ? `Copied for the Aprc (${text.split('\n').length} lines): paste it into the paragraph and make it your own.` : 'The clipboard refused the text: select it in the box below and copy it.');
    return text;
  }

  private _showNotice(text: string): void {
    this._boardNote = text;
    if (this._boardNoteTimer) clearTimeout(this._boardNoteTimer);
    this._boardNoteTimer = setTimeout(() => { this._boardNote = null; this._boardNoteTimer = null; this._render(); }, 5000);
    this._render();
  }

  get isEnabled(): boolean {
    return this._enabled;
  }

  get panelOpen(): boolean {
    return this._board.isOpen;
  }

  get options(): WargameOptions {
    return structuredClone(this._opts);
  }

  /** The last finding set, as the service sent it (null before a run). */
  get findings(): FindingSet | null {
    return this._set;
  }

  /** Where the last run stands. */
  get runStatus(): RunStatus | null {
    return this._run;
  }

  /** The last scenario gathered, with what is missing. */
  get gathered(): Built | null {
    return this._built;
  }

  private _clientCfg() {
    const o = this._opts;
    return { serverUrl: o.serverUrl, apiKey: o.apiKey, timeoutMs: o.timeoutMs, pollMs: o.pollMs, streamWaitMs: o.streamWaitMs };
  }

  setOptions(o: Partial<WargameOptions> | null | undefined): void {
    if (!o || typeof o !== 'object') return;
    const d = DEFAULT_WARGAME_OPTIONS;
    const next: WargameOptions = { ...this._opts, ...o, dataset: { ...this._opts.dataset, ...(o.dataset ?? {}) }, local: { ...this._opts.local, ...(o.local ?? {}) } };
    const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : def);
    next.timeoutMs = num(next.timeoutMs, d.timeoutMs, 1000, 600000);
    next.pollMs = num(next.pollMs, d.pollMs, 250, 60000);
    next.streamWaitMs = num(next.streamWaitMs, d.streamWaitMs, 500, 120000);
    next.maxRuns = Math.round(num(next.maxRuns, d.maxRuns, 1, 1e7));
    next.seed = Math.round(num(next.seed, d.seed, -9e15, 9e15));
    next.utcOffsetH = num(next.utcOffsetH, d.utcOffsetH, -12, 14);
    next.areaMarginM = num(next.areaMarginM, d.areaMarginM, 0, 50000);
    next.inputs = Array.isArray(next.inputs) ? next.inputs.filter((i) => i && typeof i.path === 'string' && /^[A-Za-z0-9_.]+$/.test(i.path) && typeof i.value === 'number' && Number.isFinite(i.value)) : [];
    const r = next.runs as unknown;
    next.runs = r === 'auto' ? 'auto' : typeof r === 'number' && r >= 1 && Number.isFinite(r) ? Math.round(r) : typeof r === 'string' && /^\d+$/.test(r) && Number(r) >= 1 ? Number(r) : 'auto';
    const urlChanged = next.serverUrl !== this._opts.serverUrl || next.apiKey !== this._opts.apiKey;
    this._opts = next;
    this._runs = next.runs;
    this._client.setConfig(this._clientCfg());
    if (urlChanged && this._enabled) void this.checkService();
    this._render();
  }

  enable(): void {
    if (this._enabled) return;
    this._enabled = true;
    if (!this._keyBound && typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKey, true);
      this._keyBound = true;
    }
    void this.checkService();
    if (this._history.length && this._history[this._history.length - 1]) void this._resume(this._history[this._history.length - 1].run);
  }

  disable(): void {
    if (!this._enabled) return;
    this._enabled = false;
    if (this._keyBound) {
      window.removeEventListener('keydown', this._onKey, true);
      this._keyBound = false;
    }
    this._unwatch?.();
    this._unwatch = null;
    this._board.close();
    this._notice?.hide();
    if (this._stateTimer) clearTimeout(this._stateTimer);
    this._stateTimer = null;
    this._map.clear();
  }

  destroy(): void {
    this.disable();
    this._board.destroy();
    this._map.destroy();
    this._notice?.destroy();
    this._notice = null;
    if (this._boardNoteTimer) clearTimeout(this._boardNoteTimer);
  }

  /** The host's view switch: the example's symbols are ordinary symbols and follow the view with the rest. */
  onViewChanged(): void {
    this._map.onViewChanged();
  }

  openPanel(open = true): void {
    if (open) {
      if (!this._enabled) return;
      this._board.open();
      this._render();
      void this.checkService(); // each opening confirms the service is there (one small GET)
      if (this._board.view === 'start') void this.listExamples();
      if (!this._built && this._board.view === 'start') void this.gather();
    } else {
      this._board.close();
    }
  }

  togglePanel(): boolean {
    this.openPanel(!this._board.isOpen);
    return this._board.isOpen;
  }

  /** Show a view (opening the board). */
  showView(v: BoardView): void {
    this.openPanel(true);
    this._board.setView(v);
  }

  private _onView(v: BoardView): void {
    this._draw();
    // phase 5: compare again when the runs behind the last comparison have changed
    if (v === 'compare' && this._run && this._compareKey !== `${this._run.run}|${this._set?.basedOn ?? 0}|${JSON.stringify(this._compare.weights)}`) void this.compare();
    if (v === 'start') void this.listExamples();
    if (v === 'start' && !this._built && this._busy === '') void this.gather();
  }

  /** The example scenarios PAMS8 ships (local.examplesUrl/index.json), read once. */
  async listExamples(): Promise<WargameExample[]> {
    if (this._examples) return this._examples;
    const idx = parse(await fetchBytes(`${this._opts.local.examplesUrl}/index.json`, 5000));
    const list: unknown[] = Array.isArray(idx?.examples) ? idx.examples : [];
    this._examples = list
      .filter((e: any) => e && typeof e.id === 'string' && typeof e.file === 'string' && /^[\w.-]+\.json$/.test(e.file))
      .map((e: any) => ({ id: e.id, file: e.file, plan: typeof e.plan === 'string' && /^[\w.-]+\.json$/.test(e.plan) ? e.plan : null, name: String(e.name ?? e.id), kind: String(e.kind ?? ''), courses: Number(e.courses) || 0, about: String(e.about ?? '') }));
    this._render();
    return this._examples;
  }

  /**
   * Play an example: its plan (a Plan document: every course a real plan with its own pbPlanId, and the En) is placed
   * on the map as ordinary symbols in one undo step, the first course shown and the others hidden (the board's "On the
   * map" chips switch them), and its scenario, built from that same plan by Gather's own code
   * (tools/wargame-test/make-examples.mjs), is what Run sends. Gather again reads the symbols as they are then.
   * "The plan on the map" or another example takes the example's symbols off again.
   */
  async useExample(id: string): Promise<Built | null> {
    if (!this._enabled) return null;
    const ex = (await this.listExamples()).find((e) => e.id === id);
    if (!ex) return null;
    const base = this._opts.local.examplesUrl;
    const [sc, planDoc] = await Promise.all([
      fetchBytes(`${base}/${ex.file}`).then(parse) as Promise<Scenario | null>,
      ex.plan ? fetchBytes(`${base}/${ex.plan}`).then(parse) : Promise.resolve(null),
    ]);
    if (!sc || !Array.isArray(sc.courses) || !Array.isArray(sc.units)) {
      this._error = `Could not read the example ${ex.file}.`;
      this._render();
      return null;
    }
    const o = this._opts.dataset;
    sc.data = { bundle: o.bundle, ...(o.orbat ? { orbat: o.orbat } : {}), ...(o.doctrine ? { doctrine: o.doctrine } : {}) };
    this.clearExample();
    const notes: string[] = [];
    if (planDoc) {
      try {
        this._exGraphics = this._host.placePlan(planDoc, `Wargame example: ${ex.name}`) ?? [];
      } catch (err) {
        console.warn('[Wargame] placing the example', err);
        this._exGraphics = [];
      }
      for (const g of this._exGraphics) if (g?.attributes) g.attributes.wargameExample = id;
      for (const c of sc.courses) if (c.planId) this._exNames.set(c.planId, `${c.id}: ${c.label}`);
      const plans = [...new Set(this._exGraphics.map((g) => String(g?.attributes?.pbPlanId ?? '')).filter(Boolean))];
      plans.forEach((p, i) => this.showCourse(p, i === 0, false));
      notes.push(this._exGraphics.length
        ? `${this._exGraphics.length} symbols placed on the map as one undo step${plans.length > 1 ? `: course ${this._exNames.get(plans[0]) ?? plans[0]} shown, the others hidden (On the map switches them)` : ''}.`
        : "The example's plan could not be placed on the map; the scenario still runs.");
    }
    this._exampleId = id;
    this._problems = null;
    this._error = null;
    const own = sc.units.filter((u) => u.side === 'own').length;
    this._built = {
      scenario: sc,
      missing: [],
      notes: [
        'An example: its units and the En are real symbols on the map (a doctrinal plan per course, or your own plan as drawn); each course is gated by Check my plan on that course, geometry only (no terrain).',
        ...notes,
        'Gather again reads what is on the map then; "The plan on the map" takes the example\'s symbols off.',
      ],
      counts: { own, en: sc.units.length - own, courses: sc.courses.length, options: sc.enOptions?.length ?? 0, gates: sc.courses.reduce((n, c) => n + (c.gates?.length ?? 0), 0) },
    };
    const ring = sc.area?.ring ?? [];
    if (ring.length >= 3) this._fit(ring);
    this._render();
    return this._built;
  }

  /** Take the example's symbols off the map (one undo step), if one is placed. */
  clearExample(): void {
    const ids = this._exGraphics.map((g) => g?.attributes?.id).filter((x) => x != null).map(String);
    this._exGraphics = [];
    this._exShown.clear();
    this._exNames.clear();
    if (ids.length) {
      try { this._host.removeSymbols(ids, 'Remove Wargame example'); } catch (err) { console.warn('[Wargame] removing the example', err); }
    }
  }

  /** Show or hide one course of the example on the map. */
  showCourse(planId: string, on: boolean, render = true): void {
    const gs = this._exGraphics.filter((g) => String(g?.attributes?.pbPlanId ?? '') === planId);
    if (!gs.length) return;
    try { this._host.setVisible(gs, on); } catch { /* the map may be gone */ }
    this._exShown.set(planId, on);
    if (render) this._render();
  }

  /** Bring the area into view above the part of the map the board covers. */
  private _fit(ring: LonLat[]): void {
    const view = this._getView();
    if (!view?.goTo) return;
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let hidden = 0;
    try {
      const r = (view.container as HTMLElement | null)?.getBoundingClientRect();
      const cover = this._board.coverPx;
      if (r && r.height > 0) hidden = Math.min(0.7, Math.max(0, cover - Math.max(0, window.innerHeight - r.bottom)) / r.height);
    } catch { hidden = 0; }
    const grow = hidden > 0 ? ((y1 - y0) * hidden) / (1 - hidden) : 0;
    try { void view.goTo(new Extent({ xmin: x0, ymin: y0 - grow, xmax: x1, ymax: y1, spatialReference: { wkid: 4326 } }))?.catch?.(() => undefined); } catch { /* the map move is a nicety */ }
  }

  private readonly _onKey = (e: KeyboardEvent): void => {
    if (!this._enabled || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    const k = e.key?.toLowerCase();
    if (k === 'z') {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.shiftKey) {
        if (!this._board.isOpen) this.openPanel(true);
        else this._board.nextView();
      } else {
        this.togglePanel();
      }
      this._keyNotice();
    } else if (e.key === 'Escape' && this._board.isOpen) {
      e.preventDefault();
      e.stopPropagation();
      this.openPanel(false);
      this._keyNotice();
    }
  };

  private _keyNotice(): void {
    try {
      this._notice ??= new GroundGuideKeyNotice({ zIndex: 2147483000 });
      const open = this._board.isOpen;
      this._notice.show({
        mode: open ? `Wargame: ${this._board.view === 'board' ? 'Board' : this._board.view === 'start' ? 'Start' : 'Finding'}` : 'Wargame board closed',
        keys: open ? [['Z', 'close the board'], ['Shift Z', 'next view'], ['Esc', 'close']] : [['Z', 'open the board'], ['Shift Z', 'open on the next view']],
      });
    } catch { /* the notice is a nicety */ }
  }

  /** Ask the service for its info and check its data against PAMS8's own copies. */
  async checkService(): Promise<boolean> {
    const r = await this._client.info();
    if (r.ok) {
      this._info = r.data;
      this._svcReason = '';
      if (!this._local) this._local = await this._localVersions();
      this._match = dataMatch(this._info, this._local, this._opts.dataset);
    } else {
      this._info = null;
      this._svcReason = r.reason === 'auth' ? 'the API key was refused' : r.reason === 'timeout' ? 'no answer in time' : '';
      this._match = null;
    }
    this._render();
    return r.ok;
  }

  /** What PAMS8 loaded itself: the bundle's built and data version, the road network stamp, the ORBAT stamp, the doctrine files. */
  private async _localVersions(): Promise<LocalVersions> {
    const L = this._opts.local;
    const out: LocalVersions = {};
    const base = (u: string) => u.replace(/\/+$/, '');
    const man = parse(await fetchBytes(`${base(L.bundleUrl)}/manifest.json`));
    if (man && typeof man === 'object') {
      out.bundle = { built: man.built, dataVersion: man.dataVersion };
      const netBytes = await fetchBytes(`${base(L.bundleUrl)}/network/network.json`);
      const net = parse(netBytes);
      if (net && typeof net.dataVersion === 'string' && net.dataVersion) out.bundle.network = net.dataVersion;
      else if (netBytes) { const h = await sha256(netBytes); if (h) out.bundle.network = hex(h).slice(0, 16); }
    }
    // the ORBAT stamp, as the service works it out: each file name, a zero byte and the file's SHA-256, in name order
    const idxBytes = await fetchBytes(`${base(L.orbatUrl)}/index.json`);
    const idx = parse(idxBytes);
    if (idx && Array.isArray(idx.files)) {
      const names = ['index.json', ...idx.files.map((f: any) => String(f?.file ?? '')), ...(idx.weapons?.file ? [String(idx.weapons.file)] : [])]
        .filter((n, i, a) => n && !/[\\/]/.test(n) && a.indexOf(n) === i).sort();
      const parts: Uint8Array[] = [];
      let whole = true;
      for (const n of names) {
        const b = n === 'index.json' ? idxBytes : await fetchBytes(`${base(L.orbatUrl)}/${n}`);
        const h = b ? await sha256(b) : null;
        if (!h) { whole = false; break; }
        parts.push(new TextEncoder().encode(n), new Uint8Array([0]), h);
      }
      const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
      let off = 0;
      for (const p of parts) { all.set(p, off); off += p.length; }
      const st = whole ? await sha256(all) : null;
      out.orbat = { version: idx.version, stamp: st ? hex(st) : undefined };
    }
    const doc: Record<string, { version?: string; stamp?: string }> = {};
    for (const n of DOCTRINE_FILES) {
      const b = await fetchBytes(`${base(L.doctrineUrl)}/${n}`);
      if (!b) continue;
      const j = parse(b);
      if (!j || typeof j !== 'object') continue; // the dev server answers unknown paths with its page
      const h = await sha256(b);
      doc[n] = { version: j.version != null ? String(j.version) : undefined, stamp: h ? hex(h) : undefined };
    }
    if (Object.keys(doc).length) out.doctrine = doc;
    return out;
  }

  /** Gather the scenario from the map: records, the last plan check, the Ground Guide's approaches, the Aprc. */
  async gather(): Promise<Built | null> {
    if (!this._enabled) return null;
    this._busy = 'gathering';
    this._exampleId = null;
    this._problems = null;
    this._render();
    try {
      const records = this._host.records() ?? [];
      const check: any = this._host.planCheck();
      let apchs: any = null;
      const guide = this._host.guide();
      const centre: LonLat | null = planCentre(records);
      if (guide?.isEnabled && centre && typeof guide.ipbApproachesAround === 'function') {
        const readFor = check?.task === 'attack' ? 'attack' : 'defence';
        apchs = await withTimeout(guide.ipbApproachesAround(centre, { readFor, extras: true }), 30000);
      }
      // phase 6: the air avenues the Ground Guide's IPB air reading holds now (Extended View on, its air reading on)
      let air: any = null;
      try { air = guide?.isEnabled && typeof guide.ipbAir === 'function' ? guide.ipbAir() : null; } catch { air = null; }
      const clock = this._host.aprcClock() ?? {};
      const o = this._opts;
      const hLocal = typeof clock.hHour === 'string' && /^\d{2}:\d{2}$/.test(clock.hHour) ? clock.hHour : o.hLocal;
      const dDay = typeof clock.dDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(clock.dDay) ? clock.dDay : o.dDay || undefined;
      const utc = typeof clock.utcOffsetH === 'number' && Number.isFinite(clock.utcOffsetH) ? clock.utcOffsetH : o.utcOffsetH;
      const bundle = this._info?.data?.bundles?.[o.dataset.bundle];
      const ds = { bundle: o.dataset.bundle, orbat: o.dataset.orbat || undefined, doctrine: o.dataset.doctrine || undefined };
      if (this._info && ds.orbat && !this._info.data.orbats?.[ds.orbat]) ds.orbat = undefined;
      if (this._info && ds.doctrine && !this._info.data.doctrine?.[ds.doctrine]) ds.doctrine = undefined;
      this._built = buildScenario({
        records,
        check,
        apchs,
        air,
        limits: this._host.limits(),
        options: {
          dataset: ds, hLocal, dDay, utcOffsetH: utc, fromH: o.fromH, toH: o.toH, ground: o.ground, pWet: o.pWet,
          visibility: o.visibility, movers: bundle?.profiles ?? null, maxAreaKm2: this._info?.limits?.maxAreaKm2 ?? null,
          areaMarginM: o.areaMarginM, inputs: o.inputs,
        },
      });
      if (clock.hHour && hLocal === clock.hHour) this._built.notes.push(`H is the Aprc's (${hLocal}).`);
      if (!this._info) this._built.notes.push('The service has not answered: the movers and the area cap are not checked yet.');
      // fresh copies of PAMS8's data for the light, in case they changed since
      this._local = null;
      if (this._info) {
        this._local = await this._localVersions();
        this._match = dataMatch(this._info, this._local, this._opts.dataset);
      }
      return this._built;
    } catch (err) {
      console.warn('[Wargame] gather', err);
      this._error = 'Could not gather the plan on the map (see the console).';
      return null;
    } finally {
      this._busy = '';
      this._render();
    }
  }

  /** Validate the gathered scenario with the service, start the run, and follow it. */
  async run(): Promise<string | null> {
    if (!this._enabled) return null;
    if (!this._built?.scenario) await this.gather();
    const sc = this._built?.scenario;
    if (!sc) { this._render(); return null; }
    this._busy = 'starting';
    this._error = null;
    this._problems = null;
    this._render();
    try {
      const v = await this._client.validate(sc);
      if (!v.ok) { this._fail(v); return null; }
      if (!v.data.valid) { this._problems = v.data.problems; return null; }
      const opts: RunOptions = { runs: this._runs, seed: this._opts.seed };
      if (this._runs === 'auto') opts.maxRuns = this._opts.maxRuns;
      const r = await this._client.start(sc, opts);
      if (!r.ok) { this._fail(r); return null; }
      const id = r.data.run;
      this._lastScenario = sc;
      this._history.push({ run: id, name: sc.name, createdAt: new Date().toISOString() });
      if (this._history.length > 50) this._history.splice(0, this._history.length - 50);
      this._set = null;
      this._run = null;
      this._state = null;
      this._detail = null;
      this._compare = { ...this._compare, data: null, error: null };
      this._compareKey = '';
      this._aprcFallback = null;
      this._clockH = 0;
      this._map.clear();
      this._board.resetChanges();
      this._follow(id);
      this._board.setView('board');
      return id;
    } finally {
      this._busy = '';
      this._render();
    }
  }

  private _fail(r: WgResult<unknown>): void {
    if (r.ok) return;
    if (r.reason === 'bad-request' && r.details?.length) {
      this._problems = r.details.map((d) => { const i = d.indexOf(': '); return i > 0 ? { path: d.slice(0, i), message: d.slice(i + 2) } : { path: '', message: d }; });
    } else {
      this._error = r.reason === 'auth' ? 'The service refused the API key (wargame.apiKey).'
        : r.reason === 'unavailable' || r.reason === 'network' || r.reason === 'timeout' ? null : `The service answered: ${r.error}`;
    }
    this._render();
  }

  /** Follow a run on the stream (or by polling): findings replace the last set as each arrives. */
  private _follow(id: string): void {
    this._unwatch?.();
    this._mode = null;
    const refresh = async () => { const s = await this._client.status(id); if (s.ok) { this._run = s.data; this._render(); } };
    void refresh();
    this._unwatch = this._client.watch(id, {
      onStage: (e) => {
        if (this._run) this._run = { ...this._run, status: 'running', stage: e.stage, done: e.stage === 'runs' ? e.done : this._run.done };
        else void refresh();
        this._render();
      },
      onFindings: (set) => {
        this._set = set;
        if (this._run) this._run = { ...this._run, basedOn: set.basedOn, steady: set.steady, rev: set.rev };
        this._render();
        this._readState(400); // the picture at the clock time, over the runs this set rests on
        if (this._detail && this._board.view === 'finding') void this.openFinding(this._detail.id, false);
      },
      onStatus: (s) => { this._run = s; this._render(); },
      onEnd: () => { void refresh(); this._unwatch = null; },
      onMode: (m) => { this._mode = m; this._render(); },
    });
  }

  /** Pick up a run named in a reopened plan: its status and findings again from the service. */
  private async _resume(id: string): Promise<void> {
    const s = await this._client.status(id);
    if (!s.ok) return;
    this._run = s.data;
    if (s.data.status === 'running' || s.data.status === 'queued') this._follow(id);
    else {
      const f = await this._client.findings(id);
      if (f.ok) this._set = f.data;
      if (this._set) this._readState(0);
    }
    this._render();
  }

  /** The clock's window: the scenario's fromH..toH. */
  private _window(): { fromH: number; toH: number } {
    const c = this._lastScenario?.clock ?? this._built?.scenario?.clock;
    const fromH = Number.isFinite(c?.fromH) ? (c!.fromH as number) : this._opts.fromH;
    const toH = Number.isFinite(c?.toH) ? (c!.toH as number) : this._opts.toH;
    return { fromH, toH: Math.max(fromH + 1, toH) };
  }

  /** Move the battle clock (hours from H); the picture is read once the clock rests. */
  setClock(h: number): void {
    if (!Number.isFinite(h)) return;
    const w = this._window();
    this._clockH = Math.max(w.fromH, Math.min(w.toH, Math.round(h * 4) / 4));
    this._render();
    this._readState(250);
  }

  /** The battle clock's time, hours from H. */
  get clockH(): number {
    return this._clockH;
  }

  /** The last picture read from the service (null before one is read). */
  get picture(): RunState | null {
    return this._state;
  }

  /** Read the picture at the clock time after a short rest (the slider may still be moving). */
  private _readState(delayMs: number): void {
    if (this._stateTimer) clearTimeout(this._stateTimer);
    this._stateTimer = setTimeout(() => { this._stateTimer = null; void this._fetchState(); }, delayMs);
  }

  private async _fetchState(): Promise<void> {
    const id = this._run?.run;
    if (!id || !this._set || this._set.basedOn < 1) return;
    const seq = ++this._stateSeq;
    this._stateBusy = true;
    this._render();
    const r = await this._client.state(id, this._clockH);
    if (seq !== this._stateSeq) return; // a later clock time was asked for
    this._stateBusy = false;
    if (r.ok) {
      this._state = r.data;
      this._stateErr = null;
    } else {
      this._stateErr = r.reason === 'conflict' ? 'The service no longer holds this run\'s runs (it was restarted): run it again for the picture.' : `No picture: ${r.error}`;
    }
    this._draw();
    this._render();
  }

  /** Open a finding in the Finding view, and read it in full (its sample runs). */
  async openFinding(fid: string, show = true): Promise<void> {
    const id = this._run?.run;
    if (!id || !fid) return;
    const keep = this._detail?.id === fid ? this._detail.data : null;
    this._detail = { id: fid, data: keep, busy: true, error: null };
    if (show) this._board.setView('finding');
    this._draw();
    this._render();
    const r = await this._client.finding(id, fid);
    if (this._detail?.id !== fid) return;
    this._detail = { id: fid, data: r.ok ? r.data : keep, busy: false, error: r.ok ? null : r.reason === 'not-found' ? 'The finding is no longer in the latest set.' : `Could not read the finding: ${r.error}` };
    this._draw();
    this._render();
  }

  /** The map layer: the clock's picture always, the open finding while the Finding view shows it. */
  private _draw(): void {
    if (!this._mapOn || !this._enabled) {
      this._map.clear();
      return;
    }
    const f = this._board.view === 'finding' && this._detail
      ? this._detail.data?.finding ?? this._set?.findings.find((x) => x.id === this._detail!.id) ?? null
      : null;
    this._map.draw(this._state, f);
  }

  /** Stop here: the run ends after the batch in hand and keeps its findings. */
  async stop(): Promise<void> {
    const id = this._run?.run;
    if (!id) return;
    const r = await this._client.stop(id);
    if (!r.ok && r.reason !== 'conflict') this._fail(r);
  }

  /** Cancel the run. */
  async cancel(): Promise<void> {
    const id = this._run?.run;
    if (!id) return;
    const r = await this._client.cancel(id);
    if (!r.ok) this._fail(r);
  }

  planExtra(): WargamePlanExtra | null {
    if (!this._history.length) return null;
    return { runs: this._history.slice(), last: this._history[this._history.length - 1]?.run ?? null, scenario: this._lastScenario };
  }

  loadPlanExtra(data: unknown): boolean {
    const d = data as Partial<WargamePlanExtra> | null;
    if (!d || !Array.isArray(d.runs)) return false;
    this._history = d.runs.filter((r) => r && typeof r.run === 'string' && /^r-\d{4,9}$/.test(r.run)).map((r) => ({ run: r.run, name: String(r.name ?? ''), createdAt: String(r.createdAt ?? '') }));
    this._lastScenario = (d.scenario as Scenario) ?? null;
    if (this._enabled && this._history.length) void this._resume(this._history[this._history.length - 1].run);
    return true;
  }

  private _render(): void {
    if (!this._board.isOpen) return;
    const g = this._host.guide();
    this._board.render({
      service: { state: this._client.availability, url: this._client.serverUrl, reason: this._svcReason || undefined },
      // the light is only as good as the last answer: with the service gone, data and rules are not checked
      match: this._client.availability === 'available' ? this._match : null,
      built: this._built,
      examples: this._examples,
      exampleId: this._exampleId,
      exampleCourses: this._exGraphics.length
        ? [...this._exShown.entries()].map(([id, shown]) => ({ id, label: this._exNames.get(id) ?? id, shown, count: this._exGraphics.filter((g) => String(g?.attributes?.pbPlanId ?? '') === id).length }))
        : null,
      problems: this._problems,
      runs: this._runs,
      seed: this._opts.seed,
      run: this._run,
      set: this._set,
      mode: this._mode,
      error: this._error,
      hLocal: this._built?.scenario?.clock.hLocal ?? this._opts.hLocal,
      stream: this._run?.stream ?? null,
      busy: this._busy,
      guide: !!g?.isEnabled,
      clock: this._set && this._run ? { ...this._window(), h: this._clockH, state: this._state, busy: this._stateBusy, error: this._stateErr } : null,
      detail: this._detail,
      mapOn: this._mapOn,
      compare: this._compare,
      notice: this._boardNote,
      aprcText: this._aprcFallback,
      // phase 6: which models the service holds off for want of cited figures
      models: this._client.availability === 'available' ? (this._info?.models ?? null) : null,
    });
  }
}
