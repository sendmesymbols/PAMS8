/**
 * PlanAttack.ts — PURE. The attack in depth (PlanBuilder_Plan.md Phase 6, §9.2):
 *
 * - finders on the ground: the FUP swung round the objective into dead ground (IBB p 180: out of observed fire; by night
 *   1000-1200 m, IBB pp 201, 203, IC s68 para 12 e (1) p 333; by day no distance, a covered FUP, IC s66 para 8 c pp 307-308),
 *   the start line by day on a linear feature square to the axis with nothing between it and the objective (never behind
 *   an obstacle; as close to the En as possible, IC s66 para 8 d p 308), by night at the FUP forward edge (IC s68 para 13 a
 *   p 334), the BOF sited off the axis where it sees the objective best and stands higher (§9.2), the
 *   Assy Area 1-5 miles back, unobserved, with a road for entry and exit (IBB pp 173, 180); the route on foot from the Assy
 *   Area to the FUP round NO-GO;
 * - the H-hour sum: the approach march (day / night rates, IBB p 18, + a spare), forming up, the FUP to the SL, the
 *   assault at its pace, the fire lifting as it closes (IC s66 para 7 e (1) pp 304-305: 450 / 360 / 275 / 180 m), the
 *   objective and the LOE, the fighting on it and the reorganisation (by night before daylight: IC s68 para 13 b p 334);
 *   times back from H;
 * - his MSR behind the objective (a bridge on a metalled road first) and how near each layout's LOE comes to it (the
 *   user: a flanking attack that chokes his MSR is encouraged);
 * - left against right (frontal for reference): weighed factors, each with its reason (PlanDoctrine attack.compareWeights);
 * - by night, the Night March chart from the Assy Area to the FUP (NightMarchRead: legs, bearings, paces, timings back
 *   from H, his night-sight and thermal rings).
 *
 * No ArcGIS, no DOM: the ground through PlanFit's `PlanGround`. What the ground cannot answer stays "unchecked".
 */
import type { DoctrineSet, Recipe } from './PlanRecipes';
import { tamBreach, type EngrType } from './PlanEngr';
import { doctrineAt, resolveRange } from './PlanRecipes';
import type { Check, CheckState, SolveResult, XY } from './PlanSolve';
import { liftRings } from './PlanSolve';
import { coverPct } from './PlanCoverage';
import { toLocal, toWorld, type FitFrame, type PlanGround } from './PlanFit';
import { footKmh, type TerrainKind } from './PlanContext';
import { nightMarchChart, type NightMarchChart, type Rules as NmRules } from '../NightMarch/NightMarchRead';
import type { PlProbe } from '../PlatoonGuide/PlatoonGuideRead';

const P = (x: number, y: number): XY => ({ x, y });
const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const centre = (pts: XY[]) => P(pts.reduce((a, p) => a + p.x, 0) / pts.length, pts.reduce((a, p) => a + p.y, 0) / pts.length);
const ext = (pts: XY[]) => ({ x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) });
const WATER = new Set([4, 5, 20, 21, 22, 46]);
const LINEAR = new Set([20, 21, 22, 24, 25, 28, 34, 35, 36, 37, 38, 46, 47]);
const ROADS = new Set([34, 35, 36, 37, 38]);
const hm = (min: number) => { const a = Math.abs(Math.round(min)); return `${Math.floor(a / 60)} h ${String(a % 60).padStart(2, '0')}`; };
export const hRelText = (min: number) => (Math.round(min) === 0 ? 'H' : min < 0 ? `H-${hm(min)}` : `H+${Math.round(min)} min`);

export interface AttackFind {
  /** Plan-metre moves by role (the FUP and the units laid from it, the SL, the Assy Area, the BOF's Coy). */
  nudges: Record<string, XY>;
  /** Slots laid afresh: the BOF re-sited round the objective, facing it. */
  geom: Record<string, { pts: XY[]; base?: { start: XY; mid: XY; end: XY } }>;
  /** The axis from the SL to just inside the objective's near edge (PlanFit bends it round NO-GO). */
  axis: XY[] | null;
  /** The route on foot from the Assy Area to the FUP, plan metres; null when it is not found (straight then). */
  route: XY[] | null;
  /** The narrows (defiles) on that route, plan metres, with their width (the avenue finder's chokes). */
  routeChokes?: { at: XY; widthM: number; label: string }[];
  rows: Check[];
}

const num = (doc: DoctrineSet, path: string, fb: number) => { const r = resolveRange(doc, doctrineAt(doc, path)); return r ? (r[0] + r[1]) / 2 : fb; };

/** The extent of an axis-aligned box along a unit direction from its centre. */
const extentAlong = (b: ReturnType<typeof ext>, u: XY) => Math.min(Math.abs(u.x) > 1e-9 ? (b.x1 - b.x0) / 2 / Math.abs(u.x) : Infinity, Math.abs(u.y) > 1e-9 ? (b.y1 - b.y0) / 2 / Math.abs(u.y) : Infinity);

/**
 * The finders. `res` is the recipe solved with the user's own moves only; the frame is the attack's (y toward the
 * objective). Every move is kept small and said; without sight data a place stays where the recipe put it.
 */
/** The fire lifts the assault is covered to (PlanSolve.liftRings, IC s66 para 7 e (1) pp 304-305), re-exported here. */
export { liftRings };

/**
 * `night`: the FUP band (1000-1200 m) and the SL at the FUP forward edge are night rules (IC s68 para 12 e (1) p 333,
 * para 13 a p 334; IBB S44 para 5 h p 201); by day the FUP is a covered place with no distance printed (IC s66 para 8 c
 * pp 307-308) and the SL is walked forward to a linear feature beyond the last fire lift (IC s66 para 8 d p 308). Null
 * (the light not known): the night rules, the safe side.
 */
export function findAttackSpots(res: SolveResult, f: FitFrame, g: PlanGround, doc: DoctrineSet, night: boolean | null = null): AttackFind {
  const byNight = night !== false;
  const out: AttackFind = { nudges: {}, geom: {}, axis: null, route: null, rows: [] };
  const item = (role: string) => res.items.find((i) => i.role === role);
  const obj = item('obj'), fup = item('fup'), sl = item('sl'), bof = item('bof'), assy = item('assy');
  if (!obj || !fup) return out;
  const W = (p: XY) => toWorld(f, p);
  const foot = g.going('dismounted');
  const bad = (p: XY) => { const w = W(p); const c = g.cls(w.x, w.y); return c !== null && (foot.nogo.has(c) || WATER.has(c)); };
  const sightFrac = (from: XY, eye: number, to: XY[], tgt: number): number | null => {
    if (!g.sight) return null;
    const a = W(from);
    const ps = to.map((p) => { const b = W(p); return g.sight!(a.x, a.y, eye, b.x, b.y, tgt); }).filter((p): p is number => p !== null);
    return ps.length >= Math.min(3, to.length) ? ps.filter((p) => p >= 0.5).length / ps.length : null;
  };
  const ob = ext(obj.pts), O = centre(obj.pts);
  const objPts = [O, P(ob.x0, ob.y0), P(ob.x1, ob.y0), P(ob.x0, ob.y1), P(ob.x1, ob.y1), P(O.x, ob.y0), P(O.x, ob.y1), P(ob.x0, O.y), P(ob.x1, O.y)];
  const move = (roles: string[], d: XY) => { for (const r of roles) if (res.items.some((i) => i.role === r)) out.nudges[r] = P((out.nudges[r]?.x ?? 0) + d.x, (out.nudges[r]?.y ?? 0) + d.y); };

  // ── the FUP: swung round the objective (and 100 m in or out) into ground hidden from it, off NO-GO ────────────────
  const F0 = centre(fup.pts);
  const v0 = P(F0.x - O.x, F0.y - O.y), R0 = Math.hypot(v0.x, v0.y), a0 = Math.atan2(v0.x, v0.y);
  const sw = num(doc, 'attack.fupSearchDeg', 20);
  let best: { F: XY; cost: number; seen: number | null; dA: number; dR: number; pull: number } | null = null;
  const band = resolveRange(doc, doctrineAt(doc, 'attack.fupFromObjM')) ?? [1000, 1200];
  const gapOf = (pts: XY[]) => Math.min(...pts.map((p) => Math.hypot(Math.max(0, ob.x0 - p.x, p.x - ob.x1), Math.max(0, ob.y0 - p.y, p.y - ob.y1))));
  let fupNogo = 0, fupTried = 0;
  const fupPts = 1 + fup.pts.length;
  for (const dAdeg of [0, -5, 5, -10, 10, -15, 15, -20, 20].filter((d) => Math.abs(d) <= sw)) for (const dR of [0, -100, 100]) {
    const a = a0 + (dAdeg * Math.PI) / 180;
    let R = R0 + dR, F = P(O.x + R * Math.sin(a), O.y + R * Math.cos(a));
    let pts = [F, ...fup.pts.map((p) => P(p.x + F.x - F0.x, p.y + F.y - F0.y))];
    // by night: swinging round the objective's corner brings the FUP nearer its edge: keep it 1000-1200 m off (IBB S44
    // para 5 h p 201; IC s68 para 12 e (1) p 333); by day no distance is printed (IC s66 para 8 c pp 307-308): it stays as laid
    const gap0 = gapOf(pts);
    if (!byNight) { /* by day: no band */ }
    else if (gap0 < band[0]) { R += band[0] - gap0 + 1; F = P(O.x + R * Math.sin(a), O.y + R * Math.cos(a)); pts = [F, ...fup.pts.map((p) => P(p.x + F.x - F0.x, p.y + F.y - F0.y))]; }
    // one laid farther out (a smaller objective than the layout was drawn for: a Coy's Pl locality) comes in to the band
    else if (gap0 > band[1]) { R -= gap0 - (band[0] + band[1]) / 2; F = P(O.x + R * Math.sin(a), O.y + R * Math.cos(a)); pts = [F, ...fup.pts.map((p) => P(p.x + F.x - F0.x, p.y + F.y - F0.y))]; }
    if (byNight && gapOf(pts) > band[1] + 50) continue;
    const nogo = pts.filter(bad).length;
    if (nogo >= 2) { fupNogo++; continue; }
    fupTried++;
    const seen = sightFrac(O, 2, pts, 1.7);
    const cost = (seen ?? 0.5) * 10 + Math.abs(dAdeg) / 10 + Math.abs(dR) / 200 + nogo * 3;
    if (!best || cost < best.cost) best = { F, cost, seen, dA: dAdeg, dR, pull: Math.round(R0 + dR - R) };
  }
  const F1 = best ? best.F : F0;
  if (!best && fupNogo && !fupTried) out.rows.push({ name: 'FUP finder', st: 'warn', reason: `every place within ${sw}° and 100 m of the FUP is NO-GO on foot: the FUP stays where the recipe put it; find one on the ground` });
  else if (!best && !fupNogo && !fupTried) out.rows.push({ name: 'FUP finder', st: 'warn', reason: `no place within ${sw}° of the FUP lies ${fmtM(band[0])}-${fmtM(band[1])} off the Obj (by night: IBB p 201, IC s68 para 12 e (1) p 333): the FUP stays where the recipe put it` });
  else if (!best || best.seen === null) out.rows.push({ name: 'FUP finder', st: 'unchecked', reason: g.sight ? 'the ground round the FUP is not loaded' : 'no sight data in the bundle: the FUP stays where the recipe put it' });
  else {
    const d = P(F1.x - F0.x, F1.y - F0.y);
    if (dist(F1, F0) > 1) move(['fup', 'asltL', 'asltR', 'res', 'hq', 'fu1', 'fu2'], d);
    out.rows.push(best.seen < 0.5
      ? { name: 'FUP finder', st: 'pass', reason: `${dist(F1, F0) > 1 ? `moved ${fmtM(dist(F1, F0))} (${[best.dA ? `${Math.abs(best.dA)}° ${best.dA > 0 ? 'clockwise' : 'anti-clockwise'} round the Obj` : '', best.dR ? `${Math.abs(best.dR)} m ${best.dR > 0 ? 'further out' : 'nearer'}` : '', Math.abs(best.pull) > 20 ? `${fmtM(Math.abs(best.pull))} ${best.pull > 0 ? 'in' : 'out'} to ${fmtM(band[0])}-${fmtM(band[1])} off the Obj, by night: IBB p 201, IC s68 para 12 e (1) p 333` : ''].filter(Boolean).join(', ') || 'a short way'}) ` : ''}into ground likely hidden from the Obj (${Math.round(best.seen * fupPts)} of ${fupPts} points seen); IBB p173: not observed${byNight ? '' : '; by day no distance is printed, a covered FUP (IC s66 para 8 c pp 307-308)'}` }
      : { name: 'FUP finder', st: 'warn', reason: `${dist(F1, F0) > 1 ? `moved ${fmtM(dist(F1, F0))} (${[best.dA ? `${Math.abs(best.dA)}° ${best.dA > 0 ? 'clockwise' : 'anti-clockwise'} round the Obj` : '', best.dR ? `${Math.abs(best.dR)} m ${best.dR > 0 ? 'further out' : 'nearer'}` : '', Math.abs(best.pull) > 20 ? `${fmtM(Math.abs(best.pull))} ${best.pull > 0 ? 'in' : 'out'} to ${fmtM(band[0])}-${fmtM(band[1])} off the Obj, by night: IBB p 201, IC s68 para 12 e (1) p 333` : ''].filter(Boolean).join(', ') || 'a short way'}) ` : ''}no ground within ${sw}° and 100 m of it is hidden from the Obj (${Math.round(best.seen * 100)} % seen at best): form up by night or under smoke` });
  }

  // ── the start line: a linear feature square to the axis, nothing between it and the objective ────────────────────
  const u = (() => { const d = dist(O, F1) || 1; return P((O.x - F1.x) / d, (O.y - F1.y) / d); })();
  const wv = P(u.y, -u.x);
  const near = extentAlong(ob, u);
  const toEdge = (S: XY) => dist(S, O) - near;
  const clearAhead = (S: XY) => { const L = toEdge(S); for (let t = 50; t < L; t += 50) if (bad(P(S.x + u.x * t, S.y + u.y * t))) return false; return true; };
  const linearAcross = (S: XY) => {
    let known = 0, hit = 0;
    for (let k = -4; k <= 4; k++) {
      let kk = false, h = false;
      for (const along of [-12, 0, 12]) {
        const p = P(S.x + wv.x * k * 75 + u.x * along, S.y + wv.y * k * 75 + u.y * along);
        const w = W(p); const c = g.cls(w.x, w.y);
        if (c === null) continue;
        kk = true; if (LINEAR.has(c)) h = true;
      }
      if (kk) { known++; if (h) hit++; }
    }
    return known >= 5 ? hit / known : null;
  };
  const S0 = sl ? centre(sl.pts) : P(F1.x + u.x * 200, F1.y + u.y * 200);
  // the furthest lift of the fire the plan has (all of them without its own artillery)
  const liftMax = Math.max(...liftRings(res, doc).map(([, r]) => r));
  let Sfin: XY;
  if (byNight) {
    // by night the SL is, in many cases, the FUP forward edge (IC s68 para 13 a p 334), the FUP and SL out of the En
    // direct-fire reach: in the plains 1000-1200 m from the Obj (IC s68 para 12 e (1) p 333); never nearer than band[0]
    const fwd = Math.max(0, ...fup.pts.map((p) => (p.x - F0.x) * u.x + (p.y - F0.y) * u.y));
    const gapAt = (tt: number) => toEdge(P(F1.x + u.x * tt, F1.y + u.y * tt));
    let tN = fwd;
    const pulled = gapAt(tN) < band[0] - 1;
    if (pulled) tN -= band[0] - gapAt(tN);
    Sfin = P(F1.x + u.x * tN, F1.y + u.y * tN);
    if (sl) move(['sl'], P(Sfin.x - S0.x, Sfin.y - S0.y));
    const inside = tN < -1;
    const clear = clearAhead(Sfin);
    out.rows.push({
      name: 'SL finder', st: inside || !clear ? 'warn' : 'pass',
      reason: `by night at the FUP forward edge (IC s68 para 13 a p 334: in many cases the SL), ${fmtM(Math.max(0, toEdge(Sfin)))} from the Obj${pulled ? `, held back to stay ${fmtM(band[0])} out` : ''}: FUP and SL out of the En direct-fire reach, ${fmtM(band[0])}-${fmtM(band[1])} in the plains (IC s68 para 12 e (1) p 333)${inside ? ': the FUP itself lies nearer than that: move it out' : ''}${clear ? '' : '; NO-GO lies between it and the Obj (IBB p 174: never behind an obstacle)'}; marked by the FUP centre line and minimum marking material (IC s68 para 12 f p 333)`,
    });
  } else {
    // by day: as close to the En as possible, not under observed fire (IC s66 para 8 d p 308): walked forward to a linear
    // feature, beyond the furthest fire lift (IC s66 para 7 e (1) pp 304-305) with room to spare (attack.slBeyondLiftM, E)
    const slMinM = liftMax + num(doc, 'attack.slBeyondLiftM', 150);
    let S: XY | null = null, cover = 0, anyKnown = false;
    for (let t = 200; toEdge(P(F1.x + u.x * t, F1.y + u.y * t)) >= slMinM; t += 25) {
      const p = P(F1.x + u.x * t, F1.y + u.y * t);
      const c = linearAcross(p);
      if (c === null) continue;
      anyKnown = true;
      if (c >= 0.6 && clearAhead(p)) { S = p; cover = c; break; }
    }
    Sfin = S ?? P(F1.x + u.x * 200, F1.y + u.y * 200);
    if (sl) move(['sl'], P(Sfin.x - S0.x, Sfin.y - S0.y));
    out.rows.push(S ? { name: 'SL finder', st: 'pass', reason: `by day on a linear feature ${fmtM(dist(Sfin, F1))} ahead of the FUP centre, ${fmtM(toEdge(Sfin))} from the Obj (${Math.round(cover * 100)} % of it across the axis), nothing NO-GO between it and the Obj (IBB p 174: never behind an obstacle), beyond the last fire lift (${Math.round(liftMax)} m, IC s66 para 7 e (1) pp 304-305); as close to the En as possible and not under observed fire (IC s66 para 8 d p 308): confirm it is not seen` }
      : !anyKnown ? { name: 'SL finder', st: 'unchecked', reason: 'the ground between the FUP and the Obj is not loaded' }
      : { name: 'SL finder', st: 'warn', reason: 'no linear feature square to the axis with a clear run to the Obj: the SL 200 m ahead of the FUP, mark it with tape' });
  }
  out.axis = [Sfin, P(O.x - u.x * (near - 100), O.y - u.y * (near - 100))];

  // ── the BOF: off the axis (40-100°), 600-1100 m from the objective, where it sees most of it and stands higher ─────
  if (bof) {
    const back = Math.atan2(F1.x - O.x, F1.y - O.y);
    const rr = resolveRange(doc, doctrineAt(doc, 'attack.bofFromObjM')) ?? [600, 1100];
    const reach = num(doc, 'attack.bofRangeMaxM', 1189);
    const eO = (() => { const w = W(O); return g.elev(w.x, w.y); })();
    const segDist = (p: XY) => { const L = dist(F1, O) || 1; const t = Math.max(0, Math.min(1, ((p.x - F1.x) * (O.x - F1.x) + (p.y - F1.y) * (O.y - F1.y)) / (L * L))); return dist(p, P(F1.x + t * (O.x - F1.x), F1.y + t * (O.y - F1.y))); };
    let bb: { p: XY; score: number; view: number; rise: number; off: number } | null = null;
    // outside the objective's edge by bofOutsideObjM: a wide Obj puts the nearer rings inside it
    const outside = num(doc, 'attack.bofOutsideObjM', 300);
    for (const r of [rr[0], (rr[0] + rr[1]) / 2, rr[1], rr[1] + 250]) for (const offDeg of [40, 55, 70, 85, 100]) for (const sgn of [1, -1]) {
      const a = back + sgn * (offDeg * Math.PI) / 180;
      const p = P(O.x + r * Math.sin(a), O.y + r * Math.cos(a));
      if (bad(p) || segDist(p) < 250) continue;
      const boxD = Math.hypot(Math.max(0, ob.x0 - p.x, p.x - ob.x1), Math.max(0, ob.y0 - p.y, p.y - ob.y1));
      if (boxD > reach || boxD < outside) continue;
      const view = sightFrac(p, 2.5, objPts, 1.7);
      if (view === null) continue;
      const w = W(p); const e = g.elev(w.x, w.y);
      const rise = Number.isFinite(e) && Number.isFinite(eO) ? e - eO : 0;
      // nearer the middle of the BOF band is better (its middle, not a fixed 850 m)
      const score = view * 10 + Math.max(-2, Math.min(3, rise / 10)) - Math.abs(r - (rr[0] + rr[1]) / 2) / 500;
      if (!bb || score > bb.score) bb = { p, score, view, rise, off: offDeg };
    }
    if (!bb) out.rows.push({ name: 'BOF siter', st: 'unchecked', reason: g.sight ? 'the ground round the Obj is not loaded' : 'no sight data: the BOF stays where the recipe put it' });
    else {
      const p = bb.p, d = dist(p, O) || 1, to = P((O.x - p.x) / d, (O.y - p.y) / d), side = P(to.y, -to.x);
      const baseL = bof.base ? dist(bof.base.start, bof.base.end) : 400;
      out.geom.bof = { pts: [P(p.x + to.x * 300, p.y + to.y * 300)], base: { start: P(p.x - side.x * baseL / 2, p.y - side.y * baseL / 2), mid: p, end: P(p.x + side.x * baseL / 2, p.y + side.y * baseL / 2) } };
      const bc = item('bofCoy');
      if (bc) move(['bofCoy'], P(p.x - bc.pts[0].x, p.y - bc.pts[0].y));
      out.rows.push({ name: 'BOF siter', st: bb.view >= 0.6 ? 'pass' : bb.view > 0 ? 'warn' : 'fail', reason: `sited ${fmtM(dist(p, O))} from the Obj, ${bb.off}° off the axis, ${Math.round(bb.rise)} m ${bb.rise >= 0 ? 'higher' : 'lower'}, ${Math.round(bb.view * 9)} of 9 points of the Obj likely in view (§9.2: higher than and to the flank of the assault, seeing the whole Obj)${bb.view < 0.6 ? ': confirm a better fire position by recce' : ''}` });
    }
  }

  // ── the Assy Area: 1-5 miles back, hidden from the objective, a road for entry and exit, off NO-GO ───────────────
  if (assy) {
    const A0 = centre(assy.pts);
    const back = Math.atan2(F1.x - O.x, F1.y - O.y);
    const band = resolveRange(doc, doctrineAt(doc, 'attack.assyFromObjM')) ?? [1600, 8000];
    const access = num(doc, 'attack.assyAccessM', 300);
    let ba: { A: XY; cost: number; seen: number | null; road: boolean; dd: number } | null = null;
    // the distances tried: every 1 km across the band (its ends included), so a narrowed band is still searched
    const dds = [...new Set([band[0], ...[2500, 3500, 4500, 5500, 7000].filter((x) => x > band[0] && x < band[1]), band[1]].map((x) => Math.round(x)))];
    let assyNogo = 0;
    for (const dd of dds) for (const offDeg of [0, -15, 15, -30, 30]) {
      const a = back + (offDeg * Math.PI) / 180;
      const A = P(O.x + dd * Math.sin(a), O.y + dd * Math.cos(a));
      const cells = [A, P(A.x - 300, A.y), P(A.x + 300, A.y), P(A.x, A.y - 200), P(A.x, A.y + 200)];
      const nb = cells.filter(bad).length;
      if (nb >= 2) { assyNogo++; continue; }
      const seen = sightFrac(O, 5, cells, 3);
      let road = false;
      for (let k = 0; k < 8 && !road; k++) for (let r = 0; r <= access; r += 50) {
        const w = W(P(A.x + r * Math.cos((k * Math.PI) / 4), A.y + r * Math.sin((k * Math.PI) / 4)));
        const c = g.cls(w.x, w.y);
        if (c !== null && ROADS.has(c)) { road = true; break; }
      }
      // outside his thermal sights (NightMarchDoctrine 4 km) where hidden ground allows
      const cost = (seen ?? 0.5) * 10 + (road ? 0 : 3) + nb * 4 + dd / 4000 + (dd < num(doc, 'attack.assyPreferM', 4000) ? 2 : 0);
      if (!ba || cost < ba.cost) ba = { A, cost, seen, road, dd };
    }
    if (!ba && assyNogo) out.rows.push({ name: 'Assy finder', st: 'warn', reason: `every place tried ${fmtM(dds[0])}-${fmtM(dds[dds.length - 1])} behind the Obj is NO-GO: the Assy Area stays where the recipe put it; find one on the ground` });
    else if (!ba || ba.seen === null) out.rows.push({ name: 'Assy finder', st: 'unchecked', reason: g.sight ? 'the ground behind is not loaded' : 'no sight data: the Assy Area stays where the recipe put it' });
    else {
      move(['assy'], P(ba.A.x - A0.x, ba.A.y - A0.y));
      const st: CheckState = ba.seen < 0.5 && ba.road ? 'pass' : 'warn';
      out.rows.push({ name: 'Assy finder', st, reason: `${fmtM(ba.dd)} from the Obj (IBB p 180: 1-5 miles), ${ba.seen < 0.5 ? 'likely hidden from it' : `${Math.round(ba.seen * 100)} % likely seen from it: disperse and camouflage`}, ${ba.road ? `a road within ${access} m for entry and exit` : 'no road within reach: plan the vehicles\' entry and exit'}` });
    }
    // the route on foot from the Assy Area to the FUP, round NO-GO
    const Afin = P(A0.x + (out.nudges.assy?.x ?? 0), A0.y + (out.nudges.assy?.y ?? 0));
    const av = g.avenues?.(W(Afin), W(F1), 300, 'dismounted');
    const path = av?.[0]?.path;
    out.route = simplify(path && path.length >= 2 ? [Afin, ...path.slice(1, -1).map((w) => toLocal(f, w)), F1] : [Afin, F1], num(doc, 'attack.routeToleranceM', 75));
    out.routeChokes = (av?.[0]?.chokes ?? []).map((c) => ({ at: toLocal(f, c.at), widthM: c.widthM, label: c.label }));
  }
  return out;
}

/** Douglas-Peucker: the fewest legs within `tol` metres of the route (a night march is marched leg by leg on a bearing). */
export function simplify(pts: XY[], tol: number): XY[] {
  if (pts.length <= 2) return pts;
  const a = pts[0], b = pts[pts.length - 1], L = dist(a, b) || 1;
  let worst = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i].x - a.x) * (b.y - a.y) - (pts[i].y - a.y) * (b.x - a.x)) / L;
    if (d > worst) { worst = d; at = i; }
  }
  return worst <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

// ── the H-hour sum ─────────────────────────────────────────────────────────────────────────────────────────────────
export interface HStep { label: string; distM: number; min: number; /** Minutes from H at its start (negative before H). */ at: number }
export interface HSum {
  steps: HStep[];
  lifts: { label: string; rM: number; at: number }[];
  /** Minutes before H to leave the Assy Area. */
  leaveBeforeH: number;
  objAt: number;
  loeAt: number | null;
  night: boolean;
  /** The approach march's ground (null when it was walked as open ground). */
  slowPct: number | null;
  /** The assault's pace, minutes a 100 m, slowed by the SLOW-GO share of the axis. */
  paceMinPer100m: number;
  assaultSlowPct: number;
  /** A two-phase attack: Obj 1 taken, the follow-up Coys' move to FUP 2, H2 (crossing SL 2), Obj 2. */
  phase2?: Phase2Times;
  /** A third phase: obj1At = Obj 2 taken, h2At = H3, obj2At = on Obj 3. */
  phase3?: Phase2Times;
  /** Phase 1's assault uphill in mountains (MW Annex F pp 311-313): slant distance and the climb on the covering fire. */
  uphill?: Uphill;
  /** Minutes of fighting on the last Obj (attack.fightOnObjMin, Understanding Aprc p 21; the walk through it when longer). */
  fightMin?: number;
  /** The final reorganisation, minutes (attack.reorgMin, Understanding Aprc p 24). */
  reorgMin?: number;
  /** Minutes from H: the op done and reorganised (the last Obj fought through, the LOE, the reorganisation). */
  doneAt?: number;
  /** Tanks with the attack (PlanTanks.addTankTimes): minutes from H they leave FUP (Tks), reach the assault line or fire posns, and are on the Obj (close sp). */
  tanks?: { mode: string; leaveAt: number; atAt: number; onObjAt: number | null; lengthM: number };
}

export interface Phase2Times {
  /** Minutes from H: Obj 1 taken (through it: the success signal), H2 (crossing SL 2), on Obj 2. */
  obj1At: number; h2At: number; obj2At: number;
  /** From Obj 1 taken to H2: the time he has to react (IBB p176 c). */
  gapMin: number;
  marchM: number; marchMin: number;
  lifts: { label: string; rM: number; at: number }[];
  paceMinPer100m: number;
  /** Uphill in mountains (MW Annex F pp 311-313): the climb from this phase's SL to its Obj. */
  uphill?: Uphill;
  /** Phase 3 only: the Coys that attack it already fought for Obj 1 (A, B Coys again: no fresh troops left). */
  recycled?: boolean;
  /** Phase 3 only: the plan is on mountain ground (recycled troops are then judged by MW pp 210-215). */
  mountain?: boolean;
}

/**
 * An assault uphill in mountains, MW Annex F pp 311-313 (timed programme in hilly terrain): the height climbed from the
 * SL (A) to where the assault meets the Obj (B), the angle of slope, the slant factor (slant over horizontal distance,
 * 1 / cos of the angle: the book's table 30° 1.16 ... 70° 2.93) and the minutes the climb adds to the covering fire (one
 * hour for every 350 m, para 3 c).
 */
export interface Uphill { dh: number; deg: number; factor: number; climbMin: number }

/** The point `m` along a polyline from its first point (its last point when the line is shorter). */
function pointAlong(pts: XY[], m: number): XY {
  let left = Math.max(0, m);
  for (let i = 1; i < pts.length; i++) {
    const L = dist(pts[i - 1], pts[i]);
    if (L >= left && L > 0) return P(pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * left) / L, pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * left) / L);
    left -= L;
  }
  return pts[pts.length - 1];
}

/** Walk a plan-metre polyline: metres on GO and SLOW-GO on foot (unknown counted GO), metres climbed and descended. */
function walk(pts: XY[], f: FitFrame, g: PlanGround) {
  const foot = g.going('dismounted');
  let goM = 0, slowM = 0, climb = 0, descent = 0, lastE = NaN, known = 0, n = 0;
  for (let i = 1; i < pts.length; i++) {
    const L = dist(pts[i - 1], pts[i]), steps = Math.max(1, Math.ceil(L / 50));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const w = toWorld(f, P(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t));
      const c = g.cls(w.x, w.y), e = g.elev(w.x, w.y);
      if (Number.isFinite(e)) { if (Number.isFinite(lastE)) { if (e > lastE) climb += e - lastE; else descent += lastE - e; } lastE = e; }
      n++;
      if (c !== null) known++;
      if (c !== null && foot.caution.has(c)) slowM += L / steps; else goM += L / steps;
    }
  }
  return { goM, slowM, climb, descent, known: n ? known / n : 0 };
}

/** Along an axis from its tail to the objective's near edge (the part of it outside the box). */
function assaultDist(ax: XY[], ob: ReturnType<typeof ext>): number {
  const toEdge = (p: XY) => Math.hypot(Math.max(0, ob.x0 - p.x, p.x - ob.x1), Math.max(0, ob.y0 - p.y, p.y - ob.y1));
  let D = 0;
  for (let i = 1; i < ax.length; i++) {
    const a = ax[i - 1], b = ax[i], L = dist(a, b);
    if (toEdge(b) > 0) { D += L; continue; }
    // the part of this leg outside the objective
    let lo = 0, hi = 1;
    for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (toEdge(P(a.x + (b.x - a.x) * m, a.y + (b.y - a.y) * m)) > 0) lo = m; else hi = m; }
    D += L * lo;
    break;
  }
  return D;
}
/** A route cut where it first comes within `m` of a box (the follow-up Coys' waiting place); [null, route] when never. */
function splitAtGap(route: XY[], ob: ReturnType<typeof ext>, m: number): [XY[] | null, XY[]] {
  const gap = (p: XY) => Math.hypot(Math.max(0, ob.x0 - p.x, p.x - ob.x1), Math.max(0, ob.y0 - p.y, p.y - ob.y1));
  if (gap(route[0]) <= m) return [null, route];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], k = Math.max(1, Math.ceil(dist(a, b) / 25));
    for (let s = 1; s <= k; s++) {
      const p = P(a.x + ((b.x - a.x) * s) / k, a.y + ((b.y - a.y) * s) / k);
      if (gap(p) <= m) return [[...route.slice(0, i), p], [p, ...route.slice(i)]];
    }
  }
  return [null, route];
}
const dirOf = (ax: XY[]) => { const e = ax[ax.length - 1], s = ax[Math.max(0, ax.length - 2)], d = dist(e, s) || 1; return P((e.x - s.x) / d, (e.y - s.y) / d); };

/**
 * The H-hour sum for a solved attack: leave the Assy Area, march to the FUP (day or night rates for the ground, IBB
 * p 18, + the spare), form up, FUP to the SL (H = crossing the SL), the assault at its pace, the fire lifting at each
 * ring, the objective, the LOE.
 */
export function attackTimes(res: SolveResult, f: FitFrame | null, g: PlanGround | null, doc: DoctrineSet, kind: TerrainKind, night: boolean, route: XY[] | null, route2: XY[] | null = null, route3: XY[] | null = null): HSum | null {
  const item = (role: string) => res.items.find((i) => i.role === role);
  const obj = item('obj'), fup = item('fup'), sl = item('sl'), axis = item('axis'), loe = item('loe'), assy = item('assy');
  if (!obj || !fup || !axis) return null;
  const day = footKmh(doc, kind);
  const go = night ? num(doc, `attack.nightFootKmh.${kind}`, num(doc, 'attack.nightFootKmh.plains', 3)) : day.go;
  const slow = go * (day.slow / day.go);
  const spare = num(doc, 'attack.spareFactor', 0.15);
  // the own assault pace, 100 m in 3 min (Understanding Aprc p 20; the Foxland 4 min of IC s114 p 684 is the En's)
  const pace = num(doc, 'attack.assaultMinPer100m', 3);
  // MW p 48, p 81 (pdf 82), p 309: + 30-60 min per 300 m of ascent and per 600 m of descent
  const climbPer = kind === 'mountain' ? num(doc, 'terrain.kinds.mountain.ascentMinPer300m', 45) / 300 : 0;
  const descPer = kind === 'mountain' ? num(doc, 'terrain.kinds.mountain.descentMinPer600m', 45) / 600 : 0;
  const leg = (pts: XY[]) => {
    if (f && g) { const w = walk(pts, f, g); return { m: w.goM + w.slowM, min: ((w.goM / 1000) / go + (w.slowM / 1000) / slow) * 60 + w.climb * climbPer + w.descent * descPer, slowPct: w.goM + w.slowM ? (100 * w.slowM) / (w.goM + w.slowM) : 0, known: w.known }; }
    const m = pts.slice(1).reduce((a, p, i) => a + dist(pts[i], p), 0);
    return { m, min: (m / 1000 / go) * 60, slowPct: null as number | null, known: 0 };
  };
  const F = centre(fup.pts), S = sl ? centre(sl.pts) : axis.pts[0], O = centre(obj.pts), ob = ext(obj.pts);
  const A = assy ? centre(assy.pts) : null;
  const l1 = A ? leg(route && route.length >= 2 ? route : [A, F]) : null;
  const l1min = l1 ? Math.round(l1.min * (1 + spare)) : 0;
  // in the FUP: a Coy no more than five minutes (IC s66 para 13 f p 312)
  const fupMin = Math.round(num(doc, 'attack.fupMin', 5));
  const l2 = leg([F, S]);
  // the assault from the SL to the objective's near edge, along the axis as laid
  const ax = axis.pts;
  const D = assaultDist(ax, ob);
  const depth = 2 * extentAlong(ob, dirOf(ax));
  // the ground slows the assault: its SLOW-GO share along the axis at the day ratio of SLOW-GO to GO
  const paceOn = (pts: XY[]) => {
    const w = f && g ? walk(pts, f, g) : null;
    const share = w && w.goM + w.slowM > 0 ? w.slowM / (w.goM + w.slowM) : 0;
    return { share, pace: pace * (1 - share + share * (day.go / day.slow)) };
  };
  const { share: slowShare, pace: paceEff } = paceOn(ax);
  const rings = liftRings(res, doc);
  // Uphill in mountains (MW Annex F pp 311-313, timed programme in hilly terrain): the assault covers the slant distance,
  // the horizontal distance off the map times the factor for the angle of slope (1 / cos: the book's table 30° 1.16 ...
  // 70° 2.93), and the covering fire is lengthened by one hour for every 350 m of climb from the SL (A) to the Obj (B);
  // the safe distances are unchanged (para 1). Read from the elevation: without it, or going down, timed on the flat.
  const per350 = num(doc, 'terrain.kinds.mountain.uphillCoverMinPer350m', 60);
  const uphillOf = (axPts: XY[], Dh: number): Uphill | undefined => {
    if (kind !== 'mountain' || !f || !g || Dh <= 0 || axPts.length < 2) return undefined;
    const a = toWorld(f, axPts[0]), b = toWorld(f, pointAlong(axPts, Dh));
    const ea = g.elev(a.x, a.y), eb = g.elev(b.x, b.y);
    if (!Number.isFinite(ea) || !Number.isFinite(eb) || eb - ea < 1) return undefined;
    const dh = eb - ea;
    return { dh: Math.round(dh), deg: Math.round((Math.atan2(dh, Dh) * 180) / Math.PI), factor: Math.round((Math.hypot(Dh, dh) / Dh) * 100) / 100, climbMin: Math.round((dh / 350) * per350) };
  };
  // minutes from the phase's H: `at` a point m along the assault (the climb spread along it, level beyond the Obj's
  // edge); `lift` the fire lifting at a ring r: (slant - safe distance) in hundreds of metres x the rate, + the climb
  // (Annex F para 3 b, c). With no climb both are the flat pace.
  const clock = (Dh: number, pc: number, up: Uphill | undefined) => {
    const F = up?.factor ?? 1, c = up?.climbMin ?? 0;
    return {
      at: (m: number) => { const x = Math.max(0, m); return Math.round(x <= Dh ? ((x * F) / 100) * pc + (Dh > 0 ? (c * x) / Dh : 0) : ((Dh * F) / 100) * pc + c + ((x - Dh) / 100) * pc); },
      lift: (r: number) => Math.round((Math.max(0, Dh * F - r) / 100) * pc + c),
    };
  };
  const up1 = uphillOf(ax, D);
  const c1 = clock(D, paceEff, up1);
  const atD = c1.at;
  const slantM = (Dh: number, up: Uphill | undefined) => Math.round(Dh * (up?.factor ?? 1));
  const upLbl = (up: Uphill | undefined) => (up ? ` (uphill ${up.dh} m, slant)` : '');
  const steps: HStep[] = [];
  const before = l1min + fupMin + Math.round(l2.min);
  if (l1 && A) steps.push({ label: `Assy Area to the FUP${night ? ' (night)' : ''}`, distM: Math.round(l1.m), min: l1min, at: -before });
  steps.push({ label: 'Form up', distM: 0, min: fupMin, at: -before + l1min });
  steps.push({ label: 'FUP to the SL', distM: Math.round(l2.m), min: Math.round(l2.min), at: -Math.round(l2.min) });
  // a two-phase attack (PlanPhase): Obj 1, then the follow-up Coys round it onto Obj 2; the LOE beyond Obj 2
  const obj2 = item('obj2'), axis2 = item('axis2'), fup2 = item('fup2'), sl2 = item('sl2');
  const two = !!(obj2 && axis2 && fup2);
  steps.push({ label: `${two ? 'Assault: SL to Obj 1' : 'Assault: SL to the Obj'}${upLbl(up1)}`, distM: slantM(D, up1), min: atD(D), at: 0 });
  steps.push({ label: two ? 'Through Obj 1' : 'Through the Obj', distM: Math.round(depth), min: atD(depth), at: atD(D) });
  let phase2: Phase2Times | undefined;
  let phase3: Phase2Times | undefined;
  let loeAt: number | null = null;
  // the last objective: reached at, walked through in, its phase (1: Obj 1 alone; 2: Obj 2 or Obj 3)
  let last = { reach: atD(D), through: atD(D + depth) - atD(D), ph: 1 };
  if (obj2 && axis2 && fup2) {
    // the follow-up Coys stay in the FUP until Obj 1 is taken (IBB p204 (7)), then go round it to FUP 2
    const t1 = atD(D + depth);
    const F2 = centre(fup2.pts), S2 = sl2 ? centre(sl2.pts) : axis2.pts[0];
    const way = route2 && route2.length >= 2 ? route2 : [F, F2];
    // 'behind' (IBB p186 h(2)): they follow the assault from H and wait 500-750 m short of Obj 1 on their way
    const waitAt = String(doctrineAt(doc, 'attack.phase2.waitAt') ?? 'fup');
    const [pre, post] = waitAt === 'behind' ? splitAtGap(way, ob, num(doc, 'attack.phase2.followUpBehindM', 625)) : [null, way];
    const l0 = pre ? leg(pre) : null;
    const m0 = l0 ? Math.round(l0.min * (1 + spare)) : 0;
    const go2 = Math.max(t1, m0);
    const l3 = leg(post);
    const m2 = Math.round(l3.min * (1 + spare));
    const fm2 = Math.round(num(doc, 'attack.phase2.fupMin', 5));
    const l4 = leg([F2, S2]);
    const h2 = go2 + m2 + fm2 + Math.round(l4.min);
    const ob2 = ext(obj2.pts), D2 = assaultDist(axis2.pts, ob2), depth2 = 2 * extentAlong(ob2, dirOf(axis2.pts));
    const p2 = paceOn(axis2.pts).pace;
    const up2 = uphillOf(axis2.pts, D2);
    const c2 = clock(D2, p2, up2);
    const at2 = (m: number) => h2 + c2.at(m);
    if (l0) steps.push({ label: 'Follow-up Coys close up behind the assault', distM: Math.round(l0.m), min: m0, at: 0 });
    steps.push({ label: `Follow-up Coys: ${l0 ? 'on' : 'FUP'} to FUP 2${night ? ' (night)' : ''}`, distM: Math.round(l3.m), min: m2, at: go2 });
    steps.push({ label: 'Form up at FUP 2', distM: 0, min: fm2, at: go2 + m2 });
    steps.push({ label: sl2 ? 'FUP 2 to SL 2' : 'FUP 2 to PH-I (Ph 2 SL)', distM: Math.round(l4.m), min: Math.round(l4.min), at: go2 + m2 + fm2 });
    steps.push({ label: `Assault: ${sl2 ? 'SL 2' : 'PH-I'} to Obj 2 (H2)${upLbl(up2)}`, distM: slantM(D2, up2), min: at2(D2) - h2, at: h2 });
    steps.push({ label: 'Through Obj 2', distM: Math.round(depth2), min: at2(D2 + depth2) - at2(D2), at: at2(D2) });
    const obj3 = item('obj3'), axis3 = item('axis3'), fup3 = item('fup3'), sl3 = item('sl3');
    const loeDist2 = loe && !(obj3 && axis3 && fup3) ? Math.max(0, dist(centre(obj2.pts), centre(loe.pts)) - depth2 / 2) : null;
    if (loeDist2 !== null) {
      steps.push({ label: 'On to the LOE', distM: Math.round(loeDist2), min: at2(D2 + depth2 + loeDist2) - at2(D2 + depth2), at: at2(D2 + depth2) });
      loeAt = at2(D2 + depth2 + loeDist2);
    }
    last = { reach: at2(D2), through: at2(D2 + depth2) - at2(D2), ph: 2 };
    phase2 = { obj1At: t1, h2At: h2, obj2At: at2(D2), gapMin: h2 - t1, marchM: Math.round(l3.m), marchMin: m2, lifts: rings.map(([label, r]) => ({ label, rM: r, at: h2 + c2.lift(r) })), paceMinPer100m: Math.round(p2 * 10) / 10, ...(up2 ? { uphill: up2 } : {}) };
    // a third phase: from Obj 2 taken, the follow-up round it to FUP 3, H3, the assault onto Obj 3, the LOE beyond
    if (obj3 && axis3 && fup3) {
      const t2 = at2(D2 + depth2);
      const F3 = centre(fup3.pts), S3 = sl3 ? centre(sl3.pts) : axis3.pts[0];
      const way3 = route3 && route3.length >= 2 ? route3 : [F2, F3];
      const l5 = leg(way3);
      const m3 = Math.round(l5.min * (1 + spare));
      const l6 = leg([F3, S3]);
      const h3 = t2 + m3 + fm2 + Math.round(l6.min);
      const ob3 = ext(obj3.pts), D3 = assaultDist(axis3.pts, ob3), depth3 = 2 * extentAlong(ob3, dirOf(axis3.pts));
      const p3 = paceOn(axis3.pts).pace;
      const up3 = uphillOf(axis3.pts, D3);
      const c3 = clock(D3, p3, up3);
      const at3 = (m: number) => h3 + c3.at(m);
      steps.push({ label: `Phase 3 Coys: Obj 2 to FUP 3${night ? ' (night)' : ''}`, distM: Math.round(l5.m), min: m3, at: t2 });
      steps.push({ label: 'Form up at FUP 3', distM: 0, min: fm2, at: t2 + m3 });
      steps.push({ label: sl3 ? 'FUP 3 to SL 3' : 'FUP 3 to PH-II (Ph 3 SL)', distM: Math.round(l6.m), min: Math.round(l6.min), at: t2 + m3 + fm2 });
      steps.push({ label: `Assault: ${sl3 ? 'SL 3' : 'PH-II'} to Obj 3 (H3)${upLbl(up3)}`, distM: slantM(D3, up3), min: at3(D3) - h3, at: h3 });
      steps.push({ label: 'Through Obj 3', distM: Math.round(depth3), min: at3(D3 + depth3) - at3(D3), at: at3(D3) });
      const loeDist3 = loe ? Math.max(0, dist(centre(obj3.pts), centre(loe.pts)) - depth3 / 2) : null;
      if (loeDist3 !== null) {
        steps.push({ label: 'On to the LOE', distM: Math.round(loeDist3), min: at3(D3 + depth3 + loeDist3) - at3(D3 + depth3), at: at3(D3 + depth3) });
        loeAt = at3(D3 + depth3 + loeDist3);
      }
      last = { reach: at3(D3), through: at3(D3 + depth3) - at3(D3), ph: 2 };
      // who takes Obj 3: D Coy (the reserve) or A, B Coys again from Obj 1 (PlanPhase.threePhaseRecipe labels them)
      const recycled = /from Obj 1/i.test(item('fu3')?.label ?? '');
      phase3 = { obj1At: t2, h2At: h3, obj2At: at3(D3), gapMin: h3 - t2, marchM: Math.round(l5.m), marchMin: m3, lifts: rings.map(([label, r]) => ({ label, rM: r, at: h3 + c3.lift(r) })), paceMinPer100m: Math.round(p3 * 10) / 10, ...(up3 ? { uphill: up3 } : {}), recycled, mountain: kind === 'mountain' };
    }
  } else {
    const loeDist = loe ? Math.max(0, dist(O, centre(loe.pts)) - depth / 2) : null;
    if (loeDist !== null) {
      steps.push({ label: 'On to the LOE', distM: Math.round(loeDist), min: atD(loeDist), at: atD(D + depth) });
      loeAt = atD(D + depth + loeDist);
    }
  }
  const br = res.recipe.enMfAtk ? attackBreach(res.recipe, doc, night, undefined, kind) : null;
  if (br && br.h > 0) steps.unshift({ label: br.feasible ? `Engineers begin the lanes through the En minefield (${br.by})` : `Lanes through the En minefield: no engineer Pls grouped that breach (a Pl's time shown; group more engineers)`, distM: 0, min: Math.round(br.h * 60), at: -Math.round(br.h * 60) });
  steps.sort((a, b) => a.at - b.at);
  // the time the op needs: the fighting on the last Obj (Understanding Aprc p 21: Ph 1 1.5 h, Ph 2 1 h in a normal
  // defence; the walk through it when longer), on to the LOE, the final reorganisation (p 24: 40 min); by night it all
  // ends before daylight (IC s68 para 13 b p 334)
  const fight = (doctrineAt(doc, 'attack.fightOnObjMin') ?? {}) as Record<string, number>;
  const fightMin = Math.max(last.through, Math.round(last.ph === 1 ? fight.ph1 ?? 90 : fight.ph2 ?? 60));
  const reorgMin = Math.round(num(doc, 'attack.reorgMin', 40));
  const loeLeg = loeAt !== null ? Math.max(0, loeAt - (last.reach + last.through)) : 0;
  const doneAt = last.reach + fightMin + loeLeg + reorgMin;
  return {
    steps, lifts: rings.map(([label, r]) => ({ label, rM: r, at: c1.lift(r) })),
    leaveBeforeH: before, objAt: atD(D), loeAt, night, slowPct: l1?.slowPct ?? null,
    paceMinPer100m: Math.round(paceEff * 10) / 10, assaultSlowPct: Math.round(slowShare * 100), phase2, phase3,
    ...(up1 ? { uphill: up1 } : {}),
    fightMin, reorgMin, doneAt,
  };
}

// ── his minefield in front of the objective ────────────────────────────────────────────────────────────────────────────

/**
 * The recipe with his protective minefield in front of the Obj (IC s111.5: about 200 m in front of his localities; IC
 * s107: 250-300 m deep), across the axis where it enters the Obj, 600 m wide, hostile, with a Breach lane through it for
 * each assault Coy (2, 120 m apart). Its id gains `-amf`; the recipe passed in is not changed.
 */
export function withAttackMinefield(r: Recipe, doc: DoctrineSet): Recipe {
  if (r.task !== 'attack' || r.enMfAtk) return r;
  const obj = r.slots.find((s) => s.role === 'obj')?.shape?.rect, axis = r.slots.find((s) => s.role === 'axis')?.shape?.pts;
  if (!obj || !axis || axis.length < 2) return r;
  const mid = (v: unknown, fb: number) => { const x = resolveRange(doc, v); return x ? (x[0] + x[1]) / 2 : fb; };
  const off = mid(doctrineAt(doc, 'standoff.obstacleInFrontM'), 200), Dm = Math.round(mid(doctrineAt(doc, 'standoff.protectiveMinefieldDepthM'), 275));
  const w = mid(obj.wM, 1500), h = mid(obj.hM, 700);
  const inObj = (p: [number, number]) => Math.abs(p[0] - obj.acrossM) <= w / 2 && Math.abs(p[1] - obj.backM) <= h / 2;
  const H = axis[axis.length - 1], T = axis[axis.length - 2];
  const L = Math.hypot(H[0] - T[0], H[1] - T[1]) || 1, u: [number, number] = [(H[0] - T[0]) / L, (H[1] - T[1]) / L], n: [number, number] = [-u[1], u[0]];
  let E: [number, number] = [H[0], H[1]];
  for (let t = 0; t <= 4000 && inObj(E); t += 1) E = [H[0] - u[0] * t, H[1] - u[1] * t];
  const c: [number, number] = [E[0] - u[0] * (off + Dm / 2), E[1] - u[1] * (off + Dm / 2)];
  const at = (a: number, b: number): [number, number] => [Math.round(c[0] + n[0] * a + u[0] * b), Math.round(c[1] + n[1] * a + u[1] * b)];
  const W = 600;
  const out: Recipe = JSON.parse(JSON.stringify(r));
  out.slots.push({ role: 'enMfA', kind: 'obstacle', sym: '25270706', label: 'En MF', order: 1, hostile: true, shape: { pts: [at(-W / 2, -Dm / 2), at(W / 2, -Dm / 2), at(W / 2, Dm / 2), at(-W / 2, Dm / 2)] } });
  // a lane for each assault Coy: two (L, R) as the Bn layouts have, else one a Coy, 120 m apart across the axis
  const aslt = Math.max(1, r.slots.filter((x) => /^aslt/.test(x.role)).length);
  const lanes: (readonly [string, number])[] = aslt === 2 ? [['L', -60], ['R', 60]] : Array.from({ length: aslt }, (_, i) => [String(i + 1), (i - (aslt - 1) / 2) * 120] as const);
  for (const [k, a] of lanes) out.slots.push({ role: `laneAtk${k}`, kind: 'line', sym: '25340200', label: '', order: 2, shape: { base: [at(a - 15, -Dm / 2 - 20), at(a + 15, -Dm / 2 - 20)], ctrl: at(a, Dm / 2 + 20) } });
  out.id = `${r.id}-amf`;
  out.name = `${r.name}, the En minefield`;
  out.enMfAtk = { depthM: Dm, lanes: lanes.length };
  out.note = `${r.note ?? ''} The En protective minefield ${Dm} m deep about ${Math.round(off)} m in front of the Obj (IC s111.5, s107), a lane for each assault Coy (PlanAttack.withAttackMinefield).`.trim();
  return out;
}

/** SO's Hbk p 450 (Hand Breaching): the first printed depth (yards) at or over the minefield's, its Pls and hours by light. */
function handBreachTable(engrData: any[] | undefined, depthM: number): { yds: number; pls: number; h: [number, number, number] } | null {
  const t = (engrData ?? []).find((x: any) => /M Fd Breaching - Hand Breaching/i.test(String(x?.title)));
  const yd = depthM / 0.9144;
  const r = t?.rows?.find((x: any) => Number(x['Depth (Yds)']) >= yd);
  if (!r) return null;
  const hm = (hh: unknown, mm: unknown) => Number(hh) + (Number(String(mm).replace(/^9(?=7\.5)/, '0')) || 0) / 60;
  const frac = String(r['Engrs Pl (s)']).replace(' 1/2', '.5');
  return { yds: Number(r['Depth (Yds)']), pls: Number(frac) || 1, h: [hm(r['Day Hrs'], r['Day Mins']), hm(r['Moon lt Hrs'], r['Moon lt Mins']), hm(r['Dark ni Hrs'], r['Dark ni Mins'])] };
}

/**
 * The breach of his minefield before H: by hand (IBB Annex Q para 4: an engineer Pl a 108 m of lane, 4 / 6 h by day /
 * dark night; SO's Hbk p 450 by depth) with the engineers grouped (their Pls: lanes at once, or one after the other),
 * or by TAM (p 451). The quickest way the plan has, its hours and a row; without engineers grouped, the Pls it needs.
 */
export function attackBreach(r: Recipe & { engr?: EngrType & { engrData?: any[] } }, doc: DoctrineSet, night: boolean, engrData?: any[], kind: TerrainKind | null = null): { h: number; by: string; row: Check; feasible: boolean } | null {
  const mf = r.enMfAtk;
  if (!mf) return null;
  // mountains: the En minefield is at most 100-150 m deep and crossed in single file by boulders and nullah beds, without
  // breaching, mine shoes or lanes; 2 wire lanes a Pl by Bangalore torpedo (MW pp 86, 106, 113)
  if (kind === 'mountain') return { h: 0, by: 'no breach (mountains)', feasible: true, row: { name: 'Breach', st: 'pass', reason: 'mountains: the En minefield is at most 100-150 m deep (MW p 106) and is crossed in single file by boulders and nullah beds, without breaching or minefield lanes (MW pp 86, 113): a path-marking group (1 Aslt Engr NCO, 1 Aslt Engr Sepoy, 3 riflemen) marks the path with tape and blows 2 wire lanes a Pl by Bangalore torpedo (MW pp 106, 113); the book gives the drill no time, so none is added to the H-hour sum (see Strong point drill)' } };
  const li = night ? 2 : 0;
  const laneM = num(doc, 'crossing.breach.laneM', 108);
  const hrs = (doctrineAt(doc, 'crossing.breach.hours') as any)?.none ?? [4, 5, 6];
  const plsLane = Math.ceil(mf.depthM / laneM), need = plsLane * mf.lanes;
  const e = r.engr ?? null;
  const tbl = handBreachTable(engrData ?? (e as any)?.engrData, mf.depthM);
  const handOne = hrs[li] as number;
  const rounds = e && e.pls ? Math.ceil(need / e.pls) : null;
  const handH = rounds ? handOne * rounds : handOne;
  const tam = e ? tamBreach(e, mf.lanes, mf.depthM, handOne) : null;
  // the desert: TAMs may work on the dhars but are likely to fail on soft sand, the rollers not exploding the mines for the
  // low bearing capacity of the soil (DW s19 para 2 b (3) p 65): the breach is timed by hand, never on the TAMs
  const sandTam = kind === 'desert' && !!tam;
  const useTam = !!tam && !sandTam && tam.h < handH && e!.tam >= mf.lanes;
  const h = useTam ? tam!.h : handH;
  const by = useTam ? 'TAM' : 'by hand';
  const book = tbl ? `; SO's Hbk p 450 for ${tbl.yds} yd: ${tbl.pls} Pl${tbl.pls > 1 ? 's' : ''} a lane, ${Math.floor(tbl.h[li])} h ${Math.round((tbl.h[li] % 1) * 60)} min` : '';
  const st: CheckState = !e ? 'warn' : useTam || (e.pls >= need) ? 'pass' : 'warn';
  const head = `the En minefield ${mf.depthM} m deep, ${mf.lanes} lanes (one an assault Coy): ${plsLane} engineer Pls a lane, ${handOne} h ${night ? 'by dark night' : 'by day'} (IBB Annex Q para 4)${book}`;
  const who = !e ? `: ${need} engineer Pls needed: group engineers (Engrs row)`
    : useTam ? `; the ${e.name}'s TAMs: about ${Math.round(tam!.h * 60)} min a lane, begun that long before H`
    : e.pls >= need ? `; the ${e.name}'s ${e.pls} Pls do the lanes at once: begun ${handH} h before H`
    : e.pls ? `; the ${e.name} has ${e.pls} Pls for ${need}: the lanes in ${rounds} turns, ${handH} h: begun that long before H, or more engineers` : `; the ${e.name} has no engineer Pls that breach: more engineers`;
  // grouped engineers with no Pls that breach and no TAM cannot begin the lanes: the time is what a Pl would need, said so
  const feasible = !e || useTam || e.pls > 0;
  const sand = sandTam ? `; its ${e!.tam} TAM${e!.tam > 1 ? 's' : ''} not counted: in the desert TAMs may work on the dhars but are likely to fail on soft sand (DW p 65), so the lanes are timed by hand` : '';
  return { h, by: e ? `${e.name}, ${by}` : 'engineers to be grouped', row: { name: 'Breach', st, reason: head + who + sand }, feasible };
}

/** The uphill assaults of an H-hour sum in words (MW Annex F pp 311-313), '' when none climbs. */
function uphillText(h: HSum): string {
  const ups: [string, Uphill][] = [];
  if (h.uphill) ups.push([h.phase2 ? 'onto Obj 1' : 'onto the Obj', h.uphill]);
  if (h.phase2?.uphill) ups.push(['onto Obj 2', h.phase2.uphill]);
  if (h.phase3?.uphill) ups.push(['onto Obj 3', h.phase3.uphill]);
  if (!ups.length) return '';
  return `; uphill ${ups.map(([w, u]) => `${w} ${u.dh} m at ${u.deg}° (slant x ${u.factor.toFixed(2)}, + ${u.climbMin} min)`).join(', ')}: in hilly terrain the assault covers the slant distance, the map distance times the factor for the angle of slope, and the covering fire is lengthened by one hour for every 350 m of climb; the safe distances are unchanged (MW Annex F pp 311-313)`;
}

/**
 * Phase 3 by A and B Coys again in mountains: troops recycled in less than 48 hours "could not deliver the goods"; 72-96 h
 * after their attack holds for planning (MW s17 para 3 c p 210); recycled, their timings may have to be doubled (para 4 a
 * p 211); troops to be recycled are not given tasks that take them below 80 % (para 5 d p 213).
 */
function recycledMtn(p: Phase2Times): Pick<Check, 'st' | 'reason' | 'detail'> | null {
  if (!p.recycled || !p.mountain) return null;
  return {
    st: 'warn',
    reason: '; Obj 3 falls to A and B Coys again, recycled the same night: in mountains troops recycled in less than 48 h could not deliver, 72-96 h after their attack holds for planning (MW s17 para 3 c p 210), and recycled troops\' timings may have to be doubled (para 4 a p 211)',
    detail: {
      head: 'Ph 3 by recycled Coys in mountains',
      why: 'The battle for dominating features is a well contested duel; troops recycled in less than 48 hours could not deliver the goods, and 72-96 hours after the attack hold good for planning (MW s17 para 3 c p 210). Recycled, the speed of the operation is retarded and timings may have to be doubled (para 4 a p 211); troops planned to be recycled must not be given initial tasks that bring them below 80 % (para 5 d p 213).',
      fix: ['Keep D Coy for Ph 3 (two phases plus the reserve) and ask Bde for a reserve (IBB p 186 i)', 'Take Obj 3 in a separate attack 72-96 h later, or by a fresh unit', 'Give A and B Coys a lighter Obj 1 so they stay above 80 % (MW para 5 d p 213)'],
    },
  };
}

/** By night: a simple plan, free from too many phases and changes of direction (IC s68 para 3 a p 327). */
const NIGHT_PHASES = '; by night the plan must be simple, free from too many phases and actions involving a change of direction (IC s68 para 3 a p 327): this phase comes round the Obj before it from a new direction, so rehearse it, mark the way round and fix the bearings from FUP 2 by day, or take the next Obj in a separate attack';

/** Phase 2's timing as a check row: H2 against the time he has to react after Obj 1 falls (IBB p176 c). */
/** The third phase's timing against the same limit (attack.phase2.maxGapMin). */
export function phase3Row(h: HSum, doc: DoctrineSet): Check | null {
  const p = h.phase3;
  if (!p) return null;
  const max = num(doc, 'attack.phase2.maxGapMin', 60);
  const rc = recycledMtn(p);
  return {
    name: 'Ph 3 timing', st: rc ? rc.st : p.gapMin <= max && !h.night ? 'pass' : 'warn',
    reason: `Obj 2 taken ${hRelText(p.obj1At)}; the phase 3 Coys' move to FUP 3 ${fmtM(p.marchM)} in ${p.marchMin} min, form up, H3 ${hRelText(p.h2At)}: ${p.gapMin} min after Obj 2 falls (wants ${max} min or less, E)${p.gapMin > max ? ': the En has time to counter-attack or man the depth (IBB p176 c)' : ''}; on Obj 3 ${hRelText(p.obj2At)}${h.night ? NIGHT_PHASES : ''}${rc ? rc.reason : ''}`,
    ...(rc?.detail ? { detail: rc.detail } : {}),
  };
}

export function phase2Row(h: HSum, doc: DoctrineSet): Check | null {
  const p = h.phase2;
  if (!p) return null;
  const max = num(doc, 'attack.phase2.maxGapMin', 60);
  const slow = p.gapMin > max ? ': the En has time to counter-attack or man its depth (IBB p176 c); bring them forward close behind the assault (p186 h(2); attack.phase2.waitAt behind), or shorten their way' : '';
  return {
    name: 'Ph 2 timing', st: p.gapMin <= max && !h.night ? 'pass' : 'warn',
    reason: `Obj 1 taken ${hRelText(p.obj1At)}; the follow-up Coys' move to FUP 2 ${fmtM(p.marchM)} in ${p.marchMin} min, form up, H2 ${hRelText(p.h2At)}: ${p.gapMin} min after Obj 1 falls (wants ${max} min or less, E)${slow}; on Obj 2 ${hRelText(p.obj2At)}${h.night ? NIGHT_PHASES : ''}`,
  };
}

/** The night march from the Assy Area to the FUP as a check row. */
export function nightRow(nb: NightBrief): Check {
  const sights = [nb.thermalAtM !== null ? `inside the En thermal sights (4 km) ${fmtM(nb.thermalAtM)} from the Assy Area` : null, nb.nightAtM !== null ? `the En night sights (1.2 km) ${fmtM(nb.nightAtM)} from it` : null].filter(Boolean);
  return {
    name: 'Night march', st: nb.checks.length || nb.nightAtM !== null ? 'warn' : 'pass',
    reason: `Assy Area to the FUP: ${nb.legs.length} leg${nb.legs.length === 1 ? '' : 's'}, ${fmtM(nb.lengthM)}, ${nb.paces} paces, leave ${hRelText(-nb.leaveBeforeH)} (Night March chart)${sights.length ? `; ${sights.join(', ')}` : ''}${nb.checks.length ? `; ${nb.checks.join('; ')}` : ''}`,
  };
}

/**
 * The H-hour sum as a check row. After the assault: the fighting on the last Obj, the LOE and the final reorganisation
 * (Understanding Aprc pp 21, 24). By night H is chosen so that the op and its reorganisation end before daylight (IC s68
 * para 13 b p 334; delays that bring the troops onto the Obj in daylight are a cause of failure, para 11 f p 331): the plan
 * holds no clock time, so the row says the latest H against first light and stays unchecked (set H); it warns when the
 * march, the attack and the reorganisation do not fit in a night of crossing.nightH hours (E) at all.
 */
export function hSumRow(h: HSum, doc: DoctrineSet): Check {
  const base = num(doc, 'attack.assaultMinPer100m', 3);
  const pace = h.paceMinPer100m;
  const head = `leave the Assy Area ${hRelText(-h.leaveBeforeH)}${h.night ? ' (night rates, IBB p 18)' : ''}; ${h.steps.filter((s) => s.distM).map((s) => `${s.label.toLowerCase()} ${fmtM(s.distM)} ${s.min} min`).join(', ')}; fire lifts ${h.lifts.map((l) => `${l.rM} m ${hRelText(l.at)}`).join(', ')} (IC s66 para 7 e (1) pp 304-305); on ${h.phase2 ? 'Obj 1' : 'the Obj'} ${hRelText(h.objAt)}${h.phase2 ? `; H2 ${hRelText(h.phase2.h2At)}, fire lifts on Obj 2 ${h.phase2.lifts.map((l) => `${l.rM} m ${hRelText(l.at)}`).join(', ')}, on Obj 2 ${hRelText(h.phase2.obj2At)}` : ''}${h.loeAt !== null ? `, the LOE ${hRelText(h.loeAt)}` : ''} (assault ${pace} min a 100 m, Understanding Aprc p 20${pace > base ? `, slowed by ${h.assaultSlowPct} % SLOW-GO on the axis` : ''})${uphillText(h)}`;
  if (h.doneAt == null) return { name: 'H-hour sum', st: 'pass', reason: head };
  const lastObj = h.phase3 ? 'Obj 3' : h.phase2 ? 'Obj 2' : 'the Obj';
  const done = `; fighting on ${lastObj} ${h.fightMin} min, final reorg ${h.reorgMin} min (Understanding Aprc pp 21, 24): done and reorganised ${hRelText(h.doneAt)}`;
  if (!h.night) return { name: 'H-hour sum', st: 'pass', reason: head + done };
  const nightH = num(doc, 'crossing.nightH', 10);
  const span = h.leaveBeforeH + h.doneAt;
  if (span > nightH * 60) {
    return {
      name: 'H-hour sum', st: 'warn',
      reason: `${head}${done}: from leaving the Assy Area to reorganised ${hm(span)}, more than a ${nightH} h night (E): the troops reach the Obj or reorganise in daylight (IC s68 para 11 f p 331, para 13 b p 334)`,
      detail: {
        head: `${hm(span)} from the Assy Area to reorganised, a ${nightH} h night`,
        why: 'By night H is set so that the op, including the reorganisation, is complete before daylight (IC s68 para 13 b p 334); troops arriving on the Obj in daylight is a cause of failure (para 11 f p 331).',
        fix: ['A Forward Assy Area nearer the FUP (a shorter night march)', 'Fewer phases or a nearer Obj by night (IC s68 para 3 a p 327: objectives limited)', 'The last phase at first light as a day attack', 'A longer night: check the month\'s first and last light'],
      },
    };
  }
  return {
    name: 'H-hour sum', st: 'unchecked',
    reason: `${head}${done}; by night H no later than first light less ${hm(h.doneAt)} (the op and its reorganisation before daylight, IC s68 para 13 b p 334), leaving the Assy Area ${hm(span)} before first light: not checked, set H against first light`,
  };
}

// ── his MSR behind the objective ───────────────────────────────────────────────────────────────────────────────────
export interface MsrChoke { at: XY; kind: 'bridge' | 'road'; label: string }

/** A bridge on his MSR behind the objective (else a metalled road), 300 m to 3 km beyond it; plan metres. */
export function findMsrChoke(res: SolveResult, f: FitFrame, g: PlanGround, doc: DoctrineSet): MsrChoke | null {
  // behind the last objective: Obj 2 in a two-phase attack
  const obj = res.items.find((i) => i.role === 'obj2') ?? res.items.find((i) => i.role === 'obj');
  if (!obj) return null;
  const ob = ext(obj.pts), O = centre(obj.pts);
  const beyond = resolveRange(doc, doctrineAt(doc, 'attack.msrChoke.beyondM')) ?? [300, 3000];
  const across = num(doc, 'attack.msrChoke.acrossM', 2500);
  const bridges = new Set<number>((doctrineAt(doc, 'attack.msrChoke.bridgeClasses') as number[]) ?? [39, 40, 41, 42, 43]);
  const roads = new Set<number>((doctrineAt(doc, 'attack.msrChoke.roadClasses') as number[]) ?? [34, 35, 36, 37]);
  let bb: MsrChoke | null = null, bd = Infinity, rb: MsrChoke | null = null, rd = Infinity, known = 0;
  // every 30 m (a bridge is a cell or two of the 30 m grid: a coarser step misses it as the plan turns)
  const step = Math.max(10, num(doc, 'attack.msrChoke.stepM', 30));
  for (let y = ob.y1 + beyond[0]; y <= ob.y1 + beyond[1]; y += step) for (let x = O.x - across; x <= O.x + across; x += step) {
    const w = toWorld(f, P(x, y)); const c = g.cls(w.x, w.y);
    if (c === null) continue;
    known++;
    const d = dist(P(x, y), O);
    if (bridges.has(c) && d < bd) { bd = d; bb = { at: P(x, y), kind: 'bridge', label: g.label(c) }; }
    else if (roads.has(c) && d < rd) { rd = d; rb = { at: P(x, y), kind: 'road', label: g.label(c) }; }
  }
  if (!known) return null;
  return bb ?? rb;
}

// ── his counter-attack onto the objective (reorganisation) ─────────────────────────────────────────────────────────
export interface CounterApch {
  /** Plan metres, from his depth to the objective. */
  path: XY[];
  lengthM: number;
  /** The compass word it comes from, seen from the objective (in the plan frame: plan +y is the enemy's side). */
  from: string;
  /** Share of its last stretch (400-1200 m out) likely in view from the objective; null when not read. */
  seenPct: number | null;
  /** The nearest dead ground to the objective along it, metres from its edge; null when none in the last stretch. */
  deadAtM: number | null;
  /** The DF target on it (plan metres), 600 m out. */
  df: XY | null;
}
export interface CounterRead { apchs: CounterApch[]; mover: 'tracked' | 'dismounted'; row: Check }

const WORDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Plan metres to a compass word (the frame's bearing turns plan +y to the ground's). */
const compassOf = (f: FitFrame, from: XY, to: XY) => {
  const a = Math.atan2(to.x - from.x, to.y - from.y) + f.bearing;
  const deg = (((a * 180) / Math.PI) % 360 + 360) % 360;
  return WORDS[Math.round(deg / 45) % 8];
};

/**
 * His counter-attack onto the last objective, for the reorganisation (IBB p189 paras 22-23: the objective organised at
 * once against counter-attack, AT weapons and DF ready; p191: covering likely enemy tank approaches). From his depth
 * (`attack.counter.fromM` beyond the objective, straight behind and 45° either way in the plan frame, where his front
 * faces the own side) the least-cost way in for his mover (tracked for armour or mech, on foot for infantry); each is
 * judged by how much of its last stretch the objective sees (an observer 2 m up on its edge). Ways that join before the
 * last 600 m are one approach. Null without avenues.
 */
export function counterAttack(res: SolveResult, f: FitFrame, g: PlanGround, doc: DoctrineSet, enemyType: string | null): CounterRead | null {
  if (!g.avenues) return null;
  const obj = res.items.find((i) => i.role === 'obj2') ?? res.items.find((i) => i.role === 'obj');
  if (!obj) return null;
  const ob = ext(obj.pts), O = centre(obj.pts);
  const label = obj.label || 'the Obj';
  const mover: 'tracked' | 'dismounted' = enemyType === 'inf' ? 'dismounted' : 'tracked';
  const from = num(doc, 'attack.counter.fromM', 4000), width = num(doc, 'attack.counter.widthM', 500);
  const near = resolveRange(doc, doctrineAt(doc, 'attack.counter.lastStretchM')) ?? [400, 1200];
  const dfAt = num(doc, 'attack.counter.dfOutM', 600);
  const W = (p: XY) => toWorld(f, p);
  const gapOf = (p: XY) => Math.hypot(Math.max(0, ob.x0 - p.x, p.x - ob.x1), Math.max(0, ob.y0 - p.y, p.y - ob.y1));
  const apchs: CounterApch[] = [];
  for (const deg of [0, -45, 45]) {
    const a = (deg * Math.PI) / 180;
    const S = P(O.x + from * Math.sin(a), O.y + from * Math.cos(a));
    const p = g.avenues(W(S), W(O), width, mover)?.[0]?.path;
    if (!p || p.length < 2) continue;
    // every 25 m, so the DF point and the sight samples do not depend on how the way was cut into legs
    const raw = p.map((q) => toLocal(f, q)), path: XY[] = [raw[0]];
    for (let i = 1; i < raw.length; i++) { const k = Math.max(1, Math.ceil(dist(raw[i - 1], raw[i]) / 25)); for (let s = 1; s <= k; s++) path.push(P(raw[i - 1].x + ((raw[i].x - raw[i - 1].x) * s) / k, raw[i - 1].y + ((raw[i].y - raw[i - 1].y) * s) / k)); }
    // the same way in as one already found (they join before the last 600 m)
    const at = (m: number) => { let best: XY | null = null, bd = Infinity; for (const q of path) { const d = Math.abs(gapOf(q) - m); if (d < bd) { bd = d; best = q; } } return best; };
    const entry = at(dfAt);
    if (!entry || apchs.some((x) => x.df && dist(x.df, entry) < 300)) continue;
    // what the objective sees of its last stretch: from its edge nearest each point, 2 m up, a man 1.7 m or a hull 2.3 m
    // dead ground: a run of unseen samples 100 m or longer (deadRunM, E) is where he closes unseen
    const runMin = num(doc, 'attack.counter.deadRunM', 100);
    let n = 0, seen = 0, deadAt: number | null = null, run = 0, runNear = Infinity;
    const endRun = () => { if (run * 25 >= runMin && (deadAt === null || runNear < deadAt)) deadAt = runNear; run = 0; runNear = Infinity; };
    if (g.sight) for (const q of path) {
      const d = gapOf(q);
      if (d < near[0] || d > near[1]) { endRun(); continue; }
      const e = P(Math.max(ob.x0, Math.min(ob.x1, q.x)), Math.max(ob.y0, Math.min(ob.y1, q.y)));
      const we = W(e), wq = W(q);
      const v = g.sight(we.x, we.y, 2, wq.x, wq.y, mover === 'tracked' ? 2.3 : 1.7);
      if (v === null) { endRun(); continue; }
      n++;
      if (v >= 0.5) { seen++; endRun(); } else { run++; runNear = Math.min(runNear, d); }
    }
    endRun();
    apchs.push({ path, lengthM: Math.round(path.slice(1).reduce((s, q, i) => s + dist(path[i], q), 0)), from: compassOf(f, O, S), seenPct: n ? Math.round((100 * seen) / n) : null, deadAtM: deadAt === null ? null : Math.round(deadAt), df: entry });
  }
  if (!apchs.length) return { apchs, mover, row: { name: 'Approaches covered', st: 'unchecked', reason: `no way in for the En's ${mover === 'tracked' ? 'armour' : 'infantry'} found from its depth onto ${label} (the ground round it is not loaded)` } };
  const read = apchs.filter((x) => x.seenPct !== null);
  const blind = read.filter((x) => x.deadAtM !== null);
  const st: CheckState = !read.length ? 'unchecked' : blind.length ? 'warn' : 'pass';
  const each = apchs.map((x) => `from the ${x.from} (${fmtM(x.lengthM)})${x.seenPct === null ? '' : `, ${x.seenPct} % of its last ${fmtM(near[1])} in view`}${x.deadAtM !== null ? `, dead ground ${fmtM(x.deadAtM)} out: an LP and DF there` : ''}`);
  return {
    apchs, mover,
    row: { name: 'Approaches covered', st, reason: `the En counter-attack (${mover === 'tracked' ? 'armour' : 'on foot'}) onto ${label}: ${apchs.length} way${apchs.length === 1 ? '' : 's'} in, ${each.join('; ')}; a DF target on each ${fmtM(dfAt)} out and the AT weapons sited to cover them as it is reorganised (IBB p189 paras 22-23, p191)` },
  };
}

/**
 * AT on the Obj: the unit's ATGM launchers (its own and the AT Coys grouped to the attack) brought onto the last
 * objective as it is reorganised, one pair sited on the objective's edge facing each of his counter-attack ways in (IBB
 * p 189 paras 22-23: supporting weapons to pre-designated places; p 191 para 25), the pair `atFramework.atgmDetSpacingM`
 * apart along the edge, 50 m inside it. Row AT on the Obj: each way in, the pair's reach to its DF point (the ATGM's
 * range from the ORBAT) and how much of its last stretch the objective sees; warn when the pairs are fewer than the ways
 * in, a DF point is beyond the range or under half the last stretch is in view; not checked without the ways in.
 * The pairs are returned as points (plan metres) for the map; `key` is the ATGM symbol.
 */
export function atOnObj(ca: CounterRead, res: SolveResult, atgm: { name: string; count: number; rangeM: number | null }[], doc: DoctrineSet, key: string): { row: Check; pts: { role: string; key: string; label: string; at: XY }[] } | null {
  const obj = res.items.find((i) => i.role === 'obj2') ?? res.items.find((i) => i.role === 'obj');
  const launchers = atgm.reduce((s, w) => s + (Number(w.count) || 0), 0);
  if (!obj || !launchers) return null;
  const pairs = Math.floor(launchers / 2);
  const ormRange = Math.max(...atgm.map((w) => Number(w.rangeM) || 0), 0);
  // the ATGM's range from the ORBAT; when the ORBAT prints none, the doctrine's figure, said as assumed (never silent)
  const range = ormRange || num(doc, 'atFramework.atgmRangeM', 3000);
  const rangeNote = ormRange ? '' : ` (the ORBAT prints no range for ${atgm[0]?.name ?? 'the ATGM'}: ${fmtM(range)} assumed, E: confirm it)`;
  const sp = resolveRange(doc, doctrineAt(doc, 'atFramework.atgmDetSpacingM')) ?? [400, 500];
  const half = (sp[0] + sp[1]) / 4;
  const ob = ext(obj.pts), label = obj.label || 'the Obj';
  const short = (atgm[0]?.name ?? 'ATGM').replace(/ \(.*$/, '').split(/\s+/).slice(0, 2).join(' ');
  const ways = ca.apchs.filter((a) => a.df);
  if (!ways.length) return { row: { name: 'AT on the Obj', st: 'unchecked', reason: `no counter-attack way in onto ${label} read: site the ${pairs} ATGM pair${pairs === 1 ? '' : 's'} by eye on its tank approaches (IBB p 189)` }, pts: [] };
  const pts: { role: string; key: string; label: string; at: XY }[] = [];
  const parts: string[] = [];
  let st: CheckState = 'pass';
  ways.slice(0, pairs).forEach((a, k) => {
    const df = a.df!;
    // the edge point nearest his way in, 50 m inside; the pair along that edge
    const ex = Math.max(ob.x0 + 50, Math.min(ob.x1 - 50, df.x)), ey = Math.max(ob.y0 + 50, Math.min(ob.y1 - 50, df.y));
    const onSide = df.x < ob.x0 || df.x > ob.x1;
    const p1 = onSide ? P(ex, Math.max(ob.y0 + 50, ey - half)) : P(Math.max(ob.x0 + 50, ex - half), ey);
    const p2 = onSide ? P(ex, Math.min(ob.y1 - 50, ey + half)) : P(Math.min(ob.x1 - 50, ex + half), ey);
    pts.push({ role: `atgmObj${k + 1}`, key, label: short, at: p1 }, { role: `atgmObj${k + 1}`, key, label: short, at: p2 });
    const mid = P((p1.x + p2.x) / 2, (p1.y + p2.y) / 2), d = dist(mid, df);
    const reach = d <= range;
    const seenLow = a.seenPct !== null && a.seenPct < 50;
    if (!reach || seenLow) st = 'warn';
    parts.push(`from the ${a.from}: a pair on the ${label}'s edge, its DF point ${fmtM(d)} out ${reach ? 'within' : 'beyond'} the ${fmtM(range)} reach${a.seenPct !== null ? `, ${a.seenPct} % of the last stretch in view${seenLow ? ' (dead ground: an LP and DF there)' : ''}` : ''}`);
  });
  if (ways.length > pairs) { st = 'warn'; parts.push(`${ways.length - pairs} way${ways.length - pairs === 1 ? '' : 's'} in left without a pair (${launchers} launchers: ${pairs} pairs): more AT Coys (the AT row), or the tanks onto it`); }
  return {
    pts,
    row: { name: 'AT on the Obj', st, reason: `${launchers} ATGM launchers (${atgm.map((w) => `${w.count} ${w.name}`).join(', ')}) onto ${label} as it is reorganised, a pair facing each of the En's ${ways.length} way${ways.length === 1 ? '' : 's'} in (IBB p 189 paras 22-23, p 191): ${parts.join('; ')}${rangeNote}` },
  };
}

// ── left against right ─────────────────────────────────────────────────────────────────────────────────────────────
export interface Factor { key: string; label: string; w: number; v: number; reason: string }
const stV = (st: CheckState | undefined) => (st === 'pass' ? 1 : st === 'warn' ? 0.5 : st === 'fail' ? 0 : 0.5);

/**
 * The weighed factors for one attack layout (PlanDoctrine attack.compareWeights, E): the form (flank over frontal), how
 * near its LOE comes to his MSR choke, the going, the FUP hidden, the approach hidden from the objective, the BOF's view,
 * the SL, the time from the Assy Area. Each value 0-1 with its reason; the weighted sum 0-100 is the layout's score.
 */
export function attackFactors(layout: string, rows: Check[], res: SolveResult, f: FitFrame | null, g: PlanGround | null, h: HSum | null, choke: MsrChoke | null, route: XY[] | null, doc: DoctrineSet): { factors: Factor[]; score: number } {
  const Wt = (doctrineAt(doc, 'attack.compareWeights') ?? {}) as Record<string, number>;
  const row = (n: string) => rows.find((r) => r.name === n);
  const fs: Factor[] = [];
  const frontal = layout === 'frontal';
  // a Div attack (PlanDivAttack) is neither: a main and a secondary attack, or one Bde up; its Bdes' plans choose their own form
  const divForm = res.recipe.echelon === '21' ? (/^main-/.test(layout) ? 'two Bdes up: a main and a secondary attack (GSP 1947 s19 para 7 p 84); each Bde\'s own form is chosen on its Bde plan' : 'one Bde up: the follow-up Bde round the leading one (GSP 1947 s19 para 11 b p 86); each Bde\'s own form is chosen on its Bde plan') : null;
  fs.push({ key: 'form', label: 'Form of attack', w: Wt.form ?? 0.15, v: divForm ? 0.5 : frontal ? 0 : 1, reason: divForm ?? (frontal ? 'frontal: dangerous, small chance of success' : 'onto the En flank, the BOF fixing its front') });
  const loe = res.items.find((i) => i.role === 'loe');
  if (choke && loe) {
    const d = Math.min(...loe.pts.map((p) => dist(p, choke.at)), dist(centre(loe.pts), choke.at));
    fs.push({ key: 'msrChoke', label: 'Chokes the En MSR', w: Wt.msrChoke ?? 0.2, v: d <= num(doc, 'attack.msrChoke.fullM', 1000) ? 1 : d <= num(doc, 'attack.msrChoke.halfM', 2500) ? 0.5 : 0, reason: `the LOE ${fmtM(d)} from the ${choke.kind === 'bridge' ? 'bridge' : 'road'} behind the Obj (${choke.label})` });
  } else fs.push({ key: 'msrChoke', label: 'Chokes the En MSR', w: Wt.msrChoke ?? 0.2, v: 0.5, reason: g ? 'no bridge or metalled road found 0.3-3 km behind the Obj' : 'needs terrain data' });
  fs.push({ key: 'going', label: 'Going', w: Wt.going ?? 0.1, v: stV(row('Approach going')?.st), reason: row('Approach going')?.reason ?? 'not read' });
  fs.push({ key: 'fupHidden', label: 'FUP hidden', w: Wt.fupHidden ?? 0.15, v: stV(row('FUP unseen')?.st), reason: row('FUP unseen')?.reason ?? 'not read' });
  // the approach (Assy Area to the SL) hidden from the objective
  let hid: number | null = null, hidCover: { read: number; of: number } | null = null;
  const obj = res.items.find((i) => i.role === 'obj');
  if (f && g?.sight && obj && route && route.length >= 2) {
    const O = toWorld(f, centre(obj.pts));
    let n = 0, seen = 0, nu = 0;
    for (let i = 1; i < route.length; i++) {
      const L = dist(route[i - 1], route[i]), k = Math.max(1, Math.ceil(L / 250));
      for (let s = 0; s <= k; s++) {
        const p = toWorld(f, P(route[i - 1].x + ((route[i].x - route[i - 1].x) * s) / k, route[i - 1].y + ((route[i].y - route[i - 1].y) * s) / k));
        const v = g.sight(O.x, O.y, 3, p.x, p.y, 1.7);
        if (v === null) { nu++; continue; }
        n++; if (v >= 0.5) seen++;
      }
    }
    // a point not read is taken as seen (the worst case, PlanCoverage's rule; review of 4 Dec 2026, item 4): the part
    // read never stands for the whole route
    hid = n ? (n - seen) / (n + nu) : null;
    hidCover = { read: n, of: n + nu };
  }
  fs.push({ key: 'approachHidden', label: 'Approach hidden', w: Wt.approachHidden ?? 0.15, v: hid ?? 0.5, reason: hid === null ? 'not read' : `${Math.round(hid * 100)} % of the route from the Assy Area likely hidden from the Obj${hidCover && hidCover.read < hidCover.of ? ` (${coverPct({ ...hidCover, what: '' })} % of the route read; the rest taken as seen)` : ''}` });
  fs.push({ key: 'bofView', label: 'BOF sees the Obj', w: Wt.bofView ?? 0.1, v: stV(row('BOF sees the Obj')?.st), reason: row('BOF sees the Obj')?.reason ?? 'not read' });
  fs.push({ key: 'sl', label: 'SL on a feature', w: Wt.sl ?? 0.05, v: stV(row('SL a linear feature')?.st), reason: row('SL a linear feature')?.reason ?? 'not read' });
  if (h?.phase2) {
    const max = num(doc, 'attack.phase2.maxGapMin', 60);
    const fu = row('FUP 2 unseen');
    const gapV = h.phase2.gapMin <= max ? 1 : Math.max(0, 1 - (h.phase2.gapMin - max) / 60);
    const fuWord = !fu ? 'not read' : fu.st === 'pass' ? 'hidden from Obj 2' : fu.st === 'warn' ? 'in view of Obj 2' : 'not read';
    fs.push({ key: 'phase2', label: 'Phase 2', w: Wt.phase2 ?? 0.1, v: (stV(fu?.st) + gapV) / 2, reason: `FUP 2 ${fuWord}; H2 ${h.phase2.gapMin} min after Obj 1 falls` });
  }
  const tMin = h?.leaveBeforeH ?? null;
  fs.push({ key: 'time', label: 'Time from the Assy Area', w: Wt.time ?? 0.1, v: tMin === null ? 0.5 : Math.max(0, Math.min(1, 1 - (tMin - 60) / 240)), reason: tMin === null ? 'not worked out' : `leave ${hRelText(-tMin)}` });
  const wsum = fs.reduce((a, x) => a + x.w, 0) || 1;
  return { factors: fs, score: Math.round((100 * fs.reduce((a, x) => a + x.w * x.v, 0)) / wsum) };
}

// ── by night: the Night March chart from the Assy Area to the FUP ──────────────────────────────────────────────────
export interface NightBrief {
  /** `bearingDeg` true (the line drawn), `gridDeg` the grid bearing in `grid` (the route card's). */
  legs: { i: number; bearingDeg: number; gridDeg: number; distM: number; paces: number; min: number; sight: string }[];
  /** The grid the bearings are in ("Indian grid zone I", else "UTM zone 43"). */
  grid: string;
  leaveBeforeH: number;
  marchMin: number;
  /** Metres from the Assy Area where the route comes inside his thermal / night sights; null: never. */
  thermalAtM: number | null;
  nightAtM: number | null;
  checks: string[];
  lengthM: number;
  paces: number;
}

export function nightBrief(route: XY[], objective: XY, f: FitFrame, kind: TerrainKind, R: NmRules, grid: Pick<PlProbe, 'gridConvergence'> | null = null): NightBrief | null {
  if (route.length < 2) return null;
  // the Night March engine's points are [x, y] Web Mercator
  const tw = (p: XY): [number, number] => { const w = toWorld(f, p); return [w.x, w.y]; };
  const path = route.map(tw);
  // grid bearings in the 1:50k sheets' grid when the bundle's reader is given (else UTM)
  const chart: NightMarchChart = nightMarchChart({ path, objective: tw(objective), echelon: 'battalion', gmaDeg: null, hHourMin: null, terrainKind: kind === 'obstacle' ? 'plains' : kind, grid }, R);
  return {
    legs: chart.legs.map((l) => ({ i: l.i, bearingDeg: ((Math.round(l.bearingDeg) % 360) + 360) % 360, gridDeg: ((Math.round(l.gridDeg) % 360) + 360) % 360, distM: Math.round(l.distM), paces: l.paces, min: l.minNight, sight: l.sight })),
    grid: chart.grid.name,
    leaveBeforeH: chart.timing.leaveBeforeH, marchMin: chart.timing.marchMin,
    thermalAtM: chart.sights?.thermal.enterAtM ?? null, nightAtM: chart.sights?.night.enterAtM ?? null,
    checks: chart.checks.filter((c) => c.tone !== 'ok').slice(0, 4).map((c) => c.text),
    lengthM: Math.round(chart.lengthM), paces: chart.paces,
  };
}
