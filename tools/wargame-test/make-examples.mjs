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
// Part C (Wargame_Plan.md Phase 9): a defence example whose courses were checked WITH the terrain in the harness
// (tools/wargame-test/terrain-checks.mjs + terrain-checks.browser.ts, kept in terrain-checks/<id>.json) takes those
// reports for its courses' Own moves (the what-if: Sup / C Pen moves on the routes found on the ground), while its plan
// file is the one they were checked on (planSha). It is written twice (the user, 3 Dec 2026: "both ... can be used"):
// exN.json gated by the geometry-only check as before, so every course plays its moves, and exN.terrain.json gated by
// the terrain check, where a course with a failed row is stopped. The board's Gates switch (wargame.exampleGates) picks.
// Phase 11 (3 Dec 2026): the crossings (ex15, ex16) are attacks read from their terrain checks only: a crossing is read
// by the Intelligent Deployment tab with the terrain (the water, its width, the crossing places and bridge sites), so
// without terrain-checks/<id>.json the example has no attack; run terrain-checks.mjs, then this again.
// Phase 12 (3 Dec 2026): the advances to contact (ex17, ex18) are laid on the ground as the Intelligent Deployment tab
// lays them with the terrain (PlanAdvance.fitAdvance): the axis routed for tracks over the bundle's going, the bounds on
// the water ahead, the report lines on the lateral roads. The fit is made in the harness (terrain-checks.browser.ts
// fitAdvances, from the request this script writes to terrain-checks/<id>.fit-request.json) and kept in
// terrain-checks/<id>.fit.json; this script places it in the tab's own frame. Without it the advance is laid straight
// from PlanSolve (said). Their gates are the terrain check's (an advance is read by the tab only with the terrain).
// Phase 13 (3 Dec 2026): the covering troops' battles at real places in the desert, the En drawn on his ways in: ex19 a
// BG's (`bg-ctps-two-up`), ex20 a Cbt Gp's (`cbtgp-ctps-opt1`), each a delay tested against its delay ordered (12 h, 8 h:
// judgements), and ex21 a Div defence (`div-def-two-up`, solved with the tab's Ground chip on Desert and the IB 35 km
// ahead, `szBorderM`) whose SZ Gather reads beside the defence, the En's arrows drawn on to its FDL. Laid y toward the
// En (the C Tps recipes are task defence); their gates and the Div defence's moves come from their terrain checks.
// Phase 14 (3 Dec 2026): ex22 is an attack drawn by hand with no Check my plan: ex7's plan (the En Depth Coy added) and a
// 2525D Assembly Area drawn 2 km behind its FUP, no roles, no check. Gather reads it from its symbols alone (each axis
// with its Obj, FUP and SL drawn: the user's rule), so Atk3, which has no FUP of its own, is left out and said; the
// course has no gates (said by the service's read finding).

import { register } from 'node:module';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
const WF = await mod('MS/Engines/DeploymentBuilder/PlanWithdrawalFmn.ts');
const X = await mod('MS/Engines/DeploymentBuilder/PlanCrossing.ts');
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
/**
 * Phase 12: placing a plan fitted by the tab (an advance) in the tab's own frame (PlanFit.toWorld): plan metres scaled
 * to Web Mercator metres at `at` (1 / cos lat), turned to `brg`, round the pivot on `at`; then back to degrees.
 */
function placerMerc(at, brgDeg, pivot) {
  const t = (brgDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const ax = (R * at[0] * Math.PI) / 180, ay = R * Math.log(Math.tan(Math.PI / 4 + (at[1] * Math.PI) / 360));
  const k = 1 / Math.cos(2 * Math.atan(Math.exp(ay / R)) - Math.PI / 2);
  return (p) => {
    const lx = (p.x - pivot.x) * k, ly = (p.y - pivot.y) * k;
    const wx = ax + lx * c + ly * s, wy = ay - lx * s + ly * c;
    return { x: r6((wx / R) * (180 / Math.PI)), y: r6((2 * Math.atan(Math.exp(wy / R)) - Math.PI / 2) * (180 / Math.PI)) };
  };
}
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
function enPosn(label, c, w, h, conf, echelon = '15') {
  const pts = S.BP_SHAPE.map(([u, v]) => ({ x: c.x + u * w, y: c.y - v * h })); // his rear away from us: mirrored
  return { item: { id: `en-bp-${label.replace(/\W+/g, '-').toLowerCase()}`, role: 'en', key: '25151200', geo: 'Area', name: 'Battle Posn', label, echelon, hostile: true, pts, drawType: 1, extra: { FACE_GAP: 5 } }, conf };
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
    // the two counter-attacks (the AFV Sqn on its arrow, the depth Coy) taken as alike: a judgement of the example
    priors: [0.5, 0.5],
    clock: { hLocal: '02:00', dDay: '2027-02-10' },
    // the Aprc's limitations of the example: by night, the area captured by 0600 hrs D Day (phase 9)
    limits: { night: true, by: '0600' },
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
    // a delay is laid toward its last DP (frame y back), so the En comes from -y: he was drawn beyond DP 3 until
    // 3 Dec 2026 (Phase 10), when the delay began to be timed and his follow-up came from the rear
    en: [
      enUnit('Recce Sqn', 'recce', '15', P(0, -9000), 'likely', 'en-indep-recce-sqn'),
      enUnit('IAB lead', 'armd', '18', P(0, -14000), 'templated', 'en-iab'),
      enArrow('Main axis', 'main', [P(0, -13000), P(300, -9000), P(0, -5000)], 3000),
      enArrow('Flank', 'sp', [P(3500, -12000), P(4000, -8000), P(2500, -4500)], 1500),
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
  { id: 'ex7-own-bn-attk', file: 'MS/Data/Deployments/Plans/Own/Bn Attk.json', kind: 'attk', name: 'Plan 7: Bn Attk, as drawn (Sialkot sector)', about: 'Your Bn Attk template: FUP, SL, phase lines, Sp Attk arrows and BOF onto four En Battle Posns, with the depth Coy of the En Bn added for the wargame (the En counter-attack, IDD pp 3, 5). Your template file is not changed.', en: enBnDepth },
  { id: 'ex8-own-bde-def', file: 'MS/Data/Deployments/Plans/Own/Bde Def.json', kind: 'def', name: 'Plan 8: Bde Def, as drawn, En Div added', about: 'Your Bde Def template (eight Battle Posns, C Pen posns, reserve, guns, boundaries) facing an En Inf Div added for the wargame: two Inf Bdes up, the main effort on the left (a judgement), an Armd Regt behind. Your template file is not changed.', en: enDiv, priors: [0.5, 0.3, 0.2] },
  { id: 'ex9-own-bde-attk', file: 'MS/Data/Deployments/Plans/Own/Bde Attk.json', kind: 'attk', name: 'Plan 9: Bde Attk, as drawn (Sialkot sector)', about: 'Your Bde Attk template: two Bns on Sp Attk arrows with FUP, SL, phase lines and BOFs onto five En Battle Posns, with the reserve of the En Bde added for the wargame (the En counter-attack, IDD pp 3, 5). Your template file is not changed.', en: enBdeRes },
  { id: 'ex10-own-12-bde-def', file: 'tools/planbuilder-test/fixtures/Bde Def 12 Bde.json', kind: 'def', name: 'Plan 10: 12 Bde Def on the DCB, as drawn, En Div added', about: '12 Bde on the ditch cum bund (posns, minefields, arcs of fire, guns, reserve) facing an En Inf Div added for the wargame: two Inf Bdes up, the main effort on the left (a judgement), an Armd Regt behind.', en: enDiv, priors: [0.5, 0.3, 0.2] },
  { id: 'ex11-own-div-def', file: 'MS/Data/Deployments/Plans/Own/Div Def.json', kind: 'def', name: 'Plan 11: Div Def, as drawn, En Corps added', about: 'Your Div Def template (Bdes on the DCB, strong points, minefields, arcs of fire, reserves, guns, Div Adm Area, lines of denial) facing an En Corps added for the wargame: two Inf Divs up, an IAB and an Armd Div behind. Needs the service\'s max_area_km2 at 10000 or more (the area is about 6,000 km2).', en: enCorps, priors: [0.5, 0.3, 0.2] },
];

// Phase 14: an attack drawn by hand read from its symbols alone (no Check my plan, no gates)
const SYMBOL_READS = [
  { id: 'ex22-own-bn-attk-symbols', file: 'MS/Data/Deployments/Plans/Own/Bn Attk.json', kind: 'attk', noCheck: true, assyBackM: 2000, name: 'Plan 22: Bn Attk read from its symbols (no plan check)', about: 'Plan 7 (your Bn Attk template, the depth Coy of the En Bn added) with an Assembly Area drawn by hand 2 km behind the FUP, and no Check my plan: the attack is read from its symbols alone, each axis with its Obj, FUP and SL drawn. Atk3 has no FUP of its own and is left out (said); the course has no gates. Your template file is not changed.', en: enBnDepth },
];

// Phase 10: withdrawals at real places (doctrinal plans from PlanSolve, as ex1-ex5). A withdrawal is laid toward its new
// posn (frame y back, `brg` the way back), so the En is drawn at -y, in contact with the old posn. The Aprc's
// limitations of each are in `limits`: denied until, no rearward move before, all troops clear of the line (no name:
// the plan's BL) by.
const WDR = [
  {
    id: 'ex12-bn-wdr-night', kind: 'wdr', at: [74.66, 32.40], brg: 250,
    name: 'Example 12: Bn withdrawal by night (Sialkot sector, back toward Daska)',
    about: 'Std Inf Bn breaks contact by night (OoW Vol III; IBB s75 pp 379-380): forward Coys at the time of denial, depth and reserve before them, rear parties and the covering troops last, back through an Int Posn to the new main posn about 25 km behind. An Inf Bn is in contact, an Armd Regt behind it.',
    courses: [{ label: 'By night through an Int Posn', r: () => recipe('bn-wdr-night') }],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('Inf Bn', 'inf', '16', P(-300, -6500), 'confirmed', 'en-inf-bn'),
      enUnit('Armd Regt', 'armd', '16', P(1500, -11500), 'templated', 'en-armd-regt'),
      enArrow('Follow-up', 'main', [P(-300, -6000), P(-200, -4000), P(0, -2000)], 1500),
      enArrow('Armr', 'sp', [P(1500, -11000), P(1800, -7000), P(1200, -2300)], 1500),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '17:00', dDay: '2026-12-10' },
    limits: { deny: '2030', noMovBefore: '1800', clearBy: '2330' },
  },
  {
    id: 'ex13-bde-wdr-night', kind: 'wdr', at: [75.12, 32.24], brg: 250,
    name: 'Example 13: Bde withdrawal by night, two Int Posns or one (Shakargarh, back toward Narowal)',
    about: 'Inf Bde withdraws by night 60 km to a new posn (OoW Vol III Annex P): two intermediate posns as the annex draws them, against one (GSP-1947 s30 para 15 p 145: fewer to save infantry). An Inf Div is in contact, an Armd Regt behind it.',
    courses: [
      { label: 'Two Int Posns (Annex P)', r: () => recipe('bde-wdr-night') },
      { label: 'One Int Posn', r: () => WF.withWdrOptions(recipe('bde-wdr-night'), doc, { intPosns: 1, newPosnBy: 'fresh' }) },
    ],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('Inf Bde (L)', 'inf', '18', P(-2500, -11000), 'likely', 'en-rapid-inf-bde'),
      enUnit('Inf Bde (R)', 'inf', '18', P(2500, -11000), 'likely', 'en-rapid-inf-bde'),
      enUnit('Armd Regt', 'armd', '16', P(0, -15000), 'templated', 'en-armd-regt'),
      enArrow('Main', 'main', [P(-2500, -10500), P(-2300, -8000), P(-1500, -5500)], 1500),
      enArrow('Sp', 'sp', [P(2500, -10500), P(2300, -8000), P(1500, -5500)], 1500),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '17:00', dDay: '2026-12-10' },
    limits: { deny: '2030', noMovBefore: '1800', clearBy: '0100 D+1' },
  },
  {
    id: 'ex14-bn-wdr-day', kind: 'wdr', at: [74.40, 31.05], brg: 260,
    name: 'Example 14: Bn withdrawal by day, the leap-frog (Kasur sector)',
    about: 'Bn withdraws by day in contact (MIB s27 para 16 p 223; OoW Vol III s8 pp 40-43): the forward Coys back through the depth to fresh posns, then on through the Int Posn, each posn held until the En is within its reach. An Inf Bn is in contact, a Mech Inf Bn behind it. The delay gained is tested against 4 h.',
    courses: [{ label: 'By day, the leap-frog', r: () => recipe('bn-wdr-day') }],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('Inf Bn', 'inf', '16', P(-300, -6500), 'confirmed', 'en-inf-bn'),
      enUnit('MIB', 'mech', '16', P(1500, -11500), 'likely', 'en-mech-inf-bn'),
      enArrow('Main', 'main', [P(-300, -6000), P(-200, -4000), P(0, -2000)], 1500),
      enArrow('Mech', 'sp', [P(1500, -11000), P(1800, -7000), P(1200, -2300)], 1500),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '08:00', dDay: '2026-12-20' },
    success: [{ id: 's1', kind: 'delayFor', forH: 4 }],
  },
];

// Phase 11: attacks across water at real places (doctrinal plans from PlanSolve, as ex1-ex5): H on the water (the
// recipe's pivot, xTgt, where the first wave enters: `pivotRole`), `brg` the aim across to the far bank. The Upper Bari Doab Canal
// Main Branch in the Khem Karan - Amritsar sector, about 15 km inside India: 30 m wide, 1.8 m deep, banks 5.4 m (the
// 1:50k map). By night (a crossing goes in by night: IC s70 para 3 d p 355); ex15 near the new moon, ex16 two nights
// after the full moon, so the light is worked out by the moon.
const CROSS = [
  {
    id: 'ex15-bn-crossing', kind: 'attk', crossing: true, at: [74.676645, 31.45268], brg: 136, pivotRole: 'xTgt',
    name: 'Example 15: Bn assault crossing by night (UBDC, Khem Karan - Amritsar sector)',
    about: 'Std Inf Bn crosses the Upper Bari Doab Canal by M2 assault boats (IBB S46-47, Annex Q; IC s70-71): A and B Coys at H onto the bund, C Coy in the second wave on to the depth Obj, the rafts and the bridge once the bund is taken. An En Coy holds the far bund with a Coy behind it; an AFV Sqn counter-attacks.',
    courses: [{ label: 'Two up across the canal', r: () => recipe('bn-cross-two-up') }],
    own: 'inf-coy-std-rifle',
    en: [
      enPosn('En Coy (bund)', P(0, 200), 800, 300, 'confirmed'),
      enUnit('Coy on the bund', 'inf', '15', P(0, 180), 'confirmed', 'en-inf-coy'),
      enPosn('En Depth Coy', P(0, 480), 800, 220, 'likely'),
      enUnit('Depth Coy', 'inf', '15', P(0, 480), 'likely', 'en-inf-coy'),
      enUnit('AFV Sqn (C attk)', 'armd', '15', P(900, 3600), 'templated', 'en-armd-regt-afv-sqn'),
      enArrow('C attk', 'catk', [P(900, 3300), P(600, 2000), P(0, 700)], 600),
    ],
    priors: [1],
    clock: { hLocal: '01:00', dDay: '2026-12-10' },
    limits: { night: true, by: '0500' },
  },
  {
    id: 'ex16-bde-crossing', kind: 'attk', crossing: true, at: [74.76947, 31.52679], brg: 145, pivotRole: 'xTgt',
    name: 'Example 16: Bde assault crossing by moonlight, two Bns up or four, through the En minefield (UBDC, south-west of Amritsar)',
    about: 'Inf Bde crosses the Upper Bari Doab Canal (IBB S46 paras 19-23 pp 238-239): two Bns up with the third through to the depth Obj, against four Bns in two phases; the En minefield in front of the canal (IBB S47 para 6 p 243) is breached for the vehicle lanes. An En Bn holds the far bank, an Armd Regt counter-attacks from the Bde reserve.',
    courses: [
      { label: 'Two Bns up, third through', r: () => X.withMinefield(recipe('bde-cross-two-up'), doc) },
      { label: 'Four Bns, two phases', r: () => X.withMinefield(recipe('bde-cross-four-bn'), doc) },
    ],
    own: 'inf-coy-std-rifle',
    en: [
      enPosn('En Coy L (bank)', P(-600, 250), 650, 400, 'confirmed'),
      enPosn('En Coy R (bank)', P(600, 250), 650, 400, 'confirmed'),
      enUnit('Inf Bn', 'inf', '16', P(0, 900), 'confirmed', 'en-inf-bn'),
      enUnit('Armd Regt (Bde Res)', 'armd', '16', P(1200, 7000), 'templated', 'en-armd-regt'),
      enArrow('C attk', 'catk', [P(1200, 6700), P(800, 4000), P(0, 1500)], 1500),
    ],
    priors: [1],
    clock: { hLocal: '01:00', dDay: '2026-12-26' },
    limits: { night: true, by: '0600' },
  },
];

// Phase 12: advances to contact at real places, fitted on the ground as the tab fits them (terrain-checks/<id>.fit.json):
// the SP on `at` (the recipe's pivot), `brg` the way of the advance. Each has an En posn ahead of it and an En force
// moving toward it (a meeting engagement, OoW Vol II s4), laid in the same frame.
const ADV = [
  {
    id: 'ex17-armd-bde-advance', kind: 'adv', at: [74.428, 31.082], brg: 60, pivotRole: 'sp',
    name: 'Example 17: Armd Bde advance to contact (Kasur, toward Khem Karan)',
    about: 'An Armd Bde leads an Armd Div\'s advance to contact as OoW Vol II Fig 2 draws it, laid on the ground as the Intelligent Deployment tab lays it (the axis routed for tracks over a Cl 60 bridge): the C Tps 6 km ahead, the Adv Gd (Van Gd and Main Gd), the Main Body behind, the flank guards out (not timed). An En Coy holds a posn beyond a canal about 10 km ahead, covering its bridge (of unrecorded class); an En Armd Regt moves up from beyond to meet the advance.',
    courses: [{ label: 'Armd Bde on one axis', r: () => recipe('bde-advance-armd') }],
    own: 'inf-coy-std-rifle',
    en: [
      enPosn('En Coy posn', P(-870, 10200), 800, 300, 'likely'),
      enUnit('En Coy', 'inf', '15', P(-870, 10200), 'likely', 'en-inf-coy'),
      enUnit('Armd Regt', 'armd', '16', P(-2300, 17500), 'likely', 'en-armd-regt'),
      enArrow('Armr', 'main', [P(-2300, 17000), P(-1700, 14000), P(-1000, 11000)], 1500),
    ],
    priors: [1],
    clock: { hLocal: '07:00', dDay: '2026-12-10' },
  },
  {
    id: 'ex18-bn-adv-gd', kind: 'adv', at: [74.66, 32.3061], brg: 25, pivotRole: 'sp',
    name: 'Example 18: Bn as the Adv Gd (Pasrur, toward Chawinda)',
    about: 'A Std Inf Bn as the advanced guard of its Bde (IBB pp 133-150), laid on the ground as the Intelligent Deployment tab lays it (the axis routed for tracks, report lines on the lateral roads): a Coy group as the vanguard with a Tp of tanks, the ATGMs, Bn HQ and the mortars, the main guard behind. An En Pl holds a posn about 5 km up the axis; an En Armd Sqn moves down it to meet the advance.',
    courses: [{ label: 'Bn Adv Gd, one up', r: () => recipe('bn-advance-one-up') }],
    own: 'inf-coy-std-rifle',
    en: [
      enPosn('En Pl posn', P(200, 5000), 300, 150, 'likely', '14'),
      enUnit('En Pl', 'inf', '14', P(200, 5000), 'likely', 'en-inf-rifle-pl'),
      enUnit('Armd Sqn', 'armd', '15', P(600, 12500), 'likely', 'en-armd-regt-afv-sqn'),
      enArrow('Armr', 'main', [P(600, 12000), P(400, 9500), P(200, 7000)], 600),
    ],
    priors: [1],
    clock: { hLocal: '07:00', dDay: '2026-12-10' },
  },
];

// Phase 13: the covering troops' battle in the desert at real places (doctrinal plans from PlanSolve, as ex1-ex5): a C
// Tps plan faces the En (frame y toward him, `brg` toward the IB), DL 1 about 4 km inside the IB from the bundle's
// boundary; the En drawn beyond it, his arrows ending at the IB, so his follow-up comes on through the DLs to the BHOL.
// A Div defence's SZ is laid by its ground (`ground`, the tab's Ground chip; `szBorderM` the FDL to the IB, as the
// Ground Guide's borders give it): in the desert the C Tps on DL 1 and three DLs to a BHOL (PlanSz).
const CTPS = [
  {
    id: 'ex19-bg-ctps', kind: 'delay', at: [72.1522, 28.4698], brg: 107,
    name: 'Example 19: BG C Tps battle, two CATs up (Cholistan, opposite Khajuwala)',
    about: 'An Armr Regt BG fights the C Tps battle in the desert SZ (SZB pp 14-22; option 1, p 17 para 28 b (1)): a Tk Tp in the mask posn ahead of DL 1, A and B CATs on DL 1, C CAT in depth, each DL held and the CATs back along their routes to the next, then through the BHOL at its two passage points. DL 1 is about 4 km inside the IB. An Armd Regt (the main effort, on the left: a judgement of the example) and an MIB lead an IAB. The delay gained is tested against 12 h (a judgement: first light to last light).',
    courses: [{ label: 'BG two up, one in depth', r: () => recipe('bg-ctps-two-up') }],
    own: 'inf-coy-mib-rifle',
    en: [
      enUnit('Armd Regt', 'armd', '16', P(-4500, 14000), 'likely', 'en-armd-regt'),
      enUnit('MIB', 'mech', '16', P(4500, 14000), 'likely', 'en-mech-inf-bn'),
      enUnit('IAB', 'armd', '18', P(0, 20000), 'templated', 'en-iab'),
      enArrow('Main', 'main', [P(-4500, 13500), P(-4300, 9000), P(-3500, 5000)], 1500),
      enArrow('Sp', 'sp', [P(4500, 13500), P(4300, 9000), P(3500, 5000)], 1500),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '07:00', dDay: '2026-12-10' },
    success: [{ id: 's1', kind: 'delayFor', forH: 12 }],
  },
  {
    id: 'ex20-cbtgp-ctps', kind: 'delay', at: [71.53, 27.9624], brg: 165,
    name: 'Example 20: Cbt Gp C Tps battle, option 1 (Cholistan, south-east of Derawar Fort)',
    about: 'An Armd Bde Cbt Gp fights the C Tps battle on 60-70 km of desert (SZB p 16 para 28 a (1)): the heavy BG on the main armour approach (the left: a judgement of the example), a BG against the secondary effort, a BG in reserve, three DLs 9 km apart to the BHOL. DL 1 is about 4 km inside the IB. Two Armd Bdes lead an Armd Div. The delay gained is tested against 8 h (a judgement). The area is about 3,600 km2: the service\'s max_area_km2 must be 4000 or more.',
    courses: [{ label: 'Cbt Gp, option 1', r: () => recipe('cbtgp-ctps-opt1') }],
    own: 'inf-coy-mib-rifle',
    en: [
      enUnit('Armd Bde (L)', 'armd', '18', P(-16000, 15000), 'likely', 'en-armd-div-armd-bde-1'),
      enUnit('IAB (R)', 'armd', '18', P(16000, 15000), 'likely', 'en-iab'),
      enUnit('Armd Div', 'armd', '21', P(0, 19000), 'templated', 'en-armd-div'),
      enArrow('Main', 'main', [P(-16000, 14500), P(-15500, 10000), P(-14000, 6000)], 3000),
      enArrow('Sp', 'sp', [P(16000, 14500), P(15500, 10000), P(14000, 6000)], 3000),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '07:00', dDay: '2026-12-10' },
    success: [{ id: 's1', kind: 'delayFor', forH: 8 }],
  },
  {
    id: 'ex21-div-def-desert-sz', kind: 'def', at: [70.3712, 25.0128], brg: 61.5, ground: 'desert', szBorderM: 35000,
    name: 'Example 21: Div defence in the desert with its SZ (Thar, east of Chachro)',
    about: 'An Inf Div defends two Bdes up 35 km behind the IB (OoW Vol I), its SZ laid by the ground (SZB p 3: the desert gives 20-50 km): the C Tps on DL 1 by the IB fight back on three DLs to the BHOL, then the En comes on to the FDL later by the delay they gain. A RAPID (the main effort, on the left: a judgement of the example) and an IAB lead an Armd Div.',
    courses: [{ label: 'Div two up, SZ by the ground', r: () => recipe('div-def-two-up') }],
    own: 'inf-coy-std-rifle',
    en: [
      enUnit('RAPID (L)', 'inf', '21', P(-7000, 47000), 'likely', 'en-rapid-strike'),
      enUnit('IAB (R)', 'armd', '18', P(7000, 47000), 'likely', 'en-iab'),
      enUnit('Armd Div', 'armd', '21', P(0, 50000), 'templated', 'en-armd-div'),
      // his ways in run on through the SZ to the FDL (as ex8, ex10, ex11 draw them): the C Tps hold him on them
      enArrow('Main', 'main', [P(-7000, 46500), P(-6800, 30000), P(-6000, 6100)], 3000),
      enArrow('Sp', 'sp', [P(7000, 46500), P(6800, 30000), P(6000, 6100)], 3000),
    ],
    priors: [0.6, 0.4],
    clock: { hLocal: '07:00', dDay: '2026-12-10' },
  },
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

/**
 * Phase 12: an advance's course as the tab fitted it in the harness (terrain-checks/<id>.fit.json), while it was fitted
 * at this place, facing this way, from this recipe; null (said) otherwise.
 */
function fitOf(e, planId, recipeId) {
  const f = resolve(here, 'terrain-checks', `${e.id}.fit.json`);
  if (!existsSync(f)) {
    console.warn(`  ${e.id}: no fit on the ground yet: laid straight from the solve (run terrain-checks.mjs and fitAdvances in the harness, then this again).`);
    return null;
  }
  const t = JSON.parse(readFileSync(f, 'utf8'));
  const q = t.request ?? {};
  const fit = t.fits?.[planId];
  if (JSON.stringify(q.at) !== JSON.stringify(e.at) || q.brg !== e.brg || !fit || fit.recipe?.id !== recipeId) {
    console.warn(`  ${e.id}: its fit was made for another place, bearing or recipe: laid straight from the solve. Fit it again.`);
    return null;
  }
  return fit;
}

function buildInvented(e) {
  const fitCourses = [];
  const planDocs = [];
  const recs = []; // { record, course }
  const courseNames = {};
  let pivotAt = null;
  e.courses.forEach((c, k) => {
    const rec = c.r();
    const planId = `${e.id}-${'ABCDEFG'[k]}`;
    // Phase 13: a Div defence's SZ is laid by its ground (the tab's Ground chip; the IB from the Ground Guide's borders)
    const res0 = S.solveRecipe(rec, ctx, { detail: 'coy', alternates: 'visible', ...(e.ground ? { ground: e.ground, szBorderM: e.szBorderM ?? null } : {}) });
    // Phase 12: an advance as the tab fitted it on the ground (its items in place of the solve's), when there is a fit
    const fitted = e.kind === 'adv' ? fitOf(e, planId, rec.id) : null;
    const res = fitted ? { ...res0, items: fitted.items, pivotId: fitted.pivotId } : res0;
    if (e.kind === 'adv') fitCourses.push({ planId, recipe: rec.id });
    courseNames[planId] = c.label;
    const pivotItem = res.items.find((i) => i.role === (e.pivotRole ?? 'hq')) ?? res.items.find((i) => i.id === res.pivotId);
    const pivot = pivotItem.pts[0];
    // the first course decides where the pivot (Bn HQ, or the objective) is; every course is laid round the same ground
    pivotAt ??= pivot;
    const move = (e.kind === 'adv' ? placerMerc : placer)(e.at, e.brg, pivot);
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
  const en = drawEn(e.en, (e.kind === 'adv' ? placerMerc : placer)(e.at, e.brg, pivotAt), `${e.id}-en`);
  // Phase 12: what the harness fits (terrain-checks.browser.ts fitAdvances)
  if (e.kind === 'adv') {
    mkdirSync(resolve(here, 'terrain-checks'), { recursive: true });
    writeFileSync(resolve(here, 'terrain-checks', `${e.id}.fit-request.json`), JSON.stringify({ id: e.id, at: e.at, brg: e.brg, courses: fitCourses }, null, 1) + '\n');
  }
  recs.push(...en.recs);
  // one Plan document holding every course and the En (each course its own overlays)
  const whole = { ...planDocs[0], poObj: { ...planDocs[0].poObj, plnOrdrOverlay: [...planDocs.flatMap(overlaysOf), ...overlaysOf(en.doc)] } };
  return { planDoc: whole, recs, courseNames };
}

/**
 * Phase 14: a 2525D Assembly Area drawn by hand (no role) `backM` behind the attack's FUP, along the way the attack goes,
 * as a Plan document (its own overlay "Assy") and its records (course 'own'). In the frame attackFront gives (y toward
 * the En, the deepest Obj at 0,0).
 */
function drawAssyBehindFup(recs, f, backM) {
  const fup = K.readSymbols(recs).find((s) => s.side === 'own' && s.key === '25140302');
  if (!fup) throw new Error('no FUP drawn to put the Assy Area behind');
  const c = W.toLonLat({ x: fup.pts.reduce((a, q) => a + q.x, 0) / fup.pts.length, y: fup.pts.reduce((a, q) => a + q.y, 0) / fup.pts.length });
  // the placer's inverse: lon / lat to plan metres in the frame
  const t = (f.brg * Math.PI) / 180, cs = Math.cos(t), sn = Math.sin(t);
  const kx = 111320 * Math.cos((f.at[1] * Math.PI) / 180), ky = 110574;
  const east = (c[0] - f.at[0]) * kx, north = (c[1] - f.at[1]) * ky;
  const fx = east * cs - north * sn, fy = east * sn + north * cs;
  // a Bn's Assy Area, 900 m across and 500 m deep (a judgement of the example: no book gives its size)
  const pts = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * Math.PI; return P(fx + 450 * Math.cos(a), fy - backM + 250 * Math.sin(a)); });
  const item = { id: 'own-assy', role: 'assy', key: '25150200', geo: 'Area', name: 'Assy Area', label: 'Assy', pts, drawType: 1 };
  const out = S.toPlanDocument({ items: [item], recipe: { name: 'Assy' }, pivotId: null }, Plan.createSymbol, Plan.createOverlay, 1098, { labelSize: LABEL_PT });
  for (const o of overlaysOf(out.doc)) o.plnOrdrOverlayName = 'Assy';
  placeDoc(out.doc, placer(f.at, f.brg, P(0, 0)), () => null, 'ex22');
  const assyRecs = K.recordsFromPlanDoc(out.doc).map((r) => ({ course: 'own', record: { id: r.id, drawEss: r.drawEss, attrs: {} } }));
  return { doc: out.doc, recs: assyRecs };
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

/**
 * Where a drawn attack goes (phase 9): its axes read by Check my plan, the way from their tails to their heads (the
 * arrowhead is the last point) and the Obj that lies deepest that way. In lon / lat and degrees.
 */
function attackFront(recs) {
  const rep = K.checkPlan(recs, doc, {});
  const gs = rep.groups.filter((g) => g.obj && g.axis.pts.length >= 2 && !/^tks?/i.test(g.axis.label ?? ''));
  if (!gs.length) throw new Error('no attack axis read');
  const lat0 = W.toLonLat(gs[0].axis.pts[0])[1];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
  const m = (p) => { const q = W.toLonLat(p); return { x: q[0] * kx, y: q[1] * ky }; };
  let dx = 0, dy = 0;
  for (const g of gs) { const a = m(g.axis.pts[0]), b = m(g.axis.pts[g.axis.pts.length - 1]); const L = Math.hypot(b.x - a.x, b.y - a.y) || 1; dx += (b.x - a.x) / L; dy += (b.y - a.y) / L; }
  const brg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  const u = { x: dx / (Math.hypot(dx, dy) || 1), y: dy / (Math.hypot(dx, dy) || 1) };
  const cen = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
  const deepest = gs.map((g) => ({ g, c: cen(g.obj.pts.map(m)) })).sort((a, b) => (b.c.x * u.x + b.c.y * u.y) - (a.c.x * u.x + a.c.y * u.y))[0];
  // the Obj's far edge that way, metres from its centre
  const yFar = Math.max(...deepest.g.obj.pts.map(m).map((p) => (p.x - deepest.c.x) * u.x + (p.y - deepest.c.y) * u.y));
  return { at: [r6(deepest.c.x / kx), r6(deepest.c.y / ky)], brg, yFar, obj: deepest.g.obj.label, planEch: rep.planEch };
}

/**
 * The depth Coy of the En Bn behind the Coy attacked (a committed Coy from the depth localities, IDD p 5): in the last of
 * the Bn's depth, 900 m less a Coy's 300 m (IDD p 3), so 600 m beyond the far edge of the posn attacked.
 */
function enBnDepth(f) {
  return [enUnit('En Depth Coy', 'inf', '15', P(0, f.yFar + 600), 'templated', 'en-inf-coy')];
}
/**
 * The reserve of the En Bde behind the Bn attacked (a Sqn and about two Coys, IDD p 5): in the last of the Bde's depth,
 * 1500 m less a Bn's 900 m (IDD p 3), so 600 m beyond the far edge of the posn attacked.
 */
function enBdeRes(f) {
  return [enUnit('En Bde Res (Sqn + 2 Coys)', 'armd', '16', P(0, f.yFar + 600), 'templated')];
}

function buildOwnPlan(p) {
  const planDoc = json(p.file);
  // the plan's own symbols (hostile ones included: what the user drew stays as drawn)
  const recs = K.recordsFromPlanDoc(planDoc).map((r) => ({ course: 'own', record: { id: r.id, drawEss: r.drawEss, attrs: {} } }));
  if (!p.en) return { planDoc, recs, courseNames: {} };
  // a template drawn without the En: he is added in the example's copy only, in front of the plan's forward posns
  const f = p.kind === 'attk' ? attackFront(recs.map((x) => x.record)) : frontOf(recs.map((x) => x.record));
  if (p.kind === 'attk') console.log(`  ${p.id}: attack goes ${f.brg.toFixed(0)}°, deepest Obj ${f.obj}`);
  else console.log(`  ${p.id}: front faces ${f.brg.toFixed(0)}°, forward edge ${Math.round(f.yF)} m, frontage ${Math.round(f.x1 - f.x0)} m (${f.fwd.join(', ')})`);
  const en = drawEn(p.en(f), placer(f.at, f.brg, P(0, 0)), `${p.id}-en`);
  // phase 14: an Assembly Area drawn by hand behind the FUP
  const assy = p.assyBackM ? drawAssyBehindFup(recs.map((x) => x.record), f, p.assyBackM) : null;
  const whole = { ...planDoc, poObj: { ...planDoc.poObj, plnOrdrOverlay: [...overlaysOf(planDoc), ...(assy ? overlaysOf(assy.doc) : []), ...overlaysOf(en.doc)] } };
  return { planDoc: whole, recs: [...recs, ...(assy ? assy.recs : []), ...en.recs], courseNames: {} };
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

function scenarioOf(e, built, terrain) {
  const all = built.recs.map((x) => x.record);
  const enRecs = built.recs.filter((x) => !x.course).map((x) => x.record);
  // phase 9: an attack's courses are read from their own Check my plan (the attack, its phases, the En's counter-attacks);
  // a defence is gathered as before (gates set below), or (part C) from its terrain checks: their what-if gives the moves
  let checks = null, check = null;
  if (terrain) {
    if (terrain.reports.own) check = terrain.reports.own;
    else checks = terrain.reports;
  } else if (e.kind === 'attk' && !e.crossing && !e.noCheck) {
    const pids = [...new Set(built.recs.map((x) => x.course).filter((c) => c && c !== 'own'))];
    const ownOf = (pid) => (pid ? built.recs.filter((x) => x.course === pid).map((x) => x.record) : all.filter((r) => !enRecs.includes(r)));
    if (pids.length) checks = Object.fromEntries(pids.map((pid) => [pid, K.checkPlan([...ownOf(pid), ...enRecs], doc, {})]));
    else check = K.checkPlan([...ownOf(null), ...enRecs], doc, {});
  }
  const delay = e.success?.find((s) => s.kind === 'delayFor');
  const limits = delay || e.limits ? { ...(delay ? { delayH: delay.forH } : {}), ...(e.limits ?? {}) } : null;
  const b = W.buildScenario({ records: all, check, checks, apchs: null, limits, options: { ...OPTS(e), attack: W.attackFiguresFrom(doc.plan), withdrawal: W.withdrawalFiguresFrom(doc.plan) } });
  if (!b.scenario) throw new Error(`${e.id}: ${b.missing.filter((m) => m.blocking).map((m) => m.text).join('; ')}`);
  const sc = b.scenario;
  // each course gated by its own Check my plan: the course's symbols and the En's (geometry only); part C: and by its
  // terrain check. A withdrawal or a delay has no geometry-only check: the Intelligent Deployment tab reads one only
  // with the terrain (PlanBuildTab._smallReport), so the board's Gather gives it no gates without it; PlanCheck alone
  // would read it as a defence (its Frontage and Depth rows), as ex4's file did until 3 Dec 2026 (Phase 10)
  // Phase 11: a crossing too (PlanCheck alone would read it as an attack without the water)
  // Phase 12: an advance too (PlanCheck alone would read its units as a defence; the tab reads it only with the terrain)
  const wdrKind = e.kind === 'wdr' || e.kind === 'delay' || !!e.crossing || e.kind === 'adv';
  // Phase 14: an attack read from its symbols has no check, so no gates
  const noGates = wdrKind || !!e.noCheck;
  const terrainGates = new Map();
  for (const c of sc.courses) {
    const own = c.planId ? built.recs.filter((x) => x.course === c.planId).map((x) => x.record) : all.filter((r) => !enRecs.includes(r));
    c.gates = noGates ? [] : W.gatesFromCheck(K.checkPlan([...own, ...enRecs], doc, {}));
    if (terrain) {
      const rep = terrain.reports[c.planId || 'own'];
      if (!rep) throw new Error(`${e.id}: no terrain check for course ${c.id} (${c.planId || 'own'}): run terrain-checks again`);
      terrainGates.set(c.id, W.gatesFromCheck(rep));
    }
    if (c.planId && built.courseNames[c.planId]) c.label = built.courseNames[c.planId];
  }
  // what only the example knows: the En options' priors, the tests of the aim
  if (e.priors) sc.enOptions.forEach((o, i) => { if (e.priors[i] != null) o.prior = e.priors[i]; });
  if (e.success) sc.success = e.success;
  // part C: the same scenario gated by the terrain check (only the gates and the name differ)
  let scTerrain = null;
  if (terrain) {
    scTerrain = structuredClone(sc);
    scTerrain.name = `${sc.name} (gates with the terrain)`;
    for (const c of scTerrain.courses) c.gates = terrainGates.get(c.id);
  }
  return { sc, scTerrain, notes: b.notes, missing: b.missing };
}

/**
 * Part C: the terrain checks of an example (terrain-checks/<id>.json) while they were made on this plan file; null
 * (said) when there are none or the plan has changed since.
 */
function terrainChecksOf(e, planText) {
  const f = resolve(here, 'terrain-checks', `${e.id}.json`);
  if ((e.kind === 'attk' && !e.crossing) || !existsSync(f)) {
    if (e.crossing) console.warn(`  ${e.id}: no terrain checks yet: the crossing is not read (run terrain-checks.mjs, then this again).`);
    if (e.kind === 'adv') console.warn(`  ${e.id}: no terrain checks yet: the advance has no gates (run terrain-checks.mjs, then this again).`);
    return null;
  }
  const t = JSON.parse(readFileSync(f, 'utf8'));
  const sha = createHash('sha256').update(planText).digest('hex');
  if (t.planSha !== sha) {
    console.warn(`  ${e.id}: its plan has changed since the terrain checks (${t.checked}): geometry only. Run terrain-checks.mjs again.`);
    return null;
  }
  return t;
}

const index = [];
for (const e of [...EX, ...OWN_PLANS, ...WDR, ...CROSS, ...ADV, ...CTPS, ...SYMBOL_READS]) {
  const built = e.file ? buildOwnPlan(e) : buildInvented(e);
  const planText = JSON.stringify(built.planDoc);
  const terrain = terrainChecksOf(e, planText);
  const { sc, scTerrain, notes, missing } = scenarioOf(e, built, terrain);
  writeFileSync(resolve(repo, OUT, `${e.id}.plan.json`), planText);
  writeFileSync(resolve(repo, OUT, `${e.id}.json`), JSON.stringify(sc, null, 1) + '\n');
  const terrainFile = scTerrain ? `${e.id}.terrain.json` : null;
  if (scTerrain) writeFileSync(resolve(repo, OUT, terrainFile), JSON.stringify(scTerrain, null, 1) + '\n');
  const tallyOf = (s) => {
    const g = s.courses.flatMap((c) => c.gates);
    return ['pass', 'warn', 'fail', 'unchecked'].map((st) => `${g.filter((x) => x.st === st).length} ${st}`).join(', ');
  };
  index.push({ id: e.id, file: `${e.id}.json`, plan: `${e.id}.plan.json`, name: e.name, kind: e.kind, ...(e.crossing ? { crossing: true } : {}), courses: sc.courses.length, about: e.about, ...(terrain ? { terrain: { checked: terrain.checked.slice(0, 10), bundle: terrain.bundleBuilt ?? null }, terrainFile } : {}) });
  const moves = sc.courses.reduce((n, c) => n + (c.moves?.length ?? 0), 0);
  console.log(`${e.id}: ${sc.units.filter((u) => u.side === 'own').length} own, ${sc.units.filter((u) => u.side === 'en').length} en, ${sc.courses.length} courses, ${sc.enOptions.length} options; gates ${tallyOf(sc)}${terrain ? `; with the terrain ${tallyOf(scTerrain)} (checked ${terrain.checked.slice(0, 10)}), ${moves} Own move${moves === 1 ? '' : 's'}` : ''}`);
  for (const n of notes) console.log(`    note: ${n}`);
  for (const m of missing) console.log(`    gap: ${m.text}`);
}
writeFileSync(resolve(repo, OUT, 'index.json'), JSON.stringify({
  format: 'pams8-wargame-examples', version: 2,
  note: 'Example scenarios (contract 1) as real plans: each has a plan file placed on the map as ordinary symbols and the scenario built from it by the board\'s own code. Written by tools/wargame-test/make-examples.mjs; an example with terrain was checked with the terrain bundle in the harness (tools/wargame-test/terrain-checks.mjs): its Own moves are that check\'s what-if, file is gated by the geometry-only check and terrainFile by the terrain check.',
  examples: index,
}, null, 1) + '\n');
console.log(`\n${index.length} examples written to ${OUT}`);
