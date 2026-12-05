/**
 * PlanMapGroups.ts — what the Intelligent Deployment tab draws round a plan while it is placed, beside the plan itself:
 * six map groups switched with Shift + a number, as in the Ground Guide's Extended View (the user's picks of
 * plan-builder-map-options.html, 5 Dec 2026): ⇧1 Fire, ⇧2 Key Gr, ⇧3 Apchs, ⇧6 Obs, ⇧7 Rds, ⇧8 Flanks. X shows one
 * side's approaches at a time (En onto Own, Own onto En); Q the tags.
 *
 * Pure: plan metres in the fit's frame (+y toward the En, +x to the right facing him), no ArcGIS, no bundle. The tab
 * reads the ground round the plan (roads, water, crossings, high Gr, the symbols on the map), hands it over in plan
 * metres and draws the items back. Only what touches the plan is kept: inside `reachM` of the plan's box, or within
 * `nearApchM` of an approach shown. Each row is a verdict with its rule, or an `info` line (no rule judged).
 *
 * Rules used (no new figures): the forward posns' reach is the one Approaches covered uses (PlanFit: a Bn plan
 * attack.bofRangeMaxM, a Coy or Pl plan fit.mgReachM); an obstacle or crossing on the En's way is only effective if
 * covered by fire (ATP 2-01.3 para 4-47 p 4-15, IpbDoctrine coding.manMade.coveredByFire); a crossing's class for tanks
 * as the Advance reads it (rules.json crossing classes, PlanAdvance CROSSING); held = within fit.itg.reachM of a posn
 * (the reach a posn is moved to take an ITG); higher = fit.overlookedM, as Dominating Gr; the arcs as
 * wide as the Fd of fire check's rays (±30°), the dead Gr sampled 300 m, 700 m and the reach out (sight below 0.5 =
 * not seen, eye and target 1.7 m, as PlanFit).
 */
import type { XY } from './PlanSolve';

export type MapGroupId = 'fire' | 'keygr' | 'apch' | 'obs' | 'rds' | 'flanks';
export type Whose = 'en' | 'own';
/** A row's verdict; `info` says what is there without judging it. */
export type GroupSt = 'pass' | 'warn' | 'fail' | 'unchecked' | 'info';

export const MAP_GROUPS: { id: MapGroupId; digit: number; short: string; what: string }[] = [
  { id: 'fire', digit: 1, short: 'Fire', what: 'arcs of fire from the forward posns, the dead Gr in them, the killing Gr' },
  { id: 'keygr', digit: 2, short: 'Key Gr', what: 'the high Gr round the plan (VG / IG drawn, the sheet\'s heights) and who holds it' },
  { id: 'apch', digit: 3, short: 'Apchs', what: 'the approaches, one side at a time (X)' },
  { id: 'obs', digit: 6, short: 'Obs', what: 'water, obstacles drawn, the crossings on the approaches' },
  { id: 'rds', digit: 7, short: 'Rds', what: 'MSRs, laterals, Rds and tracks in reach; the tie to the nearest Rd' },
  { id: 'flanks', digit: 8, short: 'Flanks', what: 'the gap to the Own units beside, the bdys, what each flank rests on' },
];
export const GROUP_SHORT: Record<MapGroupId, string> = Object.fromEntries(MAP_GROUPS.map((g) => [g.id, g.short])) as Record<MapGroupId, string>;
/** Order of the tags on the map and the rows in the dock (the mockup's): the plan's verdicts come before all of these. */
export const GROUP_RANK: Record<MapGroupId, number> = { apch: 2, obs: 3, keygr: 4, rds: 5, flanks: 6, fire: 7 };
/** The digit of each group (Shift + it), and the group of a digit. */
export const GROUP_OF_DIGIT: Record<number, MapGroupId> = Object.fromEntries(MAP_GROUPS.map((g) => [g.digit, g.id]));

/** The groups shown first, by task (the user's pick "by task", 5 Dec 2026): a defence Apchs + Obs, an attack + Rds. */
export function startGroups(task: string): MapGroupId[] {
  return task === 'attack' ? ['apch', 'obs', 'rds'] : ['apch', 'obs'];
}
/** Whose approaches show first: a defence the En's onto Own, an attack Own onto the En (X turns them). */
export function startWhose(task: string): Whose {
  return task === 'attack' ? 'own' : 'en';
}

// ── input ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface MgPosn {
  role: string;
  label: string;
  /** The slot's kind: fwd, round, depth, res, hq ... (an attack's items: obj, fup, bof, assy, sl). */
  kind: string;
  ring: XY[];
  centre: XY;
  /** Degrees clockwise the posn faces off the plan's +y (its turn and its face to the En front). */
  faceDeg?: number;
  elevM?: number | null;
}
export interface MgCrossing { at: XY; label: string; st: GroupSt; word: string }
export interface MgApch {
  id: string;
  /** Its short name on the map and the row (A1 main, Rt flank, En C Attk N). */
  name: string;
  whose: Whose;
  main: boolean;
  path: XY[];
  chokes: { at: XY; widthM: number; label: string }[];
  /** The tab's verdict on it (Approaches covered for the En's; the finder's for Own) and its words. */
  st: GroupSt;
  text: string;
  /** The crossings the class grid reads along it (rules.json crossing classes), with the tank verdict. */
  crossings?: MgCrossing[];
}
export interface MgHigh { at: XY; name: string; elevM: number | null; mark?: 'VG' | 'IG' }
export interface MgLine { pts: XY[]; name: string | null }
export interface MgObstacle { pts: XY[]; name: string; stops: string[]; side: 'own' | 'enemy' | 'other' }
export interface MgRoad { pts: XY[]; msr: boolean; metalled: boolean; tankable: boolean; cls: string; name: string }
export interface MgUnit { at: XY; label: string }
export interface MgFigs {
  /** Ground kept round the plan's box (planBuilder.map.groups.reachKm). */
  reachM: number;
  /** Ground kept within this of an approach shown, and a crossing / obstacle "on" it (planBuilder.map.groups.nearApchM). */
  nearApchM: number;
  /** The forward posns' direct-fire reach: Approaches covered's (a Bn attack.bofRangeMaxM, a Coy fit.mgReachM). */
  fireM: number;
  /** The arc's half-width, degrees (the Fd of fire check's rays run ±30°). */
  arcDeg: number;
  /** Key Gr: how many sheet heights (planBuilder.map.groups.keyGrN) and how far from the plan (keyGrKm). */
  keyGrN: number;
  keyGrM: number;
  /** Held: within this of a posn (fit.itg.reachM). */
  heldM: number;
  /** Higher by this much dominates (fit.overlookedM). */
  higherM: number;
  /** The band in front where higher Gr dominates a posn (the Dominated check reads 500-1500 m). */
  domM: number;
}
export interface MapInput {
  task: 'defence' | 'attack' | 'other';
  whose: Whose;
  posns: MgPosn[];
  apchs: MgApch[];
  high: MgHigh[];
  water: MgLine[];
  /** Crossings (bridges, fords, ferries) from the sheet's features, drawn as points; tagged only when the sheet names one
   *  (an unnamed one's tag would only repeat what its square says). */
  bridges: { at: XY; name: string | null }[];
  obstacles: MgObstacle[];
  roads: MgRoad[];
  units: MgUnit[];
  bdys: MgLine[];
  /** Points the forward posns do not see in their arcs (the Fd of fire check's sampling), and the arcs' tallies. */
  dead?: XY[];
  seen?: Record<string, { seen: number; n: number }>;
  killingGr?: XY | null;
  figs: MgFigs;
}

// ── output ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface MgItem {
  id: string;
  group: MapGroupId;
  shape: 'line' | 'point' | 'area';
  pts: XY[];
  /** What the tab draws it as (apch-en-main, water, rd-msr, keygr-map, tie, gap-open, fire-arc, dead ...). */
  style: string;
  /** Its tag on the map (Q hides tags); null: none. */
  tag: string | null;
  /** Lower first when tags are decluttered. */
  rank: number;
  /** Plan-relative (a tie, an arc, a tag on a verdict): only at rest. Ground items stay, dimmed, while the mouse moves. */
  rel: boolean;
  st?: GroupSt;
}
/** `item`: the id of the item the row lights on the map, or several ids separated by spaces. */
export interface MgRow { id: string; group: MapGroupId; st: GroupSt; name: string; text: string; item: string | null }
export interface MapGroupsRead { items: MgItem[]; rows: MgRow[]; count: Record<MapGroupId, number> }

// ── geometry (plan metres) ─────────────────────────────────────────────────────────────────────────────────────────
const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
const D2R = Math.PI / 180;
/** Nearest point of a polyline (or a ring) to `p`, and how far. */
export function nearestOn(pts: XY[], p: XY): { at: XY; d: number } {
  if (pts.length === 1) return { at: pts[0], d: Math.hypot(p.x - pts[0].x, p.y - pts[0].y) };
  let best = { at: pts[0], d: Infinity };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const vx = b.x - a.x, vy = b.y - a.y, L2 = vx * vx + vy * vy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2)) : 0;
    const q = { x: a.x + vx * t, y: a.y + vy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { at: q, d };
  }
  return best;
}
export function pointInRing(p: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** Distance from a point to a posn: 0 inside its outline, else to its edge. */
function toPosn(p: XY, q: MgPosn): number {
  if (q.ring.length >= 3 && pointInRing(p, q.ring)) return 0;
  return q.ring.length >= 2 ? nearestOn([...q.ring, q.ring[0]], p).d : Math.hypot(p.x - q.centre.x, p.y - q.centre.y);
}
function cross(a: XY, b: XY, c: XY, d: XY): XY | null {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den, u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + r.x * t, y: a.y + r.y * t } : null;
}
/** Where two polylines cross (the first), else null. */
export function crossesAt(p: XY[], q: XY[]): XY | null {
  for (let i = 0; i + 1 < p.length; i++) for (let j = 0; j + 1 < q.length; j++) {
    const x = cross(p[i], p[i + 1], q[j], q[j + 1]);
    if (x) return x;
  }
  return null;
}
/** The least distance between two polylines (vertices against segments both ways). */
function lineGap(p: XY[], q: XY[]): number {
  if (crossesAt(p, q)) return 0;
  let d = Infinity;
  for (const a of p) d = Math.min(d, nearestOn(q, a).d);
  for (const b of q) d = Math.min(d, nearestOn(p, b).d);
  return d;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }
const inBox = (p: XY, b: Box) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
/** Liang-Barsky: the part of a segment inside the box, or null. */
function clipSeg(a: XY, b: XY, bx: Box): [XY, XY] | null {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy], q = [a.x - bx.x0, bx.x1 - a.x, a.y - bx.y0, bx.y1 - a.y];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [{ x: a.x + dx * t0, y: a.y + dy * t0 }, { x: a.x + dx * t1, y: a.y + dy * t1 }];
}
/** A polyline cut to the box: the pieces inside it. */
export function clipLine(pts: XY[], bx: Box): XY[][] {
  const out: XY[][] = [];
  let cur: XY[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const c = clipSeg(pts[i], pts[i + 1], bx);
    if (!c) { if (cur.length >= 2) out.push(cur); cur = []; continue; }
    const [a, b] = c;
    if (cur.length && Math.hypot(cur[cur.length - 1].x - a.x, cur[cur.length - 1].y - a.y) < 0.5) cur.push(b);
    else { if (cur.length >= 2) out.push(cur); cur = [a, b]; }
    // left the box inside this segment: the piece ends here
    if (b.x !== pts[i + 1].x || b.y !== pts[i + 1].y) { out.push(cur); cur = []; }
  }
  if (cur.length >= 2) out.push(cur);
  return out;
}
const lenOf = (pts: XY[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
const midOf = (pts: XY[]): XY => {
  const L = lenOf(pts) / 2;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + d >= L) { const t = d ? (L - acc) / d : 0; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; }
    acc += d;
  }
  return pts[pts.length - 1];
};
/** A sector (an arc of fire) as a ring: apex, the arc from `-half` to `+half` round the bearing, back to the apex. */
export function sector(apex: XY, bearingDeg: number, halfDeg: number, r: number): XY[] {
  const out: XY[] = [apex];
  const n = Math.max(4, Math.ceil((2 * halfDeg) / 5));
  for (let i = 0; i <= n; i++) {
    const a = (bearingDeg - halfDeg + (2 * halfDeg * i) / n) * D2R;
    out.push({ x: apex.x + r * Math.sin(a), y: apex.y + r * Math.cos(a) });
  }
  out.push(apex);
  return out;
}
const sideWord = (x: number) => (x < 0 ? 'Lt' : 'Rt');
const ST_ORDER: GroupSt[] = ['fail', 'warn', 'unchecked', 'info', 'pass'];

// ── the read ───────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Every group's items and rows round the plan (all six: the tab draws the ones switched on and keeps the counts for the
 * dock's chips). Rows are ordered worst first within a group.
 */
export function readMapGroups(inp: MapInput): MapGroupsRead {
  const F = inp.figs;
  const items: MgItem[] = [];
  const rows: MgRow[] = [];
  const posns = inp.posns.filter((p) => p.ring.length >= 3 || p.kind === 'hq');
  const front = posns.filter((p) => p.kind === 'fwd' || p.kind === 'round');
  const all = posns.flatMap((p) => (p.ring.length ? p.ring : [p.centre]));
  if (!all.length) return { items, rows, count: { fire: 0, keygr: 0, apch: 0, obs: 0, rds: 0, flanks: 0 } };
  const pb: Box = { x0: Math.min(...all.map((p) => p.x)), y0: Math.min(...all.map((p) => p.y)), x1: Math.max(...all.map((p) => p.x)), y1: Math.max(...all.map((p) => p.y)) };
  const box: Box = { x0: pb.x0 - F.reachM, y0: pb.y0 - F.reachM, x1: pb.x1 + F.reachM, y1: pb.y1 + F.reachM };
  const mid: XY = { x: (pb.x0 + pb.x1) / 2, y: (pb.y0 + pb.y1) / 2 };
  const frontY = front.length ? Math.max(...front.flatMap((p) => p.ring.map((q) => q.y))) : pb.y1;
  const shown = inp.apchs.filter((a) => a.whose === inp.whose && a.path.length >= 2);
  const nearApch = (p: XY) => shown.some((a) => nearestOn(a.path, p).d <= F.nearApchM);
  /** Kept: inside the reach of the plan's box, or near an approach shown (its far end may lie beyond the reach). */
  const keep = (p: XY) => inBox(p, box) || nearApch(p);
  const nearestPosn = (p: XY, among = posns) => among.reduce<{ q: MgPosn | null; d: number }>((b, q) => { const d = toPosn(p, q); return d < b.d ? { q, d } : b; }, { q: null, d: Infinity });
  const push = (it: MgItem) => { items.push(it); return it.id; };
  const row = (r: MgRow) => rows.push(r);
  const fwdOrAll = front.length ? front : posns;

  // ── ⇧3 Apchs: one side at a time ────────────────────────────────────────────────────────────────────────────────
  shown.forEach((a) => {
    const id = push({ id: `apch-${a.id}`, group: 'apch', shape: 'line', pts: a.path, style: `apch-${a.whose}${a.main ? '-main' : ''}`, tag: a.name, rank: GROUP_RANK.apch + (a.main ? 0 : 0.1), rel: false, st: a.st });
    a.chokes.slice(0, 3).forEach((c, i) => push({ id: `apch-${a.id}-c${i}`, group: 'apch', shape: 'point', pts: [c.at], style: 'choke', tag: `${c.label} ${fmtM(c.widthM)}`, rank: GROUP_RANK.apch + 0.5, rel: false }));
    row({ id: `apch-${a.id}`, group: 'apch', st: a.st, name: `${a.whose === 'en' ? 'En' : 'Own'} apch ${a.name}`, text: a.text, item: id });
  });
  if (!shown.length) row({ id: 'apch-none', group: 'apch', st: 'unchecked', name: `${inp.whose === 'en' ? 'En' : 'Own'} apchs`, text: `none read here${inp.apchs.length ? ` (X for the ${inp.whose === 'en' ? 'Own' : 'En'} side's)` : ''}`, item: null });

  // ── ⇧6 Obs: water, obstacles drawn, crossings; the crossings on the approaches shown ─────────────────────────────
  inp.water.forEach((w, i) => {
    const parts = clipLine(w.pts, box).filter((p) => lenOf(p) > 50);
    parts.sort((a, b) => lenOf(b) - lenOf(a));
    parts.forEach((p, k) => push({ id: `obs-w${i}-${k}`, group: 'obs', shape: 'line', pts: p, style: 'water', tag: k === 0 ? w.name : null, rank: GROUP_RANK.obs + 0.3, rel: false }));
  });
  inp.obstacles.forEach((o, i) => {
    if (!o.pts.some(keep)) return;
    push({ id: `obs-o${i}`, group: 'obs', shape: o.pts.length > 1 ? 'line' : 'point', pts: o.pts, style: `obs-${o.side === 'enemy' ? 'en' : 'own'}`, tag: `${o.side === 'enemy' ? 'En ' : ''}${o.name}`, rank: GROUP_RANK.obs + 0.2, rel: false });
  });
  inp.bridges.forEach((b, i) => { if (keep(b.at)) push({ id: `obs-b${i}`, group: 'obs', shape: 'point', pts: [b.at], style: 'crossing', tag: b.name || null, rank: GROUP_RANK.obs + 0.4, rel: false }); });
  // the crossings each approach shown takes (the class grid along it); those of one kind and one verdict on one
  // approach make one row (its item ids together, so the row lights them all)
  for (const a of shown) {
    const sets = new Map<string, { st: GroupSt; label: string; ids: string[]; d: number[]; q: string | null; word: string }>();
    for (const [k, c] of (a.crossings ?? []).entries()) {
      const id = push({ id: `obs-${a.id}-x${k}`, group: 'obs', shape: 'point', pts: [c.at], style: inp.whose === 'en' ? 'crossing-en' : 'crossing-own', tag: null, rank: GROUP_RANK.obs, rel: true });
      const it = items[items.length - 1];
      let st: GroupSt, q: string | null = null, d = NaN;
      if (inp.whose === 'en') {
        // the En's crossing is a narrows Own fire must cover (an obstacle is only effective if covered by fire)
        const n = nearestPosn(c.at, fwdOrAll);
        st = n.q !== null && n.d <= F.fireM ? 'pass' : 'fail';
        q = n.q?.label ?? null; d = n.d;
        it.tag = `${c.label}: ${st === 'pass' ? 'under fire' : 'not covered'}`;
      } else {
        st = c.st;
        it.tag = c.st === 'pass' ? null : c.label;
      }
      it.st = st;
      const key = `${c.label}|${st}|${q ?? ''}|${inp.whose === 'en' ? '' : c.word}`;
      const set = sets.get(key) ?? { st, label: c.label, ids: [], d: [], q, word: c.word };
      set.ids.push(id); if (Number.isFinite(d)) set.d.push(d);
      sets.set(key, set);
    }
    for (const s of sets.values()) {
      const n = s.ids.length, many = n > 1 ? `${n} × ` : '';
      const ds = s.d.slice().sort((x, y) => x - y).map(fmtM);
      const at = ds.length > 1 ? `${ds.slice(0, -1).join(', ')} and ${ds[ds.length - 1]}` : ds[0] ?? '';
      const text = inp.whose !== 'en' ? s.word
        : s.st === 'pass' ? `under Own fire from ${s.q} (${at}, reach ${fmtM(F.fireM)})`
        : `not covered by Own fire: the nearest posn${s.q ? `, ${s.q}, is ${at} away` : ' is out of reach'} (reach ${fmtM(F.fireM)}); an obstacle works only under fire (ATP 2-01.3 p 4-15)`;
      row({ id: s.ids[0], group: 'obs', st: s.st, name: `${many}${s.label} on ${a.name}`, text, item: s.ids.join(' ') });
    }
  }
  // obstacles drawn across an approach shown
  for (const a of shown) inp.obstacles.forEach((o, i) => {
    const at = o.pts.length > 1 ? crossesAt(a.path, o.pts) : null;
    const near = at ?? (nearestOn(a.path, o.pts[0]).d <= F.nearApchM ? o.pts[0] : null);
    if (!near) return;
    const id = `obs-o${i}`;
    if (inp.whose === 'en' && o.side !== 'enemy') {
      const n = nearestPosn(near, fwdOrAll);
      const ok = n.q !== null && n.d <= F.fireM;
      row({ id: `${id}-${a.id}`, group: 'obs', st: ok ? 'pass' : 'fail', name: `${o.name} on ${a.name}`, text: ok ? `covered by Own fire from ${n.q!.label} (${fmtM(n.d)})` : `not covered by Own fire within ${fmtM(F.fireM)} (ATP 2-01.3 p 4-15): an obstacle not covered is only a delay`, item: id });
    } else if (inp.whose === 'own' && o.side === 'enemy') {
      row({ id: `${id}-${a.id}`, group: 'obs', st: 'warn', name: `En ${o.name} on ${a.name}`, text: `stops ${o.stops.join(', ') || 'every mover'}: breach or go round`, item: id });
    }
  });
  // water an approach shown crosses where the class grid reads no crossing: the approach finder crosses water whose
  // width is not recorded, so the way over is not known
  for (const a of shown) inp.water.forEach((w, i) => {
    const at = crossesAt(a.path, w.pts);
    if (!at) return;
    if ((a.crossings ?? []).some((c) => Math.hypot(c.at.x - at.x, c.at.y - at.y) <= F.nearApchM)) return;
    row({ id: `obs-w${i}-${a.id}`, group: 'obs', st: 'unchecked', name: `${a.name} over ${w.name ?? 'water'}`, text: `no bridge or ford read where it crosses: confirm the way over on the Gr`, item: `obs-w${i}-0` });
  });

  // ── ⇧2 Key Gr: the VG / IG drawn and the highest heights near the plan; held, dominating, overlooking ───────────
  const planElev = (() => { const e = posns.map((p) => p.elevM).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)); return e.length ? e.reduce((s, v) => s + v, 0) / e.length : null; })();
  const within = inp.high.filter((h) => Math.hypot(h.at.x - mid.x, h.at.y - mid.y) <= F.keyGrM);
  const marked = within.filter((h) => h.mark);
  const sheet = within.filter((h) => !h.mark && h.elevM !== null && (planElev === null || h.elevM >= planElev))
    .sort((a, b) => (b.elevM ?? 0) - (a.elevM ?? 0));
  // the heights one keeps apart: a second height within 400 m of a kept one is the same feature
  const picked: MgHigh[] = [];
  for (const h of sheet) {
    if (picked.length >= F.keyGrN) break;
    if (picked.some((p) => Math.hypot(p.at.x - h.at.x, p.at.y - h.at.y) < F.heldM * 2)) continue;
    picked.push(h);
  }
  const obj = posns.find((p) => p.kind === 'obj2') ?? posns.find((p) => p.kind === 'obj');
  [...marked, ...picked].forEach((h, i) => {
    const rise = planElev !== null && h.elevM !== null ? Math.round(h.elevM - planElev) : null;
    const tag = `${h.mark ? `${h.mark} ` : ''}${h.name}${h.elevM !== null ? ` ${Math.round(h.elevM)} m` : ''}${rise !== null && rise > 0 ? ` (+${rise} m)` : ''}`;
    const id = push({ id: `keygr-${i}`, group: 'keygr', shape: 'point', pts: [h.at], style: h.mark ? 'keygr-map' : 'keygr', tag, rank: GROUP_RANK.keygr + (h.mark ? 0 : 0.2), rel: false });
    const n = nearestPosn(h.at, posns.filter((p) => p.kind !== 'obj' && p.kind !== 'obj2'));
    const held = n.q !== null && n.d <= F.heldM;
    const name = `${h.mark ? `${h.mark} ` : ''}${h.name}`;
    if (held) { row({ id: `keygr-${i}`, group: 'keygr', st: 'pass', name, text: `held by ${n.q!.label}${n.d ? ` (${fmtM(n.d)})` : ''}`, item: id }); return; }
    if (inp.task === 'attack' && obj) {
      const d = toPosn(h.at, obj);
      const over = h.elevM !== null && obj.elevM != null && h.elevM - obj.elevM >= F.higherM && d <= F.domM;
      row({ id: `keygr-${i}`, group: 'keygr', st: over ? 'warn' : 'info', name, text: over ? `overlooks ${obj.label} (+${Math.round(h.elevM! - obj.elevM!)} m, ${fmtM(d)}): not in the plan; the En on it sees the assault, Own on it could give fire sp` : `not in the plan; ${fmtM(d)} from ${obj.label}`, item: id });
      return;
    }
    // a defence: higher Gr in front of a posn, inside the band the Dominated check reads, that no posn holds
    const dom = posns.filter((p) => p.elevM != null && h.elevM !== null && h.elevM - p.elevM >= F.higherM && h.at.y > p.centre.y && toPosn(h.at, p) <= F.domM);
    if (dom.length) row({ id: `keygr-${i}`, group: 'keygr', st: 'warn', name, text: `not held; it dominates ${dom.map((p) => p.label).join(', ')} (${fmtM(Math.min(...dom.map((p) => toPosn(h.at, p))))}, ${Math.round(h.elevM! - Math.max(...dom.map((p) => p.elevM!)))} m higher, fit.overlookedM): the En on it looks down into the posn`, item: id });
    else row({ id: `keygr-${i}`, group: 'keygr', st: 'info', name, text: `not held; nearest posn ${n.q ? `${n.q.label} ${fmtM(n.d)}` : 'out of reach'}`, item: id });
  });
  if (!marked.length && !picked.length) row({ id: 'keygr-none', group: 'keygr', st: 'info', name: 'Key Gr', text: `no height above the plan within ${fmtM(F.keyGrM)}${planElev === null ? ' (elevation not loaded)' : ''}`, item: null });

  // ── ⇧7 Rds: MSRs, laterals, Rds, tracks in reach; the HQ's (Assy's) tie to the nearest metalled Rd ───────────────
  const trackBox: Box = { x0: pb.x0 - F.reachM / 2, y0: pb.y0 - F.reachM / 2, x1: pb.x1 + F.reachM / 2, y1: pb.y1 + F.reachM / 2 };
  const named = new Map<string, { id: string; len: number }>();
  inp.roads.forEach((r, i) => {
    const bx = r.metalled || r.msr ? box : trackBox;
    for (const [k, p] of clipLine(r.pts, bx).entries()) {
      if (lenOf(p) < 60) continue;
      const m = midOf(p);
      const en = m.y > frontY + 200;
      const across = Math.abs(p[p.length - 1].x - p[0].x) > Math.abs(p[p.length - 1].y - p[0].y);
      const kind = r.msr ? (en ? 'rd-en-msr' : 'rd-msr') : !r.metalled ? 'rd-tr' : !en && across ? 'rd-lat' : 'rd';
      const word = kind === 'rd-msr' ? 'MSR' : kind === 'rd-en-msr' ? 'En MSR' : kind === 'rd-lat' ? 'Lat' : kind === 'rd-tr' ? 'Tr' : 'Rd';
      const key = `${word}|${r.name}`;
      const id = push({ id: `rds-${i}-${k}`, group: 'rds', shape: 'line', pts: p, style: kind, tag: null, rank: GROUP_RANK.rds + (r.msr ? 0 : kind === 'rd-tr' ? 0.4 : 0.2), rel: false });
      const L = lenOf(p), prev = named.get(key);
      // one tag a road: on its longest piece
      if (!prev || L > prev.len) {
        if (prev) items.find((x) => x.id === prev.id)!.tag = null;
        items[items.length - 1].tag = `${word}${r.name ? ` ${r.name}` : ''}`;
        named.set(key, { id, len: L });
      }
    }
  });
  const tieFrom = inp.task === 'attack' ? posns.find((p) => p.kind === 'assy') : posns.find((p) => p.kind === 'hq') ?? posns.find((p) => p.role === 'hq');
  if (tieFrom) {
    const metalled = inp.roads.filter((r) => r.metalled || r.msr);
    let best: { at: XY; d: number; r: MgRoad } | null = null, msr: { d: number; r: MgRoad } | null = null;
    for (const r of metalled) {
      const n = nearestOn(r.pts, tieFrom.centre);
      if (!best || n.d < best.d) best = { at: n.at, d: n.d, r };
      if (r.msr && (!msr || n.d < msr.d)) msr = { d: n.d, r };
    }
    if (best && best.d <= F.reachM) {
      const id = push({ id: 'rds-tie', group: 'rds', shape: 'line', pts: [tieFrom.centre, best.at], style: 'tie', tag: `${fmtM(best.d)} to Rd`, rank: GROUP_RANK.rds - 0.1, rel: true });
      row({ id: 'rds-tie', group: 'rds', st: 'info', name: `${tieFrom.label} to the Rd`, text: `${fmtM(best.d)} to ${best.r.msr ? 'the MSR' : 'a metalled Rd'}${best.r.name ? ` (${best.r.name})` : ''}${msr && msr.r !== best.r ? `; MSR${msr.r.name ? ` ${msr.r.name}` : ''} ${fmtM(msr.d)}` : ''}`, item: id });
    } else row({ id: 'rds-tie', group: 'rds', st: 'info', name: `${tieFrom.label} to the Rd`, text: `no metalled Rd within ${fmtM(F.reachM)}${inp.roads.length ? '' : ' (no Rd read: the network may still be loading)'}`, item: null });
  }
  const enMsr = items.find((x) => x.style === 'rd-en-msr' && x.tag);
  if (enMsr) row({ id: 'rds-enmsr', group: 'rds', st: 'info', name: 'En MSR', text: `${enMsr.tag!.replace(/^En MSR ?/, '') || 'a road flagged MSR'} ${fmtM(Math.max(0, Math.min(...enMsr.pts.map((p) => p.y)) - frontY))} beyond ${inp.task === 'attack' ? 'the Obj' : 'Own FDL'}`, item: enMsr.id });

  // ── ⇧8 Flanks: the gap to the Own units beside, what each flank rests on, the bdys ───────────────────────────────
  inp.bdys.forEach((b, i) => {
    const parts = clipLine(b.pts, box);
    parts.forEach((p, k) => push({ id: `flanks-b${i}-${k}`, group: 'flanks', shape: 'line', pts: p, style: 'bdy', tag: k === 0 ? `Bdy${b.name ? ` ${b.name}` : ''}` : null, rank: GROUP_RANK.flanks + 0.3, rel: false }));
    if (!parts.length) return;
    const across = posns.filter((q) => q.ring.length >= 3 && crossesAt([...q.ring, q.ring[0]], b.pts));
    if (across.length) row({ id: `flanks-b${i}`, group: 'flanks', st: 'warn', name: `Bdy${b.name ? ` ${b.name}` : ''}`, text: `${across.map((q) => q.label).join(', ')} across it: in the neighbour's area, coordinate or move`, item: `flanks-b${i}-0` });
    else {
      const d = Math.min(...posns.map((q) => (q.ring.length ? lineGap([...q.ring, q.ring[0]], b.pts) : nearestOn(b.pts, q.centre).d)));
      const side = sideWord(nearestOn(b.pts, mid).at.x - mid.x);
      row({ id: `flanks-b${i}`, group: 'flanks', st: 'info', name: `Bdy${b.name ? ` ${b.name}` : ''}`, text: `${fmtM(d)} ${side} of the nearest posn`, item: `flanks-b${i}-0` });
    }
  });
  if (inp.task === 'defence' && front.length) {
    for (const side of [-1, 1] as const) {
      // the flank's end: the outermost corner of the forward posns on that side
      const pts = front.flatMap((p) => p.ring);
      const end = pts.reduce((b, p) => (side * p.x > side * b.x ? p : b), pts[0]);
      const owner = front.find((p) => p.ring.includes(end))!;
      const word = side < 0 ? 'Lt flank' : 'Rt flank';
      const beside = inp.units.filter((u) => side * (u.at.x - end.x) > 0 && Math.abs(u.at.y - end.y) <= F.keyGrM)
        .map((u) => ({ u, d: Math.hypot(u.at.x - end.x, u.at.y - end.y) })).sort((a, b) => a.d - b.d)[0];
      const rest = [...inp.water.map((w) => ({ name: w.name ?? 'water', pts: w.pts })), ...inp.obstacles.filter((o) => o.side !== 'enemy' && o.pts.length > 1).map((o) => ({ name: o.name, pts: o.pts }))]
        .map((l) => ({ ...l, n: nearestOn(l.pts, end) })).filter((l) => side * (l.n.at.x - end.x) >= -50).sort((a, b) => a.n.d - b.n.d)[0];
      if (beside && beside.d <= F.keyGrM) {
        const ok = beside.d <= F.fireM;
        const id = push({ id: `flanks-gap${side}`, group: 'flanks', shape: 'line', pts: [end, beside.u.at], style: ok ? 'gap-ok' : 'gap-open', tag: `gap ${fmtM(beside.d)}`, rank: GROUP_RANK.flanks, rel: true, st: ok ? 'pass' : 'warn' });
        row({ id, group: 'flanks', st: ok ? 'pass' : 'warn', name: word, text: ok ? `${beside.u.label} ${fmtM(beside.d)} from ${owner.label}: the gap under fire (reach ${fmtM(F.fireM)})` : `gap ${fmtM(beside.d)} from ${owner.label} to ${beside.u.label}: beyond the forward posns' reach (${fmtM(F.fireM)}); OP, patrols or an obstacle in it`, item: id });
      } else if (rest && rest.n.d <= F.fireM) {
        const id = push({ id: `flanks-rest${side}`, group: 'flanks', shape: 'line', pts: [end, rest.n.at], style: 'gap-ok', tag: `rests on ${rest.name}`, rank: GROUP_RANK.flanks, rel: true, st: 'pass' });
        row({ id, group: 'flanks', st: 'pass', name: word, text: `rests on ${rest.name}, ${fmtM(rest.n.d)} from ${owner.label} (under fire, reach ${fmtM(F.fireM)})`, item: id });
      } else {
        const id = push({ id: `flanks-open${side}`, group: 'flanks', shape: 'point', pts: [end], style: 'flank-open', tag: `${word} open`, rank: GROUP_RANK.flanks, rel: true, st: 'unchecked' });
        row({ id, group: 'flanks', st: 'unchecked', name: word, text: `no Own unit drawn ${side < 0 ? 'left' : 'right'} within ${fmtM(F.keyGrM)} and nothing to rest on within ${fmtM(F.fireM)}: confirm who covers it`, item: id });
      }
    }
  }

  // ── ⇧1 Fire: arcs from the forward posns, the dead Gr in them, the killing Gr; an attack's BOF onto the Obj ──────
  if (inp.task === 'defence') {
    for (const p of front) {
      if (p.kind === 'round') continue;
      // the middle of its front edge: as far out along its facing as its outline goes
      const fa = (p.faceDeg ?? 0) * D2R, ux = Math.sin(fa), uy = Math.cos(fa);
      const out = Math.max(...p.ring.map((q) => (q.x - p.centre.x) * ux + (q.y - p.centre.y) * uy));
      const apex = { x: p.centre.x + ux * out, y: p.centre.y + uy * out };
      const id = push({ id: `fire-${p.role}`, group: 'fire', shape: 'area', pts: sector(apex, p.faceDeg ?? 0, F.arcDeg, F.fireM), style: 'fire-arc', tag: null, rank: GROUP_RANK.fire, rel: true });
      const s = inp.seen?.[p.role];
      row({ id, group: 'fire', st: 'info', name: `${p.label} arc`, text: `±${F.arcDeg}° to ${fmtM(F.fireM)}${s && s.n ? `; ${s.seen} of ${s.n} points 300 m to ${fmtM(F.fireM)} out seen` : ''}`, item: id });
    }
    (inp.dead ?? []).forEach((d, i) => push({ id: `fire-dead${i}`, group: 'fire', shape: 'point', pts: [d], style: 'dead', tag: i === 0 ? 'dead Gr' : null, rank: GROUP_RANK.fire + 0.2, rel: true }));
    if (inp.killingGr) push({ id: 'fire-kg', group: 'fire', shape: 'point', pts: [inp.killingGr], style: 'kg', tag: 'KG', rank: GROUP_RANK.fire - 0.1, rel: true });
  } else if (inp.task === 'attack' && obj) {
    const bof = posns.find((p) => p.kind === 'bof');
    if (bof) {
      const d = Math.hypot(obj.centre.x - bof.centre.x, obj.centre.y - bof.centre.y);
      const brg = (Math.atan2(obj.centre.x - bof.centre.x, obj.centre.y - bof.centre.y) * 180) / Math.PI;
      // wide enough to take in the whole Obj as the BOF sees it, and a little more
      const off = (q: XY) => { const a = (Math.atan2(q.x - bof.centre.x, q.y - bof.centre.y) * 180) / Math.PI - brg; return Math.abs(((a + 540) % 360) - 180); };
      const half = Math.min(45, Math.max(...obj.ring.map(off)) + 3);
      const id = push({ id: 'fire-bof', group: 'fire', shape: 'area', pts: sector(bof.centre, brg, half, d + 200), style: 'fire-arc', tag: null, rank: GROUP_RANK.fire, rel: true });
      row({ id, group: 'fire', st: d <= F.fireM ? 'info' : 'warn', name: `${bof.label} onto ${obj.label}`, text: `${fmtM(d)}${d > F.fireM ? `: beyond the reach of ${fmtM(F.fireM)}` : ''}`, item: id });
    }
  }

  // worst first within each group, the groups in their order
  rows.sort((a, b) => GROUP_RANK[a.group] - GROUP_RANK[b.group] || ST_ORDER.indexOf(a.st) - ST_ORDER.indexOf(b.st));
  const count = { fire: 0, keygr: 0, apch: 0, obs: 0, rds: 0, flanks: 0 } as Record<MapGroupId, number>;
  for (const it of items) count[it.group]++;
  return { items, rows, count };
}

/** The worst verdict of a group's rows (the dock's chip colour); info and none read as info. */
export function groupState(rows: MgRow[], g: MapGroupId): GroupSt {
  const st = rows.filter((r) => r.group === g).map((r) => r.st);
  for (const s of ['fail', 'warn', 'unchecked', 'pass'] as GroupSt[]) if (st.includes(s)) return s;
  return 'info';
}

/**
 * Tags kept on the map, decluttered: in rank order, a tag is dropped when its box (screen px, from `place`) overlaps a
 * kept one or a blocked box (the dock, the plan's own labels). `place` returns null for a tag off the screen. With
 * `key`, a tag whose key a kept tag already has is dropped too (one canal in two pieces is named once).
 */
export function declutterTags<T extends { rank: number }>(tags: T[], place: (t: T) => { x0: number; y0: number; x1: number; y1: number } | null, blocked: { x0: number; y0: number; x1: number; y1: number }[] = [], key?: (t: T) => string): T[] {
  const kept: T[] = [];
  const boxes = blocked.slice();
  const keys = new Set<string>();
  for (const t of tags.slice().sort((a, b) => a.rank - b.rank)) {
    const k = key?.(t);
    if (k !== undefined && keys.has(k)) continue;
    const b = place(t);
    if (!b) continue;
    if (boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
    boxes.push(b);
    kept.push(t);
    if (k !== undefined) keys.add(k);
  }
  return kept;
}

// ── the plan's own labels (the user's pick A of plan-builder-label-options.html, 5 Dec 2026) ─────────────────────────

/** A label's box on the screen (px) and the ring it was found on (0: on its anchor). */
export interface LabelBox extends Box { r: number }

const LABEL_DIRS: [number, number][] = [[1, 0], [1, -1], [1, 1], [-1, 0], [-1, -1], [-1, 1], [0, -1], [0, 1]];

/**
 * One placer for the plan's labels: a box w × h px near the anchor (screen px), the first free of `blocked` (`pad` px
 * apart) going out ring by ring (`radii`, 0 = centred on the anchor); in each ring the sides facing `out` (a direction
 * away from the plan's middle) are tried first, so the labels gather round the plan, not across it. Kept `margin` px
 * inside `screen` when given. Null: no room (the dock lists it).
 */
export function placeLabel(ax: number, ay: number, w: number, h: number, blocked: Box[], radii: number[], out: XY | null, screen: { w: number; h: number } | null = null, pad = 2, margin = 4): LabelBox | null {
  const along = (d: [number, number]) => (out ? (d[0] * out.x + d[1] * out.y) / Math.hypot(d[0], d[1]) : 0);
  const dirs = out ? LABEL_DIRS.slice().sort((u, v) => along(v) - along(u)) : LABEL_DIRS;
  for (const r of radii) for (const [dx, dy] of r === 0 ? [[0, 0] as [number, number]] : dirs) {
    const k = dx && dy ? 0.72 : 1;
    const x0 = r === 0 || !dx ? ax - w / 2 : dx > 0 ? ax + r * k : ax - r * k - w;
    const y0 = r === 0 || !dy ? ay - h / 2 : dy > 0 ? ay + r * k : ay - r * k - h;
    const b: LabelBox = { x0, y0, x1: x0 + w, y1: y0 + h, r };
    if (screen && (b.x0 < margin || b.y0 < margin || b.x1 > screen.w - margin || b.y1 > screen.h - margin)) continue;
    if (!blocked.some((o) => b.x0 < o.x1 + pad && b.x1 > o.x0 - pad && b.y0 < o.y1 + pad && b.y1 > o.y0 - pad)) return b;
  }
  return null;
}

/** Where a leader from the anchor meets the label's box (the box's nearest point). */
export const edgePoint = (ax: number, ay: number, b: Box): XY => ({ x: Math.max(b.x0, Math.min(b.x1, ax)), y: Math.max(b.y0, Math.min(b.y1, ay)) });

/** A unit direction from `from` to `to` (screen or map), null when they meet. */
export function outward(from: XY, to: XY): XY | null {
  const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy);
  return L > 1e-9 ? { x: dx / L, y: dy / L } : null;
}

/**
 * The outline's outer corner: the point of the posn's outline farthest out along the line from the plan's middle through
 * the posn's middle (the verdict disc sits there, clear of the unit symbol in the middle). No outline: the middle.
 */
export function outerCorner(outline: XY[], centre: XY, planMid: XY): XY {
  if (outline.length < 3) return centre;
  const d = outward(planMid, centre) ?? { x: 1, y: 0 };
  let best = outline[0], bv = -Infinity;
  for (const q of outline) { const v = (q.x - centre.x) * d.x + (q.y - centre.y) * d.y; if (v > bv) { bv = v; best = q; } }
  return best;
}

/** Words or marks only: true when the posns' middles on the screen (px) lie at least `minGapPx` apart (the median of each one's nearest); fewer than two: words. */
export function wordsFit(pts: XY[], minGapPx: number): boolean {
  if (pts.length < 2) return true;
  const nn = pts.map((p, i) => Math.min(...pts.map((q, j) => (i === j ? Infinity : Math.hypot(q.x - p.x, q.y - p.y))))).sort((a, b) => a - b);
  const m = nn.length % 2 ? nn[(nn.length - 1) / 2] : (nn[nn.length / 2 - 1] + nn[nn.length / 2]) / 2;
  return m >= minGapPx;
}

/** A check of a posn as its tag reads it. */
export interface TagCheck { name: string; st: string }
/** A late move from a posn: its id, where to, its verdict and its minutes in words (PlanWhatIf.moveSpare). */
export interface TagMove { id: string; to: string; st: string; spare: string }
/** A posn's tag: the words, its worst verdict, how many issues it stands for, the moves it names. */
export interface PosnTag { text: string; st: 'fail' | 'warn'; n: number; moves: string[] }

/**
 * A posn's tag. `merge` (planBuilder.map.labels.merge 'posn', the user's pick): one tag a posn, its worst issue in words
 * and " +N" for the others; the issues are its failing and warning checks and each of its late moves ("Res → C Pen posn ·
 * 6 min late"); its Moves in time check stands for itself only when none of its moves is drawn late (the moves say it).
 * Fails first, then warns; at one verdict the checks before the moves. Without `merge`: its worst check alone (the moves
 * carry their own words on their chips). Null: nothing fails or warns.
 */
export function posnTag(label: string, checks: TagCheck[], late: TagMove[], merge: boolean): PosnTag | null {
  const bad = (st: string): st is 'fail' | 'warn' => st === 'fail' || st === 'warn';
  const moves = merge ? late.filter((m) => bad(m.st)) : [];
  const issues: { st: 'fail' | 'warn'; text: string; move: string | null }[] = [
    ...checks.filter((c) => bad(c.st) && !(moves.length && c.name === 'Moves in time')).map((c) => ({ st: c.st as 'fail' | 'warn', text: `${label} · ${c.name}`, move: null })),
    ...moves.map((m) => ({ st: m.st as 'fail' | 'warn', text: `${label} → ${m.to} · ${m.spare}`, move: m.id })),
  ];
  if (!issues.length) return null;
  const order = issues.map((x, i) => ({ x, i })).sort((a, b) => (a.x.st === b.x.st ? a.i - b.i : a.x.st === 'fail' ? -1 : 1)).map((o) => o.x);
  if (!merge) return { text: order[0].text, st: order[0].st, n: 1, moves: [] };
  return { text: `${order[0].text}${order.length > 1 ? ` +${order.length - 1}` : ''}`, st: order[0].st, n: order.length, moves: moves.map((m) => m.id) };
}
