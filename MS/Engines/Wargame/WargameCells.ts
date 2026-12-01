// WargameCells.ts -- phase 8: the Cells view's state and actions (Wargame_Plan.md section 10 and phase 8). A cell
// (Blue, Red) plays from the picture the service gives it and never more: the service decides what a key may read,
// the board only shows it. White sees the truth, moves the game clock, injects and overrules (each with its reason)
// and ends the game; the after-action table is the game's record. Which cell this key plays is the service's answer
// (GET /whoami), never chosen here.

import type { WargameClient, WgResult } from './WargameClient';
import type { Cell, GameEntry, GameInject, GameOverrule, GameRecord, GameStatus, LonLat, Picture, RunState, Scenario, WhoAmI } from './WargameContract';
import { afterAction, afterActionSummary, pictureState, type AfterActionRow } from './WargameFormat';

export interface CellsHost {
  client(): WargameClient;
  /** The scenario gathered on the board (a new game is made from it), null before Gather. */
  scenario(): Scenario | null;
  hLocal(): string;
  render(): void;
  /** Redraw the map (the engine reads mapState / orderLines while the Cells view is open). */
  draw(): void;
  /** The next click on the map, or none. */
  pick(cb: ((at: LonLat) => void) | null): void;
}

/** What the forms hold. */
export interface CellsDraft {
  name: string; course: string; seed: string; option: string; delayBlue: string; delayRed: string; startH: string;
  orderSide: 'blue' | 'red'; orders: Array<{ unit: string; label: string; to: LonLat }>; option2: string; setOff: string[];
  clockBy: string; clockTo: string;
  injKind: 'report' | 'conditions'; injTo: 'blue' | 'red' | 'both'; injText: string; ground: '' | 'dry' | 'wet'; visibility: '' | 'odds' | 'clear' | 'haze' | 'fog'; injWhy: string;
  ovKind: 'seen' | 'unseen' | 'option'; ovSide: 'blue' | 'red'; ovUnit: string; ovOption: string; ovH: string; ovWhy: string;
  endWhy: string;
}

/** The Cells view's state for the board. */
export interface CellsView {
  /** This key's role and cell (the service's answer); null before it answers. */
  who: WhoAmI | null;
  games: GameStatus[];
  game: GameStatus | null;
  /** The picture shown: a cell its own; White (and an analyst after the end) any. */
  side: 'blue' | 'red' | 'truth';
  sides: Array<'blue' | 'red' | 'truth'>;
  picture: Picture | null;
  entries: GameEntry[];
  aar: AfterActionRow[] | null;
  summary: string[];
  draft: CellsDraft;
  /** For the forms: the scenario's (gathered, or the game's own as the picture shows it). */
  courses: Array<{ id: string; label: string }>;
  options: Array<{ id: string; label: string }>;
  ownUnits: Array<{ id: string; label: string }>;
  enUnits: Array<{ id: string; label: string }>;
  moves: Array<{ id: string; label: string }>;
  canCreate: boolean;
  picking: string;
  busy: boolean;
  error: string | null;
  note: string | null;
  mode: 'stream' | 'poll' | null;
}

const emptyDraft = (): CellsDraft => ({
  name: '', course: '', seed: '', option: '', delayBlue: '10', delayRed: '10', startH: '',
  orderSide: 'blue', orders: [], option2: '', setOff: [], clockBy: '0.5', clockTo: '',
  injKind: 'report', injTo: 'blue', injText: '', ground: '', visibility: '', injWhy: '',
  ovKind: 'seen', ovSide: 'blue', ovUnit: '', ovOption: '', ovH: '', ovWhy: '', endWhy: '',
});

const num = (s: string): number | null => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Number(s));

export class WargameCells {
  private _who: WhoAmI | null = null;
  private _games: GameStatus[] = [];
  private _game: GameStatus | null = null;
  private _side: 'blue' | 'red' | 'truth' = 'truth';
  private _picture: Picture | null = null;
  private _entries: GameEntry[] = [];
  private _record: GameRecord | null = null;
  private _unfollow: (() => void) | null = null;
  private _mode: 'stream' | 'poll' | null = null;
  private _busy = false;
  private _error: string | null = null;
  private _note: string | null = null;
  private _draft: CellsDraft = emptyDraft();
  private _picking = '';
  private _seq = 0;
  private _picTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly _host: CellsHost;

  constructor(host: CellsHost) {
    this._host = host;
  }

  /** The Cells view was opened: who this key is, the games. */
  async open(): Promise<void> {
    const c = this._host.client();
    const w = await c.whoami();
    if (w.ok) this._who = w.data;
    else if (!this._who) this._error = this._why(w, 'Could not ask the service who this key is');
    await this.refreshList();
    if (this._game) await this.select(this._game.game);
    this._host.render();
  }

  /** The view was left or the board closed: stop following, let a pick go. */
  close(): void {
    this._unfollow?.();
    this._unfollow = null;
    this._mode = null;
    if (this._picking) { this._host.pick(null); this._picking = ''; }
    if (this._picTimer) { clearTimeout(this._picTimer); this._picTimer = null; }
  }

  destroy(): void {
    this.close();
  }

  /** Esc stopped a pick on the map (the engine let the map go). */
  pickCancelled(): void {
    this._picking = '';
  }

  /** The cell this key plays: the service's answer; on a service with no keys every caller is admin (White). */
  get cell(): Cell | '' {
    return (this._who?.cell ?? '') as Cell | '';
  }

  private get _readsAll(): boolean {
    return this.cell === 'white' || (this._who?.role === 'analyst' && this._game?.status === 'ended');
  }

  private _why(r: WgResult<unknown>, what: string): string {
    if (r.ok) return '';
    if (r.reason === 'bad-request' && r.details?.length) return `${what}: ${r.details.join('; ')}`;
    if (r.reason === 'auth') return `${what}: this key's role may not (${r.error}).`;
    return `${what}: ${r.error}`;
  }

  async refreshList(): Promise<void> {
    const r = await this._host.client().games();
    if (r.ok) {
      this._games = r.data.games ?? [];
      if (this._game) this._game = this._games.find((g) => g.game === this._game!.game) ?? this._game;
    } else this._error = this._why(r, 'Could not list the games');
  }

  /** Play (or watch) a game: its stream, its picture, White's record. */
  async select(id: string): Promise<void> {
    this.close();
    this._entries = [];
    this._record = null;
    this._picture = null;
    this._draft.orders = [];
    this._draft.setOff = [];
    const c = this._host.client();
    const st = await c.game(id);
    if (!st.ok) { this._error = this._why(st, 'Could not open the game'); this._host.render(); return; }
    this._game = st.data;
    const cell = this.cell;
    this._side = cell === 'blue' || cell === 'red' ? cell : 'truth';
    if (cell === 'blue' || cell === 'red') this._draft.orderSide = cell;
    this._unfollow = c.followGame(id, {
      onStatus: (s) => { this._setGame(s); this._schedulePicture(); this._host.render(); },
      onEntry: (e) => { this._entries = [...this._entries.filter((x) => x.rev !== e.rev), e].slice(-200); this._host.render(); },
      onEnd: (s) => { this._setGame(s); void this.refreshRecord(); this._schedulePicture(); this._host.render(); },
      onMode: (m) => { this._mode = m; this._host.render(); },
    });
    await this.refreshPicture();
    if (this._readsAll) await this.refreshRecord();
    this._host.render();
  }

  /** The game's status now, in the picker's list too. */
  private _setGame(st: GameStatus): void {
    this._game = st;
    this._games = this._games.map((g) => (g.game === st.game ? st : g));
  }

  private _schedulePicture(): void {
    if (this._picTimer) clearTimeout(this._picTimer);
    this._picTimer = setTimeout(() => { this._picTimer = null; void this.refreshPicture(); if (this._readsAll) void this.refreshRecord(); }, 250);
  }

  /** The picture the service gives this key at the game clock. */
  async refreshPicture(): Promise<void> {
    const g = this._game;
    if (!g) return;
    const seq = ++this._seq;
    const cell = this.cell;
    const side = cell === 'blue' || cell === 'red' ? undefined : this._side;
    if (!(cell === 'blue' || cell === 'red') && !this._readsAll) { this._picture = null; return; }
    const r = await this._host.client().picture(g.game, side);
    if (seq !== this._seq) return;
    if (r.ok) { this._picture = r.data; this._error = null; }
    else this._error = this._why(r, 'Could not read the picture');
    this._host.draw();
    this._host.render();
  }

  async refreshRecord(): Promise<void> {
    const g = this._game;
    if (!g || !this._readsAll) return;
    const r = await this._host.client().record(g.game);
    if (r.ok) this._record = r.data;
    this._host.render();
  }

  /** A form field. */
  set(field: string, value: string): void {
    const d = this._draft as unknown as Record<string, unknown>;
    if (field === 'side') {
      // a cell's picture is its own: only White (and an analyst after the end) chooses
      if ((value === 'blue' || value === 'red' || value === 'truth') && this._readsAll) { this._side = value; void this.refreshPicture(); }
      return;
    }
    if (field === 'game') { if (value) void this.select(value); return; }
    if (field.startsWith('setoff:')) {
      const m = field.slice(7);
      this._draft.setOff = value === 'true' ? [...new Set([...this._draft.setOff, m])] : this._draft.setOff.filter((x) => x !== m);
      this._host.render();
      return;
    }
    if (field in d && typeof d[field] === 'string') d[field] = value.slice(0, 500);
    this._error = null;
    this._host.render();
  }

  /** An action of the view. */
  act(act: string, value = ''): void {
    switch (act) {
      case 'refresh': void this.open(); break;
      case 'create': void this.create(); break;
      case 'pick': this._pickOrder(value); break;
      case 'unorder': this._draft.orders = this._draft.orders.filter((o) => o.unit !== value); this._host.draw(); this._host.render(); break;
      case 'orders': void this.sendOrders(); break;
      case 'option': void this.sendOption(); break;
      case 'clock': void this.clock(value === 'to' ? null : Number(value)); break;
      case 'inject': void this.inject(); break;
      case 'overrule': void this.overrule(); break;
      case 'end': void this.end(); break;
    }
  }

  private async _do(what: string, call: () => Promise<WgResult<GameStatus>>, after?: () => void): Promise<boolean> {
    this._busy = true;
    this._error = null;
    this._host.render();
    try {
      const r = await call();
      if (!r.ok) {
        this._error = r.reason === 'conflict' ? `${what}: ${r.error}.` : this._why(r, what);
        return false;
      }
      this._setGame(r.data);
      after?.();
      this._note = `${what}: done.`;
      void this.refreshPicture();
      if (this._readsAll) void this.refreshRecord();
      return true;
    } finally {
      this._busy = false;
      this._host.render();
    }
  }

  /** White: a new game from the scenario gathered on the board. */
  async create(): Promise<void> {
    const sc = this._host.scenario();
    const d = this._draft;
    if (!sc) { this._error = 'Gather the plan first (Start): the game is made from that scenario.'; this._host.render(); return; }
    const course = d.course || sc.courses[0]?.id || '';
    const seed = num(d.seed);
    const startH = num(d.startH);
    const req = {
      name: d.name.trim() || `${sc.name}: game`, scenario: sc, course,
      reportDelayMin: { blue: Math.max(0, num(d.delayBlue) ?? 0), red: Math.max(0, num(d.delayRed) ?? 0) },
      ...(seed !== null ? { seed: Math.round(seed) } : {}), ...(d.option ? { option: d.option } : {}), ...(startH !== null ? { startH } : {}),
    };
    this._busy = true;
    this._error = null;
    this._host.render();
    try {
      const r = await this._host.client().createGame(req);
      if (!r.ok) { this._error = this._why(r, 'The service did not make the game'); return; }
      this._note = `Game ${r.data.game} made: the truth is being worked out.`;
      await this.refreshList();
      await this.select(r.data.game);
    } finally {
      this._busy = false;
      this._host.render();
    }
  }

  private _pickOrder(unit: string): void {
    const what = `order:${unit}`;
    if (this._picking === what) { this._host.pick(null); this._picking = ''; this._host.render(); return; }
    this._picking = what;
    this._host.pick((at) => {
      this._picking = '';
      const u = this._ownUnits().find((x) => x.id === unit);
      if (u) this._draft.orders = [...this._draft.orders.filter((o) => o.unit !== unit), { unit, label: u.label, to: at }];
      this._host.draw();
      this._host.render();
    });
    this._host.render();
  }

  async sendOrders(): Promise<void> {
    const g = this._game, d = this._draft;
    if (!g) return;
    const orders = [...d.orders.map((o) => ({ unit: o.unit, to: o.to })), ...d.setOff.map((m) => ({ move: m }))];
    if (!orders.length) { this._error = 'No order yet: pick a unit and click where it goes, or set a planned move off.'; this._host.render(); return; }
    await this._do('Orders', () => this._host.client().gameOrders(g.game, { ...(this.cell === 'white' ? { side: 'blue' as const } : {}), orders }),
      () => { d.orders = []; d.setOff = []; this._host.draw(); });
  }

  async sendOption(): Promise<void> {
    const g = this._game, d = this._draft;
    if (!g || !d.option2) { this._error = 'Choose the option the En takes.'; this._host.render(); return; }
    await this._do('The En\'s option', () => this._host.client().gameOrders(g.game, { ...(this.cell === 'white' ? { side: 'red' as const } : {}), option: d.option2 }));
  }

  async clock(byH: number | null): Promise<void> {
    const g = this._game, d = this._draft;
    if (!g) return;
    const to = num(d.clockTo);
    if (byH === null && to === null) { this._error = 'Give the time (hours from H) the clock moves to.'; this._host.render(); return; }
    const by = byH !== null && Number.isFinite(byH) ? byH : num(d.clockBy) ?? 0.5;
    await this._do('The clock', () => this._host.client().gameClock(g.game, byH === null ? { toH: to! } : { byH: by }));
  }

  async inject(): Promise<void> {
    const g = this._game, d = this._draft;
    if (!g) return;
    if (!d.injWhy.trim()) { this._error = 'An inject needs its reason (it goes in the record with who gave it).'; this._host.render(); return; }
    const req: GameInject = d.injKind === 'report'
      ? { kind: 'report', to: d.injTo, text: d.injText.trim(), why: d.injWhy.trim() }
      : { kind: 'conditions', ...(d.ground ? { ground: d.ground } : {}), ...(d.visibility ? { visibility: d.visibility } : {}), why: d.injWhy.trim() };
    await this._do('The inject', () => this._host.client().gameInject(g.game, req), () => { d.injText = ''; d.injWhy = ''; });
  }

  async overrule(): Promise<void> {
    const g = this._game, d = this._draft;
    if (!g) return;
    if (!d.ovWhy.trim()) { this._error = 'A ruling needs its reason (it goes in the record with who gave it).'; this._host.render(); return; }
    const h = num(d.ovH);
    const req: GameOverrule = d.ovKind === 'option'
      ? { kind: 'option', option: d.ovOption, why: d.ovWhy.trim() }
      : { kind: d.ovKind, side: d.ovSide, ...(d.ovUnit ? { unit: d.ovUnit } : {}), ...(h !== null ? (d.ovKind === 'seen' ? { fromH: h } : { untilH: h }) : {}), why: d.ovWhy.trim() };
    await this._do('The ruling', () => this._host.client().gameOverrule(g.game, req), () => { d.ovWhy = ''; });
  }

  async end(): Promise<void> {
    const g = this._game;
    if (!g) return;
    await this._do('The end of the game', () => this._host.client().gameEnd(g.game, this._draft.endWhy.trim()));
  }

  private _ownUnits(): Array<{ id: string; label: string }> {
    const sc = this._host.scenario();
    const course = sc?.courses.find((c) => c.id === (this._game?.course ?? '')) ?? sc?.courses[0];
    const inCourse = new Set(course?.units ?? []);
    const fromSc = (sc?.units ?? []).filter((u) => u.side === 'own' && (!course || inCourse.has(u.id))).map((u) => ({ id: u.id, label: u.label || u.id }));
    if (fromSc.length) return fromSc;
    return (this._picture?.units ?? []).filter((u) => u.side === 'own' && u.source === 'own').map((u) => ({ id: u.id, label: u.label || u.id }));
  }

  /** The picture for the map layer. */
  mapState(): RunState | null {
    return pictureState(this._picture);
  }

  /** The orders not yet sent, from each unit's place in the picture. */
  orderLines(): Array<{ label: string; from: LonLat; to: LonLat }> {
    return this._draft.orders.map((o) => {
      const u = this._picture?.units.find((x) => x.id === o.unit && x.side === 'own');
      return { label: o.label, from: u?.at ?? o.to, to: o.to };
    });
  }

  view(): CellsView {
    const sc = this._host.scenario();
    const cell = this.cell;
    const course = sc?.courses.find((c) => c.id === (this._game?.course ?? '')) ?? null;
    return {
      who: this._who,
      games: this._games,
      game: this._game,
      side: this._side,
      sides: cell === 'blue' || cell === 'red' ? [cell] : this._readsAll ? ['truth', 'blue', 'red'] : [],
      picture: this._picture,
      entries: this._entries,
      aar: this._record ? afterAction(this._record, this._host.hLocal()) : null,
      summary: afterActionSummary(this._record, (sc?.enOptions ?? []).map((o) => ({ id: o.id, label: o.label || o.id }))),
      draft: this._draft,
      courses: (sc?.courses ?? []).map((c) => ({ id: c.id, label: c.label })),
      options: (sc?.enOptions ?? []).map((o) => ({ id: o.id, label: o.label || o.id })),
      ownUnits: this._ownUnits(),
      enUnits: (sc?.units ?? []).filter((u) => u.side === 'en').map((u) => ({ id: u.id, label: u.label || u.id })),
      moves: (course?.moves ?? []).map((m) => ({ id: m.id, label: m.label || m.id })),
      canCreate: cell === 'white' && !!sc,
      picking: this._picking,
      busy: this._busy,
      error: this._error,
      note: this._note,
      mode: this._mode,
    };
  }
}
