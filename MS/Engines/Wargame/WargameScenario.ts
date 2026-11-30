// WargameScenario.ts -- builds a wargame scenario (contract 1) from what is on the map, and lists what is missing.
// Pure: no DOM, no ArcGIS. It takes the plan records (SerializationEngine.planRecordsOf), the last Check my plan
// (DeploymentBuilderEngine.planCheck), the Ground Guide's approaches view (ipbApproachesAround), the Aprc limits and
// the options, converts Web Mercator to [lon, lat] itself, and returns the scenario with every gap named.
// The scenario carries ORBAT ids only, never ORBAT content.

import { readSymbols, type DrawnSymbol, type PlanRecord } from '../DeploymentBuilder/PlanCheck';
import type { Course, EnOption, Gate, GateState, LonLat, Scenario, ScenarioKind, ScenarioUnit, Success } from './WargameContract';

export interface ScenarioOptions {
  name?: string;
  kind?: ScenarioKind;
  dataset: { bundle: string; orbat?: string; doctrine?: string };
  hLocal: string;
  dDay?: string;
  month?: number | null;
  utcOffsetH: number;
  fromH: number;
  toH: number;
  ground: 'dry' | 'wet' | 'odds';
  pWet?: number | null;
  visibility: 'odds' | 'clear' | 'haze' | 'fog';
  /** The bundle's movers, from the service's info; when given, every mover is checked against it. */
  movers?: string[] | null;
  /** The service's largest area (info limits), km2. */
  maxAreaKm2?: number | null;
  /** Ground round the units and approaches taken into the area, metres (default 3000). */
  areaMarginM?: number;
  /** Today's month, used only when neither dDay nor month is set (said in the notes). */
  todayMonth?: number;
}

export interface BuildInput {
  records: PlanRecord[];
  /** The last Check my plan (a PlanCheck CheckReport), or null. */
  check?: any | null;
  /** guide.ipbApproachesAround(...) (an IpbApchView), or null. */
  apchs?: any | null;
  /** groundAppreciation.limits() (AprcLimits), or null. */
  limits?: any | null;
  options: ScenarioOptions;
}

/** A gap in the scenario: what is missing, what fixes it, and whether a run can go without it. */
export interface Missing { id: string; text: string; fix?: string; blocking: boolean }

export interface Built {
  scenario: Scenario | null;
  missing: Missing[];
  /** What was assumed, said in words (movers, months, which course the gates belong to). */
  notes: string[];
  counts: { own: number; en: number; courses: number; options: number; gates: number };
}

const R = 6378137;
const DEG = 180 / Math.PI;

/** Web Mercator to [lon, lat], rounded to about a centimetre. */
export function toLonLat(p: { x: number; y: number }): LonLat {
  const lon = (p.x / R) * DEG;
  const lat = (2 * Math.atan(Math.exp(p.y / R)) - Math.PI / 2) * DEG;
  return [Math.round(lon * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7];
}

/** Area of a [lon, lat] ring in km2 on a local equal-area projection (as the service works it out). */
export function ringAreaKm2(ring: LonLat[]): number {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  const ky = 110.574, kx = 111.32 * Math.cos(lat0 / DEG);
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += a[0] * kx * (b[1] * ky) - b[0] * kx * (a[1] * ky);
  }
  return Math.abs(s) / 2;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Unit symbol sets of MIL-STD-2525D: land unit, civilian, equipment. */
const UNIT_SETS = new Set(['10', '11', '15']);

/** Is this drawn symbol a unit (a unit symbol, or a position with an echelon such as a Battle Posn)? */
export function isUnit(s: DrawnSymbol): boolean {
  if (s.side === 'other' || !s.pts.length) return false;
  if (/polyline|line/i.test(s.geo)) return false;
  const set = s.sidc.slice(4, 6);
  return UNIT_SETS.has(set) || !!s.ech;
}

/**
 * The bundle mover for a unit: from the 2525D entity (armour and mechanised infantry tracked, motorised wheeled,
 * infantry on foot), a tank role, else on foot for Own and tracked for the En (the Plan Builder's "armour when none").
 */
export function moverFor(s: DrawnSymbol, side: 'own' | 'en'): { mover: string; assumed: boolean } {
  const role = String(s.pbRole ?? '');
  if (/tk|tank|armr|leaguer/i.test(role)) return { mover: 'tracked', assumed: false };
  if (s.sidc.slice(4, 6) === '10') {
    const ent = s.sidc.slice(10, 16);
    if (ent === '120502') return { mover: 'wheeled', assumed: false };
    if (ent.startsWith('1205') || ent === '121102' || ent === '121105') return { mover: 'tracked', assumed: false };
    if (ent === '121104') return { mover: 'wheeled', assumed: false };
    if (ent.startsWith('1211')) return { mover: 'dismounted', assumed: false };
  }
  return side === 'own' ? { mover: 'dismounted', assumed: true } : { mover: 'tracked', assumed: true };
}

const GATE_STATES: GateState[] = ['pass', 'warn', 'fail', 'unchecked'];
const OK_ID = /^[\w.-]{1,80}$/;

function centroid(pts: { x: number; y: number }[]): { x: number; y: number } {
  return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
}

/** Metres between two [lon, lat] (haversine). */
function metres(a: LonLat, b: LonLat): number {
  const p1 = a[1] / DEG, p2 = b[1] / DEG, dp = p2 - p1, dl = (b[0] - a[0]) / DEG;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Widths at each vertex of a line, read off widths given at distances along it (linear between, held at the ends). */
export function widthsAtVertices(line: LonLat[], alongM: number[], widthM: number[]): number[] | null {
  if (!alongM?.length || alongM.length !== widthM?.length) return null;
  const out: number[] = [];
  let d = 0;
  for (let i = 0; i < line.length; i++) {
    if (i > 0) d += metres(line[i - 1], line[i]);
    let w = widthM[0];
    if (d >= alongM[alongM.length - 1]) w = widthM[widthM.length - 1];
    else for (let k = 1; k < alongM.length; k++) {
      if (d <= alongM[k]) {
        const t = alongM[k] === alongM[k - 1] ? 0 : (d - alongM[k - 1]) / (alongM[k] - alongM[k - 1]);
        w = widthM[k - 1] + t * (widthM[k] - widthM[k - 1]);
        break;
      }
    }
    out.push(Math.max(0, Math.round(w)));
  }
  return out;
}

const COURSE_IDS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The middle of the Own units on the map as [lon, lat] (where the Ground Guide reads the En's approaches), or null. */
export function planCentre(records: PlanRecord[]): LonLat | null {
  const own = readSymbols(records ?? []).filter((s) => s.side === 'own' && isUnit(s));
  if (!own.length) return null;
  return toLonLat(centroid(own.map((s) => centroid(s.pts))));
}

/** Build the scenario. */
export function buildScenario(input: BuildInput): Built {
  const o = input.options;
  const missing: Missing[] = [];
  const notes: string[] = [];
  const syms = readSymbols(input.records ?? []);
  const attrsOf = new Map<string, Record<string, any>>();
  for (const r of input.records ?? []) attrsOf.set(String(r.id), (r as any).attrs ?? {});

  // ── units ──
  const units: ScenarioUnit[] = [];
  const unitOfSym = new Map<string, string>();
  const labels = new Map<string, number>();
  let assumedOwn = 0, assumedEn = 0, offMovers = 0;
  const movers = o.movers && o.movers.length ? o.movers : null;
  for (const s of syms) {
    if (!isUnit(s)) continue;
    const side: 'own' | 'en' = s.side === 'own' ? 'own' : 'en';
    const n = units.filter((u) => u.side === side).length + 1;
    const id = `${side === 'own' ? 'u' : 'e'}${n}`;
    let label = (s.label || (s.pbRole ? String(s.pbRole) : '') || s.name || (side === 'own' ? 'Own unit' : 'En unit')).trim();
    const seen = labels.get(label) ?? 0;
    labels.set(label, seen + 1);
    if (seen) label = `${label} (${seen + 1})`;
    const picked = moverFor(s, side);
    let mover = picked.mover;
    const assumed = picked.assumed;
    if (movers && !movers.includes(mover)) {
      const fallback = movers.includes('dismounted') ? 'dismounted' : movers.includes('generic') ? 'generic' : movers[0];
      mover = fallback;
      offMovers++;
    }
    if (assumed && side === 'own') assumedOwn++;
    else if (assumed) assumedEn++;
    const polygon = s.pts.length >= 3 && /polygon|area/i.test(s.geo);
    const u: ScenarioUnit = { id, side, label, mover, at: toLonLat(polygon ? centroid(s.pts) : s.pts[0]) };
    if (s.sidc) u.sidc = s.sidc;
    if (s.ech) u.echelon = s.ech;
    if (polygon) u.outline = s.pts.map(toLonLat);
    if (s.pbRole) u.role = String(s.pbRole);
    const ou = attrsOf.get(String(s.id))?.pbMeta?.orbatUnit ?? s.pbMeta?.orbatUnit;
    if (typeof ou === 'string' && OK_ID.test(ou)) u.orbatUnit = ou;
    if (side === 'en') u.confidence = s.status === '1' ? 'templated' : 'likely';
    units.push(u);
    unitOfSym.set(String(s.id), id);
  }
  const own = units.filter((u) => u.side === 'own');
  const en = units.filter((u) => u.side === 'en');
  if (assumedOwn) notes.push(`${assumedOwn} Own unit${assumedOwn > 1 ? 's' : ''} taken as on foot (no mover in the symbol).`);
  if (assumedEn) notes.push(`${assumedEn} En unit${assumedEn > 1 ? 's' : ''} taken as tracked (armour when none is shown).`);
  if (offMovers) notes.push(`${offMovers} mover${offMovers > 1 ? 's' : ''} not in the bundle replaced by the nearest it holds.`);
  if (!own.length) missing.push({ id: 'units', text: 'No Own units on the map.', fix: 'Build a plan in the Deployment Mgr, or draw it.', blocking: true });
  if (!en.length) missing.push({ id: 'enUnits', text: 'No En units on the map.', fix: 'Draw the En you expect (a templated symbol is enough).', blocking: false });
  if (units.some((u) => u.orbatUnit) && !o.dataset.orbat) {
    for (const u of units) delete u.orbatUnit;
    notes.push('ORBAT ids left out: no ORBAT dataset is set.');
  }

  // ── courses: one per built plan (graphics sharing pbPlanId), else the Own units as drawn ──
  const byPlan = new Map<string, { label: string; units: string[] }>();
  const loose: string[] = [];
  for (const s of syms) {
    const uid = unitOfSym.get(String(s.id));
    if (!uid || !uid.startsWith('u')) continue;
    const a = attrsOf.get(String(s.id)) ?? {};
    const plan = a.pbPlanId ? String(a.pbPlanId) : '';
    if (!plan) { loose.push(uid); continue; }
    if (!byPlan.has(plan)) byPlan.set(plan, { label: String(a.deploymentName ?? s.pbRecipe ?? a.pbRecipe ?? `Plan ${byPlan.size + 1}`), units: [] });
    byPlan.get(plan)!.units.push(uid);
  }
  const courses: Course[] = [];
  const empty = () => ({ gates: [] as Gate[], moves: [], obstacles: [], demolitions: [], sensors: [], fires: [], supply: null });
  for (const [planId, c] of byPlan) {
    if (courses.length >= COURSE_IDS.length) break;
    courses.push({ id: COURSE_IDS[courses.length], label: c.label, planId, units: c.units, ...empty() });
  }
  if (!courses.length && loose.length) courses.push({ id: 'A', label: 'As drawn', units: loose, ...empty() });
  else if (loose.length) notes.push(`${loose.length} Own unit${loose.length > 1 ? 's' : ''} not part of a built plan left out of the courses.`);
  if (own.length && !courses.length) missing.push({ id: 'courses', text: 'No course to play.', blocking: true });

  // ── gates: the last Check my plan's rows, for the course it was made on ──
  let gates = 0;
  const rows: any[] = Array.isArray(input.check?.rows) ? input.check.rows : [];
  if (!rows.length) {
    missing.push({ id: 'gates', text: 'No plan check yet: the gates come from it.', fix: 'Deployment Mgr → Intelligent Deployment → Check my plan.', blocking: false });
  } else if (courses.length) {
    const planId = String(input.check?.planId ?? input.check?.mapped?.planId ?? '');
    const target = courses.find((c) => c.planId && c.planId === planId) ?? courses[0];
    target.gates = rows.filter((r) => r && r.name).map((r): Gate => {
      const g: Gate = { name: String(r.name), st: GATE_STATES.includes(r.st) ? r.st : 'unchecked', reason: String(r.reason ?? '') };
      const d = r.detail;
      if (d && typeof d === 'object') {
        g.detail = {};
        if (d.head) g.detail.head = String(d.head);
        if (Array.isArray(d.items) && d.items.length) g.detail.items = d.items.map(String);
        if (d.why) g.detail.why = String(d.why);
        if (Array.isArray(d.fix) && d.fix.length) g.detail.fix = d.fix.map(String);
      }
      return g;
    });
    gates = target.gates.length;
    if (courses.length > 1) {
      notes.push(`The gates are the last plan check's, given to course ${target.id} (${target.label}).`);
      for (const c of courses) if (c !== target) missing.push({ id: `gates-${c.id}`, text: `Course ${c.id} (${c.label}) has no gates: only the last plan check can be read.`, fix: 'Check that plan last to give it its gates.', blocking: false });
    }
  }

  // ── En options: the Ground Guide's approaches, else approaches drawn on the map ──
  const enIds = en.map((u) => u.id);
  const options: EnOption[] = [];
  const aas: any[] = Array.isArray(input.apchs?.aas) ? input.apchs.aas : [];
  for (const aa of aas) {
    if (aa?.viable === false || !Array.isArray(aa?.line) || aa.line.length < 2) continue;
    const line = aa.line.map(toLonLat);
    const opt: EnOption = { id: `o${options.length + 1}`, label: `Apch ${aa.id ?? options.length + 1}`, force: enIds, avenue: { line } };
    const w = widthsAtVertices(line, aa.alongM, aa.widthM);
    if (w) opt.avenue!.widthM = w;
    if (aa.onto && Number.isFinite(aa.onto.x)) opt.onto = toLonLat(aa.onto);
    options.push(opt);
  }
  if (!options.length) {
    for (const s of syms) {
      if (s.side !== 'enemy' || !/polyline|line/i.test(s.geo) || s.pts.length < 2) continue;
      options.push({ id: `o${options.length + 1}`, label: `Drawn apch ${options.length + 1}`, force: enIds, avenue: { line: s.pts.map(toLonLat) } });
    }
    if (options.length) notes.push('En options are the approaches drawn on the map.');
  }
  if (!options.length) missing.push({ id: 'enOptions', text: 'No En options: turn on the Ground Guide, or draw an approach.', blocking: false });
  else notes.push('En option priors are not set: the options count alike until you give them.');

  // ── success: what the Aprc limits say that a test can carry ──
  const success: Success[] = [];
  const delayH = Number(input.limits?.delayH);
  if (Number.isFinite(delayH) && delayH > 0) success.push({ id: 's1', kind: 'delayFor', forH: delayH });
  if (!success.length) missing.push({ id: 'success', text: 'No test of the aim yet.', fix: 'Set the Aprc limitations (a delay in hours is read now).', blocking: false });

  // ── area: round the units and approaches, with a margin ──
  const pts: LonLat[] = [];
  for (const u of units) { pts.push(u.at); for (const p of u.outline ?? []) pts.push(p); }
  for (const op of options) for (const p of op.avenue?.line ?? []) pts.push(p);
  let ring: LonLat[] = [];
  if (pts.length) {
    const margin = Math.max(0, o.areaMarginM ?? 3000);
    const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const dLat = margin / 110574, dLon = margin / (111320 * Math.cos(lat / DEG));
    const w = Math.min(...pts.map((p) => p[0])) - dLon, e = Math.max(...pts.map((p) => p[0])) + dLon;
    const s = Math.min(...pts.map((p) => p[1])) - dLat, n = Math.max(...pts.map((p) => p[1])) + dLat;
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
    ring = [[r6(w), r6(s)], [r6(e), r6(s)], [r6(e), r6(n)], [r6(w), r6(n)]];
    const km2 = ringAreaKm2(ring);
    if (o.maxAreaKm2 && km2 > o.maxAreaKm2) missing.push({ id: 'area', text: `The area is ${Math.round(km2)} km², more than the service takes (${o.maxAreaKm2} km²).`, fix: 'Leave out symbols far from the plan.', blocking: true });
  }

  // ── clock and data ──
  if (!HHMM.test(o.hLocal ?? '')) missing.push({ id: 'clock', text: 'H is not set as HH:MM.', fix: 'Set H in the Wargame settings or the Aprc.', blocking: true });
  const dDay = o.dDay && DATE.test(o.dDay) ? o.dDay : undefined;
  let month = o.month && o.month >= 1 && o.month <= 12 ? Math.round(o.month) : undefined;
  if (!dDay && !month) {
    month = o.todayMonth ?? new Date().getUTCMonth() + 1;
    notes.push(`No D Day set: the month is taken as ${month}.`);
  }
  if (dDay && month && Number(dDay.slice(5, 7)) !== month) month = undefined; // the date decides
  if (!o.dataset?.bundle) missing.push({ id: 'dataset', text: 'No terrain bundle named.', fix: 'Set wargame.dataset.bundle to the key the service knows.', blocking: true });

  const kind: ScenarioKind = o.kind ?? (input.check?.task === 'attack' ? 'attk' : 'def');
  const counts = { own: own.length, en: en.length, courses: courses.length, options: options.length, gates };
  if (missing.some((m) => m.blocking)) return { scenario: null, missing, notes, counts };

  const clock: Scenario['clock'] = { hLocal: o.hLocal, utcOffsetH: o.utcOffsetH, fromH: o.fromH, toH: o.toH };
  if (dDay) clock.dDay = dDay;
  if (month) clock.month = month;
  const data: Scenario['data'] = { bundle: o.dataset.bundle };
  if (o.dataset.orbat) data.orbat = o.dataset.orbat;
  if (o.dataset.doctrine) data.doctrine = o.dataset.doctrine;
  const scenario: Scenario = {
    contract: 1,
    name: o.name || courses.map((c) => c.label).join(' / ') || 'Plan on the map',
    kind,
    data,
    area: { ring },
    clock,
    conditions: { ground: o.ground, pWet: o.ground === 'odds' ? (o.pWet ?? null) : (o.pWet ?? null), visibility: o.visibility },
    units,
    courses,
    enOptions: options,
    success,
    inputs: [],
  };
  if (o.ground === 'odds' && (scenario.conditions.pWet == null)) {
    missing.push({ id: 'pWet', text: 'Ground "odds" needs the chance of wet ground.', fix: 'Set wargame.pWet (0 to 1).', blocking: true });
    return { scenario: null, missing, notes, counts };
  }
  return { scenario, missing, notes, counts };
}
