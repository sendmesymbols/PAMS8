// WargameAnalyst.ts -- phase 8, the analyst's side of the board (Wargame_Plan.md phase 8, the Analyst view): a batch
// of planned variations of the scenario gathered (every combination a run; their decisions side by side and what moves
// each), what happened recorded against a run's 8-in-10 ranges, and the calibration report with the proposals it
// gives. What a key may do is the service's answer (GET /whoami and each refusal); the service writes its proposals
// for the user to decide and never a doctrine file, and neither does the board.

import type { WargameClient, WgResult } from './WargameClient';
import type { Actual, Batch, Calibration, FindingSet, RunOptions, Scenario, WhoAmI } from './WargameContract';
import { MAX_BATCH_VARIANTS } from './WargameContract';
import {
  actualRows, batchEffects, batchTable, batchVary, calibrationRows, calibrationText, parseActual, VARY_OFFERED, varyHint, varyPathWord, variantWords,
  type ActualRow, type BatchEffect, type BatchTableRow, type CalibrationRow, type VaryDraft,
} from './WargameFormat';

export interface AnalystHost {
  client(): WargameClient;
  /** The scenario gathered on the board (a batch varies it), null before Gather. */
  scenario(): Scenario | null;
  /** The board's runs and seed, as Start sends them. */
  runOptions(): RunOptions;
  /** The service's bundle carries the rain grid (ground "odds" may leave pWet out); null when not known. Optional. */
  rainOdds?(): boolean | null;
  /** The run on the board, if any. */
  current(): { run: string; done: boolean } | null;
  hLocal(): string;
  window(): { fromH: number; toH: number };
  render(): void;
  /** Show a run (a batch's variant) on the Board. */
  openRun(id: string): void;
  /** Put text on the clipboard; false when the browser refused. */
  copy(text: string): Promise<boolean>;
}

export type AnalystSection = 'batch' | 'actuals' | 'calibration';

/** What the forms hold. */
export interface AnalystDraft {
  name: string;
  /** Runs per variant: "" the board's setting, "auto", or a whole number. */
  runs: string;
  vary: VaryDraft[];
  /** The run what happened is recorded against. */
  run: string;
  /** What happened as typed, and a note, by finding id. */
  values: Record<string, string>;
  notes: Record<string, string>;
  /** The New batch form unfolded: null = open while there is no batch yet. */
  formOpen: boolean | null;
}

/** The Analyst view's state for the board. */
export interface AnalystView {
  who: WhoAmI | null;
  /** What this key's role may do (the service still decides; null role = not yet known, both shown). */
  may: { batch: boolean; actuals: boolean };
  section: AnalystSection;
  draft: AnalystDraft;
  /** The New batch form is unfolded. */
  formOpen: boolean;
  /** The parts offered, with the scenario's own figures named. */
  offered: Array<{ path: string; label: string }>;
  hints: string[];
  /** The batch as the form stands: combinations, what the service would refuse, the runs each. */
  plan: { combos: number; problems: string[]; runsEach: string; notes: string[] };
  hasScenario: boolean;
  batches: Batch[];
  batch: Batch | null;
  variantLabels: string[];
  table: BatchTableRow[];
  effects: BatchEffect[];
  /** Variants of the batch shown still queued or running. */
  pending: number;
  runs: Array<{ run: string; name: string; status: string; createdAt: string; current: boolean }>;
  rows: ActualRow[];
  rowErrors: Record<string, string>;
  calibration: Calibration | null;
  calRows: CalibrationRow[];
  /** The calibration report as text when the clipboard refused it. */
  copied: string | null;
  busy: string;
  error: string | null;
  note: string | null;
}

const TERMINAL = new Set(['done', 'failed', 'cancelled', 'not started', 'deleted']);
const BATCH_ROLES = new Set(['planner', 'analyst', 'admin']);
const ACTUAL_ROLES = new Set(['planner', 'analyst', 'white', 'admin']);

/** What a part is filled with when chosen (the form shows what it takes beside it). */
const EXAMPLE: Record<string, string> = { 'conditions.ground': 'dry, wet', 'conditions.visibility': 'clear, haze, fog', 'conditions.pWet': '20 %, 50 %', seed: '1..3' };
/** The example for a part: an En option's prior takes shares (the others share what is left). */
const example = (path: string): string => EXAMPLE[path] ?? (/^enOptions\..+\.prior$/.test(path) ? '20 %, 50 %, 80 %' : '');

const emptyDraft = (): AnalystDraft => ({ name: '', runs: '', vary: [{ path: 'conditions.ground', values: 'dry, wet' }], run: '', values: {}, notes: {}, formOpen: null });

export class WargameAnalyst {
  private _host: AnalystHost;
  private _open = false;
  private _who: WhoAmI | null = null;
  private _section: AnalystSection = 'batch';
  private _draft: AnalystDraft = emptyDraft();
  private _batches: Batch[] = [];
  private _batch: Batch | null = null;
  private _pollTimer: ReturnType<typeof setTimeout> | null = null;
  private _runs: Array<{ run: string; name: string; status: string; createdAt: string }> = [];
  private _set: FindingSet | null = null;
  private _actuals: Actual[] = [];
  private _rowErrors: Record<string, string> = {};
  private _cal: Calibration | null = null;
  private _copied: string | null = null;
  private _busy = '';
  private _error: string | null = null;
  private _note: string | null = null;
  private _batchSeq = 0;
  private _runSeq = 0;

  constructor(host: AnalystHost) {
    this._host = host;
  }

  /** The view was opened: who this key is, then what the section shows. */
  async open(): Promise<void> {
    this._open = true;
    const w = await this._host.client().whoami();
    if (w.ok) this._who = w.data;
    await this._load(this._section);
    this._host.render();
  }

  /** The view was left or the board closed: stop following the batch. */
  close(): void {
    this._open = false;
    if (this._pollTimer) { clearTimeout(this._pollTimer); this._pollTimer = null; }
  }

  destroy(): void {
    this.close();
  }

  private get _may(): { batch: boolean; actuals: boolean } {
    const role = this._who?.role;
    if (!role) return { batch: true, actuals: true };
    return { batch: BATCH_ROLES.has(role), actuals: ACTUAL_ROLES.has(role) };
  }

  private _why(r: WgResult<unknown>, what: string): string {
    if (r.ok) return '';
    if (r.reason === 'bad-request' && r.details?.length) return `${what}: ${r.details.join('; ')}`;
    if (r.reason === 'auth') return `${what}: this key's role may not (${r.error}).`;
    if (r.reason === 'unavailable' && r.status === 503) return `${what}: ${r.error} (the service has no analyst's side, or its data is still loading).`;
    return `${what}: ${r.error}`;
  }

  private async _load(section: AnalystSection): Promise<void> {
    if (section === 'batch') await this.refreshBatches();
    else if (section === 'actuals') await this.refreshRuns();
    else await this.calibrate();
  }

  // ── the batch ──

  async refreshBatches(): Promise<void> {
    if (!this._may.batch) return;
    const r = await this._host.client().batches();
    if (r.ok) {
      this._batches = (r.data.batches ?? []).slice().reverse();
      if (!this._batch && this._batches.length) await this.selectBatch(this._batches[0].batch);
      else if (this._batch) await this.selectBatch(this._batch.batch);
    } else this._error = this._why(r, 'Could not list the batches');
  }

  /** Show a batch: its variants, their decisions side by side; followed while any variant is still to run. */
  async selectBatch(id: string): Promise<void> {
    if (this._pollTimer) { clearTimeout(this._pollTimer); this._pollTimer = null; }
    const seq = ++this._batchSeq;
    const r = await this._host.client().batch(id);
    if (seq !== this._batchSeq) return;
    if (!r.ok) { this._error = this._why(r, 'Could not read the batch'); this._host.render(); return; }
    this._batch = r.data;
    this._batches = this._batches.map((b) => (b.batch === r.data.batch ? { ...b, variants: r.data.variants } : b));
    if (this._open && this._pending() > 0) {
      this._pollTimer = setTimeout(() => { this._pollTimer = null; if (this._open && this._batch?.batch === id) void this.selectBatch(id); }, 2000);
    }
    this._host.render();
  }

  private _pending(): number {
    return (this._batch?.variants ?? []).filter((v) => !TERMINAL.has(String(v.status))).length;
  }

  private _runOptions(): { opts: RunOptions; words: string } | { error: string } {
    const base = this._host.runOptions();
    const t = this._draft.runs.trim().toLowerCase();
    let runs: RunOptions['runs'] = base.runs;
    if (t === 'auto') runs = 'auto';
    else if (t) {
      const n = Number(t);
      if (!Number.isInteger(n) || n < 1) return { error: `Runs each: "${this._draft.runs}" is not auto or a whole number from 1` };
      runs = n;
    }
    const opts: RunOptions = { runs, ...(base.seed != null ? { seed: base.seed } : {}) };
    if (runs === 'auto' && base.maxRuns) opts.maxRuns = base.maxRuns;
    return { opts, words: runs === 'auto' ? `Auto (until steady${base.maxRuns ? `, at most ${base.maxRuns}` : ''})` : runs === 1 ? '1 (book rates)' : `${runs} runs` };
  }

  private _plan(): { vary: ReturnType<typeof batchVary>['vary']; combos: number; problems: string[]; runsEach: string; opts: RunOptions | null; notes: string[]; scenario: Scenario | null } {
    const sc = this._host.scenario();
    const options = (sc?.enOptions ?? []).map((o) => ({ id: o.id, label: o.label || o.id, prior: o.prior ?? null }));
    const p = batchVary(this._draft.vary, { pWet: sc?.conditions.pWet ?? null, max: MAX_BATCH_VARIANTS, rainOdds: this._host.rainOdds?.() ?? null, ...(sc ? { options } : {}) });
    const ro = this._runOptions();
    const problems = [...p.problems];
    if ('error' in ro) problems.push(ro.error);
    // a month must agree with D Day: when the month is varied the batch goes without D Day (the service then works
    // first and last light out for the middle of each month)
    const notes: string[] = [];
    const varied = p.vary.filter((v) => /^enOptions\..+\.prior$/.test(v.path));
    if (varied.length && varied.length < options.length) {
      const own = options.filter((o) => !varied.some((v) => v.path === `enOptions.${o.id}.prior`));
      notes.push(`Priors: in each variant ${own.map((o) => o.label).join(', ')} share${own.length === 1 ? 's' : ''} what the varied ${varied.length === 1 ? 'prior leaves' : 'priors leave'}, `
        + (own.every((o) => typeof o.prior === 'number') ? 'in proportion to the priors the scenario gives them.' : 'alike (the scenario gives them no priors).'));
    }
    let scenario = sc;
    if (sc?.clock.dDay && p.vary.some((v) => v.path === 'clock.month')) {
      const { dDay, ...clock } = sc.clock;
      // the scenario as sent still needs a month (each variant replaces it): D Day's own
      const m = Number(String(dDay).slice(5, 7));
      scenario = { ...sc, clock: { ...clock, month: clock.month ?? (m >= 1 && m <= 12 ? m : undefined) } };
      notes.push(`D Day (${dDay}) is left out of the batch: each variant takes its own month, and first and last light are worked out for the middle of that month.`);
    }
    return { vary: p.vary, combos: p.combos, problems, runsEach: 'error' in ro ? '' : ro.words, opts: 'error' in ro ? null : ro.opts, notes, scenario };
  }

  /** Start the batch: every combination of the values, each a run of the scenario gathered. */
  async startBatch(): Promise<void> {
    if (!this._host.scenario()) { this._error = 'Gather the plan first (Start): a batch varies that scenario.'; this._host.render(); return; }
    const p = this._plan();
    const sc = p.scenario!;
    if (p.problems.length || !p.opts) { this._error = `Not sent: ${p.problems.join('; ')}`; this._host.render(); return; }
    this._busy = 'batch';
    this._error = null;
    this._host.render();
    try {
      const name = this._draft.name.trim();
      const r = await this._host.client().startBatch({ ...(name ? { name } : {}), scenario: sc, options: p.opts, vary: p.vary });
      if (!r.ok) { this._error = this._why(r, 'The service did not start the batch'); return; }
      this._note = `Batch ${r.data.batch}: ${r.data.variants.length} variant${r.data.variants.length === 1 ? '' : 's'} queued, run one after another.`;
      this._batches = [r.data, ...this._batches.filter((b) => b.batch !== r.data.batch)];
      await this.selectBatch(r.data.batch);
    } finally {
      this._busy = '';
      this._host.render();
    }
  }

  // ── what happened ──

  /** The runs this key may read that have ended, newest first; the board's own run first chosen. */
  async refreshRuns(): Promise<void> {
    if (!this._may.actuals) return;
    const r = await this._host.client().list();
    if (!r.ok) { this._error = this._why(r, 'Could not list the runs'); return; }
    this._runs = (r.data.runs ?? []).filter((x) => x.status === 'done').map((x) => ({ run: x.run, name: x.name, status: x.status, createdAt: x.createdAt }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.run.localeCompare(a.run)));
    const cur = this._host.current();
    const want = this._draft.run && this._runs.some((x) => x.run === this._draft.run) ? this._draft.run
      : cur?.done && this._runs.some((x) => x.run === cur.run) ? cur.run : this._runs[0]?.run ?? '';
    if (want) await this.selectRun(want);
  }

  /** The run what happened is set against: its latest findings and what has been recorded. */
  async selectRun(id: string): Promise<void> {
    this._draft.run = id;
    this._rowErrors = {};
    const seq = ++this._runSeq;
    const c = this._host.client();
    const [f, a] = await Promise.all([c.findings(id), c.actuals(id)]);
    if (seq !== this._runSeq) return;
    this._set = f.ok ? f.data : null;
    this._actuals = a.ok ? a.data.actuals ?? [] : [];
    if (!f.ok) this._error = this._why(f, 'Could not read the findings of the run');
    else if (!a.ok) this._error = this._why(a, 'Could not read what was recorded');
    this._host.render();
  }

  /** Send what was typed: each value read in its finding's unit first; nothing goes while one cannot be read. */
  async record(): Promise<void> {
    const run = this._draft.run;
    if (!run) { this._error = 'Choose the run what happened is set against.'; this._host.render(); return; }
    const w = this._host.window();
    const rows = actualRows(this._set, this._actuals, this._host.hLocal());
    const out: Array<{ finding: string; value: number; note?: string }> = [];
    this._rowErrors = {};
    for (const r of rows) {
      const t = (this._draft.values[r.finding] ?? '').trim();
      if (!t) continue;
      const p = parseActual(t, r.unit, { hLocal: this._host.hLocal(), fromH: w.fromH, toH: w.toH });
      if (!p.ok) { this._rowErrors[r.finding] = p.why; continue; }
      const note = (this._draft.notes[r.finding] ?? '').trim();
      out.push({ finding: r.finding, value: p.value, ...(note ? { note: note.slice(0, 500) } : {}) });
    }
    if (Object.keys(this._rowErrors).length) { this._error = 'Not sent: a value could not be read (marked in the table).'; this._host.render(); return; }
    if (!out.length) { this._error = 'Nothing typed: give what happened for at least one finding.'; this._host.render(); return; }
    this._busy = 'record';
    this._error = null;
    this._host.render();
    try {
      const r = await this._host.client().recordActuals(run, out);
      if (!r.ok) { this._error = this._why(r, 'The service did not record it'); return; }
      this._actuals = r.data.actuals ?? [];
      const sent = new Set(out.map((x) => x.finding));
      for (const id of sent) { delete this._draft.values[id]; delete this._draft.notes[id]; }
      const got = this._actuals.filter((a) => sent.has(a.finding));
      const inside = got.filter((a) => a.where === 'inside').length;
      this._note = `Recorded ${got.length} against ${run}: ${inside} inside the 8-in-10 range, ${got.length - inside} outside. The calibration report counts them.`;
      this._cal = null;
    } finally {
      this._busy = '';
      this._host.render();
    }
  }

  // ── the calibration report ──

  async calibrate(): Promise<void> {
    if (!this._may.actuals) return;
    this._busy = 'calibration';
    this._host.render();
    try {
      const r = await this._host.client().calibration();
      if (r.ok) { this._cal = r.data; this._copied = null; }
      else this._error = this._why(r, 'Could not read the calibration report');
    } finally {
      this._busy = '';
      this._host.render();
    }
  }

  async copyCalibration(): Promise<void> {
    const text = calibrationText(this._cal, new Date().toISOString().slice(0, 10));
    if (!text) return;
    const ok = await this._host.copy(text);
    this._copied = ok ? null : text;
    this._note = ok ? 'The calibration report is on the clipboard.' : 'The clipboard was refused: copy the report from the box below.';
    this._host.render();
  }

  // ── the forms ──

  /** A form field. Typed values and notes are kept without a redraw, so moving to the next box keeps its focus. */
  set(field: string, value: string): void {
    const v = String(value ?? '').slice(0, 500);
    const m = /^vary:(\d+):(path|values|input)$/.exec(field);
    if (field.startsWith('val:')) { this._draft.values[field.slice(4)] = v; delete this._rowErrors[field.slice(4)]; return; }
    if (field.startsWith('note:')) { this._draft.notes[field.slice(5)] = v; return; }
    if (m) {
      const row = this._draft.vary[Number(m[1])];
      if (!row) return;
      if (m[2] === 'path' && row.path !== v) { row.path = v; row.values = example(v); row.input = ''; }
      else (row as unknown as Record<string, string>)[m[2]] = v;
    } else if (field === 'name' || field === 'runs') this._draft[field] = v;
    else if (field === 'batch') { if (v) void this.selectBatch(v); return; }
    else if (field === 'run') { if (v) void this.selectRun(v); return; }
    this._error = null;
    this._host.render();
  }

  /** An action of the view. */
  act(act: string, value = ''): void {
    switch (act) {
      case 'section':
        if (value === 'batch' || value === 'actuals' || value === 'calibration') {
          this._section = value;
          this._error = null;
          this._note = null;
          this._host.render();
          void this._load(value).then(() => this._host.render());
        }
        break;
      case 'refresh': void this.open(); break;
      case 'form': this._draft.formOpen = !this._formOpen; this._host.render(); break;
      case 'add-vary': {
        // the next part not yet varied
        const used = new Set(this._draft.vary.map((r) => r.path));
        const path = ['seed', 'conditions.visibility', 'clock.month', 'clock.hLocal', 'conditions.ground', 'conditions.pWet'].find((x) => !used.has(x)) ?? 'inputs.<path>';
        this._draft.vary.push({ path, values: example(path) });
        this._host.render();
        break;
      }
      case 'del-vary': this._draft.vary.splice(Number(value), 1); this._host.render(); break;
      case 'start': void this.startBatch(); break;
      case 'open-run': if (value) this._host.openRun(value); break;
      case 'record': void this.record(); break;
      case 'calibrate': void this.calibrate(); break;
      case 'copy-cal': void this.copyCalibration(); break;
    }
  }

  private get _formOpen(): boolean {
    return this._draft.formOpen ?? !this._batches.length;
  }

  view(): AnalystView {
    const sc = this._host.scenario();
    const options = (sc?.enOptions ?? []).map((o) => ({ id: o.id, label: o.label || o.id }));
    const own = (sc?.inputs ?? []).map((i) => i.path).filter((p) => /^[A-Za-z][\w.-]*$/.test(p));
    const offered = [
      ...VARY_OFFERED.filter((p) => p !== 'inputs.<path>').map((p) => ({ path: p as string, label: varyPathWord(p) })),
      // each En option's prior: the options not varied share what is left in each variant
      ...(options.length > 1 ? options.map((o) => ({ path: `enOptions.${o.id}.prior`, label: varyPathWord(`enOptions.${o.id}.prior`, options) })) : []),
      ...own.map((p) => ({ path: `inputs.${p}`, label: varyPathWord(`inputs.${p}`) })),
      { path: 'inputs.<path>', label: 'Another of your figures…' },
    ];
    const p = this._plan();
    const hLocal = this._host.hLocal();
    const cur = this._host.current();
    const b = this._batch;
    return {
      who: this._who,
      may: this._may,
      section: this._section,
      draft: this._draft,
      formOpen: this._formOpen,
      offered,
      hints: this._draft.vary.map((r) => varyHint(r.path)),
      plan: { combos: p.combos, problems: p.problems, runsEach: p.runsEach, notes: p.notes },
      hasScenario: !!sc,
      batches: this._batches,
      batch: b,
      variantLabels: (b?.variants ?? []).map((v) => variantWords(v.values, b?.vary ?? [], options, v.priors) || v.label),
      table: batchTable(b),
      effects: batchEffects(b, options),
      pending: this._pending(),
      runs: this._runs.map((r) => ({ ...r, current: r.run === cur?.run })),
      rows: actualRows(this._set, this._actuals, hLocal),
      rowErrors: this._rowErrors,
      calibration: this._cal,
      calRows: calibrationRows(this._cal),
      copied: this._copied,
      busy: this._busy,
      error: this._error,
      note: this._note,
    };
  }
}
