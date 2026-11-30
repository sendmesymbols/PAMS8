// WargameExampleScene.ts -- what an example scenario looks like on the map (pure: no imports but the contract types).
// An example is invented practice data, not the plan on the map, so it is drawn on the Wargame's own overlay layer
// (WargameExampleMap) and never as ordinary symbols: Gather never reads it back and going back to the plan clears it.
// This file turns the scenario into a list of features (units with a 2525D SIDC, the area, the En options' avenues,
// own moves, obstacles, demolitions and OPs); the painter only styles them.

import type { LonLat, Scenario, ScenarioUnit } from './WargameContract';

export type ExampleFeature =
  | { kind: 'area'; ring: LonLat[] }
  | { kind: 'unit'; id: string; side: 'own' | 'en'; at: LonLat; sidc: string; label: string; note: string; outline?: LonLat[] }
  | { kind: 'avenue'; id: string; line: LonLat[]; widthM: number[]; label: string }
  | { kind: 'onto'; id: string; at: LonLat; label: string }
  | { kind: 'move'; id: string; course: string; line: LonLat[]; label: string }
  | { kind: 'obstacle'; id: string; course: string; ring: LonLat[]; label: string; planned: boolean }
  | { kind: 'demolition'; id: string; course: string; at: LonLat; label: string }
  | { kind: 'sensor'; id: string; course: string; at: LonLat; label: string };

const okPt = (p: unknown): p is LonLat =>
  Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0] as number) <= 180 && Math.abs(p[1] as number) <= 90;
const okLine = (l: unknown, min: number): l is LonLat[] => Array.isArray(l) && l.length >= min && l.every(okPt);

/**
 * The 2525D land-unit entity for a unit, from its ORBAT id and label (the example carries no SIDC): recce before
 * armour (an armoured recce Sqn is recce), mortars, anti-tank, mechanised, armour, supply; else infantry, motorised
 * when it rides wheels.
 */
export function unitEntity(u: Pick<ScenarioUnit, 'orbatUnit' | 'label' | 'mover' | 'role'>): string {
  const s = `${u.orbatUnit ?? ''} ${u.label ?? ''}`.toLowerCase();
  if (/recce|recon/.test(s)) return '121300';
  if (/\bmor\b|-mor\b|mortar/.test(s)) return '130800';
  if (/\bfd\b|arty|-gun|\bgun\b|med-regt/.test(s)) return '130300';
  if (/\blat\b|-lat-|\bhat\b|-hat-|atgm|anti-?tank/.test(s)) return '120400';
  if (/mech|\bmib\b|-mib-|\bapc\b|\bifv\b/.test(s)) return '121102';
  if (/armd|armr|\btk\b|-tk\b|tank|\bafv\b|-afv-|\biab\b|-iab\b/.test(s)) return '120500';
  if (/\badm\b|-adm\b|\bsup\b|\bs&t\b|mule|porter/.test(s)) return '163600';
  return u.mover === 'wheeled' ? '121104' : '121100';
}

/**
 * A 20-digit 2525D SIDC for a scenario unit: version 10, friend (3) or hostile (6), land unit (10); status planned (1)
 * for an En unit that is only likely or templated; HQ (2) for the HQ role or an ORBAT id ending in -hq; the echelon as
 * given (2525D's two digits, else none). A SIDC the scenario gives is used as it is.
 */
export function unitSidc(u: ScenarioUnit): string {
  if (typeof u.sidc === 'string' && /^\d{20}$/.test(u.sidc)) return u.sidc;
  const ident = u.side === 'en' ? '6' : '3';
  const status = u.side === 'en' && (u.confidence === 'likely' || u.confidence === 'templated') ? '1' : '0';
  const hq = u.role === 'hq' || /-hq$/.test(u.orbatUnit ?? '') ? '2' : '0';
  const ech = typeof u.echelon === 'string' && /^\d{2}$/.test(u.echelon) ? u.echelon : '00';
  return `100${ident}10${status}${hq}${ech}${unitEntity(u)}0000`;
}

/** The scenario as features to draw, in the order they are painted (area first, units last so they sit on top). */
export function exampleScene(sc: Scenario): ExampleFeature[] {
  const out: ExampleFeature[] = [];
  const courses = Array.isArray(sc.courses) ? sc.courses : [];
  const units = Array.isArray(sc.units) ? sc.units : [];
  const byId = new Map(units.map((u) => [u.id, u] as const));

  if (okLine(sc.area?.ring, 3)) out.push({ kind: 'area', ring: sc.area.ring });

  for (const o of Array.isArray(sc.enOptions) ? sc.enOptions : []) {
    const line = (o as any).avenue?.line;
    const pct = typeof o.prior === 'number' && Number.isFinite(o.prior) ? ` (${Math.round(o.prior * 100)} %)` : '';
    if (okLine(line, 2)) {
      const w = (o as any).avenue?.widthM;
      out.push({ kind: 'avenue', id: o.id, line, widthM: Array.isArray(w) ? w.filter((x: unknown) => Number.isFinite(x)) : [], label: `En ${o.id}: ${o.label}${pct}` });
    }
    const onto = (o as any).onto;
    if (okPt(onto)) out.push({ kind: 'onto', id: o.id, at: onto, label: `${o.id} onto` });
  }

  for (const c of courses) {
    for (const ob of c.obstacles ?? []) {
      if (okLine(ob.ring, 3)) out.push({ kind: 'obstacle', id: ob.id, course: c.id, ring: ob.ring, planned: ob.state === 'planned', label: `${c.id}: ${ob.kind}${ob.state === 'planned' ? ' (planned)' : ''}` });
    }
    for (const m of c.moves ?? []) {
      const from = byId.get(m.unit)?.at;
      const line = okLine(m.route, 2) ? m.route : okPt(from) && okPt(m.to) ? [from, m.to] : null;
      if (line) out.push({ kind: 'move', id: m.id, course: c.id, line, label: `${c.id}: ${m.label}` });
    }
    for (const d of c.demolitions ?? []) {
      if (okPt(d.at)) out.push({ kind: 'demolition', id: d.id, course: c.id, at: d.at, label: `${c.id}: ${d.label}` });
    }
    for (const s of c.sensors ?? []) {
      if (okPt(s.at)) out.push({ kind: 'sensor', id: s.id, course: c.id, at: s.at, label: `${c.id}: ${String(s.kind).toUpperCase()}` });
    }
  }

  // the courses each own unit belongs to: a unit in every course needs no note, one in some is marked with them
  const own = courses.length;
  for (const u of units) {
    if (!okPt(u.at)) continue;
    const inC = courses.filter((c) => Array.isArray(c.units) && c.units.includes(u.id)).map((c) => c.id);
    let note = '';
    if (u.side === 'own' && own > 1 && inC.length && inC.length < own) note = `Course ${inC.join(', ')}`;
    else if (u.side === 'en' && u.confidence) note = u.confidence + (typeof u.seenAtH === 'number' ? `, seen H${u.seenAtH >= 0 ? '+' : ''}${u.seenAtH}` : '');
    out.push({ kind: 'unit', id: u.id, side: u.side, at: u.at, sidc: unitSidc(u), label: u.label, note, ...(okLine(u.outline, 3) ? { outline: u.outline } : {}) });
  }
  return out;
}

/** The extent of the features [xmin, ymin, xmax, ymax] in lon / lat, or null when there is none. */
export function sceneExtent(f: ExampleFeature[]): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (p: LonLat) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  for (const x of f) {
    if (x.kind === 'area' || x.kind === 'obstacle') x.ring.forEach(add);
    else if (x.kind === 'avenue' || x.kind === 'move') x.line.forEach(add);
    else add(x.at);
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
}
