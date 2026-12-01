// WargameFormat.ts -- findings and runs in words: odds as "n in 10", clock times from H, what the findings rest
// on, and whether the service's data and rules match what PAMS8 loaded. Pure: no DOM, no ArcGIS.

import type { CompareResult, Finding, FindingChange, FindingSet, GameRecord, GateState, Info, Odds, Picture, Report, RunState, RunStatus, StreamSettings, Trust } from './WargameContract';

/** HTML-escape text that came from the user, the map or the service. */
export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 1234 → "1,234", the same on every machine. */
export function count(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Odds as the service gives them: "8 in 10". Null stays null: odds are never made up here. */
export function oddsText(o: Odds | null | undefined): string | null {
  if (!o || !(o.of > 0)) return null;
  return `${Math.round(o.n)} in ${o.of}`;
}

/** Hours from H as a clock: 2.17 → "H+2:10", -1 → "H-1:00", 0 → "H". */
export function hClock(h: number | null | undefined): string | null {
  if (h == null || !Number.isFinite(h)) return null;
  const m = Math.round(Math.abs(h) * 60);
  if (m === 0) return 'H';
  return `H${h < 0 ? '-' : '+'}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Hours from H as local time, given H as "HH:MM": 2.17 at 05:30 → "07:40" (next day marked "+1d"). */
export function localClock(h: number | null | undefined, hLocal: string): string | null {
  if (h == null || !Number.isFinite(h) || !/^\d{2}:\d{2}$/.test(hLocal)) return null;
  const base = Number(hLocal.slice(0, 2)) * 60 + Number(hLocal.slice(3, 5));
  const t = base + Math.round(h * 60);
  const day = Math.floor(t / 1440), mm = ((t % 1440) + 1440) % 1440;
  const s = `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
  return day === 0 ? s : `${s} ${day > 0 ? '+' : ''}${day}d`;
}

/** What the current findings rest on, in words. */
export function restsOn(set: Pick<FindingSet, 'basedOn' | 'steady'> | null, st?: Pick<StreamSettings, 'oddsFromRuns'> | null, running = false): string {
  if (!set || set.basedOn <= 0) return running ? 'Working out run 0 (book rates)…' : 'No findings yet';
  const n = set.basedOn;
  if (n === 1) return 'Book rates, one run';
  if (set.steady) return `Steady at ${count(n)} runs`;
  if (st && n < st.oddsFromRuns) return `From ${count(n)} runs, odds not yet shown`;
  return running ? `From ${count(n)} runs, still tightening` : `From ${count(n)} runs`;
}

/** Where a run stands, in words. */
export function statusText(s: RunStatus | null): string {
  if (!s) return '';
  const of = s.of != null ? ` of ${count(s.of)}` : '';
  switch (s.status) {
    case 'queued': return 'Waiting for a free slot on the service';
    case 'running': return s.stage === 'runs' ? `Running: ${count(s.done)}${of} runs` : `Running: ${stageWord(s.stage)}`;
    case 'done': return s.stopped ? `Stopped here at ${count(s.basedOn)} runs` : `Done: ${count(s.basedOn)} runs`;
    case 'cancelled': return 'Cancelled';
    case 'failed': return `Failed${s.message ? `: ${s.message}` : ''}`;
  }
  return s.status;
}

export function stageWord(stage: string): string {
  switch (stage) {
    case 'read': return 'reading the data';
    case 'ways': return 'working out the ways';
    case 'sight': return 'working out what is seen';
    case 'runs': return 'the runs';
  }
  return stage || 'starting';
}

export function gateWord(st: GateState | undefined): string {
  switch (st) {
    case 'pass': return 'Pass';
    case 'warn': return 'Warn';
    case 'fail': return 'Fail';
  }
  return 'Not checked';
}

/** The tone a gate state draws in (GroundGuideTokens tones). */
export function gateTone(st: GateState | undefined): 'go' | 'slow' | 'nogo' | 'chk' {
  return st === 'pass' ? 'go' : st === 'warn' ? 'slow' : st === 'fail' ? 'nogo' : 'chk';
}

export function trustWord(t: Trust): string {
  switch (t) {
    case 'strong': return 'Book rate or arithmetic';
    case 'fitted': return 'Fitted model';
    case 'judgement': return 'A judgement';
    case 'tool': return 'As the plan check gave it';
  }
  return t;
}

/** Gate counts of a finding set, per course. */
export function gateTally(set: FindingSet | null): Array<{ course: string; label: string; stopped: boolean; why?: string; pass: number; warn: number; fail: number; unchecked: number }> {
  if (!set) return [];
  return set.courses.map((c) => {
    const t = { course: c.id, label: c.label, stopped: c.stopped, why: c.why, pass: 0, warn: 0, fail: 0, unchecked: 0 };
    for (const f of set.findings) if (f.kind === 'gate' && f.course === c.id && f.gate) t[f.gate.st]++;
    return t;
  });
}

/** What PAMS8 loaded itself, for the data-match light. */
export interface LocalVersions {
  bundle?: { built?: string; dataVersion?: number; network?: string } | null;
  orbat?: { version?: number; stamp?: string } | null;
  doctrine?: Record<string, { version?: string; stamp?: string }> | null;
}

export interface DataMatch { state: 'match' | 'differs' | 'unknown'; lines: string[] }

/**
 * Compare the service's data and rules (info) with what PAMS8 loaded, for the datasets the scenario names. A dataset
 * PAMS8 could not read itself is "not checked", never a match.
 */
export function dataMatch(info: Info | null, local: LocalVersions | null, keys: { bundle: string; orbat?: string; doctrine?: string }): DataMatch {
  if (!info) return { state: 'unknown', lines: ['The service has not answered.'] };
  const lines: string[] = [];
  let differs = false, unknown = false;
  const b = info.data?.bundles?.[keys.bundle];
  if (!b) { differs = true; lines.push(`The service has no bundle "${keys.bundle}".`); }
  else if (!local?.bundle) { unknown = true; lines.push('Terrain bundle: not checked here.'); }
  else {
    const d: string[] = [];
    if (local.bundle.built && local.bundle.built !== b.built) d.push('built');
    if (local.bundle.dataVersion != null && local.bundle.dataVersion !== b.dataVersion) d.push('data version');
    if (local.bundle.network && b.network && local.bundle.network !== b.network) d.push('road network');
    if (d.length) { differs = true; lines.push(`Terrain bundle differs: ${d.join(', ')}.`); }
  }
  if (keys.orbat) {
    const o = info.data?.orbats?.[keys.orbat];
    if (!o) { differs = true; lines.push(`The service has no ORBAT "${keys.orbat}".`); }
    else if (!local?.orbat) { unknown = true; lines.push('ORBAT: not checked here.'); }
    else if ((local.orbat.stamp && local.orbat.stamp !== o.stamp) || (local.orbat.version != null && local.orbat.version !== o.version)) {
      differs = true; lines.push('ORBAT differs.');
    }
  }
  if (keys.doctrine) {
    const ds = info.data?.doctrine?.[keys.doctrine];
    if (!ds) { differs = true; lines.push(`The service has no doctrine set "${keys.doctrine}".`); }
    else if (!local?.doctrine) { unknown = true; lines.push('Doctrine: not checked here.'); }
    else {
      const names = new Set([...Object.keys(ds.files ?? {}), ...Object.keys(local.doctrine)]);
      const off: string[] = [];
      for (const n of [...names].sort()) {
        const a = ds.files?.[n], l = local.doctrine[n];
        if (!a || !l) { off.push(`${n} (${a ? 'not here' : 'not on the service'})`); continue; }
        if ((l.stamp && l.stamp !== a.stamp) || (!l.stamp && l.version != null && l.version !== a.version)) off.push(n);
      }
      if (off.length) { differs = true; lines.push(`Rules differ: ${off.join(', ')}.`); }
    }
  }
  if (differs) return { state: 'differs', lines };
  if (unknown) return { state: 'unknown', lines };
  return { state: 'match', lines: ['Data and rules match.'] };
}

/**
 * Phase 5: the findings and the comparison as text for the Aprc ("Copy for the Aprc"): plain lettered lines the
 * planner pastes into a paragraph and edits as his own. Decisions soonest first with their deadline, odds, when they
 * fail and what makes them surer; what to watch; the courses compared. Every line says it is a forecast from runs.
 */
export function aprcText(set: FindingSet | null, run: AprcRun | null, compare: CompareResult | null, hLocal: string): string {
  const a = aprcParts(set, run, compare, hLocal);
  if (!a) return '';
  const L: string[] = [a.forecast];
  if (a.branch) {
    L.push(a.branch);
    if (a.after) L.push(`   ${a.after}`);
  }
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  for (const b of a.blocks) {
    L.push('', b.title);
    b.lines.forEach((l, i) => L.push(`   ${b.lettered ? `${letters[i % 26]}. ` : ''}${l.text}`));
  }
  return L.join('\n');
}

/** The run "Copy for the Aprc" and "Send to the Aprc" speak of (a branch says what it continued). */
export type AprcRun = Pick<RunStatus, 'run' | 'seed'> & Partial<Pick<RunStatus, 'parent' | 'branch'>>;

/** One block of the forecast for the Aprc: its title as text, its heading in the sheet, its lines (keyed for the sheet). */
interface AprcBlock { key: string; title: string; head: string; lettered: boolean; lines: Array<{ key: string; text: string }> }

/** The forecast for the Aprc in parts: the same words for the text ("Copy") and the sheet's paragraphs ("Send"). */
function aprcParts(set: FindingSet | null, run: AprcRun | null, compare: CompareResult | null, hLocal: string): { rest: string; forecast: string; branch: string; after: string; blocks: AprcBlock[] } | null {
  if (!set || !set.findings.length) return null;
  const rest = restsOn(set);
  const forecast = `WARGAME FORECAST (${rest}${run ? `; run ${run.run}, seed ${run.seed}` : ''}). ${RUNS_NOT_BATTLES}`;
  const blocks: AprcBlock[] = [];
  // phase 7: a branch says what it is and what changed from the run before it
  const head = run ? branchHead({ parent: run.parent ?? null, branch: run.branch }) : '';
  let after = '';
  if (head) {
    const w = run?.branch?.weighed;
    if (w && !w.noneAgree && w.options.length) after = `En options after it: ${w.options.map((o) => `${o.label} ${tenths(o.after)} (was ${tenths(o.before)})`).join('; ')}.`;
    if (set.changes?.length) blocks.push({ key: 'changed', title: 'WHAT CHANGED', head: 'What Changed', lettered: true, lines: set.changes.map((c, i) => ({ key: `c${i + 1}`, text: `${c.title}: ${c.text}` })) });
  }
  const when = (f: Finding) => {
    const by = hClock(f.decideByH);
    const local = localClock(f.decideByH, hLocal);
    return by ? `decide by ${by}${local ? ` (${local})` : ''}` : '';
  };
  const line = (f: Finding) => {
    const parts = [`${f.title}${f.course ? ` (Course ${f.course})` : ''}: ${f.answer.text}`];
    const w = when(f);
    if (w) parts.push(`${w[0].toUpperCase()}${w.slice(1)}.`);
    if (f.failsWhen?.text) parts.push(f.failsWhen.text);
    for (const x of f.fix) parts.push(`Lever: ${x.text}${x.odds ? ` (in time ${oddsText(x.odds)})` : ''}${x.cost ? `; cost: ${x.cost}` : ''}.`);
    return { key: f.id, text: parts.join(' ') };
  };
  const decisions = set.findings.filter((f) => f.kind === 'decision');
  if (decisions.length) blocks.push({ key: 'decisions', title: 'DECISIONS (soonest first)', head: 'Decisions (Soonest First)', lettered: true, lines: decisions.map(line) });
  const aims = set.findings.filter((f) => f.model === 'aim');
  if (aims.length) blocks.push({ key: 'aim', title: 'THE AIM AGAINST EACH EN OPTION', head: 'The Aim against Each En Option', lettered: true, lines: aims.map(line) });
  const watch = set.findings.filter((f) => f.kind === 'watch' && f.model !== 'gate' && f.model !== 'aim');
  if (watch.length) blocks.push({ key: 'watch', title: 'TO WATCH', head: 'To Watch', lettered: true, lines: watch.map(line) });
  if (compare && compare.courses.length > 1) {
    const lines = [{ key: 'text', text: compare.text }];
    if (compare.weights) lines.push({ key: 'weights', text: compare.weights.text });
    if (compare.byOption?.notJudged.length) lines.push({ key: 'not-judged', text: `Not judged by the runs yet: ${compare.byOption.notJudged.join('; ')}.` });
    blocks.push({ key: 'courses', title: 'COURSES COMPARED', head: 'Courses Compared', lettered: false, lines });
  }
  return { rest, forecast, branch: head ? `${head}.` : '', after, blocks };
}

const RUNS_NOT_BATTLES = "Runs, not battles: times and odds are forecasts from the books' rates over the ground, not results.";

/** A paragraph for the Aprc sheet, in the shape its takeDrafts takes (AprcModel.AprcDraftIn). */
export interface AprcDraft { key: string; head: string | null; text?: string; basis?: Array<{ kind: 'data' | 'rule' | 'input' | 'calc'; text: string }>; children?: AprcDraft[] }

/**
 * Phase 5 change A: the same forecast as `aprcText`, as paragraphs for the Aprc sheet ("Send to the Aprc"): what it
 * rests on, then a heading per block with a sub-paragraph per finding (keyed by the finding's id, so sending again
 * marks only what changed). The sheet takes them as proposals to judge, under its own Wargame Forecast heading.
 */
export function aprcDrafts(set: FindingSet | null, run: AprcRun | null, compare: CompareResult | null, hLocal: string): { items: AprcDraft[]; basis: NonNullable<AprcDraft['basis']> } | null {
  const a = aprcParts(set, run, compare, hLocal);
  if (!a) return null;
  const items: AprcDraft[] = [{ key: 'rests-on', head: 'What It Rests On', text: [`A forecast from the wargame (${a.rest}${run ? `; run ${run.run}, seed ${run.seed}` : ''}). ${RUNS_NOT_BATTLES}`, a.branch, a.after].filter(Boolean).join(' ') }];
  for (const b of a.blocks) items.push({ key: b.key, head: b.head, children: b.lines.map((l) => ({ key: l.key, head: null, text: l.text })) });
  const basis: NonNullable<AprcDraft['basis']> = [
    { kind: 'calc', text: `The wargame service (GeoCore): ${a.rest}${run ? `, run ${run.run}, seed ${run.seed}` : ''}.` },
    { kind: 'rule', text: RUNS_NOT_BATTLES },
  ];
  return { items, basis };
}

// ── Phase 7: a new report, an order, the decision alarm ──

/** A share as n in 10 (the board never shows a percentage with decimals). */
export function tenths(share: number | null | undefined): string {
  if (share == null || !Number.isFinite(share)) return '–';
  return `${Math.round(share * 10)} in 10`;
}

/**
 * The decision alarm: decisions whose deadline is no more than alarmMin minutes after the clock (soonest first), and
 * those whose deadline the clock has passed. A finding with no deadline never alarms.
 */
export function dueSoon(set: Pick<FindingSet, 'findings'> | null, h: number, alarmMin: number): { due: Array<{ f: Finding; minutes: number }>; passed: Finding[] } {
  const due: Array<{ f: Finding; minutes: number }> = [];
  const passed: Finding[] = [];
  if (!set || !Number.isFinite(h)) return { due, passed };
  for (const f of set.findings) {
    if (f.kind !== 'decision' || f.decideByH == null || !Number.isFinite(f.decideByH)) continue;
    const m = Math.round((f.decideByH - h) * 60);
    if (m < 0) passed.push(f);
    else if (m <= alarmMin) due.push({ f, minutes: m });
  }
  due.sort((a, b) => a.minutes - b.minutes);
  return { due, passed };
}

/** The alarm in words: "Decide within 25 min: Res Coy to C Pen 1, by H+2:10 (07:40)". */
export function alarmText(x: { f: Finding; minutes: number }, hLocal: string): string {
  const by = hClock(x.f.decideByH);
  const local = localClock(x.f.decideByH, hLocal);
  const when = x.minutes === 0 ? 'Decide now' : `Decide within ${x.minutes} min`;
  return `${when}: ${x.f.title}${x.f.course ? ` (Course ${x.f.course})` : ''}, by ${by}${local ? ` (${local})` : ''}.`;
}

/** What a branch is, in words: "Branch of r-0012 at H+2:00: Rpt 14 (report, 1 order)". */
export function branchHead(run: Pick<RunStatus, 'parent' | 'branch'> | null): string {
  const b = run?.branch;
  if (!run?.parent || !b) return '';
  const what: string[] = [];
  if (b.report) what.push('a report');
  if (b.orders?.length) what.push(`${b.orders.length} order${b.orders.length > 1 ? 's' : ''}`);
  if (b.change) what.push('a lever');
  return `Branch of ${run.parent} at ${hClock(b.atH)}${b.label ? `: ${b.label}` : ''}${what.length ? ` (${what.join(', ')})` : ' (no change: a replay)'}`;
}

/** A report in words, naming units and options by their labels. */
export function reportWords(rep: Report, units: Array<{ id: string; label: string }>, options: Array<{ id: string; label: string }>): string {
  const who = rep.unit ? `En ${units.find((u) => u.id === rep.unit)?.label ?? rep.unit}` : rep.kind ? `An En ${rep.kind} force` : 'The En';
  const parts: string[] = [];
  if (rep.at) parts.push(`seen within ${count(rep.errorM ?? 0)} m of ${rep.at[1].toFixed(4)}, ${rep.at[0].toFixed(4)}`);
  if (rep.option) parts.push(`on ${options.find((o) => o.id === rep.option)?.label ?? rep.option}`);
  return `${who} ${parts.join(', ')}${rep.seenAtH != null ? ` at ${hClock(rep.seenAtH)}` : ''} (${rep.confidence})`;
}

/** The tone a change draws in (GroundGuideTokens tones): later deadlines and better odds go, earlier and worse slow. */
export function changeTone(c: FindingChange): 'go' | 'slow' | 'nogo' | 'chk' {
  if (c.what === 'passed') return 'nogo';
  if (c.what === 'deadline' && c.before != null && c.after != null) return c.after >= c.before ? 'go' : 'slow';
  if (c.what === 'odds' && c.before != null && c.after != null) return c.after >= c.before ? 'go' : 'slow';
  return 'chk';
}

// ── Phase 8: a cell's picture on the map, the after-action table ──

/** A cell's word: Blue, Red, White, the truth. */
export function cellWord(c: string): string {
  return c === 'blue' ? 'Blue' : c === 'red' ? 'Red' : c === 'white' ? 'White' : c === 'truth' ? 'the truth' : c || '–';
}

/**
 * A game picture as the run state the map layer draws: each unit with a word on what the cell knows of it (seen at,
 * known at the start, ruled by White), no bands but the truth's, the lanes as given.
 */
export function pictureState(pic: Picture | null): RunState | null {
  if (!pic) return null;
  const units = pic.units.map((u) => {
    let note: string | undefined;
    if (u.source === 'sensor' && u.seenAtH != null) note = `seen ${hClock(u.seenAtH)}${u.asAtH != null && Math.abs(u.asAtH - pic.h) > 1e-6 ? `, as at ${hClock(u.asAtH)}` : ''}`;
    else if (u.source === 'overrule') note = 'ruled seen';
    else if (u.source === 'report') note = u.state;
    // what was known at the start is drawn faded, as a unit that waits
    return { id: u.id, label: u.label || u.id, side: u.side, at: u.at, state: u.source === 'report' ? 'waiting' : u.state, move: u.move, ...(note ? { note } : {}) };
  });
  return { h: pic.h, clock: pic.clock, light: pic.light ?? '', weather: pic.weather ?? {}, bands: pic.bands ?? [], units, lanes: pic.lanes, basedOn: 1 };
}

/** One row of the after-action table. */
export interface AfterActionRow { rev: number; clock: string; local: string | null; at: string; who: string; kind: string; side: string; text: string; why: string }

/** The game's record as the after-action table: every entry in order, who gave it (cell and key), what, and why. */
export function afterAction(rec: GameRecord | null, hLocal: string): AfterActionRow[] {
  if (!rec) return [];
  return rec.entries.map((e) => ({
    rev: e.rev,
    clock: e.clock || hClock(e.atH) || '',
    local: localClock(e.atH, hLocal),
    at: e.at ? e.at.replace('T', ' ').replace(/Z$/, ' UTC') : '',
    who: [e.role ? cellWord(e.role) : e.kind === 'seen' || e.kind === 'truth' ? 'Service' : '', e.by ? `(${e.by})` : ''].filter(Boolean).join(' ') || '–',
    kind: e.kind,
    side: e.side ? cellWord(e.side) : '',
    text: e.text,
    why: e.why ?? '',
  }));
}

/** The record's summary lines: the truth's option, when each cell first had the other side, the rulings given. */
export function afterActionSummary(rec: GameRecord | null, options: Array<{ id: string; label: string }>): string[] {
  if (!rec) return [];
  const opt = options.find((o) => o.id === rec.option)?.label ?? rec.option;
  const by = rec.optionBy === 'red' ? 'Red chose it' : rec.optionBy === 'white' ? 'White ruled it' : rec.optionBy === 'given' ? 'given when the game was made' : 'drawn from the priors';
  const out = [`The En was on ${opt} (${by}); the truth was worked out ${rec.truths.length} time${rec.truths.length === 1 ? '' : 's'} (seed ${rec.seed}).`];
  for (const c of ['blue', 'red']) {
    const t = rec.firstSeen?.[c];
    out.push(t == null ? `${cellWord(c)} had no report of the other side.` : `${cellWord(c)} first had a report of the other side at ${hClock(t)}.`);
  }
  const inj = rec.entries.filter((e) => e.kind === 'inject').length, ov = rec.entries.filter((e) => e.kind === 'overrule').length;
  out.push(`White gave ${inj} inject${inj === 1 ? '' : 's'} and ${ov} ruling${ov === 1 ? '' : 's'}, each with its reason.`);
  return out;
}
