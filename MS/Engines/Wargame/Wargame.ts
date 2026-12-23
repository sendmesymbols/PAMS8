// Wargame.ts -- the Wargame board's engine (features.wargame, off by default; loaded lazily by SymbolEngine).
// It gathers a scenario from the plan on the map (WargameScenario), sends it to GeoCore's wargame service over HTTP
// (WargameClient), follows the run as its findings stream in, and lists them on the board (WargameBoard). It never
// turns another engine on by itself and changes nothing in the tools it reads. With the service out of reach it says
// so and nothing else in PAMS8 changes. Keys while it is on: Z opens and closes the board, Shift+Z walks its views,
// Esc closes it (or stops picking a place on the map). Phase 7: a new report, orders and moves set off at the clock
// time go to the service as a branch of the run (the Report view; drag an Own unit to order it), a lever can be tried
// the same way, and the decision alarm names the decisions due within wargame.alarmMin of the clock.
// 4 Dec 2026 (tracks and Play): the run's tracks (GET tracks) draw every unit's way on the map, solid where it has been
// by the clock time; Play runs the clock at wargame.playSpeedH clock hours a second, the units riding their ways frame
// by frame, the En's areas read from the service as it goes.

import { GroundGuideKeyNotice } from '../GroundGuide/GroundGuideKeyNotice';
import type { PlanRecord } from '../DeploymentBuilder/PlanCheck';
import { VIEW_LABEL, WargameBoard, type BoardState, type BoardView, type CompareView, type ReportView } from './WargameBoard';
import { WargameClient, type WgResult } from './WargameClient';
import type { BranchRequest, CompareResult, FindingDetail, FindingSet, Info, LonLat, Problem, Report, RunOptions, RunState, RunStatus, RunTracks, Scenario } from './WargameContract';
import { playStep } from './WargameTracks';
import { WargameMap } from './WargameMap';
import { WargameCells } from './WargameCells';
import { WargameAnalyst } from './WargameAnalyst';
import { alarmText, aprcDrafts, aprcText, dataMatch, dueSoon, exampleFileFor, mapKey, preflightRows, staleReasons, type AprcDraft, type DataMatch, type LocalVersions, type PreflightRow, type Snapshot } from './WargameFormat';
import { attackFiguresFrom, buildScenario, droneTypesFrom, holdSz, planCentre, withdrawalFiguresFrom, type AttackFigures, type Built, type DroneTypeInfo, type WithdrawalFigures } from './WargameScenario';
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
   * Part C: the gates a defence example checked with the terrain is played with. 'geometry': Check my plan without the
   * ground (ground rows not checked), so every course plays its moves; 'terrain': the check with the terrain, so a
   * course with a failed row is stopped. Its Own moves are the terrain check's what-if either way.
   */
  exampleGates: 'geometry' | 'terrain';
  /**
   * Phase 10 (3 Dec 2026, the user: "make it an option, make 2nd default option"): when the En options set off after an
   * Own withdrawal by night: at first light after the final abandonment (the default), at the final abandonment, or when
   * the En first sees it (first light at the latest). A withdrawal by day and a delay: from H, whatever this says.
   */
  wdrFollowUp: 'firstLight' | 'abandon' | 'seen';
  /**
   * Phase 13 (3 Dec 2026, the user: "Default is 1, add all others in options"): how long a DL of the covering troops'
   * battle holds the En: the book's 3 h from contact (SZB p 19 para 31 a, the default), until his follow-up gets round
   * it, or until he is within its reach (march only). A DL's phase-line DTG overrides each.
   */
  szHold: 'turn' | 'outflank' | 'reach';
  /**
   * Phase 3: the user's own figures sent with every scenario (shown as "Your input" in every proof that uses one):
   * detect.meanTimeMin[.kind] (no book gives it), detect.nightRangeM.<kind>, detect.rangeM.<kind>, drone.<figure>
   * (Own drones), drone.en.<figure> (the En's), drone.<id>.<figure> (one drone, over its type's book figure).
   */
  inputs: Array<{ path: string; value: number; reason?: string }>;
  /** Phase 7: the decision alarm: a notice when the clock is this many minutes or fewer before a deadline (0: off). */
  alarmMin: number;
  /** Phase 7: how far off a report's place may be, metres, as the Report view starts it. */
  reportErrorM: number;
  /** 4 Dec 2026: every unit's way on the map (the run's tracks), solid where it has been by the clock time. */
  tracks: boolean;
  /** 4 Dec 2026: the clock's hours marked along each way where the unit is moving. */
  trackTimes: boolean;
  /** 4 Dec 2026: Play's speed, clock hours a second of play. */
  playSpeedH: number;
  /**
   * 2 Dec 2026: bridge classes known beforehand (engineer recce), sent with every scenario round them as answers:
   * [{ at: [lon, lat], class, label }]. Answers given on the board are kept with the plan and come after these.
   */
  bridgeClasses: Array<{ at: LonLat; class: number; label?: string }>;
}

/** Phase 7: the report and orders being written in the Report view (nothing is sent until Run the branch). */
interface ReportDraft {
  who: string;
  option: string;
  at: LonLat | null;
  errorM: number;
  seenAtH: number | null;
  confidence: Report['confidence'];
  text: string;
  label: string;
  course: string;
  orders: Array<{ unit: string; label: string; to: LonLat }>;
  setOff: string[];
  picking: string;
  drag: boolean;
  busy: boolean;
  error: string | null;
}

/** One example scenario listed in the examples folder's index.json. */
export interface WargameExample {
  id: string; file: string; plan: string | null; name: string; kind: string; courses: number; about: string;
  /** Part C: its courses were checked with the terrain bundle in the harness (the date, the bundle's build stamp). */
  terrain?: { checked: string; bundle: string | null } | null;
  /** Part C: the same scenario gated by the terrain check (`file` is gated by the geometry-only check); null: none. */
  terrainFile?: string | null;
}

export const DEFAULT_WARGAME_OPTIONS: WargameOptions = {
  serverUrl: '/wargame',
  apiKey: '',
  timeoutMs: 15000,
  pollMs: 1500,
  streamWaitMs: 5000,
  runs: 'auto',
  maxRuns: 5000,
  seed: 7,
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
  exampleGates: 'geometry',
  wdrFollowUp: 'firstLight',
  szHold: 'turn',
  inputs: [],
  alarmMin: 30,
  reportErrorM: 500,
  bridgeClasses: [],
  tracks: true,
  trackTimes: true,
  playSpeedH: 1,
};

/** What the engine reads from the host; every hook may return null. */
export interface WargameHost {
  records: () => PlanRecord[];
  planCheck: () => unknown | null;
  /**
   * Change B: Check my plan on one built plan (its pbPlanId), with the Intelligent Deployment tab's En, ground and
   * threat; the report is null, with the reason, while the tab has not been opened. Absent: only the last check is read.
   */
  checkCourse?: (planId: string) => { report: unknown | null; note: string } | null;
  guide: () => any | null;
  turnOnGuide: () => void;
  limits: () => unknown | null;
  /**
   * Change A: the forecast into the Aprc sheet as drafted paragraphs (GroundAppreciation.takeDrafts); null while the
   * Aprc is off. Absent: the board copies text only.
   */
  takeAprc?: (items: AprcDraft[], o: { basis?: AprcDraft['basis']; label?: string }) => { ok: boolean; ids: string[]; changed: number; why?: string } | null;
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
  /** 2 Dec 2026: the bridge classes the planner gave in answer to the Bridges to confirm asks. */
  bridges?: Array<{ at: LonLat; class: number; label?: string }>;
  /** 7 Dec 2026: what each run was gathered from (the Board says it), by run id. */
  snaps?: Record<string, { at: number; source: 'map' | 'example'; map: string; label: string }>;
  /** 7 Dec 2026: each run's clock as it was started (its H and window), by run id. */
  clocks?: Record<string, Scenario['clock']>;
  /** 7 Dec 2026: the Compare weights the user set, and whether courses no gate checked are ranked. */
  weights?: Record<string, number>;
  rankUnchecked?: boolean;
}

/** 2 Dec 2026: bridge classes kept only when whole: a [lon, lat] place and a load class from 1 to 150. */
export function cleanBridgeClasses(v: unknown): Array<{ at: LonLat; class: number; label?: string }> {
  if (!Array.isArray(v)) return [];
  const out: Array<{ at: LonLat; class: number; label?: string }> = [];
  for (const b of v as any[]) {
    const at = b?.at;
    if (!Array.isArray(at) || at.length !== 2 || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) continue;
    const c = Number(b.class);
    if (!Number.isFinite(c) || c < 1 || c > 150) continue;
    out.push({ at: [Number(at[0]), Number(at[1])], class: Math.round(c), ...(typeof b.label === 'string' && b.label ? { label: b.label.slice(0, 120) } : {}) });
  }
  return out;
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
  /** Data gap 2: the drone types the books describe, read once from the local WargameDoctrine.json. */
  private _droneTypes: DroneTypeInfo[] | null = null;
  /** Phase 9: the attack figures Gather reads an Own attack with (PlanDoctrine.json), once read. */
  private _attackFig: AttackFigures | null = null;
  private _wdrFig: WithdrawalFigures | null = null;
  private _match: DataMatch | null = null;
  private _built: Built | null = null;
  /** The examples folder's list (null until read; [] when there is none) and the example in play, if any. */
  private _examples: WargameExample[] | null = null;
  private _exampleId: string | null = null;
  /** Part C: the gates the example in play was loaded with, where it has both (geometry only / with the terrain). */
  private _exGates: 'geometry' | 'terrain' | null = null;
  /** 7 Dec 2026: the Gather in hand, joined by any other asked for meanwhile. */
  private _gathering: Promise<Built | null> | null = null;
  private _problems: Problem[] | null = null;
  private _runs: 'auto' | number = 'auto';
  private _run: RunStatus | null = null;
  private _set: FindingSet | null = null;
  private _mode: 'stream' | 'poll' | null = null;
  private _error: string | null = null;
  private _busy: BoardState['busy'] = '';
  private _unwatch: (() => void) | null = null;
  private _history: WargamePlanExtra['runs'] = [];
  /** 2 Dec 2026: bridge classes the planner gave on the board (answers to asks), kept with the plan. */
  private _bridgeAnswers: Array<{ at: LonLat; class: number; label?: string }> = [];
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
  private _stateInFlight = false;
  /** 4 Dec 2026: the run's tracks (for the run and the runs they rest on, `_tracksKey`), and Play while it runs. */
  private _tracks: RunTracks | null = null;
  private _tracksKey = '';
  private _play: { raf: number; last: number; stateAt: number; renderAt: number } | null = null;
  private _detail: { id: string; data: FindingDetail | null; busy: boolean; error: string | null } | null = null;
  /** Phase 5: the last comparison of the run's courses, the weights the user set, and a short notice. */
  private _compare: CompareView = { data: null, busy: false, error: null, weights: {} };
  private _compareKey = '';
  private _boardNote: string | null = null;
  private _boardNoteTimer: ReturnType<typeof setTimeout> | null = null;
  private _aprcFallback: string | null = null;
  /** Phase 7: the Report view's draft, and the alarms already given (finding id @ deadline). */
  private _draft: ReportDraft = Wargame._emptyDraft(500);
  /** Phase 8: the Cells view (two-sided play). */
  private _cells: WargameCells;
  /** Phase 8: the Analyst view (batches, what happened, the calibration report). */
  private _analyst: WargameAnalyst;
  private _alarmed = new Set<string>();
  /**
   * 4 Dec 2026 (the audit): what the gathered scenario was read from (the plan on the map, the settings, the Aprc, the
   * guide, the plan check), why it no longer matches (Run is refused until Gather again), the snapshot each run of this
   * session was started from, and where H, D Day and the zone came from (the readback before Run).
   */
  private _snap: Snapshot | null = null;
  private _stale: string[] = [];
  private _staleTimer: ReturnType<typeof setInterval> | null = null;
  private _lastMap = '';
  private _runSnaps = new Map<string, { at: number; source: 'map' | 'example'; map: string; label: string }>();
  private _sources: NonNullable<Parameters<typeof preflightRows>[1]['sources']> = {};
  /** 4 Dec 2026: a course no gate checked is ranked in Compare only when the user asks. */
  private _rankUnchecked = false;
  /** 4 Dec 2026: false once the service says it no longer holds the run's runs (it restarted); null not yet known. */
  private _held: boolean | null = null;
  private _replaying = false;
  /**
   * 7 Dec 2026: the run the board is following or about to show. A status, findings or picture answered for any other
   * run (a resume still in flight when a new run starts) is dropped, never shown as the run on the board.
   */
  private _followId: string | null = null;
  /** 7 Dec 2026: each run's clock (H, zone, window) as it was started, so its findings read on its own H. */
  private _runClocks = new Map<string, Scenario['clock']>();
  /** 7 Dec 2026: the run that was on the board when the plan was saved (shown again on opening). */
  private _savedLast: string | null = null;

  private static _emptyDraft(errorM: number): ReportDraft {
    return { who: '', option: '', at: null, errorM, seenAtH: null, confidence: 'likely', text: '', label: '', course: '', orders: [], setOff: [],
      picking: '', drag: false, busy: false, error: null };
  }

  constructor(getView: () => any, host: WargameHost) {
    this._host = host;
    this._client = new WargameClient(this._clientCfg());
    this._getView = getView;
    this._map = new WargameMap(getView);
    this._cells = new WargameCells({
      client: () => this._client,
      scenario: () => this._built?.scenario ?? this._lastScenario,
      hLocal: () => this._built?.scenario?.clock.hLocal ?? this._opts.hLocal,
      render: () => this._render(),
      draw: () => this._draw(),
      pick: (cb) => this._map.pick(cb),
    });
    this._analyst = new WargameAnalyst({
      client: () => this._client,
      scenario: () => this._built?.scenario ?? this._lastScenario,
      runOptions: () => ({ runs: this._runs, seed: this._opts.seed, ...(this._runs === 'auto' ? { maxRuns: this._opts.maxRuns } : {}) }),
      rainOdds: () => {
        const b = this._info?.data?.bundles?.[this._opts.dataset.bundle];
        return b ? (b.grids ?? []).includes('rain') : null;
      },
      current: () => (this._run ? { run: this._run.run, done: this._run.status === 'done' } : null),
      hLocal: () => this._runH(),
      window: () => this._window(),
      render: () => this._render(),
      openRun: (id) => void this.openRun(id),
      copy: (t) => this._copy(t),
    });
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
      exampleGates: (g) => { this._opts = { ...this._opts, exampleGates: g }; if (this._exampleId) void this.useExample(this._exampleId, g); else this._render(); },
      szHold: (h) => this.setSzHold(h),
      showCourse: (planId, on) => this.showCourse(planId, on),
      openFinding: (id) => void this.openFinding(id),
      clockH: (h) => this.setClock(h),
      play: () => this.togglePlay(),
      playSpeed: (h) => { this._opts = { ...this._opts, playSpeedH: h }; this._render(); },
      toggleMap: () => { this._mapOn = !this._mapOn; this._draw(); this._render(); },
      compare: () => void this.compare(),
      setWeight: (m, w) => this.setWeight(m, w),
      copyAprc: () => void this.copyForAprc(),
      sendAprc: () => void this.sendToAprc(),
      reportSet: (f, v) => this._reportSet(f, v),
      pick: (what) => this._pick(what),
      toggleDrag: () => { this._draft.drag = !this._draft.drag; this._draw(); this._render(); },
      removeOrder: (i) => { this._draft.orders.splice(i, 1); this._draw(); this._render(); },
      setOff: (m, on) => { this._draft.setOff = on ? [...new Set([...this._draft.setOff, m])] : this._draft.setOff.filter((x) => x !== m); this._render(); },
      clearReport: () => { Object.assign(this._draft, { who: '', option: '', at: null, seenAtH: null, text: '', error: null }); this._map.pick(null); this._draft.picking = ''; this._draw(); this._render(); },
      branch: () => void this.branch(),
      toParent: () => void this.toParent(),
      tryLever: (fid, xid) => void this.tryLever(fid, xid),
      bridgeClass: (id, v) => this.answerBridge(id, v),
      replay: () => void this.replay(),
      rankUnchecked: (on) => this.setRankUnchecked(on),
      cells: (a, v) => this._cells.act(a, v),
      cellsSet: (f, v) => this._cells.set(f, v),
      analyst: (a, v) => this._analyst.act(a, v),
      analystSet: (f, v) => this._analyst.set(f, v),
    });
  }

  // ── Phase 7: a new report, orders, a lever, as a branch of the run ──

  /** A field of the draft, as the Report view sends it. */
  private _reportSet(field: string, value: string): void {
    const d = this._draft;
    switch (field) {
      case 'who': d.who = value; break;
      case 'option': d.option = value; break;
      case 'errorM': { const n = Number(value); if (Number.isFinite(n) && n > 0) d.errorM = Math.min(50000, Math.round(n)); break; }
      case 'seenAtH': { const n = Number(value); d.seenAtH = value === '' || !Number.isFinite(n) ? null : n; break; }
      case 'confidence': if (value === 'confirmed' || value === 'likely' || value === 'doubtful') d.confidence = value; break;
      case 'text': d.text = value.slice(0, 500); break;
      case 'label': d.label = value.slice(0, 200); break;
      case 'course': d.course = value; d.setOff = []; break;
    }
    d.error = null;
    this._draw();
    this._render();
  }

  /** The next click on the map: where the report puts the En ("report") or where a unit is ordered to ("order:<id>"). */
  private _pick(what: string): void {
    const d = this._draft;
    if (d.picking === what) { this._map.pick(null); d.picking = ''; this._render(); return; }
    d.picking = what;
    this._map.pick((at) => {
      d.picking = '';
      if (what === 'report') d.at = at;
      else if (what.startsWith('order:')) this._order(what.slice(6), at);
      this._draw();
      this._render();
    });
    this._render();
  }

  /** An order (from a drag or a pick): the unit to a new place, released at the clock time; one order per unit. */
  private _order(unit: string, to: LonLat): void {
    const u = (this._lastScenario?.units ?? []).find((x) => x.id === unit && x.side === 'own');
    if (!u) return;
    this._draft.orders = [...this._draft.orders.filter((o) => o.unit !== unit), { unit, label: u.label || unit, to }];
  }

  /** The Report view's state for the board. */
  private _reportView(): ReportView | null {
    const sc = this._lastScenario;
    const run = this._run;
    const d = this._draft;
    const courses = (sc?.courses ?? []).map((c) => ({ id: c.id, label: c.label }));
    if (!d.course || !courses.some((c) => c.id === d.course)) d.course = courses[0]?.id ?? '';
    const course = (sc?.courses ?? []).find((c) => c.id === d.course);
    const inCourse = new Set(course?.units ?? []);
    const profiles = this._info?.data?.bundles?.[this._opts.dataset.bundle]?.profiles;
    return {
      parent: run ? { run: run.run, done: run.status === 'done', basedOn: run.basedOn } : null,
      atH: this._clockH,
      who: d.who, option: d.option, at: d.at, errorM: d.errorM, seenAtH: d.seenAtH ?? this._clockH, confidence: d.confidence, text: d.text,
      label: d.label, course: d.course, orders: d.orders, setOff: d.setOff,
      enUnits: (sc?.units ?? []).filter((u) => u.side === 'en').map((u) => ({ id: u.id, label: u.label || u.id })),
      ownUnits: (sc?.units ?? []).filter((u) => u.side === 'own' && (!course || inCourse.has(u.id))).map((u) => ({ id: u.id, label: u.label || u.id })),
      kinds: Array.isArray(profiles) && profiles.length ? profiles : ['tracked', 'wheeled', 'dismounted'],
      options: (sc?.enOptions ?? []).map((o) => ({ id: o.id, label: o.label || o.id })),
      courses,
      moves: (sc?.courses ?? []).flatMap((c) => (c.moves ?? []).map((m) => ({ id: m.id, label: m.label || m.id, course: c.id }))),
      picking: d.picking, drag: d.drag, busy: d.busy, error: d.error,
    };
  }

  /** The draft as a branch request at the clock time; a string says what is missing. */
  private _requestFromDraft(): BranchRequest | string {
    const d = this._draft;
    const req: BranchRequest = { atH: this._clockH };
    if (d.label.trim()) req.label = d.label.trim();
    const sc = this._lastScenario;
    if (d.who || d.option || d.at) {
      if (!d.option && !d.at) return 'Say where the En was seen (Pick on the map) or which option he is on.';
      const rep: Report = { confidence: d.confidence };
      if (d.who.startsWith('unit:')) rep.unit = d.who.slice(5);
      else if (d.who.startsWith('kind:')) rep.kind = d.who.slice(5);
      if (d.option) rep.option = d.option;
      if (d.at) { rep.at = d.at; rep.errorM = d.errorM; }
      rep.seenAtH = Math.min(d.seenAtH ?? this._clockH, this._clockH);
      if (d.text.trim()) rep.text = d.text.trim();
      req.report = rep;
    }
    const orders = [...d.orders.map((o) => ({ unit: o.unit, to: o.to })), ...d.setOff.map((m) => ({ move: m }))];
    if (orders.length) req.orders = orders;
    if ((orders.length || (sc?.courses.length ?? 0) > 1) && d.course) req.course = d.course;
    return req;
  }

  /**
   * Send a branch of the run on the board (POST /runs/{id}/branch): the draft's report, orders and moves set off at the
   * clock time, or the request given. The branch is followed like any run and its Board says what changed.
   */
  async branch(req?: BranchRequest): Promise<string | null> {
    const run = this._run;
    const d = this._draft;
    if (!this._enabled || !run) return null;
    const r0 = req ?? this._requestFromDraft();
    if (typeof r0 === 'string') { d.error = r0; this._render(); return null; }
    if (run.status !== 'done') { d.error = `Run ${run.run} is still going: Stop here or let it end first.`; this._render(); return null; }
    d.busy = true;
    d.error = null;
    this._render();
    try {
      const r = await this._client.branch(run.run, r0);
      if (!r.ok) {
        d.error = r.reason === 'bad-request' && r.details?.length ? `The service refused the branch: ${r.details.join('; ')}`
          : r.reason === 'conflict' ? `The service cannot branch ${run.run}: ${r.error}.` : r.reason === 'not-found' ? `The service no longer has run ${run.run}: play it again.` : `Could not send the branch: ${r.error}`;
        return null;
      }
      const id = r.data.run;
      const clk = this._runClocks.get(run.run);
      if (clk) this._runClocks.set(id, clk); // a branch keeps its parent's clock
      this._history.push({ run: id, name: `${run.name} / ${r0.label ?? `branch at ${r0.atH}`}`, createdAt: new Date().toISOString() });
      if (this._history.length > 50) this._history.splice(0, this._history.length - 50);
      if (!req) {
        const keep = { errorM: d.errorM, confidence: d.confidence, course: d.course, drag: d.drag };
        this._draft = { ...Wargame._emptyDraft(keep.errorM), ...keep };
        this._map.pick(null);
      }
      this._startFollowing(id, true);
      this._board.setView('board');
      return id;
    } finally {
      this._draft.busy = false;
      this._render();
    }
  }

  /** Back to the run the branch on the board continued. */
  async toParent(): Promise<void> {
    const p = this._run?.parent;
    if (!p) return;
    this._startFollowing(null, true);
    this._map.clear(); // 7 Dec 2026: the branch's ways and areas are not the parent's
    await this._resume(p);
    if (this._followId === p) {
      const w = this._window();
      this._clockH = Math.max(w.fromH, Math.min(w.toH, this._clockH));
    }
    this._board.setView('board');
  }

  /** Try a finding's lever as a branch: the change from the window's start (a plan change, not one made mid-move). */
  async tryLever(fid: string, xid: string): Promise<string | null> {
    const f = this._set?.findings.find((x) => x.id === fid);
    const x = f?.fix.find((k) => k.id === xid);
    if (!f || !x || !x.change) return null;
    const w = this._window();
    return this.branch({ atH: w.fromH, label: `Lever: ${x.text}`.slice(0, 200), ...(f.course ? { course: f.course } : {}), change: x.change as BranchRequest['change'] });
  }

  /** Clear what the board shows of the last run before following another (keeping the changed-row marks for a branch). */
  private _startFollowing(id: string | null, branch: boolean): void {
    this._unwatch?.();
    this._unwatch = null;
    this._followId = id;
    // a picture still being read is for the last run: drop it when it comes
    if (this._stateTimer) { clearTimeout(this._stateTimer); this._stateTimer = null; }
    this._stateSeq++;
    this._stateInFlight = false;
    this._stateBusy = false;
    this._held = null;
    this._set = null;
    this._run = null;
    this._state = null;
    this._stopPlay(false);
    this._tracks = null;
    this._tracksKey = '';
    this._detail = null;
    this._compare = { ...this._compare, data: null, error: null };
    this._compareKey = '';
    this._aprcFallback = null;
    this._alarmed.clear();
    if (branch) this._board.expectBranch();
    else this._board.resetChanges();
    if (id) this._follow(id);
  }

  /** The decision alarm: a notice for each decision newly within alarmMin of the clock; moving the clock back re-arms it. */
  private _checkAlarm(): void {
    const min = this._opts.alarmMin;
    if (!(min > 0) || !this._set) return;
    const { due } = dueSoon(this._set, this._clockH, min);
    const keys = new Set(due.map((d) => `${d.f.id}@${d.f.decideByH}`));
    for (const k of [...this._alarmed]) if (!keys.has(k)) this._alarmed.delete(k);
    const fresh = due.filter((d) => !this._alarmed.has(`${d.f.id}@${d.f.decideByH}`));
    if (!fresh.length) return;
    for (const d of fresh) this._alarmed.add(`${d.f.id}@${d.f.decideByH}`);
    const hLocal = this._runH();
    try {
      this._notice ??= new GroundGuideKeyNotice({ zIndex: 2147483000 });
      this._notice.show({ mode: fresh.length > 1 ? `${fresh.length} decisions due` : 'Decision due', text: alarmText(fresh[0], hLocal), warn: true,
        keys: [['Z', this._board.isOpen ? 'the board lists them' : 'open the board']] }, 8000);
    } catch { /* the notice is a nicety */ }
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
    const r = await this._client.compare([id], this._compare.weights, this._rankUnchecked);
    this._compareKey = this._compareKeyNow();
    if (!r.ok && r.reason === 'conflict') this._held = false;
    this._compare = {
      ...this._compare, busy: false,
      data: r.ok ? r.data : this._compare.data,
      error: r.ok ? null : r.reason === 'conflict' ? 'The service restarted since this run and no longer holds its runs: Compare needs them. Replay the run (same scenario, seed and runs) to compare.' : `Could not compare: ${r.error}`,
    };
    this._render();
    return r.ok ? r.data : null;
  }

  private _compareKeyNow(): string {
    return `${this._run?.run ?? ''}|${this._set?.basedOn ?? 0}|${JSON.stringify(this._compare.weights)}|${this._rankUnchecked ? 'u' : ''}`;
  }

  /**
   * 4 Dec 2026: rank the courses no gate checked (no plan check) with the checked ones, or keep them apart (the
   * default: "not checked" is never "passed"); compares again.
   */
  setRankUnchecked(on: boolean): void {
    this._rankUnchecked = !!on;
    void this.compare();
  }

  /**
   * 4 Dec 2026: after the service restarted it no longer holds a run's runs, so the picture, the sample runs and Compare
   * cannot be read. A replay is a new run of the recorded scenario, seed, models and course over the runs the findings
   * rest on (runs are reproducible by seed): the same findings, and its runs are held. Refused, with the reason, when the
   * data changed since, for a branch, or for a game's truth.
   */
  async replay(): Promise<string | null> {
    const id = this._run?.run;
    if (!this._enabled || !id || this._replaying) return null;
    this._replaying = true;
    this._error = null;
    this._render();
    try {
      const r = await this._client.replay(id);
      if (!r.ok) {
        this._error = r.reason === 'conflict' ? `Cannot replay ${id}: ${(r.details ?? [r.error]).join(' ')}` : `Could not replay ${id}: ${r.error}`;
        return null;
      }
      const nid = r.data.run;
      const name = this._run?.name ?? id;
      this._history.push({ run: nid, name: `${name} (replay of ${id})`, createdAt: new Date().toISOString() });
      if (this._history.length > 50) this._history.splice(0, this._history.length - 50);
      const snap = this._runSnaps.get(id);
      if (snap) this._runSnaps.set(nid, snap);
      const clk = this._runClocks.get(id);
      if (clk) this._runClocks.set(nid, clk);
      this._clockH = 0;
      this._map.clear();
      this._held = null;
      this._startFollowing(nid, false);
      this._board.setView('board');
      this._showNotice(`Replaying ${id} as ${nid}: the same scenario, seed and runs, so the same findings; its runs are held for the picture, the sample runs and Compare.`);
      return nid;
    } finally {
      this._replaying = false;
      this._render();
    }
  }

  /** Phase 5: a measure's weight (0 to 3), or none (null); compares again. */
  setWeight(measure: string, w: number | null): void {
    const weights = { ...this._compare.weights };
    if (w == null || !Number.isFinite(w)) delete weights[measure];
    else weights[measure] = Math.max(0, Math.min(3, Math.round(w)));
    this._compare = { ...this._compare, weights };
    void this.compare();
  }

  /** Text onto the clipboard; false when the browser refused it (no focus, no permission). */
  private async _copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // the clipboard is refused (no focus, no permission): fall back to a hidden text box
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  /**
   * Phase 8: show a run on the Board (a batch's variant, from the Analyst view): its status and findings again from
   * the service, the clock at H. It joins the runs the plan file keeps.
   */
  async openRun(id: string): Promise<void> {
    if (!this._enabled || !/^r-\d{4,9}$/.test(id)) return;
    this._startFollowing(null, false);
    this._clockH = 0;
    this._map.clear();
    this._draft = Wargame._emptyDraft(this._opts.reportErrorM);
    await this._resume(id);
    if (this._run && !this._history.some((h) => h.run === id)) {
      this._history.push({ run: id, name: this._run.name ?? id, createdAt: new Date().toISOString() });
      if (this._history.length > 50) this._history.splice(0, this._history.length - 50);
    }
    this._board.setView('board');
  }

  /** Phase 5: the findings and the comparison as plain text for the Aprc, put on the clipboard; returns the text. */
  async copyForAprc(): Promise<string> {
    const text = aprcText(this._set, this._run, this._compare.data, this._runH());
    if (!text) return '';
    const ok = await this._copy(text);
    // the clipboard refused it (no permission, the page not focused): the board shows the text to copy by hand
    this._aprcFallback = ok ? null : text;
    this._showNotice(ok ? `Copied for the Aprc (${text.split('\n').length} lines): paste it into the paragraph and make it your own.` : 'The clipboard refused the text: select it in the box below and copy it.');
    return text;
  }

  /**
   * Change A: the same forecast into the Aprc sheet as drafted paragraphs, marked as the wargame's: under a Wargame
   * Forecast heading in COURSES, each a proposal the planner judges (the fair copy prints it only once accepted).
   * Sending again replaces them; his own words stay. Never turns the Aprc on: says so when it is off.
   */
  sendToAprc(): { ok: boolean; ids: string[]; changed: number; why?: string } {
    const d = aprcDrafts(this._set, this._run, this._compare.data, this._runH());
    if (!d) {
      this._showNotice('Nothing to send: no findings yet.');
      return { ok: false, ids: [], changed: 0, why: 'no findings' };
    }
    const r = this._host.takeAprc?.(d.items, { basis: d.basis, label: 'The wargame forecast sent' }) ?? null;
    if (!r) {
      this._showNotice('The Aprc is off: turn it on (📝 Aprc) to send the forecast, or use Copy for the Aprc.');
      return { ok: false, ids: [], changed: 0, why: 'the Aprc is off' };
    }
    this._showNotice(r.ok
      ? `Sent to the Aprc: ${r.ids.length} paragraph${r.ids.length === 1 ? '' : 's'} under Wargame Forecast (Courses), to judge there${r.changed ? `; ${r.changed} changed since the last send` : ''}.`
      : `The Aprc did not take it: ${r.why ?? 'no reason given'}.`);
    return r;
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
    next.alarmMin = Math.round(num(next.alarmMin, d.alarmMin, 0, 600));
    next.reportErrorM = Math.round(num(next.reportErrorM, d.reportErrorM, 1, 50000));
    next.tracks = next.tracks !== false;
    next.trackTimes = next.trackTimes !== false;
    next.playSpeedH = num(next.playSpeedH, d.playSpeedH, 0.05, 24);
    // 7 Dec 2026: the window and the chance of wet ground, as the settings widget may give them (strings, empty)
    const wnum = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
    next.fromH = num(wnum(next.fromH), d.fromH, -72, 0);
    next.toH = num(wnum(next.toH), d.toH, 1, 240);
    const pw = wnum(next.pWet);
    next.pWet = typeof pw === 'number' && Number.isFinite(pw) && pw >= 0 && pw <= 1 ? pw : null;
    const tracksChanged = next.tracks !== this._opts.tracks || next.trackTimes !== this._opts.trackTimes;
    if (!this._draft.orders.length && !this._draft.at) this._draft.errorM = next.reportErrorM;
    next.bridgeClasses = cleanBridgeClasses(next.bridgeClasses);
    next.exampleGates = next.exampleGates === 'terrain' ? 'terrain' : 'geometry';
    next.wdrFollowUp = next.wdrFollowUp === 'abandon' || next.wdrFollowUp === 'seen' ? next.wdrFollowUp : 'firstLight';
    next.szHold = next.szHold === 'outflank' || next.szHold === 'reach' ? next.szHold : 'turn';
    next.inputs = Array.isArray(next.inputs) ? next.inputs.filter((i) => i && typeof i.path === 'string' && /^[A-Za-z0-9_.]+$/.test(i.path) && typeof i.value === 'number' && Number.isFinite(i.value)) : [];
    const r = next.runs as unknown;
    next.runs = r === 'auto' ? 'auto' : typeof r === 'number' && r >= 1 && Number.isFinite(r) ? Math.round(r) : typeof r === 'string' && /^\d+$/.test(r) && Number(r) >= 1 ? Number(r) : 'auto';
    const urlChanged = next.serverUrl !== this._opts.serverUrl || next.apiKey !== this._opts.apiKey;
    // 7 Dec 2026: only a change of wargame.runs itself replaces the Runs chosen on Start (another setting leaves it)
    const runsChanged = next.runs !== this._opts.runs;
    this._opts = next;
    if (runsChanged) this._runs = next.runs;
    this._client.setConfig(this._clientCfg());
    if (urlChanged && this._enabled) void this.checkService();
    if (tracksChanged) {
      if (next.tracks) void this._readTracks();
      this._draw();
    }
    // 4 Dec 2026: a setting the scenario was gathered with changed: say so, and Run waits for Gather again
    this._checkStale(false);
    this._render();
  }

  // ── 4 Dec 2026 (the audit): the snapshot a scenario is gathered from ──

  /** H, D Day and the zone as Gather takes them (the Aprc's when it is on, else the settings), and where each came from. */
  private _effClock(): { hLocal: string; dDay: string | undefined; utc: number; src: { h: string; dDay?: string; zone: string } } {
    const clock = this._host.aprcClock() ?? {};
    const o = this._opts, d = DEFAULT_WARGAME_OPTIONS;
    const aprcH = typeof clock.hHour === 'string' && /^\d{2}:\d{2}$/.test(clock.hHour);
    const aprcD = typeof clock.dDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(clock.dDay);
    const aprcZ = typeof clock.utcOffsetH === 'number' && Number.isFinite(clock.utcOffsetH);
    const word = (fromAprc: boolean, v: unknown, def: unknown) => (fromAprc ? "the Aprc's" : v === def ? 'the default' : 'your setting');
    const dDay = aprcD ? (clock.dDay as string) : o.dDay || undefined;
    return {
      hLocal: aprcH ? (clock.hHour as string) : o.hLocal,
      dDay,
      utc: aprcZ ? (clock.utcOffsetH as number) : o.utcOffsetH,
      src: { h: word(aprcH, o.hLocal, d.hLocal), ...(dDay ? { dDay: word(aprcD, o.dDay, d.dDay) } : {}), zone: word(aprcZ, o.utcOffsetH, d.utcOffsetH) },
    };
  }

  /** The settings that feed the scenario, each as JSON by the label the stale notice names. */
  private _settingsKeys(): Record<string, string> {
    const o = this._opts, e = this._effClock();
    const j = (v: unknown) => JSON.stringify(v ?? null);
    return {
      dataset: j(o.dataset), H: j(e.hLocal), 'D Day': j(e.dDay), zone: j(e.utc), window: j([o.fromH, o.toH]), ground: j([o.ground, o.pWet]),
      visibility: j(o.visibility), 'area margin': j(o.areaMarginM), 'your figures': j(o.inputs), 'bridge classes': j([o.bridgeClasses, this._bridgeAnswers]),
      'En follow-up': j(o.wdrFollowUp), 'DL hold': j(o.szHold),
    };
  }

  /** The inputs as they are now (null when the map cannot be read). */
  private _snapNow(records?: PlanRecord[] | null, check?: unknown): Omit<Snapshot, 'at' | 'source'> | null {
    try {
      const recs = records ?? this._host.records() ?? [];
      let limits = '';
      try { limits = JSON.stringify(this._host.limits() ?? null); } catch { limits = ''; }
      const now = { map: mapKey(recs), settings: this._settingsKeys(), aprc: limits, guide: !!this._host.guide()?.isEnabled, check: check === undefined ? this._host.planCheck() : check };
      this._lastMap = now.map;
      return now;
    } catch (err) {
      console.warn('[Wargame] snapshot', err);
      return null;
    }
  }

  /** Compare the gathered scenario's snapshot with the inputs now; the reasons it is stale ([] while it matches). */
  private _checkStale(render = true): string[] {
    if (!this._snap || !this._built?.scenario) {
      if (this._stale.length) { this._stale = []; if (render) this._render(); }
      return [];
    }
    const why = staleReasons(this._snap, this._snapNow());
    const changed = why.join('|') !== this._stale.join('|');
    this._stale = why;
    if (changed && render) this._render();
    return why;
  }

  /** While the board is open on Start or the Board, look for map and setting changes every 2 s (nothing while closed). */
  private _watchStale(on: boolean): void {
    if (this._staleTimer) { clearInterval(this._staleTimer); this._staleTimer = null; }
    if (!on || typeof setInterval === 'undefined') return;
    this._staleTimer = setInterval(() => {
      if (!this._enabled || !this._board.isOpen || this._busy !== '' || !this._snap) return;
      const v = this._board.view;
      if (v === 'start' || v === 'board') this._checkStale();
    }, 2000);
  }

  /** The gathered scenario is stale: why, in words (for the board and hosts). */
  get stale(): string[] {
    return this._stale.slice();
  }

  /** The readback the Start view prints before Run (for the board and hosts). */
  preflight(): PreflightRow[] {
    return preflightRows(this._built?.scenario ?? null, {
      info: this._info, match: this._client.availability === 'available' ? this._match : null, runs: this._runs, maxRuns: this._opts.maxRuns, seed: this._opts.seed,
      sources: this._exampleId ? {} : this._sources, example: !!this._exampleId,
    });
  }

  enable(): void {
    if (this._enabled) return;
    this._enabled = true;
    if (!this._keyBound && typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKey, true);
      this._keyBound = true;
    }
    void this.checkService();
    this._watchStale(true);
    const show = this._shownRun();
    if (show) void this._resume(show);
  }

  /** 7 Dec 2026: the run to show on opening: the one on the board when the plan was saved, else the newest. */
  private _shownRun(): string | null {
    const last = this._savedLast;
    if (last && this._history.some((h) => h.run === last)) return last;
    return this._history[this._history.length - 1]?.run ?? null;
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
    this._watchStale(false);
    this._cells.close();
    this._analyst.close();
    this._board.close();
    this._notice?.hide();
    this._stopPlay(false);
    if (this._stateTimer) clearTimeout(this._stateTimer);
    this._stateTimer = null;
    this._map.clear();
  }

  destroy(): void {
    this.disable();
    this._cells.destroy();
    this._analyst.destroy();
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
      else this._checkStale();
      if (this._board.view === 'cells') void this._cells.open();
      if (this._board.view === 'analyst') void this._analyst.open();
    } else {
      this._stopPlay(false);
      this._cells.close();
      this._analyst.close();
      this._board.close();
      this._draw();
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
    // phase 8: the Cells view follows its game only while it is open
    if (v === 'cells') void this._cells.open();
    else this._cells.close();
    // phase 8: the Analyst view follows a batch only while it is open
    if (v === 'analyst') void this._analyst.open();
    else this._analyst.close();
    this._draw();
    // phase 5: compare again when the runs behind the last comparison have changed
    if (v === 'compare' && this._run && this._compareKey !== this._compareKeyNow()) void this.compare();
    if (v === 'start') void this.listExamples();
    if (v === 'start' && !this._built && this._busy === '') void this.gather();
    else if (v === 'start' || v === 'board') this._checkStale();
  }

  /** The example scenarios PAMS8 ships (local.examplesUrl/index.json), read once. */
  async listExamples(): Promise<WargameExample[]> {
    if (this._examples) return this._examples;
    const idx = parse(await fetchBytes(`${this._opts.local.examplesUrl}/index.json`, 5000));
    const list: unknown[] = Array.isArray(idx?.examples) ? idx.examples : [];
    this._examples = list
      .filter((e: any) => e && typeof e.id === 'string' && typeof e.file === 'string' && /^[\w.-]+\.json$/.test(e.file))
      .map((e: any) => ({
        id: e.id, file: e.file, plan: typeof e.plan === 'string' && /^[\w.-]+\.json$/.test(e.plan) ? e.plan : null, name: String(e.name ?? e.id), kind: String(e.kind ?? ''), courses: Number(e.courses) || 0, about: String(e.about ?? ''),
        terrain: e.terrain && typeof e.terrain.checked === 'string' ? { checked: e.terrain.checked, bundle: typeof e.terrain.bundle === 'string' ? e.terrain.bundle : null } : null,
        terrainFile: typeof e.terrainFile === 'string' && /^[\w.-]+\.json$/.test(e.terrainFile) ? e.terrainFile : null,
      }));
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
  async useExample(id: string, gates?: 'geometry' | 'terrain'): Promise<Built | null> {
    if (!this._enabled) return null;
    const ex = (await this.listExamples()).find((e) => e.id === id);
    if (!ex) return null;
    const base = this._opts.local.examplesUrl;
    const g = gates ?? this._opts.exampleGates;
    const file = exampleFileFor(ex, g);
    const [sc, planDoc] = await Promise.all([
      fetchBytes(`${base}/${file}`).then(parse) as Promise<Scenario | null>,
      ex.plan ? fetchBytes(`${base}/${ex.plan}`).then(parse) : Promise.resolve(null),
    ]);
    if (!sc || !Array.isArray(sc.courses) || !Array.isArray(sc.units)) {
      this._error = `Could not read the example ${file}.`;
      this._render();
      return null;
    }
    const o = this._opts.dataset;
    sc.data = { bundle: o.bundle, ...(o.orbat ? { orbat: o.orbat } : {}), ...(o.doctrine ? { doctrine: o.doctrine } : {}) };
    // phase 13: an example's covering troops' battle holds its DLs by the rule set now (wargame.szHold)
    const szDls = holdSz(sc, this._opts.szHold);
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
    this._exGates = ex.terrainFile ? (file === ex.terrainFile ? 'terrain' : 'geometry') : null;
    this._problems = null;
    this._error = null;
    const own = sc.units.filter((u) => u.side === 'own').length;
    this._built = {
      scenario: sc,
      missing: [],
      notes: [
        !ex.terrain
          ? 'An example: its units and the En are real symbols on the map (a doctrinal plan per course, or your own plan as drawn); each course is gated by Check my plan on that course, geometry only (no terrain).'
          : file === ex.terrainFile
            ? `An example: its units and the En are real symbols on the map (a doctrinal plan per course, or your own plan as drawn); each course is gated by Check my plan on that course with the terrain (checked ${ex.terrain.checked}${ex.terrain.bundle ? `, terrain data built ${ex.terrain.bundle.slice(0, 10)}` : ''}): a course with a failed row is stopped. Its Own moves are that check's what-if.`
            : `An example: its units and the En are real symbols on the map (a doctrinal plan per course, or your own plan as drawn); each course is gated by Check my plan on that course, geometry only (ground rows not checked), so every course plays. Its Own moves are the what-if of the same check with the terrain (checked ${ex.terrain.checked}); Gates: With the terrain plays the terrain check's rows.`,
        ...notes,
        'Gather again reads what is on the map then; "The plan on the map" takes the example\'s symbols off.',
      ],
      counts: { own, en: sc.units.length - own, courses: sc.courses.length, options: sc.enOptions?.length ?? 0, gates: sc.courses.reduce((n, c) => n + (c.gates?.length ?? 0), 0), ...(szDls != null ? { szDls } : {}) },
    };
    // 4 Dec 2026: the example as written is the snapshot: moving its symbols makes it stale (Gather again plays them as moved)
    const now = this._snapNow();
    this._snap = now ? { ...now, at: Date.now(), source: 'example' } : null;
    this._stale = [];
    this._sources = {};
    const ring = sc.area?.ring ?? [];
    if (ring.length >= 3) this._fit(ring);
    this._render();
    return this._built;
  }

  /**
   * Phase 13: how long a DL of the covering troops' battle holds (wargame.szHold), set from the Start view: the plan on
   * the map is gathered again; an example in play takes it on its scenario as it is.
   */
  setSzHold(h: 'turn' | 'outflank' | 'reach'): void {
    if (h !== 'turn' && h !== 'outflank' && h !== 'reach') return;
    this._opts = { ...this._opts, szHold: h };
    if (this._exampleId && this._built?.scenario) {
      holdSz(this._built.scenario, h);
      this._render();
    } else void this.gather();
  }

  /** Take the example's symbols off the map (one undo step), if one is placed. */
  clearExample(): void {
    const ids = this._exGraphics.map((g) => g?.attributes?.id).filter((x) => x != null).map(String);
    this._exGraphics = [];
    this._exGates = null;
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
    // phase 7: Esc first stops picking a place on the map
    if (e.key === 'Escape' && this._map.picking) {
      e.preventDefault();
      e.stopPropagation();
      this._map.pick(null);
      this._draft.picking = '';
      this._cells.pickCancelled();
      this._render();
      return;
    }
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
    } else if (e.key === 'Escape' && this._board.isOpen && this._board.closeMenu()) {
      // 4 Dec 2026: Esc closes the board's More menu first
      e.preventDefault();
      e.stopPropagation();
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
        mode: open ? `Wargame: ${VIEW_LABEL[this._board.view] ?? this._board.view}` : 'Wargame board closed',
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

  /**
   * Change B: Check my plan on each built plan on the map (by pbPlanId), headless, through the host; null when the host
   * has no per-course check (then only the last check is read). The reports, and why a course got none.
   */
  private _courseChecks(records: PlanRecord[]): { checks: Record<string, unknown> | null; why: Record<string, string> } {
    const why: Record<string, string> = {};
    const fn = this._host.checkCourse;
    if (!fn) return { checks: null, why };
    const ids: string[] = [];
    for (const r of records) {
      const p = String((r as any)?.attrs?.pbPlanId ?? '');
      if (p && !ids.includes(p)) ids.push(p);
    }
    if (!ids.length) return { checks: null, why };
    const checks: Record<string, unknown> = {};
    for (const id of ids) {
      let r: { report: unknown | null; note: string } | null = null;
      try {
        r = fn(id);
      } catch (err) {
        console.warn('[Wargame] course check', err);
      }
      if (r?.report) checks[id] = r.report;
      else why[id] = r?.note || 'its plan check could not be run';
    }
    return { checks, why };
  }

  /** Gather the scenario from the map: records, each course's plan check, the Ground Guide's approaches, the Aprc. */
  /**
   * Gather the scenario from the map. 7 Dec 2026: a Gather already running is joined, never started twice (two builds
   * racing to set the scenario and its snapshot).
   */
  gather(): Promise<Built | null> {
    if (!this._enabled) return Promise.resolve(null);
    this._gathering ??= this._gather().finally(() => { this._gathering = null; });
    return this._gathering;
  }

  private async _gather(): Promise<Built | null> {
    if (!this._enabled) return null;
    this._busy = 'gathering';
    this._exampleId = null;
    this._exGates = null;
    this._problems = null;
    this._render();
    try {
      const records = this._host.records() ?? [];
      const check: any = this._host.planCheck();
      // 4 Dec 2026: the snapshot is taken from the same reads the scenario is built from
      const snapAt = Date.now();
      const snapNow = this._snapNow(records, check);
      // change B: Check my plan on each built course, so every course has gates of its own
      const per = this._courseChecks(records);
      let apchs: any = null;
      const guide = this._host.guide();
      const centre: LonLat | null = planCentre(records);
      if (guide?.isEnabled && centre && typeof guide.ipbApproachesAround === 'function') {
        const readFor = (check ?? Object.values(per.checks ?? {})[0])?.task === 'attack' ? 'attack' : 'defence';
        apchs = await withTimeout(guide.ipbApproachesAround(centre, { readFor, extras: true }), 30000);
      }
      // phase 6: the air avenues the Ground Guide's IPB air reading holds now (Extended View on, its air reading on)
      let air: any = null;
      try { air = guide?.isEnabled && typeof guide.ipbAir === 'function' ? guide.ipbAir() : null; } catch { air = null; }
      const clock = this._host.aprcClock() ?? {};
      const o = this._opts;
      const eff = this._effClock();
      const hLocal = eff.hLocal, dDay = eff.dDay, utc = eff.utc;
      const bundle = this._info?.data?.bundles?.[o.dataset.bundle];
      const ds = { bundle: o.dataset.bundle, orbat: o.dataset.orbat || undefined, doctrine: o.dataset.doctrine || undefined };
      if (this._info && ds.orbat && !this._info.data.orbats?.[ds.orbat]) ds.orbat = undefined;
      if (this._info && ds.doctrine && !this._info.data.doctrine?.[ds.doctrine]) ds.doctrine = undefined;
      if (!this._droneTypes) {
        const t = droneTypesFrom(parse(await fetchBytes(`${o.local.doctrineUrl.replace(/\/+$/, '')}/WargameDoctrine.json`)));
        if (t.length) this._droneTypes = t;
      }
      if (!this._attackFig) {
        const f = attackFiguresFrom(parse(await fetchBytes(`${o.local.doctrineUrl.replace(/\/+$/, '')}/PlanDoctrine.json`)));
        if (f.assyFromObjMaxM != null && f.counterFromM != null) this._attackFig = f;
      }
      if (!this._wdrFig) {
        const f = withdrawalFiguresFrom(parse(await fetchBytes(`${o.local.doctrineUrl.replace(/\/+$/, '')}/PlanDoctrine.json`)));
        if (f.programmeMin != null) this._wdrFig = f;
      }
      this._built = buildScenario({
        records,
        check,
        checks: per.checks,
        checkWhy: per.why,
        apchs,
        air,
        limits: this._host.limits(),
        options: {
          dataset: ds, hLocal, dDay, utcOffsetH: utc, fromH: o.fromH, toH: o.toH, ground: o.ground, pWet: o.pWet,
          visibility: o.visibility, movers: bundle?.profiles ?? null, maxAreaKm2: this._info?.limits?.maxAreaKm2 ?? null,
          rainOdds: bundle ? (bundle.grids ?? []).includes('rain') : null,
          areaMarginM: o.areaMarginM, inputs: o.inputs,
          bridgeClasses: [...o.bridgeClasses, ...this._bridgeAnswers],
          droneTypes: this._droneTypes,
          attack: this._attackFig,
          withdrawal: this._wdrFig,
          wdrFollowUp: o.wdrFollowUp,
          szHold: o.szHold,
        },
      });
      if (clock.hHour && hLocal === clock.hHour) this._built.notes.push(`H is the Aprc's (${hLocal}).`);
      const dflt = DEFAULT_WARGAME_OPTIONS;
      const word = (v: unknown, def: unknown) => (JSON.stringify(v) === JSON.stringify(def) ? 'the default' : 'your setting');
      this._sources = { ...eff.src, ground: word([o.ground, o.pWet], [dflt.ground, dflt.pWet]), visibility: word(o.visibility, dflt.visibility), window: word([o.fromH, o.toH], [dflt.fromH, dflt.toH]) };
      this._snap = snapNow ? { ...snapNow, at: snapAt, source: 'map' } : null;
      this._stale = [];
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
    // 4 Dec 2026: never run a snapshot the map or the settings have left behind: Gather again first
    if (this._checkStale(false).length) {
      this._board.setView('start');
      this._render();
      return null;
    }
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
      this._runClocks.set(id, sc.clock);
      if (this._snap) {
        const c = this._built?.counts;
        this._runSnaps.set(id, { at: this._snap.at, source: this._snap.source, map: this._snap.map,
          label: this._exampleId ? `the example ${sc.name} as written` : `the plan on the map${c ? ` (${c.own} Own, ${c.en} En units, ${c.courses} course${c.courses === 1 ? '' : 's'})` : ''}` });
      }
      this._history.push({ run: id, name: sc.name, createdAt: new Date().toISOString() });
      if (this._history.length > 50) this._history.splice(0, this._history.length - 50);
      this._clockH = 0;
      this._map.clear();
      this._draft = Wargame._emptyDraft(this._opts.reportErrorM);
      this._startFollowing(id, false);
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
    this._followId = id;
    const mine = () => this._followId === id;
    const refresh = async () => { const s = await this._client.status(id); if (s.ok && mine()) { this._run = s.data; this._render(); } };
    void refresh();
    this._unwatch = this._client.watch(id, {
      onStage: (e) => {
        if (!mine()) return;
        if (this._run) this._run = { ...this._run, status: 'running', stage: e.stage, done: e.stage === 'runs' ? e.done : this._run.done };
        else void refresh();
        this._render();
      },
      onFindings: (set) => {
        if (!mine()) return;
        this._set = set;
        if (this._run) this._run = { ...this._run, basedOn: set.basedOn, steady: set.steady, rev: set.rev };
        this._render();
        this._readState(400); // the picture at the clock time, over the runs this set rests on
        if (this._detail && this._board.view === 'finding') void this.openFinding(this._detail.id, false);
        this._checkAlarm();
      },
      onStatus: (s) => { if (!mine()) return; this._run = s; this._render(); },
      onEnd: () => { if (!mine()) return; void refresh(); this._unwatch = null; },
      onMode: (m) => { if (!mine()) return; this._mode = m; this._render(); },
    });
  }

  /** Pick up a run named in a reopened plan: its status and findings again from the service. */
  private async _resume(id: string): Promise<void> {
    this._followId = id;
    const s = await this._client.status(id);
    // another run was started or opened while this one was asked for: leave the board to it
    if (!s.ok || this._followId !== id) return;
    this._run = s.data;
    if (s.data.status === 'running' || s.data.status === 'queued') this._follow(id);
    else {
      const f = await this._client.findings(id);
      if (this._followId !== id) return;
      if (f.ok) this._set = f.data;
      if (this._set) this._readState(0);
    }
    this._render();
    this._checkAlarm();
  }

  /**
   * 7 Dec 2026: the clock of the run on the board (H, zone, window), else the last run's, else the gathered scenario's.
   * The findings, the alarm, the Aprc text and the battle clock all read H from here, so they never disagree.
   */
  private _runClock(): Scenario['clock'] | null {
    const id = this._run?.run ?? this._followId;
    return (id ? this._runClocks.get(id) : undefined) ?? this._lastScenario?.clock ?? this._built?.scenario?.clock ?? null;
  }

  /** H (local) of the run on the board. */
  private _runH(): string {
    return this._runClock()?.hLocal ?? this._opts.hLocal;
  }

  /** The clock's window: the run's fromH..toH. */
  private _window(): { fromH: number; toH: number } {
    const c = this._runClock();
    const fromH = Number.isFinite(c?.fromH) ? (c!.fromH as number) : this._opts.fromH;
    const toH = Number.isFinite(c?.toH) ? (c!.toH as number) : this._opts.toH;
    return { fromH, toH: Math.max(fromH + 1, toH) };
  }

  /** Move the battle clock (hours from H); the picture is read once the clock rests. */
  setClock(h: number): void {
    if (!Number.isFinite(h)) return;
    this._stopPlay(false); // the user took the clock
    const w = this._window();
    this._clockH = Math.max(w.fromH, Math.min(w.toH, Math.round(h * 4) / 4));
    this._map.setClock(this._clockH); // the units ride their ways at once; the En's areas once the slider rests
    this._render();
    this._readState(250);
    this._checkAlarm();
  }

  /** 4 Dec 2026: Play the battle clock from where it is (from the window's start once at its end), or pause it. */
  togglePlay(): void {
    if (this._play) this._stopPlay(true);
    else this._startPlay();
  }

  /** 4 Dec 2026: the battle clock is playing. */
  get playing(): boolean {
    return !!this._play;
  }

  private _startPlay(): void {
    if (this._play || !this._set || !this._run || typeof requestAnimationFrame !== 'function') return;
    const w = this._window();
    if (this._clockH >= w.toH - 1e-6) this._clockH = w.fromH;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._play = { raf: 0, last: now, stateAt: 0, renderAt: 0 };
    const frame = (t: number) => {
      const p = this._play;
      if (!p) return;
      const { h, done } = playStep(this._clockH, t - p.last, this._opts.playSpeedH, this._window().toH);
      p.last = t;
      this._clockH = h;
      this._map.setClock(h);
      // the board shows the clock only in its Board view: patched in place about ten times a second
      if (t - p.renderAt > 100 && this._board.view === 'board') { p.renderAt = t; this._render(); }
      // the En's areas: the picture read again as soon as the last one is in (no more often than every 400 ms)
      if (!this._stateInFlight && t - p.stateAt > 400) { p.stateAt = t; void this._fetchState(true); }
      if (done) { this._stopPlay(true); return; }
      p.raf = requestAnimationFrame(frame);
    };
    this._play.raf = requestAnimationFrame(frame);
    this._render();
  }

  /** Stop Play; settle: show the board again in full and read the picture at the clock time it stopped at. */
  private _stopPlay(settle: boolean): void {
    const p = this._play;
    if (!p) return;
    this._play = null;
    if (p.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(p.raf);
    if (!settle) return;
    this._render();
    this._readState(0);
    this._checkAlarm();
  }

  /** 4 Dec 2026: the run's tracks, read once for the runs the findings rest on (again when a set rests on more). */
  private async _readTracks(): Promise<void> {
    const id = this._run?.run;
    const n = this._set?.basedOn ?? 0;
    if (!this._opts.tracks || !id || n < 1) return;
    const key = `${id}@${n}`;
    if (key === this._tracksKey) return;
    this._tracksKey = key;
    const r = await this._client.tracks(id);
    if (this._tracksKey !== key) return; // another run, or more runs, since
    if (r.ok) this._tracks = r.data;
    else {
      this._tracksKey = ''; // a service without GET tracks, or the runs no longer held: the dots from the picture as before
      this._tracks = null;
    }
    this._draw();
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

  private async _fetchState(quiet = false): Promise<void> {
    const id = this._run?.run;
    if (!id || !this._set || this._set.basedOn < 1) return;
    const seq = ++this._stateSeq;
    // quiet (while Play runs): no "reading…" and no board redraw before the answer
    if (!quiet) {
      this._stateBusy = true;
      this._render();
    }
    this._stateInFlight = true;
    const r = await this._client.state(id, this._clockH);
    if (seq === this._stateSeq) this._stateInFlight = false;
    if (seq !== this._stateSeq || this._run?.run !== id) return; // a later clock time, or another run, was asked for
    this._stateBusy = false;
    if (r.ok) {
      this._state = r.data;
      this._stateErr = null;
      this._held = true;
      void this._readTracks();
    } else {
      if (r.reason === 'conflict') this._held = false;
      this._stateErr = r.reason === 'conflict' ? 'The service restarted since this run and no longer holds its runs: the picture, the sample runs and Compare need them. The findings above are as recorded. Replay the run to see the rest.' : `No picture: ${r.error}`;
    }
    this._draw();
    if (!quiet || this._board.view === 'board') this._render();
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
    // phase 8: while the Cells view is open the map shows the picture this key is given, and the orders not yet sent
    if (this._board.isOpen && this._board.view === 'cells') {
      this._map.setTracks(null);
      this._map.draw(this._cells.mapState(), null);
      this._map.setHandles([], null);
      this._map.setReport(null);
      this._map.setOrders(this._cells.orderLines());
      return;
    }
    const f = this._board.view === 'finding' && this._detail
      ? this._detail.data?.finding ?? this._set?.findings.find((x) => x.id === this._detail!.id) ?? null
      : null;
    // 4 Dec 2026: every unit's way, solid to the clock time (the tracks of the run on the board)
    this._map.setClock(this._clockH);
    this._map.setTracks(this._opts.tracks && this._run && this._tracksKey.startsWith(`${this._run.run}@`) ? this._tracks : null, this._opts.trackTimes);
    this._map.draw(this._state, f);
    // phase 7: while the Report view is open, the report's place, the orders not yet sent, the Own units to drag
    const d = this._draft;
    const inReport = this._board.isOpen && this._board.view === 'report' && !!this._run;
    if (!inReport) {
      this._map.setHandles([], null);
      this._map.setOrders([]);
      this._map.setReport(null);
      if (d.picking) { this._map.pick(null); d.picking = ''; }
      return;
    }
    const sc = this._lastScenario;
    const course = (sc?.courses ?? []).find((c) => c.id === d.course) ?? sc?.courses[0];
    const inCourse = new Set(course?.units ?? []);
    const placeOf = (id: string, at: LonLat): LonLat => (this._state?.units ?? []).find((u) => u.id === id && u.side === 'own')?.at ?? at;
    const own = (sc?.units ?? []).filter((u) => u.side === 'own' && (!course || inCourse.has(u.id)));
    this._map.setHandles(d.drag ? own.map((u) => ({ id: u.id, label: u.label || u.id, at: placeOf(u.id, u.at) })) : [],
      d.drag ? (id, at) => { this._order(id, at); this._draw(); this._render(); } : null);
    this._map.setOrders(d.orders.map((o) => {
      const u = own.find((x) => x.id === o.unit) ?? (sc?.units ?? []).find((x) => x.id === o.unit);
      return { label: o.label, from: u ? placeOf(u.id, u.at) : o.to, to: o.to };
    }));
    this._map.setReport(d.at ? { at: d.at, errorM: d.errorM } : null);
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
    if (!this._history.length && !this._bridgeAnswers.length) return null;
    // last: the run on the board (an older run opened, or a branch's parent), else the newest
    const shown = this._run?.run ?? this._followId;
    const last = shown && this._history.some((h) => h.run === shown) ? shown : this._history[this._history.length - 1]?.run ?? null;
    const out: WargamePlanExtra = { runs: this._history.slice(), last, scenario: this._lastScenario };
    if (this._bridgeAnswers.length) out.bridges = this._bridgeAnswers.map((b) => ({ ...b, at: [b.at[0], b.at[1]] as LonLat }));
    const kept = new Set(this._history.map((h) => h.run));
    const snaps = Object.fromEntries([...this._runSnaps].filter(([id]) => kept.has(id)));
    if (Object.keys(snaps).length) out.snaps = snaps;
    const clocks = Object.fromEntries([...this._runClocks].filter(([id]) => kept.has(id)));
    if (Object.keys(clocks).length) out.clocks = clocks;
    if (Object.keys(this._compare.weights).length) out.weights = { ...this._compare.weights };
    if (this._rankUnchecked) out.rankUnchecked = true;
    return out;
  }

  /**
   * 2 Dec 2026: the planner's answer to a Bridges to confirm ask: the bridge's military load class (1-150), kept with
   * the plan and sent as scenario bridges[] from the next run. An empty value takes the answer back. Returns why not.
   */
  answerBridge(askId: string, value: string): string | null {
    const ask = (this._set?.findings ?? []).flatMap((f) => f.asks ?? []).find((a) => a.id === askId && a.kind === 'bridgeClass');
    if (!ask) return 'That bridge is no longer asked about.';
    const same = (p: LonLat) => Math.abs(p[0] - ask.at[0]) < 1e-5 && Math.abs(p[1] - ask.at[1]) < 1e-5;
    const t = String(value ?? '').trim();
    if (!t) {
      this._bridgeAnswers = this._bridgeAnswers.filter((b) => !same(b.at));
      this._showNotice(`${ask.label}: your class taken back. Run again to use the map's record.`);
      return null;
    }
    const n = Number(t.replace(/^(?:cl(?:ass)?|mlc)\s*/i, ''));
    if (!Number.isFinite(n) || n < 1 || n > 150) {
      this._showNotice(`${ask.label}: "${t}" is not a load class (1 to 150).`);
      return 'not a load class';
    }
    this._bridgeAnswers = [...this._bridgeAnswers.filter((b) => !same(b.at)), { at: [ask.at[0], ask.at[1]], class: Math.round(n), label: ask.label }];
    this._showNotice(`${ask.label}: class ${Math.round(n)} taken. Run again to use it (it rides with the plan from now on).`);
    return null;
  }

  /** 2 Dec 2026: the bridge classes the planner gave on the board. */
  bridgeAnswers(): Array<{ at: LonLat; class: number; label?: string }> {
    return this._bridgeAnswers.map((b) => ({ ...b, at: [b.at[0], b.at[1]] as LonLat }));
  }

  loadPlanExtra(data: unknown): boolean {
    const d = data as Partial<WargamePlanExtra> | null;
    if (!d || !Array.isArray(d.runs)) return false;
    this._history = d.runs.filter((r) => r && typeof r.run === 'string' && /^r-\d{4,9}$/.test(r.run)).map((r) => ({ run: r.run, name: String(r.name ?? ''), createdAt: String(r.createdAt ?? '') }));
    this._lastScenario = (d.scenario as Scenario) ?? null;
    this._bridgeAnswers = cleanBridgeClasses(d.bridges);
    const kept = new Set(this._history.map((h) => h.run));
    this._savedLast = typeof d.last === 'string' && kept.has(d.last) ? d.last : null;
    this._runSnaps.clear();
    for (const [id, s] of Object.entries(d.snaps ?? {})) {
      if (kept.has(id) && s && typeof s.map === 'string' && typeof s.label === 'string' && Number.isFinite(s.at)) {
        this._runSnaps.set(id, { at: s.at, source: s.source === 'example' ? 'example' : 'map', map: s.map, label: s.label });
      }
    }
    this._runClocks.clear();
    for (const [id, c] of Object.entries(d.clocks ?? {})) {
      if (kept.has(id) && c && typeof c.hLocal === 'string' && Number.isFinite(c.fromH) && Number.isFinite(c.toH)) this._runClocks.set(id, c);
    }
    const weights: Record<string, number> = {};
    for (const [m, w] of Object.entries(d.weights ?? {})) if (typeof w === 'number' && Number.isFinite(w)) weights[m] = Math.max(0, Math.min(3, Math.round(w)));
    this._compare = { ...this._compare, weights };
    this._rankUnchecked = d.rankUnchecked === true;
    const show = this._shownRun();
    if (this._enabled && show) void this._resume(show);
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
      exampleGates: this._exGates,
      szHold: this._opts.szHold,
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
      hLocal: this._runH(),
      stream: this._run?.stream ?? null,
      busy: this._busy,
      guide: !!g?.isEnabled,
      clock: this._set && this._run ? { ...this._window(), h: this._clockH, state: this._state, busy: this._stateBusy, error: this._stateErr,
        playing: !!this._play, speedH: this._opts.playSpeedH } : null,
      detail: this._detail,
      mapOn: this._mapOn,
      compare: this._compare,
      notice: this._boardNote,
      bridgeAnswers: this._bridgeAnswers,
      aprcText: this._aprcFallback,
      // change A: the Aprc is on and takes the forecast as drafted paragraphs
      aprcOn: !!this._host.takeAprc && this._host.aprcClock() !== null,
      // phase 6: which models the service holds off for want of cited figures
      models: this._client.availability === 'available' ? (this._info?.models ?? null) : null,
      // phase 7: the Report view, and the decisions due at the clock time
      report: this._reportView(),
      alarm: this._alarmState(),
      cells: this._board.view === 'cells' ? this._cells.view() : null,
      analyst: this._board.view === 'analyst' ? this._analyst.view() : null,
      // 4 Dec 2026 (the audit): the snapshot left behind, the readback before Run, what the run on the board was
      // gathered from, whether the service still holds its runs, and the switch for courses not checked
      stale: this._stale,
      // cheap, and a change of view repaints the last state: worked out on every render, not only on Start
      preflight: this._built?.scenario ? this.preflight() : null,
      snapshot: this._snapView(),
      held: this._held,
      replaying: this._replaying,
      rankUnchecked: this._rankUnchecked,
    });
  }

  /** What the run on the board was gathered from, and whether the map has changed since (null: not known here). */
  private _snapView(): BoardState['snapshot'] {
    const id = this._run?.run;
    if (!id) return null;
    const s = this._runSnaps.get(id);
    const t = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
    if (!s) return { text: `Run ${id}${this._run?.replayOf ? `, a replay of ${this._run.replayOf}` : ''}: the scenario it was sent, kept with the run${this._run?.createdAt ? ` (${this._run.createdAt.slice(0, 16).replace('T', ' ')} UTC)` : ''}.`, changed: false };
    return { text: `Run ${id}${this._run?.replayOf ? `, a replay of ${this._run.replayOf}` : ''}: gathered at ${t(s.at)} from ${s.label}.`, changed: s.source === 'map' && !!this._lastMap && this._lastMap !== s.map };
  }

  /** The decision alarm for the board: due within alarmMin of the clock, and passed. */
  private _alarmState(): BoardState['alarm'] {
    const min = this._opts.alarmMin;
    if (!this._set || !this._run) return null;
    const hLocal = this._runH();
    const { due, passed } = dueSoon(this._set, this._clockH, min > 0 ? min : -1);
    return { due: due.map((d) => ({ id: d.f.id, title: d.f.title, minutes: d.minutes, text: alarmText(d, hLocal) })), passed: passed.map((f) => f.id), alarmMin: min };
  }
}
