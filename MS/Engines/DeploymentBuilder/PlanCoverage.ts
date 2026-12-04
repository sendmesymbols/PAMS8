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

import type { Check } from './PlanSolve';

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
  if (fullyRead(cover) || cover.of <= 0) return c;
  const said = coverWord(cover);
  if (c.st === 'pass') {
    if (!canOverturn) return { ...c, reason: `${c.reason} (${said}; the rest could not change it)` };
    return {
      ...c,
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
  if (c.st === 'unchecked') return c;
  return { ...c, reason: `${c.reason} (${said})` };
}

/**
 * A time worked out on the straight line (Reserve reach): the straight line is the shortest the move can be, so a WARN on
 * it stands, but a PASS is a screen only: the route on the ground is longer and not timed by this row. Shown as
 * "Screen", never "Pass", with the route time named as not checked (review of 4 Dec 2026).
 */
export function straightLineScreen(c: Check): Check {
  if (c.st !== 'pass') return c;
  return {
    ...c,
    word: 'Screen',
    reason: `${c.reason}; a straight-line screen only: the route and the going on it are not timed here (Moves in time times the moves on the terrain; else walk or drive the routes and time them)`,
  };
}
