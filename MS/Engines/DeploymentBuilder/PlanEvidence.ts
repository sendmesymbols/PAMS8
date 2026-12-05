/**
 * PlanEvidence.ts
 *
 * The Evidence view's reading of the checks (review of 4 Dec 2026, items 3 and 4; the user's picks of
 * verdict-explain-options.html: B Two columns in a tab of its own, Compare D1 with D2 as a toggle, On map on the row and
 * the cell, the words Data / Rule / Assumed / Check on Gr / Fix). Pure: no DOM, no I/O.
 *
 *   - `evidenceOf`: a check as Data / Rule / Assumed / Check on Gr / Fix. A row not yet taken apart (no `ev`) keeps its
 *     one-line reason under Data and says so under Rule: never a rule made up for it.
 *   - `docRule`: a rule line from a PlanDoctrine figure, with its book and page (refs) or its path, and its basis.
 *   - `rankWhy`: why each layout of a Compare sits where it does (the keys of PlanFit.rankFits, in its order).
 *   - `fittedAgainst`: what a fit was laid against (ground, En, threat, the checks not done).
 *   - `differs`: the checks two layouts disagree on.
 */

import type { Check, CheckState, EvAt, EvRule } from './PlanSolve';
import { offItsGround, type DoctrineSet, type OffGround, type Recipe } from './PlanRecipes';
import { possibleFailWeights, possibleWeight, STRAIGHT_WORD } from './PlanCoverage';

/** What each basis letter means (PlanDoctrine `basis`, the site finders' R / U / S, the terrain rules T). */
export const BASIS_WORD: Record<string, string> = {
  D: 'doctrine book', R: 'Pakistani book', U: 'US doctrine', S: 'civil standard', T: 'terrain rules (rules.json)',
  M: 'method, not a military rule', E: 'decision, no book figure', O: 'old code',
};

/** A check laid out for the Evidence view. */
export interface Evidence {
  data: string[];
  cover: { read: number; of: number } | null;
  src: string | null;
  rule: EvRule[];
  assumed: string[];
  verify: string[];
  fix: string[];
  at: EvAt | null;
  /** False when the row has no `ev` yet: its reason stands under Data. */
  split: boolean;
}

export function evidenceOf(c: Check): Evidence {
  const ev = c.ev;
  const fix = c.st === 'pass' ? [] : [...(c.detail?.fix ?? [])];
  if (!ev) return { data: [c.reason], cover: null, src: null, rule: [], assumed: [], verify: [], fix, at: null, split: false };
  return {
    data: ev.data.length ? [...ev.data] : [c.reason],
    cover: ev.cover ?? null,
    src: ev.src ?? null,
    rule: [...ev.rule],
    assumed: [...(ev.assumed ?? [])],
    verify: [...(ev.verify ?? [])],
    fix,
    at: ev.at ?? null,
    split: true,
  };
}

/** The share read, as the row shows it ("88 % read"; never 100 for a part). */
export function coverText(c: { read: number; of: number }): string {
  if (c.of <= 0) return '0 % read';
  const f = c.read / c.of;
  return `${c.read >= c.of ? 100 : f > 0 && f < 0.005 ? '<1' : Math.min(99, Math.round(f * 100))} % read`;
}

/** A rule line from a PlanDoctrine figure: the figure's book and page when it has refs, else its path; its basis. */
export function docRule(doc: DoctrineSet | null | undefined, path: string, t: string): EvRule {
  let node: any = doc?.plan;
  for (const k of path.split('.')) node = node && typeof node === 'object' ? node[k] : undefined;
  const leaf = node && typeof node === 'object' && !Array.isArray(node) ? node : null;
  const r = leaf?.refs?.[0];
  const ref = r?.book ? `${r.book}${r.page ? ` p ${r.page}` : ''} (PlanDoctrine ${path})` : `PlanDoctrine ${path}`;
  return { t, ref, ...(leaf?.basis && { b: String(leaf.basis) }) };
}

/** The Evidence as text lines (Copy as Text from the Evidence view). */
export function evidenceLines(c: Check, indent = '      '): string[] {
  const e = evidenceOf(c);
  const L: string[] = [];
  const pad = (k: string) => `${indent}${k.padEnd(12)} `;
  L.push(`${pad('Data:')}${e.data.join('; ')}${e.cover ? ` (${coverText(e.cover)})` : ''}`);
  if (e.src) L.push(`${indent}${''.padEnd(13)}${e.src}`);
  if (e.rule.length) e.rule.forEach((r, i) => L.push(`${i ? `${indent}${''.padEnd(13)}` : pad('Rule:')}${r.t}${r.ref ? ` (${r.ref}${r.b ? `; ${r.b} = ${BASIS_WORD[r.b] ?? r.b}` : ''})` : ''}`));
  else L.push(`${pad('Rule:')}not laid out yet (the reason above holds it)`);
  if (e.assumed.length) L.push(`${pad('Assumed:')}${e.assumed.join('; ')}`);
  if (e.verify.length) L.push(`${pad('Check on Gr:')}${e.verify.join('; ')}`);
  if (e.fix.length) L.push(`${pad('Fix:')}${e.fix.join('; ')}`);
  return L;
}

// ── Compare ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Ranked = { fit: { fails: number; warns: number; score: number; unchecked?: number; screens?: number }; recipe?: Recipe; res?: { rows: Check[]; slots?: { checks?: Check[] }[] } };

const names = (x: Ranked, st: CheckState): string[] => (x.res?.rows ?? []).filter((r) => r.st === st).map((r) => r.name);
/** Checks with no verdict (not done, or a straight-line screen): the same count as PlanFit.openOf. */
const open = (x: Ranked) => (x.fit.unchecked ?? 0) + (x.fit.screens ?? 0);
const openNames = (x: Ranked): string[] => (x.res?.rows ?? []).filter((r) => r.st === 'unchecked' || (r.st === 'pass' && r.word === STRAIGHT_WORD)).map((r) => r.name);
/** Warns and checks with no verdict together: what is not known to pass. */
const notKnown = (x: Ranked) => x.fit.warns + open(x);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const isFrontal = (x: Ranked) => x.recipe?.task === 'attack' && x.recipe.layout === 'frontal';
const isAttack = (x: Ranked) => x.recipe?.task === 'attack';
const coyDef = (x: Ranked, lay: string) => x.recipe?.task === 'defence' && x.recipe.echelon === '15' && x.recipe.layout === lay;

/** The names in `b`'s list not in `a`'s (the checks that make the difference), else all of `b`'s. */
function extra(a: string[], b: string[]): string[] {
  const d = b.filter((n) => !a.includes(n));
  return d.length ? d : b;
}

/** The first key of PlanFit.rankFits that puts `up` above `lo`, in rankFits' order. */
type Key = { k: 'off'; why: OffGround } | { k: 'three-up' } | { k: 'fails'; n: number; names: string[]; possible: string[]; possibleN: number } | { k: 'known'; n: number; names: string[] } | { k: 'warns' | 'open'; n: number; names: string[] } | { k: 'frontal' } | { k: 'index'; up: number; lo: number; attack: boolean } | { k: 'order' };
/**
 * `all`: the layouts fitted together at the spot (Auto's list): a check `lo` or `up` could not read is a possible fail
 * when another of them failed it (PlanCoverage.possibleFails), as rankFits counts it; without it, the two alone.
 */
export function rankKey(up: Ranked, lo: Ranked, all?: Ranked[]): Key {
  const list = all && all.includes(up) && all.includes(lo) ? all : [up, lo];
  const pf = possibleFailWeights(list);
  const wUp = pf[list.indexOf(up)], wLo = pf[list.indexOf(lo)];
  const pfUp = [...wUp.keys()], pfLo = [...wLo.keys()];
  const bad = (x: Ranked, w: Map<string, number>) => x.fit.fails + possibleWeight(w);
  // a layout whose own ground is not shown here (PlanRecipes.offItsGround) goes after every other, whatever its counts
  const offLo = offItsGround(lo.recipe, lo.res?.rows);
  if (offLo && !offItsGround(up.recipe, up.res?.rows)) return { k: 'off', why: offLo };
  // the Coy defence's rule moves three up after two up even when two up has more warns or a lower index
  if (coyDef(up, 'two-up') && coyDef(lo, 'three-up') && up.recipe?.family === lo.recipe?.family && bad(up, wUp) <= bad(lo, wLo)
    && (notKnown(up) > notKnown(lo) || (notKnown(up) === notKnown(lo) && (open(up) > open(lo) || (open(up) === open(lo) && up.fit.score < lo.fit.score))))) return { k: 'three-up' };
  // fails and possible fails together, then the fewer known fails (an unread check may yet pass)
  if (bad(lo, wLo) > bad(up, wUp)) {
    const possible = pfLo.filter((n) => !pfUp.includes(n));
    return { k: 'fails', n: bad(lo, wLo) - bad(up, wUp), names: extra(names(up, 'fail'), names(lo, 'fail')), possible, possibleN: possible.reduce((t, n) => t + (wLo.get(n) ?? 0), 0) };
  }
  if (lo.fit.fails > up.fit.fails) return { k: 'known', n: lo.fit.fails - up.fit.fails, names: extra(names(up, 'fail'), names(lo, 'fail')) };
  if (isAttack(up) && isAttack(lo)) {
    if (isFrontal(lo) && !isFrontal(up)) return { k: 'frontal' };
  } else {
    // PlanFit.compareFitKeys: warns and checks with no verdict together, then the more of them read
    if (notKnown(lo) > notKnown(up)) return { k: 'warns', n: notKnown(lo) - notKnown(up), names: extra([...names(up, 'warn'), ...openNames(up)], [...names(lo, 'warn'), ...openNames(lo)]) };
    if (open(lo) > open(up)) return { k: 'open', n: open(lo) - open(up), names: extra(openNames(up), openNames(lo)) };
  }
  if (lo.fit.score < up.fit.score) return { k: 'index', up: Math.round(up.fit.score), lo: Math.round(lo.fit.score), attack: isAttack(up) && isAttack(lo) };
  return { k: 'order' };
}
const OPEN = 'a known warn ranks before a check not done, which may hide worse';
const POSSIBLE = 'a check it could not read that another layout failed here counts as a possible fail';
const KNOWN = 'a known fail ranks after a possible one, which may yet pass';
/** "1 fail more (Fields of fire); possible fails: Moves in time (...)": the known fails and the unread ones another failed. */
const failWords = (k: { n: number; names: string[]; possible: string[]; possibleN: number }, more: string, whose = 'possible'): string => {
  const known = k.names.length && k.n > k.possibleN ? listed(k.names) : '';
  return `${plural(k.n, k.possible.length ? 'fail or possible fail' : 'fail')} ${more}${known}${k.possible.length ? `; ${whose}: ${k.possible.join(', ')} (${POSSIBLE})` : ''}`;
};
const THREE_UP = 'three up ranks after two up unless the frontage is overextended (IC s74 para 11 p 391)';
const FRONTAL = 'frontal ranks after a feasible flank (the user\'s rule, 14 Nov 2026)';
const OFF: Record<OffGround, string> = {
  ditch: 'laid along an AT ditch the terrain data cannot show: Auto ranks it after the others (choose it by hand where the ditch runs)',
  canal: 'a canal layout whose Canal row fails (no canal at the click, or the water runs toward the threat): Auto ranks it after the others',
  'all-round': 'all round where the approaches read do not show the En coming from more than one side: the layout for open flanks with no friendly troops near (IBB S54 para 8 b p 289), so Auto ranks it after the layouts that face the front (choose it by hand where the flanks are open)',
};
const listed = (ns: string[]) => (ns.length ? ` (${ns.join(', ')})` : '');

/** Why `lo` ranks below `up`, said of `lo`. */
export function belowWhy(up: Ranked, lo: Ranked, all?: Ranked[]): string {
  const k = rankKey(up, lo, all);
  switch (k.k) {
    case 'off': return OFF[k.why];
    case 'three-up': return THREE_UP;
    case 'fails': return failWords(k, 'more');
    case 'known': return `as many fails and possible fails, ${k.n} more of them known${listed(k.names)}: ${KNOWN}`;
    case 'warns': return `the same fails, ${k.n} more ${k.n === 1 ? 'warn or check' : 'warns or checks'} not known to pass${listed(k.names)}`;
    case 'open': return `as many warns and checks not known to pass, ${k.n} more of them not done${listed(k.names)}: ${OPEN}`;
    case 'frontal': return FRONTAL;
    case 'index': return `${k.attack ? 'the same fails' : 'the same fails, warns and checks not done'}, a lower Fit index (${k.lo} against ${k.up}${k.attack ? ': the weighed factors' : ''})`;
    default: return 'the same fails, warns and Fit index: the family\'s order';
  }
}

/** Why `up` leads `lo`, said of `up` (the first place). */
export function aheadWhy(up: Ranked, lo: Ranked, all?: Ranked[]): string {
  const k = rankKey(up, lo, all);
  switch (k.k) {
    case 'off': return `the next is ${OFF[k.why]}`;
    case 'three-up': return `two up before three up: ${THREE_UP}`;
    case 'fails': return failWords(k, 'fewer than the next', 'the next\'s possible fails');
    case 'known': return `level with the next on fails and possible fails, ${k.n} fewer of them known${listed(k.names)}: ${KNOWN}`;
    case 'warns': return `no more fails than the next, ${k.n} fewer ${k.n === 1 ? 'warn or check' : 'warns or checks'} not known to pass${listed(k.names)}`;
    case 'open': return `level with the next on fails, warns and checks not done together, ${k.n} more of them read${listed(k.names)}: ${OPEN}`;
    case 'frontal': return `a feasible flank: ${FRONTAL}`;
    case 'index': return `level with the next on ${k.attack ? 'fails' : 'fails, warns and checks not done'}, a higher Fit index (${k.up} against ${k.lo})`;
    default: return 'level with the next on everything: the family\'s order';
  }
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** One line a layout: its place, its counts and why it sits there (the first against the second, the rest against the one above). */
export function rankWhy(ranked: Ranked[]): { place: string; counts: string; why: string }[] {
  const pf = possibleFailWeights(ranked).map(possibleWeight);
  return ranked.map((x, i) => ({
    place: ordinal(i + 1),
    counts: `${plural(x.fit.fails, 'fail')}${pf[i] ? ` (+${pf[i]} possible)` : ''}, ${plural(x.fit.warns, 'warn')}${open(x) ? `, ${open(x)} not checked` : ''}`,
    why: i === 0 ? (ranked[1] ? aheadWhy(x, ranked[1], ranked) : 'the only layout fitted') : belowWhy(ranked[i - 1], x, ranked),
  }));
}

/** What a fit was laid against, for Compare's Assumed row and the Evidence view's head. */
export function fittedAgainst(
  f: { terrain?: { kind: string; source: string; why?: string } | null; enemy?: { echelon: string; type: string; source: string } | null; fit: { from: unknown; fromAssumed: boolean; fromAssumedM?: number; pending: boolean }; res?: { rows: Check[] } },
  label: { terrain: (k: string) => string; echelon: (e: string) => string; enemyType: (t: string) => string },
): string[] {
  const L: string[] = [];
  const t = f.terrain;
  if (t) {
    const how: Record<string, string> = { user: 'set by hand', auto: 'read here', symbols: 'read from the symbols', plan: 'from the plan', assumed: 'assumed' };
    L.push(`Gr ${label.terrain(t.kind)} ${how[t.source] ?? t.source}${t.source === 'assumed' && t.why ? ` (${t.why})` : ''}`);
  } else L.push('Gr not read (no terrain data): ground checks not done');
  const e = f.enemy;
  if (e) {
    const how: Record<string, string> = { user: 'set by hand', default: 'Auto: one level up (doctrine)', symbols: 'from the En symbols', plan: 'from the plan' };
    L.push(`En ${label.echelon(e.echelon)} ${label.enemyType(e.type)}, ${how[e.source] ?? e.source}`);
  }
  if (!f.fit.from) L.push('No En marked: faces the plan\'s own front');
  else if (f.fit.fromAssumed) L.push(`En start ${f.fit.fromAssumedM ? `${+(f.fit.fromAssumedM / 1000).toFixed(1)} km in front of Own FDL` : 'in front of Own FDL'} (your figure: no En marked)`);
  else L.push('En start where the En is marked');
  const grey = (f.res?.rows ?? []).filter((r) => r.st === 'unchecked').length;
  if (grey) L.push(`${grey} check${grey === 1 ? '' : 's'} not done`);
  if (f.fit.pending) L.push('Some ground still loading');
  return L;
}

/** The checks two layouts disagree on (a's order, then b's own), with each side's row or null. */
export function differs(a: Check[], b: Check[]): { name: string; a: Check | null; b: Check | null }[] {
  const seen = new Set<string>();
  const out: { name: string; a: Check | null; b: Check | null }[] = [];
  for (const n of [...a.map((r) => r.name), ...b.map((r) => r.name)]) {
    if (seen.has(n)) continue;
    seen.add(n);
    const x = a.find((r) => r.name === n) ?? null, y = b.find((r) => r.name === n) ?? null;
    if ((x?.st ?? null) !== (y?.st ?? null) || (x?.word ?? null) !== (y?.word ?? null)) out.push({ name: n, a: x, b: y });
  }
  return out;
}
