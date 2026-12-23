// WargameScenario.ts -- builds a wargame scenario (contract 1) from what is on the map, and lists what is missing.
// Pure: no DOM, no ArcGIS. It takes the plan records (SerializationEngine.planRecordsOf), the last Check my plan
// (DeploymentBuilderEngine.planCheck), the Ground Guide's approaches view (ipbApproachesAround), the Aprc limits and
// the options, converts Web Mercator to [lon, lat] itself, and returns the scenario with every gap named.
// The scenario carries ORBAT ids only, never ORBAT content.

import { attackEchelonOf, isAxisKey, mergeCoyArrows, readSymbols, strengthOfSyms, type DrawnSymbol, type PlanRecord } from '../DeploymentBuilder/PlanCheck';
import { EN_EVENT_WORDS } from './WargameFormat';
import type { Advance, AdvanceAxis, AdvanceEchelon, AdvanceLine, AirAvenue, Attack, AttackLeftOut, AttackPhase, BridgeClass, Course, Crossing, Demolition, EnEventId, EnOption, Fire, Gate, GateState, LonLat, Move, Obstacle, Scenario, ScenarioKind, ScenarioUnit, Sensor, Site, Success, Supply, WdrArea, WdrGroup, WdrPosn, WdrStep, Withdrawal } from './WargameContract';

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
  /**
   * 2 Dec 2026: bridge classes the planner gave in answer to a finding's ask (or set in wargame.bridgeClasses), sent
   * as scenario bridges[] (source answer) when they lie round the area; they come after the symbols' recce classes.
   */
  bridgeClasses?: Array<{ at: LonLat; class: number; label?: string }> | null;
  /**
   * The service's bundle carries the rain grid (info `grids` lists `rain`): ground "odds" with no pWet takes the month's
   * share of wet-ground days at the area's middle from it. False: pWet is needed; null / undefined: not known yet.
   */
  rainOdds?: boolean | null;
  /** The service's largest area (info limits), km2. */
  maxAreaKm2?: number | null;
  /** Ground round the units and approaches taken into the area, metres (default 3000). */
  areaMarginM?: number;
  /** Today's month, used only when neither dDay nor month is set (said in the notes). */
  todayMonth?: number;
  /**
   * Phase 3: the user's own figures, passed to the service as they are (each shown as "Your input" in every proof
   * that uses it): detect.meanTimeMin[.kind], detect.nightRangeM.<kind>, detect.rangeM.<kind>, drone.<id>.<figure>.
   */
  inputs?: Array<{ path: string; value: number; reason?: string }>;
  /**
   * Data gap 2: the drone types the books describe (droneTypesFrom(WargameDoctrine.json)), so a drone whose label names
   * one is said to take the book's figures and only what the book leaves out is asked for. Absent: every figure is asked.
   */
  droneTypes?: DroneTypeInfo[] | null;
  /** Phase 9: the figures Gather reads an attack with (attackFiguresFrom(PlanDoctrine.json)); absent: the defaults, said. */
  attack?: AttackFigures | null;
  /** Phase 10: the figures Gather lays a night withdrawal's programme with (withdrawalFiguresFrom(PlanDoctrine.json)). */
  withdrawal?: WithdrawalFigures | null;
  /**
   * Phase 10 (wargame.wdrFollowUp, 3 Dec 2026): when the En follows a night withdrawal: at first light after the final
   * abandonment (the default), at the final abandonment, or when the En sees it (first light at the latest). A day
   * withdrawal and a delay are made in contact: the En follows from H.
   */
  wdrFollowUp?: 'firstLight' | 'abandon' | 'seen' | null;
  /**
   * Phase 13 (wargame.szHold, 3 Dec 2026): how long a DL of the covering troops' battle holds: `turn` the book's 3 h
   * from contact (the default), `outflank` until the En's follow-up gets round it, `reach` until he is within its reach.
   */
  szHold?: 'turn' | 'outflank' | 'reach' | null;
}

/** Phase 9: the figures Gather reads an Own attack and the En counter-attacks with. */
export interface AttackFigures {
  /** The Assy Area at most this far from the Obj (PlanDoctrine attack.assyFromObjM, its top: IBB s42 para 1 c p 180, 1-5 miles). */
  assyFromObjMaxM?: number | null;
  /** The En's counter-attack force waits up to this far beyond the last Obj (PlanDoctrine attack.counter.fromM, E). */
  counterFromM?: number | null;
  /**
   * Phase 14: each echelon's strength in rifle-Coy equivalents (PlanDoctrine enemy.levels.<ech>.strength, SO's Hbk 2019
   * pp 601-611): an attack read from its symbols is planned at the echelon Check my plan gives it from these.
   */
  levels?: Record<string, number> | null;
}

/** Phase 9: the attack figures of a PlanDoctrine.json document. */
export function attackFiguresFrom(plan: any): AttackFigures {
  const a = plan?.attack;
  const top = Array.isArray(a?.assyFromObjM?.value) ? Number(a.assyFromObjM.value[1]) : Number(a?.assyFromObjM?.value);
  const from = Number(a?.counter?.fromM?.value);
  const out: AttackFigures = {};
  if (Number.isFinite(top) && top > 0) out.assyFromObjMaxM = top;
  if (Number.isFinite(from) && from > 0) out.counterFromM = from;
  const lv = plan?.enemy?.levels;
  if (lv && typeof lv === 'object') {
    const levels: Record<string, number> = {};
    for (const [k, v] of Object.entries(lv)) { const n = Number((v as any)?.strength); if (/^\d+$/.test(k) && Number.isFinite(n) && n > 0) levels[k] = n; }
    if (Object.keys(levels).length) out.levels = levels;
  }
  return out;
}

/**
 * Phase 9: a D-time ("0600 D+1", "0600 hrs D+1", "D-1 1000", "06:00 D Day", "0600") in minutes from 0000 hrs D Day, null
 * when it is none of these. The same reading as AprcMechs.parseDTime (the Aprc's limitations), kept here so the
 * scenario module stays free of the Aprc's imports; run.mjs checks the two agree.
 */
export function dTimeMin(s: string | null | undefined): number | null {
  const t = String(s ?? '').trim();
  if (!t) return null;
  const dm = /\bD\s*([+-])\s*(\d{1,2})\b/i.exec(t);
  const day = dm ? (dm[1] === '-' ? -1 : 1) * Number(dm[2]) : 0;
  const rest = dm ? t.replace(dm[0], ' ') : t;
  const cm = /(?:^|[^\d])([01]?\d|2[0-3]):?([0-5]\d)(?!\d)/.exec(rest);
  if (!cm) return null;
  return day * 1440 + Number(cm[1]) * 60 + Number(cm[2]);
}

/** Data gap 2: a drone type the books describe (WargameDoctrine.json drone.types), as the board reads it. */
export interface DroneTypeInfo {
  id: string;
  name: string;
  side: 'own' | 'en';
  /** Types sharing a family (Searcher Mk I and Mk II): a label naming only the family picks no mark. */
  family?: string;
  match: string[];
  exclude: string[];
  /** The figures the book gives for it (enduranceH, cruiseKmh, rangeKm, ceilingM, heightM ...). */
  figures: string[];
}

/** The figures a drone on the map needs (Gather sets no orbit, so no cruise speed), with the words for them. */
export const DRONE_NEEDS: Array<[string, string]> = [
  ['enduranceH', 'endurance'], ['launchMin', 'launch and recovery'], ['turnMin', 'turnaround'], ['airframes', 'airframes'],
  ['heightM', 'height'], ['reachM', 'sensor reach'],
];

/** Data gap 2: the drone types of a WargameDoctrine.json document, sorted by id as the service reads them. */
export function droneTypesFrom(doc: any): DroneTypeInfo[] {
  const types = doc?.drone?.types;
  if (!types || typeof types !== 'object') return [];
  const words = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : [])
    .map((x) => droneWords(String(x)).trim()).filter(Boolean);
  const out: DroneTypeInfo[] = [];
  for (const id of Object.keys(types).sort()) {
    const t = types[id];
    if (!t || typeof t !== 'object' || Array.isArray(t)) continue;
    const name = String(t.name ?? id);
    const figures = Object.keys(t).filter((k) => {
      const v = t[k]?.value;
      return k !== 'name' && k !== 'side' && k !== 'family' && k !== 'match' && k !== 'exclude' && k !== 'night'
        && (typeof v === 'number' || (Array.isArray(v) && v.length === 2 && v.every((x: unknown) => typeof x === 'number')));
    });
    const ti: DroneTypeInfo = { id, name, side: t.side === 'own' ? 'own' : 'en', match: words(t.match), exclude: words(t.exclude), figures };
    if (typeof t.family === 'string' && t.family) ti.family = droneWords(t.family).trim();
    if (ti.match.length) out.push(ti);
  }
  return out;
}

/** A label as the service matches it: lower case, every run of other characters one space, a space each end. */
export function droneWords(s: string): string {
  return ' ' + s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}

/**
 * The type a drone's label names, as the service finds it: the first type (by id) one of whose words is in the label
 * and none of whose excluded words is; else, when the label names only a family the books split into marks, that family.
 */
export function droneTypeOf(label: string, types: DroneTypeInfo[] | null | undefined): { type: DroneTypeInfo | null; family: string } {
  const w = droneWords(label || '');
  if (!w.trim() || !types?.length) return { type: null, family: '' };
  for (const t of types) {
    if (t.exclude.some((x) => w.includes(` ${x} `))) continue;
    if (t.match.some((m) => w.includes(` ${m} `))) return { type: t, family: '' };
  }
  const fams = new Map<string, number>();
  for (const t of types) if (t.family) fams.set(t.family, (fams.get(t.family) ?? 0) + 1);
  for (const [fam, n] of fams) if (n > 1 && w.includes(` ${fam} `)) return { type: null, family: fam };
  return { type: null, family: '' };
}

export interface BuildInput {
  records: PlanRecord[];
  /** The last Check my plan (a PlanCheck CheckReport), or null. */
  check?: any | null;
  /**
   * Change B: Check my plan on each built course (by pbPlanId; a CheckReport each, run headless with the tab's En,
   * ground and threat). A course with one takes its gates and moves from it; the others fall back to `check`.
   * Absent: only `check` is read, as before.
   */
  checks?: Record<string, any> | null;
  /** Why a course's own check could not be run (by pbPlanId), said in its gap. */
  checkWhy?: Record<string, string> | null;
  /** guide.ipbApproachesAround(...) (an IpbApchView), or null. */
  apchs?: any | null;
  /** groundAppreciation.limits() (AprcLimits), or null. */
  limits?: any | null;
  /** Phase 6: guide.ipbAir() (an IpbAirView: the air avenues read, whose side, the band of heights), or null. */
  air?: any | null;
  options: ScenarioOptions;
}

/** A gap in the scenario: what is missing, what fixes it, and whether a run can go without it. */
export interface Missing { id: string; text: string; fix?: string; blocking: boolean }

export interface Built {
  scenario: Scenario | null;
  missing: Missing[];
  /** What was assumed, said in words (movers, months, which course the gates belong to). */
  notes: string[];
  counts: { own: number; en: number; courses: number; options: number; gates: number; guns?: number; ad?: number; killing?: number; air?: number; phases?: number; catk?: number; atkFromSymbols?: number; crossings?: number; wdrGroups?: number; wdrPosns?: number; advAxes?: number; advEchelons?: number; szDls?: number };
}

const R = 6378137;
const DEG = 180 / Math.PI;

/**
 * Web Mercator to [lon, lat], rounded to about a centimetre. Takes a point as {x, y} (plan records) or as [x, y] (the
 * Ground Guide's MercXY: its approach lines, FUPs and objective points).
 */
export function toLonLat(p: { x: number; y: number } | [number, number]): LonLat {
  const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y;
  const lon = (x / R) * DEG;
  const lat = (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * DEG;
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

/** Battle Posn and its kinds (2525D 151200, 151201, 151203): a posn the unit in it holds. */
export const isPosnKey = (k: string): boolean => k === '25151200' || k === '25151201' || k === '25151203';

/**
 * The En's ways in, as drawn: Main Attk, Sp Attk, Multi Head Main Attk, Avenue of Apchs, Mob Corridors, Counter Attk
 * (2525D 151403, 151404, 151408, 120204, 110101, 340600), each read along its centre line (CTRL_PTS). Phase lines,
 * start lines, FUPs and other control lines are not ways in.
 */
export const EN_WAY_KEYS: Record<string, string> = {
  '25151403': 'Main Attk', '25151408': 'Main Attk', '25151404': 'Sp Attk', '25120204': 'Avenue of Apchs',
  '25110101': 'Mob Corridor', '25340600': 'C Attk',
};

function inRing(p: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const GATE_STATES: GateState[] = ['pass', 'warn', 'fail', 'unchecked'];

function gateOf(r: any, prefix = ''): Gate {
  const g: Gate = { name: `${prefix}${String(r.name)}`, st: GATE_STATES.includes(r.st) ? r.st : 'unchecked', reason: String(r.reason ?? '') };
  const d = r.detail;
  if (d && typeof d === 'object') {
    g.detail = {};
    if (d.head) g.detail.head = String(d.head);
    if (Array.isArray(d.items) && d.items.length) g.detail.items = d.items.map(String);
    if (d.why) g.detail.why = String(d.why);
    if (Array.isArray(d.fix) && d.fix.length) g.detail.fix = d.fix.map(String);
  }
  return g;
}

/**
 * A Check my plan report as gates: the plan's rows, and for an attack each axis's own rows (Obj, FUP, SL, BOF, H-hour,
 * fire lifts ...) named after the axis, as the check lays them out in its groups.
 */
export function gatesFromCheck(check: any): Gate[] {
  const out: Gate[] = [];
  for (const r of Array.isArray(check?.rows) ? check.rows : []) if (r && r.name) out.push(gateOf(r));
  for (const gr of Array.isArray(check?.groups) ? check.groups : []) {
    const label = String(gr?.label ?? gr?.id ?? 'Axis').trim();
    for (const r of Array.isArray(gr?.rows) ? gr.rows : []) if (r && r.name) out.push(gateOf(r, `${label}: `));
  }
  return out;
}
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

/**
 * Phase 3: the 2525D points that are sensors, with the kind the service reads them as (an OP's 3 m eye and optical
 * reach; a post's standing eye and binoculars; a drone's figures are the user's inputs). Own ones are a course's
 * sensors; En ones are his posns that look (the exposure model), never part of an option's moving force.
 */
export const SENSOR_KEYS: Record<string, string> = {
  '25160100': 'op', // Obsn Post / Outpost (unspecified)
  '25160200': 'op', // Obsn Post / Outpost (specified)
  '25160202': 'op', // Fwd Observer Outpost / Posn
  '25160206': 'op', // Recce Outpost
  '25160204': 'post', // Sensor Outpost / Listening Post
  '25160205': 'post', // Combat Outpost
  '25182000': 'drone', // Unmanned Aerial Sys (UAS / UA) point
  '01110300': 'drone', // UA / UAV / UAS / RPV
  '01110400': 'drone', // Vertical-Takeoff UAV
};

/**
 * Phase 4: the Own obstacles on the map, with the kind the service reads them as: minefields and mined areas
 * (areas: the book's breach time), ditches and DCBs, wire, obstacle lines (lines: timed by the way round only).
 * Decoy minefields are left out.
 */
export const OBSTACLE_KEYS: Record<string, string> = {
  '25270701': 'minefield', '25270702': 'minefield', '25270703': 'minefield', '25270704': 'minefield',
  '25270705': 'minefield', '25270706': 'minefield', '25270707': 'minefield', '25270800': 'minefield',
  '25290201': 'ditch', '25290202': 'ditch', '25290203': 'ditch',
  '25290301': 'wire', '25290302': 'wire', '25290303': 'wire', '25290304': 'wire', '25290305': 'wire',
  '25290306': 'wire', '25290307': 'wire', '25290308': 'wire', '25290309': 'wire',
  '25290100': 'obstacle line',
};

/** Phase 4: bridge symbols; one whose label says it is to be blown (Dml, demolish, reserved, blow) is a demolition. */
export const BRIDGE_KEYS = new Set(['25271400', '25271100', '20110701']);
const DML_WORDS = /\b(dml|demol\w*|reserved|blow\w*)\b/i;
/** 2 Dec 2026: a bridge symbol whose label gives its load class (Cl 60, Class 40, MLC 70) is a recce class. */
const CLASS_WORDS = /\b(?:cl|class|mlc)\s*[-:.]?\s*(\d{1,3})\b/i;

/** The load class a bridge label gives (1-150), or null. */
export function bridgeClassOf(label: string): number | null {
  const m = CLASS_WORDS.exec(label || '');
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 150 ? n : null;
}

/**
 * Phase 4: where a course is supplied from, best first: a supply or replenishment point, then an admin or support
 * area, then a depot. The nearest of the best kind present is the course's source.
 */
export const SUPPLY_KEYS: Record<string, number> = {
  '25321700': 1, '25181101': 1, '25181100': 1, '25321200': 1, '25181102': 1, '25320200': 1, '25320300': 1,
  '25150207': 2, '25150202': 2, '25310500': 2, '25310600': 2, '25310700': 2,
  '20120601': 3, '20120504': 3,
};

/** Phase 4: a medical facility; its label says which (FTC, RAP, else an ADS). */
export const MEDICAL_KEY = '20121412';

/** The medical kind a label names. */
export function medicalKind(label: string): 'ads' | 'ftc' | 'rap' {
  if (/\bftc\b|treatment cent|hospital|\bcmh\b/i.test(label)) return 'ftc';
  if (/\brap\b|aid post/i.test(label)) return 'rap';
  return 'ads';
}

/** A plan-metre point to Web Mercator through the check's frame (PlanFit.toWorld, the same three lines). */
export function planToWorld(f: { anchor: { x: number; y: number }; bearing: number; k: number; pivot?: { x: number; y: number } }, p: { x: number; y: number }): { x: number; y: number } {
  const pv = f.pivot ?? { x: 0, y: 0 };
  const lx = (p.x - pv.x) * f.k, ly = (p.y - pv.y) * f.k;
  const c = Math.cos(f.bearing), s = Math.sin(f.bearing);
  return { x: f.anchor.x + lx * c + ly * s, y: f.anchor.y - lx * s + ly * c };
}

/** The unit nearest a place, or null. */
const EN_EVENTS: EnEventId[] = ['E1', 'E2', 'E3', 'E4'];

/**
 * The events a plan check's what-if move is ordered at and done by (PlanWhatIf Trigger orderedAt / dueBy, 5 Dec 2026),
 * on one approach, the earlier first; null when the check gave none (or an event the service does not time, E0 the En
 * start): then the move races the En to the place.
 */
export function moveEvents(t: any): { from: EnEventId; by: EnEventId; apch: string } | null {
  const a = t?.orderedAt, b = t?.dueBy;
  const from = EN_EVENTS.indexOf(a?.ev), by = EN_EVENTS.indexOf(b?.ev);
  if (from < 0 || by < 0 || from >= by) return null;
  const apch = String(b?.apch ?? a?.apch ?? '').trim();
  return { from: EN_EVENTS[from], by: EN_EVENTS[by], apch };
}

function nearestUnit(list: ScenarioUnit[], at: LonLat): ScenarioUnit | null {
  let best: ScenarioUnit | null = null, bd = Infinity;
  for (const u of list) {
    const d = metres(u.at, at);
    if (d < bd) ((bd = d), (best = u));
  }
  return best;
}

/** The middle of the Own units on the map as [lon, lat] (where the Ground Guide reads the En's approaches), or null. */
export function planCentre(records: PlanRecord[]): LonLat | null {
  const own = readSymbols(records ?? []).filter((s) => s.side === 'own' && isUnit(s));
  if (!own.length) return null;
  return toLonLat(centroid(own.map((s) => centroid(s.pts))));
}

/** Phase 6: the 2525D areas Own draws that are killing areas (the fires model times the En's lead inside each). */
export const KILL_KEYS: Record<string, string> = {
  '25242300': 'Killing Gr', '25242302': 'Killing Zone', '25151300': 'Engagement Area',
};
/** Phase 6: a Low Level Transit Route, a way through the air drawn on the map. */
export const LLTR_KEY = '25170200';
/** A built plan's gun area roles: gunArea, gunArea2 ... (a Div Arty's Regts), gunAreaS2 ... (a Bty's sections). */
const GUN_ROLE = /^gunArea(\d*)(S\d+)?$/;
/** A built plan's AD fire unit roles: ad1, ad2 ... in the order the plan's AD sited them. */
const AD_ROLE = /^ad(\d+)$/;

/**
 * Phase 6: the courses' fire units and killing areas. A gun area or AD site of a built plan takes the unit and weapon
 * the plan was built with (its pbMeta.arty / pbMeta.ad); one with no such record is left out (said so): its weapon is
 * not known. Returns the counts for the Start view.
 */
function gatherFires(syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, courses: Course[], forCourses: (s: DrawnSymbol) => Course[], notes: string[]): { guns: number; ad: number; killing: number } {
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const metaOf = new Map<string, any>();
  for (const s of syms) {
    const plan = planOf(s);
    const meta = s.pbMeta ?? attrsOf.get(String(s.id))?.pbMeta;
    if (plan && meta && (meta.arty || meta.ad) && !metaOf.has(plan)) metaOf.set(plan, meta);
  }
  const ids = new Map<Course, number>();
  const push = (c: Course, f: Omit<Fire, 'id'>) => {
    const n = (ids.get(c) ?? c.fires.length) + 1;
    ids.set(c, n);
    c.fires.push({ id: `f${n}`, ...f } as Fire);
  };
  let guns = 0, ad = 0, killing = 0, noMeta = 0;
  // gun areas: a Regt's (or a Div Arty Regt's) area, its sections sharing its guns
  const groups = new Map<string, DrawnSymbol[]>();
  for (const s of syms) {
    const m = s.side === 'own' && s.pbRole ? GUN_ROLE.exec(String(s.pbRole)) : null;
    if (!m || !s.pts.length) continue;
    const key = `${planOf(s)}|${m[1]}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  for (const [key, list] of groups) {
    const [plan, idx] = key.split('|');
    const arty = metaOf.get(plan)?.arty;
    if (!arty) { noMeta += list.length; continue; }
    const regts: any[] = Array.isArray(arty.regts) ? arty.regts : [];
    const unit = regts.length ? (regts[(Number(idx) || 1) - 1] ?? regts[0]) : arty;
    const weapon = String(unit?.weapon?.id ?? '');
    const total = Number(unit?.guns) || 0;
    list.forEach((s, i) => {
      const count = list.length > 1 ? Math.floor(total / list.length) + (i < total % list.length ? 1 : 0) : total;
      const f: Omit<Fire, 'id'> = { kind: 'guns', at: toLonLat(s.pts.length >= 3 ? centroid(s.pts) : s.pts[0]) };
      const label = (s.label || unit?.name || '').trim();
      if (label) f.label = label;
      if (OK_ID.test(weapon)) f.weapon = weapon;
      if (count > 0) f.count = count;
      if (typeof unit?.id === 'string' && OK_ID.test(unit.id)) f.orbatUnit = unit.id;
      if (!f.weapon && !f.orbatUnit) { noMeta++; return; }
      for (const c of courses.filter((k) => k.planId === plan)) push(c, f);
      guns++;
    });
  }
  // AD fire units: the FU the plan sited in that order, by its longest-reaching weapon
  for (const s of syms) {
    const m = s.side === 'own' && s.pbRole ? AD_ROLE.exec(String(s.pbRole)) : null;
    if (!m || !s.pts.length) continue;
    const plan = planOf(s);
    const fu = metaOf.get(plan)?.ad?.fus?.[Number(m[1]) - 1];
    const ws: any[] = Array.isArray(fu?.weapons) ? fu.weapons : [];
    const w = ws.filter((x) => typeof x?.id === 'string' && OK_ID.test(x.id)).sort((a, b) => (Number(b.effM) || 0) - (Number(a.effM) || 0))[0];
    if (!w) { noMeta++; continue; }
    const f: Omit<Fire, 'id'> = { kind: 'ad', at: toLonLat(s.pts.length >= 3 ? centroid(s.pts) : s.pts[0]), weapon: w.id };
    const label = (s.label || fu?.name || '').trim();
    if (label) f.label = label;
    if (Number(w.count) > 0) f.count = Number(w.count);
    for (const c of courses.filter((k) => k.planId === plan)) push(c, f);
    ad++;
  }
  // killing areas drawn by Own
  for (const s of syms) {
    if (s.side !== 'own' || !KILL_KEYS[s.key] || s.pts.length < 3) continue;
    const f: Omit<Fire, 'id'> = { kind: 'killingArea', ring: s.pts.map(toLonLat) };
    const label = (s.label || '').trim();
    f.label = label || `${KILL_KEYS[s.key]} ${killing + 1}`;
    for (const c of forCourses(s)) push(c, f);
    killing++;
  }
  if (guns) notes.push(`${guns} gun area${guns > 1 ? 's' : ''} of a built plan timed against the En's ways at the reach and rates the ORBAT prints for the guns.`);
  if (ad) notes.push(`${ad} AD fire unit${ad > 1 ? 's' : ''} of a built plan read against the air avenues.`);
  if (killing) notes.push(`${killing} killing area${killing > 1 ? 's' : ''} on the map (killing ground, killing zone, engagement area) timed on the En's ways.`);
  if (noMeta) notes.push(`${noMeta} gun area${noMeta > 1 ? 's' : ''} or AD site${noMeta > 1 ? 's' : ''} left out: no built plan says which unit and weapon ${noMeta > 1 ? 'they hold' : 'it holds'} (build it with the Arty or AD row).`);
  return { guns, ad, killing };
}

/**
 * Phase 6: the air avenues from the Ground Guide's IPB air reading (guide.ipbAir()): its routes, whose side and the band
 * of heights it flew them in. A Low Level Transit Route drawn on the map is read only when that reading gives the band.
 */
function gatherAir(syms: DrawnSymbol[], air: any, notes: string[], missing: Missing[]): AirAvenue[] {
  const out: AirAvenue[] = [];
  const band: [number, number] | null = Array.isArray(air?.bandM) && air.bandM.length === 2 && air.bandM.every((v: any) => Number.isFinite(v) && v >= 0) && air.bandM[1] >= air.bandM[0]
    ? [Number(air.bandM[0]), Number(air.bandM[1])] : null;
  const side: 'own' | 'en' = air?.side === 'own' ? 'own' : 'en';
  const routes: any[] = Array.isArray(air?.routes) ? air.routes : [];
  if (band) {
    for (const r of routes) {
      if (!Array.isArray(r?.line) || r.line.length < 2) continue;
      out.push({ id: `av${out.length + 1}`, label: `Air apch ${r.rank ?? r.id ?? out.length + 1}${r.to ? ` to ${r.to}` : ''}`, side, line: r.line.map(toLonLat), bandM: band });
    }
    if (out.length) notes.push(`${out.length} air avenue${out.length > 1 ? 's' : ''} from the Ground Guide's IPB air reading (${side === 'en' ? "the En's" : 'Own'}, flown ${band[0]}-${band[1]} m above the ground).`);
  }
  const lltr = syms.filter((s) => s.key === LLTR_KEY && s.pts.length >= 2 && (s.side === 'own' || s.side === 'enemy'));
  if (lltr.length && !out.length) {
    if (band) {
      for (const s of lltr) out.push({ id: `av${out.length + 1}`, label: (s.label || 'LLTR').trim(), side: s.side === 'own' ? 'own' : 'en', line: s.pts.map(toLonLat), bandM: band });
      notes.push(`${lltr.length} Low Level Transit Route${lltr.length > 1 ? 's' : ''} on the map read as air avenues, flown in the Ground Guide's band.`);
    } else {
      missing.push({ id: 'airBand', text: `${lltr.length} Low Level Transit Route${lltr.length > 1 ? 's are' : ' is'} on the map, but the band of heights flown is not known.`, fix: "Turn on the Ground Guide's IPB air reading (F, then the Air tab).", blocking: false });
    }
  }
  return out;
}

// ── Phase 9: the Own attack, read from each course's Check my plan ──────────────────────────────────────────────────

/** The echelon one below a plan's (2525D codes): the level that assaults for it (a Bn's Coys, a Bde's Bns). */
const ECH_BELOW: Record<string, string> = { '22': '21', '21': '18', '18': '16', '17': '16', '16': '15', '15': '14', '14': '13' };
/** A built axis's role (merged Coy arrows carry their phase's: axis, axis2, axis3) to the roles of the units on it. */
const ASSAULT_ROLES: Record<string, string[]> = {
  axis: ['asltL', 'asltR'], axisL: ['asltL'], axisR: ['asltR'], axis2: ['fu1', 'fu2'], axis2L: ['fu1'], axis2R: ['fu2'], axis3: ['fu3'], axis3L: ['fu3'],
};
/** Built roles that never assault: the reserve, the BOF's Coy, the HQ, the mortars. */
const NOT_ASSAULT = new Set(['res', 'bofCoy', 'hq', 'mor', 'assy', 'op']);
const ASSY_KEY = '25150200', FUP_KEY = '25140302', SL_KEY = '25140303', PL_KEY = '25140300', OBJ_KEY = '25151700', CATK_KEY = '25340600';
/** The word for an echelon, for an Obj whose label is only a number ("3" is Pl 3). */
const ECH_WORD: Record<string, string> = { '11': 'Det', '12': 'Sec', '13': 'Sec', '14': 'Pl', '15': 'Coy', '16': 'Bn', '17': 'Regt', '18': 'Bde', '21': 'Div' };
/** The defaults Gather says it used when PlanDoctrine.json was not read: its own values. */
const ATTACK_DEFAULTS = { assyFromObjMaxM: 8000, counterFromM: 4000 };
/** PlanDoctrine enemy.levels' strengths (rifle-Coy equivalents), taken when the file was not read (phase 14). */
const LEVEL_DEFAULTS: Record<string, number> = { '14': 0.33, '15': 1, '16': 4, '17': 4, '18': 12, '21': 36, '22': 108 };

type XYm = { x: number; y: number };
/** A local flat frame in metres round a latitude: distances and sides at the scale of an attack. */
function flatAt(lat0: number): (p: LonLat) => XYm {
  const kx = 111320 * Math.cos(lat0 / DEG), ky = 110574;
  return (p) => ({ x: p[0] * kx, y: p[1] * ky });
}
function segDist(p: XYm, a: XYm, b: XYm): number {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
/** Metres from a point to a ring (0 inside it), or to a line / point when it has fewer than 3 points. */
function distTo(p: XYm, pts: XYm[]): number {
  if (!pts.length) return Infinity;
  if (pts.length >= 3 && inRing(p, pts)) return 0;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
  let d = Infinity;
  const n = pts.length >= 3 ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) d = Math.min(d, segDist(p, pts[i], pts[(i + 1) % pts.length]));
  return d;
}
function crossesLine(a: XYm, b: XYm, line: XYm[]): boolean {
  const side = (p: XYm, q: XYm, r: XYm) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (let i = 0; i + 1 < line.length; i++) {
    const c = line[i], d = line[i + 1];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
  }
  return false;
}
const midLL = (pts: LonLat[]): LonLat => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
const r7 = (p: LonLat): LonLat => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7];
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function compassWord(from: XYm, to: XYm): string {
  const b = (Math.atan2(to.x - from.x, to.y - from.y) * DEG + 360) % 360;
  return COMPASS[Math.round(b / 45) % 8];
}
const baseLabel = (s: string) => s.replace(/\s*\(\d+\)$/, '').trim().toLowerCase();

/** One phase of a course's attack as Gather read it, with what the counter-attacks and the capture test need. */
interface PhaseRead { phase: AttackPhase; level: number; ring: XYm[]; centre: LonLat; dir: XYm; followed: boolean }

/**
 * Phase 9: a course's attack from its Check my plan's groups (one an axis: its Obj, FUP, SL, phase and the axis it
 * follows). The axis runs from its first point to its last (Main and Sp Attk draw the arrowhead at the last point); where
 * the check read it the other way round (it takes the end nearer an Obj as the head) the Obj, FUP and SL are read again
 * from the drawn head. With no phase from the check, an axis whose start lies beyond a phase line (PH-I ...) drawn
 * across the way from the FUP is a later phase, following the axis of the phase before whose Obj is nearest its start.
 */
function readAttack(
  c: Course, ck: any, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, own: ScenarioUnit[], limits: any,
  fig: { assyMaxM: number }, notes: string[], strict = false,
): PhaseRead[] {
  const groups: any[] = Array.isArray(ck?.groups) ? ck.groups.filter((g: any) => Array.isArray(g?.axis?.pts) && g.axis.pts.length >= 2) : [];
  if (ck?.task !== 'attack' || !groups.length) return [];
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const mine = syms.filter((s) => s.side === 'own' && s.pts.length && (!planOf(s) || planOf(s) === c.planId));
  const ll = (pts: { x: number; y: number }[]) => pts.map(toLonLat);
  const lat0 = toLonLat(groups[0].axis.pts[0])[1];
  const F = flatAt(lat0);
  const xy = (pts: LonLat[]) => pts.map(F);
  // the Objs an axis may go onto: the En posns (one inside an Obj the plan marks is that Obj) and the plan's own Objs
  const ownObjs = mine.filter((s) => s.key === OBJ_KEY && s.pts.length >= 3).map((s) => ({ ring: ll(s.pts), label: s.label || 'Obj', ech: s.ech }));
  const cands = [
    ...syms.filter((s) => s.side === 'enemy' && isPosnKey(s.key) && s.pts.length >= 3).map((s) => ({ ring: ll(s.pts), label: (s.label || s.name || '').trim(), ech: s.ech, en: true }))
      .filter((e) => !ownObjs.some((o) => inRing(F(midLL(e.ring)), xy(o.ring)))),
    ...ownObjs,
  ];
  const areaOf = (r: LonLat[]) => ringAreaKm2(r);
  // an En posn by its own name ("A Coy", "3") would read as an Own unit's: said as the En's ("En A Coy", "En Pl 3")
  const objName = (o: { label: string; ech: string | null; en?: boolean }) => {
    const name = /^\d+$/.test(o.label) ? `${(o.ech && ECH_WORD[o.ech]) || 'Posn'} ${o.label}` : o.label || 'Obj';
    return o.en && !/^(en|obj)\b/i.test(name) ? `En ${name}` : name;
  };
  const pickObj = (head: LonLat, tail: LonLat) => {
    const h = F(head), t = F(tail);
    const free = cands.filter((o) => !inRing(t, xy(o.ring)));
    const holding = free.filter((o) => inRing(h, xy(o.ring))).sort((a, b) => areaOf(a.ring) - areaOf(b.ring));
    if (holding.length) return holding[0];
    const near = free.map((o) => ({ o, d: distTo(h, xy(o.ring)) })).filter((x) => x.d <= 2000).sort((a, b) => a.d - b.d || areaOf(a.o.ring) - areaOf(b.o.ring));
    return near[0]?.o ?? null;
  };
  const tankAxis = (a: any) => a?.pbRole === 'tkAxis' || /^tks?\b/i.test(String(a?.label ?? ''));

  interface G { g: any; id: string; label: string; axis: LonLat[]; tail: LonLat; head: LonLat; flipped: boolean; obj: { ring: LonLat[]; label: string; ech: string | null; en?: boolean } | null; fupSym: any | null; afterG?: string; level: number; units: string[] }
  const gs: G[] = [];
  let flippedN = 0;
  for (const g of groups) {
    if (tankAxis(g.axis)) continue;
    const axis = ll(g.axis.pts);
    const tail = axis[0], head = axis[axis.length - 1];
    let obj: G['obj'] = g.obj?.pts?.length >= 3 ? { ring: ll(g.obj.pts), label: String(g.obj.label ?? '').trim(), ech: null } : null;
    let flipped = false;
    if (obj) {
      const r = xy(obj.ring);
      flipped = distTo(F(tail), r) < distTo(F(head), r);
      if (flipped || inRing(F(tail), r)) obj = pickObj(head, tail);
      else {
        const match = cands.find((o) => o.ring.length === obj!.ring.length && o.ring.every((p, i) => p[0] === obj!.ring[i][0] && p[1] === obj!.ring[i][1]));
        if (match) obj = match;
      }
    } else obj = pickObj(head, tail);
    if (flipped) flippedN++;
    gs.push({ g, id: String(g.id), label: String(g.label || '').trim(), axis, tail, head, flipped, obj, fupSym: flipped ? null : g.fup ?? null, level: 1, units: [] });
  }
  if (flippedN) notes.push(`${flippedN} attack axis${flippedN > 1 ? 'es' : ''} read from the arrowhead as drawn (the plan check took the other end as the head): ${flippedN > 1 ? 'their' : 'its'} Obj, FUP and SL read again from it.`);
  // phase 14 (strict: read from the symbols alone, the user's rule of 3 Dec 2026): an axis is timed only with its arrow,
  // Obj, FUP and SL drawn; each one left out is named with what it lacks
  const leftOut: AttackLeftOut[] = [];
  const axisName = (x: G) => (/^\d+$/.test(x.label) ? `Axis ${x.label}` : x.label || `Axis ${gs.indexOf(x) + 1}`);
  const leave = (x: G, lacks: AttackLeftOut['lacks']) => {
    leftOut.push({ label: axisName(x), lacks });
    const why: Record<string, string> = { obj: 'no Obj within 2 km of its head: an advance drawn by hand is not timed (build it in the Intelligent Deployment tab)', fup: 'no FUP of its own within 4 km of its tail', sl: 'no SL (a later phase: or phase line) within 1.5 km of its tail', units: `no Own ${ECH_WORD[ECH_BELOW[String(ck.planEch ?? '')] ?? '15'] ?? 'unit'} of the course to assault on it`, phase: 'it follows an axis left out' };
    notes.push(`Attack axis ${axisName(x)} left out: ${lacks.map((k) => why[k]).join('; ')}.`);
  };
  const noObj = gs.filter((x) => !x.obj);
  for (const x of noObj) {
    if (strict) leave(x, ['obj']);
    else notes.push(`Attack axis ${x.label || x.id} left out: no Obj within 2 km of its head.`);
  }
  let ph = gs.filter((x) => x.obj);
  if (!ph.length) return [];
  // the phases: the check's (a built plan's roles, an axis from beside another's Obj), else the phase lines crossed
  const ids = new Set(ph.map((x) => x.id));
  for (const x of ph) if (x.g.after && ids.has(String(x.g.after))) x.afterG = String(x.g.after);
  // read from the symbols: the plan check's own rule (PlanCheck checkAttack): a built axis2 follows the axis; an axis whose
  // tail lies within 1.5 km of another's Obj and goes deeper is a later phase from it (IBB p 186)
  if (strict && !ph.some((x) => x.afterG)) {
    for (const x of ph) {
      const role = String(x.g.axis?.pbRole ?? '');
      if (role === 'axis2') { const y = ph.find((z) => z.g.axis?.pbRole === 'axis'); if (y && y !== x) x.afterG = y.id; continue; }
      if (role) continue;
      for (const y of ph) {
        if (y === x || y.obj === x.obj || y.afterG === x.id || String(y.g.axis?.pbRole ?? '') !== '') continue;
        const t = F(y.tail), oi = F(midLL(x.obj!.ring)), oj = F(midLL(y.obj!.ring));
        const deeper = Math.hypot(oi.x - t.x, oi.y - t.y) > Math.hypot(oj.x - t.x, oj.y - t.y);
        if (distTo(F(x.tail), xy(y.obj!.ring)) <= 1500 && deeper) { x.afterG = y.id; break; }
      }
    }
  }
  const fups = mine.filter((s) => s.key === FUP_KEY);
  if (!ph.some((x) => x.afterG)) {
    const lines = mine.filter((s) => s.key === PL_KEY && s.pts.length >= 2).map((s) => xy(ll(s.pts)));
    if (lines.length) {
      const starts = ph.map((x) => x.fupSym?.pts?.length ? F(midLL(ll(x.fupSym.pts))) : null).filter((p): p is XYm => !!p);
      const origin = starts.length ? { x: starts.reduce((a, p) => a + p.x, 0) / starts.length, y: starts.reduce((a, p) => a + p.y, 0) / starts.length } : F(midLL(ph.map((x) => x.tail)));
      for (const x of ph) x.level = 1 + lines.filter((l) => crossesLine(origin, F(x.tail), l)).length;
      for (const x of ph) {
        if (x.level <= 1) continue;
        const before = ph.filter((y) => y.level === x.level - 1);
        const t = F(x.tail);
        const best = before.map((y) => ({ y, d: distTo(t, xy(y.obj!.ring)), h: Math.hypot(F(y.head).x - t.x, F(y.head).y - t.y) })).sort((a, b) => a.d - b.d || a.h - b.h)[0];
        if (best) x.afterG = best.y.id;
      }
      const later = ph.filter((x) => x.afterG);
      if (later.length) notes.push(`Phases read from the phase lines drawn: ${later.map((x) => `${x.label || x.id} starts beyond ${x.level - 1 > 1 ? `${x.level - 1} phase lines` : 'a phase line'}, so it follows ${ph.find((y) => y.id === x.afterG)!.label || 'the phase before'} (the Obj nearest its start)`).join('; ')}.`);
    }
  }
  // levels from the chain of afters (the check's or the phase lines'), and the order: each phase after the one it follows
  const byId = new Map(ph.map((x) => [x.id, x]));
  const levelOf = (x: G, seen = new Set<string>()): number => (x.afterG && byId.has(x.afterG) && !seen.has(x.id) ? 1 + levelOf(byId.get(x.afterG)!, seen.add(x.id)) : 1);
  for (const x of ph) x.level = levelOf(x);
  ph = [...ph].sort((a, b) => a.level - b.level || gs.indexOf(a) - gs.indexOf(b));
  // the FUP: the check's (read from the drawn tail when it was flipped); a later phase does not reuse the one before's
  const fupOfCache = new Map<string, any>();
  const fupOf = (x: G): any | null => {
    const prev = x.afterG ? byId.get(x.afterG) : null;
    const used = prev ? fupOfCache.get(prev.id) : null;
    if (x.fupSym && x.fupSym !== used && !(used && x.fupSym.id === used.id)) return x.fupSym;
    const t = F(x.tail);
    return fups.filter((f) => f !== used && !(used && f.id === used.id)).map((f) => ({ f, d: distTo(t, xy(ll(f.pts))) })).filter((y) => y.d <= 4000).sort((a, b) => a.d - b.d)[0]?.f ?? null;
  };
  for (const x of ph) { const f = fupOf(x); if (f) fupOfCache.set(x.id, f); }
  // the SL: a built plan's (by its role), else the SL (a later phase: or the phase line) nearest the axis's start within
  // 1.5 km; never one inside the Obj (the check takes the SL nearest the whole axis, which can be a later phase's)
  const slCache = new Map<string, any>();
  for (const x of ph) {
    const objXY = xy(x.obj!.ring);
    const okSl = (s: any) => Array.isArray(s?.pts) && s.pts.length >= 2 && !inRing(F(midLL(ll(s.pts))), objXY);
    let slSym = !x.flipped && x.g.sl?.pbRole && okSl(x.g.sl) ? x.g.sl : null;
    if (!slSym) {
      const t = F(x.tail);
      slSym = mine.filter((s) => (s.key === SL_KEY || (x.afterG && s.key === PL_KEY)) && okSl(s))
        .map((s) => ({ s, d: distTo(t, xy(ll(s.pts))) })).filter((y) => y.d <= 1500).sort((a, b) => a.d - b.d)[0]?.s ?? null;
    }
    if (slSym) slCache.set(x.id, slSym);
  }
  if (strict) {
    // an axis lacking its FUP or SL is left out before the units are given out, and so is every phase that follows it
    const out = new Set<string>();
    for (const x of ph) {
      const lacks: AttackLeftOut['lacks'] = [];
      if (!fupOfCache.has(x.id)) lacks.push('fup');
      if (!slCache.has(x.id)) lacks.push('sl');
      if (lacks.length) { leave(x, lacks); out.add(x.id); }
    }
    let grew = true;
    while (grew) { grew = false; for (const x of ph) if (!out.has(x.id) && x.afterG && out.has(x.afterG)) { leave(x, ['phase']); out.add(x.id); grew = true; } }
    ph = ph.filter((x) => !out.has(x.id));
    if (!ph.length) return [];
  }
  // the units: a built role's or the Coys named in the axis label, else the nearest of the level below the plan's
  const courseUnits = own.filter((u) => c.units.includes(u.id));
  const below = ECH_BELOW[String(ck.planEch ?? '')] ?? '15';
  const taken = new Set<string>();
  const unitsBy = new Map<string, 'role' | 'label' | 'nearest'>();
  for (const x of ph) {
    const roles = ASSAULT_ROLES[String(x.g.axis?.pbRole ?? '')];
    let us = roles ? courseUnits.filter((u) => u.role && roles.includes(u.role)) : [];
    if (us.length) unitsBy.set(x.id, 'role');
    if (!us.length && x.label) {
      // the units named in the axis label ("A Coy, B Coy"): a name has a letter in it (an arrow numbered "2" names none)
      const names = x.label.split(/\s*(?:,|&|\/|\band\b)\s*/i).map(baseLabel).filter((n) => /[a-z]/.test(n));
      us = courseUnits.filter((u) => names.includes(baseLabel(u.label)) && (!u.echelon || u.echelon === below) && !taken.has(u.id));
      if (us.length) unitsBy.set(x.id, 'label');
    }
    if (us.length) { x.units = us.map((u) => u.id); us.forEach((u) => taken.add(u.id)); }
  }
  const nearestFor: string[] = [];
  for (const lvl of [...new Set(ph.map((x) => x.level))].sort((a, b) => a - b)) {
    const need = ph.filter((x) => x.level === lvl && !x.units.length);
    if (!need.length) continue;
    const pairs: Array<{ x: G; u: ScenarioUnit; d: number }> = [];
    for (const x of need) {
      const t = F(x.tail);
      for (const u of courseUnits) {
        if (u.echelon !== below || (u.role && NOT_ASSAULT.has(u.role)) || taken.has(u.id)) continue;
        const d = Math.hypot(F(u.at).x - t.x, F(u.at).y - t.y);
        if (d <= fig.assyMaxM) pairs.push({ x, u, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d || need.indexOf(a.x) - need.indexOf(b.x));
    for (const p of pairs) {
      // two up when the phase is alone at its level, one each when phases go in side by side (IBB S47 para 17 a p 248)
      const siblings = ph.filter((y) => y.level === p.x.level && (y.afterG ?? '') === (p.x.afterG ?? '')).length;
      if (taken.has(p.u.id) || p.x.units.length >= (siblings > 1 ? 1 : 2)) continue;
      p.x.units.push(p.u.id);
      taken.add(p.u.id);
    }
    for (const x of need) if (x.units.length) nearestFor.push(`${x.label || x.id}: ${x.units.map((id) => own.find((u) => u.id === id)!.label).join(', ')}`);
  }
  if (nearestFor.length) {
    notes.push(`Assault units taken as the nearest ${ECH_WORD[below] ?? 'units'}s to each axis's start (two assault, one each where phases go in side by side: IBB S47 para 17 a p 248): ${nearestFor.join('; ')}.`);
  }
  const dropped = new Set(ph.filter((x) => !x.units.length).map((x) => x.id));
  let grew = true;
  while (grew) { grew = false; for (const x of ph) if (!dropped.has(x.id) && x.afterG && dropped.has(x.afterG)) { dropped.add(x.id); grew = true; } }
  for (const x of ph) {
    if (!dropped.has(x.id)) continue;
    if (strict) leave(x, [x.units.length ? 'phase' : 'units']);
    else notes.push(`Attack axis ${x.label || x.id} left out: ${x.units.length ? 'it follows a phase left out' : `no Own ${ECH_WORD[below] ?? 'unit'} of the course to assault on it`}.`);
  }
  ph = ph.filter((x) => !dropped.has(x.id));
  if (!ph.length) return [];
  // the Assy Area of a first phase: the built role, else a 2525D Assembly Area behind the FUP no farther from the Obj
  // than IBB s42 para 1 c p 180 allows (5 miles), else the assault units' middle when it lies there
  const assySyms = mine.filter((s) => s.pbRole === 'assy' || s.key === ASSY_KEY);
  const night = limits?.night === true ? true : typeof ck?.mapped?.built?.meta?.night === 'boolean' ? ck.mapped.built.meta.night as boolean : null;
  const bunkers = limits?.bunkers === true;
  const phaseId = new Map(ph.map((x, i) => [x.id, `p${i + 1}`]));
  const out: PhaseRead[] = [];
  const fromUnits: string[] = [], noAssy: string[] = [];
  for (const x of ph) {
    const ring = x.obj!.ring;
    const objC = midLL(ring);
    const fupSym = fupOfCache.get(x.id) ?? null;
    const fupPts = fupSym ? ll(fupSym.pts) : [];
    const fup: LonLat[] = fupPts.length >= 3 ? fupPts : fupPts.length ? [midLL(fupPts)] : [x.tail];
    if (!fupPts.length) notes.push(`${x.label || x.id}: no FUP drawn for it, taken at the axis's start.`);
    const slSym = slCache.get(x.id) ?? null;
    const p: AttackPhase = { id: phaseId.get(x.id)!, label: /^\d+$/.test(x.label) ? `Axis ${x.label}` : x.label || `Ph ${x.level}`, units: x.units, fup: fup.map(r7), axis: x.axis.map(r7), obj: ring.map(r7), objLabel: objName(x.obj!) };
    if (x.afterG) p.after = phaseId.get(x.afterG);
    if (slSym?.pts?.length >= 2) p.sl = ll(slSym.pts).map(r7);
    if (bunkers) p.bunkers = true;
    if (!x.afterG) {
      const fc = F(midLL(fup)), oc = F(objC);
      const L = Math.hypot(oc.x - fc.x, oc.y - fc.y) || 1;
      const fwd = { x: (oc.x - fc.x) / L, y: (oc.y - fc.y) / L };
      const behind = (q: LonLat) => { const v = F(q); return (v.x - fc.x) * fwd.x + (v.y - fc.y) * fwd.y < 0 && Math.hypot(v.x - oc.x, v.y - oc.y) <= fig.assyMaxM; };
      const role = assySyms.find((s) => s.pbRole === 'assy');
      const drawn = assySyms.filter((s) => s.key === ASSY_KEY).map((s) => midLL(ll(s.pts))).filter(behind)
        .sort((a, b) => Math.hypot(F(a).x - fc.x, F(a).y - fc.y) - Math.hypot(F(b).x - fc.x, F(b).y - fc.y))[0];
      const unitsMid = midLL(x.units.map((id) => own.find((u) => u.id === id)!.at));
      if (role) p.assy = r7(midLL(ll(role.pts)));
      else if (drawn) p.assy = r7(drawn);
      else if (behind(unitsMid)) { p.assy = r7(unitsMid); fromUnits.push(p.label); }
      else noAssy.push(p.label);
    }
    if (strict) {
      p.read = { units: unitsBy.get(x.id) ?? 'nearest', sl: slSym?.key === SL_KEY ? 'sl' : 'phaseLine', obj: x.obj!.en ? 'posn' : 'objective' };
      if (p.assy) p.read.assy = fromUnits.includes(p.label) ? 'units' : 'drawn';
    }
    const a = F(x.tail), h = F(x.head), L = Math.hypot(h.x - a.x, h.y - a.y) || 1;
    out.push({ phase: p, level: x.level, ring: xy(ring), centre: objC, dir: { x: (h.x - a.x) / L, y: (h.y - a.y) / L }, followed: false });
  }
  for (const r of out) r.followed = out.some((y) => y.phase.after === r.phase.id);
  const who = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
  if (fromUnits.length) notes.push(`${who(fromUnits)}: no Assy Area drawn, so the march to the FUP is timed from where the assault units stand (behind the FUP).`);
  if (noAssy.length) notes.push(`${who(noAssy)}: no Assy Area behind the FUP within ${Math.round(fig.assyMaxM / 1000)} km of the Obj (IBB s42 para 1 c p 180) and the assault units stand ahead of the FUP, so the march to the FUP and the latest leave are not timed. Draw a 2525D Assembly Area behind the FUP to time them.`);
  notes.push(`Course ${c.id} attacks in ${out.length} phase${out.length > 1 ? 's' : ''}${strict ? ', read from the symbols (no plan check)' : ''}: ${out.map((r) => `${r.phase.label} (${r.phase.units.map((id) => own.find((u) => u.id === id)!.label).join(', ')}) onto ${r.phase.objLabel}${r.phase.after ? ` after ${out.find((y) => y.phase.id === r.phase.after)!.phase.label}` : ''}`).join('; ')}; by ${night === true ? 'night' : night === false ? 'day' : 'the light at H (the plan does not say)'}${bunkers ? ', bunkers on the Obj (the Aprc)' : ''}.`);
  c.attack = (strict
    ? { night, phases: out.map((r) => r.phase), from: 'symbols', ...(leftOut.length ? { leftOut } : {}) }
    : { night, phases: out.map((r) => r.phase) }) as Attack;
  return out;
}

/** Phase 14: a built attack recipe's id (bn-attk-..., div-attk-..., bde-attk-mtn-salient ...). */
const isAttackRecipe = (r: string) => /(^|-)attk(-|$)/.test(r);

/**
 * Phase 14: the check-shaped reading readAttack takes, made from a course's symbols when it has no Check my plan: a
 * course drawn by hand, or a built attack plan, whose symbols Check my plan would read as an attack (PlanCheck mapPlan:
 * an Own axis, FUP, SL or BOF, and an En drawn or no Own posn); its axes (Coy arrows side by side merged, as the check
 * merges them) as groups with nothing matched, its echelon by the check's strength rule. Null when it is not one.
 */
function symbolsAttack(c: Course, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, levels: Record<string, number>): any | null {
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const mine = syms.filter((s) => s.side === 'own' && s.pts.length && (!planOf(s) || planOf(s) === c.planId));
  if (c.planId && !mine.some((s) => isAttackRecipe(String(s.pbRecipe ?? attrsOf.get(String(s.id))?.pbRecipe ?? '')))) return null;
  const ownAttack = mine.some((s) => isAxisKey(s.key) || s.key === FUP_KEY || s.key === SL_KEY || s.key === '25152100');
  const enDrawn = syms.some((s) => s.side === 'enemy' && (isPosnKey(s.key) || isUnit(s)));
  if (!ownAttack || !(enDrawn || !mine.some((s) => isPosnKey(s.key)))) return null;
  const axes = mergeCoyArrows(mine.filter((s) => isAxisKey(s.key) && s.pts.length >= 2));
  if (!axes.length) return null;
  const meta = mine.find((s) => s.pbMeta)?.pbMeta ?? null;
  return {
    task: 'attack', from: 'symbols', planEch: attackEchelonOf(strengthOfSyms(mine, (e) => (e ? levels[e] ?? 0 : 0))),
    groups: axes.map((a) => ({ id: a.id, label: a.label, axis: a, obj: null, fup: null, sl: null })),
    mapped: { built: meta ? { meta } : null },
  };
}

// ── Phase 11: an attack across a water obstacle, read from a built crossing plan's roles and its Check my plan ──────

/** A crossing plan's axis role to its unit's role: axA to aCoy (a Bn's Coys), ax1 to bn1 (a Bde's Bns) or bde1. */
function crossUnitRoles(axRole: string): string[] {
  const s = axRole.slice(2);
  return /^[A-D]$/.test(s) ? [`${s.toLowerCase()}Coy`] : /^\d$/.test(s) ? [`bn${s}`, `bde${s}`] : [];
}

/**
 * Phase 11: a course's attack across water from its built crossing plan (the Intelligent Deployment tab's crossings:
 * IBB S46-47, IC s70-71) and its Check my plan's reading of the water. Each axis (axA, axB ... ax1, ax2 ...) is a phase
 * by its unit (aCoy, bn1 ...) onto the Obj at its head; an axis with its own FUP goes in at H from the home bank, one
 * without starts beyond the water (C Coy, 3 Bn) and follows the phase whose Obj is nearest its start. The water: the
 * obstacle as the check laid it, the widest crossing place's width (the boats), the widest bridge site's gap (the bridge
 * and rafts), the crossing places, bridge sites, the far-bank places that see them and the BH line; the En minefield
 * of a plan built with it. A crossing goes in by night (IC s70 para 3 d p 355).
 */
function readCrossing(
  c: Course, ck: any, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, own: ScenarioUnit[], limits: any,
  notes: string[], missing: Missing[],
): PhaseRead[] {
  if (ck?.task !== 'crossing') return [];
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const ofPlan = syms.filter((s) => s.pbRole && s.pts.length && (!c.planId || planOf(s) === c.planId));
  const mine = ofPlan.filter((s) => s.side === 'own');
  const byRole = new Map<string, DrawnSymbol>();
  for (const s of mine) if (!byRole.has(s.pbRole!)) byRole.set(s.pbRole!, s);
  const ll = (pts: { x: number; y: number }[]) => pts.map(toLonLat);
  const axes = [...byRole.values()].filter((s) => /^ax([A-D]|\d)$/.test(s.pbRole!) && s.pts.length >= 2).sort((a, b) => a.pbRole!.localeCompare(b.pbRole!));
  const objs = [...byRole.values()].filter((s) => /^obj\d$/.test(s.pbRole!) && s.pts.length >= 3);
  if (!axes.length) return [];
  if (!objs.length) {
    missing.push({ id: `crossing-${c.id}`, text: `Course ${c.id} is a crossing with no Obj drawn (a Div bridgehead is laid by phase lines): its phases are not timed.`, fix: 'Mark each Bde\'s Obj beyond the water (2525D Objective) to time the crossing.', blocking: false });
    return [];
  }
  const x = ck.crossing;
  const line = Array.isArray(x?.obstacle?.line) ? x.obstacle.line.map(toLonLat) : [];
  if (line.length < 2) {
    missing.push({ id: `crossing-${c.id}`, text: `Course ${c.id}: Check my plan has not read the water (it needs the terrain data), so the crossing is not timed.`, fix: 'Turn on the terrain and check the plan again.', blocking: false });
    return [];
  }
  const F = flatAt(toLonLat(axes[0].pts[0])[1]);
  const xy = (pts: LonLat[]) => pts.map(F);
  const courseUnits = own.filter((u) => c.units.includes(u.id));
  interface P { ax: DrawnSymbol; axis: LonLat[]; obj: DrawnSymbol; units: ScenarioUnit[]; fup: DrawnSymbol | null; after?: P; id?: string }
  const ps: P[] = [];
  for (const ax of axes) {
    const axis = ll(ax.pts), head = F(axis[axis.length - 1]);
    const obj = objs.find((o) => inRing(head, xy(ll(o.pts))))
      ?? objs.map((o) => ({ o, d: distTo(head, xy(ll(o.pts))) })).filter((y) => y.d <= 2000).sort((a, b) => a.d - b.d)[0]?.o;
    if (!obj) { notes.push(`Crossing axis ${ax.label || ax.pbRole} left out: no Obj within 2 km of its head.`); continue; }
    const roles = crossUnitRoles(ax.pbRole!);
    const units = courseUnits.filter((u) => u.role && roles.includes(u.role));
    if (!units.length) { notes.push(`Crossing axis ${ax.label || ax.pbRole} left out: its unit (${roles.join(' / ')}) is not in the course.`); continue; }
    ps.push({ ax, axis, obj, units, fup: byRole.get(`fup${ax.pbRole!.slice(2)}`) ?? null });
  }
  // the phases at H go in from an FUP of their own; the others follow the phase at H whose Obj is nearest their start
  const first = ps.filter((p) => p.fup);
  if (!first.length) return [];
  for (const p of ps) {
    if (p.fup) continue;
    const t = F(p.axis[0]);
    p.after = first.map((q) => ({ q, d: distTo(t, xy(ll(q.obj.pts))) })).sort((a, b) => a.d - b.d)[0].q;
  }
  const ordered = [...first, ...ps.filter((p) => !p.fup)];
  ordered.forEach((p, i) => { p.id = `p${i + 1}`; });
  const night = true;
  const sl = byRole.get('sl'), pl1 = byRole.get('ph1');
  const out: PhaseRead[] = [];
  for (const p of ordered) {
    const ring = ll(p.obj.pts), objC = midLL(ring);
    const fupPts = p.fup ? ll(p.fup.pts) : [];
    const fup: LonLat[] = fupPts.length >= 3 ? fupPts : fupPts.length ? [midLL(fupPts)] : [p.axis[0]];
    const unitLabel = p.units.map((u) => u.label).join(', ');
    const ph: AttackPhase = { id: p.id!, label: unitLabel || p.ax.label || p.id!, units: p.units.map((u) => u.id), fup: fup.map(r7), axis: p.axis.map(r7), obj: ring.map(r7), objLabel: (p.obj.label || '').trim() || 'Obj' };
    if (p.after) ph.after = p.after.id;
    // the SL: the water line's for a phase at H (the service starts it at the water's edge), PL 1 for one that follows
    const s = p.after ? pl1 : sl;
    if (s && s.pts.length >= 2) ph.sl = ll(s.pts).map(r7);
    if (limits?.bunkers === true) ph.bunkers = true;
    if (!p.after) {
      const a = byRole.get(`assy${p.ax.pbRole!.slice(2)}`) ?? byRole.get('assy');
      if (a) ph.assy = r7(midLL(ll(a.pts)));
    }
    const t = F(p.axis[0]), h = F(p.axis[p.axis.length - 1]), L = Math.hypot(h.x - t.x, h.y - t.y) || 1;
    out.push({ phase: ph, level: p.after ? 2 : 1, ring: xy(ring), centre: objC, dir: { x: (h.x - t.x) / L, y: (h.y - t.y) / L }, followed: false });
  }
  for (const r of out) r.followed = out.some((y) => y.phase.after === r.phase.id);
  // the water as the check read it
  const pos = (q: any) => r7(toLonLat(q));
  const widthM = Number(x.obstacle.widthM);
  const bridgeWs = (x.bridges ?? []).map((b: any) => Number(b?.widthM)).filter((w: number) => Number.isFinite(w) && w > 0);
  const label = String(x.obstacle.name || x.obstacle.typeLabel || '').trim();
  const crossing: Crossing = { obstacle: { line: line.map(r7), widthFrom: "the plan check's reading" } };
  if (label) crossing.obstacle.label = label;
  if (Number.isFinite(widthM) && widthM > 0) crossing.obstacle.widthM = Math.round(widthM);
  if (bridgeWs.length) crossing.obstacle.bridgeWidthM = Math.round(Math.max(...bridgeWs));
  if (x.places?.length) crossing.places = x.places.map(pos);
  if (x.bridges?.length) crossing.bridges = x.bridges.map(pos);
  if (x.observers?.length) crossing.observers = x.observers.map(pos);
  if (Array.isArray(x.bh) && x.bh.length >= 2) crossing.bh = x.bh.map(pos);
  crossing.holder = mine.some((s) => /^div-/.test(String(s.pbRecipe ?? ''))) ? 'armdDiv' : 'infDiv';
  // the En minefield a plan was built with (withMinefield): its depth across the water line
  const mf = ofPlan.find((s) => s.pbRole === 'enMf' && s.pts.length >= 3);
  if (mf) {
    const lxy = xy(line), d = ll(mf.pts).map((q) => distTo(F(q), lxy));
    const depth = Math.max(...d) - Math.min(...d);
    if (depth > 0) crossing.minefield = { depthM: Math.round(depth) };
  }
  if (crossing.obstacle.widthM == null) {
    missing.push({ id: `crossing-${c.id}`, text: `Course ${c.id}: the width of the water was not read, so the phases that cross are not timed.`, fix: 'Give it in the Wargame settings (wargame.inputs: crossing.widthM), or check the plan with the terrain on.', blocking: false });
  }
  c.attack = { night, phases: out.map((r) => r.phase), crossing } as Attack;
  const who = (r: PhaseRead) => `${r.phase.label} onto ${r.phase.objLabel}${r.phase.after ? ` after ${out.find((y) => y.phase.id === r.phase.after)!.phase.label}, from the far bank` : ' at H by boat'}`;
  notes.push(`Course ${c.id} crosses ${label || 'the water'}${crossing.obstacle.widthM != null ? ` (${crossing.obstacle.widthM} m where it crosses${crossing.obstacle.bridgeWidthM != null ? `, ${crossing.obstacle.bridgeWidthM} m at the bridge site` : ''})` : ''} in ${out.length} phase${out.length > 1 ? 's' : ''}: ${out.map(who).join('; ')}; by night (a crossing goes in by night: IC s70 para 3 d p 355)${crossing.minefield ? `; the En minefield ${crossing.minefield.depthM} m deep in front of it` : ''}.`);
  return out;
}

// ── Phase 10: the Own withdrawal, read from each course's built plan (its roles) and its Check my plan ──────────────

/** Phase 10: the figures Gather lays a night withdrawal's programme with (withdrawalFiguresFrom(PlanDoctrine.json)). */
export interface WithdrawalFigures {
  /** PlanDoctrine withdrawal.programmeMin: minutes from last light (IBB s75 para 11 pp 379-380). */
  programmeMin?: Record<string, number> | null;
  /** PlanDoctrine withdrawal.thinOutBeforeDenialMin (E: IC s90 para 15 b (1) p 479, "a few minutes"). */
  thinOutBeforeDenialMin?: number | null;
  /** PlanDoctrine attack.nightFootKmh.plains (IBB p 18), for the walk to the EPs when no plan check timed it. */
  nightFootKmh?: number | null;
}

/** Phase 10: the withdrawal figures of a PlanDoctrine.json document. */
export function withdrawalFiguresFrom(plan: any): WithdrawalFigures {
  const w = plan?.withdrawal;
  const out: WithdrawalFigures = {};
  const pm = w?.programmeMin?.value;
  if (pm && typeof pm === 'object' && !Array.isArray(pm) && Object.values(pm).every((v) => Number.isFinite(Number(v)))) {
    out.programmeMin = Object.fromEntries(Object.entries(pm).map(([k, v]) => [k, Number(v)]));
  }
  const th = Number(w?.thinOutBeforeDenialMin?.value);
  if (Number.isFinite(th) && th >= 0) out.thinOutBeforeDenialMin = th;
  const nf = Number(plan?.attack?.nightFootKmh?.plains);
  if (Number.isFinite(nf) && nf > 0) out.nightFootKmh = nf;
  return out;
}

/** The defaults Gather says it used when PlanDoctrine.json was not read: its own values. */
const WDR_DEFAULTS = { programmeMin: { echelons: 15, controlPoints: 105, depthWithdraw: 135, rearPartyIn: 165, denial: 180 } as Record<string, number>, thinOutBeforeDenialMin: 10, nightFootKmh: 3 };
/** The rear parties thin out about 30 min before the time of final abandonment (MIB s27 p 223), as PlanWithdrawal lays it. */
const RP_THIN_MIN = 30;
const PP_KEY = '25131200', CT_KEY = '25130500', EP_KEY = '25131700';

/** A built withdrawal recipe's kind (its id, with the tab's variant suffixes), null when it is not one. */
export function wdrKindOfRecipe(id: string | null | undefined): 'night' | 'day' | 'delay' | null {
  const s = String(id ?? '');
  if (/^bn-delay(-|$)/.test(s)) return 'delay';
  if (/^bn-wdr-day(-|$)/.test(s)) return 'day';
  if (/-wdr-night(-|$)/.test(s)) return 'night';
  return null;
}

/**
 * What Gather read of a course's withdrawal, for the follow-up, the area and the counts. `divSz`: a Div defence's SZ
 * (phase 13), its course still a defence.
 */
interface WdrRead { kind: 'night' | 'day' | 'delay'; pts: LonLat[]; groups: number; posns: number; divSz?: boolean; dls?: number }

/**
 * Phase 10: a course's withdrawal from its built plan's symbols (pbRole: the posns, the routes back, the EPs, the
 * passage and contact points, the rear parties) and, when its Check my plan read it on the ground, the routes laid
 * round NO-GO and their walk. A night withdrawal gets the programme from last light (IBB s75 para 11 pp 379-380, the
 * plan check's own figures) and its groups leave at their steps: the depth and the HQ at the depth's step, the forward
 * Coys at the time of denial, the rear parties at the final abandonment; a day withdrawal and a delay hold each posn
 * until the En is within its reach (the service's hold rule), a phase line's DTG holding the posn beside it until then.
 */
function readWithdrawal(
  c: Course, ck: any, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, units: ScenarioUnit[],
  dtgOf: Map<string, string>, limits: any, o: ScenarioOptions, notes: string[], missing: Missing[],
): WdrRead | null {
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const mine = syms.filter((s) => s.pts.length && c.planId && planOf(s) === c.planId);
  const recipeId = mine.map((s) => s.pbRecipe ?? attrsOf.get(String(s.id))?.pbRecipe).find((r) => wdrKindOfRecipe(r));
  const kind = wdrKindOfRecipe(recipeId);
  if (!kind) return null;
  const alt = /-alt$/.test(String(recipeId));
  const role = (r: string) => mine.find((s) => s.pbRole === r) ?? null;
  const roles = (re: RegExp) => mine.filter((s) => s.pbRole && re.test(s.pbRole));
  const ll = (pts: { x: number; y: number }[]) => pts.map(toLonLat);
  const courseUnits = units.filter((u) => u.side === 'own' && c.units.includes(u.id));
  const unitOfRole = (r: string) => courseUnits.find((u) => u.role === `${r}Unit` || u.role === r) ?? null;
  const posnSyms = mine.filter((s) => isPosnKey(s.key) && s.pts.length >= 3);
  const lat0 = toLonLat(posnSyms[0]?.pts[0] ?? mine[0].pts[0])[1];
  const F = flatAt(lat0);
  const xy = (pts: LonLat[]) => pts.map(F);
  const fig = {
    prog: { ...WDR_DEFAULTS.programmeMin, ...(o.withdrawal?.programmeMin ?? {}) },
    thin: o.withdrawal?.thinOutBeforeDenialMin ?? WDR_DEFAULTS.thinOutBeforeDenialMin,
    foot: o.withdrawal?.nightFootKmh ?? WDR_DEFAULTS.nightFootKmh,
  };
  if (!o.withdrawal?.programmeMin || o.withdrawal?.thinOutBeforeDenialMin == null || o.withdrawal?.nightFootKmh == null) {
    if (kind === 'night') notes.push('The withdrawal figures were not read from PlanDoctrine.json: its values taken (the programme L+15 / 105 / 135 / 165 / 180 min, IBB s75 para 11 pp 379-380; thinning out 10 min before the denial; 3 km/h on foot by night, IBB p 18).');
  }
  const word = (s: DrawnSymbol | null, fb: string) => (s?.label || '').trim() || fb;

  // ── the posns, in order back: a night withdrawal's intermediate and new posns; a day withdrawal's posns as held
  //    (each Coy's own, the fresh posns) and gone back to; a delay's DPs (DP 1 round the Coys on it) ──
  interface PosnR { id: string; label: string; ring: LonLat[]; slot: string; held: boolean }
  const posns: PosnR[] = [];
  const add = (r: string, held: boolean, fb: string) => { const s = role(r); if (s && s.pts.length >= 3) posns.push({ id: r, label: word(s, fb), ring: ll(s.pts), slot: r, held }); };
  const fwdRoles = ['fwdL', 'fwdC', 'fwdR'];
  if (kind === 'delay') {
    const ringsOf = [...fwdRoles, 'res'].map(role).filter((s): s is DrawnSymbol => !!s && s.pts.length >= 3);
    if (ringsOf.length) {
      const all = ringsOf.flatMap((s) => ll(s.pts)).map(F);
      const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y));
      const back = (q: XYm): LonLat => r7([q.x / (111320 * Math.cos(lat0 / DEG)), q.y / 110574]);
      posns.push({ id: 'dp1', label: 'DP 1', ring: [back({ x: x0, y: y0 }), back({ x: x1, y: y0 }), back({ x: x1, y: y1 }), back({ x: x0, y: y1 })], slot: 'dp1', held: true });
    }
    add('dp2', true, 'DP 2');
    add('dp3', false, 'DP 3');
  } else if (kind === 'day') {
    for (const r of ['fwdL', 'fwdR', 'depth', 'res']) add(r, true, r);
    add('freshA', true, 'A Coy (fresh posn)');
    add('freshB', true, 'B Coy (fresh posn)');
    add('intPosn', false, 'Int Posn');
    add('newMain', false, 'New Main Posn');
  } else {
    add('intPosn', false, 'Int Posn 1');
    add('intPosn2', false, 'Int Posn 2');
    add('newMain', false, 'New Main Posn');
  }
  const last = posns[posns.length - 1];
  if (!last || last.held) {
    missing.push({ id: `wdr-${c.id}`, text: `Course ${c.id} (${c.label}): no posn to go back to on the map (${kind === 'delay' ? 'DP 2, DP 3' : 'the new main posn'}): its withdrawal is not timed.`, fix: 'Place the plan again, or draw the posn.', blocking: false });
    return null;
  }
  // the way back: from the old posn's middle to the last posn's
  const oldSyms = [...fwdRoles, 'depth', 'res'].map(role).filter((s): s is DrawnSymbol => !!s && s.pts.length >= 3);
  const midOf = (r: LonLat[]) => { const p = xy(r); return { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length }; };
  const o0 = oldSyms.length ? midOf(oldSyms.flatMap((s) => ll(s.pts))) : midOf(posns[0].ring);
  const o1 = midOf(last.ring);
  const L = Math.hypot(o1.x - o0.x, o1.y - o0.y) || 1;
  const ax = { x: (o1.x - o0.x) / L, y: (o1.y - o0.y) / L };
  const backOf = (p: XYm) => (p.x - o0.x) * ax.x + (p.y - o0.y) * ax.y;
  posns.sort((a, b) => backOf(midOf(a.ring)) - backOf(midOf(b.ring)));
  // passage and contact points: each with the posn nearest it (within 1.5 km)
  const wp: WdrPosn[] = posns.map((p) => ({ id: p.id, label: p.label, ring: p.ring }));
  const nearestPosn = (q: XYm) => posns.map((p, i) => ({ i, d: distTo(q, xy(p.ring)) })).sort((a, b) => a.d - b.d)[0];
  for (const s of mine.filter((s) => s.key === PP_KEY || s.key === CT_KEY)) {
    const at = toLonLat(s.pts[0]);
    const n = nearestPosn(F(at));
    if (!n || n.d > 1500) continue;
    if (s.key === PP_KEY) (wp[n.i].passage ??= []).push(r7(at));
    else wp[n.i].contact ??= r7(at);
  }
  // ── the routes back: the plan check's (laid round NO-GO on the ground, world metres) else as drawn ──
  const checked = ck?.task === 'withdrawal' && ck?.withdrawal ? ck.withdrawal : null;
  const routeSyms = roles(/^rt[A-Z]$/).filter((s) => s.pts.length >= 2);
  const routes = routeSyms.map((s) => {
    // the check's paths are world metres (Web Mercator): a path in plan metres (an older check) is not used
    const p = checked?.paths?.[s.pbRole!];
    const onGround = Array.isArray(p) && p.length >= 2 && p.every((q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y)) && p.some((q: any) => Math.abs(q.x) > 20000);
    return { role: s.pbRole!, line: (onGround ? ll(p) : ll(s.pts)).map(r7), onGround };
  });
  const lenM = (line: LonLat[]) => line.slice(1).reduce((a, q, i) => a + metres(line[i], q), 0);
  const routeFrom = (at: LonLat, maxM: number) => routes.map((r) => ({ r, d: metres(at, r.line[0]) })).filter((x) => x.d <= maxM).sort((a, b) => a.d - b.d)[0]?.r ?? null;
  const eps = mine.filter((s) => s.key === EP_KEY && s.pbRole !== 'epRp').map((s) => ({ at: r7(toLonLat(s.pts[0])), label: word(s, 'EP') }));
  const epNear = (at: LonLat, maxM: number) => eps.map((e) => ({ e, d: metres(at, e.at) })).filter((x) => x.d <= maxM).sort((a, b) => a.d - b.d)[0]?.e ?? null;
  const footOnly = (us: ScenarioUnit[]) => us.every((u) => u.mover === 'dismounted' || u.mover === 'foot' || u.mover === 'generic');
  // the posns a way passes between where it starts and where it goes: those with passage points
  const viaOf = (fromBack: number, to: PosnR) => {
    const toBack = backOf(midOf(to.ring));
    return posns.filter((p) => p !== to && (wp[posns.indexOf(p)].passage?.length ?? 0) > 0 && backOf(midOf(p.ring)) > fromBack + 1 && backOf(midOf(p.ring)) < toBack - 1).map((p) => p.id);
  };
  const groups: WdrGroup[] = [];
  const used = new Set<string>();
  const notesW: string[] = [];
  const noEp: string[] = [], straightBack: string[] = [];
  const gid = () => `g${groups.length + 1}`;
  const plain = (s: string) => s.replace(/\s*\(\d+\)$/, '');

  /** The nearest point of a posn's edge from a place (the place itself inside it): where a way straight back comes in. */
  const edgeFrom = (start: LonLat, to: PosnR): LonLat => {
    const p = F(start), r = xy(to.ring);
    if (inRing(p, r)) return start;
    let best = r[0], bd = Infinity;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b.x - a.x, dy = b.y - a.y, LL = dx * dx + dy * dy;
      const t = LL ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / LL)) : 0;
      const q = { x: a.x + t * dx, y: a.y + t * dy }, d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = q; }
    }
    return r7([best.x / (111320 * Math.cos(lat0 / DEG)), best.y / 110574]);
  };
  /**
   * A group back: on foot along the route that starts near it (else, with `straight`, straight back to the posn's
   * nearest edge, where its place is not the middle of the posn it holds; else the service finds the way round NO-GO),
   * by night to an EP (drawn near the route's end, else its end) and on by vehicle; a group whose units all ride is
   * mounted from the start.
   */
  const goBack = (us: ScenarioUnit[], label: string, start: LonLat, extra: Partial<WdrGroup>, to: PosnR, opts: { epDrawn?: boolean; routeM?: number; straight?: boolean } = {}) => {
    const g: WdrGroup = { id: gid(), label, units: us.map((u) => u.id), to: to.id, ...extra };
    if (!footOnly(us)) g.mounted = true;
    else {
      const rt = routeFrom(start, opts.routeM ?? 1500);
      if (rt) {
        g.foot = rt.line;
        const end = rt.line[rt.line.length - 1];
        const ep = opts.epDrawn === false ? null : epNear(end, 600);
        if (kind === 'night') {
          if (ep) g.ep = ep.at;
          else { g.ep = end; noEp.push(label); }
        }
      } else if (opts.straight) {
        g.foot = [r7(start), edgeFrom(start, to)];
        straightBack.push(label);
      }
    }
    const via = viaOf(g.hold ? backOf(midOf(posns.find((p) => p.id === g.hold!.posn)!.ring)) : backOf(F(start)), to);
    if (via.length) g.via = via;
    groups.push(g);
    us.forEach((u) => used.add(u.id));
    return g;
  };

  const steps: WdrStep[] = [];
  const sub = ck?.planEch === '18' || /^bde-/.test(String(recipeId)) ? 'Bns' : /^div-/.test(String(recipeId)) ? 'Bdes' : 'Coys';
  if (kind === 'night') {
    const fwd = fwdRoles.map((r) => unitOfRole(r)).filter((u): u is ScenarioUnit => !!u);
    const depth = ['depth', 'res'].map((r) => unitOfRole(r)).filter((u): u is ScenarioUnit => !!u);
    const hq = courseUnits.find((u) => u.role === 'hq') ?? null;
    const routeM = sub === 'Coys' ? 1500 : 3000;
    // the forward Coys (Bns, Bdes) less the rear parties begin to withdraw at the time of denial (IC s92 para 12 p 488)
    for (const u of fwd) goBack([u], plain(u.label), u.at, { leave: 'denial' }, last, { routeM });
    // the depth and the HQ (less the CP) withdraw at the depth's step (IBB s75 para 11 e p 379); the HQ with the depth
    // group whose route starts nearest it
    const dg = depth.map((u) => goBack([u], plain(u.label), u.at, { leave: 'depthWithdraw' }, last, { routeM }));
    if (hq) {
      const near = dg.map((g) => ({ g, d: g.foot ? metres(hq.at, g.foot[0]) : Infinity })).sort((a, b) => a.d - b.d)[0];
      if (near && Number.isFinite(near.d)) { near.g.units.push(hq.id); near.g.label = `${near.g.label}, ${plain(hq.label)}`; used.add(hq.id); }
      else goBack([hq], plain(hq.label), hq.at, { leave: 'depthWithdraw' }, last, { routeM });
    }
    // the rear parties hold to the final abandonment, then go by their own RV and EP (IC s92 paras 8 c, 14 pp 487-488),
    // else by their Coy's (Bn's) route
    const rvRp = role('rvRp'), epRp = role('epRp');
    for (const s of roles(/^rp[A-Z]$/)) {
      const u = courseUnits.find((x) => x.role === s.pbRole);
      if (!u) continue;
      if (epRp && footOnly([u])) {
        const foot = [u.at, ...(rvRp ? [toLonLat(rvRp.pts[0])] : []), toLonLat(epRp.pts[0])].map(r7);
        const g: WdrGroup = { id: gid(), label: plain(u.label), units: [u.id], leave: 'finalAbandonment', foot, ep: foot[foot.length - 1], to: last.id };
        const via = viaOf(backOf(F(u.at)), last);
        if (via.length) g.via = via;
        groups.push(g);
        used.add(u.id);
      } else goBack([u], plain(u.label), u.at, { leave: 'finalAbandonment' }, last, { routeM, epDrawn: false });
    }
    // the programme: the plan check's figures and its walk to the EPs (the longest route, on the ground when the check
    // read it, else as drawn at the night foot rate)
    const p = fig.prog;
    const routesMin: number[] = Array.isArray(checked?.routes) ? checked.routes.map((r: any) => Number(r?.min)).filter((v: number) => Number.isFinite(v)) : [];
    const longest = routesMin.length ? Math.max(...routesMin) : routes.length ? Math.round(Math.max(...routes.map((r) => lenM(r.line))) / 1000 / fig.foot * 60) : 0;
    const S = (id: string, label: string, atMin: number, ref: string) => steps.push({ id, label, atMin, ref });
    S('echelons', `A and B echelons withdraw; no rearward move before this except the recce parties`, p.echelons, 'IBB s75 para 11 p 379; IC s90 para 15 a (2) p 478');
    S('controlPoints', 'Checkpoints, RVs and EPs manned', p.controlPoints, 'IBB s75 para 11 p 379');
    S('depthWithdraw', `Depth ${sub} and HQ (less the CP) withdraw`, p.depthWithdraw, 'IBB s75 para 11 p 379');
    S('rearPartyIn', 'Rear parties in position', p.rearPartyIn, 'IBB s75 para 11 p 380');
    S('thinOut', `Forward ${sub} thin out`, p.denial - fig.thin, 'IC s90 para 15 b (1) p 479 (a few minutes before the denial; 10 min, E)');
    S('denial', 'Time of denial', p.denial, 'IBB s75 para 11 p 380');
    if (longest > 0) S('fwdClear', `Forward ${sub} clear of their EPs`, p.denial + longest, 'the walk to the EPs at the night foot rate (IBB p 18)');
    S('finalAbandonment', 'Final abandonment: the rear parties leave', p.denial + longest + RP_THIN_MIN, 'MIB s27 p 223 (thin out about 30 min before); IC s90 para 15 b (2) p 479');
    // the covering Pl withdraws after the Bn has embussed (IBB s75 para 11 d p 379; IC s92 para 11 p 487): mounted at the EP
    const cov = courseUnits.find((u) => u.role === 'covPl');
    if (cov && longest > 0) {
      const g: WdrGroup = { id: gid(), label: plain(cov.label), units: [cov.id], leave: 'fwdClear', to: last.id, mounted: true };
      const via = viaOf(backOf(F(cov.at)), last);
      if (via.length) g.via = via;
      groups.push(g);
      used.add(cov.id);
    }
    notes.push(`Course ${c.id} withdraws by night: the programme from last light (IBB s75 para 11 pp 379-380: echelons L+${p.echelons}, depth L+${p.depthWithdraw}, denial L+${p.denial}, final abandonment L+${p.denial + longest + RP_THIN_MIN} min, the walk to the EPs ${longest} min ${routesMin.length ? 'as the plan check read it on the ground' : `as drawn at ${fig.foot} km/h`}).`);
  } else {
    // a day withdrawal and a delay: each group holds a posn, then goes back (the hold rule: until the En is within the
    // posn's reach; a phase line's DTG beside a posn holds it until that time)
    const hold = (posnId: string): { posn: string; untilH?: number } => ({ posn: posnId });
    const hq = courseUnits.find((u) => u.role === 'hq') ?? null;
    /** The HQ goes back with the unit whose start is nearest it, in each of that unit's groups. */
    const withHq = (cands: Array<{ u: ScenarioUnit; at: LonLat }>) => {
      if (!hq || used.has(hq.id)) return;
      const near = cands.map((x) => ({ ...x, d: metres(hq.at, x.at) })).sort((a, b) => a.d - b.d)[0];
      if (!near) return;
      for (const g of groups) if (g.units.includes(near.u.id)) { g.units.push(hq.id); g.label = g.label.replace(plain(near.u.label), `${plain(near.u.label)}, ${plain(hq.label)}`); }
      used.add(hq.id);
    };
    if (kind === 'day') {
      const freshFor = (u: ScenarioUnit) => posns.find((p) => /^fresh/.test(p.slot) && baseLabel(p.label).startsWith(baseLabel(u.label).split(' ')[0] + ' ')) ?? null;
      const fwd = ['fwdL', 'fwdR'].map((r) => ({ r, u: unitOfRole(r) })).filter((x): x is { r: string; u: ScenarioUnit } => !!x.u);
      const nm = posns.find((p) => p.slot === 'newMain') ?? last;
      // the forward Coys back through the depth to their fresh posns, then on to the new posn; the depth Coys hold, then
      // go back through the int posn (OOW3 s8 pp 40-43; MIB s27 para 16 p 223: the leap-frog)
      for (const { r, u } of fwd) {
        const fr = freshFor(u) ?? posns.find((p) => /^fresh/.test(p.slot) && !groups.some((g) => g.to === p.id));
        if (fr) {
          goBack([u], plain(u.label), u.at, { hold: hold(r) }, fr);
          goBack([u], `${plain(u.label)} from ${fr.label.startsWith(`${plain(u.label)} (`) ? `its ${fr.label.slice(plain(u.label).length + 2).replace(/\)$/, '')}` : fr.label}`, centreLL(fr.ring), { hold: hold(fr.id) }, nm);
        } else goBack([u], plain(u.label), u.at, { hold: hold(r) }, nm);
      }
      const depth = ['depth', 'res'].map((r) => ({ r, u: unitOfRole(r) })).filter((x): x is { r: string; u: ScenarioUnit } => !!x.u);
      for (const { r, u } of depth) goBack([u], plain(u.label), u.at, { hold: hold(r) }, nm);
      withHq(depth.map(({ u }) => ({ u, at: u.at })));
    } else {
      const dp = posns.filter((p) => /^dp/.test(p.id));
      const inDp1 = [...fwdRoles, 'res'].map((r) => unitOfRole(r)).filter((u): u is ScenarioUnit => !!u);
      if (dp.length >= 2) {
        if (alt) {
          // alternate posns: Gp 1 from DP 1 through DP 2 (held by Gp 2) to DP 3 (MIB s28 para 5 b p 233; SZB p 15 para 27 b)
          const to = dp[dp.length - 1];
          for (const u of inDp1) goBack([u], plain(u.label), u.at, { hold: hold('dp1') }, to, { straight: true });
          notesW.push(`the Gp holding ${dp[1].label.replace(/:.*$/, "")} has no unit symbol on the map, so its own move back is not timed`);
        } else {
          // successive posns: the Bn on DP 1, then DP 2, then DP 3 (MIB s28 para 5 a pp 232-233), each Coy in its own
          // sector of the next posn
          const ends = new Map<string, LonLat>();
          for (const u of inDp1) {
            const g = goBack([u], `${plain(u.label)} from DP 1`, u.at, { hold: hold('dp1') }, dp[1], { straight: true });
            ends.set(u.id, g.foot ? edgeFrom(g.foot[g.foot.length - 1], dp[1]) : centreLL(dp[1].ring));
          }
          for (let k = 1; k + 1 < dp.length; k++) {
            for (const u of inDp1) {
              const from = ends.get(u.id) ?? centreLL(dp[k].ring);
              const g = goBack([u], `${plain(u.label)} from ${dp[k].label}`, from, { hold: hold(dp[k].id) }, dp[k + 1], { straight: true });
              ends.set(u.id, g.foot ? edgeFrom(g.foot[g.foot.length - 1], dp[k + 1]) : centreLL(dp[k + 1].ring));
            }
          }
        }
        withHq(inDp1.map((u) => ({ u, at: u.at })));
      }
    }
    // a phase line's DTG holds the posn beside it until then (MIB s28 para 13 d p 238): hours from H on D Day
    const hm = HHMM.test(o.hLocal ?? '') ? Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5)) : null;
    for (const s of mine.filter((x) => x.key === PL_KEY && x.pts.length >= 2)) {
      const dtg = (dtgOf.get(String(s.id)) ?? '').trim();
      if (!dtg) continue;
      const m = dTimeMin(dtg);
      const line = xy(ll(s.pts));
      const pn = posns.map((p) => ({ p, d: Math.min(...xy(p.ring).map((q) => distTo(q, line))) })).sort((a, b) => a.d - b.d)[0];
      if (m == null || hm == null || !pn || pn.d > 1500) { notesW.push(`${word(s, 'a phase line')} ${dtg}: not read (${m == null ? 'not a D-time' : hm == null ? 'H is not set' : 'no posn beside it'})`); continue; }
      const untilH = Math.round(((m - hm) / 60) * 1e4) / 1e4;
      for (const g of groups) if (g.hold?.posn === pn.p.id) g.hold.untilH = untilH;
      notes.push(`${word(s, 'The phase line')} ${dtg}: ${pn.p.label} held until then (H${untilH >= 0 ? '+' : ''}${untilH.toFixed(2)} h), not by the hold rule.`);
    }
    notes.push(`Course ${c.id} ${kind === 'day' ? 'withdraws by day' : `delays on ${alt ? 'alternate' : 'successive'} posns`}: each posn is held until the En's lead is within the reach of its longest direct-fire weapon (the service's hold rule, E), then the group goes back; no fight is judged.`);
  }
  const left = courseUnits.filter((u) => !used.has(u.id) && u.role !== 'covPl');
  if (left.length) notesW.push(`not in a group of the withdrawal: ${left.map((u) => u.label).join(', ')}`);
  if (!groups.length) {
    missing.push({ id: `wdr-${c.id}`, text: `Course ${c.id} (${c.label}): no Own unit of the withdrawal on the map, so it is not timed.`, fix: 'Place the plan again: its Coys carry the unit symbols.', blocking: false });
    return null;
  }
  if (noEp.length) notesW.push(`${noEp.join(', ')}: no EP drawn near the end of ${noEp.length > 1 ? 'their routes' : 'its route'}, so ${noEp.length > 1 ? 'they embus' : 'it embusses'} there`);
  if (straightBack.length) notesW.push(`${straightBack.join(', ')}: no route drawn, so taken straight back to the next posn`);
  if (notesW.length) notes.push(`Course ${c.id}'s withdrawal: ${notesW.join('; ')}.`);
  if (routes.some((r) => r.onGround)) notes.push(`Course ${c.id}: the routes back as its plan check laid them round NO-GO on the ground.`);

  const w: Withdrawal = { kind, groups, posns: wp };
  if (steps.length) w.steps = steps;
  const bl = role('bl');
  if (bl && bl.pts.length >= 2) w.bl = ll(bl.pts).map(r7);
  // the Aprc's essential timings (OoW Vol III p 19 para 17): hours from H on D Day
  const hm = HHMM.test(o.hLocal ?? '') ? Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5)) : null;
  for (const [k, field, what] of [['deny', 'denyH', 'posn denied until'], ['noMovBefore', 'noMoveBeforeH', 'no rearward move before']] as const) {
    const v = limits?.[k];
    if (!v) continue;
    const m = dTimeMin(String(v));
    if (m == null || hm == null) { missing.push({ id: `wdr-${k}`, text: `The Aprc's "${what}" (${String(v)}) is not read: ${m == null ? 'not a D-time (0600 D+1)' : 'H is not set'}.`, blocking: false }); continue; }
    (w as any)[field] = Math.round(((m - hm) / 60) * 1e4) / 1e4;
  }
  c.withdrawal = w;
  const pts: LonLat[] = [...wp.flatMap((p) => [...p.ring, ...(p.passage ?? [])]), ...groups.flatMap((g) => [...(g.foot ?? []), ...(g.ep ? [g.ep] : [])])];
  return { kind, pts, groups: groups.length, posns: wp.length };

  function centreLL(r: LonLat[]): LonLat { return r7(midLL(r)); }
}

// ── Phase 13: the covering troops' battle in the SZ, from a built C Tps plan or a Div defence's SZ ─────────────────

/**
 * Phase 13: every covering troops' battle of a scenario held by `hold` (wargame.szHold, set from the Start view on an
 * example already built); the number of DLs they hold, null when the scenario has none.
 */
export function holdSz(sc: Scenario, hold: 'turn' | 'outflank' | 'reach'): number | null {
  let n: number | null = null;
  for (const c of sc.courses ?? []) {
    const sz = c.withdrawal?.sz;
    if (!sz) continue;
    sz.hold = hold;
    n = (n ?? 0) + (c.withdrawal!.posns ?? []).filter((p) => p.kind === 'dl').length;
  }
  return n;
}

/** A built C Tps recipe's level (SZB: the BG options 1-3, the Cbt Gp options 1-3), null when it is not one. */
export function ctpsLevelOfRecipe(id: string | null | undefined): 'bg' | 'cbtgp' | null {
  const s = String(id ?? '');
  if (/^bg-ctps-/.test(s)) return 'bg';
  if (/^cbtgp-ctps-/.test(s)) return 'cbtgp';
  return null;
}
/** The C Tps layout fought on alternate DLs: the BG's narrow sector, the forward CAT back through the one behind (SZB p 17 para 28 b (3), Fig 3 p 16). */
const CTPS_ALTERNATE = /^bg-ctps-narrow(-|$)/;
/** wargame.szHold in a line each (the setting's own options say the same). */
export const SZ_HOLD_WORDS: Record<'turn' | 'outflank' | 'reach', string> = {
  turn: "Book's turn: a DL holds 3 h from contact.",
  outflank: 'Outflanking routed: a DL holds until the En gets round it.',
  reach: 'March only: a DL holds until the En is within its reach.',
};
/** Killing ground / killing area / engagement area keys (as Gather reads killing areas for the fires). */
const SZ_KG_KEYS = new Set(['25242300', '25242302', '25151300']);
/** A body stands on a DL when it is no more than this far ahead of it (M: the plan lays a CAT's front edge on the DL). */
const SZ_ON_DL_M = 500;
/** A drawn fall-back route serves a body whose place its start lies within this distance of (M). */
const SZ_ROUTE_FROM_M = 3000;
/** A passage point serves the BHOL when it lies within this distance of it (M). */
const SZ_PP_M = 3000;

/**
 * Phase 13: a course's covering troops' battle (SZB, C&SC 2010) as a delay with an sz block. A built C Tps plan (the
 * Intelligent Deployment tab's `bg-ctps-*` / `cbtgp-ctps-*`): the mask posn (held until the En is within its reach, then
 * back to DL 1, p 19 para 32 c), the DLs in order back (each held by wargame.szHold), the BHOL with its passage points
 * (pp 21-22 para 35), the KGs; each CAT (a Cbt Gp's BGs) holds every DL from the one it stands on, in turn (successive,
 * pp 14-15), or every other one in the narrow sector (alternate, p 16), along its fall-back route as drawn, then goes
 * through the BHOL. A Div defence's SZ: in the desert the C Tps on DL 1 hold each DL to the BHOL; elsewhere (no DLs) they
 * are a screen ahead of the FDL, held until the En is within its reach, then back through the FDL (SZB p 3 para 6).
 * A DL's phase-line DTG holds it until then instead of the rule. No fighting is judged.
 */
function readCtps(
  c: Course, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, units: ScenarioUnit[],
  dtgOf: Map<string, string>, o: ScenarioOptions, notes: string[], missing: Missing[],
): WdrRead | null {
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const mine = syms.filter((s) => s.pts.length && c.planId && planOf(s) === c.planId);
  if (!mine.length) return null;
  const recipeOf = (s: DrawnSymbol) => String(s.pbRecipe ?? attrsOf.get(String(s.id))?.pbRecipe ?? '');
  const recipeId = mine.map(recipeOf).find((r) => ctpsLevelOfRecipe(r) || /^div-def-/.test(r)) ?? '';
  const courseUnits = units.filter((u) => u.side === 'own' && c.units.includes(u.id));
  const level: 'bg' | 'cbtgp' | 'div' | null = ctpsLevelOfRecipe(recipeId) ?? (/^div-def-/.test(recipeId) && courseUnits.some((u) => u.role === 'ctps') ? 'div' : null);
  if (!level) return null;
  const ll = (pts: { x: number; y: number }[]) => pts.map(toLonLat).map(r7);
  const word = (s: DrawnSymbol | null | undefined, fb: string) => (s?.label || '').trim() || fb;
  const plain = (s: string) => s.replace(/\s*\(\d+\)$/, '');
  const roleIs = (re: RegExp) => mine.filter((s) => s.pbRole && re.test(String(s.pbRole)));
  const numOf = (s: DrawnSymbol) => Number((String(s.pbRole).match(/\d+/) ?? word(s, '').match(/\d+/) ?? ['0'])[0]);
  const dlSyms = roleIs(/^dl\d*$/).filter((s) => s.pts.length >= 2).sort((a, b) => numOf(a) - numOf(b));
  const bholSym = roleIs(/^bhol$/).find((s) => s.pts.length >= 2) ?? null;
  const fdlSym = level === 'div' ? roleIs(/^fdl$/).find((s) => s.pts.length >= 2) ?? null : null;
  const bodiesU = level === 'div' ? courseUnits.filter((u) => u.role === 'ctps') : courseUnits.filter((u) => /^(fwd[LCR]|depth|res)Unit$/.test(u.role ?? ''));
  const maskU = level === 'div' ? null : courseUnits.find((u) => u.role === 'mask') ?? null;
  const hq = level === 'div' ? null : courseUnits.find((u) => u.role === 'hq') ?? null;
  const endSym = bholSym ?? fdlSym;
  const who = level === 'bg' ? 'CAT' : level === 'cbtgp' ? 'BG' : 'C Tps';
  if (!bodiesU.length || !endSym) {
    missing.push({ id: `sz-${c.id}`, text: `Course ${c.id} (${c.label}): ${!bodiesU.length ? `no ${who} unit on the map` : `no ${level === 'div' ? 'BHOL or FDL' : 'BHOL'} drawn`}, so its covering troops' battle is not timed.`, fix: 'Place the plan again.', blocking: false });
    return null;
  }
  const lat0 = toLonLat(endSym.pts[0])[1];
  const F = flatAt(lat0);
  const back = (q: XYm): LonLat => r7([q.x / (111320 * Math.cos(lat0 / DEG)), q.y / 110574]);
  const midXY = (pts: LonLat[]) => { const p = pts.map(F); return { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length }; };
  // the way back: from DL 1 (else the C Tps) to the BHOL (else the FDL)
  const start = dlSyms.length ? midXY(ll(dlSyms[0].pts)) : midXY(bodiesU.map((u) => u.at));
  const end = midXY(ll(endSym.pts));
  const L = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const ax = { x: (end.x - start.x) / L, y: (end.y - start.y) / L };
  const backOf = (p: XYm) => (p.x - start.x) * ax.x + (p.y - start.y) * ax.y;
  const acrossOf = (p: XYm) => (p.x - start.x) * -ax.y + (p.y - start.y) * ax.x;
  /** The nearest point of a line (or a point) from a place. */
  const nearestOn = (pts: LonLat[], from: LonLat): LonLat => {
    const q = pts.map(F), p = F(from);
    if (q.length === 1) return pts[0];
    let best = q[0], bd = Infinity;
    for (let j = 0; j + 1 < q.length; j++) {
      const a = q[j], b = q[j + 1], dx = b.x - a.x, dy = b.y - a.y, LL = dx * dx + dy * dy;
      const t = LL ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / LL)) : 0;
      const x = { x: a.x + t * dx, y: a.y + t * dy }, d = Math.hypot(x.x - p.x, x.y - p.y);
      if (d < bd) { bd = d; best = x; }
    }
    return back(best);
  };

  // ── the posns, in order back: the mask posn, the DLs (a screen off the desert), the BHOL (the FDL) ──
  const posns: WdrPosn[] = [];
  const dlIdx: number[] = []; // the posn index of each DL
  if (maskU) posns.push({ id: 'mask', label: 'Mask posn', kind: 'mask', ring: [r7(maskU.at)], units: [maskU.id] });
  dlSyms.forEach((s, i) => {
    const line = ll(s.pts);
    dlIdx.push(posns.length);
    posns.push({ id: s.pbRole === 'dl' ? `dl${i + 1}` : String(s.pbRole), label: word(s, `DL ${i + 1}`), kind: 'dl', ring: [back(midXY(line))], line });
  });
  let screen = false;
  if (!dlSyms.length && level === 'div') {
    // off the desert the C Tps are a screen and adv posn ahead of the FDL (SZB p 3 para 6), no DLs
    screen = true;
    const across = [...bodiesU].sort((a, b) => acrossOf(F(a.at)) - acrossOf(F(b.at))).map((u) => r7(u.at));
    posns.push({ id: 'screen', label: 'C Tps screen', kind: 'screen', ring: [back(midXY(across))], ...(across.length >= 2 ? { line: across } : {}), units: bodiesU.map((u) => u.id) });
  }
  const endLine = ll(endSym.pts);
  const endPosn: WdrPosn = { id: bholSym ? 'bhol' : 'fdl', label: word(endSym, bholSym ? 'BHOL' : 'FDL'), kind: bholSym ? 'bhol' : 'fdl', ring: [back(midXY(endLine))], line: endLine };
  const pps = mine.filter((s) => s.key === PP_KEY).map((s) => r7(toLonLat(s.pts[0]))).filter((p) => distTo(F(p), endLine.map(F)) <= SZ_PP_M);
  if (pps.length) endPosn.passage = pps;
  posns.push(endPosn);

  // ── the bodies: each CAT (BG, the C Tps) from the DL it stands on, in turn (successive) or every other (alternate) ──
  const alternate = level !== 'div' && CTPS_ALTERNATE.test(recipeId);
  const dlBack = dlSyms.map((s) => backOf(midXY(ll(s.pts))));
  const firstDl = (u: ScenarioUnit) => {
    const b = backOf(F(u.at));
    let k = 0;
    dlBack.forEach((d, i) => { if (d <= b + SZ_ON_DL_M) k = i; });
    return k;
  };
  const routes = roleIs(/^rt[A-Z]$/).filter((s) => s.pts.length >= 2).map((s) => ({ line: ll(s.pts), used: false }));
  const routeFor = (u: ScenarioUnit) => {
    const r = routes.filter((x) => !x.used).map((x) => ({ x, d: metres(u.at, x.line[0]) })).filter((x) => x.d <= SZ_ROUTE_FROM_M).sort((a, b) => a.d - b.d)[0]?.x;
    if (r) r.used = true;
    return r?.line ?? null;
  };
  // bodies of one name (a Div defence's C Tps, one per forward Bde) told apart by their side, facing the En: (L) / (R),
  // or numbered from the left when more than two
  const bodyName = new Map<string, string>();
  const byName = new Map<string, ScenarioUnit[]>();
  for (const u of bodiesU) { const n = plain(u.label ?? u.id); byName.set(n, [...(byName.get(n) ?? []), u]); }
  for (const [n, us] of byName) {
    // acrossOf grows to the left of the way back, so to the right facing the En
    const sorted = [...us].sort((a, b) => acrossOf(F(a.at)) - acrossOf(F(b.at)));
    sorted.forEach((u, i) => bodyName.set(u.id, sorted.length === 1 ? n : `${n} ${sorted.length === 2 ? (i ? '(R)' : '(L)') : i + 1}`));
    // the unit takes the name too, so every finding that names it (its losses, its moves) tells them apart
    if (sorted.length > 1) for (const u of sorted) u.label = bodyName.get(u.id)!;
  }
  // the C Tps are mobile troops, tank and mech heavy (SZB p 17 para 28 b-c): a body whose symbol shows it on foot rides
  const movers = o.movers && o.movers.length ? o.movers : null;
  const rode: string[] = [];
  for (const u of bodiesU) {
    if ((u.mover === 'dismounted' || u.mover === 'foot' || u.mover === 'generic') && (!movers || movers.includes('tracked'))) { u.mover = 'tracked'; rode.push(plain(u.label ?? u.id)); }
  }
  const groupRole: WdrGroup['role'] = level === 'bg' ? 'cat' : level === 'cbtgp' ? 'bg' : 'ctps';
  const groups: WdrGroup[] = [];
  const gid = () => `g${groups.length + 1}`;
  const holdersOf = new Map<string, Set<string>>();
  // the HQ goes back with the body nearest it
  const hqWith = hq ? [...bodiesU].sort((a, b) => metres(hq.at, a.at) - metres(hq.at, b.at))[0] : null;
  if (maskU) groups.push({ id: gid(), label: plain(maskU.label ?? 'Mask Tp'), role: 'mask', units: [maskU.id], hold: { posn: 'mask' }, to: dlSyms.length ? posns[dlIdx[0]].id : endPosn.id, mounted: true });
  for (const u of bodiesU) {
    const withHq = hqWith === u && !!hq;
    const us = withHq ? [u.id, hq!.id] : [u.id];
    const name = withHq ? `${bodyName.get(u.id)}, ${plain(hq!.label ?? 'HQ')}` : bodyName.get(u.id)!;
    if (screen) {
      groups.push({ id: gid(), label: name, role: groupRole, units: us, hold: { posn: 'screen' }, to: endPosn.id, mounted: true });
      continue;
    }
    const k0 = firstDl(u);
    const seq: number[] = [];
    for (let k = k0; k < dlSyms.length; k += alternate ? 2 : 1) seq.push(k);
    seq.forEach((k, i) => {
      const from = posns[dlIdx[k]];
      const to = i + 1 < seq.length ? posns[dlIdx[seq[i + 1]]] : endPosn;
      if (!holdersOf.has(from.id)) holdersOf.set(from.id, new Set());
      holdersOf.get(from.id)!.add(u.id);
      const g: WdrGroup = { id: gid(), label: `${name} from ${from.label}`, role: groupRole, units: us, hold: { posn: from.id }, to: to.id, mounted: true };
      if (i === 0) {
        // its fall-back route as drawn from its posn, else straight from where it stands (the service goes round NO-GO)
        const drawn = routeFor(u);
        g.route = drawn ? [r7(u.at), ...drawn] : [r7(u.at), nearestOn(to.line ?? to.ring, u.at)];
      }
      groups.push(g);
    });
  }
  for (const k of dlIdx) {
    const h = holdersOf.get(posns[k].id);
    if (h?.size) posns[k].units = [...h];
  }
  // a DL's phase-line DTG holds it until then (the rule overridden for that DL): hours from H on D Day
  const hm = HHMM.test(o.hLocal ?? '') ? Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5)) : null;
  const stated: string[] = [];
  dlSyms.forEach((s, i) => {
    const dtg = (dtgOf.get(String(s.id)) ?? '').trim();
    if (!dtg) return;
    const m = dTimeMin(dtg);
    if (m == null || hm == null) { notes.push(`${word(s, 'A DL')} ${dtg}: not read (${m == null ? 'not a D-time' : 'H is not set'}); it holds by the rule set.`); return; }
    const untilH = Math.round(((m - hm) / 60) * 1e4) / 1e4;
    for (const g of groups) if (g.hold?.posn === posns[dlIdx[i]].id) g.hold.untilH = untilH;
    stated.push(`${posns[dlIdx[i]].label} until ${dtg}`);
  });
  // the KGs: the plan's own (a C Tps plan), else (a Div defence) those ahead of the BHOL
  const kgSyms = mine.filter((s) => SZ_KG_KEYS.has(s.key) && s.pts.length >= 3 && (level !== 'div' || backOf(midXY(ll(s.pts))) < backOf(end) - 1));
  const kgs: WdrArea[] = kgSyms.map((s, i) => ({ id: /^kg\d+$/.test(String(s.pbRole)) ? String(s.pbRole) : `kg${i + 1}`, label: word(s, `KG ${i + 1}`), ring: ll(s.pts) }));
  const hold = o.szHold ?? 'turn';
  const w: Withdrawal = { kind: 'delay', groups, posns, sz: { hold, level, technique: alternate ? 'alternate' : 'successive', bhol: endPosn.id, ...(kgs.length ? { kgs } : {}) } };
  c.withdrawal = w;
  // what was read, said
  const what = level === 'bg' ? "the BG's C Tps battle" : level === 'cbtgp' ? "the Cbt Gp's C Tps battle" : "the Div's SZ";
  const rule = SZ_HOLD_WORDS[hold].replace(/^[^:]*: a DL holds /, '').replace(/\.$/, '');
  const dlWords = dlSyms.length
    ? `${dlSyms.length} DL${dlSyms.length > 1 ? 's' : ''} on ${alternate ? 'alternate lines (each body every other DL, SZB p 16)' : 'successive lines (each body every DL in turn, SZB pp 14-15)'}, each held ${rule} (wargame.szHold: ${hold})${stated.length ? `, ${stated.join(', ')} as its phase line's DTG says` : ''}`
    : 'no DLs: the C Tps a screen ahead of the FDL, held until the En is within its reach (SZB p 3 para 6)';
  notes.push(`Course ${c.id}: ${what}: ${maskU ? 'the mask posn held until the En is within its reach, then back to DL 1 (SZB p 19 para 32 c); ' : ''}${dlWords}; then through the ${endPosn.label}${pps.length ? ` at ${pps.length} passage point${pps.length > 1 ? 's' : ''}` : ''}${kgs.length ? `; ${kgs.length} KG${kgs.length > 1 ? 's' : ''} timed on the En's way` : ''}. No fighting is judged.`);
  if (rode.length) notes.push(`Course ${c.id}: ${rode.join(', ')} taken as tracked: the C Tps are mobile troops, tank and mech heavy (SZB p 17 para 28 b-c), and the symbol${rode.length > 1 ? 's show' : ' shows'} none.`);
  if (hq && hqWith) notes.push(`Course ${c.id}: ${plain(hq.label ?? 'the HQ')} goes back with ${plain(hqWith.label ?? hqWith.id)}.`);
  if (level === 'div') notes.push(`Course ${c.id} stays a defence: its Own moves are timed against the En as the C Tps hold him${screen ? ' (a screen holds him nowhere: he comes on at his march)' : ''}.`);
  const pts: LonLat[] = [...posns.flatMap((p) => [...p.ring, ...(p.line ?? []), ...(p.passage ?? [])]), ...groups.flatMap((g) => g.route ?? []), ...kgs.flatMap((k) => k.ring)];
  return { kind: 'delay', pts, groups: groups.length, posns: posns.length, divSz: level === 'div' || undefined, dls: dlSyms.length };
}

// ── Phase 12: the Own advance to contact, read from a built advance plan's symbols ─────────────────────────────────

/** A built advance recipe (the Intelligent Deployment tab's advances: `-advance-` in the id, with its variant suffixes). */
export const isAdvanceRecipe = (id: string | null | undefined): boolean => /(^|-)advance(-|$)/.test(String(id ?? ''));
/** The advances led by armour (OoW Vol II Fig 2; an Armd Div on two axes): a unit whose symbol shows no mover is tracked. */
const ARMD_ADVANCE = /^(bde-advance-armd|div-advance-two-bde)(-|$)/;
/** The roles not timed on an axis: the flank guards 15-20 km out (their routes are not drawn). */
const ADV_NOT_TIMED = new Set(['flankL', 'flankR']);
/** The roles ahead and behind on an axis: the head is the end the first lie toward from the second. */
const ADV_FRONT_ROLES = /^(ctps[LR]?|ldgPl|vanGd|vanTk)$/, ADV_REAR_ROLES = /^(mainGd|mainBody|bde[LR]|res|divTac|divHq)$/;
/** A unit is on an axis within this distance of it (M: the plan lays its echelons on the axis). */
const ADV_ON_AXIS_M = 2000;
/**
 * The axis as built ends at the leading troops (PlanAdvance.routeAxis: the Main Body to the SP to the C Tps): where the
 * leading echelon is within ADV_EXTEND_WITHIN_M of the head, Gather runs the axis straight on in the direction of its
 * last kilometre, to the nearest En unit, posn (its near edge) or option's way within ADV_ON_AXIS_M of that line: the
 * leading troops meet the En there, and the ground beyond (its water) is not theirs to cross. With none that near, to
 * ADV_PAST_EN_M beyond the farthest En within ADV_EN_ACROSS_M of it, else ADV_NO_EN_M on; never past ADV_EXTEND_MAX_M
 * (M: the method that lets the leading troops meet the En; said in the notes).
 */
const ADV_EXTEND_WITHIN_M = 1000, ADV_PAST_EN_M = 2000, ADV_EN_ACROSS_M = 5000, ADV_NO_EN_M = 10000, ADV_EXTEND_MAX_M = 30000;

/** What Gather read of a course's advance, for the area and the counts. */
interface AdvRead { pts: LonLat[]; axes: number; echelons: number }

/**
 * Phase 12: a course's advance from its built plan's symbols (pbRole): each axis (`axis`, or a Div's `axisL` / `axisR`,
 * its CTRL_PTS, the head the end the leading troops lie toward from the rear ones), the SP, the echelons (each of the
 * course's units on the axis nearest it within ADV_ON_AXIS_M, front first; the flank guards not timed), and the bounds
 * `bd1`-`bd4` and report lines `rl1`-`rl4` on the axis they cross. An advance drawn by hand (no built recipe) is not read.
 */
function readAdvance(
  c: Course, syms: DrawnSymbol[], attrsOf: Map<string, Record<string, any>>, units: ScenarioUnit[], unitOfSym: Map<string, string>,
  notes: string[], missing: Missing[],
): AdvRead | null {
  const planOf = (s: DrawnSymbol) => String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
  const mine = syms.filter((s) => s.pts.length && c.planId && planOf(s) === c.planId);
  const recipeId = mine.map((s) => s.pbRecipe ?? attrsOf.get(String(s.id))?.pbRecipe).find((r) => isAdvanceRecipe(r));
  if (!recipeId) return null;
  const axisSyms = mine.filter((s) => s.pbRole && /^axis[LR]?$/.test(s.pbRole) && s.pts.length >= 2);
  if (!axisSyms.length) {
    missing.push({ id: `adv-${c.id}`, text: `Course ${c.id} (${c.label}): its axis is not on the map, so its advance is not timed.`, fix: 'Place the plan again, or draw the axis.', blocking: false });
    return null;
  }
  const ll = (pts: { x: number; y: number }[]) => pts.map(toLonLat);
  const lat0 = toLonLat(axisSyms[0].pts[0])[1];
  const F = flatAt(lat0);
  const back = (q: XYm): LonLat => r7([q.x / (111320 * Math.cos(lat0 / DEG)), q.y / 110574]);
  const courseUnits = units.filter((u) => u.side === 'own' && c.units.includes(u.id));
  const symOfUnit = new Map<string, DrawnSymbol>();
  for (const sy of syms) { const id = unitOfSym.get(String(sy.id)); if (id) symOfUnit.set(id, sy); }
  // an armoured advance: a unit whose symbol shows no mover goes tracked (the plan check times every serial as a column
  // with tanks)
  if (ARMD_ADVANCE.test(String(recipeId))) {
    const changed: string[] = [];
    for (const u of courseUnits) {
      const sy = symOfUnit.get(u.id);
      if (sy && moverFor(sy, 'own').assumed && u.mover === 'dismounted') { u.mover = 'tracked'; changed.push(u.label); }
    }
    if (changed.length) notes.push(`Course ${c.id}'s advance is led by armour: ${changed.join(', ')} taken as tracked (no mover in the symbol${changed.length > 1 ? 's' : ''}).`);
  }
  // the axes, tail to head as drawn; the head turned toward the leading troops when the tail is nearer them
  interface Ax { role: string; label: string; line: XYm[]; units: ScenarioUnit[] }
  const lenOf = (l: XYm[]) => l.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - l[i].x, q.y - l[i].y), 0);
  const along = (l: XYm[], p: XYm): { s: number; d: number } => {
    let best = { s: 0, d: Infinity }, acc = 0;
    for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
      const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (L * L))) : 0;
      const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
      if (d < best.d) best = { s: acc + t * L, d };
      acc += L;
    }
    return best;
  };
  const axes: Ax[] = axisSyms.map((sy) => ({ role: sy.pbRole!, label: (sy.label || '').trim() || 'Axis', line: ll(sy.pts).map(F), units: [] }));
  // the units on the axes: each on the axis nearest it within ADV_ON_AXIS_M; the flank guards are not timed
  const off: string[] = [], flanks: string[] = [];
  for (const u of courseUnits) {
    if (u.role && ADV_NOT_TIMED.has(u.role)) { flanks.push(u.label); continue; }
    const p = F(u.at);
    const best = axes.map((a) => ({ a, d: along(a.line, p).d })).sort((x, y) => x.d - y.d)[0];
    if (!best || best.d > ADV_ON_AXIS_M) { off.push(u.label); continue; }
    best.a.units.push(u);
  }
  // the head: the end the leading troops (C Tps, Ldg Pl, Van Gd) are toward from the rear (Main Gd, Main Body, the Bdes)
  let turned = 0;
  for (const a of axes) {
    const mean = (re: RegExp) => { const s = a.units.filter((u) => re.test(u.role ?? '')).map((u) => along(a.line, F(u.at)).s); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; };
    const front = mean(ADV_FRONT_ROLES), rear = mean(ADV_REAR_ROLES);
    if (front != null && rear != null && front < rear) { a.line = [...a.line].reverse(); turned++; }
  }
  if (turned) notes.push(`Course ${c.id}: ${turned > 1 ? `${turned} axes` : 'the axis'} read from the end toward the leading troops as the head.`);
  // the axis run on past the leading troops to the En (M): the En units and posns, and the En options' ways in
  const enPts: XYm[] = [];
  for (const u of units) if (u.side === 'en') { enPts.push(F(u.at)); for (const q of u.outline ?? []) enPts.push(F(q)); }
  for (const sy of syms) if (sy.side === 'enemy' && EN_WAY_KEYS[sy.key] && sy.pts.length >= 2) for (const q of ll(sy.pts)) enPts.push(F(q));
  const ran: string[] = [];
  for (const a of axes) {
    if (!a.units.length) continue;
    const L = lenOf(a.line);
    const lead = Math.max(...a.units.map((u) => along(a.line, F(u.at)).s));
    if (L - lead > ADV_EXTEND_WITHIN_M) continue;
    // the direction of the last kilometre
    const head = a.line[a.line.length - 1];
    let k = a.line.length - 2, acc = 0;
    while (k > 0 && acc + Math.hypot(a.line[k + 1].x - a.line[k].x, a.line[k + 1].y - a.line[k].y) < 1000) { acc += Math.hypot(a.line[k + 1].x - a.line[k].x, a.line[k + 1].y - a.line[k].y); k--; }
    const from = a.line[Math.max(0, k)];
    const dl = Math.hypot(head.x - from.x, head.y - from.y);
    if (!dl) continue;
    const dir = { x: (head.x - from.x) / dl, y: (head.y - from.y) / dl };
    let far = -Infinity, near = Infinity;
    for (const q of enPts) {
      const t = (q.x - head.x) * dir.x + (q.y - head.y) * dir.y, x = Math.abs((q.x - head.x) * dir.y - (q.y - head.y) * dir.x);
      if (t <= 0 || x > ADV_EN_ACROSS_M) continue;
      far = Math.max(far, t);
      if (x <= ADV_ON_AXIS_M) near = Math.min(near, t);
    }
    const ext = Math.min(ADV_EXTEND_MAX_M, Number.isFinite(near) ? near : Number.isFinite(far) ? far + ADV_PAST_EN_M : ADV_NO_EN_M);
    if (ext < 1) continue; // the En is at the head already
    a.line = [...a.line, { x: head.x + dir.x * ext, y: head.y + dir.y * ext }];
    const why = Number.isFinite(near) ? ` (to the nearest En on its line, within ${ADV_ON_AXIS_M / 1000} km of it)`
      : Number.isFinite(far) ? ` (${(ADV_PAST_EN_M / 1000).toFixed(0)} km past the farthest En ahead: none within ${ADV_ON_AXIS_M / 1000} km of its line)` : ' (no En ahead)';
    ran.push(`${a.label} by ${(ext / 1000).toFixed(1)} km${why}`);
  }
  if (ran.length) notes.push(`Course ${c.id}: the axis as built ends at the leading troops, so it is run straight on past its head: ${ran.join('; ')}.`);
  if (flanks.length) notes.push(`Course ${c.id}: the flank guards (${flanks.join(', ')}) are not timed: their routes are not drawn.`);
  if (off.length) notes.push(`Course ${c.id}: ${off.join(', ')} not on an axis (more than ${ADV_ON_AXIS_M / 1000} km from it), so not timed.`);
  // the SP: the plan's (the nearest point of each axis to it), else the leading echelon's place
  const spSym = mine.find((sy) => sy.pbRole === 'sp');
  // the bounds and report lines, each on the axis it crosses (else the nearest)
  const lineSyms = mine.filter((sy) => sy.pbRole && /^(bd|rl)\d$/.test(sy.pbRole) && sy.pts.length >= 2);
  const out: AdvanceAxis[] = [];
  const pts: LonLat[] = [];
  let echN = 0;
  for (const a of axes) {
    if (!a.units.length) { notes.push(`Course ${c.id}: ${a.label} has no unit on it, so it is not timed.`); continue; }
    const ech: AdvanceEchelon[] = a.units
      .map((u) => ({ u, s: along(a.line, F(u.at)).s }))
      .sort((x, y) => y.s - x.s)
      .map(({ u }) => {
        const e: AdvanceEchelon = { id: u.id, label: u.label, units: [u.id], at: r7(u.at) };
        if (u.role) e.role = u.role;
        return e;
      });
    const line = a.line.map(back);
    const id = a.role === 'axisL' ? 'aL' : a.role === 'axisR' ? 'aR' : 'a1';
    const ax: AdvanceAxis = { id, label: a.label, line, sp: spSym ? r7(toLonLat(spSym.pts[0])) : ech[0].at, echelons: ech };
    const lines: AdvanceLine[] = [];
    for (const ls of lineSyms) {
      const lxy = ll(ls.pts).map(F);
      const near = axes.map((b) => ({ b, d: along(b.line, F(midLL(ll(ls.pts)))).d, x: lxy.some((q, i) => i > 0 && b.line.some((r, j) => j > 0 && crossesLine(lxy[i - 1], q, [b.line[j - 1], r]))) }))
        .sort((x, y) => Number(y.x) - Number(x.x) || x.d - y.d)[0];
      if (near?.b !== a) continue;
      const kind = ls.pbRole!.startsWith('bd') ? 'bound' : 'rl';
      lines.push({ id: ls.pbRole!, label: (ls.label || '').trim() || `${kind === 'bound' ? 'Bd' : 'RL'} ${ls.pbRole!.slice(2)}`, kind, line: ll(ls.pts).map(r7) });
    }
    if (lines.length) ax.lines = lines;
    out.push(ax);
    echN += ech.length;
    pts.push(...line, ax.sp, ...ech.map((e) => e.at), ...lines.flatMap((l) => l.line));
  }
  if (!spSym && out.length) notes.push(`Course ${c.id}: no SP drawn, so the leading echelon's place is taken as the SP.`);
  if (!out.length) {
    missing.push({ id: `adv-${c.id}`, text: `Course ${c.id} (${c.label}): no Own unit on its axis, so its advance is not timed.`, fix: 'Place the plan again: its echelons carry the unit symbols.', blocking: false });
    return null;
  }
  const adv: Advance = { axes: out };
  c.advance = adv;
  notes.push(`Course ${c.id}'s advance: ${out.map((a) => `${a.label} with ${a.echelons.map((e) => e.label).join(', ')} (front first)${a.lines?.length ? `, ${a.lines.length} bound${a.lines.length > 1 ? 's and report lines' : ' or report line'}` : ''}`).join('; ')}. Every echelon moves at H from where it stands, at the going for its mover; H is the leading echelon at the SP.`);
  return { pts, axes: out.length, echelons: echN };
}

/** Build the scenario. */
export function buildScenario(input: BuildInput): Built {
  const o = input.options;
  const missing: Missing[] = [];
  const notes: string[] = [];
  const syms = readSymbols(input.records ?? []);
  const attrsOf = new Map<string, Record<string, any>>();
  for (const r of input.records ?? []) attrsOf.set(String(r.id), (r as any).attrs ?? {});
  // phase 10: a phase line's DTG (the time a delay holds the posn beside it until)
  const dtgOf = new Map<string, string>();
  for (const r of input.records ?? []) { const d = (r as any).drawEss?.AMPLIFIER?.DTG; if (typeof d === 'string' && d.trim()) dtgOf.set(String(r.id), d.trim()); }

  // ── units ──
  const units: ScenarioUnit[] = [];
  const unitOfSym = new Map<string, string>();
  const labels = new Map<string, number>();
  let assumedOwn = 0, assumedEn = 0, offMovers = 0;
  const movers = o.movers && o.movers.length ? o.movers : null;
  // A posn drawn with its unit symbol inside is one unit (the symbol, which says what it is), with the posn's outline;
  // an Own posn planned (an alternate, a D line to be occupied later) holds nobody now and is left out.
  const unitSyms = syms.filter((s) => isUnit(s) && !isPosnKey(s.key));
  const outlineOf = new Map<string, { x: number; y: number }[]>();
  const skip = new Set<string>();
  let altSkipped = 0, merged = 0;
  for (const s of syms) {
    if (!isUnit(s) || !isPosnKey(s.key)) continue;
    if (s.side === 'own' && s.status === '1') { skip.add(String(s.id)); altSkipped++; continue; }
    if (s.pts.length < 3) continue;
    const inside = unitSyms.find((u) => u.side === s.side && !outlineOf.has(String(u.id)) && inRing(u.pts[0], s.pts) && (!s.ech || !u.ech || u.ech === s.ech));
    if (inside) { outlineOf.set(String(inside.id), s.pts); skip.add(String(s.id)); merged++; }
  }
  if (merged) notes.push(`${merged} posn${merged > 1 ? 's' : ''} read with the unit symbol in ${merged > 1 ? 'them' : 'it'} as one unit each.`);
  if (altSkipped) notes.push(`${altSkipped} planned Own posn${altSkipped > 1 ? 's' : ''} (alternates) left out: nobody holds ${altSkipped > 1 ? 'them' : 'it'} at H.`);
  for (const s of syms) {
    if (!isUnit(s) || skip.has(String(s.id))) continue;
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
    const ring = outlineOf.get(String(s.id)) ?? (polygon ? s.pts : null);
    if (ring) u.outline = ring.map(toLonLat);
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
  // ── Phase 3: the En's OPs and posts drawn as points look from where they stand (his fixed posns, never in a force) ──
  const enPosts: ScenarioUnit[] = [];
  for (const s of syms) {
    const kind = SENSOR_KEYS[s.key];
    if (s.side !== 'enemy' || !kind || kind === 'drone' || !s.pts.length) continue;
    enPosts.push({ id: `e${en.length + enPosts.length + 1}`, side: 'en', label: (s.label || s.name || 'En OP').trim(), mover: movers && !movers.includes('dismounted') ? movers[0] : 'dismounted',
      at: toLonLat(s.pts[0]), role: 'op', confidence: s.status === '1' ? 'templated' : 'likely' });
  }
  if (enPosts.length) {
    units.push(...enPosts);
    notes.push(`${enPosts.length} En OP${enPosts.length > 1 ? 's' : ''} on the map look${enPosts.length > 1 ? '' : 's'} at the Own moves from where ${enPosts.length > 1 ? 'they stand' : 'it stands'}.`);
  }
  // ── data gap 2: the En's drones on the map watch from where they are drawn (scenario enSensors, in no course) ──
  const enSensors: Sensor[] = [];
  for (const s of syms) {
    if (s.side !== 'enemy' || SENSOR_KEYS[s.key] !== 'drone' || !s.pts.length) continue;
    const sn: Sensor = { id: `ed${enSensors.length + 1}`, kind: 'drone', at: toLonLat(s.pts.length >= 3 && /polygon|area/i.test(s.geo) ? centroid(s.pts) : s.pts[0]) };
    const label = (s.label || s.name || '').trim();
    if (label) sn.label = label;
    enSensors.push(sn);
  }
  if (enSensors.length) notes.push(`${enSensors.length} En drone${enSensors.length > 1 ? 's' : ''} on the map watch${enSensors.length > 1 ? '' : 'es'} the Own moves from where ${enSensors.length > 1 ? 'they are' : 'it is'} drawn, timed on station as launched there (the safe side for Own).`);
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

  // ── Phase 3: the Own OPs, posts and drones on the map are the courses' sensors (a built plan's own to its course,
  //    one drawn by hand to every course) ──
  let sensorsN = 0;
  const sensorIds = new Set<string>();
  for (const s of syms) {
    const kind = SENSOR_KEYS[s.key];
    if (s.side !== 'own' || !kind || !s.pts.length) continue;
    const plan = String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
    const targets = courses.filter((c) => plan && c.planId === plan);
    let n = sensorIds.size + 1;
    while (sensorIds.has(`s${n}`)) n++;
    const id = `s${n}`;
    sensorIds.add(id);
    const sn: Sensor = { id, kind, at: toLonLat(s.pts.length >= 3 && /polygon|area/i.test(s.geo) ? centroid(s.pts) : s.pts[0]) };
    const label = (s.label || s.name || '').trim();
    if (label) sn.label = label;
    for (const c of targets.length ? targets : courses) c.sensors.push({ ...sn });
    sensorsN++;
  }
  if (sensorsN) notes.push(`${sensorsN} Own OP${sensorsN > 1 ? 's' : ''}, post${sensorsN > 1 ? 's' : ''} or drone${sensorsN > 1 ? 's' : ''} on the map read as sensors (one drawn outside a built plan watches for every course).`);
  // data gap 2: each drone takes its user's figure, else its type's book figure, else the general input (drone.<k> for
  // Own, drone.en.<k> for the En); what is still short is one gap, drone by drone (as the service reads them)
  {
    const given = new Set((o.inputs ?? []).filter((i) => i && typeof i.path === 'string' && Number.isFinite(i.value) && i.value >= 0).map((i) => i.path));
    const drones: Array<{ sn: Sensor; en: boolean }> = [];
    const seen = new Set<string>();
    for (const c of courses) for (const x of c.sensors) if (x.kind === 'drone' && !seen.has(x.id)) { seen.add(x.id); drones.push({ sn: x, en: false }); }
    for (const x of enSensors) drones.push({ sn: x, en: true });
    const typed: string[] = [], fams: string[] = [], short: string[] = [];
    for (const { sn, en } of drones) {
      const name = `${en ? 'En ' : ''}${sn.label || 'drone'} (${sn.id})`;
      const m = droneTypeOf(sn.label ?? '', o.droneTypes);
      if (m.type) typed.push(`${name} as a ${m.type.name}`);
      else if (m.family) fams.push(`${name} says ${m.family} but not the mark`);
      const lacks = DRONE_NEEDS.filter(([k]) => !given.has(`drone.${sn.id}.${k}`) && !m.type?.figures.includes(k) && !given.has(en ? `drone.en.${k}` : `drone.${k}`)).map(([, w]) => w);
      if (lacks.length) short.push(`${name}: ${lacks.join(', ')}`);
    }
    if (typed.length) notes.push(`Drones read as a type the books describe: ${typed.join('; ')}. The book's figures are used unless you give your own (drone.<id>.<figure>); a band is read at its low end for Own and its high end for the En.`);
    if (fams.length) notes.push(`${fams.join('; ')}: name the mark in the label (Mk I or Mk II) to take the book's figures.`);
    if (short.length) {
      missing.push({ id: 'drone', text: `Drone figures not given (what needs them is not shown): ${short.join('; ')}.`,
        fix: 'Add them to wargame.inputs: drone.<figure> for Own drones, drone.en.<figure> for the En\'s, drone.<id>.<figure> for one (enduranceH, launchMin, turnMin, airframes, heightM, reachM).', blocking: false });
    }
  }

  // ── Phase 4: the Own obstacles and bridges to blow on the map (a built plan's own to its course, one drawn by hand
  //    to every course), the supply source nearest each course and the medical sites ──
  const forCourses = (s: DrawnSymbol): Course[] => {
    const plan = String(attrsOf.get(String(s.id))?.pbPlanId ?? '');
    const own = courses.filter((c) => plan && c.planId === plan);
    return own.length ? own : courses;
  };
  let obstaclesN = 0, dmlN = 0, enObstacles = 0;
  for (const s of syms) {
    const kind = OBSTACLE_KEYS[s.key];
    if (!kind || !s.pts.length) continue;
    if (s.side !== 'own') { if (s.side === 'enemy') enObstacles++; continue; }
    const area = s.pts.length >= 3 && /polygon|area/i.test(s.geo);
    if (!area && s.pts.length < 2) continue;
    obstaclesN++;
    const ob: Obstacle = { id: `ob${obstaclesN}`, kind, state: s.status === '1' ? 'planned' : 'built' };
    // the label the user gave it (the catalogue name would say only what kind it is, which `kind` already says)
    const label = (s.label || '').trim();
    if (label) ob.label = label;
    if (area) ob.ring = s.pts.map(toLonLat);
    else ob.line = s.pts.map(toLonLat);
    for (const c of forCourses(s)) c.obstacles.push({ ...ob });
  }
  for (const s of syms) {
    if (s.side !== 'own' || !BRIDGE_KEYS.has(s.key) || !s.pts.length) continue;
    const label = (s.label || s.name || '').trim();
    if (!DML_WORDS.test(label)) continue;
    dmlN++;
    const d: Demolition = { id: `d${dmlN}`, label: label || `Br ${dmlN}`, at: toLonLat(centroid(s.pts)), state: /reserv/i.test(label) ? 'reserved' : 'planned' };
    for (const c of forCourses(s)) c.demolitions.push({ ...d });
  }
  if (obstaclesN) notes.push(`${obstaclesN} Own obstacle${obstaclesN > 1 ? 's' : ''} on the map timed against the En's ways (minefields by the book's breach time, ditches and wire by the way round).`);
  if (enObstacles) notes.push(`${enObstacles} En obstacle${enObstacles > 1 ? 's' : ''} on the map not read: the wargame times Own obstacles against the En.`);
  if (dmlN) notes.push(`${dmlN} bridge${dmlN > 1 ? 's' : ''} marked for demolition (a bridge symbol labelled Dml, demolish or reserved).`);
  // 2 Dec 2026: bridge classes the planner knows: a bridge symbol (either side) whose label gives its class, then answers
  const bridges: BridgeClass[] = [];
  for (const s of syms) {
    if (!BRIDGE_KEYS.has(s.key) || !s.pts.length) continue;
    const label = (s.label || s.name || '').trim();
    const cls = bridgeClassOf(label);
    if (cls === null) continue;
    bridges.push({ id: `bc${bridges.length + 1}`, label: label || `Br ${bridges.length + 1}`, at: toLonLat(centroid(s.pts)), class: cls, source: 'recce' });
  }
  const recceN = bridges.length;
  for (const a of o.bridgeClasses ?? []) {
    if (!a || !Array.isArray(a.at) || a.at.length !== 2 || !Number.isFinite(a.at[0]) || !Number.isFinite(a.at[1])) continue;
    if (!Number.isFinite(a.class) || a.class < 1 || a.class > 150) continue;
    bridges.push({ id: `bc${bridges.length + 1}`, label: a.label || `Br ${bridges.length + 1}`, at: [a.at[0], a.at[1]], class: a.class, source: 'answer' });
  }
  const supplySyms = syms.filter((s) => s.side === 'own' && SUPPLY_KEYS[s.key] && s.pts.length);
  const medical = syms.filter((s) => s.side === 'own' && s.key === MEDICAL_KEY && s.pts.length);
  let sourced = 0;
  for (const c of courses) {
    const centre = (() => {
      const pts = c.units.map((id) => own.find((u) => u.id === id)?.at).filter((p): p is LonLat => !!p);
      return pts.length ? ([pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] as LonLat) : null;
    })();
    const sup: Supply = {};
    const mine = supplySyms.filter((s) => { const p = String(attrsOf.get(String(s.id))?.pbPlanId ?? ''); return !p || p === c.planId; });
    if (centre && mine.length) {
      const best = Math.min(...mine.map((s) => SUPPLY_KEYS[s.key]));
      const pick = mine.filter((s) => SUPPLY_KEYS[s.key] === best)
        .map((s) => ({ s, at: toLonLat(s.pts.length >= 3 && /polygon|area/i.test(s.geo) ? centroid(s.pts) : s.pts[0]) }))
        .sort((a, b) => metres(a.at, centre) - metres(b.at, centre))[0];
      sup.source = { at: pick.at };
      const label = (pick.s.label || pick.s.name || '').trim();
      if (label) sup.source.label = label;
      sourced++;
    }
    const meds = medical.filter((s) => { const p = String(attrsOf.get(String(s.id))?.pbPlanId ?? ''); return !p || p === c.planId; });
    if (meds.length) {
      sup.medical = meds.map((s) => {
        const label = (s.label || s.name || '').trim();
        const site: Site = { at: toLonLat(s.pts[0]), kind: medicalKind(label) };
        if (label) site.label = label;
        return site;
      });
    }
    if (sup.source || sup.medical) c.supply = sup;
  }
  const inputs = o.inputs ?? [];
  if (sourced) {
    const figures = inputs.some((i) => /^supply\.[^.]+\.(stockT|rateTPerDay)$/.test(i.path));
    notes.push(`The supply source${sourced > 1 ? 's' : ''} on the map ${sourced > 1 ? 'are' : 'is'} read for the supply roads and the lift.` + (figures ? '' : ' Rations and POL come from the book; other classes need supply.<class>.stockT and rateTPerDay in wargame.inputs.'));
  }
  if (medical.length && !inputs.some((i) => i.path === 'casevac.perDay' || i.path === 'casevac.intensity')) {
    notes.push('Medical sites are on the map but no casualty load is given: add casevac.intensity (1 low, 2 moderate, 3 intense) or casevac.perDay to wargame.inputs.');
  }

  // ── Phase 6: fire units and killing areas. A built plan's gun areas and AD fire units go with the unit and weapon it
  //    was built with (pbMeta.arty, pbMeta.ad); killing grounds, killing zones and engagement areas drawn by Own are
  //    killing areas (a built plan's own to its course, one drawn by hand to every course) ──
  const fireCount = gatherFires(syms, attrsOf, courses, forCourses, notes);
  // ── Phase 6: the air avenues: the Ground Guide's IPB air reading (its routes and band of heights) ──
  const airAvenues = gatherAir(syms, input.air, notes, missing);

  // ── gates: each built course's own Check my plan (change B, when given), else the last Check my plan's rows for
  //    the course it was made on ──
  let gates = 0;
  const lastPlanId = String(input.check?.planId ?? input.check?.mapped?.planId ?? '');
  const lastTarget = courses.length ? (courses.find((c) => c.planId && c.planId === lastPlanId) ?? courses[0]) : null;
  const ownCheck = (c: Course): any | null => (c.planId && input.checks?.[c.planId]) || null;
  const checkFor = (c: Course): any | null => ownCheck(c) ?? (c === lastTarget ? input.check ?? null : null);
  if (!input.checks) {
    const rows: Gate[] = gatesFromCheck(input.check);
    if (!rows.length) {
      missing.push({ id: 'gates', text: 'No plan check yet: the gates come from it.', fix: 'Deployment Mgr → Intelligent Deployment → Check my plan.', blocking: false });
    } else if (lastTarget) {
      const target = lastTarget;
      target.gates = rows;
      gates = target.gates.length;
      if (courses.length > 1) {
        notes.push(`The gates are the last plan check's, given to course ${target.id} (${target.label}).`);
        for (const c of courses) if (c !== target) missing.push({ id: `gates-${c.id}`, text: `Course ${c.id} (${c.label}) has no gates: only the last plan check can be read.`, fix: 'Check that plan last to give it its gates.', blocking: false });
      }
    }
  } else {
    const why = (c: Course): string => (c.planId && input.checkWhy?.[c.planId]) || 'its plan check could not be run';
    const own: Course[] = [];
    for (const c of courses) {
      const rows = gatesFromCheck(checkFor(c));
      if (!rows.length) continue;
      c.gates = rows;
      gates += rows.length;
      if (gatesFromCheck(ownCheck(c)).length) own.push(c);
      else notes.push(`Course ${c.id} (${c.label}) takes the last plan check's gates: ${why(c)}.`);
    }
    if (!gates) {
      const whys = [...new Set(courses.filter((c) => c.planId).map(why))];
      missing.push(whys.length
        ? { id: 'gates', text: `No course has gates: ${whys.join('; ')}.`, fix: 'Open Deployment Mgr → Intelligent Deployment once (its doctrine loads there), then Gather again; or run Check my plan there.', blocking: false }
        : { id: 'gates', text: 'No plan check yet: the gates come from it.', fix: 'Deployment Mgr → Intelligent Deployment → Check my plan.', blocking: false });
    } else {
      if (own.length) {
        const who = own.length === courses.length && own.length > 1 ? 'Each course' : own.map((c) => `Course ${c.id}`).join(', ');
        notes.push(`${who} checked on its own symbols (Check my plan with the Intelligent Deployment tab's En, ground and threat as set): its gates and moves are that check's.`);
      }
      for (const c of courses) if (!c.gates.length) missing.push({ id: `gates-${c.id}`, text: `Course ${c.id} (${c.label}) has no gates: ${why(c)}.`, fix: 'Open Deployment Mgr → Intelligent Deployment once (its doctrine loads there), then Gather again; or check that plan last.', blocking: false });
    }
  }

  // ── Own moves: each course's Check my plan what-if (Sup / C Pen moves with their routes): its own check, else the
  //    last check for the course it was made on ──
  //    5 Dec 2026: a move the check times on the En attack timeline (ordered at one event, done by another) goes with
  //    those events (moveEvents), so a move under shelling is timed too; a check without one keeps the race to the place
  let movesN = 0;
  let shelled = 0;
  let evented = 0;
  let shellTimed = 0;
  let noFdl = 0;
  for (const target of courses) {
    const ck = checkFor(target);
    const wi = ck?.whatIf;
    const frame = ck?.frame;
    if (!Array.isArray(wi?.triggers) || !frame?.anchor) continue;
    // with each course checked on its own, a move is one of that course's units (another course's of the same name is not)
    const mine = input.checks ? own.filter((u) => target.units.includes(u.id)) : [];
    const pool = mine.length ? mine : own;
    const timeline: any[] = Array.isArray(wi.timeline) ? wi.timeline : [];
    for (const t of wi.triggers) {
      const pts = Array.isArray(t?.route?.pts) ? t.route.pts : [];
      const ev = moveEvents(t);
      const shell = String(t?.id ?? '').startsWith('shell-');
      if (shell && !ev) { shelled++; continue; } // a move under shelling with no timeline has no En arrival to beat
      if (!pts.length || t.route.blocked) continue;
      const line = pts.map((p: any) => toLonLat(planToWorld(frame, p)));
      if (line.length === 1) line.unshift(line[0]);
      const who = String(t.who ?? '').trim();
      const unit = pool.find((u) => u.label === who) ?? nearestUnit(pool, line[0]);
      if (!unit) continue;
      const to = line[line.length - 1];
      let trigger: Move['trigger'] = { kind: 'decision', needBy: { enAt: to } };
      if (ev) {
        const at = timeline.find((x) => x?.apch === ev.apch)?.at;
        const fdl = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? toLonLat(planToWorld(frame, at)) : null;
        if (!fdl) noFdl++;
        trigger = { kind: 'decision', from: { event: ev.from }, needBy: { event: ev.by, apch: ev.apch, ...(fdl ? { fdl } : {}) } };
        evented++;
        if (shell) shellTimed++;
      }
      movesN++;
      target.moves.push({
        id: `m${movesN}`, unit: unit.id, to, label: `${who || unit.label} to ${String(t.to ?? 'the new posn')}`,
        trigger, route: line, mounted: !!t.route.mounted,
      });
    }
  }
  const raced = movesN - evented;
  if (evented) notes.push(`${evented} Own move${evented > 1 ? 's' : ''} from the plan check's what-if, timed on the routes it found, each ordered at an event of the En attack on its approach and done by another, as the check times it (the readjustment ${EN_EVENT_WORDS.E1} to ${EN_EVENT_WORDS.E2}, the C Pen ${EN_EVENT_WORDS.E3} to ${EN_EVENT_WORDS.E4}); the service times those events on its own clock per approach, run by run${shellTimed ? `; ${shellTimed} of them under shelling (the readjustment's window)` : ''}.`);
  if (noFdl) notes.push(`${noFdl} evented move${noFdl > 1 ? 's' : ''} without where its approach meets Own FDL (a plan check from before 5 Dec 2026): the service times the events at the end of each En way. Check the plan again for the place.`);
  if (raced) notes.push(`${raced} Own move${raced > 1 ? 's' : ''} from the plan check's what-if, timed on the routes it found; each must beat the En on whichever approach reaches the place first (the check gave no events of the En attack for them).`);
  if (shelled) notes.push(`${shelled} move${shelled > 1 ? 's' : ''} under shelling left out: no En arrival to time them against and no En attack timeline in the check.`);

  // ── Phase 9: each course's attack, from its own check, else the last check for the course it was made on ──
  const atkFig = { assyMaxM: o.attack?.assyFromObjMaxM ?? ATTACK_DEFAULTS.assyFromObjMaxM, counterM: o.attack?.counterFromM ?? ATTACK_DEFAULTS.counterFromM };
  const reads = new Map<Course, PhaseRead[]>();
  const symRead = new Set<Course>();
  for (const c of courses) {
    let r = readAttack(c, checkFor(c), syms, attrsOf, own, input.limits, { assyMaxM: atkFig.assyMaxM }, notes);
    // Phase 11: a built crossing plan is an attack across the water
    if (!r.length) r = readCrossing(c, checkFor(c), syms, attrsOf, own, input.limits, notes, missing);
    // Phase 14: a course with no plan check, drawn by hand or built for an attack, read from its symbols alone
    if (!r.length && !checkFor(c)) {
      const ck = symbolsAttack(c, syms, attrsOf, o.attack?.levels ?? LEVEL_DEFAULTS);
      if (ck) {
        r = readAttack(c, ck, syms, attrsOf, own, input.limits, { assyMaxM: atkFig.assyMaxM }, notes, true);
        if (r.length) {
          symRead.add(c);
          notes.push(`Course ${c.id} has no plan check: its attack is read from the symbols alone (each axis with its Obj, FUP and SL drawn), with no gates; the check's rows are not judged. Run Check my plan on it to judge them.`);
        } else notes.push(`Course ${c.id} has no plan check and none of its axes can be read from the symbols (each said above): its attack is not timed.`);
      }
    }
    if (r.length) reads.set(c, r);
  }
  if (reads.size && (o.attack?.assyFromObjMaxM == null || o.attack?.counterFromM == null)) {
    notes.push(`The attack figures were not read from PlanDoctrine.json: its values taken (Assy Area within ${ATTACK_DEFAULTS.assyFromObjMaxM / 1000} km of the Obj, IBB s42 para 1 c p 180; the En's counter-attack force within ${ATTACK_DEFAULTS.counterFromM / 1000} km beyond it).`);
  }
  if (symRead.size && !o.attack?.levels) notes.push("The echelons' strengths were not read from PlanDoctrine.json (enemy.levels): its values taken to size the attack read from the symbols.");
  // ── Phase 10: each course's withdrawal or delay, from its built plan and its own check ──
  const wdrs = new Map<Course, WdrRead>();
  for (const c of courses) {
    if (reads.has(c)) continue;
    const r = readWithdrawal(c, checkFor(c), syms, attrsOf, units, dtgOf, input.limits, o, notes, missing);
    if (r) wdrs.set(c, r);
  }
  // ── Phase 13: the covering troops' battle: a built C Tps plan, or a Div defence's SZ ──
  for (const c of courses) {
    if (reads.has(c) || wdrs.has(c)) continue;
    const r = readCtps(c, syms, attrsOf, units, dtgOf, o, notes, missing);
    if (!r) continue;
    wdrs.set(c, r);
    // a C Tps plan's bodies move by its DLs, fall back by fall back: the plan check reads it as a defence, so its what-if
    // Sup / C Pen moves are not theirs (a Div defence keeps its own: it stays a defence)
    if (!r.divSz && c.moves.length) {
      notes.push(`Course ${c.id}: ${c.moves.length} what-if move${c.moves.length > 1 ? 's' : ''} of the plan check left out (${c.moves.map((m) => m.label).join('; ')}): the C Tps move by their DLs, fall back by fall back.`);
      c.moves = [];
    }
  }
  // ── Phase 12: each course's advance to contact, from its built plan's symbols ──
  const advs = new Map<Course, AdvRead>();
  for (const c of courses) {
    if (reads.has(c) || wdrs.has(c)) continue;
    const r = readAdvance(c, syms, attrsOf, units, unitOfSym, notes, missing);
    if (r) advs.set(c, r);
  }

  // ── En options: the Ground Guide's approaches, else approaches drawn on the map ──
  const enIds = en.map((u) => u.id);
  // Phase 12: on an advance an En posn drawn (a unit read with an outline) holds its ground: the advance meets it where it
  // stands (WargameDoctrine advance.contact: posns and moving En, the user's choice), so it is left out of the moving
  // force of the En options; all of them stay in it only when no other En unit is left to move
  const advMoving = advs.size && !reads.size ? en.filter((u) => !(u.outline && u.outline.length >= 3)).map((u) => u.id) : [];
  const wayForce = advMoving.length && advMoving.length < enIds.length ? advMoving : enIds;
  const options: EnOption[] = [];
  const aas: any[] = Array.isArray(input.apchs?.aas) ? input.apchs.aas : [];
  for (const aa of aas) {
    if (aa?.viable === false || !Array.isArray(aa?.line) || aa.line.length < 2) continue;
    const line = aa.line.map(toLonLat);
    const opt: EnOption = { id: `o${options.length + 1}`, label: `Apch ${aa.id ?? options.length + 1}`, force: wayForce, avenue: { line } };
    const w = widthsAtVertices(line, aa.alongM, aa.widthM);
    if (w) opt.avenue!.widthM = w;
    // where it meets the objective: the Ground Guide's hitAt ([x, y]); its `onto` is a word (frontal, left ...)
    const hit = Array.isArray(aa.hitAt) ? aa.hitAt : aa.onto && typeof aa.onto === 'object' && Number.isFinite(aa.onto.x) ? aa.onto : null;
    if (hit) opt.onto = toLonLat(hit);
    options.push(opt);
  }
  if (!options.length) {
    for (const s of syms) {
      const kind = EN_WAY_KEYS[s.key];
      if (s.side !== 'enemy' || !kind || s.pts.length < 2) continue;
      if (reads.size && s.key === CATK_KEY) continue; // against an Own attack: a counter-attack, read below
      const n = options.length + 1;
      options.push({ id: `o${n}`, label: `${kind}${s.label ? ` ${s.label}` : ''} (drawn)`, force: wayForce, avenue: { line: s.pts.map(toLonLat) } });
    }
    if (options.length) notes.push('En options are the En attack arrows drawn on the map (Main Attk, Sp Attk, Avenue of Apchs ...).');
  }
  if (options.length && wayForce !== enIds) {
    const held = en.filter((u) => !wayForce.includes(u.id)).map((u) => u.label ?? u.id);
    notes.push(`On the advance the En posns drawn (${held.join(', ')}) hold their ground: they are not in the En options' moving force, and the advance meets them where they stand.`);
  }
  // ── Phase 9: the En's counter-attacks against an Own attack: each C Attk arrow drawn, and each En unit not attacked
  //    that waits within attack.counter.fromM beyond the last Obj from the attack's side; each sets off after H by the
  //    books' reaction time for its echelon (the service's reaction row) ──
  let catkN = 0;
  if (reads.size) {
    const all = [...reads.values()].flat();
    const lat0 = all[0].centre[1];
    const F = flatAt(lat0);
    const attacked = (u: ScenarioUnit) => all.some((r) => inRing(F(u.at), r.ring) || (u.outline && u.outline.length >= 3 && inRing(F(r.centre), u.outline.map(F))));
    const free = en.filter((u) => !attacked(u));
    const forces = new Set<string>();
    for (const s of syms) {
      if (s.side !== 'enemy' || s.key !== CATK_KEY || s.pts.length < 2) continue;
      const line = s.pts.map(toLonLat);
      const t = F(line[0]);
      const by = free.map((u) => ({ u, d: Math.hypot(F(u.at).x - t.x, F(u.at).y - t.y) })).sort((a, b) => a.d - b.d)[0]?.u ?? null;
      if (!by && !enIds.length) continue;
      const label = (s.label || '').trim();
      const named = label && !/^c\.?\s*att?a?c?k$|^counter/i.test(label) ? ` ${label}` : '';
      const opt: EnOption = { id: `o${options.length + 1}`, label: `C Attk${named}${by ? ` by ${by.label}` : ''} (drawn)`, force: by ? [by.id] : enIds, avenue: { line }, reaction: { from: 'H' } };
      if (by?.echelon) opt.reaction!.echelon = by.echelon;
      if (by) forces.add(by.id);
      options.push(opt);
      catkN++;
    }
    const last = all.filter((r) => !r.followed);
    for (const u of free) {
      if (forces.has(u.id)) continue;
      const p = F(u.at);
      const fits = last.map((r) => {
        const c = F(r.centre);
        return { r, beyond: (p.x - c.x) * r.dir.x + (p.y - c.y) * r.dir.y > 0, d: distTo(p, r.ring) };
      }).filter((x) => x.beyond && x.d <= atkFig.counterM).sort((a, b) => a.d - b.d)[0];
      if (!fits) continue;
      const opt: EnOption = { id: `o${options.length + 1}`, label: `C Attk by ${u.label} from ${compassWord(F(fits.r.centre), p)}`, force: [u.id], onto: r7(fits.r.centre), reaction: { from: 'H' } };
      if (u.echelon) opt.reaction!.echelon = u.echelon;
      options.push(opt);
      catkN++;
    }
    if (catkN) notes.push(`${catkN} En counter-attack${catkN > 1 ? 's' : ''} read (each C Attk arrow drawn, and each En unit not attacked within ${atkFig.counterM / 1000} km beyond the last Obj): each sets off after H by the books' reaction time for its echelon.`);
    else missing.push({ id: 'catk', text: `No En counter-attack: no C Attk arrow drawn and no En unit within ${atkFig.counterM / 1000} km beyond the last Obj.`, fix: 'Draw the En reserve you expect behind the Obj (a templated symbol is enough), or his C Attk arrow.', blocking: false });
  }
  // ── Phase 10: against a withdrawal the En options follow it: by night from the setting's time (choice 1), by day and
  //    in a delay from H (the En is in contact) ──
  if (wdrs.size) {
    const night = [...wdrs.values()].some((w) => w.kind === 'night');
    const from = night ? (o.wdrFollowUp ?? 'firstLight') : 'H';
    for (const op of options) if (!op.reaction) op.followUp = { from };
    if (options.length) {
      const word = { firstLight: 'at first light after the final abandonment', abandon: 'at the final abandonment', seen: 'when the En first sees the withdrawal (first light at the latest)', H: 'from H (a withdrawal by day or a delay is made in contact)' }[from];
      notes.push(`The En options follow the withdrawal ${word}${night ? ' (wargame.wdrFollowUp)' : ''}, on through the posns to the last.`);
    }
  }
  if (!options.length) missing.push({ id: 'enOptions', text: 'No En options: turn on the Ground Guide, or draw an approach.', blocking: false });
  if (sensorsN && !(o.inputs ?? []).some((i) => i.path.startsWith('detect.meanTimeMin'))) {
    notes.push('No mean time to detect is given: the sight findings give the time in view and no odds (add detect.meanTimeMin to wargame.inputs).');
  }
  // 7 Dec 2026: said only when it is so (it was the else of the test above)
  if (options.length > 1 && !options.some((op) => typeof op.prior === 'number')) {
    notes.push('En option priors are not set: the options count alike until you give them.');
  }

  // ── success: what the Aprc limits say that a test can carry ──
  const success: Success[] = [];
  const delayH = Number(input.limits?.delayH);
  if (Number.isFinite(delayH) && delayH > 0) success.push({ id: 's1', kind: 'delayFor', forH: delayH });
  // Phase 9: an attack's area to be captured by (the Aprc's limitation, a D-time) at the deepest Obj, in hours from H
  // (H is on D Day: the clock's date is H's)
  if (reads.size && input.limits?.by) {
    const byMin = dTimeMin(String(input.limits.by));
    const hm = HHMM.test(o.hLocal ?? '') ? Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5)) : null;
    const deepest = [...reads.values()].flat().filter((r) => !r.followed).sort((a, b) => b.level - a.level)[0];
    if (byMin == null || hm == null) missing.push({ id: 'capturedBy', text: `The Aprc's "captured by" (${String(input.limits.by)}) is not read: ${byMin == null ? 'not a D-time (0600 D+1)' : 'H is not set'}.`, blocking: false });
    else if (byMin <= hm) missing.push({ id: 'capturedBy', text: `The Aprc's "captured by" (${String(input.limits.by)}) is not after H (${o.hLocal} on D Day).`, blocking: false });
    else if (deepest) {
      const byH = Math.round(((byMin - hm) / 60) * 1e4) / 1e4;
      success.push({ id: `s${success.length + 1}`, kind: 'capturedBy', at: deepest.centre.map((v) => Math.round(v * 1e7) / 1e7) as LonLat, byH });
      const hh = Math.floor(byH), mm = Math.round((byH - hh) * 60);
      notes.push(`The Aprc's "captured by ${String(input.limits.by)}" tested at ${deepest.phase.objLabel}: H+${hh}:${String(mm).padStart(2, '0')} (H ${o.hLocal} on D Day).`);
    }
  }
  // Phase 10: all troops clear of a line by a time (the Aprc's Wdr limitation, OoW Vol III p 19 para 17 c): the line drawn
  // on the map with the name given (a phase line, the BL), else the withdrawal's clear line or BL when no name is given
  if (wdrs.size && input.limits?.clearBy) {
    const byMin = dTimeMin(String(input.limits.clearBy));
    const hm = HHMM.test(o.hLocal ?? '') ? Number(o.hLocal.slice(0, 2)) * 60 + Number(o.hLocal.slice(3, 5)) : null;
    const name = String(input.limits.clearLine ?? '').trim();
    const lines = syms.filter((s) => s.side === 'own' && s.pts.length >= 2 && /line/i.test(s.geo));
    const lc = (s: DrawnSymbol) => (s.label || '').trim().toLowerCase();
    const byName = name ? lines.find((s) => lc(s) === name.toLowerCase()) ?? lines.find((s) => lc(s).includes(name.toLowerCase())) ?? null : null;
    const wdrPlans = new Set([...wdrs.keys()].map((c) => c.planId).filter(Boolean));
    const ofWdr = (r: string) => lines.find((s) => s.pbRole === r && wdrPlans.has(String(attrsOf.get(String(s.id))?.pbPlanId ?? '')));
    const line = byName ?? (name ? null : ofWdr('clrLine') ?? ofWdr('bl') ?? null);
    if (byMin == null || hm == null) missing.push({ id: 'clearOfLine', text: `The Aprc's "clear of the line by" (${String(input.limits.clearBy)}) is not read: ${byMin == null ? 'not a D-time (0600 D+1)' : 'H is not set'}.`, blocking: false });
    else if (!line) missing.push({ id: 'clearOfLine', text: name ? `The Aprc's line "${name}" is not on the map.` : 'The Aprc gives a time to be clear of a line but names no line, and the plan has no clear line or BL.', fix: name ? `Draw it (a phase line labelled ${name}), or give the name of a line drawn.` : 'Name the line in the Aprc (Clear of line), or draw it.', blocking: false });
    else {
      const byH = Math.round(((byMin - hm) / 60) * 1e4) / 1e4;
      success.push({ id: `s${success.length + 1}`, kind: 'clearOfLineBy', line: line.pts.map(toLonLat).map(r7), byH });
      notes.push(`The Aprc's "all troops clear of ${name || line.label || 'the line'} by ${String(input.limits.clearBy)}" tested on ${line.label || 'the line'} as drawn: H${byH >= 0 ? '+' : ''}${byH.toFixed(2)} h.`);
    }
  }
  if (!success.length) missing.push({ id: 'success', text: 'No test of the aim yet.', fix: reads.size ? 'Set the Aprc limitations (an area to be captured by, a D-time).' : wdrs.size ? 'Set the Aprc limitations (all troops clear of a line by, a D-time; or a delay in hours).' : 'Set the Aprc limitations (a delay in hours is read now).', blocking: false });

  // ── area: round the units and approaches, with a margin ──
  const pts: LonLat[] = [];
  for (const u of units) { pts.push(u.at); for (const p of u.outline ?? []) pts.push(p); }
  for (const op of options) for (const p of op.avenue?.line ?? []) pts.push(p);
  for (const c of courses) for (const ph of c.attack?.phases ?? []) { if (ph.assy) pts.push(ph.assy); pts.push(...ph.fup, ...ph.axis, ...ph.obj); }
  for (const c of courses) { const x = c.attack?.crossing; if (x) pts.push(...(x.places ?? []), ...(x.bridges ?? []), ...(x.observers ?? [])); }
  for (const w of wdrs.values()) pts.push(...w.pts);
  for (const a of advs.values()) pts.push(...a.pts);
  for (const sc of success) if (sc.line) pts.push(...sc.line);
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

  // phase 13: a Div defence's SZ leaves its course a defence
  const wdrKind = [...wdrs.values()].filter((w) => !w.divSz).map((w) => w.kind);
  const kind: ScenarioKind = o.kind ?? (wdrKind.length ? (wdrKind.every((k) => k === 'delay') ? 'delay' : 'wdr')
    : ['attack', 'crossing'].includes((input.check ?? courses.map(checkFor).find(Boolean))?.task) ? 'attk'
    : symRead.size && !(input.check ?? courses.map(checkFor).find(Boolean)) ? 'attk'
    : advs.size && !reads.size ? 'adv' : 'def');
  const counts: Built['counts'] = { own: own.length, en: en.length, courses: courses.length, options: options.length, gates, ...fireCount, air: airAvenues.length };
  if (reads.size) { counts.phases = [...reads.values()].reduce((a, r) => a + r.length, 0); counts.catk = catkN; }
  // phase 14: the courses whose attack was read from the symbols alone (no plan check)
  if (symRead.size) counts.atkFromSymbols = symRead.size;
  const crossN = courses.filter((c) => c.attack?.crossing).length;
  if (crossN) counts.crossings = crossN;
  if (wdrs.size) { counts.wdrGroups = [...wdrs.values()].reduce((a, w) => a + w.groups, 0); counts.wdrPosns = [...wdrs.values()].reduce((a, w) => a + w.posns, 0); }
  if (advs.size) { counts.advAxes = [...advs.values()].reduce((a, r) => a + r.axes, 0); counts.advEchelons = [...advs.values()].reduce((a, r) => a + r.echelons, 0); }
  // phase 13: the DLs of the covering troops' battles read (0 for a screen)
  const szReads = [...wdrs.values()].filter((w) => w.dls != null);
  if (szReads.length) counts.szDls = szReads.reduce((a, w) => a + (w.dls ?? 0), 0);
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
    conditions: { ground: o.ground, pWet: o.ground === 'odds' ? (o.pWet ?? null) : null, visibility: o.visibility },
    units,
    courses,
    enOptions: options,
    success,
    inputs: (o.inputs ?? []).filter((i) => i && typeof i.path === 'string' && Number.isFinite(i.value)).map((i) => ({ path: i.path, value: i.value, reason: i.reason ?? 'Your figure (wargame.inputs).' })),
  };
  if (airAvenues.length) scenario.air = { avenues: airAvenues };
  if (enSensors.length) scenario.enSensors = enSensors;
  if (bridges.length) {
    // answers far from the area are left out (the service would say each is not near any road bridge)
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const near = (p: LonLat) => p[0] >= Math.min(...xs) - 0.3 && p[0] <= Math.max(...xs) + 0.3 && p[1] >= Math.min(...ys) - 0.3 && p[1] <= Math.max(...ys) + 0.3;
    const sent = bridges.filter((b) => b.source === 'recce' || near(b.at));
    if (sent.length) {
      scenario.bridges = sent;
      const ans = sent.length - recceN;
      notes.push(`Bridge classes sent: ${[recceN ? `${recceN} from bridge symbols labelled with a class (Cl 60)` : '', ans ? `${ans} from your answers` : ''].filter(Boolean).join(', ')}; each taken for the road bridge nearest it.`);
    }
  }
  if (o.ground === 'odds' && (scenario.conditions.pWet == null)) {
    if (o.rainOdds) {
      notes.push("Ground odds: the chance of wet ground is the month's share of wet-ground days at the area's middle, from the bundle's rain grid (set wargame.pWet to give your own).");
    } else {
      const why = o.rainOdds === false ? " The service's bundle carries no rain grid." : '';
      missing.push({ id: 'pWet', text: `Ground "odds" needs the chance of wet ground.${why}`, fix: 'Set wargame.pWet (0 to 1).', blocking: true });
      return { scenario: null, missing, notes, counts };
    }
  }
  return { scenario, missing, notes, counts };
}
