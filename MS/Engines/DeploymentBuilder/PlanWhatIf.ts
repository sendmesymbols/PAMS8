/**
 * PlanWhatIf.ts — PURE. Alternates, supplementary and counter-penetration posns on the ground, the routes to them on
 * foot, and the trigger table: who moves where when the enemy shells a posn, comes up a secondary approach or
 * penetrates on the main one, how long it takes, and whether that is before the enemy gets there
 * (PlanBuilder_Plan.md Phase 4). No ArcGIS, no DOM: the ground comes through PlanFit's `PlanGround`.
 *
 * Times: on foot over GO / SLOW-GO at the IPB rates (p 18, PlanDoctrine `moves`), a shelled move half as long again
 * (E); the enemy's lead tanks along the approach at the IPB vehicle rates. A route that would cross NO-GO on foot is
 * taken round it (a waypoint either side, up to `moves.detourMaxM` off the line); with none it is reported, never
 * drawn through. What the ground cannot answer (no sight data, ground still loading) stays "unchecked".
 */
import type { DoctrineSet, Recipe } from './PlanRecipes';
import { doctrineAt, resolveRange } from './PlanRecipes';
import type { Check, CheckDetail, CheckEvidence, CheckState, EvRule, XY } from './PlanSolve';
import { addNudges, mergeChecks, tallyChecks, toLocal, toWorld, type FitFrame, type FitLayoutInput, type FittedLayout, type PlanGround } from './PlanFit';
import { solveRecipe } from './PlanSolve';
import { enemyFupM, enemyKmh, enemyMover, enemyProfile, footKmh, type EnemySpec, type EnemyType, type TerrainKind } from './PlanContext';

export interface Route {
  /** Plan metres, start to end (the straight line, or with one waypoint round NO-GO). */
  pts: XY[];
  lengthM: number;
  /** Minutes on foot (and settling in). */
  min: number;
  /** Share of the route on SLOW-GO, %. */
  slowPct: number;
  /** Share of the route hidden from the enemy's start (null: not known). */
  coveredPct: number | null;
  detour: boolean;
  /** Moved in the unit's APCs (ORBAT), on tracked going at the vehicle rates. */
  mounted?: boolean;
  /** No way round NO-GO within the detour limit: the move is reported, not drawn. */
  blocked: boolean;
}

export interface Trigger {
  id: string;
  trigger: string;
  who: string;
  from: string;
  to: string;
  route: Route | null;
  /** Own move, minutes. */
  min: number | null;
  /**
   * The En lead element to the place, minutes from the En start (null: no approach known). Told beside: with an En
   * timeline the verdict races the move against `windowMin`; without one, against this.
   */
  enemyMin: number | null;
  st: CheckState;
  reason: string;
  /** Who keeps the ground under fire while the move is made. */
  coveredBy: string;
  /** A C Pen move in time but longer than a counter-attack wants (IBB S53 para 12 b p 279: within half an hour): those minutes. */
  overMin?: number;
  /**
   * The En attack timeline (PlanDoctrine moves.timeline; the user, 5 Dec 2026): the En event the move is ordered at and
   * the one it must be done by (readjustment E1 contact to E2 the En H, IBB p 316 para 24, p 307 para 6; C Pen E3 the
   * break-in to E4 Own forward Pls about to be overrun, IBB p 307 para 6, p 310 para 11 a).
   */
  orderedAt?: EnEventAt | null;
  dueBy?: EnEventAt | null;
  /** The minutes the move has, `dueBy` - `orderedAt`; null: no timeline on its approach (then `enemyMin` races it). */
  windowMin?: number | null;
}

/** An event of the En attack: E0 the En start, E1 contact, E2 the En H, E3 the break-in on Own FDL, E4 Own forward Pls about to be overrun. */
export type EnEvent = 'E0' | 'E1' | 'E2' | 'E3' | 'E4';
/** An event on one approach, minutes from the En start. */
export interface EnEventAt { ev: EnEvent; apch: string; min: number }
/**
 * The En attack on one approach, minutes from the En start (PlanDoctrine moves.timeline): `e1` contact, the En lead at
 * the En FUP distance (IBB p 201 inf, p 214 tanks) at the En approach rates, 0 when the En is marked inside it; `e2` the
 * En H, the quickest quick attack from contact (enemy.quickAttackMin, MIB p 89); `e3` the break-in on Own FDL, the
 * assault from the En FUP at the En pace (IC s114 para 35 k p 684; vehicles at the IPB rate, p 18); `e4` Own forward Pls
 * about to be overrun, the En H + the low end of `cpen.decisionH` (IBB S57 para 11 a p 310: the C Pen posn decided not later
 * than 1.5-2 h after the En H; taken as the time it is manned by, `moves.timeline.cpenDue`, E): the main approach only.
 */
export interface EnTimeline {
  apch: string; main: boolean; e1: number; e2: number; e3: number; e4: number | null;
  /** Where the approach meets Own FDL, plan metres: the Wargame times the same events there (needBy.fdl). */
  at?: XY;
}
/** The events in words. */
export const EVENT_NAME: Record<EnEvent, string> = { E0: 'the En start', E1: 'contact', E2: 'the En H', E3: 'the break-in on Own FDL', E4: 'Own forward Pls about to be overrun' };
/** An event in a few words: "E1 contact on A1 at 31 min". */
export const evWords = (e: EnEventAt) => `${e.ev} ${EVENT_NAME[e.ev]} on ${e.apch} at ${e.min} min`;

export interface SupPosn {
  /** The approach it faces. */
  apch: string;
  label: string;
  /** Plan metres. */
  centre: XY;
  w: number;
  h: number;
  /** Turned to face the approach, degrees clockwise from the plan's front. */
  turnDeg: number;
}

export interface WhatIfResult {
  triggers: Trigger[];
  sups: SupPosn[];
  /** C Pen posn astride the main approach behind the FDL, plan metres. */
  cpen: XY | null;
  /** Minutes for the enemy's lead tanks from his start to the FDL on the main approach. */
  enemyToFdlMin: number | null;
  /**
   * The same at the En pace against a well-prepared defence (IC s114 para 35 k p 684: no faster than 100 m in 4 min), told
   * beside the driving time (2 min per 100 m, the fastest IC gives); null for a mounted En or when not timed.
   */
  enemyToFdlPreparedMin?: number | null;
  /** The En start: where the En is marked (a point, the En front line or area), or the user's figure with nothing marked. */
  enemyStartAssumed: boolean;
  /** How far in front of Own FDL the start was put with nothing marked (m): planBuilder.threat.startKm, 10 km by default. */
  enemyStartAssumedM?: number | null;
  /**
   * When the threat marker lies nearer the FDL than his FUP (IBB p201 infantry 1000-1200 m, p214 tanks 2500-3000 m):
   * how far out it lies along the main approach and the FUP distance his times start from instead. Null otherwise.
   */
  enemyFromFup: { markerM: number; fupM: number } | null;
  /** His infantry pay the climb (mountains, MW p 81). */
  enemyClimbs: boolean;
  /** Who he is and how fast he comes (for the why and the fixes): his type, set by the user or the default, his rates. */
  /**
   * En type and rates: `go` / `slow` the En approach rates (km/h; `goSrc` the book: IC s113 para 20 c (1) p 664 for En
   * infantry in the plains, else IPB p 18 / the ground's), `assaultMin` the En infantry pace from the En FUP (min per
   * 100 m, IC s114 para 35 k p 684, the fastest: a day attack on favourable ground against a hasty defence; not for a
   * mounted En), `assaultPreparedMin` the pace against well-prepared defences (4), `fupM` how far out the En FUP is.
   */
  enemyInfo: { type: string; source: string; go: number; slow: number; goSrc?: string; tracked: boolean; assaultMin: number; assaultPreparedMin?: number; fupM: number } | null;
  /** The own moves: on foot at this rate (the ground's), or mounted (an APC unit). */
  ownGo: number;
  ownMounted: boolean;
  /** The figures the own times use, for the words: x under shelling (moves.underFireFactor, E), minutes to occupy a posn
   *  (cpen.settleMin, E), and the margin a move needs to pass (the En takes this many times the move, moves.margin, E). */
  underFire?: number;
  settleMin?: number;
  marginX?: number;
  /** What leads his move ("lead tanks", "leading infantry"), for the wording. */
  mover: string;
  /** The En attack on each approach that meets Own FDL (main first), minutes from the En start: E1 contact, E2 H, E3 break-in, E4 Own forward Pls about to be overrun. */
  timeline?: EnTimeline[];
  /** The En quick attack from contact to H (enemy.quickAttackMin): `lo`, the quickest, drives E2. */
  quickAttack?: { lo: number; hi: number; who: string } | null;
  /** Minutes from the En H to E4, Own forward Pls about to be overrun (the low end of cpen.decisionH, IBB S57 para 11 a p 310). */
  cpenDueMin?: number;
  /** cpen.decisionH, hours after the En H (IBB S57 para 11 a p 310: 1.5-2 h at Bn), for the wording. */
  cpenDecisionH?: [number, number];
}

const P = (x: number, y: number): XY => ({ x, y });
const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
const num = (doc: DoctrineSet, path: string, fb: number) => { const r = resolveRange(doc, doctrineAt(doc, path)); return r ? (r[0] + r[1]) / 2 : fb; };
/**
 * The En assault pace from the En FUP, minutes per 100 m (IC s114 para 35 k p 684, Foxland): 2, "in a day attack over
 * favourable ground and against hastily prepared defence", the fastest the book gives, drives (safety first); against
 * well-prepared defences "not faster than 100 metres in 4 minutes" (`prepared`), told beside.
 */
const enemyAssaultMin = (doc: DoctrineSet) => num(doc, 'moves.enemyAssaultMinPer100m', 2);
const enemyAssaultPreparedMin = (doc: DoctrineSet) => Number((doctrineAt(doc, 'moves.enemyAssaultMinPer100m') as { prepared?: number } | null)?.prepared) || 4;

/**
 * The En approach rates. En infantry in the plains (and on an obstacle there) by day march at the En's own 4.5 km/h (IC
 * s113 para 20 c (1) p 664, Foxland), faster than the IPB p 18 4 km/h: the faster drives the En's earliest arrival (safety
 * first), IPB beside; SLOW-GO stays IPB's. In the desert and the mountains the ground's rates stand (IC's figure is for the
 * plains); in the mountains the MW p 81 climb drives (30-60 min per 300 m; IC p 664 adds 1 h per 300 m of ascent and per
 * 450 m of descent: slower, told beside). En vehicles at the IPB rates.
 */
export function enemyRate(doc: DoctrineSet, type: EnemyType, kind: TerrainKind): { go: number; slow: number; goSrc: string } {
  const r = enemyKmh(doc, type, kind);
  if (enemyProfile(doc, type) !== 'dismounted') return { ...r, goSrc: 'IPB p 18' };
  const fox = num(doc, 'enemy.footKmhFoxland', 4.5);
  if ((kind === 'plains' || kind === 'obstacle') && fox > r.go) return { go: fox, slow: r.slow, goSrc: `IC s113 para 20 c (1) p 664, the En's own; IPB p 18 ${r.go} km/h beside` };
  return { ...r, goSrc: kind === 'mountain' ? 'MW p 81' : kind === 'desert' ? 'IBB p 18' : 'IPB p 18' };
}

/** A route on foot between two plan-metre points, round NO-GO when it must be. */
export function routeOnFoot(g: PlanGround, f: FitFrame, doc: DoctrineSet, a: XY, b: XY, from: XY | null, shelled = false, kind: TerrainKind = 'plains', mounted = false): Route {
  const foot = g.going(mounted ? 'tracked' : 'dismounted');
  // the ground's foot rates (IPB p 18 plains; IBB p 18 desert; MW p 81 mountains, + time per 300 m of climb)
  const { go, slow } = mounted ? { go: num(doc, 'moves.tankKmh.go', 24), slow: num(doc, 'moves.tankKmh.slow', 16) } : footKmh(doc, kind);
  const climbMin = !mounted && kind === 'mountain' ? num(doc, 'terrain.kinds.mountain.ascentMinPer300m', 45) / 300 : 0;
  // and per 600 m of descent (MW p 48, p 81 pdf 82, p 309); the En's times are left without it (his earliest arrival)
  const descMin = !mounted && kind === 'mountain' ? num(doc, 'terrain.kinds.mountain.descentMinPer600m', 45) / 600 : 0;
  const settle = num(doc, 'cpen.settleMin', 5);
  const detourMax = num(doc, 'moves.detourMaxM', 1500);
  /**
   * Walk a polyline: metres on GO and SLOW-GO, whether it crosses NO-GO, whether the ground was known. `found`: a way
   * the ground search found (findAvenue): its own points decide NO-GO; a sample between two of them that clips NO-GO
   * at a bend (a river bank, a cliff edge) counts as SLOW-GO, not as a crossing.
   */
  const walk = (pts: XY[], found = false) => {
    let goM = 0, slowM = 0, blocked = false, known = 0, n = 0, climbM = 0, descM = 0, lastE = NaN;
    if (found) for (const p of pts) { const w = toWorld(f, p); const c = g.cls(w.x, w.y); if (c !== null && foot.nogo.has(c)) blocked = true; }
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      const steps = Math.max(1, Math.ceil(L / 50));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const w = toWorld(f, P(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t));
        const c = g.cls(w.x, w.y);
        if (climbMin) { const e = g.elev(w.x, w.y); if (Number.isFinite(e)) { if (Number.isFinite(lastE)) { if (e > lastE) climbM += e - lastE; else descM += lastE - e; } lastE = e; } }
        n++;
        const d = L / steps;
        if (c === null) { goM += d; continue; }
        known++;
        if (foot.nogo.has(c)) { if (found) slowM += d; else blocked = true; }
        else if (foot.caution.has(c)) slowM += d;
        else goM += d;
      }
    }
    return { goM, slowM, blocked, known: n ? known / n : 0, climbM, descM };
  };
  const minutes = (w: { goM: number; slowM: number; climbM: number; descM: number }) => (((w.goM / 1000) / go + (w.slowM / 1000) / slow) * 60 + w.climbM * climbMin + w.descM * descMin) * (shelled ? num(doc, 'moves.underFireFactor', 1.5) : 1) + settle;
  let pts = [a, b];
  let w = walk(pts);
  let detour = false;
  if (w.blocked) {
    // one waypoint either side of the middle, further out each try; the shortest clear one wins
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
    let best: { pts: XY[]; w: ReturnType<typeof walk>; m: number } | null = null;
    for (const off of [300, 600, 1000, detourMax]) {
      if (off > detourMax) continue;
      for (const sgn of [1, -1]) {
        const c = [a, P(mx + nx * off * sgn, my + ny * off * sgn), b];
        const cw = walk(c);
        if (cw.blocked) continue;
        const m = minutes(cw);
        if (!best || m < best.m) best = { pts: c, w: cw, m };
      }
      if (best) break;
    }
    if (best) { pts = best.pts; w = best.w; detour = true; }
    // in broken ground (hills, nullahs) no short detour gets round: the least-cost way on the ground, as his approach
    // is found (findAvenue), kept when it starts and ends where the move does and is quicker than any detour
    const av = g.avenues?.(toWorld(f, a), toWorld(f, b), num(doc, 'moves.routeWidthM', 100), mounted ? 'tracked' : 'dismounted')?.[0]?.path;
    if (av && av.length >= 2) {
      const loc = av.map((p) => toLocal(f, p));
      const ends = Math.hypot(loc[0].x - a.x, loc[0].y - a.y) <= 150 && Math.hypot(loc[loc.length - 1].x - b.x, loc[loc.length - 1].y - b.y) <= 150;
      if (ends) {
        const way = [a, ...loc.slice(1, -1), b];
        const ww = walk(way, true);
        if (!ww.blocked && (w.blocked || minutes(ww) < minutes(w))) { pts = way; w = ww; detour = true; }
      }
    }
  }
  const lengthM = w.goM + w.slowM;
  // hidden from the enemy's start: an observer there, 3 m up, looking for men
  let coveredPct: number | null = null;
  if (from && g.sight) {
    let seen = 0, k = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      const steps = Math.max(1, Math.ceil(L / 200));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = toWorld(f, P(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t));
        const v = g.sight(from.x, from.y, 3, p.x, p.y, 1.7);
        if (v === null) continue;
        k++;
        if (v >= 0.5) seen++;
      }
    }
    coveredPct = k ? Math.round((100 * (k - seen)) / k) : null;
  }
  return { pts, lengthM, min: Math.round(minutes(w)), slowPct: lengthM ? Math.round((100 * w.slowM) / lengthM) : 0, coveredPct, detour, blocked: w.blocked, mounted };
}

/** Along an approach (world path from his start) to the point nearest a plan-metre place: ground metres and its index. */
export function runTo(f: FitFrame, path: XY[], to: XY): { m: number; i: number } {
  let best = Infinity, at = 0, bi = 0, run = 0;
  for (let i = 0; i < path.length; i++) {
    if (i) run += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) / f.k;
    const l = toLocal(f, path[i]);
    const d = Math.hypot(l.x - to.x, l.y - to.y);
    if (d < best) { best = d; at = run; bi = i; }
  }
  return { m: at, i: bi };
}

export interface EnemyTimeOpts {
  /** The ground: his infantry pay the climb on foot in the mountains (MW p 81), as the own moves do. */
  g?: PlanGround | null;
  /** Ground metres added before the path's start: the En start set back to the En FUP when the threat marker is nearer the FDL. */
  padM?: number;
  /**
   * Ground metres along the path (from its start, before `padM`) where the En FUP is: from there on En infantry go at
   * the En assault pace (moves.enemyAssaultMinPer100m, IC s114 p 684), not the approach rate. Unset: the approach rate
   * all the way. Read for a dismounted En only: no pace for a mounted assault is printed (the user, 23 Nov 2026).
   */
  fupAtM?: number;
  /** The En assault pace, minutes per 100 m, in place of the driving 2 (e.g. 4 against a well-prepared defence). */
  assaultMin?: number;
}

/**
 * The En leading element along an approach (world path from the En start) to a plan-metre place: minutes. En infantry
 * at the En approach rates (`enemyRate`: IC s113 p 664 4.5 km/h in the plains by day, else the ground's) to the En FUP,
 * then at the En assault pace (Foxland doctrine, IC s114 para 35 k p 684: 100 m in 2 min in a day attack over favourable
 * ground against a hastily prepared defence, the fastest, driving safety first; no faster than 100 m in 4 min against
 * well-prepared defences, `opts.assaultMin` to time that beside); En Mech / Armd at the IPB vehicle rates (p 18) all the
 * way (no mounted assault pace is printed); in the mountains En infantry also pay 30-60 min per 300 m of ascent (MW p 81),
 * the same figure the own moves pay (`routeOnFoot`).
 */
export function enemyMinutesTo(f: FitFrame, doc: DoctrineSet, path: XY[], goPct: number, to: XY, en: EnemySpec | null = null, kind: TerrainKind = 'plains', opts: EnemyTimeOpts = {}): number {
  if (path.length < 2) return NaN;
  const { m: bestAt, i: bestI } = runTo(f, path, to);
  const type = en?.type ?? 'mech';
  const { go, slow } = enemyRate(doc, type, kind);
  const share = Math.max(0, Math.min(100, goPct)) / 100;
  const pad = Math.max(0, opts.padM ?? 0), total = bestAt + pad;
  const dismounted = enemyProfile(doc, type) === 'dismounted';
  const fupAt = dismounted && opts.fupAtM !== undefined && Number.isFinite(opts.fupAtM) ? Math.max(0, opts.fupAtM + pad) : Infinity;
  const approach = Math.min(total, fupAt), assault = Math.max(0, total - fupAt);
  let min = (approach / 1000) * (share / go + (1 - share) / slow) * 60 + (assault / 100) * (opts.assaultMin ?? enemyAssaultMin(doc));
  // the climb along the En way to that point (as routeOnFoot measures the own moves)
  if (opts.g && kind === 'mountain' && enemyProfile(doc, type) === 'dismounted') min += (climbAlong(f, opts.g, path, bestI) * num(doc, 'terrain.kinds.mountain.ascentMinPer300m', 45)) / 300;
  return Math.round(min);
}

/** Metres climbed along a world path from its start to vertex `lastI`, sampled every 50 m (the mountains' climb, MW p 81). */
function climbAlong(f: FitFrame, g: PlanGround, path: XY[], lastI: number): number {
  let climb = 0, lastE = NaN;
  for (let i = 1; i <= lastI && i < path.length; i++) {
    const a = path[i - 1], b = path[i], k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / f.k / 50));
    for (let s = i === 1 ? 0 : 1; s <= k; s++) {
      const e = g.elev(a.x + ((b.x - a.x) * s) / k, a.y + ((b.y - a.y) * s) / k);
      if (!Number.isFinite(e)) continue;
      if (Number.isFinite(lastE) && e > lastE) climb += e - lastE;
      lastE = e;
    }
  }
  return climb;
}

/** The last vertex of a world path at or before `m` ground metres from its start. */
function indexAtRun(f: FitFrame, path: XY[], m: number): number {
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    run += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) / f.k;
    if (run > m) return i - 1;
  }
  return path.length - 1;
}

/**
 * The En quick attack from contact to H by the En force's echelon (PlanDoctrine enemy.quickAttackMin, MIB s12 para 31 c p
 * 89; IBB p 133 beside): an En Coy 30-60 min, a Bn 60-100 min, a Bde or Div at least a Bn's (no figure printed). The
 * quickest (`lo`) drives the En H: the shorter the time from contact to H, the harder for the Own moves (safety first).
 */
export function enemyQuickAttack(doc: DoctrineSet, en: EnemySpec | null): { lo: number; hi: number; who: string } {
  const ech = en?.echelon ?? '16';
  const key = ech === '15' ? '15' : '16';
  const r = resolveRange(doc, doctrineAt(doc, `enemy.quickAttackMin.${key}`)) ?? (key === '15' ? [30, 60] : [60, 100]);
  const who = ech === '15' ? 'a Coy attack' : ech === '16' ? 'a Bn attack' : `a ${ech === '18' ? 'Bde' : 'Div'} attack (no figure printed: at least a Bn's)`;
  return { lo: r[0], hi: r[1], who };
}

/**
 * The En attack on one approach as a timeline, minutes from the En start (PlanDoctrine moves.timeline; the user, 5 Dec
 * 2026). `at` is where the approach meets Own FDL (plan metres); `opts` the same as the En time to the FDL (`padM` when the
 * En is marked inside the En FUP distance: then contact is at once). E1 contact: the En lead at the En FUP distance
 * (enemyFupM: IBB p 201 inf 1000 m, p 214 tanks 2500 m; `moves.timeline.contactAt`, E) at the En approach rates
 * (`enemyRate`) and, on foot in the mountains, the climb (MW p 81). E2 the En H: E1 + the quickest quick attack
 * (`enemyQuickAttack`). E3 the break-in on Own FDL: E2 + the assault from the En FUP (the En time to Own FDL less E1: on
 * foot at the En pace, IC s114 para 35 k p 684; vehicles at the IPB rate). E4 Own forward Pls about to be overrun: E2 +
 * `cpenDueMin` (IBB S57 para 11 a p 310), never before E3; the main approach only. Null: a path too short to walk.
 */
export function enemyTimeline(f: FitFrame, doc: DoctrineSet, a: { id: string; main: boolean; path: XY[]; goPct: number }, at: XY, en: EnemySpec | null, kind: TerrainKind, opts: EnemyTimeOpts, cpenDueMin: number): EnTimeline | null {
  if (a.path.length < 2) return null;
  const type = en?.type ?? 'mech';
  const toFdlMin = enemyMinutesTo(f, doc, a.path, a.goPct, at, en, kind, opts);
  if (!Number.isFinite(toFdlMin)) return null;
  const toFup = Math.max(0, runTo(f, a.path, at).m + Math.max(0, opts.padM ?? 0) - enemyFupM(doc, type)[0]);
  const { go, slow } = enemyRate(doc, type, kind);
  const share = Math.max(0, Math.min(100, a.goPct)) / 100;
  let e1 = (toFup / 1000) * (share / go + (1 - share) / slow) * 60;
  if (opts.g && kind === 'mountain' && enemyProfile(doc, type) === 'dismounted' && toFup > 0) e1 += (climbAlong(f, opts.g, a.path, indexAtRun(f, a.path, toFup)) * num(doc, 'terrain.kinds.mountain.ascentMinPer300m', 45)) / 300;
  const E1 = Math.min(Math.round(e1), toFdlMin);
  const E2 = E1 + enemyQuickAttack(doc, en).lo;
  const E3 = E2 + (toFdlMin - E1);
  return { apch: a.id, main: a.main, e1: E1, e2: E2, e3: E3, e4: a.main ? Math.max(E3, E2 + cpenDueMin) : null, at: { x: at.x, y: at.y } };
}

/** An event of a timeline on its approach, or null. */
function eventOf(t: EnTimeline | null, e: EnEvent): EnEventAt | null {
  if (!t) return null;
  const m = e === 'E1' ? t.e1 : e === 'E2' ? t.e2 : e === 'E3' ? t.e3 : e === 'E4' ? t.e4 : 0;
  return m === null ? null : { ev: e, apch: t.apch, min: m };
}

/**
 * The verdict on a move against the time the En attack gives it: ordered at one event, done by another (PlanDoctrine
 * moves.timeline); pass when that window is `moves.margin` times the move (E), warn when it is only longer, fail otherwise.
 */
export function windowVerdict(doc: DoctrineSet, min: number | null, from: EnEventAt, by: EnEventAt, blocked: boolean): { st: CheckState; reason: string } {
  if (blocked) return { st: 'fail', reason: 'no route on foot round the NO-GO ground: find a crossing or move the posn' };
  if (min === null) return { st: 'unchecked', reason: 'the ground for the route is not loaded' };
  const win = by.min - from.min, k = num(doc, 'moves.margin.warnBelow', 2);
  const span = `ordered at ${evWords(from)}, done by ${evWords(by)}`;
  if (win >= k * min) return { st: 'pass', reason: `${min} min; it has ${win} min (${span}): ${win - min} min spare` };
  if (win > min) return { st: 'warn', reason: `${min} min; it has ${win} min (${span}): in time by ${win - min} min only (a pass wants the time it has to be ${k} x the move: moves.margin, E); order it the moment ${from.ev} ${EVENT_NAME[from.ev]} comes` };
  return { st: 'fail', reason: `${min} min; it has only ${win} min (${span}): ${min > win ? `${min - win} min late` : `0 min spare, done just as ${by.ev} ${EVENT_NAME[by.ev]} comes`}; order it before ${from.ev} or make it shorter` };
}

/** The verdict on a move against the enemy's arrival (PlanDoctrine moves.margin). */
export function verdict(doc: DoctrineSet, min: number | null, enemyMin: number | null, blocked: boolean, mover = 'lead tanks'): { st: CheckState; reason: string } {
  if (blocked) return { st: 'fail', reason: 'no route on foot round the NO-GO ground: find a crossing or move the posn' };
  if (min === null) return { st: 'unchecked', reason: 'the ground for the route is not loaded' };
  if (enemyMin === null || !Number.isFinite(enemyMin)) return { st: 'unchecked', reason: `${min} min; the enemy's time there is not known (no approach found)` };
  const k = num(doc, 'moves.margin.warnBelow', 2);
  if (enemyMin >= k * min) return { st: 'pass', reason: `${min} min, En ${enemyMin} min: ${enemyMin - min} min spare` };
  if (enemyMin > min) return { st: 'warn', reason: `${min} min, En ${enemyMin} min: in time by ${enemyMin - min} min only (a pass wants En to take ${k} x the move: moves.margin, E); order it the moment its trigger comes` };
  return { st: 'fail', reason: `${min} min, but the En ${mover} are there in ${enemyMin} min: ${min > enemyMin ? `${min - enemyMin} min late` : 'there as En arrives'}; the move must start before En does` };
}

/**
 * The what-if of a fitted defence: shelled forward posns to their alternates, the reserve to a supplementary posn
 * facing each secondary approach and to the C Pen posn astride the main one, each with its route, time and margin.
 */
/** Sup and C Pen posns already on the map (Check my plan), plan metres: timed where they are drawn. */
export interface DrawnMoves { sups?: { label: string; centre: XY }[]; cpen?: XY | null }

export function whatIf(fl: FittedLayout, ground: PlanGround, doc: DoctrineSet, threat: XY | null): WhatIfResult {
  const res = fl.raw, f = fl.frame, fit = fl.fit;
  const en = fl.enemy ?? null, kind: TerrainKind = fl.terrain?.kind ?? 'plains';
  const mover = enemyMover(doc, en?.type ?? 'mech');
  const enType = en?.type ?? 'mech';
  const enRate = enemyRate(doc, enType, kind);
  const out: WhatIfResult = {
    triggers: [], sups: [], cpen: null, enemyToFdlMin: null, enemyStartAssumed: fit.fromAssumed, enemyStartAssumedM: fit.fromAssumed ? fit.fromAssumedM ?? null : null, enemyFromFup: null, enemyClimbs: false, mover,
    enemyInfo: { type: enType, source: en?.source ?? 'default', go: enRate.go, slow: enRate.slow, goSrc: enRate.goSrc, tracked: enemyProfile(doc, enType) !== 'dismounted', assaultMin: enemyAssaultMin(doc), assaultPreparedMin: enemyAssaultPreparedMin(doc), fupM: enemyFupM(doc, enType)[0] },
    ownGo: footKmh(doc, kind).go, ownMounted: !!fl.unit?.mounted,
    underFire: num(doc, 'moves.underFireFactor', 1.5), settleMin: num(doc, 'cpen.settleMin', 5), marginX: num(doc, 'moves.margin.warnBelow', 2),
  };
  if (fl.recipe.task === 'attack') return out;
  out.enemyClimbs = kind === 'mountain' && enemyProfile(doc, en?.type ?? 'mech') === 'dismounted';
  let from = fit.from ?? threat;
  const slot = (role: string) => res.slots.find((s) => s.role === role);
  const kindOf = (role: string) => fl.recipe.slots.find((s) => s.role === role)?.kind ?? '';
  const fwd = res.slots.filter((s) => kindOf(s.role) === 'fwd' && s.turnDeg === 0);
  const resSlot = res.slots.find((s) => kindOf(s.role) === 'res') ?? res.slots.find((s) => kindOf(s.role) === 'depth');
  const frontY = fwd.length ? Math.max(...fwd.map((s) => s.centre.y + s.hM / 2)) : 0;
  const main = fit.approaches.find((a) => a.main) ?? null;
  const fdlPoint = (a: typeof main) => {
    if (!a) return null;
    let best: XY | null = null, bd = Infinity;
    for (const w of a.path) { const l = toLocal(f, w); const d = Math.abs(l.y - frontY); if (d < bd) { bd = d; best = l; } }
    return best;
  };
  // his clock starts no nearer the FDL than his FUP (IBB p201 infantry 1000-1200 m, p214 tanks 2500-3000 m): a threat
  // marker inside it gives the way he comes, not where he starts; his way is set back to his FUP along it. From his FUP
  // on he is timed at his assault pace (IC s114 para 35 k p 684: the fastest, 2 min per 100 m), not his approach rate
  const fupM = enemyFupM(doc, en?.type ?? 'mech')[0];
  const eOpts = (a: (typeof fit.approaches)[number]): EnemyTimeOpts => {
    const at = fdlPoint(a);
    if (!at) return { g: ground, padM: 0 };
    const toFdl = runTo(f, a.path, at).m;
    return { g: ground, padM: Math.max(0, fupM - toFdl), fupAtM: toFdl - fupM };
  };
  // the En attack on each approach as a timeline (moves.timeline): each Own move is ordered at one of its events and must
  // be done by another, the books' events; the En start (marked, or the user's km) sets only the clock
  const qa = enemyQuickAttack(doc, en);
  // E4: the C Pen posn decided not later than 1.5-2 h after the En H (IBB S57 para 11 a p 310), the earlier end taken as
  // the time it is manned by (moves.timeline.cpenDue, E: the book gives the latest decision, not when it is manned)
  const decisionH = resolveRange(doc, doctrineAt(doc, 'cpen.decisionH')) ?? [1.5, 2];
  const cpenDueMin = Math.round(60 * decisionH[0]);
  out.quickAttack = qa;
  out.cpenDueMin = cpenDueMin;
  out.cpenDecisionH = [decisionH[0], decisionH[1]];
  const tls = new Map<string, EnTimeline | null>();
  const tl = (a: (typeof fit.approaches)[number] | null | undefined): EnTimeline | null => {
    if (!a) return null;
    if (!tls.has(a.id)) { const at = fdlPoint(a); tls.set(a.id, at ? enemyTimeline(f, doc, a, at, en, kind, eOpts(a), cpenDueMin) : null); }
    return tls.get(a.id) ?? null;
  };
  /** The move's window from two events of a timeline, or none (then the En arrival races it). */
  const windowOf = (t: EnTimeline | null, from: EnEvent, by: EnEvent) => {
    const a = eventOf(t, from), b = eventOf(t, by);
    return a && b ? { orderedAt: a, dueBy: b, windowMin: b.min - a.min } : { orderedAt: null, dueBy: null, windowMin: null };
  };
  const judge = (r: Route, w: ReturnType<typeof windowOf>, enemy: number | null) => (w.orderedAt && w.dueBy ? windowVerdict(doc, r.blocked ? null : r.min, w.orderedAt, w.dueBy, r.blocked) : verdict(doc, r.min, enemy, r.blocked, mover));
  if (main) {
    const at = fdlPoint(main);
    if (at) {
      const pad = eOpts(main).padM ?? 0;
      if (pad > 0) out.enemyFromFup = { markerM: Math.round(fupM - pad), fupM: Math.round(fupM) };
      out.enemyToFdlMin = enemyMinutesTo(f, doc, main.path, main.goPct, at, en, kind, eOpts(main));
      // beside it, the En at the pace against a well-prepared defence (IC s114 para 35 k p 684: 100 m in 4 min)
      if (enemyProfile(doc, en?.type ?? 'mech') === 'dismounted') out.enemyToFdlPreparedMin = enemyMinutesTo(f, doc, main.path, main.goPct, at, en, kind, { ...eOpts(main), assaultMin: enemyAssaultPreparedMin(doc) });
    }
    // who watches the moves: the enemy on the main approach 2.5 km out from the FDL (where he deploys), not his
    // start far back (which is often beyond the sight grid)
    let obs: XY | null = null, od = Infinity;
    for (const w of main.path) { const l = toLocal(f, w); const d = Math.abs(l.y - (frontY + 2500)); if (d < od) { od = d; obs = w; } }
    if (obs && od < 600) from = obs;
  }

  // 1. heavy shelling on a forward posn: to its alternate (computed by the solver), covered by its neighbours
  for (const alt of res.alternates) {
    const s = slot(alt.of);
    if (!s) continue;
    const r = routeOnFoot(ground, f, doc, s.centre, alt.centre, from, true, kind);
    const apch = fit.approaches.filter((a) => a.coveredBy.includes(alt.of));
    const others = apch.flatMap((a) => a.coveredBy).filter((x) => x !== alt.of);
    const cov = [...new Set(others)].map((x) => slot(x)?.label ?? x);
    const enemy = main ? enemyMinutesTo(f, doc, main.path, main.goPct, alt.centre, en, kind, eOpts(main)) : null;
    // readjustment: ordered on confirmation of the direction of attack (E1 contact, IBB p 316 para 24), done before the
    // assault (E2 the En H, IBB p 307 para 6), on the approach the posn covers (the main one first)
    const wn = windowOf(tl(apch.find((a) => a.main) ?? apch[0] ?? main), 'E1', 'E2');
    const v = judge(r, wn, enemy);
    out.triggers.push({
      id: `shell-${alt.of}`, trigger: `Heavy shelling on ${s.label}`, who: s.label, from: s.label, to: alt.label, route: r, min: r.blocked ? null : r.min,
      enemyMin: enemy, st: v.st, reason: v.reason, coveredBy: cov.length ? `${cov.join(', ')} (its approach stays under their fire)` : 'DF on its killing ground: no other posn covers its approach',
      ...wn,
    });
  }

  // 2. a secondary approach: a supplementary posn facing it, where it closes on the FDL, manned by the reserve
  const w = (resSlot?.wM ?? 1500) * 0.7, h = (resSlot?.hM ?? 700) * 0.7;
  const drawnMoves = (fl as FittedLayout & { drawnMoves?: DrawnMoves }).drawnMoves ?? null;
  const posnBoxes = res.slots.map((s) => ({ c: s.centre, w: s.wM, h: s.hM }));
  const clearOfPosns = (c: XY, ww: number, hh: number) => !posnBoxes.some((b) => Math.abs(b.c.x - c.x) < (b.w + ww) / 2 + 50 && Math.abs(b.c.y - c.y) < (b.h + hh) / 2 + 50);
  for (const a of fit.approaches.filter((x) => !x.main)) {
    const at = fdlPoint(a);
    if (!at) continue;
    // set back from where the approach crosses the FDL line, toward the plan's centre, facing up the approach
    const back = 500;
    let c = P(at.x * 0.85, frontY - h / 2 - back);
    // clear of every posn before it is timed: the route, the trigger and the posn drawn are the same place
    for (let i = 0; i < 4 && !clearOfPosns(c, w, h); i++) c = P(c.x, c.y - 300);
    // Check my plan: a Sup posn already drawn is timed where it is (the n-th secondary approach takes the n-th drawn)
    const drawnSup = drawnMoves?.sups?.[out.sups.length];
    if (drawnSup) c = drawnSup.centre;
    const ahead = a.path.map((p) => toLocal(f, p)).find((l) => l.y > frontY + 300) ?? P(at.x, frontY + 1000);
    const turn = Math.round((Math.atan2(ahead.x - c.x, ahead.y - c.y) * 180) / Math.PI);
    const sup: SupPosn = { apch: a.id, label: `Sup ${out.sups.length + 1}`, centre: c, w, h, turnDeg: turn };
    out.sups.push(sup);
    const enemy = enemyMinutesTo(f, doc, a.path, a.goPct, at, en, kind, eOpts(a));
    const covered = a.coveredBy.length ? `${a.coveredBy.map((x) => slot(x)?.label ?? x).join(', ')} meanwhile` : 'DF on the approach meanwhile: no posn covers it yet';
    // a Sup posn, dug within the defences, is readjustment: ordered at contact on its approach, when the direction of
    // attack is confirmed (IBB p 316 para 24), manned before the assault there (IBB p 307 para 6)
    const wn = windowOf(tl(a), 'E1', 'E2');
    if (resSlot) {
      const r = routeOnFoot(ground, f, doc, resSlot.centre, c, from, false, kind, !!fl.unit?.mounted);
      const v = judge(r, wn, enemy);
      out.triggers.push({
        id: `sup-${a.id}`, trigger: `Enemy on ${a.id} (secondary)`, who: resSlot.label, from: resSlot.label, to: sup.label, route: r, min: r.blocked ? null : r.min,
        enemyMin: enemy, st: v.st, reason: v.reason, coveredBy: covered, ...wn,
      });
    }
    // the first tank unit grouped to the plan can switch to this Sup posn too (the others stay for the main approach)
    const q = res.items.find((i) => /^tkSqn\d*$/.test(i.role) && i.pts.length);
    if (q) {
      const r = routeOnFoot(ground, f, doc, q.pts[0], c, from, false, kind, true);
      const v = judge(r, wn, enemy);
      out.triggers.push({
        id: `tk-sup-${a.id}`, trigger: `Enemy on ${a.id} (secondary)`, who: q.label, from: q.label, to: sup.label, route: r, min: r.blocked ? null : r.min,
        enemyMin: enemy, st: v.st, reason: v.reason, coveredBy: covered, ...wn,
      });
    }
  }

  // 3. penetration on the main approach: the reserve, and any tank Sqn grouped to the Bn (PlanTanks.withDefTanks), to a
  // C Pen posn astride it, 400 m (Bn) behind the FDL; the Sqns go on tracks at the tank rate
  const sqns = res.items.filter((i) => /^tkSqn\d*$/.test(i.role) && i.pts.length);
  if (main && (resSlot || sqns.length)) {
    const behind = num(doc, fl.recipe.echelon === '16' ? 'cpen.behindFwdM.bn' : 'cpen.behindFwdM.coy', 400);
    const pts = main.path.map((p) => toLocal(f, p));
    let cp: XY | null = null, bd = Infinity;
    for (const l of pts) { const d = Math.abs(l.y - (frontY - behind - 350)); if (d < bd) { bd = d; cp = l; } }
    if (!(cp && bd < 400) && pts.length >= 2) {
      // the approach ends at the FDL (where the enemy closes): his penetration carries on along its last leg into the depth
      const near = (y: number) => pts.reduce((b, l) => (Math.abs(l.y - y) < Math.abs(b.y - y) ? l : b), pts[0]);
      const cross = near(frontY), ahead = near(frontY + 1000);
      const L = Math.hypot(cross.x - ahead.x, cross.y - ahead.y);
      if (L > 50 && Math.abs(cross.y - frontY) < 300) {
        const d = behind + 350;
        cp = P(cross.x + ((cross.x - ahead.x) / L) * d, cross.y + ((cross.y - ahead.y) / L) * d);
        bd = 0;
      }
    }
    const want = num(doc, 'cpen.coyMin', 30);
    // Check my plan: a C Pen posn already drawn is timed where it is
    if (drawnMoves?.cpen) { cp = drawnMoves.cpen; bd = 0; }
    if (cp && bd < 400) {
      out.cpen = cp;
      const enemy = enemyMinutesTo(f, doc, main.path, main.goPct, cp, en, kind, eOpts(main));
      // a Bde or Div reserve is committed at a decision point hours ahead (IBB p 279: Bde 2-3 h, Div 4-6 h), not when the
      // En crosses the start line: its time is judged in Reserve reach, never against the En's clock from 5 km out
      const formation = fl.recipe.echelon === '18' || fl.recipe.echelon === '21';
      // C Pen posns are occupied only once the En has penetrated (E3 the break-in, IBB p 307 para 6) and manned by the time
      // Own forward Pls are about to be overrun (E4, the En H + 1.5 h: IBB p 310 para 11 a, the latest decision, E)
      const wn = windowOf(tl(main), 'E3', 'E4');
      /** Without a timeline: the old race against the En arrival, and a warn over a counter-attack's half hour. */
      const over = (r: Route) => wn.windowMin === null && r.min > want;
      if (resSlot && !formation) {
        const r = routeOnFoot(ground, f, doc, resSlot.centre, cp, from, false, kind, !!fl.unit?.mounted);
        const v = judge(r, wn, enemy);
        out.triggers.push({
          id: 'cpen-main', trigger: `Penetration on ${main.id} (main)`, who: resSlot.label, from: resSlot.label, to: 'C Pen posn', route: r, min: r.blocked ? null : r.min,
          enemyMin: enemy, st: v.st === 'pass' && over(r) ? 'warn' : v.st, ...(over(r) && { overMin: want }),
          reason: `${v.reason}${over(r) ? `; longer than the ${want} min IBB S53 para 12 b p 279 gives a Coy counter-attack ("within half an hour")` : ''}`,
          coveredBy: `${fwd.map((s) => s.label).join(', ')} hold the shoulders`, ...wn,
        });
      }
      for (const q of sqns) {
        const r = routeOnFoot(ground, f, doc, q.pts[0], cp, from, false, kind, true);
        const v = judge(r, wn, enemy);
        out.triggers.push({
          id: `tk-cpen-${q.role}`, trigger: `Penetration on ${main.id} (main)`, who: q.label, from: q.label, to: 'C Pen posn', route: r, min: r.blocked ? null : r.min,
          enemyMin: enemy, st: v.st === 'pass' && over(r) ? 'warn' : v.st, ...(over(r) && { overMin: want }),
          reason: `${v.reason}${over(r) ? `; longer than the ${want} min IBB S53 para 12 b p 279 gives a counter-attack ("within half an hour")` : ''}`,
          coveredBy: `${fwd.map((s) => s.label).join(', ')} hold the shoulders`, ...wn,
        });
      }
    } else {
      // the main approach does not run through the plan's depth: say so
      const none = (who: string, id: string): Trigger => ({ id, trigger: `Penetration on ${main.id} (main)`, who, from: who, to: 'C Pen posn', route: null, min: null, enemyMin: null, st: 'unchecked', reason: 'the main approach does not run through the plan\'s depth here: site the C Pen posn on the ground', coveredBy: '' });
      if (resSlot && !(fl.recipe.echelon === '18' || fl.recipe.echelon === '21')) out.triggers.push(none(resSlot.label, 'cpen-main'));
      for (const q of sqns) out.triggers.push(none(q.label, `tk-cpen-${q.role}`));
    }
  }
  // a path too short to walk gives NaN: not timed
  for (const t of out.triggers) if (t.enemyMin !== null && !Number.isFinite(t.enemyMin)) t.enemyMin = null;
  if (out.enemyToFdlMin !== null && !Number.isFinite(out.enemyToFdlMin)) out.enemyToFdlMin = null;
  // the En attack on every approach that meets Own FDL, the main one first (the trigger table, the Why, the Evidence)
  out.timeline = [...fit.approaches].sort((x, y) => Number(y.main) - Number(x.main)).map((a) => tl(a)).filter((t): t is EnTimeline => !!t);
  return out;
}

const ORDER: CheckState[] = ['fail', 'warn', 'unchecked', 'pass'];

/** Where the enemy's times start from and whether he climbs, in words (the Moves row, the trigger table). */
export function enemyStartWords(w: WhatIfResult): string {
  const start = w.enemyStartAssumed ? `the En start ${w.enemyStartAssumedM ? `${fmtKm(w.enemyStartAssumedM)} in front of Own FDL` : 'in front of Own FDL'} (your figure: no En marked)`
    : w.enemyFromFup ? `the En FUP ${fmtM(w.enemyFromFup.fupM)} in front of Own FDL (the En is marked ${fmtM(w.enemyFromFup.markerM)} in front of Own FDL, inside the En FUP distance: IBB p201, p214)`
    : 'where the En is marked';
  return `${start}${w.enemyClimbs ? '; En infantry pay the climb as Own troops do (MW p 81)' : ''}`;
}

/** A move in words: who goes where, on what trigger. */
const kindOfTrigger = (t: Trigger) => (t.id.startsWith('shell-') ? 'shell' : t.id.startsWith('sup-') || t.id.startsWith('tk-sup-') ? 'sup' : 'cpen');
const moveWords = (t: Trigger) => kindOfTrigger(t) === 'shell' ? `${t.who} to its alternate, when shelled`
  : kindOfTrigger(t) === 'sup' ? `${t.who} to ${t.to}, ${t.trigger.replace(/^Enemy on /, 'enemy on ')}`
  : `${t.who} to the C Pen posn, ${t.trigger.replace(/^Penetration on /, 'penetration on ')}`;
/**
 * The minutes a move has: the window the En attack timeline gives it (ordered at one event, done by another), else the
 * En arrival at the place (no timeline on its approach); null when not timed (or NaN from a path too short to walk).
 */
export function moveHas(t: Pick<Trigger, 'enemyMin' | 'windowMin'>): number | null {
  const v = t.windowMin ?? t.enemyMin;
  return v !== null && v !== undefined && Number.isFinite(v) ? v : null;
}
/** The minutes a move has, '-' when not timed. */
const hasMin = (t: Trigger) => { const v = moveHas(t); return v === null ? '-' : String(v); };
/** Its window in words: "E1 contact at 31 min to E2 the En H at 91 min" (null: raced against the En arrival). */
const spanWords = (t: Pick<Trigger, 'orderedAt' | 'dueBy'>) => (t.orderedAt && t.dueBy ? `${t.orderedAt.ev} ${EVENT_NAME[t.orderedAt.ev]} at ${t.orderedAt.min} min to ${t.dueBy.ev} ${EVENT_NAME[t.dueBy.ev]} at ${t.dueBy.min} min` : null);
/** Kilometres for the En start (10 km, 2.5 km). */
const fmtKm = (m: number) => `${+(m / 1000).toFixed(1)} km`;

/**
 * A move's verdict in a few words with its numbers (never "little to spare": the user, 5 Dec 2026, asked for words that
 * cannot be read two ways): "8 min spare", "in time by 4 min only", "6 min late", "35 min: over 30 for a C attk". Against
 * the time the En attack timeline gives the move (`windowMin`) when it has one, else the En arrival.
 */
export function moveSpare(t: Pick<Trigger, 'min' | 'enemyMin' | 'st' | 'route' | 'overMin' | 'windowMin'>): string {
  if (t.route?.blocked) return 'no route on foot';
  const has = moveHas(t);
  if (t.min === null || has === null) return 'not timed';
  const d = has - t.min;
  if (d < 0) return `${-d} min late`;
  if (d === 0) return t.windowMin !== null && t.windowMin !== undefined ? '0 min spare' : 'there as En arrives';
  if (t.st === 'warn' && t.overMin && t.min > t.overMin) return `${t.min} min: over ${t.overMin} for a C attk`;
  return t.st === 'pass' ? `${d} min spare` : `in time by ${d} min only`;
}

/**
 * The En attack on one approach in words: "E1 contact at the En FUP (1.0 km in front of Own FDL) at 31 min, E2 the En H at
 * 91 min, E3 the break-in on Own FDL at 111 min, E4 Own forward Pls about to be overrun at 181 min".
 */
export function timelineWords(w: WhatIfResult, t: EnTimeline): string {
  const fup = w.enemyInfo ? ` (${fmtM(w.enemyInfo.fupM)} in front of Own FDL)` : '';
  return `E1 contact at the En FUP${fup} at ${t.e1} min, E2 the En H at ${t.e2} min, E3 the break-in on Own FDL at ${t.e3} min${t.e4 !== null ? `, E4 Own forward Pls about to be overrun at ${t.e4} min` : ''}`;
}

/** cpen.decisionH in words: "1.5-2 h" (IBB S57 para 11 a p 310). */
function decisionWords(w: WhatIfResult): string {
  const [lo, hi] = w.cpenDecisionH ?? [1.5, 2];
  return lo === hi ? `${lo} h` : `${lo}-${hi} h`;
}

/**
 * The cause and the fixes for a set of moves (the plan's or the reserve's): honest about the times, each fix tied to
 * what made the move late (his speed against a move on foot, a long way, no route, a start that is only assumed).
 */
function movesDetail(w: WhatIfResult, moves: Trigger[], head: string): CheckDetail {
  const items = moves.map((t) => {
    const mv = t.min === null ? (t.route?.blocked ? 'no route on foot' : 'not timed') : `${t.min} min ${t.route?.mounted ? 'mounted' : 'on foot'}`;
    const s = spanWords(t);
    return s ? `${moveWords(t)}: ${mv}; it has ${hasMin(t)} min, ${s} (${moveSpare(t)})` : `${moveWords(t)}: ${mv}, En ${w.mover} ${hasMin(t)} min (${moveSpare(t)})`;
  });
  // the card's short forms: the move against the time it has
  const dest = (t: Trigger) => (kindOfTrigger(t) === 'shell' ? 'alt (shelled)' : kindOfTrigger(t) === 'sup' ? t.to : 'C Pen');
  const short = moves.map((t) => `${t.who} → ${dest(t)}: ${t.min === null ? (t.route?.blocked ? 'no route' : 'not timed') : `${t.min} vs ${hasMin(t)} min`}`);
  const late = moves.filter((t) => t.st === 'fail' || t.st === 'warn');
  if (!late.length) return { head, items, short };
  const timed = late.filter((t) => t.min !== null && moveHas(t) !== null);
  const isWin = (t: Trigger) => t.windowMin !== null && t.windowMin !== undefined;
  const byWin = timed.filter(isWin), byArr = timed.filter((t) => !isWin(t));
  const noRoute = late.filter((t) => t.route?.blocked);
  const e = w.enemyInfo, shelled = timed.some((t) => kindOfTrigger(t) === 'shell'), reserve = timed.some((t) => kindOfTrigger(t) !== 'shell');
  const lateReadjust = byWin.some((t) => kindOfTrigger(t) !== 'cpen'), lateCpen = byWin.some((t) => kindOfTrigger(t) === 'cpen');
  const why: string[] = [];
  const fix: string[] = [];
  const qa = w.quickAttack ?? { lo: 60, hi: 100, who: 'a Bn attack' }, due = w.cpenDueMin ?? 90;
  const tm = (w.timeline ?? []).find((x) => x.main) ?? (w.timeline ?? []).find((x) => byWin.some((t) => t.orderedAt?.apch === x.apch)) ?? null;
  const cpenWin = tm && tm.e4 !== null ? tm.e4 - tm.e3 : null;
  const decH = decisionWords(w);
  if (byWin.length && tm) {
    // the time each move has runs between two events of the En attack (the books' events): the En start moves the clock only
    const rate = e ? (e.tracked ? `${e.go} km/h on GO (IPB p 18)` : `${e.go} km/h on foot (${e.goSrc ?? 'IPB p 18'})`) : 'the En approach rate';
    // the En infantry assault at the fastest pace IC gives; the prepared-defence pace told beside (it moves E3, not the time a move has)
    const prepLater = w.enemyToFdlPreparedMin !== null && w.enemyToFdlPreparedMin !== undefined && Number.isFinite(w.enemyToFdlPreparedMin) && w.enemyToFdlMin !== null ? `: the break-in ${w.enemyToFdlPreparedMin - w.enemyToFdlMin} min later` : '';
    const assault = e?.tracked ? `the assault at the same rate (no mounted assault pace is printed)` : `the assault 100 m in ${e?.assaultMin ?? 2} min (IC s114 para 35 k p 684, the fastest: a day attack over favourable ground against a hastily prepared defence, taken safety first; against well-prepared defences no faster than 100 m in ${e?.assaultPreparedMin ?? 4} min${prepLater})`;
    why.push(`The En attack on ${tm.apch}${tm.main ? ' (main)' : ''} from ${enemyStartWords(w)}: ${timelineWords(w, tm)} (the En ${w.mover} at ${rate} to the En FUP; H ${qa.lo} min after contact, ${qa.who} at the quickest of MIB p 89's ${qa.lo}-${qa.hi} min; ${assault}${tm.e4 !== null ? `; Own forward Pls about to be overrun ${due} min after the En H, IBB p 310 para 11 a` : ''}). The En start moves this clock, not the time a move has`);
    if (lateReadjust) why.push(`readjustment to the alternates and Sup posns is ordered at contact, when the direction of attack is confirmed (IBB p 316 para 24), and done by the En H, before the assault (IBB p 307 para 6): ${qa.lo} min`);
    if (lateCpen) why.push(`the C Pen posn is occupied only once the En has broken in (IBB p 307 para 6) and decided not later than ${decH} after the En H, when Own forward Pls are about to be completely overrun (IBB p 310 para 11 a); manned by the En H + ${due} min, the earlier end (E: the book gives the latest decision, not when it is manned)${cpenWin !== null ? `: ${cpenWin} min from the break-in` : ''}`);
    if (byWin.some((t) => kindOfTrigger(t) === 'shell')) fix.push('Order the readjustment when the En is first seen on the approach (OPs, a screen), before contact: write it into the orders as a trigger');
    if (byWin.some((t) => kindOfTrigger(t) === 'sup')) fix.push('Order the move to the Sup posn when the En is first seen on that approach (OPs, a screen), before contact');
    if (lateCpen) fix.push('Pre-position part of the reserve at the C Pen posn, or site the C Pen posn nearer the reserve');
  }
  if (byArr.length) {
    // En infantry from the En FUP on at the En assault pace (IC s114 para 35 k p 684), before it at the foot rate; En
    // vehicles at the IPB rate all the way: no mounted assault pace is printed (the user, 23 Nov 2026)
    const prepTo = w.enemyToFdlPreparedMin !== null && w.enemyToFdlPreparedMin !== undefined && Number.isFinite(w.enemyToFdlPreparedMin) ? `, the FDL in ${w.enemyToFdlPreparedMin} min instead of ${w.enemyToFdlMin}` : '';
    const pace = e ? `the En assault pace, 100 m in ${e.assaultMin} min (IC s114 para 35 k p 684, Foxland: the fastest, in a day attack over favourable ground against a hastily prepared defence, taken safety first; against well-prepared defences no faster than 100 m in ${e.assaultPreparedMin ?? 4} min${prepTo})` : 'the En assault pace';
    const rate = e ? (e.tracked ? `${e.go} km/h on GO (IPB p 18)` : `${e.go} km/h on foot (${e.goSrc ?? 'IPB p 18'})`) : 'the En approach rate';
    why.push(e?.tracked
      ? `En ${w.mover} come from ${enemyStartWords(w)} at ${rate} all the way (no assault pace for a mounted attack is printed: IC s114 p 684 gives the infantry's), and the clock starts when En moves`
      : w.enemyFromFup
        ? `En ${w.mover} come from ${enemyStartWords(w)} at ${pace}, and the clock starts when En moves`
        : `En ${w.mover} come from ${enemyStartWords(w)} at ${rate} as far as the En FUP${e ? ` (${fmtM(e.fupM)} in front of Own FDL)` : ''}, then at ${pace}, and the clock starts when En moves`);
  }
  if (timed.length) why.push(`${w.ownMounted ? 'Own moves go mounted' : `Own Coys move on foot at ${w.ownGo} km/h`}${shelled ? `, x ${w.underFire ?? 1.5} under shelling (E)` : ''}, and each move adds ${w.settleMin ?? 5} min to occupy the posn (E)`);
  if (noRoute.length) why.push(`${noRoute.map(moveWords).join(', ')}: no way on foot round the NO-GO`);
  if (byArr.length) {
    if (byArr.some((t) => kindOfTrigger(t) === 'shell')) fix.push('Start the move on the first shelling, before En leaves the En start: write it into the orders as a trigger');
    if (byArr.some((t) => kindOfTrigger(t) !== 'shell')) fix.push('Commit the reserve on the first sign of the En main effort, or pre-position it at the C Pen posn');
  }
  if (timed.length && !w.ownMounted && (byWin.length || e?.tracked)) fix.push('Mount the Bn: an MIB or ABIB type (Type) moves at vehicle speed');
  if (reserve) fix.push('J moves the reserve nearer the main approach');
  if (timed.some((t) => kindOfTrigger(t) === 'shell' && (t.route?.lengthM ?? 0) > 1000)) fix.push('Site the alternate nearer when you place it: a shorter move');
  if (byArr.length && e?.source === 'default' && e.tracked) fix.push('If En is infantry here, set En type: Inf in the Enemy step');
  if (byArr.length && w.enemyStartAssumed) fix.push('Mark where the En is in step 2 Enemy (a point, the En front line or area), or set the En start km there');
  else if (byArr.length && !w.enemyFromFup && w.enemyToFdlMin !== null && w.enemyToFdlMin < 30) fix.push('If the En marker only shows the En direction, drag it to where the En is');
  if (noRoute.length) fix.push('Find a crossing, or end the move on this side of the NO-GO');
  const sentence = why.map((x, i) => (i ? x : x.charAt(0).toUpperCase() + x.slice(1))).join('; ');
  const own = `${w.ownMounted ? 'Own mounted moves' : `Own Coys on foot at ${w.ownGo} km/h`}${shelled ? ' under shelling' : ''}`;
  const whyShort = byWin.length
    ? `${own} need more than the En attack gives: ${[lateReadjust ? `${qa.lo} min contact to H` : '', lateCpen ? `${cpenWin ?? due} min break-in to Own forward Pls overrun` : ''].filter(Boolean).join(', ')}`
    : timed.length
      ? `En ${w.mover} (${e?.tracked ? `${e.go} km/h` : w.enemyFromFup ? `100 m in ${e?.assaultMin ?? '-'} min from the En FUP (${e?.assaultPreparedMin ?? 4} vs a prepared def)` : `${e?.go ?? '-'} km/h on foot to the En FUP, then 100 m in ${e?.assaultMin ?? '-'} min (${e?.assaultPreparedMin ?? 4} vs a prepared def)`}) beat ${own}`
      : 'No way on foot round the NO-GO';
  return { head, items, why: `${sentence}.`, fix, short, whyShort };
}

/**
 * Tank AT cover: tank units grouped to the plan (items tkSqn, tkSqn2 ...) fire their guns from the C Pen posn on the main
 * approach and the Sup posn on a secondary one. For each approach, how far beyond the FDL its path stays within the tank
 * gun's effective range (`atFramework.tankGunEffM`, E: printed only for the Al-Zarrar) of that posn; it counts as covered
 * by the guns when that is `atFramework.tankCoverMinM` or more. Null: no tank unit, no approach found.
 */
export function tankCoverRow(res: { items: { role: string }[]; slots: { role: string; centre: XY; hM: number; turnDeg: number }[] }, recipe: Recipe, w: WhatIfResult, fit: { approaches: { id: string; main: boolean; path: XY[] }[] }, f: FitFrame, doc: DoctrineSet): Check | null {
  if (!res.items.some((i) => /^tkSqn\d*$/.test(i.role)) || !fit.approaches.length) return null;
  const gun = num(doc, 'atFramework.tankGunEffM', 2500), min = num(doc, 'atFramework.tankCoverMinM', 500);
  const fwd = res.slots.filter((s) => recipe.slots.find((x) => x.role === s.role)?.kind === 'fwd' && s.turnDeg === 0);
  const frontY = fwd.length ? Math.max(...fwd.map((s) => s.centre.y + s.hM / 2)) : 0;
  const parts: string[] = [];
  let worst: CheckState = 'pass';
  for (const a of fit.approaches) {
    const sup = w.sups.find((s) => s.apch === a.id);
    const at = a.main ? w.cpen : sup?.centre ?? null;
    const name = `${a.id}${a.main ? ' (main)' : ''}`;
    if (!at) { parts.push(`${name}: no C Pen or Sup posn to fire from`); if (worst === 'pass') worst = 'warn'; continue; }
    let reach = 0;
    for (const p of a.path) { const l = toLocal(f, p); if (l.y >= frontY && Math.hypot(l.x - at.x, l.y - at.y) <= gun) reach = Math.max(reach, l.y - frontY); }
    reach = Math.round(reach / 10) * 10;
    const from = a.main ? 'the C Pen posn' : sup!.label;
    parts.push(`${name}: ${reach >= min ? `under their guns ${reach} m beyond the FDL from ${from}` : reach > 0 ? `only ${reach} m beyond the FDL under their guns from ${from}` : `out of their gun range from ${from}`}`);
    if (reach < min) worst = 'warn';
  }
  return { name: 'Tank AT cover', st: worst, reason: `${parts.join('; ')} (tank gun ${fmtM(gun)} effective, E: SO's Hbk Sec 1 prints a gun range only for the Al-Zarrar; ${fmtM(min)} beyond the FDL wanted). Tanks in defence counter-attack and counter penetration, and lend weight to the AT layout only where it is absolutely inescapable (IC s105 para 21c p 555; kept concentrated, inside the main defences only by exception: OoW I s6 para 1 a p 21): this is their reach once there, not a post for them` };
}

/** A failing moves row reads "Too late" (the user's word, 23 Nov 2026) when every failed move is timed and he gets there first; one with no route keeps "Fail". */
const lateWord = (moves: Trigger[], st: CheckState): { word?: string } => (st === 'fail' && moves.filter((t) => t.st === 'fail').every((t) => t.min !== null) ? { word: 'Too late' } : {});

/** The plan row: how many moves are well before the enemy, which ones he wins, why and what fixes it. Null with no triggers. */
export function movesRow(w: WhatIfResult): Check | null {
  if (!w.triggers.length) return null;
  const worst = ORDER.find((s) => w.triggers.some((t) => t.st === s)) ?? 'unchecked';
  const ok = w.triggers.filter((t) => t.st === 'pass').length;
  const bad = w.triggers.filter((t) => t.st === 'fail');
  return {
    name: 'Moves in time', st: worst, ...lateWord(w.triggers, worst),
    reason: `${ok} of ${w.triggers.length} moves in time${bad.length ? `; ${bad.map((t) => `${moveWords(t)}: ${t.min === null ? 'no route on foot' : spanWords(t) ? `${t.min} min against the ${hasMin(t)} min it has` : `${t.min} min against En ${hasMin(t)} min`}`).join('; ')}` : ''}; ${w.timeline?.length ? 'each ordered at an event of the En attack and done by another' : 'En times'} from ${enemyStartWords(w)} (trigger table)`,
    detail: movesDetail(w, w.triggers, `${ok} of ${w.triggers.length} in time`),
    ev: movesEv(w, w.triggers),
  };
}

/**
 * The Moves in time row taken apart for the Evidence view: the En timeline and each move against the time it has (Data),
 * the books' events (Rule), what is taken without being read (Assumed), what only the ground settles (Check on Gr).
 */
export function movesEv(w: WhatIfResult, moves: Trigger[]): CheckEvidence {
  const tm = (w.timeline ?? []).find((x) => x.main) ?? w.timeline?.[0] ?? null;
  const qa = w.quickAttack ?? { lo: 60, hi: 100, who: 'a Bn attack' }, due = w.cpenDueMin ?? 90;
  const e = w.enemyInfo;
  const data = [
    ...(tm ? [`The En attack on ${tm.apch}${tm.main ? ' (main)' : ''}: ${timelineWords(w, tm)}`] : w.enemyToFdlMin !== null ? [`The En ${w.mover} to Own FDL on the main approach in ${w.enemyToFdlMin} min`] : []),
    ...(w.timeline ?? []).filter((x) => x !== tm).map((x) => `On ${x.apch}: E1 contact at ${x.e1} min, E2 the En H at ${x.e2} min, E3 the break-in at ${x.e3} min`),
    ...moves.map((t) => `${moveWords(t)}: ${t.min === null ? (t.route?.blocked ? 'no route on foot' : 'not timed') : `${t.min} min${t.route ? ` over ${fmtM(t.route.lengthM)}${t.route.detour ? ' round NO-GO' : ''}` : ''}`}; ${spanWords(t) ? `it has ${hasMin(t)} min, ${spanWords(t)}` : `En ${hasMin(t)} min`} (${moveSpare(t)})`),
  ];
  const rule: EvRule[] = [
    { t: 'Readjustment (the alternates, the Sup posns) is ordered on confirmation of the direction of attack (E1 contact) and carried out before the assault (E2 the En H)', ref: 'IBB S57 para 24 p 316, para 6 p 307 (PlanDoctrine moves.timeline)', b: 'D' },
    { t: `C Pen posns are occupied only when the En has penetrated (E3), and decided not later than ${decisionWords(w)} after the En H, when Own forward Pls are about to be completely overrun (E4)`, ref: 'IBB S57 para 6 p 307, para 11 a p 310 (cpen.decisionH)', b: 'D' },
    { t: `E4 the En H + ${due} min, the earlier end, taken as the time the C Pen posn is manned by: the book gives the latest decision, not when it is manned`, ref: 'IBB S57 para 11 a p 310 (moves.timeline.cpenDue)', b: 'E' },
    { t: `The En H ${qa.lo} min after contact: ${qa.who}, the quickest of ${qa.lo}-${qa.hi} min`, ref: 'MIB s12 para 31 c p 89; IBB p 133 beside (enemy.quickAttackMin)', b: 'D' },
    { t: e?.tracked ? `The En vehicles at ${e.go} km/h on GO, ${e.slow} on SLOW-GO, to the En FUP and in the assault` : `The En on foot at ${e?.go ?? 4.5} km/h to the En FUP, then 100 m in ${e?.assaultMin ?? 2} min`, ref: e?.tracked ? 'IPB p 18' : `${e?.goSrc ?? 'IPB p 18'}; IC s114 para 35 k p 684`, b: 'D' },
    { t: `A move passes when the time it has is ${w.marginX ?? 2} x the move; warns when only longer; fails otherwise`, ref: 'PlanDoctrine moves.margin', b: 'E' },
  ];
  const assumed = [
    w.enemyStartAssumed ? `The En start ${w.enemyStartAssumedM ? fmtKm(w.enemyStartAssumedM) : ''} in front of Own FDL (your figure: no En marked): it moves the clock, not the time a move has` : 'The En start where the En is marked: it moves the clock, not the time a move has',
    `Contact is the En lead at the En FUP distance${e ? `, ${fmtM(e.fupM)} in front of Own FDL (IBB p 201 / p 214)` : ''}: no book says where contact is made (moves.timeline.contactAt, E)`,
    `Own ${w.ownMounted ? 'moves mounted' : `Coys on foot at ${w.ownGo} km/h`}, x ${w.underFire ?? 1.5} under shelling (E), + ${w.settleMin ?? 5} min to occupy a posn (E)`,
  ];
  const verify = ['Rehearse each move on the ground by day and by night and time it', 'The OPs and screen that see the En first on each approach: the earlier a move is ordered, the more time it has'];
  const worst = moves.filter((t) => t.route && t.route.pts.length >= 2).sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st))[0];
  return { data, rule, assumed, verify, ...(worst?.route && { at: { pts: worst.route.pts, kind: 'line' as const, frame: 'plan' as const, label: `${worst.who} → ${worst.to}` } }) };
}

/** The reserve's own check: its moves (Sup, C Pen) against the enemy, so J can move it nearer when it is too slow. */
export function reserveMovesCheck(w: WhatIfResult, resLabel: string): Check | null {
  const mine = w.triggers.filter((t) => !t.id.startsWith('shell-') && t.who === resLabel);
  if (!mine.length) return null;
  const st = ORDER.find((x) => mine.some((t) => t.st === x)) ?? 'unchecked';
  return {
    name: 'Moves in time', st, ...lateWord(mine, st),
    reason: mine.map((t) => `${t.to} ${t.min ?? '-'} min against the ${hasMin(t)} min it has`).join(', ') + (st === 'fail' ? ": too far back for the time the En attack gives: J moves it nearer; where no spot is in time, mount it or pre-position it" : ''),
    detail: movesDetail(w, mine, `${resLabel}: ${mine.filter((t) => t.st === 'pass').length} of ${mine.length} in time`),
    ev: movesEv(w, mine),
  };
}

/** Trigger table as text rows (Copy as Text). */
export function triggerLines(w: WhatIfResult): string[] {
  const word: Record<CheckState, string> = { pass: 'Pass', warn: 'Warn', fail: 'Fail', unchecked: 'Not checked' };
  const L: string[] = [];
  const prep = w.enemyToFdlPreparedMin !== null && w.enemyToFdlPreparedMin !== undefined && Number.isFinite(w.enemyToFdlPreparedMin) ? ` (${w.enemyToFdlPreparedMin} min at the pace against a well-prepared defence, IC s114 para 35 k p 684)` : '';
  if (w.timeline?.length) {
    for (const t of w.timeline) L.push(`  The En attack on ${t.apch}${t.main ? ' (main)' : ''} from ${enemyStartWords(w)}: ${timelineWords(w, t)}.`);
    L.push(`  Each Own move is ordered at one event and done by another: readjustment at E1 contact, done by E2 the En H (IBB p 316 para 24, p 307 para 6); C Pen at E3 the break-in, manned by E4 (IBB p 307 para 6, p 310 para 11 a).`);
  } else if (w.enemyToFdlMin !== null) L.push(`  En ${w.mover} to Own FDL on the main approach: about ${w.enemyToFdlMin} min from ${enemyStartWords(w)}${prep}.`);
  for (const t of w.triggers) {
    const r = t.route;
    const route = r ? `${fmtM(r.lengthM)}${r.detour ? ' round NO-GO' : ''}${r.coveredPct !== null ? `, ${r.coveredPct} % hidden` : ''}${r.slowPct ? `, ${r.slowPct} % SLOW-GO` : ''}` : '-';
    const times = spanWords(t) ? `${t.min ?? '-'} min; it has ${hasMin(t)} min, ${spanWords(t)}` : `${t.min ?? '-'} min, En ${hasMin(t)} min`;
    L.push(`  ${t.trigger}: ${t.who} ${t.from === t.who ? '' : `${t.from} `}-> ${t.to}; ${route}; ${times} [${t.st === 'fail' && t.min !== null ? 'Too late' : word[t.st]}] (${moveSpare(t)}). Covered by ${t.coveredBy || '-'}.`);
  }
  return L;
}

// ── fit and moves together (the Build tab and the Node checks) ─────────────────────────────────────────────────────

export type FittedWithMoves = FittedLayout & { whatIf: WhatIfResult };

/**
 * A fitted layout with its what-if: the supplementary and C Pen posns added to the plan (planned, with the alternates'
 * hidden / shown / none), the trigger table, and a "Moves in time" row in its checks (counted in Auto's ranking).
 */
/** The own minefields on a plan (plan metres): the 2525D minefield symbol, or a recipe's minefield roles. */
const MINEFIELD_KEY = '25270703';
const isMinefield = (i: { role: string; key?: string }) => i.key === MINEFIELD_KEY || /^(atMines|mf[A-Z]\w*|apMines)$/.test(i.role);

/** Whether a polyline crosses or enters a polygon (plan metres). */
function crosses(path: XY[], poly: XY[]): boolean {
  const inside = (p: XY) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
  const segX = (p: XY, q: XY, a: XY, b: XY) => { const d = (q.x - p.x) * (b.y - a.y) - (q.y - p.y) * (b.x - a.x); if (!d) return false; const t = ((a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)) / d, u = ((a.x - p.x) * (q.y - p.y) - (a.y - p.y) * (q.x - p.x)) / d; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
  if (path.some(inside)) return true;
  for (let i = 1; i < path.length; i++) for (let k = 0; k < poly.length; k++) if (segX(path[i - 1], path[i], poly[k], poly[(k + 1) % poly.length])) return true;
  return false;
}

/**
 * Mine gaps (OoW Vol I pp 38, 42): each reserve move the what-if lays (to a Sup posn, to the C Pen posn) read against the
 * plan's own minefields; one that crosses a field needs a gap or lane on it, or a phony field among the live ones. Null
 * with no reserve move laid.
 */
export function mineGapRow(w: WhatIfResult, items: { role: string; key?: string; label?: string; pts: XY[] }[]): Check | null {
  const moves = w.triggers.filter((t) => kindOfTrigger(t) !== 'shell' && t.route && !t.route.blocked && t.route.pts.length >= 2);
  if (!moves.length) return null;
  const rule = 'own minefields must not hamper the employment of own reserves (OoW Vol I p 42); phony minefields within the live ones give the counter-attacking forces their gaps (p 38)';
  const mines = items.filter((i) => isMinefield(i) && i.pts.length >= 3);
  if (!mines.length) return { name: 'Mine gaps', st: 'pass', reason: `no own minefield on the plan: when laid, ${rule}` };
  const hit = moves.filter((t) => mines.some((m) => crosses(t.route!.pts, m.pts)));
  if (!hit.length) return { name: 'Mine gaps', st: 'pass', reason: `none of the ${moves.length} reserve move${moves.length > 1 ? 's' : ''} (to the Sup and C Pen posns) crosses an own minefield: ${rule}` };
  return {
    name: 'Mine gaps', st: 'warn', reason: `${hit.map((t) => `${t.who} to ${t.to}`).join('; ')} cross${hit.length === 1 ? 'es' : ''} an own minefield: ${rule}`,
    detail: { head: `${hit.length} reserve move${hit.length > 1 ? 's' : ''} through an own minefield`, items: hit.map((t) => `${t.who} to ${t.to} (${t.trigger})`), why: 'A minefield across the reserve\'s way stops the counter-attack it was laid to support (OoW Vol I p 42).', fix: ['A marked gap or lane on the route, closed by a mine party when the reserve is through', 'Or a phony field there among the live ones (OoW Vol I p 38)', 'Or a route round the field'] },
  };
}

/**
 * The En's quick attack (MIB p 89; IBB p 133 beside it): held at the FDL, the En mounts a quick attack from contact to H in
 * about 30-60 min (a Coy) or 60-100 min (a Bn). These are own drills; the En's own doctrine gives a Foxland Bn a quick day
 * attack with armour as the predominant arm on a Coy locality (1000 x 1500 m) in 2-3 h (IC s113 para 20 b (3) p 664,
 * `enemy.quickAttackMin.foxlandBn`): slower, so the own drills drive (safety first) and IC is told beside. Told beside the
 * moves, which stay timed against the En's arrival; a Bde's has no printed figure: at least a Bn's. Null with no En time
 * to the FDL.
 */
export function quickAttackRow(w: WhatIfResult, en: EnemySpec | null, doc: DoctrineSet): Check | null {
  if (w.enemyToFdlMin === null) return null;
  const ech = en?.echelon ?? '16';
  const { lo, hi, who } = enemyQuickAttack(doc, en);
  // contact: the En attack timeline's E1 on the main approach (the En lead at the En FUP); without one, at the FDL
  const tm = (w.timeline ?? []).find((x) => x.main) ?? null;
  const t0 = tm ? tm.e1 : w.enemyToFdlMin;
  const fox = ech === '15' ? null : resolveRange(doc, doctrineAt(doc, 'enemy.quickAttackMin.foxlandBn')) ?? [120, 180];
  const foxWords = fox ? `; the En's own doctrine gives a Foxland Bn a quick day attack with armour on a Coy locality in ${fox[0] / 60}-${fox[1] / 60} h (IC s113 para 20 b (3) p 664: its H about ${t0 + fox[0]}-${t0 + fox[1]} min), slower: the own-drill figure drives, safety first` : '';
  const books = `(MIB p 89; IBB p 133: a Coy at most 30-45 min, a Bn 1-2 h)`;
  if (tm) return { name: 'En quick attack', st: 'pass', reason: `contact on ${tm.apch} (main), the En lead at the En FUP, about ${t0} min from the En start; ${who} takes about ${lo}-${hi} min from contact to H ${books}: its H about ${t0 + lo}-${t0 + hi} min${foxWords}; a deliberate attack later. The quickest, H at ${tm.e2} min, is E2 of the En attack timeline: the readjustment is done by then (Moves in time)` };
  return { name: 'En quick attack', st: 'pass', reason: `the En reaches the FDL about ${t0} min from the En start; held there, ${who} takes about ${lo}-${hi} min from contact to H ${books}: its H about ${t0 + lo}-${t0 + hi} min${foxWords}; a deliberate attack later` };
}

export function withMoves(fl: FittedLayout, inp: FitLayoutInput): FittedWithMoves {
  const w = whatIf(fl, inp.ground, inp.ctx.doc, inp.threat ?? null);
  if (fl.recipe.task === 'attack') return { ...fl, whatIf: w };
  const resSlot = fl.raw.slots.find((s) => fl.recipe.slots.find((x) => x.role === s.role)?.kind === 'res');
  // keep the new posns clear of the others: step back 300 m at a time
  // the Sup posns were cleared of the other posns before they were timed (whatIf): drawn where they were timed
  const extra = [
    ...w.sups.map((s) => ({ role: 'sup', key: '25151200', label: s.label, centre: s.centre, w: s.w, h: s.h, turnDeg: s.turnDeg })),
    ...(w.cpen ? [{ role: 'cpenPosn', key: '25151201', label: 'C Pen', centre: w.cpen, w: (resSlot?.wM ?? 1500) * 0.5, h: (resSlot?.hM ?? 700) * 0.5, turnDeg: 0 }] : []),
  ];
  // the alternates' own ground: an alternate on NO-GO is no alternate
  const foot = inp.ground.going('dismounted');
  for (const t of w.triggers.filter((x) => x.id.startsWith('shell-'))) {
    const alt = fl.raw.alternates.find((a) => `shell-${a.of}` === t.id);
    if (!alt) continue;
    const p = toWorld(fl.frame, alt.centre);
    const c = inp.ground.cls(p.x, p.y);
    if (c !== null && foot.nogo.has(c)) { t.st = 'fail'; t.reason = `${alt.label} sits on ${inp.ground.label(c)} (NO-GO on foot): site it on the ground`; }
  }
  const raw = extra.length && inp.opts.alternates !== 'none'
    ? solveRecipe(fl.recipe, inp.ctx, { ...inp.opts, nudges: addNudges(fl.manual, fl.fit.nudges), placed: fl.fit.killingGr ? { killingGr: fl.fit.killingGr } : undefined, extraPosns: extra, outlines: fl.fit.outlines, turns: fl.fit.turns, plShift: fl.fit.plShift, paths: fl.fit.paths, extraPoints: fl.fit.atExtras, mountedReserve: !!fl.unit?.mounted, reserveKmh: fl.terrain?.kind === 'desert' || fl.terrain?.kind === 'mountain' ? footKmh(inp.ctx.doc, fl.terrain.kind).go : undefined })
    : fl.raw;
  const merged = mergeChecks(raw, fl.fit);
  // the fitted rows as fitLayout left them (the enemy force, the ground, AT cover come with them): the planned posns
  // added here change no geometry row
  const rows = [...fl.res.rows];
  const mr = movesRow(w);
  if (mr) rows.push(mr);
  // no approach read: the moves were not timed, which is not the same as none to time. Said as not checked, so Auto
  // counts it as a possible fail where another layout at the spot failed it (PlanCoverage.possibleFails), never as a pass
  else if (fl.recipe.task === 'defence' && !fl.fit.approaches.length) rows.push({ name: 'Moves in time', st: 'unchecked', reason: 'not timed: no approach was read from the En start, so the alternates, Sup and C Pen posns have no En time to race (Approaches covered)' });
  // the En's quick attack from contact (MIB p 89); the reserve's routes against own minefields (OoW Vol I pp 38, 42)
  const qa = quickAttackRow(w, fl.enemy ?? null, inp.ctx.doc);
  if (qa) rows.push(qa);
  const mg = mineGapRow(w, fl.raw.items);
  if (mg) rows.push(mg);
  // tank units grouped to it: their guns on each approach from the C Pen or Sup posn
  const tc = fl.recipe.defTanks ? tankCoverRow(fl.raw, fl.recipe, w, fl.fit, fl.frame, inp.ctx.doc) : null;
  if (tc) rows.push(tc);
  // the reserve carries its own moves' verdict, so J can move it nearer where it must go when it is too slow
  const resS = fl.raw.slots.find((s) => fl.recipe.slots.find((x) => x.role === s.role)?.kind === 'res');
  const rc = resS ? reserveMovesCheck(w, resS.label) : null;
  const sl = rc ? merged.slots.find((s) => s.role === resS!.role) : null;
  if (rc && sl) {
    sl.checks = [...sl.checks, rc];
    sl.st = sl.checks.some((c) => c.st === 'fail') ? 'fail' : sl.checks.some((c) => c.st === 'warn') ? 'warn' : sl.checks.some((c) => c.st === 'unchecked') ? 'unchecked' : 'pass';
  }
  const all = [...rows, ...merged.slots.flatMap((s) => s.checks)];
  // the tally over the rows as they now stand: the moves rows can add open checks as well as fails (Auto's keys)
  const fit = { ...fl.fit, ...tallyChecks(all) };
  const res = { ...fl.res, items: raw.items, rows, slots: merged.slots };
  return { ...fl, raw, res, fit, whatIf: w };
}
