// make-examples.mjs -- writes the Wargame's example scenarios as real plans (MS/Data/Wargame/Examples/).
//   node tools/wargame-test/make-examples.mjs
//
// Each example is a plan file the board places on the map as ordinary symbols (exN.plan.json, a Plan document as Save
// Plan writes it) and the scenario the service plays (exN.json), built from that same plan by the board's own code:
//   - invented examples at real places: each course is a doctrinal plan from the Intelligent Deployment tab's solver
//     (PlanSolve.solveRecipe on a recipe, Bn HQ / objective on the place, facing the En) with its own pbPlanId; the En
//     is drawn as hostile unit symbols, posns and Main Attk / Sp Attk / C Attk arrows on his ways in;
//   - the user's own plans (MS/Data/Deployments/Plans/Own, the 12 Bde fixture) as they were drawn.
// The scenario is WargameScenario.buildScenario on the plan's records, each course gated by its own Check my plan
// (PlanCheck.checkPlan on that course's symbols and the En's: geometry only, no terrain, so ground rows are not
// checked). What only the example knows rides on top: the En options' priors, the clock, the tests of the aim.

import { register } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

register('../movement-test/hooks.mjs', import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const mod = (p) => import(pathToFileURL(resolve(repo, p)).href);
const S = await mod('MS/Engines/DeploymentBuilder/PlanSolve.ts');
const K = await mod('MS/Engines/DeploymentBuilder/PlanCheck.ts');
const T = await mod('MS/Engines/DeploymentBuilder/PlanTanks.ts');
const D = await mod('MS/Engines/DeploymentBuilder/PlanDelay.ts');
const W = await mod('MS/Engines/Wargame/WargameScenario.ts');
const A = await mod('MS/Engines/GroundGuide/GroundGuideIpbCorridors.ts');
const PlanMod = await mod('MS/Engines/ImportExport/Plan.ts');
const Plan = PlanMod.default ?? PlanMod.Plan;

const json = (p) => JSON.parse(readFileSync(resolve(repo, p), 'utf8').replace(/^﻿/, ''));
const OUT = 'MS/Data/Wargame/Examples';
const doc = { plan: json('MS/Data/PlanDoctrine.json'), ocoka: json('MS/Data/OcokaDoctrine.json') };
const ctx = { doc, symbols: json('MS/Data/Symbols.json') };
const recipe = (id) => json(`MS/Data/Deployments/Recipes/${id}.json`);
const r6 = (v) => Math.round(v * 1e6) / 1e6;
/** Labels at the Intelligent Deployment tab's size (Settings planBuilder.labelSize). */
const LABEL_PT = json('MS/Data/Settings.json').planBuilder?.labelSize ?? 7;

// ── placing plan metres on the ground: x across (right), y toward the En; the pivot lands on `at`, facing `brg` ──
function placer(at, brgDeg, pivot) {
  const t = (brgDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const kx = 111320 * Math.cos((at[1] * Math.PI) / 180), ky = 110574;
  return (p) => {
    const x = p.x - pivot.x, y = p.y - pivot.y;
    const east = x * c + y * s, north = -x * s + y * c;
    return { x: r6(at[0] + east / kx), y: r6(at[1] + north / ky) };
  };
}
const R = 6378137;
/** toPlanDocument's points are degrees round 0,0 (Web Mercator metres there are ground metres): back to plan metres. */
const rawToM = (p) => ({ x: (p.x * Math.PI * R) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (p.y * Math.PI) / 360)) });

/** Every point object inside a symbol's draw essentials (the Deployment Mgr moves the same ones). */
function pointRefs(de) {
  const out = [];
  const add = (p) => { if (p && p.x != null && p.y != null) out.push(p); };
  add(de.GEOM); add(de.OPTIONS?.GEOM);
  if (Array.isArray(de.CTRL_PTS)) de.CTRL_PTS.forEach(add);
  if (de.BASE_LN_PTS) { add(de.BASE_LN_PTS.startPt); add(de.BASE_LN_PTS.midPt); add(de.BASE_LN_PTS.endPt); }
  return [...new Set(out)];
}

/** A Plan document's symbols laid on the ground, each given its PB (role, recipe, plan id, meta, course name). */
function placeDoc(planDoc, move, pb, prefix = '') {
  for (const o of planDoc.poObj.plnOrdrOverlay) for (const sym of o.plnOrdrSymbolSet) {
    const de = JSON.parse(sym.drawEss);
    for (const ref of pointRefs(de)) { const q = move(rawToM(ref)); ref.x = q.x; ref.y = q.y; }
    const id = sym.plnOrdrSymbolPK.plnOrdrSymbolId;
    const p = pb(id, de);
    if (p) de.PB = p;
    sym.drawEss = JSON.stringify(de);
    // ids unique across the courses laid on the same ground (every course has its pb-fwdL-1)
    if (prefix) sym.plnOrdrSymbolPK.plnOrdrSymbolId = `${prefix}-${id}`;
  }
  return planDoc;
}

// ── the En, in plan metres of the course frame (y toward him) ──
const ENTITY = { armd: '120500', mech: '121102', inf: '121100', recce: '121300', at: '120400' };
function enUnit(label, kind, ech, at, conf, orbatUnit) {
  return { item: { id: `en-${label.replace(/\W+/g, '-').toLowerCase()}`, role: 'en', key: `10${ENTITY[kind]}`, geo: 'FPoint', name: label, label, echelon: ech, hostile: true, pts: [at] }, conf, orbatUnit };
}
function enPosn(label, c, w, h, conf) {
  const pts = S.BP_SHAPE.map(([u, v]) => ({ x: c.x + u * w, y: c.y - v * h })); // his rear away from us: mirrored
  return { item: { id: `en-bp-${label.replace(/\W+/g, '-').toLowerCase()}`, role: 'en', key: '25151200', geo: 'Area', name: 'Battle Posn', label, echelon: '15', hostile: true, pts, drawType: 1, extra: { FACE_GAP: 5 } }, conf };
}
/** An arrow on a way in: its centre line from tail to head, its width at the tail (BASE_LN_PTS), its head in proportion. */
function enArrow(label, kind, line, widthM, conf) {
  const key = kind === 'main' ? '25151403' : kind === 'catk' ? '25340600' : '25151404';
  const geo = key === '25151404' ? 'Line' : 'Area';
  const p0 = line[0], p1 = line[1];
  const dl = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  const nx = -(p1.y - p0.y) / dl, ny = (p1.x - p0.x) / dl, half = widthM / 2;
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  const tail = line.length === 2 ? half / total : half / (total * (1 + 1 / 2.4));
  return {
    item: { id: `en-ax-${label.replace(/\W+/g, '-').toLowerCase()}`, role: 'en', key, geo, name: kind, label, hostile: true, pts: line,
      base: { start: { x: p0.x + nx * half, y: p0.y + ny * half }, mid: p0, end: { x: p0.x - nx * half, y: p0.y - ny * half } },
      extra: { TAIL_FACTOR: Number(tail.toFixed(5)), HEAD_RATIO: Number(A.arrowHeadFrac(tail).toFixed(4)) } },
    conf, way: true,
  };
}
const P = (x, y) => ({ x, y });

// ── the examples ──
const EX = [
  {
    id: 'ex1-bn-def-plains', kind: 'def', at: [74.67042, 32.36], brg: 90,
    name: 'Example 1: Bn defence, two up or three up (plains, Sialkot sector)',
    about: 'Std Inf Bn with a Tk Sqn astride the Phillora road: two up two back (IBB Annex U App 6) against three up. An Armd Regt and a MIB come from the east, an Inf Bn feints from the north-east.',
    courses: [
      { label: 'Two up, two back, Tk Sqn', r: () => T.withDefTanks(recipe('bn-def-two-up'), doc, 1) },
      { label: 'Three up, Tk Sqn', r: () => T.withDefTanks(recipe('bn-def-three-up'), doc, 1) },
    ],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('Armd Regt', 'armd', '16', P(-1800, 8200), 'templated', 'en-armd-regt'),
      enUnit('MIB', 'mech', '16', P(1800, 8000), 'likely', 'en-mech-inf-bn'),
      enUnit('Inf Bn', 'inf', '16', P(2600, 5600), 'confirmed', 'en-inf-bn'),
      enArrow('Main', 'main', [P(-1800, 7600), P(-1500, 5200), P(-600, 2700)], 1500),
      enArrow('Sp', 'sp', [P(2600, 5200), P(1800, 3800), P(1000, 2700)], 500),
    ],
    priors: [0.65, 0.35],
    clock: { hLocal: '05:30', dDay: '2026-12-15' },
  },
  {
    id: 'ex2-bn-attk-flanks', kind: 'attk', at: [73.93343, 32.8], brg: 83, pivotRole: 'objTgt',
    name: 'Example 2: Bn attack by night, left flank, right flank or frontal (east of Kharian)',
    about: 'Std Inf Bn attacks an En Coy posn with a Coy in depth and an AFV Sqn for the counter-attack: left flank, right flank and frontal (ranked last), each with FUP, SL, BOF, LOE and Coy arrows as the solver lays them.',
    courses: [
      { label: 'Left flank', r: () => recipe('bn-attk-left-flank') },
      { label: 'Right flank', r: () => recipe('bn-attk-right-flank') },
      { label: 'Frontal', r: () => recipe('bn-attk-frontal') },
    ],
    own: 'inf-coy-std-rifle',
    en: [
      enPosn('En Coy (Obj)', P(0, 1500), 1000, 500, 'confirmed'),
      enUnit('Coy on Obj', 'inf', '15', P(0, 1500), 'confirmed', 'en-inf-coy'),
      enPosn('En Depth Coy', P(300, 3000), 900, 500, 'likely'),
      enUnit('Depth Coy', 'inf', '15', P(300, 3000), 'likely', 'en-inf-coy'),
      enUnit('AFV Sqn (C attk)', 'armd', '15', P(1800, 5200), 'templated', 'en-armd-regt-afv-sqn'),
      enArrow('C attk', 'catk', [P(1800, 4900), P(1500, 3600), P(300, 1900)], 600),
    ],
    priors: [1],
    clock: { hLocal: '02:00', dDay: '2027-02-10' },
  },
  {
    id: 'ex3-canal-def', kind: 'def', at: [74.43625, 31.52], brg: 92,
    name: 'Example 3: Bn defence on a canal (east of Lahore)',
    about: 'Bn on the home bank of a canal: three Coys up on the bank (IBB Annex V / App 8) against the canal layout with depth. An Inf Bn crosses in the gap, an Armd Regt waits for the bridgehead.',
    courses: [
      { label: 'Three up on the bank (Annex V)', r: () => recipe('bn-def-canal-three-up') },
      { label: 'Canal defence with depth', r: () => recipe('bn-def-canal') },
    ],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('Inf Bn (crossing)', 'inf', '16', P(400, 5200), 'confirmed', 'en-inf-bn'),
      enUnit('Armd Regt', 'armd', '16', P(-1600, 8200), 'templated', 'en-armd-regt'),
      enArrow('Crossing', 'main', [P(400, 4800), P(300, 3200), P(0, 1500)], 1000),
      enArrow('Armr', 'sp', [P(-1600, 7600), P(-1300, 5000), P(-900, 2400)], 1500),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '04:45', dDay: '2027-03-05' },
  },
  {
    id: 'ex4-desert-delay', kind: 'delay', at: [72.76799, 29.1], brg: 87,
    name: 'Example 4: Bn delay in the desert, successive or alternate positions (Cholistan)',
    about: 'Bn delay on the desert axis (MIB s28, OoW Vol III): successive against alternate delay positions, 12 h to win in front of an IAB.',
    courses: [
      { label: 'Successive DPs', r: () => recipe('bn-delay') },
      { label: 'Alternate DPs', r: () => D.withDelayTechnique(recipe('bn-delay'), 'alternate') },
    ],
    own: 'inf-coy-mib-rifle',
    en: [
      enUnit('Recce Sqn', 'recce', '15', P(0, 9000), 'likely', 'en-indep-recce-sqn'),
      enUnit('IAB lead', 'armd', '18', P(0, 14000), 'templated', 'en-iab'),
      enArrow('Main axis', 'main', [P(0, 13000), P(300, 9000), P(0, 5000)], 3000),
      enArrow('Flank', 'sp', [P(3500, 12000), P(4000, 8000), P(2500, 4500)], 1500),
    ],
    priors: [0.7, 0.3],
    clock: { hLocal: '06:00', dDay: '2026-12-01' },
    success: [{ id: 's1', kind: 'delayFor', forH: 12 }],
  },
  {
    id: 'ex5-mountain-def', kind: 'def', at: [73.86629, 33.56], brg: 76,
    name: 'Example 5: Mountain Bn defence, ridge or valley (north of Kotli)',
    about: 'Mtn Bn defence (MW s12): on the ridge against astride the valley. An Inf Bn comes up the valley and over the spur, a Ghatak Pl infiltrates.',
    courses: [
      { label: 'On the ridge', r: () => recipe('bn-def-mtn-ridge') },
      { label: 'Astride the valley', r: () => recipe('bn-def-mtn-valley') },
    ],
    own: 'inf-coy-mtn-rifle',
    en: [
      enUnit('Inf Bn', 'inf', '16', P(0, 5600), 'likely', 'en-inf-bn'),
      enUnit('Ghatak Pl', 'inf', '14', P(1800, 3600), 'confirmed', 'en-inf-ghatak-pl'),
      enArrow('Valley', 'main', [P(0, 5200), P(-300, 3600), P(-200, 2200)], 1000),
      enArrow('Spur', 'sp', [P(900, 5200), P(1500, 3800), P(1100, 2300)], 500),
      enArrow('Infiltration', 'sp', [P(1800, 3300), P(2400, 1500), P(1600, -500)], 300),
    ],
    priors: [0.5, 0.3, 0.2],
    clock: { hLocal: '05:00', dDay: '2027-01-20' },
  },
];

// the user's own plans, as drawn (one course each)
const OWN_PLANS = [
  { id: 'ex6-own-bn-def', file: 'MS/Data/Deployments/Plans/Own/Bn Def.json', kind: 'def', name: 'Plan 6: Bn Def, as drawn (Sialkot sector)', about: 'Your Bn Def template: four Battle Posns facing an En Bn attack drawn with its FUP, SL, phase lines and Sp Attk arrows.' },
  { id: 'ex7-own-bn-attk', file: 'MS/Data/Deployments/Plans/Own/Bn Attk.json', kind: 'attk', name: 'Plan 7: Bn Attk, as drawn (Sialkot sector)', about: 'Your Bn Attk template: FUP, SL, phase lines, Sp Attk arrows and BOF onto four En Battle Posns.' },
  { id: 'ex8-own-bde-def', file: 'MS/Data/Deployments/Plans/Own/Bde Def.json', kind: 'def', name: 'Plan 8: Bde Def, as drawn, En Div added', about: 'Your Bde Def template (eight Battle Posns, C Pen posns, reserve, guns, boundaries) facing an En Inf Div added for the wargame: two Inf Bdes up, the main effort on the left (a judgement), an Armd Regt behind. Your template file is not changed.', en: enDiv, priors: [0.5, 0.3, 0.2] },
  { id: 'ex9-own-bde-attk', file: 'MS/Data/Deployments/Plans/Own/Bde Attk.json', kind: 'attk', name: 'Plan 9: Bde Attk, as drawn (Sialkot sector)', about: 'Your Bde Attk template: two Bns on Sp Attk arrows with FUP, SL, phase lines and BOFs onto five En Battle Posns.' },
  { id: 'ex10-own-12-bde-def', file: 'tools/planbuilder-test/fixtures/Bde Def 12 Bde.json', kind: 'def', name: 'Plan 10: 12 Bde Def on the DCB, as drawn, En Div added', about: '12 Bde on the ditch cum bund (posns, minefields, arcs of fire, guns, reserve) facing an En Inf Div added for the wargame: two Inf Bdes up, the main effort on the left (a judgement), an Armd Regt behind.', en: enDiv, priors: [0.5, 0.3, 0.2] },
  { id: 'ex11-own-div-def', file: 'MS/Data/Deployments/Plans/Own/Div Def.json', kind: 'def', name: 'Plan 11: Div Def, as drawn, En Corps added', about: 'Your Div Def template (Bdes on the DCB, strong points, minefields, arcs of fire, reserves, guns, Div Adm Area, lines of denial) facing an En Corps added for the wargame: two Inf Divs up, an IAB and an Armd Div behind. Needs the service\'s max_area_km2 at 10000 or more (the area is about 6,000 km2).', en: enCorps, priors: [0.5, 0.3, 0.2] },
];

const OPTS = (e) => ({
  name: e.name, kind: e.kind, dataset: { bundle: 'pk', orbat: 'pk', doctrine: 'pams' },
  hLocal: e.clock?.hLocal ?? '05:30', dDay: e.clock?.dDay, utcOffsetH: 5, fromH: e.kind === 'delay' ? -6 : -8, toH: e.kind === 'def' ? 24 : 30,
  ground: 'dry', pWet: null, visibility: 'odds', areaMarginM: 3000,
  // a plan with no D Day is read in November (the month the examples were first written), never today's month: the
  // same script writes the same files whenever it runs
  todayMonth: 11,
});

function overlaysOf(planDoc) { return planDoc.poObj.plnOrdrOverlay; }

function buildInvented(e) {
  const planDocs = [];
  const recs = []; // { record, course }
  const courseNames = {};
  let pivotAt = null;
  e.courses.forEach((c, k) => {
    const rec = c.r();
    const res = S.solveRecipe(rec, ctx, { detail: 'coy', alternates: 'visible' });
    const planId = `${e.id}-${'ABCDEFG'[k]}`;
    courseNames[planId] = c.label;
    const pivotItem = res.items.find((i) => i.role === (e.pivotRole ?? 'hq')) ?? res.items.find((i) => i.id === res.pivotId);
    const pivot = pivotItem.pts[0];
    // the first course decides where the pivot (Bn HQ, or the objective) is; every course is laid round the same ground
    pivotAt ??= pivot;
    const move = placer(e.at, e.brg, pivot);
    const out = S.toPlanDocument(res, Plan.createSymbol, Plan.createOverlay, 1000 + k, { labelSize: LABEL_PT });
    for (const o of overlaysOf(out.doc)) o.plnOrdrOverlayName = `${'ABCDEFG'[k]}: ${o.plnOrdrOverlayName ?? c.label}`;
    placeDoc(out.doc, move, (id) => {
      const role = out.roles[id];
      if (!role) return null;
      const item = res.items.find((i) => i.id === id);
      const meta = { ...(rec.defTanks ? { defTanks: rec.defTanks } : {}) };
      // a rifle Coy symbol of the plan names its ORBAT unit (the service counts its strength)
      if (item && item.geo === 'FPoint' && item.key === '10121100' && item.echelon === '15') meta.orbatUnit = e.own;
      return { role, recipe: rec.id, planId, name: c.label, meta: Object.keys(meta).length ? meta : null };
    }, planId);
    planDocs.push(out.doc);
    for (const r of K.recordsFromPlanDoc(out.doc)) {
      const pb = r.drawEss.PB;
      recs.push({ course: planId, record: { id: r.id, drawEss: r.drawEss, attrs: pb ? { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name } : {} } });
    }
  });
  // the En, in the first course's frame
  const en = drawEn(e.en, placer(e.at, e.brg, pivotAt), `${e.id}-en`);
  recs.push(...en.recs);
  // one Plan document holding every course and the En (each course its own overlays)
  const whole = { ...planDocs[0], poObj: { ...planDocs[0].poObj, plnOrdrOverlay: [...planDocs.flatMap(overlaysOf), ...overlaysOf(en.doc)] } };
  return { planDoc: whole, recs, courseNames };
}

/** The En as a Plan document (its own overlay "En") laid by `move`, and his records (course null). */
function drawEn(list, move, prefix) {
  const enOut = S.toPlanDocument({ items: list.map((x) => x.item), recipe: { name: 'En' }, pivotId: null }, Plan.createSymbol, Plan.createOverlay, 1099, { labelSize: LABEL_PT });
  for (const o of overlaysOf(enOut.doc)) o.plnOrdrOverlayName = 'En';
  placeDoc(enOut.doc, move, (id, de) => {
    const x = list.find((y) => y.item.id === id);
    if (!x) return null;
    // likely / templated: drawn with the planned (dashed) status, as Gather reads him (status 1 = templated)
    if (x.conf && x.conf !== 'confirmed') de.SIDC = de.SIDC.slice(0, 6) + '1' + de.SIDC.slice(7);
    return x.orbatUnit ? { role: 'en', meta: { orbatUnit: x.orbatUnit } } : null;
  }, prefix);
  const recs = K.recordsFromPlanDoc(enOut.doc).map((r) => {
    const pb = r.drawEss.PB;
    return { course: null, record: { id: r.id, drawEss: r.drawEss, attrs: pb?.meta ? { pbRole: 'en', pbMeta: pb.meta } : {} } };
  });
  return { doc: enOut.doc, recs };
}

/**
 * Where a drawn defence faces and where its forward edge is, read from its own posns by Check my plan (PlanCheck
 * kinds): facing from the middle of the posns behind (depth, C Pen, reserve) to the middle of the forward ones (Check
 * my plan's own frame when it has nothing behind); the forward edge the forward posns' furthest point that way; the
 * frontage their spread across it. In lon / lat and metres.
 */
function frontOf(recs) {
  const rep = K.checkPlan(recs, doc, {});
  const R0 = 6378137;
  const ll = (p) => [(p.x / R0) * (180 / Math.PI), (2 * Math.atan(Math.exp(p.y / R0)) - Math.PI / 2) * (180 / Math.PI)];
  const cen = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
  const posns = rep.posns.filter((q) => q.poly?.length >= 3 && !q.planned);
  const fwd = posns.filter((q) => q.kind === 'fwd');
  const back = posns.filter((q) => q.kind !== 'fwd' && q.kind !== 'dummy');
  if (!fwd.length) throw new Error('no forward posns read');
  const cf = cen(fwd.map((q) => cen(q.poly)));
  // the way from the posns behind to the forward ones (Check my plan's own frame when nothing is behind)
  let brg;
  if (back.length) {
    const cb = cen(back.map((q) => cen(q.poly)));
    brg = (Math.atan2(cf.x - cb.x, cf.y - cb.y) * 180) / Math.PI;
  } else brg = (rep.frame.bearing * 180) / Math.PI;
  // with three or more forward posns, the front is square to the line they make (their main axis), on that side
  const cs = fwd.map((q) => cen(q.poly));
  if (cs.length >= 3) {
    let sxx = 0, syy = 0, sxy = 0;
    for (const c of cs) { const dx = c.x - cf.x, dy = c.y - cf.y; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy); // the line's direction (from east, anticlockwise)
    let nb = 90 - (ang * 180) / Math.PI + 90;          // its normal as a bearing
    const diff = (((nb - brg) % 360) + 540) % 360 - 180;
    if (Math.abs(diff) > 90) nb += 180;
    brg = nb;
  }
  brg = ((brg % 360) + 360) % 360;
  const at = ll(cf);
  const k = 1 / Math.cos((at[1] * Math.PI) / 180); // Mercator units per ground metre here
  const t = (brg * Math.PI) / 180, ux = Math.sin(t), uy = Math.cos(t);
  let yF = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const q of fwd) for (const p of q.poly) {
    const dx = (p.x - cf.x) / k, dy = (p.y - cf.y) / k;
    yF = Math.max(yF, dx * ux + dy * uy);
    const x = dx * uy - dy * ux;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
  }
  return { at, brg, yF, x0, x1, planEch: rep.planEch, fwd: fwd.map((q) => q.label) };
}

function buildOwnPlan(p) {
  const planDoc = json(p.file);
  // the plan's own symbols (hostile ones included: what the user drew stays as drawn)
  const recs = K.recordsFromPlanDoc(planDoc).map((r) => ({ course: 'own', record: { id: r.id, drawEss: r.drawEss, attrs: {} } }));
  if (!p.en) return { planDoc, recs, courseNames: {} };
  // a template drawn without the En: he is added in the example's copy only, in front of the plan's forward posns
  const f = frontOf(recs.map((x) => x.record));
  console.log(`  ${p.id}: front faces ${f.brg.toFixed(0)}°, forward edge ${Math.round(f.yF)} m, frontage ${Math.round(f.x1 - f.x0)} m (${f.fwd.join(', ')})`);
  const en = drawEn(p.en(f), placer(f.at, f.brg, P(0, 0)), `${p.id}-en`);
  const whole = { ...planDoc, poObj: { ...planDoc.poObj, plnOrdrOverlay: [...overlaysOf(planDoc), ...overlaysOf(en.doc)] } };
  return { planDoc: whole, recs: [...recs, ...en.recs], courseNames: {} };
}

/**
 * The En one level up (PlanDoctrine enemy.defaultUp; Pakistan's defence against an Indian attack), drawn on the plan's
 * front: his leading formations side by side on the corridors of the level below his (IPB pp 7, 12: enemy.corridorM),
 * the main effort on the left forward posn (a judgement of the example, said so), his second echelon / reserve behind.
 */
function enDiv(f) {
  const w = (ech) => Number(doc.plan.enemy?.corridorM?.[ech] ?? 1500);
  const xl = f.x0 * 0.5, xr = f.x1 * 0.5, y = f.yF;
  return [
    enUnit('Inf Bde (L)', 'inf', '18', P(xl, y + 6500), 'likely', 'en-rapid-inf-bde'),
    enUnit('Inf Bde (R)', 'inf', '18', P(xr, y + 6500), 'likely', 'en-rapid-inf-bde'),
    enUnit('Armd Regt', 'armd', '16', P(0, y + 9500), 'templated', 'en-armd-regt'),
    enUnit('Inf Div', 'inf', '21', P(0, y + 13000), 'templated', 'en-inf-div'),
    enArrow('Main', 'main', [P(xl, y + 6000), P(xl * 0.9, y + 3500), P(f.x0 * 0.35, y + 600)], w('18')),
    enArrow('Sp', 'sp', [P(xr, y + 6000), P(xr * 0.9, y + 3500), P(f.x1 * 0.35, y + 600)], w('16')),
    enArrow('Armr', 'sp', [P(0, y + 9000), P(f.x0 * 0.15, y + 5000), P(f.x0 * 0.25, y + 1500)], w('16')),
  ];
}
function enCorps(f) {
  const w = (ech) => Number(doc.plan.enemy?.corridorM?.[ech] ?? 3000);
  const xl = f.x0 * 0.5, xr = f.x1 * 0.5, y = f.yF;
  return [
    enUnit('Inf Div (L)', 'inf', '21', P(xl, y + 9000), 'likely', 'en-inf-div'),
    enUnit('Inf Div (R)', 'inf', '21', P(xr, y + 9000), 'likely', 'en-inf-div'),
    enUnit('IAB', 'armd', '18', P(0, y + 12000), 'templated', 'en-iab'),
    enUnit('Armd Div', 'armd', '21', P(0, y + 17000), 'templated', 'en-armd-div'),
    enArrow('Main', 'main', [P(xl, y + 8500), P(xl * 0.9, y + 5000), P(f.x0 * 0.35, y + 800)], w('21')),
    enArrow('Sp', 'sp', [P(xr, y + 8500), P(xr * 0.9, y + 5000), P(f.x1 * 0.35, y + 800)], w('18')),
    enArrow('IAB', 'sp', [P(0, y + 11500), P(f.x0 * 0.15, y + 6000), P(f.x0 * 0.2, y + 1500)], w('18')),
  ];
}

function scenarioOf(e, built) {
  const all = built.recs.map((x) => x.record);
  const enRecs = built.recs.filter((x) => !x.course).map((x) => x.record);
  const b = W.buildScenario({ records: all, check: null, apchs: null, limits: e.success?.find((s) => s.kind === 'delayFor') ? { delayH: e.success.find((s) => s.kind === 'delayFor').forH } : null, options: OPTS(e) });
  if (!b.scenario) throw new Error(`${e.id}: ${b.missing.filter((m) => m.blocking).map((m) => m.text).join('; ')}`);
  const sc = b.scenario;
  // each course gated by its own Check my plan: the course's symbols and the En's
  for (const c of sc.courses) {
    const own = c.planId ? built.recs.filter((x) => x.course === c.planId).map((x) => x.record) : all.filter((r) => !enRecs.includes(r));
    const rep = K.checkPlan([...own, ...enRecs], doc, {});
    c.gates = W.gatesFromCheck(rep);
    if (c.planId && built.courseNames[c.planId]) c.label = built.courseNames[c.planId];
  }
  // what only the example knows: the En options' priors, the tests of the aim
  if (e.priors) sc.enOptions.forEach((o, i) => { if (e.priors[i] != null) o.prior = e.priors[i]; });
  if (e.success) sc.success = e.success;
  return { sc, notes: b.notes, missing: b.missing };
}

const index = [];
for (const e of [...EX, ...OWN_PLANS]) {
  const built = e.file ? buildOwnPlan(e) : buildInvented(e);
  const { sc, notes, missing } = scenarioOf(e, built);
  writeFileSync(resolve(repo, OUT, `${e.id}.plan.json`), JSON.stringify(built.planDoc));
  writeFileSync(resolve(repo, OUT, `${e.id}.json`), JSON.stringify(sc, null, 1) + '\n');
  const g = sc.courses.flatMap((c) => c.gates);
  const tally = ['pass', 'warn', 'fail', 'unchecked'].map((st) => `${g.filter((x) => x.st === st).length} ${st}`).join(', ');
  index.push({ id: e.id, file: `${e.id}.json`, plan: `${e.id}.plan.json`, name: e.name, kind: e.kind, courses: sc.courses.length, about: e.about });
  console.log(`${e.id}: ${sc.units.filter((u) => u.side === 'own').length} own, ${sc.units.filter((u) => u.side === 'en').length} en, ${sc.courses.length} courses, ${sc.enOptions.length} options; gates ${tally}`);
  for (const n of notes) console.log(`    note: ${n}`);
  for (const m of missing) console.log(`    gap: ${m.text}`);
}
writeFileSync(resolve(repo, OUT, 'index.json'), JSON.stringify({
  format: 'pams8-wargame-examples', version: 2,
  note: 'Example scenarios (contract 1) as real plans: each has a plan file placed on the map as ordinary symbols and the scenario built from it by the board\'s own code. Written by tools/wargame-test/make-examples.mjs.',
  examples: index,
}, null, 1) + '\n');
console.log(`\n${index.length} examples written to ${OUT}`);
