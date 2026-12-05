// WargameFormat.ts -- findings and runs in words: odds as "n in 10", clock times from H, what the findings rest
// on, and whether the service's data and rules match what PAMS8 loaded. Pure: no DOM, no ArcGIS.

import type { Actual, Batch, Calibration, CompareResult, EnEventId, Finding, FindingChange, FindingSet, GameRecord, GateState, Info, Odds, Picture, Report, RunState, RunStatus, Scenario, StreamSettings, Trust } from './WargameContract';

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

/**
 * What a finding's odds count, by the model that gave them (2 Dec 2026: the Finding view called every one "In time",
 * a weather finding's fog odds too). The words follow each model's own answer text in GeoCore.
 */
const ODDS_LABEL: Record<string, string> = {
  timespace: 'In time',
  casevac: 'In time',
  airsupport: 'In time',
  aim: 'Meet the aim (worst option)',
  detect: 'Seen in time',
  look: 'Chance of seeing',
  exposure: 'Seen on the move',
  tracker: 'Leading option',
  weather: 'Fog',
  attrition: 'Own losses reach the limit',
};
export function oddsLabel(model: string | null | undefined): string {
  return ODDS_LABEL[String(model ?? '')] ?? 'Odds';
}

/** Hours from H as a clock: 2.17 → "H+2:10", -1 → "H-1:00", 0 → "H". */
export function hClock(h: number | null | undefined): string | null {
  if (h == null || !Number.isFinite(h)) return null;
  const m = Math.round(Math.abs(h) * 60);
  if (m === 0) return 'H';
  return `H${h < 0 ? '-' : '+'}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** The events of the En attack in words, as the plan check and the service say them (PlanWhatIf.EVENT_NAME). */
export const EN_EVENT_WORDS: Record<EnEventId, string> = { E1: 'E1 contact', E2: 'E2 the En H', E3: 'E3 the break-in on Own FDL', E4: 'E4 Own forward Pls about to be overrun' };

/**
 * A decision's deadline in words (5 Dec 2026). A move ordered at an event of the En attack: "Order at E1 contact" (on the
 * approach, at the event's time at book rates); when the event comes too late, "Decide by ..., before E1 contact".
 * Otherwise "Decide by". Null with no deadline.
 */
export function decideWords(f: Pick<Finding, 'decideByH' | 'events'>, hLocal: string): { by: string; local: string | null; label: string; text: string } | null {
  const by = hClock(f.decideByH);
  if (!by || f.decideByH == null) return null;
  const local = localClock(f.decideByH, hLocal);
  const lt = local ? ` (${local})` : '';
  const e = f.events;
  const w = e ? EN_EVENT_WORDS[e.from] : undefined;
  if (e && w) {
    const on = `${w}${e.apch ? ` on ${e.apch}` : ''}`;
    if (e.fromH != null && Number.isFinite(e.fromH) && f.decideByH < e.fromH - 1 / 120) {
      return { by, local, label: `Decide by, before ${w}`, text: `decide by ${by}${lt}, before ${on}: the event that orders it comes too late` };
    }
    return { by, local, label: `Order at ${w}`, text: `order it at ${on}, ${by}${lt} at book rates` };
  }
  return { by, local, label: 'Decide by', text: `decide by ${by}${lt}` };
}

/** An 8-in-10 range in words: one figure when both ends print alike ("H+0:17", never "H+0:17 to H+0:17"). */
export function spanText(lo: string, hi: string, sep = ' to '): string {
  return lo === hi ? lo : `${lo}${sep}${hi}`;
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

/**
 * What the current findings rest on, in words. A finished set that is not steady says so (4 Dec 2026): "From 1,000
 * runs, not steady", and when Runs auto ran into its cap (the run status's `capped`), that the cap ended it.
 */
export function restsOn(set: Pick<FindingSet, 'basedOn' | 'steady'> | null, st?: Pick<StreamSettings, 'oddsFromRuns'> | null, running = false, capped = false): string {
  if (!set || set.basedOn <= 0) return running ? 'Working out run 0 (book rates)…' : 'No findings yet';
  const n = set.basedOn;
  if (n === 1) return 'Book rates, one run';
  if (set.steady) return `Steady at ${count(n)} runs`;
  if (st && n < st.oddsFromRuns) return `From ${count(n)} runs, odds not yet shown`;
  if (running) return `From ${count(n)} runs, still tightening`;
  return capped ? `From ${count(n)} runs: the cap, not steady` : `From ${count(n)} runs, not steady`;
}

/** Where a run stands, in words. */
export function statusText(s: RunStatus | null): string {
  if (!s) return '';
  const of = s.of != null ? ` of ${count(s.of)}` : '';
  switch (s.status) {
    case 'queued': return 'Waiting for a free slot on the service';
    case 'running': return s.stage === 'runs' ? `Running: ${count(s.done)}${of} runs` : `Running: ${stageWord(s.stage)}`;
    case 'done': return s.stopped ? `Stopped here at ${count(s.basedOn)} runs`
      // 4 Dec 2026: Auto that ran into its cap is not "done" the way a steady run is
      : s.capped ? `Ended at Auto's cap of ${count(s.basedOn)} runs before the findings were steady` : `Done: ${count(s.basedOn)} runs`;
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
  const when = (f: Finding) => decideWords(f, hLocal)?.text ?? '';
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
  // phase 9: the Own attack, phase by phase (on the Obj, taken, reorganised; H2's gap; before first light; each race
  // against an En counter-attack)
  // phase 14: an attack read from its symbols alone leads with the finding that says how it was read
  const attack = [...set.findings.filter((f) => f.model === 'assault' && /^f-atk-.+-read$/.test(f.id)), ...set.findings.filter((f) => f.model === 'assault' && f.kind === 'measure')];
  if (attack.length) blocks.push({ key: 'attack', title: 'THE ATTACK', head: 'The Attack', lettered: true, lines: attack.map(line) });
  // phase 11: the crossing: the boats' waves, the engineers from the break-in, the rafts, the bridge, the tanks, the
  // lanes, the races against the En counter-attacks, before first light, the far bank that sees it
  const crossing = set.findings.filter((f) => f.model === 'crossing' && f.kind === 'measure');
  if (crossing.length) blocks.push({ key: 'crossing', title: 'THE CROSSING', head: 'The Crossing', lettered: true, lines: crossing.map(line) });
  // phase 10: the withdrawal or the delay (the Aprc's Withdrawal kind holds both): the programme on the clock, each group
  // in, the En follow-up, the races at the bridges and passage points, before first light, clear of the line, the delay
  // gained; the thin-out decision goes with the decisions above
  // phase 13: a course with a covering troops' battle (its DL, KG, BHOL or losses findings) has its own block: each DL
  // held and when it falls back, the En's time in each KG, the C Tps through the BHOL, their own losses, their groups
  const szCourses = new Set(set.findings.filter((f) => f.model === 'withdraw' && SZ_FINDING.test(f.id)).map((f) => f.course ?? ''));
  const wdrAll = set.findings.filter((f) => f.model === 'withdraw' && f.kind === 'measure');
  const sz = wdrAll.filter((f) => szCourses.has(f.course ?? ''));
  const wdr = wdrAll.filter((f) => !szCourses.has(f.course ?? ''));
  if (sz.length) blocks.push({ key: 'ctps', title: 'THE C TPS BATTLE', head: 'The C Tps Battle', lettered: true, lines: sz.map(line) });
  if (wdr.length) blocks.push({ key: 'withdrawal', title: 'THE WITHDRAWAL', head: 'The Withdrawal', lettered: true, lines: wdr.map(line) });
  // phase 12: the advance to contact: the march on each axis (each echelon at each bound and report line), the contact,
  // the rear elements up, the water crossed, the leading troops before the light changes
  const adv = set.findings.filter((f) => f.model === 'advance' && f.kind === 'measure');
  if (adv.length) blocks.push({ key: 'advance', title: 'THE ADVANCE', head: 'The Advance', lettered: true, lines: adv.map(line) });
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

/** Phase 13: the findings of a covering troops' battle (f-wdr-<course>-dl<k>, -kg-<option>, -bhol, -losses). */
const SZ_FINDING = /^f-wdr-.+-(dl\d+|kg-.+|bhol|losses)$/;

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

/**
 * The alarm in words: "Decide within 25 min: Res Coy to C Pen 1, by H+2:10 (07:40)"; a move ordered at an event of the
 * En attack names it: "..., at E1 contact on A1, H+2:10 (07:40) at book rates".
 */
export function alarmText(x: { f: Finding; minutes: number }, hLocal: string): string {
  const by = hClock(x.f.decideByH);
  const local = localClock(x.f.decideByH, hLocal);
  const when = x.minutes === 0 ? 'Decide now' : `Decide within ${x.minutes} min`;
  const d = decideWords(x.f, hLocal);
  const at = d && x.f.events && d.label.startsWith('Order at') ? `, ${d.text.replace(/^order it /, '')}` : `, by ${by}${local ? ` (${local})` : ''}`;
  return `${when}: ${x.f.title}${x.f.course ? ` (Course ${x.f.course})` : ''}${at}.`;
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

// ── Phase 8, the analyst's side: the parts a batch varies in words, the values typed, the batch's table and what moves
// each decision, what happened against a run's ranges, the calibration report ──

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The parts the board offers to vary, whatever the scenario. Each En option's prior (`enOptions.<id>.prior`) is added
 * by the view for the scenario's own options: in each variant the options not varied share what is left (GeoCore
 * analyst.sharePriors; `sharePriors` below says the same before anything is sent).
 */
export const VARY_OFFERED = ['conditions.ground', 'conditions.visibility', 'conditions.pWet', 'clock.hLocal', 'clock.month', 'inputs.<path>', 'seed'] as const;

/** A part to vary as the analyst writes it: the path, the values as text ("dry, wet"), and a figure's path for inputs. */
export interface VaryDraft { path: string; values: string; input?: string }

/** A varied part in words: "Ground", "Month", "Your figure detect.meanTimeMin". */
export function varyPathWord(path: string, options: Array<{ id: string; label: string }> = []): string {
  switch (path) {
    case 'conditions.ground': return 'Ground';
    case 'conditions.visibility': return 'Visibility';
    case 'conditions.pWet': return 'Odds of wet ground';
    case 'clock.hLocal': return 'H (local)';
    case 'clock.month': return 'Month';
    case 'seed': return 'Seed';
    case 'inputs.<path>': return 'One of your figures';
  }
  const m = /^enOptions\.(.+)\.prior$/.exec(path);
  if (m) return `Prior: ${options.find((o) => o.id === m[1])?.label ?? m[1]}`;
  if (path.startsWith('inputs.')) return `Your figure ${path.slice(7)}`;
  return path;
}

/** A varied value in words: "wet", "Mar", "30 %". */
export function varyValueWord(path: string, v: unknown): string {
  if (path === 'clock.month' && typeof v === 'number' && v >= 1 && v <= 12) return MONTHS[v - 1];
  if ((path === 'conditions.pWet' || /\.prior$/.test(path)) && typeof v === 'number') return `${Math.round(v * 1000) / 10} %`;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** What a part takes, for the form. */
export function varyHint(path: string): string {
  if (path === 'conditions.ground') return 'dry, wet, odds (odds needs the odds of wet ground)';
  if (path === 'conditions.visibility') return 'odds, clear, haze, fog';
  if (path === 'conditions.pWet') return 'shares 0 to 1 or per cent: 0.2, 0.5 or 20 %, 50 %';
  if (path === 'clock.hLocal') return 'local times: 04:30, 05:30, 18:00';
  if (path === 'clock.month') return '1 to 12 or Jan, Feb ...; a run of them as 1..12';
  if (path === 'seed') return 'whole numbers: 1, 2, 3 or 1..10';
  if (path.startsWith('inputs.')) return 'numbers in the figure’s own unit';
  if (/^enOptions\..+\.prior$/.test(path)) return 'shares 0 to 1 or per cent: 20 %, 50 %, 80 %; the options not varied share what is left';
  return '';
}

/** An En option as the prior checks need it. */
export interface PriorOption { id: string; label?: string; prior?: number | null }

const pc = (v: number): string => `${Math.round(v * 1000) / 10} %`;

/**
 * Every En option's prior in one variant, as the service sets it (GeoCore analyst.sharePriors): the varied options
 * keep their values, the others share what is left in proportion to the scenario's priors (alike when any of them
 * has none). A problem instead when the varied priors add to more than 1, when every option is varied and they do
 * not add to 1 (within 0.01), or when an option is left at 0 (the tracker and the game read a 0 as no priors given
 * and count every option alike).
 */
export function sharePriors(varied: Record<string, number>, options: PriorOption[]): { priors: Record<string, number> | null; problem: string | null } {
  const word = (id: string) => options.find((o) => o.id === id)?.label || id;
  const ids = Object.keys(varied);
  if (!ids.length) return { priors: null, problem: null };
  const sumV = ids.reduce((s, id) => s + varied[id], 0);
  const sumWords = ids.map((id) => `${word(id)} ${pc(varied[id])}`).join(' + ');
  const others = options.filter((o) => !(o.id in varied));
  const priors: Record<string, number> = {};
  for (const o of options) if (o.id in varied) priors[o.id] = varied[o.id];
  if (!others.length) {
    if (Math.abs(sumV - 1) > 0.01) return { priors: null, problem: `Every option's prior is varied: ${sumWords} add to ${pc(sumV)}, not 100 %` };
  } else {
    if (sumV > 1 + 1e-9) return { priors: null, problem: `Priors ${sumWords} add to ${pc(sumV)}: more than 100 %` };
    const own = others.every((o) => typeof o.prior === 'number' && o.prior >= 0);
    const w = others.map((o) => (own ? (o.prior as number) : 1));
    let sumW = w.reduce((s, x) => s + x, 0);
    if (sumW <= 0) { w.fill(1); sumW = w.length; }
    others.forEach((o, i) => { priors[o.id] = (1 - sumV) * w[i] / sumW; });
  }
  const zero = options.filter((o) => !(priors[o.id] > 0));
  if (zero.length) {
    return { priors: null, problem: `${zero.map((o) => word(o.id)).join(', ')} would be left at 0 % (${sumWords}): the service reads a 0 as no priors given and counts every option alike; give ${zero.length === 1 ? 'it' : 'each'} a small share, 1 %` };
  }
  return { priors, problem: null };
}

/** Each combination of the varied priors checked as the service will; distinct problems, at most three named. */
function priorProblems(vary: Array<{ path: string; values: unknown[] }>, options: PriorOption[]): string[] {
  const rows = vary.map((v) => ({ id: /^enOptions\.(.+)\.prior$/.exec(v.path)?.[1] ?? null, values: v.values })).filter((r): r is { id: string; values: unknown[] } => r.id !== null);
  if (!rows.length) return [];
  const out: string[] = [];
  const missing = rows.filter((r) => !options.some((o) => o.id === r.id));
  for (const r of missing) out.push(`Prior: ${r.id} is not an En option of the scenario`);
  if (missing.length) return out;
  const idx = rows.map(() => 0);
  const seen = new Set<string>();
  for (let k = 0; k < 4096; k++) {
    const varied: Record<string, number> = {};
    rows.forEach((r, i) => { varied[r.id] = Number(r.values[idx[i]]); });
    const p = sharePriors(varied, options).problem;
    if (p) seen.add(p);
    let i = rows.length - 1;
    for (; i >= 0; i--) { if (++idx[i] < rows[i].values.length) break; idx[i] = 0; }
    if (i < 0) break;
  }
  const list = [...seen];
  out.push(...list.slice(0, 3));
  if (list.length > 3) out.push(`and ${list.length - 3} more combination${list.length - 3 === 1 ? '' : 's'} of the priors like these`);
  return out;
}

const pathOk = (p: string): boolean => ['conditions.ground', 'conditions.visibility', 'conditions.pWet', 'clock.hLocal', 'clock.month', 'seed'].includes(p)
  || /^inputs\.[A-Za-z][\w.-]*$/.test(p) || /^enOptions\..+\.prior$/.test(p);

function share(s: string): number | null {
  const pc = /^(\d+(?:\.\d+)?)\s*%$/.exec(s);
  const n = pc ? Number(pc[1]) / 100 : /^\d*\.?\d+$/.test(s) ? Number(s) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

function intRun(s: string, lo: number, hi: number): number[] | null {
  const m = /^(\d+)\s*\.\.\s*(\d+)$/.exec(s);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  if (b < a || a < lo || b > hi || b - a >= 64) return null;
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** One part's values as typed: each parsed in the part's own terms; what cannot be read is said. */
export function parseVaryValues(path: string, text: string): { values: unknown[]; problems: string[] } {
  const word = varyPathWord(path);
  const values: unknown[] = [];
  const problems: string[] = [];
  const toks = String(text ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (!toks.length) return { values, problems: [`${word}: no values`] };
  const bad = (t: string) => problems.push(`${word}: "${t}" is not ${varyHint(path) || 'a value it takes'}`);
  for (const t of toks) {
    const l = t.toLowerCase();
    if (path === 'conditions.ground') { if (['dry', 'wet', 'odds'].includes(l)) values.push(l); else bad(t); }
    else if (path === 'conditions.visibility') { if (['odds', 'clear', 'haze', 'fog'].includes(l)) values.push(l); else bad(t); }
    else if (path === 'conditions.pWet' || /\.prior$/.test(path)) { const n = share(t); if (n === null) bad(t); else values.push(n); }
    else if (path === 'clock.hLocal') {
      const m = /^(\d{1,2}):?(\d{2})$/.exec(t);
      if (m && Number(m[1]) <= 23 && Number(m[2]) <= 59) values.push(`${m[1].padStart(2, '0')}:${m[2]}`); else bad(t);
    } else if (path === 'clock.month') {
      const run = intRun(t, 1, 12);
      const i = MONTHS.findIndex((x) => x.toLowerCase() === l.slice(0, 3));
      if (run) values.push(...run);
      else if (/^\d{1,2}$/.test(t) && Number(t) >= 1 && Number(t) <= 12) values.push(Number(t));
      else if (i >= 0 && l.length >= 3) values.push(i + 1);
      else bad(t);
    } else if (path === 'seed') {
      const run = intRun(t, 0, Number.MAX_SAFE_INTEGER);
      if (run) values.push(...run); else if (/^\d+$/.test(t) && Number.isSafeInteger(Number(t))) values.push(Number(t)); else bad(t);
    } else if (path.startsWith('inputs.')) {
      const n = Number(t);
      if (Number.isFinite(n)) values.push(n); else bad(t);
    } else bad(t);
  }
  // the same value twice is one value
  const seen = new Set<string>();
  return { values: values.filter((v) => { const k = JSON.stringify(v); if (seen.has(k)) return false; seen.add(k); return true; }), problems };
}

/**
 * The batch's parts from the form: each path checked and its values parsed, the combinations counted (at most
 * MAX_BATCH_VARIANTS), and what the service would refuse said before anything is sent.
 */
export function batchVary(rows: VaryDraft[], ctx: { pWet: number | null; max?: number; options?: PriorOption[]; rainOdds?: boolean | null }): { vary: Array<{ path: string; values: unknown[] }>; combos: number; problems: string[] } {
  const vary: Array<{ path: string; values: unknown[] }> = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  let combos = 1;
  for (const r of rows) {
    const path = r.path === 'inputs.<path>' ? `inputs.${String(r.input ?? '').trim()}` : r.path;
    if (r.path === 'inputs.<path>' && !/^inputs\.[A-Za-z][\w.-]*$/.test(path)) { problems.push('One of your figures: name its path (detect.meanTimeMin, drone.enduranceH ...)'); continue; }
    if (!pathOk(path)) { problems.push(`${path || '(no part)'}: not a part a batch may vary`); continue; }
    if (seen.has(path)) { problems.push(`${varyPathWord(path)}: varied twice`); continue; }
    seen.add(path);
    const p = parseVaryValues(path, r.values);
    problems.push(...p.problems);
    if (!p.values.length) continue;
    vary.push({ path, values: p.values });
    combos *= p.values.length;
  }
  if (!rows.length) problems.push('Add a part to vary.');
  const max = ctx.max ?? 64;
  if (combos > max) problems.push(`${combos} combinations: at most ${max} (fewer values, or fewer parts)`);
  const ground = vary.find((v) => v.path === 'conditions.ground');
  if (ground?.values.includes('odds') && !vary.some((v) => v.path === 'conditions.pWet') && ctx.pWet == null && !ctx.rainOdds) {
    problems.push('Ground "odds" needs the odds of wet ground: vary them too, or set wargame.pWet (the service bundle carries no rain grid).');
  }
  if (ctx.options && combos <= max) problems.push(...priorProblems(vary, ctx.options));
  return { vary, combos: vary.length ? combos : 0, problems };
}

/**
 * A variant in words from its values: "Ground wet · Seed 3". With the priors it ran on (a batch that varies a prior),
 * what the options not varied were given: "Prior: Apch 1 20 % · others Apch 2 80 %".
 */
export function variantWords(values: Record<string, unknown> | null | undefined, vary: Array<{ path: string }>, options: Array<{ id: string; label: string }> = [],
  priors?: Record<string, number> | null): string {
  if (!values) return '';
  const words = vary.filter((v) => v.path in values).map((v) => `${varyPathWord(v.path, options)} ${varyValueWord(v.path, values[v.path])}`);
  if (priors) {
    // the scenario's options in its order, then any the batch ran on that the scenario on the board does not have
    const known = options.map((o) => o.id).filter((id) => id in priors);
    const ids = [...known, ...Object.keys(priors).filter((id) => !known.includes(id))];
    const rest = ids.filter((id) => !(`enOptions.${id}.prior` in values)).map((id) => `${options.find((o) => o.id === id)?.label ?? id} ${pc(priors[id])}`);
    if (rest.length) words.push(`others ${rest.join(', ')}`);
  }
  return words.join(' · ');
}

/** One cell of the batch's table. */
export interface BatchTableCell { text: string; h: number | null; local: string | null; odds: string | null; mark: '' | 'earliest' | 'latest' }
/** One decision across the variants. */
export interface BatchTableRow { finding: string; title: string; cells: BatchTableCell[]; spreadMin: number | null; text: string }

/**
 * The batch's decisions: each variant's deadline and odds, the earliest and latest marked, how far apart they are. A
 * local time only where the variant sets H itself (clock.hLocal varied): the batch does not carry its scenario's H.
 */
export function batchTable(b: Batch | null): BatchTableRow[] {
  if (!b?.table) return [];
  return b.table.map((row) => {
    const hs = b.variants.map((_, i) => { const h = row.cells[i]?.decideByH; return typeof h === 'number' && Number.isFinite(h) ? h : null; });
    const got = hs.filter((h): h is number => h !== null);
    const lo = got.length ? Math.min(...got) : null, hi = got.length ? Math.max(...got) : null;
    const spread = lo !== null && hi !== null && got.length > 1 ? Math.round((hi - lo) * 60) : null;
    const cells: BatchTableCell[] = b.variants.map((_, i) => {
      const c = row.cells[i] ?? {};
      const h = hs[i];
      const mark: BatchTableCell['mark'] = spread && h !== null ? (h === lo ? 'earliest' : h === hi ? 'latest' : '') : '';
      const hl = b.variants[i]?.values?.['clock.hLocal'];
      return { text: c.text ?? '', h, local: typeof hl === 'string' ? localClock(h, hl) : null, odds: oddsText(c.odds), mark };
    });
    const text = !got.length ? 'No deadline in any variant.'
      : spread ? `Due ${hClock(lo)} to ${hClock(hi)} across the variants, ${spread} min apart.`
        : `Due ${hClock(lo)} in ${got.length === b.variants.length ? 'every variant' : `the ${got.length} variants with findings`}.`;
    return { finding: row.finding, title: row.title, cells, spreadMin: spread, text };
  });
}

/** What one varied part does to one decision: the mean deadline at each of its values, and how far apart they are. */
export interface BatchEffect { finding: string; title: string; path: string; byValue: Array<{ value: unknown; word: string; meanH: number; n: number }>; spreadMin: number; text: string }

/**
 * What moves each decision: for each part varied, the mean deadline over the variants with each of its values (every
 * other part taking each of its values alike in a full batch), biggest move first. Parts that move it less than a
 * minute are left out.
 */
export function batchEffects(b: Batch | null, options: Array<{ id: string; label: string }> = []): BatchEffect[] {
  if (!b?.table || !b.vary?.length) return [];
  const out: BatchEffect[] = [];
  for (const row of b.table) {
    for (const v of b.vary) {
      if (v.values.length < 2) continue;
      const byValue = v.values.map((val) => {
        const key = JSON.stringify(val);
        const hs = b.variants.map((x, i) => (JSON.stringify(x.values?.[v.path]) === key ? row.cells[i]?.decideByH : undefined))
          .filter((h): h is number => typeof h === 'number' && Number.isFinite(h));
        return { value: val, word: varyValueWord(v.path, val), meanH: hs.length ? hs.reduce((a, c) => a + c, 0) / hs.length : NaN, n: hs.length };
      }).filter((x) => x.n > 0);
      if (byValue.length < 2) continue;
      const sorted = [...byValue].sort((a, c) => a.meanH - c.meanH);
      const spreadMin = Math.round((sorted[sorted.length - 1].meanH - sorted[0].meanH) * 60);
      if (spreadMin < 1) continue;
      const ns = [...new Set(byValue.map((x) => x.n))];
      out.push({ finding: row.finding, title: row.title, path: v.path, byValue, spreadMin,
        text: `${varyPathWord(v.path, options)} moves it ${spreadMin} min: ${sorted.map((x) => `${x.word} ${hClock(x.meanH)}`).join(', ')} (mean over ${ns.length === 1 ? `${ns[0]} variant${ns[0] === 1 ? '' : 's'} each` : `${byValue.map((x) => x.n).join(' / ')} variants: not a full batch yet`}).` });
    }
  }
  return out.sort((a, c) => c.spreadMin - a.spreadMin || a.title.localeCompare(c.title));
}

/** A value in a finding's unit, in words: "H+2:30 (08:00)", "95 min", "1.5 h". */
export function unitValue(v: number | null | undefined, unit: string, hLocal = ''): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (unit === 'h from H') { const l = localClock(v, hLocal); return `${hClock(v)}${l ? ` (${l})` : ''}`; }
  if (unit === 'min') return `${Math.round(v * 10) / 10} min`;
  if (unit === 'h') return `${Math.round(v * 100) / 100} h`;
  return `${Math.round(v * 1000) / 1000}${unit ? ` ${unit}` : ''}`;
}

/**
 * What happened as typed, in the finding's unit. "h from H": H+2:30, H-0:45, 2.5, or a local time 07:45 (needs H;
 * the time inside the scenario's window nearest H, or "07:45 +1d" for the next day). "min": 95 or 1:35 (h:mm). "h":
 * 1.5 or 1:30. Anything else: a number.
 */
export function parseActual(text: string, unit: string, o: { hLocal: string; fromH: number; toH: number }): { ok: true; value: number } | { ok: false; why: string } {
  const t = String(text ?? '').trim();
  if (!t) return { ok: false, why: 'nothing typed' };
  const num = /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
  const hm = /^(\d+):(\d{2})$/.exec(t);
  if (unit === 'h from H') {
    if (/^h$/i.test(t)) return { ok: true, value: 0 };
    const rel = /^H\s*([+-])\s*(\d+)(?::(\d{2}))?$/i.exec(t);
    if (rel) {
      if (rel[3] && Number(rel[3]) > 59) return { ok: false, why: `"${t}": minutes run to 59` };
      return { ok: true, value: (rel[1] === '-' ? -1 : 1) * (Number(rel[2]) + Number(rel[3] ?? 0) / 60) };
    }
    if (Number.isFinite(num)) return { ok: true, value: num };
    const loc = /^(\d{1,2}):(\d{2})(?:\s*([+-]\d+)\s*d)?$/i.exec(t);
    if (loc) {
      if (!/^\d{2}:\d{2}$/.test(o.hLocal)) return { ok: false, why: `"${t}": a local time needs H as a local time; give it as H+h:mm` };
      if (Number(loc[1]) > 23 || Number(loc[2]) > 59) return { ok: false, why: `"${t}" is not a time of day` };
      const base = Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5));
      const h0 = (Number(loc[1]) * 60 + Number(loc[2]) - base) / 60;
      if (loc[3]) return { ok: true, value: h0 + 24 * Number(loc[3]) };
      const cands = [-1, 0, 1, 2].map((k) => h0 + 24 * k);
      const inside = cands.filter((h) => h >= o.fromH && h <= o.toH);
      const pick = (inside.length ? inside : cands).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
      return { ok: true, value: pick };
    }
    return { ok: false, why: `"${t}" is not a time: H+2:30, H-0:45, 2.5 or 07:45` };
  }
  if (unit === 'min') {
    if (Number.isFinite(num)) return { ok: true, value: num };
    if (hm && Number(hm[2]) <= 59) return { ok: true, value: Number(hm[1]) * 60 + Number(hm[2]) };
    return { ok: false, why: `"${t}" is not minutes: 95 or 1:35` };
  }
  if (unit === 'h') {
    if (Number.isFinite(num)) return { ok: true, value: num };
    if (hm && Number(hm[2]) <= 59) return { ok: true, value: Number(hm[1]) + Number(hm[2]) / 60 };
    return { ok: false, why: `"${t}" is not hours: 1.5 or 1:30` };
  }
  if (Number.isFinite(num)) return { ok: true, value: num };
  return { ok: false, why: `"${t}" is not a number` };
}

/** A forecast kind in words: "timespace/decision" → "Time and space: decide by". */
export function forecastKindWord(kind: string): string {
  const MODEL: Record<string, string> = { timespace: 'Time and space', detect: 'Detection', reserve: 'Reserve', obstacle: 'Obstacles', casevac: 'Casevac', fires: 'Fires',
    release: 'Release', supply: 'Supply', exposure: 'Exposure', capacity: 'Capacity', queue: 'Queues', aim: 'The aim' };
  const KIND: Record<string, string> = { decision: 'decide by', watch: 'watch', measure: 'measure', failsWhen: 'fails when', gate: 'gate' };
  const [m, k] = String(kind ?? '').split('/');
  return `${MODEL[m] ?? m}${k ? `: ${KIND[k] ?? k}` : ''}`;
}

/** One finding of a run that what happened can be set against (it has an 8-in-10 range), with what was recorded. */
export interface ActualRow { finding: string; title: string; kind: string; course: string | null; unit: string; range: [number, number]; rangeText: string; actual: Actual | null; actualText: string | null }

/** The findings of a run with an 8-in-10 range, in the set's order, each with what has been recorded against it. */
export function actualRows(set: Pick<FindingSet, 'findings'> | null, actuals: Actual[], hLocal: string): ActualRow[] {
  if (!set) return [];
  const by = new Map((actuals ?? []).map((a) => [a.finding, a]));
  return set.findings.filter((f) => Array.isArray(f.answer.range) && f.answer.range.every((x) => Number.isFinite(x))).map((f) => {
    const r = f.answer.range as [number, number];
    const a = by.get(f.id) ?? null;
    const where = a ? (a.where === 'inside' ? 'inside' : a.where === 'below' ? 'below the range' : 'above the range') : '';
    return { finding: f.id, title: f.title, kind: `${f.model}/${f.kind}`, course: f.course, unit: f.answer.unit, range: r,
      rangeText: spanText(unitValue(r[0], f.answer.unit, hLocal), unitValue(r[1], f.answer.unit, hLocal)),
      actual: a, actualText: a ? `${unitValue(a.value, a.unit || f.answer.unit, hLocal)}, ${where}` : null };
  });
}

/** One forecast kind of the calibration report, for the board. */
export interface CalibrationRow { kind: string; word: string; unit: string; n: number; inside: number; below: number; above: number; share: string; verdict: string; tone: 'go' | 'slow' | 'nogo' | 'chk'; text: string }

/** The calibration report's kinds: inside / below / above, the share against 8 in 10, the verdict and its tone. */
export function calibrationRows(c: Calibration | null): CalibrationRow[] {
  if (!c) return [];
  return c.kinds.map((k) => ({
    kind: k.kind, word: forecastKindWord(k.kind), unit: k.unit, n: k.n, inside: k.inside, below: k.below, above: k.above,
    share: k.n ? `${Math.round(k.share * 100)} %` : '–', verdict: k.verdict,
    tone: (k.verdict === 'as forecast' ? 'go' : k.verdict === 'too narrow' ? 'nogo' : k.verdict === 'too wide' ? 'slow' : 'chk') as CalibrationRow['tone'],
    text: k.text,
  }));
}

/** The calibration report as plain text, to keep or pass on: the kinds, then the proposals for the user to decide. */
export function calibrationText(c: Calibration | null, at = ''): string {
  if (!c) return '';
  const lines = [`Wargame: forecasts against what happened${at ? ` (${at})` : ''}`, ''];
  if (!c.kinds.length) lines.push('Nothing recorded yet: record what happened against the findings of a run first.');
  for (const r of calibrationRows(c)) {
    lines.push(`- ${r.word}${r.unit ? ` (${r.unit})` : ''}: ${r.inside} of ${r.n} inside the 8-in-10 range${r.n ? ` (${r.share})` : ''}, ${r.below} below, ${r.above} above: ${r.verdict}.`);
  }
  if (c.proposals.length) {
    lines.push('', 'Proposals, for the user to decide (the service changes no doctrine file):');
    c.proposals.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.kind}: ${p.change}. ${p.text}`);
      if (p.restsOn.length) lines.push(`   Rests on: ${p.restsOn.join('; ')}`);
    });
  }
  if (c.notes.length) lines.push('', ...c.notes);
  return lines.join('\n');
}

/**
 * Part C: the scenario file an example is played from with these gates: a defence example checked with the terrain has
 * `file` gated by the geometry-only check and `terrainFile` by the terrain check; any other has `file` only.
 */
export function exampleFileFor(ex: { file: string; terrainFile?: string | null }, gates: 'geometry' | 'terrain'): string {
  return gates === 'terrain' && ex.terrainFile ? ex.terrainFile : ex.file;
}

// ── 4 Dec 2026 (the audit): the snapshot a run is gathered from, and the readback before Run ──

/** A short, stable hash of a text (FNV-1a, two lanes): equal inputs give equal keys on every machine. */
export function textHash(t: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/**
 * The key of the plan on the map as Gather reads it: each record's id, its drawEss (geometry, SIDC, labels) and the
 * plan attributes (pb*), in id order. Showing or hiding a symbol (its `visible`) and the selection leave it unchanged.
 */
export function mapKey(records: Array<{ id: string; drawEss?: unknown; attrs?: Record<string, unknown> }>): string {
  const rows = (records ?? []).map((r) => {
    const pb: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r?.attrs ?? {})) if (k.startsWith('pb')) pb[k] = v;
    return [String(r?.id ?? ''), r?.drawEss ?? null, pb] as const;
  }).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  let text = '';
  try { text = JSON.stringify(rows); } catch { text = String(rows.length); }
  return `${rows.length}:${textHash(text)}`;
}

/** What a scenario was gathered from (Wargame.ts keeps one per gather), compared by `staleReasons`. */
export interface Snapshot {
  /** When it was gathered (ms), and whether it is the plan on the map or an example as written. */
  at: number;
  source: 'map' | 'example';
  map: string;
  /** The settings that feed the scenario, each as JSON by its label ("H", "ground" ...). */
  settings: Record<string, string>;
  /** The Aprc's H, D Day, zone and limitations, as JSON ("" while it is off). */
  aprc: string;
  /** The Ground Guide was on (its approaches were read). */
  guide: boolean;
  /** The plan check Gather read, compared by identity (a new Check my plan is a new object). */
  check: unknown;
}

/**
 * Why a gathered scenario no longer matches the map and the settings, in words; [] while it still does. An example
 * as written takes only the dataset from the settings, and no plan check.
 */
export function staleReasons(was: Snapshot | null, now: Omit<Snapshot, 'at' | 'source'> | null): string[] {
  if (!was || !now) return [];
  const out: string[] = [];
  if (was.map !== now.map) out.push('symbols on the map were added, moved, edited or removed');
  const keys = was.source === 'example' ? ['dataset'] : [...new Set([...Object.keys(was.settings), ...Object.keys(now.settings)])];
  const changed = keys.filter((k) => was.settings[k] !== now.settings[k]);
  if (changed.length) out.push(`settings changed: ${changed.join(', ')}`);
  if (was.source === 'map') {
    if (was.aprc !== now.aprc) out.push("the Aprc's H, D Day, zone or limitations changed");
    if (was.guide !== now.guide) out.push(`the Ground Guide was turned ${now.guide ? 'on' : 'off'} (the En approaches come from it)`);
    if (was.check !== now.check) out.push('Check my plan was run again');
  }
  return out;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** One line of the readback before Run: what the run takes, and where it came from or why it is flagged. */
export interface PreflightRow { k: string; v: string; note?: string; warn?: boolean }

/**
 * The readback before Run (4 Dec 2026): the clock (H, the date or the month taken, the zone, the window), the ground
 * and visibility taken, the datasets with their versions, the gates of each course ("Not checked" kept apart from
 * "passed"), the En options with their priors, the runs and seed, and the user's own figures. `sources` names where H,
 * D Day and the zone came from ("the Aprc's", "your setting", "the default"). Pure: the board prints it as it is.
 */
export function preflightRows(sc: Scenario | null, o: {
  info?: Info | null; match?: DataMatch | null; runs: 'auto' | number; maxRuns: number; seed: number;
  sources?: Partial<Record<'h' | 'dDay' | 'zone' | 'ground' | 'visibility' | 'window', string>>; example?: boolean;
}): PreflightRow[] {
  if (!sc) return [];
  const rows: PreflightRow[] = [];
  const src = o.sources ?? {};
  const c = sc.clock;
  const off = c.utcOffsetH;
  rows.push({ k: 'H', v: `${c.hLocal} local (UTC${off >= 0 ? '+' : ''}${off})`, note: [src.h && `H ${src.h}`, src.zone && `zone ${src.zone}`].filter(Boolean).join('; ') || undefined,
    warn: src.h === 'the default' });
  if (c.dDay) rows.push({ k: 'D Day', v: c.dDay, note: src.dDay });
  else rows.push({ k: 'D Day', v: c.month ? `None: the month is taken as ${MONTH_NAMES[c.month - 1] ?? c.month}` : 'None, and no month', warn: true,
    note: "light, moon and the month's odds are read for the month, not a date" });
  const lc = (h: number) => localClock(h, c.hLocal);
  rows.push({ k: 'Window', v: `${hClock(c.fromH)} to ${hClock(c.toH)}${lc(c.fromH) && lc(c.toH) ? ` (${lc(c.fromH)} to ${lc(c.toH)})` : ''}`, note: src.window });
  const g = sc.conditions;
  const ground = g.ground === 'odds'
    ? (g.pWet != null ? `Odds: wet in ${Math.round(g.pWet * 100)} % of the runs` : "Odds: the month's share of wet-ground days (rain grid)")
    : g.ground === 'wet' ? 'Wet in every run' : 'Dry in every run';
  rows.push({ k: 'Ground', v: ground, note: src.ground, warn: src.ground === 'the default' && g.ground !== 'odds' });
  const vis = g.visibility === 'odds' ? "Odds: the month's clear, haze and fog days (GSOD)" : g.visibility === 'clear' ? 'Clear in every run' : g.visibility === 'haze' ? 'Haze in every run' : 'Fog in every run';
  rows.push({ k: 'Visibility', v: vis, note: src.visibility });
  // the datasets and the versions the service holds of them
  const d = sc.data;
  const b = o.info?.data?.bundles?.[d.bundle];
  const ob = d.orbat ? o.info?.data?.orbats?.[d.orbat] : undefined;
  const dc = d.doctrine ? o.info?.data?.doctrine?.[d.doctrine] : undefined;
  const parts = [
    `bundle "${d.bundle}"${b ? ` built ${String(b.built).slice(0, 10)}` : ''}`,
    d.orbat ? `ORBAT "${d.orbat}"${ob ? ` v${ob.version}` : ''}` : 'no ORBAT',
    d.doctrine ? `doctrine "${d.doctrine}"${dc ? ` (${Object.keys(dc.files ?? {}).length} files)` : ''}` : 'no doctrine set',
  ];
  const m = o.match;
  rows.push({ k: 'Data', v: parts.join(', '),
    note: !o.info ? 'the service has not answered: versions not read' : !m ? "not checked against PAMS8's copies" : m.state === 'match' ? "the same as PAMS8's copies" : m.lines.join(' '),
    warn: !o.info || !m || m.state !== 'match' });
  // the gates of each course: "Not checked" is never "passed"
  for (const k of sc.courses ?? []) {
    const t: Record<string, number> = { pass: 0, warn: 0, fail: 0, unchecked: 0 };
    for (const gt of k.gates ?? []) t[gt.st in t ? gt.st : 'unchecked']++;
    const judged = t.pass + t.warn + t.fail;
    const v = !judged
      ? 'Not checked: no gate judged it (no plan check). Not ranked in Compare unless you ask.'
      : `${t.fail ? `${t.fail} fail, ` : ''}${t.warn} warn, ${t.pass} pass${t.unchecked ? `, ${t.unchecked} not checked` : ''}`;
    rows.push({ k: `Gates ${k.id}`, v, note: k.label, warn: !judged || t.fail > 0 });
  }
  // the En options and their priors: none given = shared equally
  const opts = sc.enOptions ?? [];
  if (!opts.length) rows.push({ k: 'En options', v: 'None', warn: true });
  else {
    const has = (x: { prior?: number | null }) => x.prior != null && Number.isFinite(x.prior);
    const given = opts.filter(has);
    const rest = Math.max(0, 1 - given.reduce((a, x) => a + (x.prior as number), 0));
    const share = opts.length - given.length ? rest / (opts.length - given.length) : 0;
    rows.push({ k: 'En options', v: opts.map((x) => `${x.label} ${Math.round((has(x) ? (x.prior as number) : share) * 100)} %`).join('; '),
      note: given.length === opts.length ? 'priors as given' : given.length ? 'options with no prior share what is left' : 'no priors given: shared equally' });
  }
  rows.push({ k: 'Runs', v: o.runs === 'auto' ? `Auto: until steady, at most ${count(o.maxRuns)}` : o.runs === 1 ? '1 (book rates)' : `${count(o.runs)}`, note: `seed ${o.seed}` });
  if (sc.inputs?.length) rows.push({ k: 'Your figures', v: sc.inputs.map((i) => `${i.path} = ${i.value}`).join('; ') });
  if (sc.bridges?.length) rows.push({ k: 'Bridge classes', v: sc.bridges.map((x) => `${x.label ?? x.id} Cl ${x.class}`).join('; ') });
  if (o.example) rows.push({ k: 'Scenario', v: 'An example as written (its clock and conditions are its own)' });
  return rows;
}

/** 4 Dec 2026: a compared course's standing: failed, not checked (kept apart, or ranked because asked), or ranked. */
export function compareStanding(k: { failed: boolean; unchecked?: boolean; ranked?: boolean }): 'failed' | 'unchecked' | 'unchecked-ranked' | 'ranked' {
  if (k.failed) return 'failed';
  if (k.unchecked) return k.ranked ? 'unchecked-ranked' : 'unchecked';
  return 'ranked';
}
