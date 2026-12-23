// WargameBoard.ts -- the Wargame board, docked at the map's foot (as the Move Planner's panel). Views: Board (what the
// findings rest on, Stop here, the battle clock, a tile per course with its gates, the decision list), Start (the
// scenario gathered from the map, what is missing, the runs to play, Run), Finding (one finding opened: answer,
// why, fails when, levers, proof, the sample runs), Compare (phase 5: the courses side by side, your weights), Report
// (phase 7: a new report, orders and moves set off, sent as a branch of the run) and Air (phase 6: the air defence's
// cover of each air avenue, close air support and what gets through the AD), Cells (phase 8: two-sided play) and Analyst
// (phase 8: a batch of variations, what happened against the forecasts, the calibration report). A branch's Board says
// what changed.
// It renders what the engine hands it; every text from the map, the user or the service goes through esc().

import { ensureTokensCss, TONE } from '../GroundGuide/GroundGuideTokens';
import { CLOCK_CSS, clockHtml, type ClockView } from './WargameClock';
import type { CompareResult, Finding, FindingDetail, FindingSet, LonLat, Picture, Problem, Proof, RunStatus, StreamSettings } from './WargameContract';
import type { Built } from './WargameScenario';
import type { CellsView } from './WargameCells';
import type { AnalystView } from './WargameAnalyst';
import { branchHead, cellWord, changeTone, compareStanding, decideWords, esc, forecastKindWord, gateTally, gateTone, gateWord, hClock, localClock, oddsLabel, oddsText, restsOn, spanText, statusText, tenths, trustWord, type DataMatch, type PreflightRow } from './WargameFormat';

export type BoardView = 'board' | 'start' | 'finding' | 'compare' | 'report' | 'air' | 'cells' | 'analyst';
export const BOARD_VIEWS: BoardView[] = ['start', 'board', 'compare', 'report', 'finding', 'air', 'cells', 'analyst'];
export const VIEW_LABEL: Record<BoardView, string> = { board: 'Board', start: 'Start', finding: 'Finding', compare: 'Compare', report: 'Report', air: 'Air', cells: 'Cells', analyst: 'Analyst' };
/**
 * 4 Dec 2026 (the audit): the main path stays in the tab row (review the scenario, the forecast, compare the courses,
 * rehearse a report as a branch); Finding shows while a finding is open; the views used less often sit under More.
 */
export const PRIMARY_VIEWS: BoardView[] = ['start', 'board', 'compare', 'report'];
export const MORE_VIEWS: BoardView[] = ['air', 'cells', 'analyst'];
const MORE_WHAT: Partial<Record<BoardView, string>> = {
  air: 'AD cover, close air support, what gets through the AD',
  cells: 'Two-sided play: Blue, Red and White cells',
  analyst: 'Batches of variants, what happened, calibration',
};

/**
 * Phase 7: the Report view's state: the report being written, the orders not yet sent (drag a unit or pick its new
 * place), the planned moves to set off now, and what the branch would continue.
 */
export interface ReportView {
  /** The run a branch continues (the run on the board), whether it has ended, and the clock time it would branch at. */
  parent: { run: string; done: boolean; basedOn: number } | null;
  atH: number;
  /** Who was seen: "" any En, "unit:<id>", "kind:<mover>". */
  who: string;
  option: string;
  at: LonLat | null;
  errorM: number;
  seenAtH: number;
  confidence: 'confirmed' | 'likely' | 'doubtful';
  text: string;
  label: string;
  course: string;
  orders: Array<{ unit: string; label: string; to: LonLat }>;
  setOff: string[];
  /** What the scenario offers to choose from. */
  enUnits: Array<{ id: string; label: string }>;
  ownUnits: Array<{ id: string; label: string }>;
  kinds: string[];
  options: Array<{ id: string; label: string }>;
  courses: Array<{ id: string; label: string }>;
  moves: Array<{ id: string; label: string; course: string }>;
  /** "" not picking; "report"; "order:<unit id>". */
  picking: string;
  drag: boolean;
  busy: boolean;
  error: string | null;
}

/** Phase 6: the models whose findings the Air view gathers. */
const AIR_MODELS = new Set(['adcover', 'airsupport', 'salvo']);
/** Phase 6: the phase 6 models in words; a combat model is off, saying "needs figures", until every coefficient it uses is cited. */
const COMBAT_WORDS: Record<string, string> = {
  ratio: 'Force ratio', attrition: 'Losses', breakpoint: 'Casualty limit', salvo: 'Through the AD', fires: 'Fires', adcover: 'AD cover', airsupport: 'Close air support',
};

/** A model as the service lists it (GET /info). */
export interface BoardModel { id: string; enabled: boolean; trust: string; needsFigures?: string[] }

/** A figure a model needs, short: "combat.direct" from "WargameDoctrine.json combat.direct: what it is". */
const figShort = (n: string): string => n.split(':')[0].replace(/^WargameDoctrine\.json /, '');

/** Phase 5: the Compare view's state: the last comparison, and the weights the user set (none until set). */
export interface CompareView {
  data: CompareResult | null;
  busy: boolean;
  error: string | null;
  weights: Record<string, number>;
}

export interface BoardState {
  service: { state: 'unknown' | 'available' | 'unavailable'; url: string; reason?: string };
  match: DataMatch | null;
  built: Built | null;
  /** The example scenarios on offer (null until read) and the one in play. */
  examples: Array<{ id: string; name: string; about: string; terrainFile?: string | null }> | null;
  exampleId: string | null;
  /** Part C: the gates the example in play was loaded with, where it has both; null: it has only one. */
  exampleGates?: 'geometry' | 'terrain' | null;
  /** Phase 13: how long a DL of the covering troops' battle holds (wargame.szHold). */
  szHold?: 'turn' | 'outflank' | 'reach';
  /** The example's courses on the map (its plan placed as ordinary symbols), each shown or hidden; null when none. */
  exampleCourses: Array<{ id: string; label: string; shown: boolean; count: number }> | null;
  problems: Problem[] | null;
  runs: 'auto' | number;
  seed: number;
  run: RunStatus | null;
  set: FindingSet | null;
  mode: 'stream' | 'poll' | null;
  error: string | null;
  hLocal: string;
  stream: StreamSettings | null;
  busy: '' | 'gathering' | 'starting';
  /** The Ground Guide is on (the En options come from it). */
  guide: boolean;
  /** The battle clock (null before a run has findings). */
  clock: ClockView | null;
  /** The finding opened in the Finding view. */
  detail: { id: string; data: FindingDetail | null; busy: boolean; error: string | null } | null;
  /** The map layer shows the clock's picture and the open finding. */
  mapOn: boolean;
  /** Phase 5: the Compare view. */
  compare: CompareView;
  /** A short notice shown for a few seconds ("Copied for the Aprc"). */
  notice: string | null;
  /** The Aprc text when the clipboard refused it: shown to copy by hand. */
  aprcText: string | null;
  /** Change A: the Aprc is on and takes the forecast as drafted paragraphs (Send to the Aprc). */
  aprcOn?: boolean;
  /** Phase 6: the service's models (GET /info), for the models that need figures; null before the service answers. */
  models?: BoardModel[] | null;
  /** Phase 7: the Report view. */
  report?: ReportView | null;
  /** Phase 8: the Cells view (two-sided play). */
  cells?: CellsView | null;
  /** Phase 8: the Analyst view (batches, what happened, the calibration report). */
  analyst?: AnalystView | null;
  /** 2 Dec 2026: the bridge classes the planner gave in answer to asks (shown beside each ask). */
  bridgeAnswers?: Array<{ at: [number, number]; class: number; label?: string }>;
  /** Phase 7: the decision alarm at the clock time: decisions due within the set time, and the ids of those passed. */
  alarm?: { due: Array<{ id: string; title: string; minutes: number; text: string }>; passed: string[]; alarmMin: number } | null;
  /** 4 Dec 2026: why the gathered scenario no longer matches the map and the settings ([] while it does): Run waits for Gather. */
  stale?: string[];
  /** 4 Dec 2026: the readback before Run (shown on the Start view). */
  preflight?: PreflightRow[] | null;
  /** 4 Dec 2026: what the run on the board was gathered from, and whether the map has changed since. */
  snapshot?: { text: string; changed: boolean } | null;
  /** 4 Dec 2026: false once the service says it no longer holds the run's runs (restarted); null not known yet. */
  held?: boolean | null;
  replaying?: boolean;
  /** 4 Dec 2026: courses no gate checked are ranked in Compare too (the user asked). */
  rankUnchecked?: boolean;
}

export interface BoardActions {
  gather(): void;
  run(): void;
  stop(): void;
  cancel(): void;
  close(): void;
  checkService(): void;
  setRuns(v: 'auto' | number): void;
  viewChanged(v: BoardView): void;
  /** Turn the Ground Guide on: only ever on the user's click. */
  guideOn(): void;
  /** Play an example scenario (its id), or go back to the plan on the map (null). */
  example(id: string | null): void;
  /** Part C: play the example's courses with the geometry-only gates or the terrain check's. */
  exampleGates(g: 'geometry' | 'terrain'): void;
  /** Phase 13: how long a DL of the covering troops' battle holds. */
  szHold(h: 'turn' | 'outflank' | 'reach'): void;
  /** Show or hide one of the example's courses on the map. */
  showCourse(planId: string, on: boolean): void;
  /** Open a finding in the Finding view. */
  openFinding(id: string): void;
  /** Move the battle clock (hours from H). */
  clockH(h: number): void;
  /** 4 Dec 2026: play the clock on its own, or pause it. */
  play(): void;
  /** 4 Dec 2026: Play's speed, clock hours a second. */
  playSpeed(h: number): void;
  /** Show or hide the Wargame's map layer. */
  toggleMap(): void;
  /** Phase 5: compare the run's courses again (with the weights set). */
  compare(): void;
  /** Phase 5: set a measure's weight, 0 to 3, or clear it (null). */
  setWeight(measure: string, w: number | null): void;
  /** Phase 5: copy the findings and the comparison as text for the Aprc. */
  copyAprc(): void;
  /** Change A: send them into the Aprc sheet as drafted paragraphs to judge. */
  sendAprc(): void;
  /** Phase 7: a field of the report or the branch ("who", "option", "errorM", "seenAtH", "confidence", "text", "label", "course"). */
  reportSet(field: string, value: string): void;
  /** Phase 7: the next click on the map is where the report puts the En (or, with a unit, where it is ordered to). */
  pick(what: string): void;
  /** Phase 7: show the Own units on the map to drag. */
  toggleDrag(): void;
  removeOrder(i: number): void;
  setOff(move: string, on: boolean): void;
  clearReport(): void;
  /** Phase 7: send the report, orders and moves set off as a branch of the run on the board. */
  branch(): void;
  /** Phase 7: back to the run a branch continued. */
  toParent(): void;
  /** Phase 8: an action of the Cells view (refresh, create, side, pick, unorder, orders, option, clock, inject, overrule, end). */
  cells(act: string, value: string): void;
  /** Phase 8: a field of the Cells view's forms. */
  cellsSet(field: string, value: string): void;
  /** Phase 8: an action of the Analyst view (section, refresh, add-vary, del-vary, start, open-run, record, calibrate, copy-cal). */
  analyst(act: string, value: string): void;
  /** Phase 8: a field of the Analyst view's forms. */
  analystSet(field: string, value: string): void;
  /** Phase 7: try a finding's lever as a branch at the clock time. */
  tryLever(fid: string, xid: string): void;
  /** 2 Dec 2026: the planner's load class for a bridge a finding asks about ("" takes it back). */
  bridgeClass(askId: string, value: string): void;
  /** 4 Dec 2026: play the run on the board again from its recorded scenario, seed and runs (after a restart). */
  replay(): void;
  /** 4 Dec 2026: rank the courses no gate checked with the others in Compare, or keep them apart. */
  rankUnchecked(on: boolean): void;
}

export const DOCK_EVENT = 'ms-dock-change';

const CSS = `
.ms-wg{position:fixed;left:10px;right:10px;bottom:10px;z-index:2147482810;height:calc(38vh + 60px);min-height:min(380px,calc(100vh - 20px));max-height:calc(100vh - 20px);
  display:none;flex-direction:column;box-sizing:border-box;border-radius:12px;background:var(--gg-card,#1b1f25);border:1px solid #5a6470;box-shadow:0 10px 30px rgba(0,0,0,.5);
  font:400 14px/1.45 system-ui,Segoe UI,Arial,sans-serif;color:var(--gg-text,#f1f3f6)}
.ms-wg.ms-open{display:flex}
.ms-wg *{box-sizing:border-box}
.ms-wg-h{flex:none;display:flex;align-items:center;gap:6px 10px;padding:7px 10px;background:linear-gradient(90deg,#1d2635,var(--gg-head,#262d36) 45%);border-radius:11px 11px 0 0;flex-wrap:wrap}
.ms-wg-name{font-weight:750;font-size:14.5px;color:#fff;padding:0 4px 0 2px;white-space:nowrap}
.ms-wg-tab{padding:5px 10px;border-radius:7px;border:1px solid transparent;background:transparent;color:#e1e6eb;font:600 14px/1.2 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer}
.ms-wg-tab:hover{background:rgba(255,255,255,.08);color:#fff}
.ms-wg-tab[aria-selected="true"]{background:#e4e8ec;border-color:#e4e8ec;color:#14181d}
.ms-wg-sp{flex:1}
.ms-wg-light{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#d0d7de;white-space:nowrap}
.ms-wg-dot{width:9px;height:9px;border-radius:50%;background:#7f8893;flex:none}
.ms-wg-btn{padding:5px 11px;border-radius:7px;border:1px solid #5d6772;background:#262d36;color:#f1f3f6;font:600 13.5px/1.2 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer;white-space:nowrap}
.ms-wg-btn:hover{background:#313a45}
.ms-wg-btn[disabled]{opacity:.45;cursor:default}
.ms-wg-btn.ms-pri{background:#e4e8ec;border-color:#e4e8ec;color:#14181d}
.ms-wg-btn.ms-pri:hover{background:#fff}
.ms-wg-x{border:none;background:transparent;color:#c3cbd3;font-size:16px;cursor:pointer;padding:2px 6px}
.ms-wg-x:hover{color:#fff}
.ms-wg-tab:focus-visible,.ms-wg-btn:focus-visible,.ms-wg-x:focus-visible{outline:2px solid var(--gg-accent,#8ec1ea);outline-offset:1px}
.ms-wg-b{flex:1;min-height:0;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
.ms-wg-f{flex:none;padding:5px 12px;border-top:1px solid rgba(255,255,255,.1);font-size:13px;color:#c9d1d9;display:flex;gap:14px;flex-wrap:wrap}
.ms-wg-k{display:inline-block;min-width:18px;padding:0 5px;border:1px solid #5d6772;border-radius:4px;background:#14181d;color:#fff;font:600 12.5px/18px system-ui,Segoe UI,Arial,sans-serif;text-align:center;margin-right:4px}
.ms-wg-rest{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ms-wg-rest b{font-size:16.5px;color:#fff}
.ms-wg-meta{font-size:13px;color:#c9d1d9}
.ms-wg-tiles{display:flex;gap:8px;flex-wrap:wrap}
.ms-wg-tile{min-width:170px;padding:8px 10px;border-radius:9px;background:#20262e;border:1px solid rgba(255,255,255,.12)}
.ms-wg-tile h4{margin:0 0 4px;font-size:14.5px;color:#fff}
.ms-wg-tile.ms-stop{border-color:#b92b31}
.ms-wg-cnt{display:flex;gap:10px;font-size:13.5px}
.ms-wg-list{display:flex;flex-direction:column;gap:6px}
.ms-wg-row{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:start;padding:7px 10px;border-radius:8px;background:#20262e;border:1px solid rgba(255,255,255,.08);transition:background .6s}
.ms-wg-row.ms-chg{background:#2c3a4b;border-color:#8ec1ea}
.ms-wg-chip{padding:1px 7px;border-radius:999px;font:700 12.5px/19px system-ui,Segoe UI,Arial,sans-serif;white-space:nowrap}
.ms-wg-t{font-weight:650;color:#fff}
.ms-wg-a{color:#f1f3f6}
.ms-wg-side{text-align:right;font-size:13px;color:#d0d7de;white-space:nowrap}
.ms-wg-sub{grid-column:2 / 4;font-size:13px;color:#c9d1d9}
.ms-wg-msg{padding:9px 11px;border-radius:8px;background:#20262e;border:1px solid rgba(255,255,255,.12)}
.ms-wg-msg.ms-warn{border-color:#ee8a1f}
.ms-wg-msg.ms-bad{border-color:#e5484d}
.ms-wg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.ms-wg-num{padding:7px 9px;border-radius:8px;background:#20262e}
.ms-wg-num b{display:block;font-size:19px;color:#fff}
.ms-wg-ul{margin:0;padding-left:18px}
.ms-wg-ul li{margin:2px 0}
.ms-wg-runs{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ms-wg-runs label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.ms-wg-crs{padding:3px 9px;border-radius:999px;border:1px solid #5d6772;background:#20262e;color:#e1e6eb;font:600 13px/1.3 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer}
.ms-wg-crs[aria-pressed="true"]{background:#2c3a4b;border-color:#8ec1ea;color:#fff}
.ms-wg-runs input[type=number]{width:90px;padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit}
.ms-wg-row[data-fid]{cursor:pointer}
.ms-wg-row[data-fid]:hover{background:#262e38}
.ms-wg-fv h3{margin:0;font-size:17px;color:#fff}
.ms-wg-big{font-size:15.5px;color:#fff;line-height:1.45}
.ms-wg-why{display:grid;grid-template-columns:minmax(160px,1fr) 2fr 44px;gap:4px 10px;align-items:center;font-size:13.5px}
.ms-wg-whyb{height:10px;border-radius:5px;background:#8ec1ea}
.ms-wg-pf{display:flex;flex-direction:column;gap:5px}
.ms-wg-pr{display:grid;grid-template-columns:150px 1fr;gap:3px 10px;padding:6px 9px;border-radius:7px;background:#20262e;font-size:13.5px}
.ms-wg-pr i{color:#b4bdc6;font-style:normal}
.ms-wg-pk{font-weight:700;color:#e1e6eb}
.ms-wg-tbl{border-collapse:collapse;font-size:13px}
.ms-wg-tbl td,.ms-wg-tbl th{padding:3px 8px;border-bottom:1px solid rgba(255,255,255,.08);text-align:left}
.ms-wg-tbl th{color:#d0d7de;font-weight:600}
.ms-wg-ta{width:100%;min-height:120px;padding:6px 8px;border-radius:7px;border:1px solid #5d6772;background:#14181d;color:#f1f3f6;font:13px/1.4 ui-monospace,Consolas,monospace;resize:vertical}
.ms-wg-tbl select{padding:2px 4px;border-radius:5px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit}
.ms-wg-form{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;align-items:center}
.ms-wg-form label{color:#d0d7de;font-size:13.5px}
.ms-wg-form select,.ms-wg-form input[type=text],.ms-wg-form input[type=number]{padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit;max-width:100%}
.ms-wg-form input[type=text]{width:100%}
.ms-wg-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}
.ms-wg-box{padding:9px 11px;border-radius:9px;background:#20262e;border:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:8px}
.ms-wg-box h4{margin:0;font-size:14.5px;color:#fff}
.ms-wg-chg{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;align-items:start}
.ms-wg-alarm{padding:8px 11px;border-radius:8px;background:#3a2a12;border:1px solid #ee8a1f;color:#fff}
.ms-wg-more{position:relative}
.ms-wg-menu{position:absolute;top:calc(100% + 4px);left:0;z-index:5;min-width:280px;display:flex;flex-direction:column;gap:2px;padding:5px;border-radius:9px;background:#20262e;border:1px solid #5a6470;box-shadow:0 8px 22px rgba(0,0,0,.5)}
.ms-wg-mi{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:6px 9px;border-radius:7px;border:none;background:transparent;color:#fff;font:600 14px/1.25 system-ui,Segoe UI,Arial,sans-serif;text-align:left;cursor:pointer}
.ms-wg-mi span{font:400 13px/1.3 system-ui,Segoe UI,Arial,sans-serif;color:#c9d1d9}
.ms-wg-mi:hover,.ms-wg-mi[aria-current="true"]{background:#2c3a4b}
.ms-wg-mi:focus-visible{outline:2px solid var(--gg-accent,#8ec1ea);outline-offset:-2px}
.ms-wg-pre{border-collapse:collapse;width:100%;font-size:13.5px}
.ms-wg-pre td{padding:4px 8px;border-bottom:1px solid rgba(255,255,255,.08);vertical-align:top}
.ms-wg-pre td:first-child{width:120px;color:#d0d7de;font-weight:650;white-space:nowrap}
.ms-wg-pre td:last-child{color:#c9d1d9;font-size:13px}
.ms-wg-pre tr.ms-warn td:first-child{box-shadow:inset 3px 0 0 #ee8a1f}
${CLOCK_CSS}`;

function ensureCss(): void {
  ensureTokensCss();
  if (typeof document === 'undefined' || document.getElementById('ms-wargame-css')) return;
  const s = document.createElement('style');
  s.id = 'ms-wargame-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const KIND_WORD: Record<string, string> = { decision: 'Decide', watch: 'Watch', failsWhen: 'Fails when', measure: 'Measure', gate: 'Gate' };

export class WargameBoard {
  private _el: HTMLElement | null = null;
  private _view: BoardView = 'board';
  private _state: BoardState | null = null;
  private _sig = new Map<string, string>();
  private _changed = new Map<string, number>();
  private _lastRev = -1;
  private _branchNext = false;
  private _chgTimer: ReturnType<typeof setTimeout> | null = null;
  private _ro: ResizeObserver | null = null;
  private _moreOpen = false;

  private readonly _act: BoardActions;

  constructor(actions: BoardActions) {
    this._act = actions;
  }

  get isOpen(): boolean {
    return !!this._el?.classList.contains('ms-open');
  }

  /** How many pixels the open board covers at the foot of the window (0 when closed). */
  get coverPx(): number {
    if (!this.isOpen || !this._el) return 0;
    const r = this._el.getBoundingClientRect();
    return Math.max(0, (typeof window !== 'undefined' ? window.innerHeight : r.bottom) - r.top);
  }

  get view(): BoardView {
    return this._view;
  }

  setView(v: BoardView): void {
    if (!BOARD_VIEWS.includes(v)) return;
    this._moreOpen = false;
    this._view = v;
    this._act.viewChanged(v);
    this._paint();
  }

  /**
   * Close the More menu if it is open (the engine's Esc asks first: it listens on the window, before the board); true
   * when it was open, so Esc closes the menu, not the board.
   */
  closeMenu(): boolean {
    if (!this._moreOpen) return false;
    this._moreOpen = false;
    this._paint();
    (this._el?.querySelector('[data-act="more"]') as HTMLElement | null)?.focus?.();
    return true;
  }

  /** The views Shift+Z walks: the main path, Finding while one is open, then the views under More. */
  private _cycle(): BoardView[] {
    return [...PRIMARY_VIEWS, ...(this._state?.detail || this._view === 'finding' ? ['finding' as BoardView] : []), ...MORE_VIEWS];
  }

  nextView(back = false): BoardView {
    const views = this._cycle();
    const i = Math.max(0, views.indexOf(this._view));
    this.setView(views[(i + (back ? views.length - 1 : 1)) % views.length]);
    return this._view;
  }

  open(): void {
    ensureCss();
    if (!this._el) this._build();
    this._el!.classList.add('ms-open');
    this._paint();
    this._dock();
  }

  close(): void {
    this._el?.classList.remove('ms-open');
    this._dock();
  }

  destroy(): void {
    if (this._chgTimer) clearTimeout(this._chgTimer);
    this._ro?.disconnect();
    this._ro = null;
    this._el?.remove();
    this._el = null;
    this._dock();
  }

  render(state: BoardState): void {
    this._noteChanges(state.set);
    this._state = state;
    this._paint();
  }

  /** Mark findings whose answer, odds or deadline changed since the set before, for a few seconds. */
  private _noteChanges(set: FindingSet | null): void {
    if (!set || (set.rev === this._lastRev && !this._branchNext)) return;
    // phase 7: a branch's first set is compared with the run it came from, so what the report changed is marked
    const first = (this._lastRev < 0 && !this._branchNext) || !this._sig.size;
    this._branchNext = false;
    this._lastRev = set.rev;
    const now = Date.now();
    for (const f of set.findings) {
      const sig = `${f.answer.text}|${oddsText(f.answer.odds) ?? ''}|${f.decideByH ?? ''}`;
      const was = this._sig.get(f.id);
      if (!first && was !== undefined && was !== sig) this._changed.set(f.id, now + 4000);
      this._sig.set(f.id, sig);
    }
    if (this._changed.size && !this._chgTimer) {
      this._chgTimer = setTimeout(() => {
        this._chgTimer = null;
        const t = Date.now();
        for (const [id, until] of this._changed) if (until <= t) this._changed.delete(id);
        this._paint();
      }, 4100);
    }
  }

  /** A new run starts: forget what the last run's findings said. */
  resetChanges(): void {
    this._sig.clear();
    this._changed.clear();
    this._lastRev = -1;
    this._branchNext = false;
  }

  /** Phase 7: a branch (or its parent again) comes next: mark its findings that differ from the set shown now. */
  expectBranch(): void {
    this._lastRev = -1;
    this._branchNext = true;
  }

  private _dock(): void {
    try { window.dispatchEvent(new Event(DOCK_EVENT)); } catch { /* no window */ }
  }

  private _build(): void {
    const el = document.createElement('div');
    el.className = 'ms-wg';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Wargame');
    el.dataset.msDock = 'foot';
    el.addEventListener('click', (e) => this._onClick(e));
    el.addEventListener('change', (e) => this._onChange(e));
    // the clock follows the slider as it moves (the engine reads the picture once the slider rests)
    el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t?.dataset?.clock !== undefined) this._act.clockH(Number(t.value));
    });
    el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    document.body.appendChild(el);
    this._el = el;
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._dock());
      this._ro.observe(el);
    }
  }

  private _onClick(e: Event): void {
    const t = (e.target as HTMLElement)?.closest?.('[data-act]') as HTMLElement | null;
    // a click anywhere else closes the More menu
    if (this._moreOpen && t?.dataset.act !== 'more' && t?.dataset.act !== 'view') {
      this._moreOpen = false;
      this._paint();
    }
    if (!t || (t as HTMLButtonElement).disabled) return;
    const act = t.dataset.act;
    switch (act) {
      case 'view': this.setView(t.dataset.v as BoardView); break;
      case 'more':
        this._moreOpen = !this._moreOpen;
        this._paint();
        if (this._moreOpen) (this._el?.querySelector('.ms-wg-mi') as HTMLElement | null)?.focus?.();
        break;
      case 'replay': this._act.replay(); break;
      case 'rank-unchecked': this._act.rankUnchecked(t.dataset.on === '1'); break;
      case 'close': this._act.close(); break;
      case 'gather': this._act.gather(); break;
      case 'run': this._act.run(); break;
      case 'stop': this._act.stop(); break;
      case 'cancel': this._act.cancel(); break;
      case 'service': this._act.checkService(); break;
      case 'guide': this._act.guideOn(); break;
      case 'course': this._act.showCourse(t.dataset.plan ?? '', t.getAttribute('aria-pressed') !== 'true'); break;
      case 'ex-gates': this._act.exampleGates(t.dataset.gates === 'terrain' ? 'terrain' : 'geometry'); break;
      case 'sz-hold': { const h = t.dataset.hold; if (h === 'turn' || h === 'outflank' || h === 'reach') this._act.szHold(h); break; }
      case 'finding': if (t.dataset.fid) this._act.openFinding(t.dataset.fid); break;
      case 'map': this._act.toggleMap(); break;
      case 'play': this._act.play(); break;
      case 'compare': this._act.compare(); break;
      case 'aprc': this._act.copyAprc(); break;
      case 'aprc-send': this._act.sendAprc(); break;
      case 'pick': this._act.pick(t.dataset.what ?? 'report'); break;
      case 'drag': this._act.toggleDrag(); break;
      case 'unorder': this._act.removeOrder(Number(t.dataset.i)); break;
      case 'clear-report': this._act.clearReport(); break;
      case 'branch': this._act.branch(); break;
      case 'parent': this._act.toParent(); break;
      case 'lever': if (t.dataset.fid && t.dataset.x) this._act.tryLever(t.dataset.fid, t.dataset.x); break;
      case 'bridge-class': {
        const id = t.dataset.x ?? '';
        const inp = [...(this._el?.querySelectorAll<HTMLInputElement>('input[data-brc]') ?? [])].find((x) => x.dataset.brc === id) ?? null;
        if (id) this._act.bridgeClass(id, inp?.value ?? '');
        break;
      }
      case 'cell':
        if (t.dataset.c === 'side') this._act.cellsSet('side', t.dataset.v ?? '');
        else this._act.cells(t.dataset.c ?? '', t.dataset.v ?? '');
        break;
      case 'an': this._act.analyst(t.dataset.c ?? '', t.dataset.v ?? ''); break;
    }
  }

  private _onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t?.dataset?.clock !== undefined) {
      this._act.clockH(Number(t.value));
    } else if (t?.dataset?.playSpeed !== undefined) {
      const h = Number(t.value);
      if (Number.isFinite(h) && h > 0) this._act.playSpeed(h);
    } else if (t?.dataset?.weight !== undefined) {
      this._act.setWeight(t.dataset.weight, t.value === '' ? null : Number(t.value));
    } else if (t?.name === 'ms-wg-ex') {
      this._act.example(t.value || null);
    } else if (t?.name === 'ms-wg-runs') {
      if (t.value === 'auto') this._act.setRuns('auto');
      else if (t.value === '1') this._act.setRuns(1);
      else {
        const n = Math.round(Number((this._el?.querySelector('input[data-runs-n]') as HTMLInputElement | null)?.value));
        this._act.setRuns(n >= 1 ? n : 'auto');
      }
    } else if (t?.dataset?.runsN !== undefined) {
      const n = Math.round(Number(t.value));
      if (n >= 1) this._act.setRuns(n);
    } else if (t?.dataset?.rep !== undefined) {
      this._act.reportSet(t.dataset.rep, t.type === 'checkbox' ? String(t.checked) : t.value);
    } else if (t?.dataset?.setoff !== undefined) {
      this._act.setOff(t.dataset.setoff, t.checked);
    } else if (t?.dataset?.cellf !== undefined) {
      this._act.cellsSet(t.dataset.cellf, t.type === 'checkbox' ? String(t.checked) : t.value);
    } else if (t?.dataset?.anf !== undefined) {
      this._act.analystSet(t.dataset.anf, t.value);
    }
  }

  private _paint(): void {
    const el = this._el;
    const s = this._state;
    if (!el || !s || !el.classList.contains('ms-open')) return;
    const active = document.activeElement as HTMLElement | null;
    const keepFocus = active && el.contains(active) ? active.dataset.act ?? (active as HTMLInputElement).name ?? null : null;
    // while the clock's slider is held, or the clock plays (4 Dec 2026), only the clock's words, lanes, slider and Play
    // button are redrawn, so the drag is not broken and the board does not flicker at every frame
    const held = active?.dataset?.clock !== undefined && el.contains(active);
    if ((held || s.clock?.playing) && this._view === 'board' && s.clock) {
      const box = el.querySelector('.ms-wgc');
      const tmp = document.createElement('div');
      tmp.innerHTML = clockHtml(s.clock);
      const fresh = tmp.firstElementChild;
      if (box && fresh) {
        for (const sel of ['.ms-wgc-top b', '.ms-wgc-top .ms-wg-meta', '.ms-wgc-play']) {
          const a = box.querySelector(sel), b = fresh.querySelector(sel);
          if (a && b) {
            a.innerHTML = b.innerHTML;
            for (const at of ['aria-pressed', 'title']) { const v = b.getAttribute(at); if (v != null) a.setAttribute(at, v); }
          }
        }
        const range = box.querySelector('input[data-clock]') as HTMLInputElement | null;
        if (range && !held) range.value = String(s.clock.h);
        const lanes = fresh.querySelectorAll('.ms-wgc-lane');
        box.querySelectorAll('.ms-wgc-lane').forEach((lane, i) => { if (lanes[i]) lane.innerHTML = lanes[i].innerHTML; });
        return;
      }
    }
    const body = this._view === 'board' ? this._board(s) : this._view === 'start' ? this._start(s) : this._view === 'compare' ? this._compareView(s)
      : this._view === 'air' ? this._airView(s) : this._view === 'report' ? this._reportView(s) : this._view === 'cells' ? this._cellsView(s) : this._view === 'analyst' ? this._analystView(s) : this._findingView(s);
    el.innerHTML = this._head(s) + `<div class="ms-wg-b">${body}</div>` + this._foot();
    if (keepFocus) (el.querySelector(`[data-act="${keepFocus}"],[name="${keepFocus}"]`) as HTMLElement | null)?.focus?.();
  }

  private _head(s: BoardState): string {
    const tab = (v: BoardView) => `<button class="ms-wg-tab" data-act="view" data-v="${v}" role="tab" aria-selected="${v === this._view}">${VIEW_LABEL[v]}</button>`;
    const inMore = MORE_VIEWS.includes(this._view);
    const tabs = [...PRIMARY_VIEWS, ...(s.detail || this._view === 'finding' ? ['finding' as BoardView] : [])].map(tab).join('')
      + `<div class="ms-wg-more"><button class="ms-wg-tab" data-act="more" aria-haspopup="menu" aria-expanded="${this._moreOpen}" aria-selected="${inMore}" title="Air, Cells, Analyst">${inMore ? VIEW_LABEL[this._view] : 'More'} ▾</button>`
      + (this._moreOpen ? `<div class="ms-wg-menu" role="menu">${MORE_VIEWS.map((v) => `<button class="ms-wg-mi" role="menuitem" data-act="view" data-v="${v}" aria-current="${v === this._view}">${VIEW_LABEL[v]}<span>${esc(MORE_WHAT[v] ?? '')}</span></button>`).join('')}</div>` : '')
      + `</div>`;
    const svc = s.service.state === 'available' ? TONE.go.dot : s.service.state === 'unavailable' ? TONE.nogo.dot : TONE.chk.dot;
    const svcWord = s.service.state === 'available' ? 'Service on' : s.service.state === 'unavailable' ? 'Service not answering' : 'Service not checked';
    const m = s.match;
    const mc = !m ? TONE.chk.dot : m.state === 'match' ? TONE.go.dot : m.state === 'differs' ? TONE.slow.dot : TONE.chk.dot;
    const mw = !m ? 'Data not checked' : m.state === 'match' ? 'Data and rules match' : m.state === 'differs' ? 'Data or rules differ' : 'Data partly checked';
    const mt = m ? m.lines.join(' ') : '';
    return `<div class="ms-wg-h"><span class="ms-wg-name">Wargame</span><div role="tablist" style="display:flex;gap:3px">${tabs}</div><span class="ms-wg-sp"></span>`
      + `<span class="ms-wg-light" title="${esc(s.service.url)}"><span class="ms-wg-dot" style="background:${svc}"></span>${esc(svcWord)}</span>`
      + `<span class="ms-wg-light" title="${esc(mt)}"><span class="ms-wg-dot" style="background:${mc}"></span>${esc(mw)}</span>`
      + `<button class="ms-wg-x" data-act="close" aria-label="Close the Wargame board" title="Close (Z or Esc)">✕</button></div>`;
  }

  private _foot(): string {
    const k = (key: string, what: string) => `<span>${key.split(' ').map((w) => `<span class="ms-wg-k">${esc(w)}</span>`).join('')}${esc(what)}</span>`;
    return `<div class="ms-wg-f">${k('Z', 'open / close')}${k('Shift Z', 'next view')}${k('Esc', 'close')}<span>Runs, not battles: every finding says what it rests on.</span></div>`;
  }

  /** 4 Dec 2026: the service restarted since the run (7 Dec: or let its runs go to make room, held_runs): what is
   * missing, and the replay from the recorded inputs. */
  private _notHeld(s: BoardState, what: string): string {
    if (s.held !== false || !s.run) return '';
    const off = s.service.state === 'unavailable' || s.run.status === 'running' || s.run.status === 'queued';
    return `<div class="ms-wg-msg ms-warn"><b>Not held by the service</b> It restarted since ${esc(s.run.run)}, or let its runs go to make room for newer ones, and keeps its findings and record, not its runs: ${esc(what)} cannot be read.`
      + ` A replay plays the recorded scenario, seed and models over the same ${esc(s.run.basedOn)} runs: the same findings, with the runs held.`
      + `<div style="margin-top:6px"><button class="ms-wg-btn" data-act="replay"${off || s.replaying ? ' disabled' : ''}>${s.replaying ? 'Replaying…' : 'Replay from the recorded inputs'}</button></div></div>`;
  }

  private _down(s: BoardState): string {
    return `<div class="ms-wg-msg ms-bad"><b>The wargame service is not answering</b> at ${esc(s.service.url)}${s.service.reason ? ` (${esc(s.service.reason)})` : ''}.
      Start it (<code>wargame serve</code>) or check <code>wargame.serverUrl</code>. Everything else in PAMS8 works as before.
      <div style="margin-top:6px"><button class="ms-wg-btn" data-act="service">Try again</button></div></div>`;
  }

  private _board(s: BoardState): string {
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    const running = s.run?.status === 'running' || s.run?.status === 'queued';
    const rest = restsOn(s.set, s.stream, running, !!s.run?.capped);
    const btns = running
      ? `<button class="ms-wg-btn ms-pri" data-act="stop" title="End after the batch in hand and keep the findings so far">Stop here</button><button class="ms-wg-btn" data-act="cancel">Cancel</button>`
      : `${s.set?.findings.length ? `<button class="ms-wg-btn" data-act="aprc" title="The decisions, what to watch and the courses compared, as plain text for an Aprc paragraph">Copy for the Aprc</button><button class="ms-wg-btn" data-act="aprc-send"${s.aprcOn ? '' : ' disabled'} title="${s.aprcOn ? 'Into the Aprc sheet as paragraphs to judge, under Wargame Forecast in Courses (sending again replaces them; your words stay)' : 'Turn the Aprc on (📝 Aprc) to send the forecast to its sheet'}">Send to the Aprc</button><button class="ms-wg-btn" data-act="view" data-v="compare">Compare courses</button>` : ''}<button class="ms-wg-btn" data-act="view" data-v="start">Start a run…</button>`;
    if (s.notice) parts.push(`<div class="ms-wg-msg">${esc(s.notice)}</div>`);
    if (s.aprcText) parts.push(`<textarea class="ms-wg-ta" readonly aria-label="The text for the Aprc" rows="8">${esc(s.aprcText)}</textarea>`);
    if (s.run || s.set) {
      const mode = running && s.mode ? ` · ${s.mode === 'stream' ? 'streaming' : 'polling'}` : '';
      parts.push(`<div class="ms-wg-rest"><b>${esc(rest)}</b><span class="ms-wg-meta">${esc(statusText(s.run))}${s.run ? ` · ${esc(s.run.run)} · seed ${esc(s.run.seed)}` : ''}${esc(mode)}</span><span class="ms-wg-sp"></span>${btns}</div>`);
      // 4 Dec 2026: what the findings were gathered from, and whether the map has moved on since
      if (s.snapshot) {
        parts.push(s.snapshot.changed
          ? `<div class="ms-wg-msg ms-warn">${esc(s.snapshot.text)} <b>The map has changed since:</b> these findings are for the plan as it was. <button class="ms-wg-btn" data-act="view" data-v="start">Gather again and Run</button></div>`
          : `<div class="ms-wg-meta">${esc(s.snapshot.text)}</div>`);
      }
      // 4 Dec 2026: Auto ran into its cap before the findings were steady: say so where the findings are read
      if (s.run?.capped && !running) {
        const k = Math.max(1, s.run.stream?.steadyChecks ?? 1);
        const before = k === 1 ? 'before the findings at one checkpoint agreed with those at the one before'
          : `before ${k} checkpoints in a row each agreed with the one before`;
        parts.push(`<div class="ms-wg-msg ms-warn"><b>Not steady</b> Auto stopped at its cap of ${esc(s.run.basedOn)} runs ${before}: the odds, ranges and levers may still move. Raise the cap or run a larger number to settle them.</div>`);
      }
    } else if (s.service.state !== 'unavailable') {
      parts.push(`<div class="ms-wg-msg">No run yet. Open <b>Start</b> (<span class="ms-wg-k">Shift</span><span class="ms-wg-k">Z</span>) to gather the plan on the map and run it.</div>`);
    }
    if (s.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(s.error)}</div>`);
    if (s.report?.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(s.report.error)}</div>`);
    const nh = this._notHeld(s, "the clock's picture, the sample runs and Compare");
    if (nh) parts.push(nh);
    // phase 7: a branch says what it is and what changed; the alarm names the decisions due soon at the clock time
    const br = this._branchBlock(s);
    if (br) parts.push(br);
    if (s.alarm?.due.length) {
      parts.push(`<div class="ms-wg-alarm" role="alert"><b>Decisions due</b> within ${esc(s.alarm.alarmMin)} min of the clock (${esc(hClock(s.clock?.h ?? 0))}):`
        + `<ul class="ms-wg-ul">${s.alarm.due.map((d) => `<li data-act="finding" data-fid="${esc(d.id)}" style="cursor:pointer">${esc(d.text)}</li>`).join('')}</ul></div>`);
    }
    if (s.clock) {
      parts.push(clockHtml(s.clock));
      parts.push(`<div class="ms-wg-rest"><button class="ms-wg-btn" data-act="map" aria-pressed="${s.mapOn}">${s.mapOn ? 'Hide on map' : 'Show on map'}</button>`
        + `<span class="ms-wg-meta">On the map: each unit's way (dashed ahead, solid where it has been by the clock time, the clock's hours along it, an arrow at its end) with the unit at its head, and where the En could be (filled: likely, dashed: possible). Play runs the clock. Click a finding to open it.</span></div>`);
    }
    const tally = gateTally(s.set);
    if (tally.length) {
      parts.push(`<div class="ms-wg-tiles">${tally.map((t) => `<div class="ms-wg-tile${t.stopped ? ' ms-stop' : ''}"><h4>Course ${esc(t.course)}: ${esc(t.label)}</h4>`
        + `<div class="ms-wg-cnt"><span style="color:${TONE.nogo.text}">${t.fail} fail</span><span style="color:${TONE.slow.text}">${t.warn} warn</span><span style="color:${TONE.go.text}">${t.pass} pass</span>${t.unchecked ? `<span>${t.unchecked} not checked</span>` : ''}</div>`
        // 4 Dec 2026: a course no gate judged is played but "not checked", never shown as passed
        + `<div class="ms-wg-meta">${t.stopped ? `Stopped: ${esc(t.why ?? 'a failed gate')} Not played further, never ranked.` : t.pass + t.warn + t.fail === 0 ? 'Not checked: no plan check gates it. Played, but kept out of the ranking in Compare unless you ask.' : 'In play'}</div></div>`).join('')}</div>`);
    }
    // phase 6: the losses tile (the losses model's findings, or the figures it still needs) and the other models held off
    const combat = this._combatTiles(s);
    if (combat) parts.push(combat);
    if (s.set) {
      if (!s.set.findings.length) parts.push(`<div class="ms-wg-msg">No findings: the courses carry no gates and no model has anything to say yet.</div>`);
      else parts.push(`<div class="ms-wg-list" role="list" aria-label="Findings, soonest decision first">${s.set.findings.map((f) => this._row(f, s)).join('')}</div>`);
    }
    return parts.join('');
  }

  private _row(f: Finding, s: BoardState): string {
    const tone = f.kind === 'gate' ? TONE[gateTone(f.gate?.st)] : TONE.chk;
    const chip = f.kind === 'gate' ? gateWord(f.gate?.st) : KIND_WORD[f.kind] ?? f.kind;
    const dw = decideWords(f, s.hLocal);
    const odds = oddsText(f.answer.odds);
    const due = s.alarm?.due.find((d) => d.id === f.id);
    const passed = s.alarm?.passed.includes(f.id);
    const side = [dw ? `${dw.label} ${dw.by}${dw.local ? ` (${dw.local})` : ''}` : '', due ? (due.minutes === 0 ? 'Due now' : `Due in ${due.minutes} min`) : passed ? 'Deadline passed at the clock' : '',
      odds ? `${odds}` : '', f.course ? `Course ${f.course}` : ''].filter(Boolean).map(esc).join('<br>');
    const fix = f.fix.length ? ` Fix: ${f.fix.map((x) => esc(x.text)).join('; ')}.` : '';
    // each book page once (several figures may stand on one page)
    const proof = [...new Set(f.proof.map((p) => p.kind === 'rule' && p.book ? `${p.book}${p.page ? ` p ${p.page}` : ''}` : '').filter(Boolean))];
    const sub =`${esc(trustWord(f.trust))}${proof.length ? ` · ${esc(proof.join(', '))}` : ''}${fix}`;
    return `<div class="ms-wg-row${this._changed.has(f.id) ? ' ms-chg' : ''}" role="listitem" data-act="finding" data-fid="${esc(f.id)}" title="Open this finding">`
      + `<span class="ms-wg-chip" style="background:${tone.fill};color:${tone.fg}">${esc(chip)}</span>`
      + `<div><div class="ms-wg-t">${esc(f.title)}</div><div class="ms-wg-a">${esc(f.answer.text)}</div></div>`
      + `<div class="ms-wg-side">${side}</div><div class="ms-wg-sub">${sub}</div></div>`;
  }

  /**
   * Phase 6: a tile for the losses (per course, the losses model's findings; or "needs figures" with the figures named)
   * and one listing the other models the service holds off. Never a number from a model that needs figures.
   */
  private _combatTiles(s: BoardState): string {
    const models = s.models ?? [];
    const losses = (s.set?.findings ?? []).filter((f) => f.model === 'attrition' && f.id.startsWith('f-losses-'));
    const lossNeeds = models.find((m) => m.id === 'attrition')?.needsFigures ?? [];
    if (!models.length && !losses.length) return '';
    const tiles: string[] = [];
    if (losses.length) {
      const byCourse = new Map<string, Finding[]>();
      for (const f of losses) byCourse.set(f.course ?? '', [...(byCourse.get(f.course ?? '') ?? []), f]);
      for (const [course, list] of byCourse) {
        tiles.push(`<div class="ms-wg-tile"><h4>Losses${course ? `: Course ${esc(course)}` : ''}</h4>`
          + list.map((f) => `<div class="ms-wg-meta" data-act="finding" data-fid="${esc(f.id)}" style="cursor:pointer">${esc(f.answer.text.split('. ')[0])}.</div>`).join('')
          + `<div class="ms-wg-meta">${esc(trustWord(list[0].trust))}. Not yet checked against results.</div></div>`);
      }
    } else if (lossNeeds.length) {
      tiles.push(`<div class="ms-wg-tile" title="${esc(lossNeeds.join('\n'))}"><h4>Losses</h4><div style="color:${TONE.slow.text};font-weight:650">Needs figures</div>`
        + `<div class="ms-wg-meta">${esc(lossNeeds.length)} coefficient${lossNeeds.length > 1 ? 's' : ''} not yet cited with book and page (${esc(lossNeeds.map(figShort).join(', '))}). No number is given until each is.</div></div>`);
    }
    const others = models.filter((m) => m.id !== 'attrition' && m.needsFigures?.length);
    if (others.length) {
      tiles.push(`<div class="ms-wg-tile"><h4>Off: needs figures</h4>${others.map((m) => `<div class="ms-wg-meta" title="${esc((m.needsFigures ?? []).join('\n'))}">${esc(COMBAT_WORDS[m.id] ?? m.id)}: ${esc((m.needsFigures ?? []).map(figShort).join(', '))}</div>`).join('')}</div>`);
    }
    return tiles.length ? `<div class="ms-wg-tiles" aria-label="Combat">${tiles.join('')}</div>` : '';
  }

  /**
   * Phase 6: the Air view: the air defence's cover of each air avenue, close air support on each En option, and what
   * gets through the AD (or the figures that model needs). The avenues come from the Ground Guide's IPB air reading.
   */
  private _airView(s: BoardState): string {
    const parts: string[] = [];
    const air = s.built?.scenario?.air?.avenues ?? [];
    const fus = (s.built?.scenario?.courses ?? []).reduce((a, k) => a + (k.fires ?? []).filter((x) => x.kind === 'ad').length, 0);
    parts.push(`<div class="ms-wg-rest"><b>Air</b><span class="ms-wg-meta">${air.length} air avenue${air.length === 1 ? '' : 's'} gathered; ${fus} AD fire unit${fus === 1 ? '' : 's'} in the courses</span></div>`);
    if (!air.length) {
      parts.push(`<div class="ms-wg-msg">No air avenues in the scenario. They come from the Ground Guide's IPB air reading (Extended View on, its Air tab) with the band of heights they are flown in; then Gather again.`
        + `${!s.guide ? ' <button class="ms-wg-btn" data-act="guide">Turn on the Ground Guide</button>' : ''} Close air support is timed on the En's options without them.</div>`);
    }
    const state = (id: string): string => {
      const x = (s.models ?? []).find((m) => m.id === id);
      if (!x) return 'not held by this service';
      if (x.needsFigures?.length) return `needs figures (${x.needsFigures.map(figShort).join(', ')})`;
      return x.enabled ? 'on' : 'off';
    };
    parts.push(`<div class="ms-wg-meta">AD cover: ${esc(state('adcover'))}. Close air support: ${esc(state('airsupport'))}. Through the AD (salvo): ${esc(state('salvo'))}.</div>`);
    const rows = (s.set?.findings ?? []).filter((f) => AIR_MODELS.has(f.model));
    if (rows.length) parts.push(`<div class="ms-wg-list" role="list" aria-label="Air findings">${rows.map((f) => this._row(f, s)).join('')}</div>`);
    else parts.push(`<div class="ms-wg-msg">${s.set ? 'No air findings in this run.' : 'No run yet.'}</div>`);
    return parts.join('');
  }

  /**
   * Phase 5: the courses side by side. Gates first (failed courses listed, never ranked); each measure a row with how
   * it is worked out and "better" only beyond the 8-in-10 ranges; the course by En option table; a weight for each
   * measure the user may set (the service never proposes one) and, only then, the ranking and where it flips.
   */
  private _compareView(s: BoardState): string {
    const cv = s.compare;
    const parts: string[] = [];
    const running = s.run?.status === 'running' || s.run?.status === 'queued';
    parts.push(`<div class="ms-wg-rest"><b>Compare the courses</b><span class="ms-wg-meta">${cv.data ? `over ${esc(cv.data.basedOn)} runs of ${esc(cv.data.runs.join(', '))}` : ''}</span><span class="ms-wg-sp"></span>`
      + `<button class="ms-wg-btn" data-act="compare"${!s.run || cv.busy ? ' disabled' : ''}>${cv.busy ? 'Comparing…' : 'Compare again'}</button>`
      + `<button class="ms-wg-btn" data-act="aprc"${!s.set?.findings.length ? ' disabled' : ''}>Copy for the Aprc</button>`
      + (s.set?.findings.length ? `<button class="ms-wg-btn" data-act="aprc-send"${s.aprcOn ? '' : ' disabled'} title="${s.aprcOn ? 'Into the Aprc sheet as paragraphs to judge, under Wargame Forecast in Courses (sending again replaces them; your words stay)' : 'Turn the Aprc on (📝 Aprc) to send the forecast to its sheet'}">Send to the Aprc</button>` : '') + `</div>`);
    if (s.notice) parts.push(`<div class="ms-wg-msg">${esc(s.notice)}</div>`);
    if (s.aprcText) parts.push(`<textarea class="ms-wg-ta" readonly aria-label="The text for the Aprc" rows="8">${esc(s.aprcText)}</textarea>`);
    if (!s.run) return parts.join('') + `<div class="ms-wg-msg">No run yet: play the courses first (Start), then compare them here.</div>`;
    if (running) parts.push(`<div class="ms-wg-meta">The run is still going: the comparison rests on the runs published so far.</div>`);
    const nh = this._notHeld(s, 'Compare');
    if (nh) parts.push(nh);
    else if (cv.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(cv.error)}</div>`);
    const c = cv.data;
    if (!c) return parts.join('') + (cv.busy || nh ? '' : `<div class="ms-wg-msg">Not compared yet.</div>`);
    const label = new Map(c.courses.map((k) => [k.id, k.label]));
    const notChecked = new Set(c.courses.filter((k) => compareStanding(k) === 'unchecked-ranked').map((k) => k.id));
    const name = (id: string) => `${esc(id)}${label.get(id) ? `: ${esc(label.get(id))}` : ''}${notChecked.has(id) ? ' <span class="ms-wg-meta">(not checked)</span>' : ''}`;
    const failed = c.courses.filter((k) => compareStanding(k) === 'failed');
    // 4 Dec 2026 (the audit): "not checked" is never "passed": kept out of the ranking unless the user asks
    const apart = c.courses.filter((k) => compareStanding(k) === 'unchecked');
    const ranked = c.courses.filter((k) => { const st = compareStanding(k); return st === 'ranked' || st === 'unchecked-ranked'; });
    if (failed.length) {
      parts.push(`<div class="ms-wg-msg ms-bad"><b>Not ranked</b> (a failed gate): ${failed.map((k) => `${name(k.id)}${k.why ? ` (${esc(k.why)})` : ''}`).join('; ')}.</div>`);
    }
    if (apart.length) {
      parts.push(`<div class="ms-wg-msg ms-warn"><b>Not checked, kept apart</b> ${apart.map((k) => name(k.id)).join('; ')}: no gate judged ${apart.length === 1 ? 'it' : 'them'} (no Check my plan), so ${apart.length === 1 ? 'it is' : 'they are'} not ranked beside courses that passed.`
        + ` <button class="ms-wg-btn" data-act="rank-unchecked" data-on="1"${cv.busy ? ' disabled' : ''}>Rank ${apart.length === 1 ? 'it' : 'them'} too</button></div>`);
    } else if (notChecked.size) {
      parts.push(`<div class="ms-wg-msg ms-warn"><b>Ranked although not checked</b> ${[...notChecked].map((id) => `${esc(id)}${label.get(id) ? `: ${esc(label.get(id))}` : ''}`).join('; ')}: no gate judged ${notChecked.size === 1 ? 'it' : 'them'}.`
        + ` <button class="ms-wg-btn" data-act="rank-unchecked" data-on="0"${cv.busy ? ' disabled' : ''}>Keep ${notChecked.size === 1 ? 'it' : 'them'} apart</button></div>`);
    }
    if (ranked.length < 2) parts.push(`<div class="ms-wg-msg">Only ${ranked.length} course ranked: nothing to compare it with.${apart.length ? ' Check the course kept apart (Check my plan) or rank it too,' : ' Build or draw another course and run again,'} then compare again.</div>`);
    // 2 Dec 2026: the service's verdict ("No course is better than the others ...") only when two or more are ranked
    else parts.push(`<div class="ms-wg-big">${esc(c.text)}</div>`);
    // the measures, each apart, with a weight the user may set
    if (c.measures.length) {
      const wsel = (id: string) => {
        const v = cv.weights[id];
        const opt = (x: string, lab: string) => `<option value="${x}"${(v === undefined && x === '') || String(v) === x ? ' selected' : ''}>${lab}</option>`;
        return `<select data-weight="${esc(id)}" aria-label="Weight">${opt('', '–')}${opt('0', '0')}${opt('1', '1')}${opt('2', '2')}${opt('3', '3')}</select>`;
      };
      parts.push(`<div><b>Measures</b> <span class="ms-wg-meta">better (bold) only where a course's whole 8-in-10 range beats every other's; weights are yours, 0 to 3, and none is proposed</span>`
        + `<table class="ms-wg-tbl"><tr><th>Measure</th>${ranked.map((k) => `<th>${name(k.id)}</th>`).join('')}<th>Weight</th></tr>`
        + c.measures.map((m) => `<tr><td title="${esc(m.how)}">${esc(m.label)} <span class="ms-wg-meta">(${m.better === 'lower' ? 'lower' : 'higher'} is better)</span></td>`
          + ranked.map((k) => {
            const cell = m.cells.find((x) => x.course === k.id);
            return `<td>${cell ? (cell.better ? `<b style="color:${TONE.go.text}">${esc(cell.text)}</b>` : esc(cell.text)) : '<span class="ms-wg-meta">–</span>'}</td>`;
          }).join('') + `<td>${wsel(m.id)}</td></tr>`).join('') + `</table></div>`);
    }
    // the course by En option
    const b = c.byOption;
    if (b && b.rows.length) {
      const pct = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 10)} in 10`);
      parts.push(`<div><b>The aim against each En option</b> <span class="ms-wg-meta">the share of runs in which ${esc(b.aim)}</span>`
        + `<table class="ms-wg-tbl"><tr><th>Course</th>${b.options.map((o) => `<th>${esc(o.label)}${o.prior != null ? ` <span class="ms-wg-meta">(prior ${Math.round(o.prior * 100)} %)</span>` : ''}</th>`).join('')}<th>Largest regret</th></tr>`
        + b.rows.map((r) => `<tr><td>${name(r.course)}</td>${b.options.map((o) => {
          const v = r.shares[o.id];
          const best = b.bestFor[o.id] === r.course && b.rows.length > 1;
          const worst = r.worst === o.id;
          return `<td>${best ? `<b style="color:${TONE.go.text}">${pct(v)}</b>` : pct(v)}${worst ? ' <span class="ms-wg-meta">worst</span>' : ''}</td>`;
        }).join('')}<td>${r.regret > 0 ? pct(r.regret) + ' short' : 'none'}</td></tr>`).join('') + `</table>`
        + `<div class="ms-wg-meta">${b.maximin ? `Safest against the En's worst option (maximin): ${name(b.maximin)}. ` : ''}${b.minRegret ? `Least regret (Savage): ${name(b.minRegret)}.` : ''}</div>`
        + (b.notJudged.length ? `<div class="ms-wg-meta">Not judged by the runs yet: ${esc(b.notJudged.join('; '))}.</div>` : '') + `</div>`);
    }
    if (c.weights) {
      parts.push(`<div class="ms-wg-msg"><b>Ranking</b> ${esc(c.weights.text)}`
        + `<ul class="ms-wg-ul">${c.weights.ranking.map((r) => `<li>${name(r.course)}: ${r.score.toFixed(2)}</li>`).join('')}</ul></div>`);
    } else if (ranked.length >= 2) {
      parts.push(`<div class="ms-wg-meta">No ranking: set a weight on the measures that matter to you to see one and where it would flip.</div>`);
    }
    return parts.join('');
  }

  private _findingView(s: BoardState): string {
    const d = s.detail;
    const back = `<button class="ms-wg-btn" data-act="view" data-v="board">Back to the board</button>`;
    if (!d) return `<div class="ms-wg-msg">No finding open. Click a finding on the Board to open it here.</div><div>${back}</div>`;
    // the finding as the board holds it, while the detail is read
    const f = d.data?.finding ?? s.set?.findings.find((x) => x.id === d.id) ?? null;
    if (!f) return `<div class="ms-wg-msg">${d.busy ? 'Reading the finding…' : esc(d.error ?? 'The finding is no longer in the set.')}</div><div>${back}</div>`;
    const parts: string[] = [];
    const chip = f.kind === 'gate' ? gateWord(f.gate?.st) : KIND_WORD[f.kind] ?? f.kind;
    const tone = f.kind === 'gate' ? TONE[gateTone(f.gate?.st)] : TONE.chk;
    parts.push(`<div class="ms-wg-rest">${back}<button class="ms-wg-btn" data-act="map" aria-pressed="${s.mapOn}">${s.mapOn ? 'Hide on map' : 'Show on map'}</button>`
      + `<span class="ms-wg-chip" style="background:${tone.fill};color:${tone.fg}">${esc(chip)}</span><h3>${esc(f.title)}</h3>${f.course ? `<span class="ms-wg-meta">Course ${esc(f.course)}</span>` : ''}</div>`);
    parts.push(`<div class="ms-wg-big">${esc(f.answer.text)}</div>`);
    const dw = decideWords(f, s.hLocal);
    const odds = oddsText(f.answer.odds);
    const rg = f.answer.range
      ? (f.answer.unit === 'h from H' ? spanText(hClock(f.answer.range[0]) ?? '', hClock(f.answer.range[1]) ?? '') : `${spanText(String(f.answer.range[0]), String(f.answer.range[1]))} ${f.answer.unit}`)
      : null;
    const nums = [
      dw ? `<div class="ms-wg-num"><b>${esc(dw.by)}</b>${esc(dw.label)}${f.events?.apch && dw.label.startsWith('Order at') ? ` on ${esc(f.events.apch)}` : ''}${dw.local ? ` (${esc(dw.local)})` : ''}</div>` : '',
      odds ? `<div class="ms-wg-num"><b>${esc(odds)}</b>${esc(oddsLabel(f.model))}</div>` : '',
      rg ? `<div class="ms-wg-num"><b>${esc(rg)}</b>8 runs in 10</div>` : '',
      `<div class="ms-wg-num"><b>${esc(f.runs.n)}</b>Runs it rests on</div>`,
      `<div class="ms-wg-num"><b>${esc(trustWord(f.trust))}</b>Trust (${esc(f.model)})</div>`,
    ].join('');
    parts.push(`<div class="ms-wg-grid">${nums}</div>`);
    if (f.why?.length) {
      const rest = Math.max(0, 1 - f.why.reduce((a, w) => a + w.share, 0));
      parts.push(`<div><b>Why it spreads</b><div class="ms-wg-why">`
        + f.why.map((w) => `<span>${esc(w.text)}</span><div><div class="ms-wg-whyb" style="width:${Math.round(w.share * 100)}%"></div></div><span>${Math.round(w.share * 100)} %</span>`).join('')
        + `<span>Everything else</span><div><div class="ms-wg-whyb" style="width:${Math.round(rest * 100)}%;background:#5b6470"></div></div><span>${Math.round(rest * 100)} %</span></div></div>`);
    } else if (f.kind !== 'gate' && f.runs.n < (s.stream?.oddsFromRuns ?? 100)) {
      // 2 Dec 2026: only while the runs are short of the mark; past it a model with no why simply has none
      parts.push(`<div class="ms-wg-meta">Why it spreads is shown once enough runs exist (odds and shares from ${esc(s.stream?.oddsFromRuns ?? 100)} runs).</div>`);
    }
    // phase 5: when it fails (the smallest set of conditions holding most failing runs), and the levers that beat the spread
    if (f.failsWhen) {
      parts.push(`<div class="ms-wg-msg ms-warn"><b>Fails when</b> ${esc(f.failsWhen.text)}`
        + `<div class="ms-wg-meta">${Math.round(f.failsWhen.coverage * 100)} % of the failing runs are inside these conditions; ${Math.round(f.failsWhen.density * 100)} % of the runs inside them fail.</div></div>`);
    }
    const canTry = s.run?.status === 'done' && s.service.state !== 'unavailable';
    if (f.fix.length) parts.push(`<div class="ms-wg-msg"><b>Levers</b> <span class="ms-wg-meta">each worked out on the same runs; shown only when it beats the run-to-run spread. Try it plays the lever as a branch of this run (same seeds) and says what changed</span><ul class="ms-wg-ul">${f.fix.map((x) => `<li>${esc(x.text)}${x.odds ? `: in time ${esc(oddsText(x.odds))}` : ''}${x.cost ? `. Cost: ${esc(x.cost)}` : ''}${x.change && canTry ? ` <button class="ms-wg-btn" data-act="lever" data-fid="${esc(f.id)}" data-x="${esc(x.id)}">Try it</button>` : ''}</li>`).join('')}</ul></div>`);
    // 2 Dec 2026: what the finding asks of the planner: a bridge's load class (engineer recce), kept with the plan
    const asks = (f.asks ?? []).filter((a) => a.kind === 'bridgeClass');
    if (asks.length) {
      const given = (at: [number, number]) => (s.bridgeAnswers ?? []).find((b) => Math.abs(b.at[0] - at[0]) < 1e-5 && Math.abs(b.at[1] - at[1]) < 1e-5);
      parts.push(`<div class="ms-wg-msg ms-warn"><b>Give the class</b> <span class="ms-wg-meta">the load class from an engineer recce or what you know of the bridge; kept with the plan and sent from the next run (empty takes it back)</span>`
        + `<ul class="ms-wg-ul">${asks.map((a) => {
          const g = given(a.at);
          const field = `<input type="number" min="1" max="150" step="1" data-brc="${esc(a.id)}" value="${g ? esc(g.class) : ''}" aria-label="${esc(`Load class of ${a.label}`)}" placeholder="Cl" style="width:64px;padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit">`;
          return `<li><b>${esc(a.label)}</b>: ${esc(a.why)} ${field} <button class="ms-wg-btn" data-act="bridge-class" data-x="${esc(a.id)}">Set</button>${g ? ` <span class="ms-wg-meta">yours: class ${esc(g.class)}</span>` : ''}</li>`;
        }).join('')}</ul>`
        + `<div><button class="ms-wg-btn" data-act="gather">Gather again</button> <span class="ms-wg-meta">then Run from Start: the classes go with the scenario</span></div></div>`);
      if (s.notice) parts.push(`<div class="ms-wg-msg">${esc(s.notice)}</div>`);
    }
    // phase 7: a lever tried as a branch that the service refused says why here, where it was tried
    if (s.report?.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(s.report.error)}</div>`);
    parts.push(`<div><b>What it rests on</b><div class="ms-wg-pf">${f.proof.map((p) => this._proof(p)).join('')}</div></div>`);
    const smp = d.data?.samples ?? [];
    if (smp.length) {
      const names = [...new Set(smp.flatMap((r) => Object.keys(r.outcomes)))].filter((n) => this._belongs(n, f)).slice(0, 8);
      if (names.length) {
        parts.push(`<div><b>Sample runs</b> <span class="ms-wg-meta">run 0 is the book-rate run; names ending in H are clock times from H, in durH hours</span><table class="ms-wg-tbl"><tr><th>Run</th>${names.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>`
          + smp.map((r) => `<tr><td>${esc(r.run)}</td>${names.map((n) => `<td>${r.outcomes[n] === undefined ? '' : esc(/(latest|en|end|at)H$/.test(n) ? hClock(r.outcomes[n]) : r.outcomes[n])}</td>`).join('')}</tr>`).join('') + `</table></div>`);
      }
    } else if (d.busy) parts.push(`<div class="ms-wg-meta">Reading the sample runs…</div>`);
    else if (s.held === false) parts.push(this._notHeld(s, 'the sample runs'));
    else if (d.error) parts.push(`<div class="ms-wg-meta">${esc(d.error)}</div>`);
    return `<div class="ms-wg-fv" style="display:flex;flex-direction:column;gap:10px">${parts.join('')}</div>`;
  }

  /** Is an outcome name part of this finding (its move or option id in the name)? */
  private _belongs(name: string, f: Finding): boolean {
    const m = /^f-(?:move-[^-]+|en|reach|capacity)-(.+)$/.exec(f.id);
    return !m || name.includes(`.${m[1]}.`);
  }

  private _proof(p: Proof): string {
    const kind: Record<string, string> = { rule: 'Book', data: 'Data', model: 'Method', input: 'Your input', decision: 'Decision, no book figure' };
    const src = [p.book ? `${p.book}${p.page ? ` p ${p.page}` : ''}` : '', p.quote ? `"${p.quote}"` : '', p.equation ?? '', p.layer ? `layer ${p.layer}` : '',
      p.dataDate ? `data ${p.dataDate}` : '', p.decided ? `decided: ${p.decided}` : '', p.searched ? `searched: ${p.searched}` : '', p.path ?? ''].filter(Boolean);
    return `<div class="ms-wg-pr"><span class="ms-wg-pk">${esc(kind[p.kind] ?? p.kind)}${p.basis ? ` (${esc(p.basis)})` : ''}</span><div>${esc(p.text)}${src.length ? `<br><i>${src.map(esc).join(' · ')}</i>` : ''}</div></div>`;
  }

  /** Phase 7: on a branch: what it is, back to its parent, the En options before and after, what changed. */
  private _branchBlock(s: BoardState): string {
    const head = branchHead(s.run);
    if (!head) return '';
    const b = s.run!.branch!;
    const parts: string[] = [`<div class="ms-wg-rest"><b>${esc(head)}</b><span class="ms-wg-sp"></span><button class="ms-wg-btn" data-act="parent">Back to ${esc(s.run!.parent)}</button>`
      + `<button class="ms-wg-btn" data-act="view" data-v="report">Another report…</button></div>`];
    const w = b.weighed;
    if (w?.noneAgree) {
      parts.push(`<div class="ms-wg-msg ms-warn"><b>No run agrees with the report</b>: none of the ${esc(w.of)} runs puts that force there then. Where it could be from the sighting is shown${b.report?.confidence !== 'confirmed' ? '; the report is not confirmed, so the findings before it stand' : ''}.</div>`);
    } else if (w?.options?.length) {
      parts.push(`<div class="ms-wg-meta"><b>En options after the report</b> (${esc(w.agree)} of ${esc(w.of)} runs agree; about ${esc(Math.round(w.effective))} different runs drawn again): `
        + w.options.map((o) => {
          const tone = o.after > o.before + 0.05 ? TONE.go.text : o.after < o.before - 0.05 ? TONE.slow.text : '#f1f3f6';
          return `<span style="color:${tone};font-weight:650">${esc(o.label)} ${esc(tenths(o.after))}</span> (was ${esc(tenths(o.before))})`;
        }).join('; ') + `</div>`);
    }
    const ch = s.set?.changes ?? [];
    if (s.set && b && (b.report || b.orders?.length || b.change)) {
      if (!ch.length) parts.push(`<div class="ms-wg-meta">No deadline moved by more than the steady step and no odds by a tenth.</div>`);
      else {
        parts.push(`<div class="ms-wg-chg" role="list" aria-label="What changed">${ch.map((c) => {
          const tone = TONE[changeTone(c)];
          const word = { deadline: 'Deadline', odds: 'Odds', order: 'Order', passed: 'Passed', new: 'New', gone: 'Gone' }[c.what] ?? c.what;
          return `<span class="ms-wg-chip" style="background:${tone.fill};color:${tone.fg}">${esc(word)}</span><div data-act="finding" data-fid="${esc(c.finding)}" style="cursor:pointer"><b>${esc(c.title)}</b>: ${esc(c.text)}</div>`;
        }).join('')}</div>`);
      }
    }
    if (b.restated?.length || b.reused?.length || b.reprepared?.length) {
      const reused = b.reused ?? [];
      // 7 Dec 2026: the models whose ways or fields were read again (the change touched what they read) are said too
      parts.push(`<div class="ms-wg-meta">Worked out again: ${esc((b.restated ?? []).join(', ') || 'none')}.`
        + (b.reprepared?.length ? ` Ways and fields read again for: ${esc(b.reprepared.join(', '))}.` : '')
        + ` Carried over unchanged: ${esc(reused.length)} model${reused.length === 1 ? '' : 's'}.</div>`);
    }
    return `<div class="ms-wg-box">${parts.join('')}</div>`;
  }

  /**
   * Phase 7: the Report view. A new report (who, where within what error, when seen, how sure), orders (drag an Own
   * unit on the map, or pick it here and click its new place) and planned moves set off now, sent together as a branch
   * of the run on the board at the clock time. Nothing is sent until Run the branch.
   */
  /**
   * Phase 8: the Cells view. A cell (Blue, Red) sees the picture the service gives its key and gives its orders; White
   * sees the truth (or either cell's picture), moves the game clock, injects and rules (each with its reason) and ends
   * the game; the after-action table is the record. The cell is the service's answer for this key.
   */
  private _cellsView(s: BoardState): string {
    const c = s.cells;
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    if (!c) return parts.join('') + `<div class="ms-wg-msg">Asking the service who this key is…</div>`;
    const opt = (v: string, label: string, cur: string | undefined) => `<option value="${esc(v)}"${v === (cur ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
    const inp = (f: string, v: string, attrs = '', w = 90) => `<input data-cellf="${f}" value="${esc(v)}" ${attrs} style="width:${w}px;padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit">`;
    const d = c.draft;
    const who = c.who;
    const cell = who?.cell ?? '';
    parts.push(`<div class="ms-wg-rest"><b>${who ? (cell ? `This key plays ${esc(cellWord(cell))}` : `This key (${esc(who.role)}) plays no cell`) : 'Asking who this key is…'}</b>`
      + `<span class="ms-wg-meta">${who && !who.restricted ? 'No keys on this service: every caller is admin and plays White.' : who ? `role ${esc(who.role)}` : ''}</span><span class="ms-wg-sp"></span>`
      + `<select data-cellf="game" aria-label="Game">${opt('', c.games.length ? 'Choose a game…' : 'No games yet', c.game?.game)}${c.games.map((g) => opt(g.game, `${g.game}: ${g.name} (${g.status === 'ended' ? 'ended' : g.clock})`, c.game?.game)).join('')}</select>`
      + `<button class="ms-wg-btn" data-act="cell" data-c="refresh">Refresh</button></div>`);
    if (cell === 'white') {
      parts.push(`<details class="ms-wg-box"${c.game ? '' : ' open'}><summary><b>New game</b> <span class="ms-wg-meta">from the scenario gathered (Start)</span></summary><div class="ms-wg-form">`
        + `<label>Name</label><div>${inp('name', d.name, 'maxlength="120" placeholder="Ex 1, cell play"', 220)}</div>`
        + `<label>Blue plays</label><div><select data-cellf="course" aria-label="Course Blue plays">${c.courses.map((k) => opt(k.id, `${k.id}: ${k.label}`, d.course || c.courses[0]?.id)).join('') || opt('', 'Gather first', '')}</select></div>`
        + `<label>The En on</label><div><select data-cellf="option" aria-label="The truth's En option">${opt('', 'Drawn from the priors', d.option)}${c.options.map((o) => opt(o.id, o.label, d.option)).join('')}</select> <span class="ms-wg-meta">Red may choose another while the clock is at or before H.</span></div>`
        + `<label>Seed</label><div>${inp('seed', d.seed, 'type="number" step="1" placeholder="random"')} <span class="ms-wg-meta">the same seed and scenario give the same truth</span></div>`
        + `<label>Report delay (min)</label><div>Blue ${inp('delayBlue', d.delayBlue, 'type="number" min="0" max="1440" step="1"', 70)} Red ${inp('delayRed', d.delayRed, 'type="number" min="0" max="1440" step="1"', 70)} <span class="ms-wg-meta">your figure: how long a sighting takes to reach the cell</span></div>`
        + `<label>Clock starts at (h)</label><div>${inp('startH', d.startH, 'type="number" step="0.25" placeholder="the window\'s start"')}</div></div>`
        + `<div><button class="ms-wg-btn ms-pri" data-act="cell" data-c="create"${!c.canCreate || c.busy ? ' disabled' : ''}>${c.busy ? 'Making…' : 'Make the game'}</button>`
        + `${c.canCreate ? '' : ' <span class="ms-wg-meta">Gather the plan first (Start view).</span>'}</div></details>`);
    }
    if (c.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(c.error)}</div>`);
    else if (c.note) parts.push(`<div class="ms-wg-msg">${esc(c.note)}</div>`);
    const g = c.game;
    if (!g) return parts.join('') + `<div class="ms-wg-msg">${cell === 'white' ? 'Make a game above, or choose one.' : 'Choose a game White has made.'}</div>`;
    const local = localClock(g.clockH, s.hLocal);
    const delay = (k: string) => (g.reportDelayMin?.[k] ?? 0);
    parts.push(`<div class="ms-wg-rest"><b>${esc(g.name)}</b><span class="ms-wg-meta">${esc(g.game)} · Blue plays course ${esc(g.course)} · clock <b>${esc(g.clock)}</b>${local ? ` (${esc(local)})` : ''} · `
      + `${g.status === 'ended' ? 'ended' : g.working ? 'the truth is being worked out…' : 'open'} · reports reach Blue ${esc(delay('blue'))} min, Red ${esc(delay('red'))} min after the sighting`
      + `${c.mode ? ` · ${c.mode === 'stream' ? 'live' : 'polling'}` : ''}</span></div>`);
    if (c.sides.length > 1) {
      parts.push(`<div class="ms-wg-runs"><b>Picture</b>${c.sides.map((sd) => `<button class="ms-wg-crs" data-act="cell" data-c="side" data-v="${sd}" aria-pressed="${sd === c.side}">${esc(sd === 'truth' ? 'The truth' : `${cellWord(sd)}'s picture`)}</button>`).join('')}</div>`);
    }
    // the picture
    const p = c.picture;
    let pic = '<div class="ms-wg-meta">No picture for this key.</div>';
    if (p) {
      const src = (u: { source: string; seenAtH?: number; reportedAtH?: number; state: string }) => u.source === 'own' ? 'own' : u.source === 'truth' ? 'truth'
        : u.source === 'report' ? u.state : u.source === 'overrule' ? `ruled seen${u.reportedAtH != null ? `, reported ${hClock(u.reportedAtH)}` : ''}`
        : `seen ${hClock(u.seenAtH ?? null)}, reported ${hClock(u.reportedAtH ?? null)}`;
      const row = (u: Picture['units'][number]) => `<tr><td>${esc(u.side === 'own' ? 'Own' : 'En')}</td><td>${esc(u.label)}</td><td>${esc(u.state)}</td><td class="ms-wg-meta">${esc(src(u))}</td><td class="ms-wg-meta">${esc(u.at[1].toFixed(4))}, ${esc(u.at[0].toFixed(4))}</td></tr>`;
      pic = `<table class="ms-wg-tbl"><thead><tr><th>Side</th><th>Unit</th><th>State</th><th>Known by</th><th>Place</th></tr></thead><tbody>${p.units.map(row).join('') || '<tr><td colspan="5" class="ms-wg-meta">Nothing in the picture.</td></tr>'}</tbody></table>`
        + (p.option ? `<div class="ms-wg-meta">The En is on <b>${esc(c.options.find((o) => o.id === p.option)?.label ?? p.option)}</b>${p.side === 'blue' ? ' (as the reports put him)' : ''}.</div>` : '')
        + (p.reports.length ? `<div><b style="font-size:13.5px">Reports</b><ul class="ms-wg-ul">${p.reports.map((r) => `<li><b>${esc(r.clock)}</b> ${esc(r.text)}</li>`).join('')}</ul></div>` : '')
        + (p.notes.length ? `<div class="ms-wg-meta">${p.notes.map((n) => esc(n)).join(' ')}</div>` : '')
        + (p.working ? `<div class="ms-wg-msg ms-warn">The truth is being worked out: the picture follows.</div>` : '');
    }
    const picBox = `<div class="ms-wg-box"><h4>${esc(p ? (p.side === 'truth' ? 'The truth' : `${cellWord(p.side)}'s picture`) : 'Picture')} at ${esc(p?.clock ?? g.clock)}</h4>${pic}</div>`;
    // what this key may do
    const ended = g.status === 'ended';
    const acts: string[] = [];
    const blueOrders = cell === 'blue' || cell === 'white';
    const redOrders = cell === 'red' || cell === 'white';
    if (!ended && blueOrders) {
      const own = c.ownUnits.map((u) => {
        const picking = c.picking === `order:${u.id}`;
        return `<button class="ms-wg-crs" data-act="cell" data-c="pick" data-v="${esc(u.id)}" aria-pressed="${picking}">${picking ? 'Click the map… (Esc)' : `Move ${esc(u.label)}…`}</button>`;
      }).join(' ');
      const pending = d.orders.length ? `<ul class="ms-wg-ul">${d.orders.map((o) => `<li>${esc(o.label)} to ${esc(o.to[1].toFixed(4))}, ${esc(o.to[0].toFixed(4))} <button class="ms-wg-x" data-act="cell" data-c="unorder" data-v="${esc(o.unit)}" aria-label="Take this order back">✕</button></li>`).join('')}</ul>` : '';
      const moves = c.moves.length ? c.moves.map((m) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cellf="setoff:${esc(m.id)}"${d.setOff.includes(m.id) ? ' checked' : ''}>Set off now: ${esc(m.label)}</label>`).join('') : '';
      acts.push(`<div class="ms-wg-box"><h4>${cell === 'white' ? 'Order for Blue' : 'Orders'}</h4><div style="display:flex;gap:6px;flex-wrap:wrap">${own || '<span class="ms-wg-meta">No Own units known here: gather the plan (Start).</span>'}</div>${pending}${moves}`
        + `<div><button class="ms-wg-btn ms-pri" data-act="cell" data-c="orders"${c.busy || g.working ? ' disabled' : ''}>Send the orders</button> <span class="ms-wg-meta">released at the game clock, ${esc(g.clock)}; the truth is worked out again</span></div></div>`);
    }
    if (!ended && redOrders) {
      acts.push(`<div class="ms-wg-box"><h4>${cell === 'white' ? 'Order for Red' : 'The En\'s option'}</h4><div><select data-cellf="option2" aria-label="The option the En takes">${opt('', 'Choose…', d.option2)}${c.options.map((o) => opt(o.id, o.label, d.option2)).join('')}</select> `
        + `<button class="ms-wg-btn ms-pri" data-act="cell" data-c="option"${c.busy || g.clockH > 0 ? ' disabled' : ''}>Take it</button></div>`
        + `<div class="ms-wg-meta">${g.clockH > 0 ? 'Past H the En is committed: a change of option mid-approach is not modelled (White may rule it).' : 'At or before H the En may still choose his approach.'} Moving the En's units otherwise is not modelled.</div></div>`);
    }
    if (!ended && cell === 'white') {
      const step = (h: number, w: string) => `<button class="ms-wg-btn" data-act="cell" data-c="clock" data-v="${h}"${c.busy || g.working ? ' disabled' : ''}>${w}</button>`;
      acts.push(`<div class="ms-wg-box"><h4>The game clock</h4><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${step(0.25, '+15 min')}${step(0.5, '+30 min')}${step(1, '+1 h')}${step(2, '+2 h')}`
        + ` to ${inp('clockTo', d.clockTo, 'type="number" step="0.25" placeholder="h from H"', 80)}<button class="ms-wg-btn" data-act="cell" data-c="clock" data-v="to"${c.busy || g.working ? ' disabled' : ''}>Go</button></div>`
        + `<div class="ms-wg-meta">Forward only, to ${esc(hClock(g.toH))}. The reports that reach each cell in the step are sent to it.</div></div>`);
      const injectForm = d.injKind === 'report'
        ? `<label>To</label><div><select data-cellf="injTo">${opt('blue', 'Blue', d.injTo)}${opt('red', 'Red', d.injTo)}${opt('both', 'Both', d.injTo)}</select></div><label>Report</label><div>${inp('injText', d.injText, 'maxlength="500" placeholder="The report as the cell receives it"', 260)}</div>`
        : `<label>Ground</label><div><select data-cellf="ground">${opt('', 'As it is', d.ground)}${opt('dry', 'Dry', d.ground)}${opt('wet', 'Wet', d.ground)}</select></div>`
          + `<label>Visibility</label><div><select data-cellf="visibility">${opt('', 'As it is', d.visibility)}${['odds', 'clear', 'haze', 'fog'].map((v) => opt(v, v, d.visibility)).join('')}</select> <span class="ms-wg-meta">the models read conditions for the whole window: the truth is worked out again from the start</span></div>`;
      acts.push(`<div class="ms-wg-box"><h4>Inject</h4><div class="ms-wg-form"><label>Kind</label><div><select data-cellf="injKind">${opt('report', 'A report to a cell', d.injKind)}${opt('conditions', 'A change of conditions', d.injKind)}</select></div>${injectForm}`
        + `<label>Why</label><div>${inp('injWhy', d.injWhy, 'maxlength="500" placeholder="Needed: it goes in the record"', 260)}</div></div>`
        + `<div><button class="ms-wg-btn" data-act="cell" data-c="inject"${c.busy ? ' disabled' : ''}>Inject</button></div></div>`);
      const units = d.ovSide === 'blue' ? c.enUnits : c.ownUnits;
      const ovForm = d.ovKind === 'option'
        ? `<label>The En is on</label><div><select data-cellf="ovOption">${opt('', 'Choose…', d.ovOption)}${c.options.map((o) => opt(o.id, o.label, d.ovOption)).join('')}</select></div>`
        : `<label>Cell</label><div><select data-cellf="ovSide">${opt('blue', 'Blue', d.ovSide)}${opt('red', 'Red', d.ovSide)}</select></div>`
          + `<label>Unit</label><div><select data-cellf="ovUnit">${d.ovSide === 'blue' ? opt('', 'The En (his lead)', d.ovUnit) : opt('', 'Choose…', d.ovUnit)}${units.map((u) => opt(u.id, u.label, d.ovUnit)).join('')}</select></div>`
          + `<label>${d.ovKind === 'seen' ? 'From (h)' : 'Until (h)'}</label><div>${inp('ovH', d.ovH, `type="number" step="0.25" placeholder="${d.ovKind === 'seen' ? 'now' : 'the end'}"`, 80)}</div>`;
      acts.push(`<div class="ms-wg-box"><h4>Ruling</h4><div class="ms-wg-form"><label>Kind</label><div><select data-cellf="ovKind">${opt('seen', 'A cell has seen…', d.ovKind)}${opt('unseen', 'A cell has not seen…', d.ovKind)}${opt('option', 'The En\'s option is…', d.ovKind)}</select></div>${ovForm}`
        + `<label>Why</label><div>${inp('ovWhy', d.ovWhy, 'maxlength="500" placeholder="Needed: it goes in the record"', 260)}</div></div>`
        + `<div><button class="ms-wg-btn" data-act="cell" data-c="overrule"${c.busy ? ' disabled' : ''}>Rule</button> <span class="ms-wg-meta">The cells are not told of a ruling, only what it does to their picture.</span></div></div>`);
      acts.push(`<div class="ms-wg-box"><h4>End the game</h4><div>${inp('endWhy', d.endWhy, 'maxlength="500" placeholder="Why (optional)"', 200)} <button class="ms-wg-btn" data-act="cell" data-c="end"${c.busy ? ' disabled' : ''}>End</button></div></div>`);
    }
    parts.push(`<div class="ms-wg-cols">${picBox}<div>${acts.join('') || `<div class="ms-wg-meta">${ended ? 'The game has ended.' : 'This key gives no orders.'}</div>`}</div></div>`);
    // the record: White's (an analyst's once ended) as the after-action table; a cell's own stream
    if (c.aar) {
      parts.push(`<div class="ms-wg-box"><h4>After action${ended ? '' : ' (so far)'}</h4>${c.summary.length ? `<ul class="ms-wg-ul">${c.summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`
        + `<table class="ms-wg-tbl"><thead><tr><th>#</th><th>Clock</th><th>Who</th><th>What</th><th>Why</th></tr></thead><tbody>`
        + c.aar.map((r) => `<tr><td>${esc(r.rev)}</td><td>${esc(r.clock)}${r.local ? ` <span class="ms-wg-meta">${esc(r.local)}</span>` : ''}</td><td>${esc(r.who)}</td><td>${r.side ? `<span class="ms-wg-meta">${esc(r.side)}:</span> ` : ''}${esc(r.text)}</td><td class="ms-wg-meta">${esc(r.why)}</td></tr>`).join('')
        + `</tbody></table></div>`);
    } else if (c.entries.length) {
      parts.push(`<div class="ms-wg-box"><h4>${esc(cellWord(cell))}'s log</h4><ul class="ms-wg-ul">${[...c.entries].reverse().slice(0, 40).map((e) => `<li><b>${esc(e.clock)}</b> ${esc(e.text)}</li>`).join('')}</ul></div>`);
    }
    return parts.join('');
  }

  /**
   * Phase 8: the Analyst view. Batch: planned variations of the scenario gathered, every combination a run, their
   * decisions side by side and what moves each. What happened: values set against a run's 8-in-10 ranges. Calibration:
   * how often what happened fell inside, per forecast kind, and the proposals for the user (never applied).
   */
  private _analystView(s: BoardState): string {
    const a = s.analyst;
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    if (!a) return parts.join('') + `<div class="ms-wg-msg">Asking the service who this key is…</div>`;
    const opt = (v: string, label: string, cur: string) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    const field = 'padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit';
    const sec = (id: string, label: string) => `<button class="ms-wg-crs" data-act="an" data-c="section" data-v="${id}" aria-pressed="${a.section === id}">${label}</button>`;
    const who = a.who ? `This key: ${esc(a.who.role || 'planner')}${a.who.restricted ? '' : ' (no keys on this service: every caller is admin)'}` : '';
    parts.push(`<div class="ms-wg-runs">${sec('batch', 'Batch')}${sec('actuals', 'What happened')}${sec('calibration', 'Calibration')}`
      + `<span class="ms-wg-sp"></span><span class="ms-wg-meta">${who}</span><button class="ms-wg-btn" data-act="an" data-c="refresh">Refresh</button></div>`);
    if (a.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(a.error)}</div>`);
    else if (a.note) parts.push(`<div class="ms-wg-msg">${esc(a.note)}</div>`);
    const may = a.section === 'batch' ? a.may.batch : a.may.actuals;
    if (!may) {
      return parts.join('') + `<div class="ms-wg-msg ms-warn">This key's role (${esc(a.who?.role ?? '')}) may not ${a.section === 'batch' ? 'run batches: a planner, analyst or admin may' : 'record what happened or read the calibration: a planner, analyst, White or admin may'}.</div>`;
    }

    if (a.section === 'batch') {
      const d = a.draft;
      const rows = d.vary.map((r, i) => {
        const known = a.offered.some((o) => o.path === r.path);
        const sel = `<select data-anf="vary:${i}:path" aria-label="Part to vary">${known ? '' : opt(r.path, r.path, r.path)}${a.offered.map((o) => opt(o.path, o.label, r.path)).join('')}</select>`;
        const inp = r.path === 'inputs.<path>' ? ` <input type="text" data-anf="vary:${i}:input" value="${esc(r.input ?? '')}" placeholder="detect.meanTimeMin" aria-label="The figure's path" style="${field};width:170px">` : '';
        return `<tr><td>${sel}${inp}</td><td><input type="text" data-anf="vary:${i}:values" value="${esc(r.values)}" placeholder="${esc(a.hints[i] ?? '')}" aria-label="Values" style="${field};width:220px"></td>`
          + `<td class="ms-wg-meta">${esc(a.hints[i] ?? '')}</td><td><button class="ms-wg-x" data-act="an" data-c="del-vary" data-v="${i}" aria-label="Take this part out">✕</button></td></tr>`;
      }).join('');
      const plan = a.plan;
      const ready = a.hasScenario && !plan.problems.length && plan.combos > 0 && !a.busy;
      const summary = plan.problems.length
        ? `<div class="ms-wg-msg ms-warn"><b>Not ready</b><ul class="ms-wg-ul">${plan.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`
        : `<div class="ms-wg-meta"><b style="color:#fff">${esc(plan.combos)} combination${plan.combos === 1 ? '' : 's'}</b>, each a run of ${esc(plan.runsEach)}; queued one after another. Every variant is checked by the service before any is queued.</div>`
          + plan.notes.map((n) => `<div class="ms-wg-meta">${esc(n)}</div>`).join('');
      parts.push(`<details class="ms-wg-box"${a.formOpen ? ' open' : ''}><summary data-act="an" data-c="form" style="cursor:pointer"><b>New batch</b> <span class="ms-wg-meta">varies the scenario gathered (Start); every combination of the values is a run</span></summary>`
        + (a.hasScenario ? '' : `<div class="ms-wg-msg ms-warn">Gather the plan first (Start view): a batch varies that scenario.</div>`)
        + `<table class="ms-wg-tbl"><thead><tr><th>Part</th><th>Values</th><th>Takes</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
        + `<div><button class="ms-wg-btn" data-act="an" data-c="add-vary">Add a part</button></div>`
        + `<div class="ms-wg-form"><label>Name</label><div><input type="text" data-anf="name" value="${esc(d.name)}" maxlength="120" placeholder="Ground and month" style="${field};width:220px"></div>`
        + `<label>Runs each</label><div><input type="text" data-anf="runs" value="${esc(d.runs)}" placeholder="as Start: ${esc(plan.runsEach || 'auto')}" style="${field};width:120px"> <span class="ms-wg-meta">auto, or a whole number (fewer runs, a quicker batch)</span></div></div>`
        + summary
        + `<div><button class="ms-wg-btn ms-pri" data-act="an" data-c="start"${ready ? '' : ' disabled'}>${a.busy === 'batch' ? 'Starting…' : 'Run the batch'}</button></div></details>`);
      if (a.batches.length) {
        parts.push(`<div class="ms-wg-runs"><b>Batch</b><select data-anf="batch" aria-label="Batch">${a.batches.map((b) => opt(b.batch, `${b.batch}: ${b.name} (${b.variants.length} variants)`, a.batch?.batch ?? '')).join('')}</select>`
          + (a.batch ? `<span class="ms-wg-meta">${esc(a.batch.variants.length - a.pending)} of ${esc(a.batch.variants.length)} ended${a.pending ? ' · following…' : ''} · made ${esc(a.batch.createdAt.replace('T', ' ').replace(/Z$/, ' UTC'))}</span>` : '')
          + `</div>`);
      }
      const b = a.batch;
      if (b) {
        const decisions = a.table;
        const head = `<tr><th>#</th><th>Variant</th><th>Status</th>${decisions.map((r) => `<th title="${esc(r.title)}">${esc(r.title.length > 34 ? `${r.title.slice(0, 33)}…` : r.title)}</th>`).join('')}<th></th></tr>`;
        const body = b.variants.map((v, i) => {
          const cells = decisions.map((r) => {
            const c = r.cells[i];
            if (!c || c.h === null) return `<td class="ms-wg-meta">${esc(c?.text ? 'no deadline' : '–')}</td>`;
            const color = c.mark === 'earliest' ? TONE.nogo.text : c.mark === 'latest' ? TONE.go.text : '#f1f3f6';
            return `<td style="color:${color}" title="${esc(c.text)}">${esc(hClock(c.h))}${c.local ? ` <span class="ms-wg-meta">${esc(c.local)}</span>` : ''}${c.odds ? `<br><span class="ms-wg-meta">${esc(c.odds)}</span>` : ''}</td>`;
          }).join('');
          const open = v.status === 'done' && v.run ? `<button class="ms-wg-btn" data-act="an" data-c="open-run" data-v="${esc(v.run)}" title="Show this variant's run on the Board">Open</button>` : '';
          return `<tr><td>${i + 1}</td><td>${esc(a.variantLabels[i] ?? v.label)}</td><td class="ms-wg-meta">${esc(v.status)}${v.run ? ` · ${esc(v.run)}` : ''}</td>${cells}<td>${open}</td></tr>`;
        }).join('');
        const foot = decisions.length ? `<tr><td></td><td class="ms-wg-meta">Across the variants</td><td></td>${decisions.map((r) => `<td class="ms-wg-meta">${r.spreadMin ? `${esc(r.spreadMin)} min apart` : '–'}</td>`).join('')}<td></td></tr>` : '';
        parts.push(`<div class="ms-wg-box"><h4>${esc(b.name)}</h4><div style="overflow-x:auto"><table class="ms-wg-tbl"><thead>${head}</thead><tbody>${body}${foot}</tbody></table></div>`
          + (decisions.length ? `<div class="ms-wg-meta">Decide-by times per variant; <span style="color:${TONE.nogo.text}">earliest</span> and <span style="color:${TONE.go.text}">latest</span> marked. Hover a cell for the finding's words.</div>`
            : `<div class="ms-wg-meta">${a.pending ? 'The decisions come in as each variant ends.' : 'No decision findings in the variants: the table lists decisions (a time to act by), as the service gives it. Open a variant to read its other findings on the Board.'}</div>`)
          + `</div>`);
        if (a.effects.length) {
          const by = new Map<string, typeof a.effects>();
          for (const e of a.effects) by.set(e.title, [...(by.get(e.title) ?? []), e]);
          parts.push(`<div class="ms-wg-box"><h4>What moves each decision</h4>`
            + [...by.entries()].slice(0, 8).map(([title, list]) => `<div><b style="font-size:13.5px">${esc(title)}</b><ul class="ms-wg-ul">${list.slice(0, 4).map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul></div>`).join('')
            + `<div class="ms-wg-meta">Means over the variants that share each value; in a full batch every other part takes each of its values alike. A forecast, not a result: record what happened to test it.</div></div>`);
        }
      }
      return parts.join('');
    }

    if (a.section === 'actuals') {
      if (!a.runs.length) return parts.join('') + `<div class="ms-wg-msg">No run that has ended: play the plan (Start), then record here what happened in the exercise.</div>`;
      parts.push(`<div class="ms-wg-runs"><b>Run</b><select data-anf="run" aria-label="Run what happened is set against">${a.runs.map((r) => opt(r.run, `${r.run}: ${r.name}${r.current ? ' (on the board)' : ''}`, a.draft.run)).join('')}</select>`
        + `<span class="ms-wg-meta">set against the run's latest findings, each against its 8-in-10 range</span></div>`);
      if (!a.rows.length) return parts.join('') + `<div class="ms-wg-msg">No finding of this run carries an 8-in-10 range (too few runs, or none that gives one): play more runs, then record.</div>`;
      const ph = (u: string) => (u === 'h from H' ? `H+2:30 or ${s.hLocal ? '07:45' : '2.5'}` : u === 'min' ? '95 or 1:35' : u === 'h' ? '1.5 or 1:30' : 'a number');
      const body = a.rows.map((r) => {
        const err = a.rowErrors[r.finding];
        const rec = r.actual ? `<span style="color:${r.actual.where === 'inside' ? TONE.go.text : TONE.slow.text}">${esc(r.actualText)}</span>${r.actual.note ? `<br><span class="ms-wg-meta">${esc(r.actual.note)}</span>` : ''}` : '<span class="ms-wg-meta">–</span>';
        return `<tr><td><b>${esc(r.title)}</b><br><span class="ms-wg-meta">${esc(forecastKindWord(r.kind))}${r.course ? ` · Course ${esc(r.course)}` : ''}</span></td>`
          + `<td>${esc(r.rangeText)}</td>`
          + `<td><input type="text" data-anf="val:${esc(r.finding)}" value="${esc(a.draft.values[r.finding] ?? '')}" placeholder="${esc(ph(r.unit))}" aria-label="What happened, ${esc(r.unit)}" style="${field};width:120px${err ? `;border-color:${TONE.nogo.dot}` : ''}">${err ? `<br><span style="color:${TONE.nogo.text};font-size:13px">${esc(err)}</span>` : ''}</td>`
          + `<td><input type="text" data-anf="note:${esc(r.finding)}" value="${esc(a.draft.notes[r.finding] ?? '')}" maxlength="500" placeholder="Ex, serial, source" aria-label="Note" style="${field};width:150px"></td>`
          + `<td>${rec}</td></tr>`;
      }).join('');
      parts.push(`<div class="ms-wg-box"><div style="overflow-x:auto"><table class="ms-wg-tbl"><thead><tr><th>Finding</th><th>Forecast (8 in 10)</th><th>What happened</th><th>Note</th><th>Recorded</th></tr></thead><tbody>${body}</tbody></table></div>`
        + `<div class="ms-wg-meta">Times from H as H+2:30, H-0:45 or 2.5, or the local time (H at ${esc(s.hLocal)}; add +1d for the next day); durations in minutes, or h:mm. A new value for a finding replaces the one recorded.</div>`
        + `<div><button class="ms-wg-btn ms-pri" data-act="an" data-c="record"${a.busy ? ' disabled' : ''}>${a.busy === 'record' ? 'Recording…' : 'Record'}</button></div></div>`);
      return parts.join('');
    }

    // calibration
    const c = a.calibration;
    parts.push(`<div class="ms-wg-rest"><button class="ms-wg-btn" data-act="an" data-c="calibrate"${a.busy ? ' disabled' : ''}>${a.busy === 'calibration' ? 'Reading…' : 'Read the report again'}</button>`
      + `<button class="ms-wg-btn" data-act="an" data-c="copy-cal"${c ? '' : ' disabled'}>Copy the report</button>`
      + `<span class="ms-wg-meta">Over every run this key may read that has values recorded.</span></div>`);
    if (!c) return parts.join('');
    if (!a.calRows.length) parts.push(`<div class="ms-wg-msg">Nothing recorded yet: record what happened against a run's findings (What happened), then read the report.</div>`);
    else {
      const body = a.calRows.map((r) => `<tr><td><b>${esc(r.word)}</b>${r.unit ? ` <span class="ms-wg-meta">${esc(r.unit)}</span>` : ''}</td><td>${esc(r.n)}</td><td>${esc(r.inside)}</td><td>${esc(r.below)}</td><td>${esc(r.above)}</td>`
        + `<td>${esc(r.share)} <span class="ms-wg-meta">(80 % expected)</span></td><td><span class="ms-wg-chip" style="background:${TONE[r.tone].fill};color:${TONE[r.tone].fg}">${esc(r.verdict)}</span></td></tr>`
        + `<tr><td colspan="7" class="ms-wg-meta" style="padding-top:0">${esc(r.text)}</td></tr>`).join('');
      parts.push(`<div class="ms-wg-box"><h4>Forecasts against what happened</h4><div style="overflow-x:auto"><table class="ms-wg-tbl"><thead><tr><th>Forecast kind</th><th>Recorded</th><th>Inside</th><th>Below</th><th>Above</th><th>Share inside</th><th>Verdict</th></tr></thead><tbody>${body}</tbody></table></div>`
        + (c.notes.length ? `<div class="ms-wg-meta">${c.notes.map((n) => esc(n)).join(' ')}</div>` : '') + `</div>`);
    }
    if (c.proposals.length) {
      parts.push(`<div class="ms-wg-box"><h4>Proposals, for you to decide</h4>`
        + c.proposals.map((p) => `<div class="ms-wg-msg ms-warn"><b>${esc(p.kind)}: ${esc(p.change)}</b><div>${esc(p.text)}</div>`
          + (p.restsOn.length ? `<div class="ms-wg-meta">Rests on:</div><ul class="ms-wg-ul">${p.restsOn.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '') + `</div>`).join('')
        + `<div class="ms-wg-meta">The service writes these to its calibration folder and changes no doctrine file; neither does the board. A figure changes only when you edit it, with its book and page or your decision.</div></div>`);
    } else if (a.calRows.length) {
      parts.push(`<div class="ms-wg-meta">No proposal: no forecast kind has yet been shown too narrow or too wide.</div>`);
    }
    if (a.copied) parts.push(`<textarea class="ms-wg-ta" readonly aria-label="The calibration report" rows="10">${esc(a.copied)}</textarea>`);
    return parts.join('');
  }

  private _reportView(s: BoardState): string {
    const r = s.report;
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    if (!r || !r.parent) {
      return parts.join('') + `<div class="ms-wg-msg">No run to branch from: play the plan first (Start), then send a report or an order here at the clock time.</div>`;
    }
    const local = localClock(r.atH, s.hLocal);
    parts.push(`<div class="ms-wg-rest"><b>A new report or order at ${esc(hClock(r.atH))}${local ? ` (${esc(local)})` : ''}</b>`
      + `<span class="ms-wg-meta">the Board's clock; it branches run ${esc(r.parent.run)} (${esc(r.parent.basedOn)} runs, the same seeds)</span></div>`);
    if (!r.parent.done) parts.push(`<div class="ms-wg-msg ms-warn">Run ${esc(r.parent.run)} is still going: Stop here (Board) or let it end before branching from it.</div>`);
    const opt = (v: string, label: string, cur: string) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    const who = `<select data-rep="who" aria-label="Who was seen">${opt('', 'The En (any)', r.who)}`
      + (r.enUnits.length ? `<optgroup label="En units">${r.enUnits.map((u) => opt(`unit:${u.id}`, u.label, r.who)).join('')}</optgroup>` : '')
      + (r.kinds.length ? `<optgroup label="A kind of force">${r.kinds.map((k) => opt(`kind:${k}`, k, r.who)).join('')}</optgroup>` : '') + `</select>`;
    const option = `<select data-rep="option" aria-label="On option">${opt('', 'Not said', r.option)}${r.options.map((o) => opt(o.id, o.label, r.option)).join('')}</select>`;
    const where = r.at
      ? `${esc(r.at[1].toFixed(5))}, ${esc(r.at[0].toFixed(5))} <button class="ms-wg-btn" data-act="pick" data-what="report">Pick again</button>`
      : `<button class="ms-wg-btn" data-act="pick" data-what="report"${r.picking === 'report' ? ' aria-pressed="true"' : ''}>${r.picking === 'report' ? 'Click the map… (Esc)' : 'Pick on the map'}</button>`;
    const conf = (['confirmed', 'likely', 'doubtful'] as const).map((c) => `<label style="display:inline-flex;gap:4px;margin-right:10px"><input type="radio" name="ms-wg-conf" data-rep="confidence" value="${c}"${r.confidence === c ? ' checked' : ''}>${c[0].toUpperCase()}${c.slice(1)}</label>`).join('');
    const report = `<div class="ms-wg-box"><h4>Report</h4><div class="ms-wg-form">`
      + `<label>Seen</label><div>${who}</div>`
      + `<label>On option</label><div>${option}</div>`
      + `<label>Where</label><div>${where}</div>`
      + `<label>Within (m)</label><div><input type="number" min="1" max="50000" step="50" data-rep="errorM" value="${esc(r.errorM)}" aria-label="How far off the place may be, metres"></div>`
      + `<label>Seen at (h from H)</label><div><input type="number" step="0.25" data-rep="seenAtH" value="${esc(r.seenAtH)}" aria-label="When seen, hours from H"> <span class="ms-wg-meta">${esc(hClock(r.seenAtH))}${localClock(r.seenAtH, s.hLocal) ? ` (${esc(localClock(r.seenAtH, s.hLocal))})` : ''}</span></div>`
      + `<label>How sure</label><div>${conf}</div>`
      + `<label>As sent</label><div><input type="text" maxlength="500" data-rep="text" value="${esc(r.text)}" placeholder="The report in the sender's words (optional)"></div>`
      + `</div><div class="ms-wg-meta">Confirmed: a run that puts the En elsewhere then keeps no weight. Likely and doubtful keep some (WargameDoctrine report.weight, a decision: the books grade reports and give no number). A place needs Within; an option alone needs no place.</div>`
      + `<div><button class="ms-wg-btn" data-act="clear-report">Clear the report</button></div></div>`;
    const crs = r.courses.length > 1 ? `<div class="ms-wg-form"><label>Course</label><div><select data-rep="course" aria-label="Course the orders are for">${r.courses.map((c) => opt(c.id, `${c.id}: ${c.label}`, r.course)).join('')}</select></div></div>` : '';
    const own = r.ownUnits.map((u) => {
      const picking = r.picking === `order:${u.id}`;
      return `<button class="ms-wg-crs" data-act="pick" data-what="order:${esc(u.id)}" aria-pressed="${picking}" title="Then click where it is ordered to">${picking ? 'Click the map… (Esc)' : `Move ${esc(u.label)}…`}</button>`;
    }).join(' ');
    const pending = r.orders.length
      ? `<ul class="ms-wg-ul">${r.orders.map((o, i) => `<li>${esc(o.label)} to ${esc(o.to[1].toFixed(4))}, ${esc(o.to[0].toFixed(4))}, released at ${esc(hClock(r.atH))} <button class="ms-wg-x" data-act="unorder" data-i="${i}" aria-label="Take this order back">✕</button></li>`).join('')}</ul>`
      : `<div class="ms-wg-meta">No order yet.</div>`;
    const moves = r.moves.filter((m) => !r.course || m.course === r.course);
    const setOff = moves.length
      ? moves.map((m) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-setoff="${esc(m.id)}"${r.setOff.includes(m.id) ? ' checked' : ''}>Set off now: ${esc(m.label)}</label>`).join('')
      : `<div class="ms-wg-meta">The course plans no moves.</div>`;
    const orders = `<div class="ms-wg-box"><h4>Orders</h4>${crs}`
      + `<div class="ms-wg-rest"><button class="ms-wg-btn" data-act="drag" aria-pressed="${r.drag}">${r.drag ? 'Hide the units to drag' : 'Drag units on the map'}</button><span class="ms-wg-meta">Drag an Own unit to its new place, or:</span></div>`
      + `<div style="display:flex;gap:6px;flex-wrap:wrap">${own || '<span class="ms-wg-meta">No Own units in the scenario.</span>'}</div>`
      + pending + `<div><b style="font-size:13.5px">Planned moves</b>${setOff}</div>`
      + `<div class="ms-wg-meta">An order is released at the clock time: the move is then in time or late, not a decision.</div></div>`;
    parts.push(`<div class="ms-wg-cols">${report}${orders}</div>`);
    const any = (r.who || r.option || r.at) || r.orders.length || r.setOff.length;
    parts.push(`<div class="ms-wg-rest"><span class="ms-wg-meta">Name</span><input type="text" maxlength="200" data-rep="label" value="${esc(r.label)}" placeholder="Rpt 14" style="padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit;width:160px">`
      + `<button class="ms-wg-btn ms-pri" data-act="branch"${!r.parent.done || r.busy || s.service.state === 'unavailable' ? ' disabled' : ''}>${r.busy ? 'Sending…' : any ? 'Run the branch' : 'Replay at this time'}</button>`
      + `<span class="ms-wg-meta">${any ? 'The runs that agree are drawn again; what has not yet happened is drawn afresh; only what the change touches is worked out again.' : 'Nothing set: a replay gives the same findings.'}</span></div>`);
    if (r.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(r.error)}</div>`);
    return parts.join('');
  }

  private _start(s: BoardState): string {
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    if (s.examples?.length) {
      const cur = s.examples.find((x) => x.id === s.exampleId);
      parts.push(`<div class="ms-wg-runs"><b>Play</b><select name="ms-wg-ex" aria-label="Scenario to play"${s.busy ? ' disabled' : ''}>`
        + `<option value=""${s.exampleId ? '' : ' selected'}>The plan on the map</option>`
        + s.examples.map((x) => `<option value="${esc(x.id)}"${x.id === s.exampleId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')
        + `</select>${cur ? `<span class="ms-wg-meta">${esc(cur.about)}</span>` : ''}</div>`);
      // part C: an example checked with the terrain is played with either check's gates (its moves are the terrain's)
      if (cur?.terrainFile && s.exampleGates) {
        const chip = (g: 'geometry' | 'terrain', label: string, tip: string) => `<button class="ms-wg-crs" data-act="ex-gates" data-gates="${g}" aria-pressed="${s.exampleGates === g}"${s.busy ? ' disabled' : ''} title="${esc(tip)}">${label}</button>`;
        parts.push(`<div class="ms-wg-runs"><b>Gates</b>`
          + chip('geometry', 'Geometry only', 'Check my plan without the ground: ground rows not checked, so every course plays its moves')
          + chip('terrain', 'With the terrain', 'Check my plan with the terrain: a course with a failed row is stopped and not played')
          + `<span class="ms-wg-meta">The Own moves are the terrain check's what-if either way. Run one, then the other, to see both.</span></div>`);
      }
    }
    if (s.exampleCourses?.length) {
      parts.push(`<div class="ms-wg-runs"><b>On the map</b>${s.exampleCourses.map((c) => `<button class="ms-wg-crs" data-act="course" data-plan="${esc(c.id)}" aria-pressed="${c.shown}" title="${c.shown ? 'Hide' : 'Show'} this course's ${esc(c.count)} symbols">${esc(c.label)}</button>`).join('')}`
        + `<span class="ms-wg-meta">Real symbols, placed as one undo step. Gather again reads them as they are on the map, moved or edited.</span></div>`);
    }
    const b = s.built;
    // 4 Dec 2026 (the audit): the scenario was gathered from a map or settings that have changed since
    const stale = !!(b?.scenario && s.stale?.length);
    if (stale) {
      parts.push(`<div class="ms-wg-msg ms-warn" role="alert"><b>Changed since Gather</b><ul class="ms-wg-ul">${s.stale!.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
        + `Run waits until you gather again, so the run plays what is on the map and in the settings now. <button class="ms-wg-btn ms-pri" data-act="gather"${s.busy ? ' disabled' : ''}>Gather again</button></div>`);
    }
    if (!b) {
      parts.push(`<div class="ms-wg-msg">${s.busy === 'gathering' ? 'Gathering the plan on the map…' : 'Nothing gathered yet.'}</div>`);
    } else {
      const c = b.counts;
      const labels = b.scenario?.courses.map((k) => `${k.id}: ${k.label}`).join(', ') ?? '';
      parts.push(`<div class="ms-wg-grid">`
        + `<div class="ms-wg-num"><b>${c.own}</b>Own units</div><div class="ms-wg-num"><b>${c.en}</b>En units</div>`
        + `<div class="ms-wg-num" title="${esc(labels)}"><b>${c.courses}</b>Courses</div><div class="ms-wg-num"><b>${c.gates}</b>Gates</div>`
        + `<div class="ms-wg-num"><b>${c.options}</b>En options</div>`
        // Phase 3: the OPs, posts and drones the courses carry (one drawn outside a plan counts once)
        + `<div class="ms-wg-num" title="Own OPs, posts and drones on the map; the sight models read them"><b>${new Set((b.scenario?.courses ?? []).flatMap((k) => (k.sensors ?? []).map((x) => x.id))).size}</b>Sensors</div>`
        // Phase 4: the Own obstacles and bridges to blow, and whether a supply source and medical sites are on the map
        + `<div class="ms-wg-num" title="Own minefields, ditches and wire, and bridges labelled Dml / reserved, on the map"><b>${new Set((b.scenario?.courses ?? []).flatMap((k) => [...(k.obstacles ?? []).map((x) => x.id), ...(k.demolitions ?? []).map((x) => x.id)])).size}</b>Obstacles</div>`
        + `<div class="ms-wg-num" title="Courses with a supply source (Sup P, replenishment point, admin area) on the map"><b>${(b.scenario?.courses ?? []).filter((k) => k.supply?.source).length}</b>Sup sources</div>`
        + `<div class="ms-wg-num" title="Medical facilities on the map (labelled ADS, FTC or RAP)"><b>${new Set((b.scenario?.courses ?? []).flatMap((k) => (k.supply?.medical ?? []).map((m) => `${m.at[0]},${m.at[1]}`))).size}</b>Medical</div>`
        // Phase 6: the gun areas and AD fire units of built plans, the killing areas drawn, the air avenues read
        + `<div class="ms-wg-num" title="Gun areas of a built plan (the unit and gun it was built with)"><b>${c.guns ?? 0}</b>Gun areas</div>`
        + `<div class="ms-wg-num" title="AD fire units of a built plan"><b>${c.ad ?? 0}</b>AD fire units</div>`
        + `<div class="ms-wg-num" title="Killing grounds, killing zones and engagement areas drawn by Own"><b>${c.killing ?? 0}</b>Killing areas</div>`
        + `<div class="ms-wg-num" title="Air avenues from the Ground Guide's IPB air reading"><b>${c.air ?? 0}</b>Air avenues</div>`
        // Phase 9: an Own attack's phases and the En counter-attacks against it (shown only when an attack is read)
        // Phase 14: read from the symbols alone when the course has no plan check (said on the tile)
        + (c.phases != null ? (c.atkFromSymbols
          ? `<div class="ms-wg-num" title="Own attack phases read from the symbols alone (no Check my plan): each axis with its Obj, FUP and SL drawn; no gates, the check's rows not judged"><b>${c.phases}</b>Attack phases, read from the symbols (no plan check)</div>`
          : `<div class="ms-wg-num" title="Own attack phases read from Check my plan: axis, Obj, FUP, SL and Assy Area"><b>${c.phases}</b>Attack phases</div>`)
          + `<div class="ms-wg-num" title="En counter-attacks: C Attk arrows drawn and En units in depth beyond the last Obj"><b>${c.catk ?? 0}</b>C Attk options</div>` : '')
        // Phase 11: courses that cross water (a built crossing plan with its check's reading of the water)
        + (c.crossings != null ? `<div class="ms-wg-num" title="Courses that cross water: the boats, rafts, bridge and tanks timed from the plan check's reading of it"><b>${c.crossings}</b>Crossings</div>` : '')
        // Phase 10: a withdrawal's or delay's groups and the posns it goes back through (shown only when one is read)
        + (c.wdrGroups != null ? `<div class="ms-wg-num" title="Groups that go back on their own times: forward Coys, depth and reserve, rear parties, the covering troops (by night); each Coy and hop (by day, in a delay)"><b>${c.wdrGroups}</b>Wdr groups</div>`
          + `<div class="ms-wg-num" title="Posns gone back through or held: the intermediate posns, the new posn, the delay posns"><b>${c.wdrPosns ?? 0}</b>Wdr posns</div>` : '')
        + (c.advAxes != null ? `<div class="ms-wg-num" title="Axes of an advance to contact: each timed on the ground from H until contact"><b>${c.advAxes}</b>Advance axes</div>`
          + `<div class="ms-wg-num" title="Echelons timed on the axes, front first: the C Tps, the Van Gd, the Main Gd, the Main Body ... (the flank guards are not timed)"><b>${c.advEchelons ?? 0}</b>Echelons</div>` : '')
        + (c.szDls != null ? `<div class="ms-wg-num" title="Delaying lines of the covering troops' battle, each held by the rule below; 0: the C Tps are a screen"><b>${c.szDls}</b>DLs</div>` : '')
        + `</div>`);
      // phase 13: how long each DL holds, in a line each (wargame.szHold)
      if (c.szDls != null && s.szHold) {
        const chip = (h: 'turn' | 'outflank' | 'reach', label: string, tip: string) => `<button class="ms-wg-crs" data-act="sz-hold" data-hold="${h}" aria-pressed="${s.szHold === h}"${s.busy ? ' disabled' : ''} title="${esc(tip)}">${label}</button>`;
        parts.push(`<div class="ms-wg-runs"><b>DL holds</b>`
          + chip('turn', "Book's turn", "Book's turn: a DL holds 3 h from contact.")
          + chip('outflank', 'Outflanking routed', 'Outflanking routed: a DL holds until the En gets round it.')
          + chip('reach', 'March only', 'March only: a DL holds until the En is within its reach.')
          + `<span class="ms-wg-meta">${esc({ turn: "Book's turn: a DL holds 3 h from contact.", outflank: 'Outflanking routed: a DL holds until the En gets round it.', reach: 'March only: a DL holds until the En is within its reach.' }[s.szHold])} A DL's phase-line DTG overrides it.</span></div>`);
      }
      const block = b.missing.filter((m) => m.blocking), soft = b.missing.filter((m) => !m.blocking);
      if (block.length) parts.push(`<div class="ms-wg-msg ms-bad"><b>Needed before a run</b><ul class="ms-wg-ul">${block.map((m) => `<li>${esc(m.text)}${m.fix ? ` ${esc(m.fix)}` : ''}</li>`).join('')}</ul></div>`);
      // 2 Dec 2026: with the guide's button the item says what to do once (it repeated "or draw an approach")
      const offered = (m: { id: string }) => m.id === 'enOptions' && !s.guide;
      const item = (m: { id: string; text: string; fix?: string }) => (offered(m)
        ? `${esc(m.text.split(':')[0])}: <button class="ms-wg-btn" data-act="guide">Turn on the Ground Guide</button> or draw an En approach as a line, then Gather again.`
        : `${esc(m.text)}${m.fix ? ` ${esc(m.fix)}` : ''}`);
      if (soft.length) parts.push(`<div class="ms-wg-msg ms-warn"><b>Missing, the run goes without it</b><ul class="ms-wg-ul">${soft.map((m) => `<li>${item(m)}</li>`).join('')}</ul></div>`);
      if (b.notes.length) parts.push(`<div class="ms-wg-msg"><b>Taken as</b><ul class="ms-wg-ul">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>`);
    }
    if (s.problems?.length) parts.push(`<div class="ms-wg-msg ms-bad"><b>The service refused the scenario</b><ul class="ms-wg-ul">${s.problems.map((p) => `<li><code>${esc(p.path || '(scenario)')}</code>: ${esc(p.message)}</li>`).join('')}</ul></div>`);
    if (s.match && s.match.state !== 'match') parts.push(`<div class="ms-wg-msg ms-warn"><b>Data and rules</b><ul class="ms-wg-ul">${s.match.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`);
    // 4 Dec 2026 (the audit): what the run will take, read back before Run (flagged rows: a default, a month for a date, not checked)
    if (s.preflight?.length) {
      parts.push(`<div class="ms-wg-box"><h4>What the run takes${stale ? ' (as gathered, before the changes above)' : ''}</h4><table class="ms-wg-pre" aria-label="What the run takes">`
        + s.preflight.map((r) => `<tr${r.warn ? ' class="ms-warn"' : ''}><td>${esc(r.k)}</td><td>${esc(r.v)}</td><td>${r.note ? esc(r.note) : ''}</td></tr>`).join('')
        + `</table></div>`);
    }
    const runs = s.runs;
    const n = typeof runs === 'number' && runs > 1 ? runs : '';
    parts.push(`<div class="ms-wg-runs" role="radiogroup" aria-label="Runs"><b>Runs</b>`
      + `<label><input type="radio" name="ms-wg-runs" value="auto"${runs === 'auto' ? ' checked' : ''}>Auto (until steady)</label>`
      + `<label><input type="radio" name="ms-wg-runs" value="1"${runs === 1 ? ' checked' : ''}>1 (book rates)</label>`
      + `<label><input type="radio" name="ms-wg-runs" value="n"${n ? ' checked' : ''}>Number <input type="number" min="1" step="1" data-runs-n value="${esc(n)}" aria-label="Number of runs"></label>`
      + `<span class="ms-wg-meta">seed ${esc(s.seed)}</span></div>`);
    const blocked = !b || !b.scenario || s.service.state === 'unavailable' || s.busy !== '' || stale;
    parts.push(`<div class="ms-wg-rest"><button class="ms-wg-btn${stale ? ' ms-pri' : ''}" data-act="gather"${s.busy ? ' disabled' : ''}>Gather again</button>`
      + `<button class="ms-wg-btn${stale ? '' : ' ms-pri'}" data-act="run"${blocked ? ' disabled' : ''}${stale ? ' title="The map or the settings changed since Gather: gather again first"' : ''}>${s.busy === 'starting' ? 'Starting…' : 'Run'}</button>`
      + `<span class="ms-wg-meta">${stale ? 'Gather again first: the scenario no longer matches the map. ' : ''}${esc(s.service.url)}</span></div>`);
    return parts.join('');
  }
}

