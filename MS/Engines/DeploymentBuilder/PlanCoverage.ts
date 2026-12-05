/**
 * PlanCoverage.ts
 *
 * The coverage contract for every ground, sight and route read the Plan Builder judges (review of 4 Dec 2026: checks
 * passed on the known part of a route or a view only). Pure: no DOM, no I/O.
 *
 * A read samples many points; some come back with no data (outside the terrain bundle, beyond the boundary it is clipped
 * to, or tiles still loading). The rule:
 *   - a FAIL stands: the part not read can only add to what was found (its reason says how much was read);
 *   - a WARN stands, with the share read said;
 *   - a PASS stands only when the part not read could not overturn it (`canOverturn` false: worked out by the caller at
 *     the worst case, every unread sample against it). Otherwise it is "not checked": how much was read, that nothing
 *     was wrong on it, and that the rest must be read or checked on the ground. Never a green row on part of the ground.
 */

import type { Check, CheckEvidence } from './PlanSolve';

/** The row's evidence with the read's coverage set (and a rule / a check on the ground added when given). */
function withCover(c: Check, cover: ReadCover, add?: { rule?: CheckEvidence['rule'][number]; verify?: string }): CheckEvidence {
  const ev = c.ev ?? { data: [], rule: [] };
  return {
    ...ev,
    cover: { read: cover.read, of: cover.of },
    rule: add?.rule ? [...ev.rule, add.rule] : ev.rule,
    ...(add?.verify && { verify: [...(ev.verify ?? []), add.verify] }),
  };
}

/** How many samples a read took and how many had data. */
export interface ReadCover {
  /** Samples with data. */
  read: number;
  /** Samples taken. */
  of: number;
  /** What was read, for the words ("the axis", "the sight lines to the Obj"). */
  what: string;
}

/** The share read as a whole percent ("<1" below half a percent, "99" never rounded up to a full read). */
export function coverPct(c: ReadCover): string {
  if (c.of <= 0) return '0';
  const f = c.read / c.of;
  if (f > 0 && f < 0.005) return '<1';
  return String(c.read < c.of ? Math.min(99, Math.round(f * 100)) : 100);
}

/** "62 % of the axis read" */
export function coverWord(c: ReadCover): string {
  return `${coverPct(c)} % of ${c.what} read`;
}

/** True when every sample had data (or nothing was sampled). */
export function fullyRead(c: ReadCover): boolean {
  return c.read >= c.of;
}

/**
 * The check as the coverage allows it (see the file head). `canOverturn` defaults to true: any unread sample could
 * change a pass (a NO-GO strip, an observer) unless the caller showed the worst case still passes.
 */
export function gateByCover(c: Check, cover: ReadCover, canOverturn = true): Check {
  if (cover.of <= 0) return c;
  if (fullyRead(cover)) return c.ev ? { ...c, ev: withCover(c, cover) } : c;
  const said = coverWord(cover);
  if (c.st === 'pass') {
    if (!canOverturn) return { ...c, reason: `${c.reason} (${said}; the rest could not change it)`, ev: withCover(c, cover, { rule: { t: 'A pass on part of the read stands when the part not read, taken at its worst, could not change it', ref: 'coverage rule (PlanCoverage)', b: 'M' } }) };
    return {
      ...c,
      ev: withCover(c, cover, { rule: { t: 'A pass needs every sample read: the part not read could hold what this check looks for', ref: 'coverage rule (PlanCoverage)', b: 'M' }, verify: `The ${100 - Math.round((100 * cover.read) / cover.of)} % of ${cover.what} not read: load it, or look at it on the ground` }),
      st: 'unchecked',
      reason: `not checked in full: ${said}, ${c.reason} on that part; the rest has no ground data (not loaded, or outside the terrain data): read it again or check it on the ground`,
      detail: {
        head: `Not checked in full: ${said}`,
        why: 'The part not read could hold what this check looks for, so the part read cannot pass it.',
        fix: ['Pan or zoom so the ground loads and check again', 'Outside the terrain data: recce it on the ground'],
        ...(c.detail?.items && { items: c.detail.items }),
      },
    };
  }
  if (c.st === 'unchecked') return c.ev ? { ...c, ev: withCover(c, cover) } : c;
  return { ...c, reason: `${c.reason} (${said})`, ...(c.ev && { ev: withCover(c, cover) }) };
}

/**
 * A time worked out on the straight line (Reserve reach): the straight line is the shortest the move can be, so a WARN on
 * it stands, but a PASS is a screen only: the route on the ground is longer and not timed by this row. Shown as
 * "Screen", never "Pass", with the route time named as not checked (review of 4 Dec 2026).
 */
/** The word a time on the straight line only carries in place of Pass (not "Screen": in the Army a screen is a security
 *  element; the user, 5 Dec 2026, asked for terms that cannot be read two ways). */
export const STRAIGHT_WORD = 'Straight line';

export function straightLineScreen(c: Check): Check {
  if (c.st !== 'pass') return c;
  const ev = c.ev ?? { data: [], rule: [] };
  return {
    ...c,
    word: STRAIGHT_WORD,
    ev: {
      ...ev,
      rule: [...ev.rule, { t: 'A time on the straight line only is never a pass: the route is longer', ref: 'Plan Builder rule (PlanCoverage)', b: 'M' }],
      assumed: [...(ev.assumed ?? []), 'The straight line (the route on the ground is longer and not timed here)'],
      verify: [...(ev.verify ?? []), 'Walk or drive the route and time it'],
    },
    reason: `${c.reason}; on the straight line only: the route and the going on it are not timed here (Moves in time times the moves on the terrain; else walk or drive the routes and time them)`,
  };
}

/** A check as the ranking reads it: its name and state. */
type RankCheck = { name: string; st: string };
/** A layout fitted at a spot, as the ranking reads it: its plan rows and its posns' checks. */
type RankFitted = { res?: { rows?: RankCheck[]; slots?: { checks?: RankCheck[] }[] } | null };

/**
 * Possible fails (5 Dec 2026, the user: Auto must not reward checks not done, in any family). For each layout fitted at
 * one spot, the checks it could not read (not checked) that another layout fitted at the same spot failed: the ground,
 * the En and the En approaches are the same, so that fail is the best evidence of what the unread check would give here.
 * Auto counts them with the known fails (PlanFit.rankFits): without them a layout whose checks could not run (no approach
 * read, so its moves not timed) ranked above the layouts that were read and failed. A check no layout failed here stays
 * a check not done, ranked with the warns. Each name once (a posn check unread on two posns is one name), and a name the
 * layout already fails somewhere is not counted again; how many fails it stands for is possibleFailWeights.
 */
export function possibleFails(list: RankFitted[]): string[][] {
  return possibleFailWeights(list).map((m) => [...m.keys()]);
}

const checksOf = (x: RankFitted): RankCheck[] => [...(x.res?.rows ?? []), ...(x.res?.slots ?? []).flatMap((s) => s.checks ?? [])];

/**
 * Each possible fail with how many fails it stands for: as many as the layout that failed it least often failed it here.
 * A known fail counts once per check, so where a read layout fails one name twice (the plan's Moves in time and the
 * reserve's own, one set of moves seen twice) the unread layout's single "not checked" row stands for both: counted once
 * it ranked the unread layout a fail ahead on that name alone (the Poonch, 5 Dec 2026). The least often, not the most:
 * a possible fail is a likely fail, never more than the mildest evidence at the spot.
 */
export function possibleFailWeights(list: RankFitted[]): Map<string, number>[] {
  const all = list.map(checksOf);
  const fails = all.map((cs) => {
    const m = new Map<string, number>();
    for (const c of cs) if (c.st === 'fail') m.set(c.name, (m.get(c.name) ?? 0) + 1);
    return m;
  });
  return all.map((cs, i) => {
    const out = new Map<string, number>();
    for (const c of cs) {
      if (c.st !== 'unchecked' || fails[i].has(c.name) || out.has(c.name)) continue;
      const by = fails.filter((f, j) => j !== i && f.has(c.name)).map((f) => f.get(c.name) ?? 0);
      if (by.length) out.set(c.name, Math.min(...by));
    }
    return out;
  });
}

/** The fails a layout's possible fails stand for, all together (possibleFailWeights). */
export const possibleWeight = (m: Map<string, number>): number => [...m.values()].reduce((s, v) => s + v, 0);
