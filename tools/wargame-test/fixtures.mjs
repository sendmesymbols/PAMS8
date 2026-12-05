// fixtures.mjs -- the one agreement check between PAMS8 and GeoCore's wargame service (Wargame_Plan.md section 12,
// ruling 6). It runs PAMS8's own pure functions on small invented grids and invented rates and writes what they give
// to a folder; GeoCore's TestAgreementFixtures (internal/wargame/agree_test.go) reads that folder, runs its own code
// on the same inputs and requires the same answers:
//   ways   GroundGuideOcoka.findAvenue: reached or not, and the way's length within one cell per hundred
//   rates  GroundGuideIpbDecision.decRatesFrom + decide: the time along a way by day and by night within 1 %
//   sights GroundGuideOcoka.sightTo with sightTables (Phase 3): the chance a target is seen within 0.02
//   attacks PlanAttack.attackTimes (Phase 9): the leave before H, on the Obj and done within 1 min an hour
//           (GeoCore's TestAgreementAttack in internal/wargame/model)
//   withdrawals PlanWithdrawal.findWithdrawal (Phase 10): the routes back on foot by night and the Before daylight end
//           within 1 min an hour, the twilight within 1 min (GeoCore's TestAgreementWithdrawal in internal/wargame/model)
//   crossings PlanCrossing through PlanFit.fitLayout (Phase 11): IBB Annex Q's timeline (the boats' waves, the raft, the
//           bridge set and its time, the tanks by the Cl 50 bridge or raft, the lanes) within 0.5 min, the engineers
//           from H, by day, moonlight and dark night (GeoCore's TestAgreementCrossing in internal/wargame/model)
//   advances PlanAdvance.advanceSerial through MoveRoad.simulate (Phase 12): the advance's march, the head at each point
//           and the end within 1 min an hour (GeoCore's TestAgreementAdvance in internal/wargame/model)
//   ctps    PlanCtps.ctpsRows (Phase 13): the plan check's Delay row (each DL held for the En's shallow manoeuvre) against
//           the covering troops' battle's delay gained with the En's own march netted out, to the minute
//           (GeoCore's TestAgreementCoveringTroops in internal/wargame/model)
//   events  PlanWhatIf.enemyTimeline (the En attack timeline, 5 Dec 2026): E1 contact, E2 the En H, E3 the break-in and
//           E4 Own forward Pls about to be overrun on one approach, each within 1 min (the plan check rounds to the
//           minute) (GeoCore's TestAgreementEvents in internal/wargame/model)
// Every grid and figure here is invented. Nothing from the bundle, the ORBAT or the doctrine files.
//   node tools/wargame-test/fixtures.mjs [folder]      (default: <tmp>/pams8-wargame-parity)
//   then in GeoCore: WARGAME_PARITY_FIXTURES=<folder> go test ./internal/wargame/... -run Agreement
import { register } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

register('../movement-test/hooks.mjs', import.meta.url);
const O = await import('../../MS/Engines/GroundGuide/GroundGuideOcoka.ts');
const D = await import('../../MS/Engines/GroundGuide/GroundGuideIpbDecision.ts');
const A = await import('../../MS/Engines/DeploymentBuilder/PlanAttack.ts');
const PFit = await import('../../MS/Engines/DeploymentBuilder/PlanFit.ts');
const PX = await import('../../MS/Engines/DeploymentBuilder/PlanCrossing.ts');
const WG = await import('../../MS/Engines/MovementGuide/MovementGuideWater.ts');
const MGS = await import('../../MS/Engines/MovementGuide/MovementGuideScan.ts');
const { readFileSync } = await import('node:fs');
const repo = resolve(import.meta.dirname, '../..');
const lib = (q) => JSON.parse(readFileSync(resolve(repo, q), 'utf8').replace(/^\uFEFF/, ''));

const out = resolve(process.argv[2] ?? join(tmpdir(), 'pams8-wargame-parity'));
mkdirSync(out, { recursive: true });

// ── invented grids: 0 open (GO), 1 trees (SLOW-GO), 2 water (NO-GO), 255 no data ──
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function grid(w, h, fill = 0) {
  return { w, h, cls: new Uint8Array(w * h).fill(fill) };
}
function going(nogo, caution) {
  const n = new Uint8Array(256), c = new Uint8Array(256);
  for (const k of nogo) n[k] = 1;
  for (const k of caution) c[k] = 1;
  return { nogo: n, caution: c };
}
const grids = [];
{
  const g = grid(60, 60);
  grids.push({ name: 'open', g, res: 20, pairs: [[5.5, 30.5, 55.5, 30.5], [3.5, 3.5, 56.5, 50.5]] });
}
{
  const g = grid(90, 90);
  for (let y = 0; y < 90; y++) g.cls[y * 90 + 45] = 2;
  for (let y = 70; y < 73; y++) g.cls[y * 90 + 45] = 0; // a bridge 3 cells wide
  grids.push({ name: 'river-bridge', g, res: 20, pairs: [[10.5, 10.5, 80.5, 10.5], [10.5, 80.5, 80.5, 80.5]] });
}
{
  const g = grid(80, 80);
  for (let y = 20; y < 60; y++) for (let x = 30; x < 50; x++) g.cls[y * 80 + x] = 1; // a wood in the middle
  grids.push({ name: 'wood', g, res: 25, pairs: [[5.5, 40.5, 75.5, 40.5], [40.5, 5.5, 40.5, 75.5]] });
}
{
  const w = 120, h = 100;
  const g = grid(w, h);
  for (let k = 0; k < 40; k++) {
    const cx = Math.floor(rnd() * w), cy = Math.floor(rnd() * h), r = 2 + Math.floor(rnd() * 7), c = rnd() < 0.55 ? 2 : 1;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      g.cls[y * w + x] = c;
    }
  }
  for (let k = 0; k < 30; k++) g.cls[Math.floor(rnd() * w * h)] = 255;
  const pairs = [];
  for (let k = 0; k < 8; k++) pairs.push([2.5 + rnd() * 20, 2.5 + rnd() * (h - 5), w - 22.5 + rnd() * 20, 2.5 + rnd() * (h - 5)]);
  grids.push({ name: 'blobs', g, res: 16.5, pairs });
}

const ways = [];
for (const G of grids) {
  for (const [frontageM, tables] of [[100, [[2], [1]]], [500, [[2], [1]]], [100, [[1, 2], []]]]) {
    const gt = going(tables[0], tables[1]);
    for (const [sx, sy, tx, ty] of G.pairs) {
      const a = O.findAvenue({ w: G.g.w, h: G.g.h, cls: G.g.cls, res: G.res }, sx, sy, tx, ty, { going: gt, frontageM });
      ways.push({
        name: `${G.name} f${frontageM} nogo${tables[0].join('+')}`, w: G.g.w, h: G.g.h, res: G.res, cls: Array.from(G.g.cls),
        nogo: tables[0], caution: tables[1], sx, sy, tx, ty, frontageM,
        out: { reached: a.reached, lengthM: a.lengthM, cost: a.cost, goPct: a.goPct, cells: a.path.length / 2 },
      });
    }
  }
}

// ── invented rates in IpbDoctrine's shape (single figures, so the planning figure is the figure) ──
// On foot SLOW-GO is half GO by day and by night: the H-hour sum (PlanAttack.attackTimes) times SLOW-GO at night as
// the night GO rate x the day ratio, so the invented book keeps that ratio for the attack cases below.
const doc = {
  format: 'parity-ipb', version: 'parity-1',
  basisCodes: { D: 'doctrine, cited', M: 'a method setting' },
  rates: {
    basis: 'D', src: 'Invented Book p 1',
    footKmh: { go: [4, 3], slow: [2, 1.5], nogo: [1, 0.4] },
    vehicleKmh: { go: [22, 18], slow: [14, 7], nogo: [1, 0.3] },
    mountain: { basis: 'D', src: 'Invented Book p 2', dayKmh: 3, nightKmh: 0.6, addMinPer300mAscent: [30, 30], addMinPer600mDescent: [30, 30] },
  },
};
writeFileSync(join(out, 'IpbDoctrine.json'), JSON.stringify(doc, null, 1));

const rates = [];
const cls = ['go', 'slow', 'nogo'];
for (const [mover, profile] of [['dismounted', 'dismounted'], ['armour', 'tracked']]) {
  for (let k = 0; k < 6; k++) {
    // a way of 100 m stretches, each GO, SLOW-GO or NO-GO (never "not assessed": its range differs by design)
    const going = [];
    const n = 20 + Math.floor(rnd() * 60);
    for (let i = 0; i < n; i++) going.push({ fromM: i * 100, toM: (i + 1) * 100, cls: cls[Math.floor(rnd() * (k === 0 ? 1 : 3))] });
    const r = D.decRatesFrom(doc, mover, {});
    const res = D.decide({
      aas: [{ id: 'a', viable: true, main: true, startM: 0, endM: n * 100, going, narrows: [], depthM: null }],
      crossovers: [], rates: r, leadM: { a: 0 }, leadH: 2, reactionH: 0, mcWidthM: 500, catkMin: null, catkLabel: '',
    });
    rates.push({ name: `${profile} way ${k}`, profile, going, out: { dayH: res.profiles[0].endH[0], nightH: res.profiles[0].endH[1] } });
  }
}

// ── Phase 3: line of sight (GroundGuideOcoka.sightTo with sightTables) on invented hills, woods, crops and buildings;
// the blocker table is invented too (never OcokaDoctrine's rows: the cases leave the machine for GeoCore's tests) ──
// GeoCore's sight.To must give the same chance within 0.02 (Wargame_Plan.md section 12), and off-grid alike.
const blockers = {
  surfaceBlockers: {
    rows: [
      { class: 1, aboveDsmM: 2.6, share: 0.55, grainM: 80, ownShare: 0.3 },
      { class: '2, 5', aboveDsmM: 2.2, share: 'crop', grainM: 120 },
      { class: 3, aboveDsmM: 2.5, share: 0.4, grainM: 40, withoutBuildingLayer: true },
      { class: 4, aboveDsmM: 1.4, share: 0.9, grainM: 30 },
    ],
    built: { densityPerKm2: [0, 20, 70, 180, 520, 1400, 3200, 3200], widthBySizeM: [7, 6, 9, 12, 20, 36, 36, 36], aboveDsmByHeightM: [1.5, 2.5, 4, 7] },
  },
  cropCalendar: { crops: [{ share: 0.3, tall: [9], hides: [9, 10] }, { share: 0.1, tall: [], hides: [3] }] },
};
const sights = [];
for (const [name, withBld, month] of [['hills', false, 9], ['hills-crops-bld', true, 9], ['hills-winter', true, 1]]) {
  const w = 140, h = 120, res = 16.5;
  const elev = new Float32Array(w * h), cls = new Uint8Array(w * h), bld = withBld ? new Uint8Array(w * h) : null;
  const bumps = [];
  for (let k = 0; k < 12; k++) bumps.push([rnd() * w, rnd() * h, 6 + rnd() * 25, 10 + rnd() * 120]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let e = 200;
    for (const [bx, by, r, hm] of bumps) e += hm * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (2 * r * r));
    elev[y * w + x] = e;
  }
  for (let k = 0; k < 30; k++) {
    const cx = Math.floor(rnd() * w), cy = Math.floor(rnd() * h), r = 2 + Math.floor(rnd() * 9), c = 1 + Math.floor(rnd() * 5);
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      cls[y * w + x] = c;
      if (bld && c === 3) bld[y * w + x] = (1 + Math.floor(rnd() * 7)) | (Math.floor(rnd() * 5) << 3) | (Math.floor(rnd() * 4) << 6);
    }
  }
  for (let k = 0; k < 15; k++) elev[Math.floor(rnd() * w * h)] = NaN;
  const g = { w, h, res, elev, cls, bld };
  const tables = O.sightTables(blockers, month, res);
  const lines = [];
  for (let k = 0; k < 40; k++) {
    const ox = 1 + rnd() * (w - 2), oy = 1 + rnd() * (h - 2), tx = 1 + rnd() * (w - 2), ty = 1 + rnd() * (h - 2);
    const eyeM = [1.6, 3, 10][k % 3], targetM = k % 2 ? 2.4 : 1.7;
    const r = O.sightTo(g, ox, oy, tx, ty, { eyeM, targetM, radiusM: 0, effM: 0, tables, going: null });
    lines.push({ ox, oy, tx, ty, eyeM, targetM, out: r ? { ok: true, p: r.p, pTerrain: r.pTerrain, distM: r.distM } : { ok: false } });
  }
  sights.push({ name, w, h, res, month, elev: Array.from(elev, (v) => (Number.isNaN(v) ? null : v)), cls: Array.from(cls), bld: bld ? Array.from(bld) : null, lines });
}

// ── Phase 9: the attack. PlanAttack.attackTimes (the plan check's H-hour sum) against the assault model's book run,
// phase 1 only: the H-hour sum starts a later phase without the fighting on the Obj before it. Each case lies on one
// straight line north in plan metres (the frame is the world's): the Assy Area at 0, the FUP, the SL, the Obj's near
// edge, the Obj 400 m wide; the going in 100 m stretches along it, GO or SLOW-GO (a march keeps off NO-GO). The axis
// runs from the SL to the Obj's near edge: the H-hour sum reads the assault's SLOW-GO share along the whole axis as
// drawn, the service along the stretch from the SL to the edge, so an axis drawn into the Obj adds the Obj's ground to
// the H-hour sum's share (a difference of method, kept). Invented figures in PlanDoctrine's shape; the day foot rates
// are the invented IpbDoctrine's above, the night GO rate its night figure. ──
const planDoc = {
  format: 'parity-plan', version: 'parity-1',
  basisCodes: { D: 'doctrine, cited', M: 'a method setting' },
  terrain: { kinds: { plains: { basis: 'D', src: 'Invented Book p 3', footKmh: { go: 4, slow: 2 } } } },
  attack: {
    basis: 'D', src: 'Invented Book p 4',
    nightFootKmh: { plains: 3 }, spareFactor: 0.2, fupMin: 6, assaultMinPer100m: 2.5, fightOnObjMin: { ph1: 75, ph2: 50 }, reorgMin: 35,
    fupFromObjM: [1000, 1200], tankFupFromObjM: [2400, 3000],
  },
  // Phase 10: the night programme from last light and the night vehicle rate (the invented IpbDoctrine's night GO)
  withdrawal: { basis: 'D', src: 'Invented Book p 5', programmeMin: { echelons: 20, controlPoints: 100, depthWithdraw: 140, rearPartyIn: 170, denial: 200 }, thinOutBeforeDenialMin: 10 },
  moves: {
    basis: 'D', src: 'Invented Book p 6', vehNightKmh: 18, footKmh: { go: 4 },
    // the En attack timeline (events): the vehicle rates the invented IpbDoctrine's day figures, the assault pace invented
    tankKmh: { go: 22, slow: 14 }, enemyAssaultMinPer100m: { value: 2.5, prepared: 4 },
  },
  // the En attack timeline (events): every figure invented (not IBB's, MIB's or IC's); the En FUP distances are multiples of
  // 200 m so the half-GO ways below split evenly; the Foxland foot rate set to the GO rate so it changes nothing
  enemy: {
    basis: 'D', src: 'Invented Book p 8', footKmhFoxland: 4,
    types: { inf: { profile: 'dismounted', fupFromFdlM: { doctrine: 'attack.fupFromObjM' } }, mech: { profile: 'tracked', fupFromFdlM: { doctrine: 'attack.tankFupFromObjM' } } },
    quickAttackMin: { 15: [25, 50], 16: [55, 90] },
  },
  cpen: { basis: 'D', src: 'Invented Book p 9', decisionH: [1.25, 2] },
  // Phase 11: a crossing block in PlanDoctrine's shape, every figure invented (not IBB Annex Q's)
  crossing: {
    basis: 'D', src: 'Invented Book p 7',
    boat: { men: 10, crew: 2, roundTripMinPer30m: 12, perDiv: 40 },
    boatsPerBn: 25, coyMen: 120, bnHqMen: 70,
    rafts: { list: [
      { label: 'Light raft', by: 'infantry', crew: 4, load: 'jeeps', buildMin: [25, 35, 40], tripMin: 12 },
      { label: 'Class 50 raft', by: 'engineers', crew: 8, load: 'tanks', buildMin: [70, 100, 130], tripMin: 60 },
    ] },
    bridges: {
      list: [
        { label: 'Light Br (Cl 9)', cls: 9, spans: [{ m: 40, pls: 2, h: [1.5, 2, 2.5] }, { m: 100, pls: 3, h: [2.5, 3.25, 4.5] }, { m: 140, pls: 4, h: [4, 5, 7] }], heldM: { infDiv: 100, armdDiv: 140, corps: 140 } },
        { label: 'Heavy Br (Cl 50)', cls: 50, spans: [{ m: 40, pls: 3, h: [2, 2.75, 3.5] }, { m: 100, pls: 4, h: [4, 5, 6] }], heldM: { infDiv: 40, armdDiv: 100, corps: 100 } },
      ],
      seatsM: 12,
    },
    sqnTanks: 12,
    breach: { laneM: 100, hours: { none: [3, 4, 5], viper: [1, 1.5, 2] } },
    lanesH: [3, 3.5], light: 'dark', enemyMinefieldM: [500, 600], nightH: 11, bridgeLayerMaxM: 20, waveGapMin: 5,
  },
};
writeFileSync(join(out, 'PlanDoctrine.json'), JSON.stringify(planDoc, null, 1));
const frame = { anchor: { x: 0, y: 0 }, bearing: 0, k: 1, pivot: { x: 0, y: 0 } };
const footGoing = { nogo: new Set([2]), caution: new Set([1]) };
const attacks = [];
for (let k = 0; k < 12; k++) {
  const night = k % 2 === 1;
  // the last two Objs are deep enough that the walk through them outlasts the fighting figure
  const nm = 6 + Math.floor(rnd() * 45), ns = 1 + Math.floor(rnd() * 4), na = 3 + Math.floor(rnd() * 12), no = k >= 10 ? 32 + Math.floor(rnd() * 10) : 2 + Math.floor(rnd() * 14);
  const going = [];
  for (let i = 0; i < nm + ns + na + no; i++) going.push(k < 2 ? 'go' : rnd() < 0.35 ? 'slow' : 'go');
  const F = nm * 100, S = F + ns * 100, E = S + na * 100, top = E + no * 100;
  const ground = {
    cls: (x, y) => { const i = Math.floor(y / 100); return going[i] === 'slow' ? 1 : 0; },
    elev: () => NaN, going: () => footGoing, label: () => '',
  };
  const P = (x, y) => ({ x, y });
  const res = {
    recipe: {},
    items: [
      { role: 'assy', pts: [P(0, 0)] }, { role: 'fup', pts: [P(0, F)] }, { role: 'sl', pts: [P(-150, S), P(150, S)] },
      { role: 'axis', pts: [P(0, S), P(0, E)] }, { role: 'obj', pts: [P(-200, E), P(200, E), P(200, top), P(-200, top)] },
    ],
  };
  const h = A.attackTimes(res, frame, ground, { plan: planDoc, ocoka: {} }, 'plains', night, null);
  attacks.push({
    name: `attack ${k}${night ? ' by night' : ''}`, night, going, marchM: F, toSlM: ns * 100, assaultM: na * 100, objDepthM: no * 100, objWidthM: 400,
    out: { leaveMin: -h.leaveBeforeH, onObjMin: h.objAt, doneMin: h.doneAt, fightMin: h.fightMin },
  });
}

// ── Phase 10: the withdrawal by night. PlanWithdrawal.findWithdrawal (the plan check) on an invented class grid in plan
// metres round a real place: its routes back on foot (round NO-GO, timed at the night foot rate: routes[].min) and its
// Before daylight row (the time of final abandonment, then the hop to the Int Posn at the night vehicle rate, against
// tonight's civil twilight at the old posn). GeoCore times the same routes (lon / lat) and the same hop with its own
// rates and its own twilight (TestAgreementWithdrawal in internal/wargame/model). The programme and the rates are the
// invented PlanDoctrine's above (the night foot rate 3 and the night vehicle rate 18 the invented IpbDoctrine's night GO
// figures). ──
const W = await import('../../MS/Engines/DeploymentBuilder/PlanWithdrawal.ts');
const PF = await import('../../MS/Engines/DeploymentBuilder/PlanFit.ts');
const MG = await import('../../MS/Engines/MovementGuide/MovementGuideScan.ts');
const RM = 6378137;
const mercOf = (lon, lat) => ({ x: (lon * Math.PI * RM) / 180, y: RM * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) });
const withdrawals = [];
const PLACES = [
  [74.6, 32.4, '2026-12-10'], [71.5, 29.2, '2026-06-21'], [73.1, 33.6, '2026-03-20'], [67.0, 24.9, '2026-09-23'],
  [70.3, 28.4, '2026-01-15'], [72.4, 34.8, '2026-07-01'], [74.3, 31.5, '2026-11-01'], [66.9, 30.2, '2026-05-10'],
];
PLACES.forEach(([lon, lat, date], k) => {
  // the grid: 50 m cells, x -2000..2000, y -500..(the walk back + 500); NO-GO blobs between the Coys and their EPs
  const res = 50, X0 = -2000, Y0 = -500;
  const walkM = 1500 + Math.floor(rnd() * 8) * 600; // 1.5 to 5.7 km to the EPs
  const w = 80, h = Math.ceil((walkM + 1000) / res);
  const g = grid(w, h);
  for (let b = 0; b < 6; b++) {
    const cx = 10 + Math.floor(rnd() * (w - 20)), cy = 14 + Math.floor(rnd() * Math.max(1, h - 30)), r = 2 + Math.floor(rnd() * 5);
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      g.cls[y * w + x] = 2;
    }
  }
  const P = (x, y) => ({ x, y });
  // the Coys' posns and their EPs kept on open ground (the blobs are cleared round them)
  for (const p of [P(-900, -100), P(900, -100), P(-900, walkM), P(900, walkM)]) {
    const cx = Math.floor((p.x - X0) / res), cy = Math.floor((p.y - Y0) / res);
    for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x >= 0 && y >= 0 && x < w && y < h) g.cls[y * w + x] = 0;
  }
  const hopM = 6000 + Math.floor(rnd() * 15) * 4000 + (k === 1 ? 80000 : 0); // the Int Posn's middle behind the front; one long hop in June, past first light
  const recipe = { id: 'parity-wdr', layout: 'night', echelon: '16', task: 'withdrawal', slots: [
    { role: 'fwdL', kind: 'fwd' }, { role: 'fwdR', kind: 'fwd' }, { role: 'rtA', kind: 'line' }, { role: 'rtB', kind: 'line' },
    { role: 'epA', kind: 'point' }, { role: 'epB', kind: 'point' }, { role: 'intPosn', kind: 'area' }] };
  const box = (cx, cy, hw, hh) => [P(cx - hw, cy - hh), P(cx + hw, cy - hh), P(cx + hw, cy + hh), P(cx - hw, cy + hh)];
  const sres = { recipe, items: [
    { role: 'fwdL', label: 'A Coy', pts: box(-900, 0, 300, 100) }, { role: 'fwdR', label: 'B Coy', pts: box(900, 0, 300, 100) },
    { role: 'rtA', label: 'Route A', pts: [P(-900, -100), P(-900, walkM)] }, { role: 'rtB', label: 'Route B', pts: [P(900, -100), P(900, walkM)] },
    { role: 'epA', label: 'EP A Coy', pts: [P(-900, walkM)] }, { role: 'epB', label: 'EP B Coy', pts: [P(900, walkM)] },
    { role: 'intPosn', label: 'Int Posn', pts: box(0, hopM, 1500, 400) },
  ] };
  const anchor = mercOf(lon, lat);
  const f = { anchor, bearing: 0, k: 1 / Math.cos((lat * Math.PI) / 180), pivot: P(0, 0) };
  const cellOf = (wpt) => { const l = PF.toLocal(f, wpt); return [(l.x - X0) / res, (l.y - Y0) / res]; };
  const foot = going([2], []);
  const ground = {
    cls: (x, y) => { const [cx, cy] = cellOf({ x, y }).map(Math.floor); return cx < 0 || cy < 0 || cx >= w || cy >= h ? null : g.cls[cy * w + cx]; },
    elev: () => NaN, going: () => ({ nogo: new Set([2]), caution: new Set() }), label: () => '', pending: () => false,
    avenues: (from, to, frontageM) => {
      const [sx, sy] = cellOf(from), [tx, ty] = cellOf(to);
      const a = O.findAvenue({ w, h, cls: g.cls, res }, sx, sy, tx, ty, { going: foot, frontageM });
      if (!a.reached) return [];
      const path = [];
      for (let i = 0; i < a.path.length; i += 2) path.push(PF.toWorld(f, P(X0 + a.path[i] * res, Y0 + a.path[i + 1] * res)));
      return [{ path, lengthM: a.lengthM }];
    },
  };
  const read = W.findWithdrawal(sres, f, ground, { plan: planDoc, ocoka: {} }, { date, terrain: 'plains' });
  const day = read.rows.find((r) => r.name === 'Before daylight');
  const lights = /last light (\d{4}), first light (\d{4})/.exec(day?.reason ?? '');
  withdrawals.push({
    name: `withdrawal ${k} (${date})`, date, utcOffsetH: 5, w, h, res, x0: X0, y0: Y0, cls: Array.from(g.cls),
    // the old posn's front, where the light is read (the plan check's point)
    front: MG.mercToLngLat(PF.toWorld(f, P(0, -100)).x, PF.toWorld(f, P(0, -100)).y),
    routes: read.routes.map((r) => ({ label: r.label, lengthM: r.lengthM, min: r.min,
      ptsM: read.paths[r.role].map((p) => [p.x, p.y]), pts: read.paths[r.role].map((p) => { const q = PF.toWorld(f, p); return MG.mercToLngLat(q.x, q.y); }) })),
    hopM: hopM + 100, denialMin: planDoc.withdrawal.programmeMin.denial, finalAfterMin: 30,
    out: { endMin: day?.m ?? null, st: day?.st ?? null, lastLight: lights?.[1] ?? null, firstLight: lights?.[2] ?? null },
  });
});

// ── Phase 11: the water crossing. PlanCrossing (the plan check's Annex Q timeline, the engineers starting at H) through
// PlanFit.fitLayout on the planbuilder crossing test's synthetic canal (tools/planbuilder-test/crossing.mjs: straight,
// banks 15 m, flat land) at several widths, by day, moonlight and dark night, a Bn two up, with and without the En
// minefield; GeoCore's TestAgreementCrossing prepares its crossing model on the same width, bridge-site gap and
// figures (the invented crossing block above, the only figures the timeline reads) and requires the same times. The
// layout itself is solved in memory on the library's own recipe and figures (where the posns go, not when): nothing of
// them is written; only the widths read off the synthetic canal and the times from the invented block are. ──
const crossings = [];
{
  const realDoc = { plan: { ...lib('MS/Data/PlanDoctrine.json'), crossing: planDoc.crossing }, ocoka: lib('MS/Data/OcokaDoctrine.json') };
  const xctx = { doc: realDoc, symbols: lib('MS/Data/Symbols.json') };
  const WRx = WG.waterRulesFrom(lib('MS/Data/MovementDoctrine.json'));
  const rulesX = lib('MS/Data/terrain-bundle/rules.json');
  const goingOf = (pr) => ({ nogo: new Set(rulesX.profiles[pr].nogo), caution: new Set(rulesX.profiles[pr].caution ?? []) });
  const O0 = MGS.lngLatToMerc(73.0, 30.5), sc0 = MGS.scaleAt(O0[1]);
  const at = (e, n) => [O0[0] + e / sc0, O0[1] + n / sc0];
  const nOf = (x, y) => (y - O0[1]) * sc0;
  const groundFor = (wM) => {
    const half = wM / 2;
    const cls = (x, y) => { const a = Math.abs(nOf(x, y)); return a < half ? 20 : a <= half + 15 ? 24 : 2; };
    const elev = (x, y) => { const a = Math.abs(nOf(x, y)); return a < half ? 201.5 : a <= half + 15 ? 203 : 200; };
    const canal = [...at(-8000, 0), ...at(8000, 0)];
    const probe = {
      resM: 30, cls, elev, bld: () => 0, sight: () => 0, people: () => 100, roads: () => [],
      raster: () => 0, sight2: () => ({ p: 0, pTerrain: 0 }), features: () => [],
      lines: (x, y, r, kinds) => [{ kind: 'canal', xy: canal, attrs: { n: 'Test Canal', t: 'MainCanal', w: wM, dp: 3, bl: 2, br: 2, b: 2 } }].filter((l) => kinds.has(l.kind) && MGS.distToLine([x, y], l.xy) <= r + 50),
      going: goingOf, classLabel: (c) => `Class ${c}`, takePending: () => false,
    };
    return { cls, elev, going: goingOf, label: probe.classLabel, sight: () => 0, pending: () => false, dataLine: () => 'synthetic', mov: () => probe };
  };
  const bn = lib('MS/Data/Deployments/Recipes/bn-cross-two-up.json');
  for (const wM of [24, 60, 90, 135]) {
    for (const mf of [false, true]) {
      const recipe = mf ? PX.withMinefield(bn, realDoc) : bn;
      const byLight = {};
      let widthM = null, gapM = null, depthM = null;
      for (const light of ['day', 'moon', 'dark']) {
        const fl = PFit.fitLayout({ recipe, ctx: xctx, opts: {}, ground: groundFor(wM), anchor: { x: at(0, -100)[0], y: at(0, -100)[1] }, bearing: 0, threat: null, waterRules: WRx, light, month: 1 });
        const x = fl?.fit?.crossing;
        if (!x) throw new Error(`crossing ${wM} m ${light}: the plan check read no crossing`);
        widthM = x.obstacle.widthM;
        gapM = x.bridges?.[0]?.widthM ?? widthM;
        const t = (re) => x.times.find((q) => re.test(q.label))?.atMin ?? null;
        byLight[light] = {
          cCoyEnterMin: t(/^C Coy \(2nd wave\)/), bnAcrossMin: t(/^Bn across/), raftMin: t(/ready \(RRs, jeeps\)$/),
          bridgeMin: t(/^Light Br \(Cl 9\) open/), tankBrMin: t(/^Tanks across \(Cl 50 bridge\)/),
          tank1Min: t(/^First tank across \(Cl 50 raft\)/), tanksMin: t(/^A tank Sqn across/), lanesMin: t(/^Vehicle lanes/),
        };
      }
      if (mf) depthM = recipe.slots.find((q) => q.role === 'enMf').shape.rect.hM;
      crossings.push({ name: `crossing ${wM} m${mf ? ', En minefield' : ''}`, widthM, gapM, holder: 'infDiv', minefieldDepthM: depthM, nextPlMin: 100, out: byLight });
    }
  }
}

// ── Phase 12: the advance's march. PlanAdvance.advanceSerial (the serial the plan check's March row moves) through the
// Move Planner's road engine (MoveRoad.simulate) on invented marches: a straight axis north from a real place, the head
// at the SP at H (an invented local time), invented road rules (the column speeds with tanks on a good road, the halts
// after each run of driving, every third a long one), by the light at the head (civil twilight). GeoCore's
// TestAgreementAdvance times the same marches with the advance model's own march (advMarch) on stretches all on a good
// road, by its own light at the SP, and requires the head at each point and at the end within 1 min an hour. ──
const PA = await import('../../MS/Engines/DeploymentBuilder/PlanAdvance.ts');
const MR = await import('../../MS/Engines/MovePlanner/MoveRoad.ts');
const MT = await import('../../MS/Engines/MovePlanner/MoveTime.ts');
const advR = MR.roadRulesFrom({ road: {
  speeds: { allTypes: { good: [24, 18], hilly: [18, 12], bad: [16, 12] }, exclTanks: { good: [36, 28], hilly: [26, 18], bad: [22, 16] } },
  density: { byKind: { road: { day: 15, night: 25 } } },
  halts: { short: { runMin: 110, haltMin: 10 }, long: { every: 3, haltMin: 30 } },
} });
const [advDay, advNight] = MR.speedFor('good', true, advR);
const advances = [];
[
  [74.3, 31.5, '2026-12-04', '05:00'], [73.1, 33.6, '2026-03-20', '16:30'], [71.5, 29.2, '2026-06-21', '18:40'],
  [67.0, 24.9, '2026-09-23', '06:00'], [70.3, 28.4, '2026-01-15', '04:10'], [72.4, 34.8, '2026-07-01', '13:00'],
  [74.6, 32.4, '2026-12-10', '16:00'], [66.9, 30.2, '2026-05-10', '03:30'], [68.4, 26.3, '2026-02-02', '17:20'],
  [73.0, 30.6, '2026-10-30', '09:00'],
].forEach(([lon, lat, date, hLocal], k) => {
  // 15 to 90 km; the last one 160 km by day (two short halts and a long one)
  const lengthM = k === 9 ? 160000 : 15000 + Math.floor(rnd() * 6) * 15000;
  const path = [];
  for (let s = 0; s < lengthM; s += 5000) path.push([lon, lat + s / 111195]);
  path.push([lon, lat + lengthM / 111195]);
  const clock = MT.clockFrom(date, 300);
  const light = new MT.LightBook(clock, 'civil');
  const H = MT.atLocal(clock, 0, MT.parseHHMM(hLocal));
  const probe = MR.simulate(PA.advanceSerial('adv', 'Adv Gd', 20, path, H, [], advR), light, advR);
  const pts = [0.2 + rnd() * 0.2, 0.45 + rnd() * 0.2, 0.7 + rnd() * 0.25].map((f, i) => ({ name: `P${i + 1}`, s: Math.round(probe.lengthM * f) }));
  const run = MR.simulate(PA.advanceSerial('adv', 'Adv Gd', 20, path, H, pts, advR), light, advR);
  const min = (s) => (MR.dueAt(run, s) - H) / 60000;
  advances.push({
    name: `advance ${k} (${date} ${hLocal})`, date, hLocal, utcOffsetH: 5, sp: [lon, lat], lengthM: run.lengthM,
    speeds: [advDay, advNight], halts: { runMin: advR.shortRunMin, haltMin: advR.shortHaltMin, longEvery: advR.longEvery, longMin: advR.longHaltMin },
    points: pts.map((q) => q.s),
    out: { headMin: pts.map((q) => min(q.s)), endMin: min(run.lengthM), halts: run.stops.filter((x) => x.kind === 'SH' || x.kind === 'LH').map((x) => x.kind) },
  });
});

// ── Phase 13: the covering troops' battle. PlanCtps.ctpsRows (the plan check's C Tps rows) on a BG layout with 1 to 4
// DLs, an invented shallow manoeuvre time each: its Delay row gives each DL held until the En's shallow manoeuvre turns
// it (SZB p 19 para 31), the En's march not counted. TestAgreementCoveringTroops lays the same number of DLs across the
// En's approach on the test bundle, holds each by the book's turn with the same time (a scenario input) and requires the
// delay gained (the En at the BHOL held less the same march unheld) to equal the row to the minute. ──
const CT = await import('../../MS/Engines/DeploymentBuilder/PlanCtps.ts');
const ctps = [];
[[1, 3], [2, 2.5], [3, 3.5], [4, 2]].forEach(([n, sh]) => {
  const items = [{ role: 'catA', label: 'A CAT', pts: [{ x: -4000, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 1500 }, { x: -4000, y: 1500 }] }];
  for (let k = 1; k <= n; k++) items.push({ role: `dl${k}`, label: `DL ${k}`, pts: [{ x: -11000, y: 1500 - (k - 1) * 8000 }, { x: 11000, y: 1500 - (k - 1) * 8000 }] });
  const recipe = { id: 'bg-ctps-two-up', layout: 'ctps-two-up', echelon: '17', slots: [{ role: 'catA', kind: 'fwd' }], wdrDelayH: 6 };
  const doc = { plan: { securityZone: { ctps: { enShallowH: { value: sh, basis: 'D', src: 'Invented Book p 19' }, enDeepH: { value: 2 * sh, basis: 'D', src: 'Invented Book p 19' } } } }, ocoka: {} };
  const row = CT.ctpsRows(items, recipe, doc).find((r) => r.name === 'Delay');
  if (!row || typeof row.m !== 'number') throw new Error(`no Delay row for ${n} DLs`);
  ctps.push({ name: `${n} DL${n > 1 ? 's' : ''}, shallow manoeuvre ${sh} h`, dls: n, shallowH: sh, out: { delayH: row.m } });
});

// ── The En attack timeline (5 Dec 2026). PlanWhatIf.enemyTimeline (the plan check's events of the En attack on one
// approach, minutes from the En start) on a straight approach north to Own FDL, the going GO, SLOW-GO or half and half
// in 100 m stretches, the En on foot or in vehicles, a Coy or a Bn, some marked inside the En FUP distance (contact at
// once). TestAgreementEvents times the same approach with the service's own rates (the invented IpbDoctrine's day
// figures, which the invented PlanDoctrine's above repeat) and its event clock (model.enEvents) at book rates and
// requires each event within 1 min. The climb in the mountains is not among the cases (the plan check reads it off its
// own elevation sampling). ──
const PW = await import('../../MS/Engines/DeploymentBuilder/PlanWhatIf.ts');
const events = [];
{
  const dset = { plan: planDoc, ocoka: {} };
  const decisionH = planDoc.cpen.decisionH;
  const cpenDueMin = Math.round(60 * decisionH[0]);
  let k = 0;
  for (const type of ['inf', 'mech']) {
    const fupM = type === 'inf' ? planDoc.attack.fupFromObjM[0] : planDoc.attack.tankFupFromObjM[0];
    for (const ech of ['15', '16']) {
      for (const goPct of [100, 0, 50]) {
        for (const inside of [false, true]) {
          // a length in 200 m steps: from 1.2 to 11 km past the FUP, or short of the FUP distance (marked inside it)
          const L = inside ? 200 * (1 + Math.floor(rnd() * (fupM / 200 - 1))) : fupM + 200 * (6 + Math.floor(rnd() * 50));
          const going = [];
          for (let i = 0; i < L / 100; i++) going.push(goPct === 100 ? 'go' : goPct === 0 ? 'slow' : i % 2 === 0 ? 'go' : 'slow');
          const path = [{ x: 0, y: 0 }, { x: 0, y: L }], at = { x: 0, y: L };
          // as the what-if's eOpts: set back to the En FUP when marked inside it, the assault pace from the FUP on
          const toFdl = PW.runTo(frame, path, at).m;
          const opts = { padM: Math.max(0, fupM - toFdl), fupAtM: toFdl - fupM };
          const t = PW.enemyTimeline(frame, dset, { id: `A${++k}`, main: true, path, goPct }, at, { echelon: ech, type, source: 'user' }, 'plains', opts, cpenDueMin);
          if (!t) throw new Error(`no timeline for ${type} ${ech} ${goPct}`);
          events.push({ name: `${type} ${ech === '15' ? 'Coy' : 'Bn'} GO ${goPct} %, ${L} m${inside ? ' (inside the FUP distance)' : ''}`, profile: type === 'inf' ? 'dismounted' : 'tracked', echelon: ech, lengthM: L, going, out: { e1: t.e1, e2: t.e2, e3: t.e3, e4: t.e4 } });
        }
      }
    }
  }
}

writeFileSync(join(out, 'cases.json'), JSON.stringify({ about: 'Wargame agreement fixtures, invented; written by tools/wargame-test/fixtures.mjs', ways, rates, blockers, sights, attacks, withdrawals, crossings, advances, ctps, events }));
const nLines = sights.reduce((s, x) => s + x.lines.length, 0);
console.log(`${ways.length} ways, ${rates.length} rate cases, ${nLines} lines of sight, ${attacks.length} attacks, ${withdrawals.length} withdrawals, ${crossings.length} crossings, ${advances.length} advances, ${ctps.length} C Tps battles and ${events.length} En attack timelines written to ${out}`);
