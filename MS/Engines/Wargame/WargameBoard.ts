// WargameBoard.ts -- the Wargame board, docked at the map's foot (as the Move Planner's panel). Views: Board (what the
// findings rest on, Stop here, the battle clock, a tile per course with its gates, the decision list), Start (the
// scenario gathered from the map, what is missing, the runs to play, Run) and Finding (one finding opened: answer,
// why, proof, the sample runs). It renders what the engine hands it; every text from the map, the user or the
// service goes through esc().

import { ensureTokensCss, TONE } from '../GroundGuide/GroundGuideTokens';
import { CLOCK_CSS, clockHtml, type ClockView } from './WargameClock';
import type { Finding, FindingDetail, FindingSet, Problem, Proof, RunStatus, StreamSettings } from './WargameContract';
import type { Built } from './WargameScenario';
import { esc, gateTally, gateTone, gateWord, hClock, localClock, oddsText, restsOn, statusText, trustWord, type DataMatch } from './WargameFormat';

export type BoardView = 'board' | 'start' | 'finding';
export const BOARD_VIEWS: BoardView[] = ['board', 'start', 'finding'];
const VIEW_LABEL: Record<BoardView, string> = { board: 'Board', start: 'Start', finding: 'Finding' };

export interface BoardState {
  service: { state: 'unknown' | 'available' | 'unavailable'; url: string; reason?: string };
  match: DataMatch | null;
  built: Built | null;
  /** The example scenarios on offer (null until read) and the one in play. */
  examples: Array<{ id: string; name: string; about: string }> | null;
  exampleId: string | null;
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
  /** Show or hide one of the example's courses on the map. */
  showCourse(planId: string, on: boolean): void;
  /** Open a finding in the Finding view. */
  openFinding(id: string): void;
  /** Move the battle clock (hours from H). */
  clockH(h: number): void;
  /** Show or hide the Wargame's map layer. */
  toggleMap(): void;
}

export const DOCK_EVENT = 'ms-dock-change';

const CSS = `
.ms-wg{position:fixed;left:10px;right:10px;bottom:10px;z-index:2147482810;height:calc(38vh + 60px);min-height:min(380px,calc(100vh - 20px));max-height:calc(100vh - 20px);
  display:none;flex-direction:column;box-sizing:border-box;border-radius:12px;background:var(--gg-card,#1b1f25);border:1px solid #5a6470;box-shadow:0 10px 30px rgba(0,0,0,.5);
  font:400 13px/1.4 system-ui,Segoe UI,Arial,sans-serif;color:var(--gg-text,#f1f3f6)}
.ms-wg.ms-open{display:flex}
.ms-wg *{box-sizing:border-box}
.ms-wg-h{flex:none;display:flex;align-items:center;gap:6px 10px;padding:7px 10px;background:linear-gradient(90deg,#1d2635,var(--gg-head,#262d36) 45%);border-radius:11px 11px 0 0;flex-wrap:wrap}
.ms-wg-name{font-weight:750;font-size:13.5px;color:#fff;padding:0 4px 0 2px;white-space:nowrap}
.ms-wg-tab{padding:5px 10px;border-radius:7px;border:1px solid transparent;background:transparent;color:#d5dbe1;font:600 13px/1.2 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer}
.ms-wg-tab:hover{background:rgba(255,255,255,.08);color:#fff}
.ms-wg-tab[aria-selected="true"]{background:#e4e8ec;border-color:#e4e8ec;color:#14181d}
.ms-wg-sp{flex:1}
.ms-wg-light{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#c3cbd3;white-space:nowrap}
.ms-wg-dot{width:9px;height:9px;border-radius:50%;background:#7f8893;flex:none}
.ms-wg-btn{padding:5px 11px;border-radius:7px;border:1px solid #5d6772;background:#262d36;color:#f1f3f6;font:600 12.5px/1.2 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer;white-space:nowrap}
.ms-wg-btn:hover{background:#313a45}
.ms-wg-btn[disabled]{opacity:.45;cursor:default}
.ms-wg-btn.ms-pri{background:#e4e8ec;border-color:#e4e8ec;color:#14181d}
.ms-wg-btn.ms-pri:hover{background:#fff}
.ms-wg-x{border:none;background:transparent;color:#c3cbd3;font-size:16px;cursor:pointer;padding:2px 6px}
.ms-wg-x:hover{color:#fff}
.ms-wg-tab:focus-visible,.ms-wg-btn:focus-visible,.ms-wg-x:focus-visible{outline:2px solid var(--gg-accent,#8ec1ea);outline-offset:1px}
.ms-wg-b{flex:1;min-height:0;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
.ms-wg-f{flex:none;padding:5px 12px;border-top:1px solid rgba(255,255,255,.1);font-size:12px;color:#b8c1ca;display:flex;gap:14px;flex-wrap:wrap}
.ms-wg-k{display:inline-block;min-width:18px;padding:0 5px;border:1px solid #5d6772;border-radius:4px;background:#14181d;color:#fff;font:600 11.5px/17px system-ui,Segoe UI,Arial,sans-serif;text-align:center;margin-right:4px}
.ms-wg-rest{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ms-wg-rest b{font-size:15.5px;color:#fff}
.ms-wg-meta{font-size:12px;color:#b8c1ca}
.ms-wg-tiles{display:flex;gap:8px;flex-wrap:wrap}
.ms-wg-tile{min-width:170px;padding:8px 10px;border-radius:9px;background:#20262e;border:1px solid rgba(255,255,255,.12)}
.ms-wg-tile h4{margin:0 0 4px;font-size:13.5px;color:#fff}
.ms-wg-tile.ms-stop{border-color:#b92b31}
.ms-wg-cnt{display:flex;gap:10px;font-size:12.5px}
.ms-wg-list{display:flex;flex-direction:column;gap:6px}
.ms-wg-row{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:start;padding:7px 10px;border-radius:8px;background:#20262e;border:1px solid rgba(255,255,255,.08);transition:background .6s}
.ms-wg-row.ms-chg{background:#2c3a4b;border-color:#8ec1ea}
.ms-wg-chip{padding:1px 7px;border-radius:999px;font:700 11.5px/18px system-ui,Segoe UI,Arial,sans-serif;white-space:nowrap}
.ms-wg-t{font-weight:650;color:#fff}
.ms-wg-a{color:#f1f3f6}
.ms-wg-side{text-align:right;font-size:12px;color:#c3cbd3;white-space:nowrap}
.ms-wg-sub{grid-column:2 / 4;font-size:12px;color:#b8c1ca}
.ms-wg-msg{padding:9px 11px;border-radius:8px;background:#20262e;border:1px solid rgba(255,255,255,.12)}
.ms-wg-msg.ms-warn{border-color:#ee8a1f}
.ms-wg-msg.ms-bad{border-color:#e5484d}
.ms-wg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.ms-wg-num{padding:7px 9px;border-radius:8px;background:#20262e}
.ms-wg-num b{display:block;font-size:18px;color:#fff}
.ms-wg-ul{margin:0;padding-left:18px}
.ms-wg-ul li{margin:2px 0}
.ms-wg-runs{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ms-wg-runs label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.ms-wg-crs{padding:3px 9px;border-radius:999px;border:1px solid #5d6772;background:#20262e;color:#d5dbe1;font:600 12px/1.3 system-ui,Segoe UI,Arial,sans-serif;cursor:pointer}
.ms-wg-crs[aria-pressed="true"]{background:#2c3a4b;border-color:#8ec1ea;color:#fff}
.ms-wg-runs input[type=number]{width:90px;padding:3px 6px;border-radius:6px;border:1px solid #5d6772;background:#14181d;color:#fff;font:inherit}
.ms-wg-row[data-fid]{cursor:pointer}
.ms-wg-row[data-fid]:hover{background:#262e38}
.ms-wg-fv h3{margin:0;font-size:16px;color:#fff}
.ms-wg-big{font-size:14.5px;color:#fff;line-height:1.45}
.ms-wg-why{display:grid;grid-template-columns:minmax(160px,1fr) 2fr 44px;gap:4px 10px;align-items:center;font-size:12.5px}
.ms-wg-whyb{height:10px;border-radius:5px;background:#8ec1ea}
.ms-wg-pf{display:flex;flex-direction:column;gap:5px}
.ms-wg-pr{display:grid;grid-template-columns:150px 1fr;gap:3px 10px;padding:6px 9px;border-radius:7px;background:#20262e;font-size:12.5px}
.ms-wg-pr i{color:#9aa4ae;font-style:normal}
.ms-wg-pk{font-weight:700;color:#d5dbe1}
.ms-wg-tbl{border-collapse:collapse;font-size:12px}
.ms-wg-tbl td,.ms-wg-tbl th{padding:3px 8px;border-bottom:1px solid rgba(255,255,255,.08);text-align:left}
.ms-wg-tbl th{color:#c3cbd3;font-weight:600}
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
  private _chgTimer: ReturnType<typeof setTimeout> | null = null;
  private _ro: ResizeObserver | null = null;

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
    this._view = v;
    this._act.viewChanged(v);
    this._paint();
  }

  nextView(back = false): BoardView {
    const i = BOARD_VIEWS.indexOf(this._view);
    this.setView(BOARD_VIEWS[(i + (back ? BOARD_VIEWS.length - 1 : 1)) % BOARD_VIEWS.length]);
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
    if (!set || set.rev === this._lastRev) return;
    const first = this._lastRev < 0 || !this._sig.size;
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
    if (!t || (t as HTMLButtonElement).disabled) return;
    const act = t.dataset.act;
    switch (act) {
      case 'view': this.setView(t.dataset.v as BoardView); break;
      case 'close': this._act.close(); break;
      case 'gather': this._act.gather(); break;
      case 'run': this._act.run(); break;
      case 'stop': this._act.stop(); break;
      case 'cancel': this._act.cancel(); break;
      case 'service': this._act.checkService(); break;
      case 'guide': this._act.guideOn(); break;
      case 'course': this._act.showCourse(t.dataset.plan ?? '', t.getAttribute('aria-pressed') !== 'true'); break;
      case 'finding': if (t.dataset.fid) this._act.openFinding(t.dataset.fid); break;
      case 'map': this._act.toggleMap(); break;
    }
  }

  private _onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t?.dataset?.clock !== undefined) {
      this._act.clockH(Number(t.value));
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
    }
  }

  private _paint(): void {
    const el = this._el;
    const s = this._state;
    if (!el || !s || !el.classList.contains('ms-open')) return;
    const active = document.activeElement as HTMLElement | null;
    const keepFocus = active && el.contains(active) ? active.dataset.act ?? (active as HTMLInputElement).name ?? null : null;
    // while the clock's slider is held, only the clock's words and lanes are redrawn, so the drag is not broken
    if (active?.dataset?.clock !== undefined && el.contains(active) && this._view === 'board' && s.clock) {
      const box = el.querySelector('.ms-wgc');
      const tmp = document.createElement('div');
      tmp.innerHTML = clockHtml(s.clock);
      const fresh = tmp.firstElementChild;
      if (box && fresh) {
        for (const sel of ['.ms-wgc-top b', '.ms-wgc-top .ms-wg-meta']) {
          const a = box.querySelector(sel), b = fresh.querySelector(sel);
          if (a && b) a.innerHTML = b.innerHTML;
        }
        const lanes = fresh.querySelectorAll('.ms-wgc-lane');
        box.querySelectorAll('.ms-wgc-lane').forEach((lane, i) => { if (lanes[i]) lane.innerHTML = lanes[i].innerHTML; });
        return;
      }
    }
    const body = this._view === 'board' ? this._board(s) : this._view === 'start' ? this._start(s) : this._findingView(s);
    el.innerHTML = this._head(s) + `<div class="ms-wg-b">${body}</div>` + this._foot();
    if (keepFocus) (el.querySelector(`[data-act="${keepFocus}"],[name="${keepFocus}"]`) as HTMLElement | null)?.focus?.();
  }

  private _head(s: BoardState): string {
    const tabs = BOARD_VIEWS.map((v) => `<button class="ms-wg-tab" data-act="view" data-v="${v}" role="tab" aria-selected="${v === this._view}">${VIEW_LABEL[v]}</button>`).join('');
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

  private _down(s: BoardState): string {
    return `<div class="ms-wg-msg ms-bad"><b>The wargame service is not answering</b> at ${esc(s.service.url)}${s.service.reason ? ` (${esc(s.service.reason)})` : ''}.
      Start it (<code>wargame serve</code>) or check <code>wargame.serverUrl</code>. Everything else in PAMS8 works as before.
      <div style="margin-top:6px"><button class="ms-wg-btn" data-act="service">Try again</button></div></div>`;
  }

  private _board(s: BoardState): string {
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    const running = s.run?.status === 'running' || s.run?.status === 'queued';
    const rest = restsOn(s.set, s.stream, running);
    const btns = running
      ? `<button class="ms-wg-btn ms-pri" data-act="stop" title="End after the batch in hand and keep the findings so far">Stop here</button><button class="ms-wg-btn" data-act="cancel">Cancel</button>`
      : `<button class="ms-wg-btn" data-act="view" data-v="start">Start a run…</button>`;
    if (s.run || s.set) {
      const mode = running && s.mode ? ` · ${s.mode === 'stream' ? 'streaming' : 'polling'}` : '';
      parts.push(`<div class="ms-wg-rest"><b>${esc(rest)}</b><span class="ms-wg-meta">${esc(statusText(s.run))}${s.run ? ` · ${esc(s.run.run)} · seed ${esc(s.run.seed)}` : ''}${esc(mode)}</span><span class="ms-wg-sp"></span>${btns}</div>`);
    } else if (s.service.state !== 'unavailable') {
      parts.push(`<div class="ms-wg-msg">No run yet. Open <b>Start</b> (<span class="ms-wg-k">Shift</span><span class="ms-wg-k">Z</span>) to gather the plan on the map and run it.</div>`);
    }
    if (s.error) parts.push(`<div class="ms-wg-msg ms-bad">${esc(s.error)}</div>`);
    if (s.clock) {
      parts.push(clockHtml(s.clock));
      parts.push(`<div class="ms-wg-rest"><button class="ms-wg-btn" data-act="map" aria-pressed="${s.mapOn}">${s.mapOn ? 'Hide on map' : 'Show on map'}</button>`
        + `<span class="ms-wg-meta">On the map: where the En could be at the clock time (filled: likely, dashed: possible) and where the units are. Click a finding to open it.</span></div>`);
    }
    const tally = gateTally(s.set);
    if (tally.length) {
      parts.push(`<div class="ms-wg-tiles">${tally.map((t) => `<div class="ms-wg-tile${t.stopped ? ' ms-stop' : ''}"><h4>Course ${esc(t.course)}: ${esc(t.label)}</h4>`
        + `<div class="ms-wg-cnt"><span style="color:${TONE.nogo.text}">${t.fail} fail</span><span style="color:${TONE.slow.text}">${t.warn} warn</span><span style="color:${TONE.go.text}">${t.pass} pass</span>${t.unchecked ? `<span>${t.unchecked} not checked</span>` : ''}</div>`
        + `<div class="ms-wg-meta">${t.stopped ? `Stopped: ${esc(t.why ?? 'a failed gate')} Not played further, never ranked.` : 'In play'}</div></div>`).join('')}</div>`);
    }
    if (s.set) {
      if (!s.set.findings.length) parts.push(`<div class="ms-wg-msg">No findings: the courses carry no gates and no model has anything to say yet.</div>`);
      else parts.push(`<div class="ms-wg-list" role="list" aria-label="Findings, soonest decision first">${s.set.findings.map((f) => this._row(f, s)).join('')}</div>`);
    }
    return parts.join('');
  }

  private _row(f: Finding, s: BoardState): string {
    const tone = f.kind === 'gate' ? TONE[gateTone(f.gate?.st)] : TONE.chk;
    const chip = f.kind === 'gate' ? gateWord(f.gate?.st) : KIND_WORD[f.kind] ?? f.kind;
    const by = hClock(f.decideByH);
    const local = localClock(f.decideByH, s.hLocal);
    const odds = oddsText(f.answer.odds);
    const side = [by ? `Decide by ${by}${local ? ` (${local})` : ''}` : '', odds ? `${odds}` : '', f.course ? `Course ${f.course}` : ''].filter(Boolean).map(esc).join('<br>');
    const fix = f.fix.length ? ` Fix: ${f.fix.map((x) => esc(x.text)).join('; ')}.` : '';
    const proof = f.proof.map((p) => p.kind === 'rule' && p.book ? `${p.book}${p.page ? ` p ${p.page}` : ''}` : '').filter(Boolean);
    const sub = `${esc(trustWord(f.trust))}${proof.length ? ` · ${esc(proof.join(', '))}` : ''}${fix}`;
    return `<div class="ms-wg-row${this._changed.has(f.id) ? ' ms-chg' : ''}" role="listitem" data-act="finding" data-fid="${esc(f.id)}" title="Open this finding">`
      + `<span class="ms-wg-chip" style="background:${tone.fill};color:${tone.fg}">${esc(chip)}</span>`
      + `<div><div class="ms-wg-t">${esc(f.title)}</div><div class="ms-wg-a">${esc(f.answer.text)}</div></div>`
      + `<div class="ms-wg-side">${side}</div><div class="ms-wg-sub">${sub}</div></div>`;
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
    const by = hClock(f.decideByH);
    const local = localClock(f.decideByH, s.hLocal);
    const odds = oddsText(f.answer.odds);
    const rg = f.answer.range
      ? (f.answer.unit === 'h from H' ? `${hClock(f.answer.range[0])} to ${hClock(f.answer.range[1])}` : `${f.answer.range[0]} to ${f.answer.range[1]} ${f.answer.unit}`)
      : null;
    const nums = [
      by ? `<div class="ms-wg-num"><b>${esc(by)}</b>Decide by${local ? ` (${esc(local)})` : ''}</div>` : '',
      odds ? `<div class="ms-wg-num"><b>${esc(odds)}</b>In time</div>` : '',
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
    } else if (f.kind !== 'gate') {
      parts.push(`<div class="ms-wg-meta">Why it spreads is shown once enough runs exist (odds and shares from ${esc(s.stream?.oddsFromRuns ?? 100)} runs).</div>`);
    }
    if (f.fix.length) parts.push(`<div class="ms-wg-msg"><b>Fix</b><ul class="ms-wg-ul">${f.fix.map((x) => `<li>${esc(x.text)}${x.odds ? ` (${esc(oddsText(x.odds))})` : ''}${x.cost ? ` Cost: ${esc(x.cost)}` : ''}</li>`).join('')}</ul></div>`);
    parts.push(`<div><b>What it rests on</b><div class="ms-wg-pf">${f.proof.map((p) => this._proof(p)).join('')}</div></div>`);
    const smp = d.data?.samples ?? [];
    if (smp.length) {
      const names = [...new Set(smp.flatMap((r) => Object.keys(r.outcomes)))].filter((n) => this._belongs(n, f)).slice(0, 8);
      if (names.length) {
        parts.push(`<div><b>Sample runs</b> <span class="ms-wg-meta">run 0 is the book-rate run; names ending in H are clock times from H, in durH hours</span><table class="ms-wg-tbl"><tr><th>Run</th>${names.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>`
          + smp.map((r) => `<tr><td>${esc(r.run)}</td>${names.map((n) => `<td>${r.outcomes[n] === undefined ? '' : esc(/(latest|en|end|at)H$/.test(n) ? hClock(r.outcomes[n]) : r.outcomes[n])}</td>`).join('')}</tr>`).join('') + `</table></div>`);
      }
    } else if (d.busy) parts.push(`<div class="ms-wg-meta">Reading the sample runs…</div>`);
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

  private _start(s: BoardState): string {
    const parts: string[] = [];
    if (s.service.state === 'unavailable') parts.push(this._down(s));
    if (s.examples?.length) {
      const cur = s.examples.find((x) => x.id === s.exampleId);
      parts.push(`<div class="ms-wg-runs"><b>Play</b><select name="ms-wg-ex" aria-label="Scenario to play"${s.busy ? ' disabled' : ''}>`
        + `<option value=""${s.exampleId ? '' : ' selected'}>The plan on the map</option>`
        + s.examples.map((x) => `<option value="${esc(x.id)}"${x.id === s.exampleId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')
        + `</select>${cur ? `<span class="ms-wg-meta">${esc(cur.about)}</span>` : ''}</div>`);
    }
    if (s.exampleCourses?.length) {
      parts.push(`<div class="ms-wg-runs"><b>On the map</b>${s.exampleCourses.map((c) => `<button class="ms-wg-crs" data-act="course" data-plan="${esc(c.id)}" aria-pressed="${c.shown}" title="${c.shown ? 'Hide' : 'Show'} this course's ${esc(c.count)} symbols">${esc(c.label)}</button>`).join('')}`
        + `<span class="ms-wg-meta">Real symbols, placed as one undo step. Gather again reads them as they are on the map, moved or edited.</span></div>`);
    }
    const b = s.built;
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
        + `<div class="ms-wg-num" title="Medical facilities on the map (labelled ADS, FTC or RAP)"><b>${new Set((b.scenario?.courses ?? []).flatMap((k) => (k.supply?.medical ?? []).map((m) => `${m.at[0]},${m.at[1]}`))).size}</b>Medical</div></div>`);
      const block = b.missing.filter((m) => m.blocking), soft = b.missing.filter((m) => !m.blocking);
      if (block.length) parts.push(`<div class="ms-wg-msg ms-bad"><b>Needed before a run</b><ul class="ms-wg-ul">${block.map((m) => `<li>${esc(m.text)}${m.fix ? ` ${esc(m.fix)}` : ''}</li>`).join('')}</ul></div>`);
      const offer = (id: string) => (id === 'enOptions' && !s.guide
        ? ` <button class="ms-wg-btn" data-act="guide">Turn on the Ground Guide</button> or draw an En approach as a line, then Gather again.`
        : '');
      if (soft.length) parts.push(`<div class="ms-wg-msg ms-warn"><b>Missing, the run goes without it</b><ul class="ms-wg-ul">${soft.map((m) => `<li>${esc(m.text)}${m.fix ? ` ${esc(m.fix)}` : ''}${offer(m.id)}</li>`).join('')}</ul></div>`);
      if (b.notes.length) parts.push(`<div class="ms-wg-msg"><b>Taken as</b><ul class="ms-wg-ul">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>`);
    }
    if (s.problems?.length) parts.push(`<div class="ms-wg-msg ms-bad"><b>The service refused the scenario</b><ul class="ms-wg-ul">${s.problems.map((p) => `<li><code>${esc(p.path || '(scenario)')}</code>: ${esc(p.message)}</li>`).join('')}</ul></div>`);
    if (s.match && s.match.state !== 'match') parts.push(`<div class="ms-wg-msg ms-warn"><b>Data and rules</b><ul class="ms-wg-ul">${s.match.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`);
    const runs = s.runs;
    const n = typeof runs === 'number' && runs > 1 ? runs : '';
    parts.push(`<div class="ms-wg-runs" role="radiogroup" aria-label="Runs"><b>Runs</b>`
      + `<label><input type="radio" name="ms-wg-runs" value="auto"${runs === 'auto' ? ' checked' : ''}>Auto (until steady)</label>`
      + `<label><input type="radio" name="ms-wg-runs" value="1"${runs === 1 ? ' checked' : ''}>1 (book rates)</label>`
      + `<label><input type="radio" name="ms-wg-runs" value="n"${n ? ' checked' : ''}>Number <input type="number" min="1" step="1" data-runs-n value="${esc(n)}" aria-label="Number of runs"></label>`
      + `<span class="ms-wg-meta">seed ${esc(s.seed)}</span></div>`);
    const blocked = !b || !b.scenario || s.service.state === 'unavailable' || s.busy !== '';
    parts.push(`<div class="ms-wg-rest"><button class="ms-wg-btn" data-act="gather"${s.busy ? ' disabled' : ''}>Gather again</button>`
      + `<button class="ms-wg-btn ms-pri" data-act="run"${blocked ? ' disabled' : ''}>${s.busy === 'starting' ? 'Starting…' : 'Run'}</button>`
      + `<span class="ms-wg-meta">${esc(s.service.url)}</span></div>`);
    return parts.join('');
  }
}

