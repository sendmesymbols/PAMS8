// mapgroups.mjs -- the map groups the Intelligent Deployment tab draws round a plan while it is placed
// (MS/Engines/DeploymentBuilder/PlanMapGroups.ts: ⇧1 Fire, ⇧2 Key Gr, ⇧3 Apchs, ⇧6 Obs, ⇧7 Rds, ⇧8 Flanks; X whose).
//   node tools/planbuilder-test/mapgroups.mjs          (add --quiet to print only failures and the summary)
// Plan metres: +y toward the En, +x to the right facing him. A Bn two up: A Coy forward left, B Coy forward right.
import { register } from 'node:module';

register('../movement-test/hooks.mjs', import.meta.url);
const M = await import('../../MS/Engines/DeploymentBuilder/PlanMapGroups.ts');

const quiet = process.argv.includes('--quiet');
let fails = 0, n = 0;
function check(name, ok, info = '') {
  n++;
  if (!ok) fails++;
  if (!ok || !quiet) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
}
const P = (x, y) => ({ x, y });
const rect = (x0, y0, x1, y1) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
const posn = (role, label, kind, ring, elevM = 200) => ({ role, label, kind, ring, centre: P((ring[0].x + ring[2].x) / 2, (ring[0].y + ring[2].y) / 2), elevM });
const figs = { reachM: 2500, nearApchM: 300, fireM: 1189, arcDeg: 30, keyGrN: 3, keyGrM: 4000, heldM: 400, higherM: 10, domM: 1500 };
const posns = [
  posn('a', 'A Coy', 'fwd', rect(-1500, 0, -500, 600)),
  posn('b', 'B Coy', 'fwd', rect(500, 0, 1500, 600)),
  posn('c', 'C Coy', 'depth', rect(-500, -1600, 500, -1000)),
  { role: 'hq', label: 'Bn HQ', kind: 'hq', ring: [], centre: P(0, -800), elevM: 200 },
];
const enApch = {
  id: 'A1', name: 'A1 main', whose: 'en', main: true, path: [P(0, 8000), P(0, 3000), P(-900, 1200), P(-900, 700)],
  chokes: [{ at: P(0, 3000), widthM: 400, label: 'Bridge' }], st: 'pass', text: 'under fire from A Coy',
  crossings: [{ at: P(0, 3000), label: 'Bridge Cl 60+', st: 'pass', word: 'a Cl 60+ bridge' }, { at: P(-900, 1300), label: 'Ford', st: 'warn', word: 'a ford / ferry' }],
};
const ownApch = { id: 'O1', name: 'C Attk to A Coy', whose: 'own', main: true, path: [P(0, -1300), P(-1000, 300)], chokes: [], st: 'pass', text: 'in time',
  crossings: [{ at: P(-500, -500), label: 'Bridge Cl 50-59', st: 'warn', word: 'a Cl 50-59 bridge (the Al-Zarrar crosses; the Al-Khalid and T-80UD need Cl 60)' }] };
const base = {
  task: 'defence', whose: 'en', posns, apchs: [enApch, ownApch],
  high: [
    { at: P(-1000, 300), name: 'Pt 204', elevM: 204, mark: 'VG' },
    { at: P(800, 1500), name: 'Ridge 250', elevM: 250 },
    { at: P(820, 1600), name: 'Ridge 248', elevM: 248 },
    { at: P(-3000, -3000), name: 'Pt 230', elevM: 230 },
    { at: P(0, 9000), name: 'Far hill', elevM: 400 },
    { at: P(2000, -2000), name: 'Low', elevM: 150 },
  ],
  water: [{ pts: [P(-6000, 3000), P(6000, 3000)], name: 'UBDC' }, { pts: [P(-1800, -6000), P(-1800, 6000)], name: 'Nullah' }],
  bridges: [{ at: P(0, 3000), name: 'Br 12' }, { at: P(20000, 0), name: 'Far Br' }, { at: P(600, 2600), name: null }],
  obstacles: [{ pts: [P(-2000, 1500), P(1500, 1500)], name: 'AT Mf', stops: ['armour', 'mech'], side: 'own' }],
  roads: [
    { pts: [P(200, -6000), P(200, 6000)], msr: true, metalled: true, tankable: true, cls: 'primary', name: 'N5' },
    { pts: [P(-6000, -2000), P(6000, -2000)], msr: false, metalled: true, tankable: false, cls: 'secondary', name: '' },
    { pts: [P(-3000, 1700), P(3000, 1700)], msr: false, metalled: false, tankable: false, cls: 'track', name: '' },
    { pts: [P(20000, -6000), P(20000, 6000)], msr: false, metalled: true, tankable: false, cls: 'secondary', name: 'Far Rd' },
  ],
  units: [{ at: P(3000, 300), label: '2 FF' }],
  bdys: [{ pts: [P(-4000, -6000), P(-4000, 6000)], name: 'Lt' }, { pts: [P(-1000, -6000), P(-1000, 6000)], name: 'X' }],
  dead: [P(-900, 1500)], seen: { a: { seen: 7, n: 9 }, b: { seen: 9, n: 9 } }, killingGr: P(-700, 1300),
  figs,
};
const r = M.readMapGroups(base);
const rowOf = (pred) => r.rows.find(pred);
const itemOf = (id) => r.items.find((i) => i.id === id);

// ── the start by task and the keys ─────────────────────────────────────────────────────────────────────────────────
check('defence starts Apchs + Obs', JSON.stringify(M.startGroups('defence')) === '["apch","obs"]');
check('attack starts Apchs + Obs + Rds', JSON.stringify(M.startGroups('attack')) === '["apch","obs","rds"]');
check('defence shows the En apchs first, attack Own', M.startWhose('defence') === 'en' && M.startWhose('attack') === 'own');
check('digits as the Ground Guide: 1 2 3 6 7 8', JSON.stringify(Object.keys(M.GROUP_OF_DIGIT).map(Number)) === '[1,2,3,6,7,8]' && M.GROUP_OF_DIGIT[6] === 'obs');

// ── Apchs: one side at a time ──────────────────────────────────────────────────────────────────────────────────────
check('X en: the En apch drawn, main style', itemOf('apch-A1')?.style === 'apch-en-main');
check('X en: the Own apch left out', !itemOf('apch-O1'));
check('the apch row carries the tab\'s verdict', rowOf((x) => x.id === 'apch-A1')?.st === 'pass');
check('chokes drawn as points with width', itemOf('apch-A1-c0')?.tag === 'Bridge 400 m');
const rOwn = M.readMapGroups({ ...base, whose: 'own' });
check('X own: the Own apch drawn, the En left out', rOwn.items.some((i) => i.id === 'apch-O1' && i.style === 'apch-own-main') && !rOwn.items.some((i) => i.id === 'apch-A1'));
const rNone = M.readMapGroups({ ...base, apchs: [ownApch] });
check('no En apch: an unchecked row pointing at X', /X for the Own/.test(rNone.rows.find((x) => x.id === 'apch-none')?.text ?? ''), rNone.rows.find((x) => x.id === 'apch-none')?.text);

// ── Obs: crossings on the En apch covered by fire or not; the Own apch's class for tanks ───────────────────────────
const brRow = rowOf((x) => x.name === 'Bridge Cl 60+ on A1 main');
check('En crossing 2.4 km out: not covered (fail)', brRow?.st === 'fail', brRow?.text);
const fordRow = rowOf((x) => x.name === 'Ford on A1 main');
check('En ford 700 m from A Coy: under fire (pass)', fordRow?.st === 'pass', fordRow?.text);
check('crossing rows cite the rule', /ATP 2-01.3 p 4-15/.test(brRow?.text ?? ''));
// three bridges of one kind and one verdict on one approach: one row naming the count, lighting all three
const rMany = M.readMapGroups({ ...base, apchs: [{ ...enApch, crossings: [0, 1, 2].map((k) => ({ at: P(0, 2400 + k * 300), label: 'Br Cl not recorded', st: 'unchecked', word: 'a bridge, class not recorded' })) }] });
const manyRows = rMany.rows.filter((x) => /Br Cl not recorded on A1 main/.test(x.name));
check('same kind, same verdict on one apch: one row "3 ×"', manyRows.length === 1 && manyRows[0].name === '3 × Br Cl not recorded on A1 main', manyRows.map((x) => x.name).join(' | '));
check('the merged row lights all three items and gives each distance', manyRows[0]?.item?.split(' ').length === 3 && /, .* and /.test(manyRows[0]?.text ?? ''), manyRows[0]?.text);
const ownX = rOwn.rows.find((x) => x.name === 'Bridge Cl 50-59 on C Attk to A Coy');
check('Own apch crossing: the class verdict for tanks', ownX?.st === 'warn' && /Al-Zarrar/.test(ownX.text), ownX?.text);
const mfRow = rowOf((x) => x.name === 'AT Mf on A1 main');
check('own Mf across the En apch 900 m from A Coy: covered', mfRow?.st === 'pass', mfRow?.text);
check('water drawn and clipped to the reach', r.items.filter((i) => i.style === 'water').every((i) => i.pts.every((p) => Math.abs(p.x) <= 1500 + 2500 + 1)));
check('a far bridge left out, the near one drawn', r.items.some((i) => i.tag === 'Br 12') && !r.items.some((i) => i.tag === 'Far Br'));
check('an unnamed bridge drawn with no tag', r.items.some((i) => i.style === 'crossing' && i.pts[0].x === 600 && i.tag === null));
// water crossed with no crossing read: the UBDC is crossed at (0,3000), where the bridge is: no row
check('water crossed at a bridge: no "confirm the way over" row', !r.rows.some((x) => x.name === 'A1 main over UBDC'));
const r2 = M.readMapGroups({ ...base, apchs: [{ ...enApch, crossings: [] }] });
check('water crossed with no crossing read: unchecked row', r2.rows.find((x) => x.name === 'A1 main over UBDC')?.st === 'unchecked');

// ── Key Gr ─────────────────────────────────────────────────────────────────────────────────────────────────────────
check('VG inside A Coy: held', rowOf((x) => x.name === 'VG Pt 204')?.st === 'pass');
const ridge = rowOf((x) => x.name === 'Ridge 250');
check('Ridge 250 in front of B Coy, +50 m, not held: warn (dominates)', ridge?.st === 'warn' && /dominates B Coy/.test(ridge.text), ridge?.text);
check('Ridge 248 next to it is the same feature: left out', !r.items.some((i) => /Ridge 248/.test(i.tag ?? '')));
check('a hill beyond 4 km left out; a low one left out', !r.items.some((i) => /Far hill|Low/.test(i.tag ?? '')));
check('the tag gives height and rise', r.items.some((i) => i.tag === 'Ridge 250 250 m (+50 m)'));

// ── Rds ────────────────────────────────────────────────────────────────────────────────────────────────────────────
check('MSR drawn and tagged once', r.items.filter((i) => i.style === 'rd-msr' && i.tag === 'MSR N5').length === 1);
check('lateral behind the FDL', r.items.some((i) => i.style === 'rd-lat'));
check('a track inside half the reach drawn', r.items.some((i) => i.style === 'rd-tr'));
check('a far road left out', !r.items.some((i) => i.tag === 'Rd Far Rd' || i.tag === 'Lat Far Rd'));
const tie = rowOf((x) => x.id === 'rds-tie');
check('Bn HQ tied to the MSR 200 m', tie?.st === 'info' && /200 m to the MSR \(N5\)/.test(tie.text), tie?.text);
check('the tie is plan-relative (at rest only)', itemOf('rds-tie')?.rel === true);
check('ground lines are not plan-relative (dimmed while moving)', r.items.filter((i) => i.style === 'rd-msr' || i.style === 'water').every((i) => i.rel === false));

// ── Flanks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const rt = rowOf((x) => x.name === 'Rt flank');
check('Rt: 2 FF 1.5 km from B Coy, beyond the reach: warn', rt?.st === 'warn' && /2 FF/.test(rt.text), rt?.text);
const lt = rowOf((x) => x.name === 'Lt flank');
check('Lt: rests on the Nullah 300 m: pass', lt?.st === 'pass' && /Nullah/.test(lt.text), lt?.text);
const bdyX = rowOf((x) => x.name === 'Bdy X');
check('a Bdy through A Coy: warn', bdyX?.st === 'warn' && /A Coy/.test(bdyX.text), bdyX?.text);
check('the Lt Bdy 2.5 km off: info', rowOf((x) => x.name === 'Bdy Lt')?.st === 'info');
const rOpen = M.readMapGroups({ ...base, units: [], water: [], obstacles: [] });
check('no neighbour and nothing to rest on: open, unchecked', rOpen.rows.find((x) => x.name === 'Rt flank')?.st === 'unchecked');

// ── Fire ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const arc = itemOf('fire-a');
check('A Coy arc from the middle of its front edge', arc && arc.pts[0].x === -1000 && arc.pts[0].y === 600);
check('the arc reaches the fire reach', arc && Math.abs(Math.hypot(arc.pts[1].x + 1000, arc.pts[1].y - 600) - 1189) < 1);
check('dead Gr and KG drawn', !!itemOf('fire-dead0') && itemOf('fire-kg')?.tag === 'KG');
check('arc row with the seen tally', /7 of 9 points/.test(rowOf((x) => x.name === 'A Coy arc')?.text ?? ''));
check('no arc for the depth Coy', !itemOf('fire-c'));

// ── an attack ──────────────────────────────────────────────────────────────────────────────────────────────────────
const atk = M.readMapGroups({
  task: 'attack', whose: 'own',
  posns: [posn('obj', 'Obj', 'obj', rect(-400, 3000, 400, 3500), 210), posn('fup', 'FUP', 'fup', rect(-300, 1500, 300, 1700)), posn('bof', 'BOF', 'bof', rect(1200, 2000, 1600, 2200)), posn('assy', 'Assy', 'assy', rect(-500, -1000, 500, -500))],
  apchs: [], high: [{ at: P(900, 3600), name: 'Pt 260', elevM: 260 }], water: [], bridges: [], obstacles: [], units: [], bdys: [],
  roads: [{ pts: [P(-5000, 4500), P(5000, 4500)], msr: true, metalled: true, tankable: true, cls: 'primary', name: 'N70' }, { pts: [P(-3000, -900), P(3000, -900)], msr: false, metalled: true, tankable: false, cls: 'secondary', name: '' }],
  figs,
});
check('attack: high Gr overlooking the Obj warns', atk.rows.find((x) => x.name === 'Pt 260')?.st === 'warn', atk.rows.find((x) => x.name === 'Pt 260')?.text);
check('attack: the En MSR beyond the Obj named', atk.items.some((i) => i.style === 'rd-en-msr') && !!atk.rows.find((x) => x.id === 'rds-enmsr'));
check('attack: the Assy tied to the Rd', /150 m to a metalled Rd/.test(atk.rows.find((x) => x.id === 'rds-tie')?.text ?? ''), atk.rows.find((x) => x.id === 'rds-tie')?.text);
check('attack: the BOF wedge onto the Obj', !!atk.items.find((i) => i.id === 'fire-bof'));
check('attack: no flank gap rows', !atk.rows.some((x) => /flank/.test(x.name)));

// ── order, counts, helpers ─────────────────────────────────────────────────────────────────────────────────────────
const ranks = r.rows.map((x) => M.GROUP_RANK[x.group]);
check('rows in group order', ranks.every((v, i) => !i || v >= ranks[i - 1]));
const obsSt = r.rows.filter((x) => x.group === 'obs').map((x) => x.st);
check('worst first in a group', obsSt[0] === 'fail', obsSt.join(','));
check('group state is the worst row', M.groupState(r.rows, 'obs') === 'fail' && M.groupState(r.rows, 'rds') === 'info');
check('counts per group', r.count.apch === 2 && r.count.fire >= 3, JSON.stringify(r.count));
const clip = M.clipLine([P(-10, 0), P(10, 0), P(10, 20), P(-10, 20)], { x0: -5, y0: -5, x1: 15, y1: 5 });
check('clipLine cuts a line to the box', clip.length === 1 && clip[0][0].x === -5 && clip[0][clip[0].length - 1].y === 5, JSON.stringify(clip));
const kept = M.declutterTags([{ rank: 2, b: [0, 0, 50, 10] }, { rank: 1, b: [40, 0, 90, 10] }, { rank: 3, b: [200, 0, 250, 10] }, { rank: 0, b: [300, 0, 350, 10] }],
  (t) => ({ x0: t.b[0], y0: t.b[1], x1: t.b[2], y1: t.b[3] }), [{ x0: 290, y0: -5, x1: 400, y1: 20 }]);
check('declutter keeps the lower rank, drops overlaps and blocked', JSON.stringify(kept.map((t) => t.rank)) === '[1,3]', JSON.stringify(kept.map((t) => t.rank)));
{
  const same = [{ rank: 1, n: 'UBDC', x: 0 }, { rank: 2, n: 'UBDC', x: 500 }, { rank: 3, n: 'Koria Minor', x: 900 }];
  const kept = M.declutterTags(same, (t) => ({ x0: t.x, y0: 0, x1: t.x + 60, y1: 12 }), [], (t) => t.n);
  check('declutter names a feature once (key)', kept.map((t) => t.x).join() === '0,900', kept.map((t) => t.n).join());
}

// ── the plan's own labels (the user's pick A, 5 Dec 2026) ─────────────────────────────────────────────────────────
{
  // the placer: free on the anchor ring first; then outward first; null when nothing is free; kept on the screen
  const b0 = M.placeLabel(100, 100, 40, 20, [], [0, 14], null);
  check('placeLabel: centred on the anchor when free', b0 && b0.r === 0 && b0.x0 === 80 && b0.y0 === 90, JSON.stringify(b0));
  const blockAll = [{ x0: 90, y0: 92, x1: 110, y1: 108 }];
  const right = M.placeLabel(100, 100, 40, 20, blockAll, [0, 14, 30], { x: 1, y: 0 });
  check('placeLabel: blocked on the anchor, the outer side first (right)', right && right.r > 0 && right.x0 >= 100, JSON.stringify(right));
  const left = M.placeLabel(100, 100, 40, 20, blockAll, [0, 14, 30], { x: -1, y: 0 });
  check('placeLabel: away from the plan the other way (left)', left && left.x1 <= 100, JSON.stringify(left));
  const up = M.placeLabel(100, 100, 40, 20, blockAll, [0, 14, 30], { x: 0, y: -1 });
  check('placeLabel: outward up the screen (y down)', up && up.y1 <= 100, JSON.stringify(up));
  check('placeLabel: no room is null (the dock lists it)', M.placeLabel(100, 100, 40, 20, [{ x0: -1000, y0: -1000, x1: 1000, y1: 1000 }], [0, 14, 30], null) === null);
  const edge = M.placeLabel(8, 100, 40, 20, [], [0, 14], { x: -1, y: 0 }, { w: 400, h: 300 });
  check('placeLabel: kept inside the screen', edge && edge.x0 >= 4, JSON.stringify(edge));
  check('edgePoint: a leader meets the box at its nearest point', JSON.stringify(M.edgePoint(0, 0, { x0: 10, y0: -5, x1: 50, y1: 5 })) === '{"x":10,"y":0}');
  // the disc on the outline's outer corner, away from the plan's middle
  const sq = [P(-100, -100), P(100, -100), P(100, 100), P(-100, 100)];
  const oc = M.outerCorner(sq, P(0, 0), P(-1000, -1000));
  check('outerCorner: the corner farthest from the plan\'s middle', oc.x === 100 && oc.y === 100, JSON.stringify(oc));
  check('outerCorner: no outline, the middle', JSON.stringify(M.outerCorner([], P(5, 6), P(0, 0))) === '{"x":5,"y":6}');
  // words or marks only
  check('wordsFit: posns 60 px apart show words at 44', M.wordsFit([P(0, 0), P(60, 0), P(0, 60)], 44));
  check('wordsFit: posns 30 px apart are zoomed out', !M.wordsFit([P(0, 0), P(30, 0), P(0, 30), P(30, 30)], 44));
  check('wordsFit: one posn shows words', M.wordsFit([P(0, 0)], 44));
  // one tag a posn
  const ck = [{ name: 'Dominating Gr', st: 'warn' }, { name: 'Moves in time', st: 'fail' }, { name: 'Frontage', st: 'pass' }];
  const mv = [{ id: 'cpen-main', to: 'C Pen posn', st: 'fail', spare: '6 min late' }];
  const t1 = M.posnTag('Res Coy', ck, mv, true);
  check('posnTag: the late move leads (fail before warn), +1 for the warn', t1?.text === 'Res Coy → C Pen posn · 6 min late +1' && t1.st === 'fail' && t1.n === 2 && t1.moves.join() === 'cpen-main', JSON.stringify(t1));
  const t2 = M.posnTag('Res Coy', ck, [], true);
  check('posnTag: no move drawn, Moves in time stands for itself', t2?.text === 'Res Coy · Moves in time +1' && t2.st === 'fail', JSON.stringify(t2));
  const t3 = M.posnTag('A Coy', [{ name: 'Dominating Gr', st: 'warn' }, { name: 'Gr', st: 'warn' }], [], true);
  check('posnTag: same verdict, the first check leads', t3?.text === 'A Coy · Dominating Gr +1', JSON.stringify(t3));
  check('posnTag: nothing fails or warns, no tag', M.posnTag('B Coy', [{ name: 'Gr', st: 'pass' }], [], true) === null);
  const t4 = M.posnTag('Res Coy', ck, mv, false);
  check('posnTag each apart: the worst check alone, the move on its chip', t4?.text === 'Res Coy · Moves in time' && t4.n === 1 && !t4.moves.length, JSON.stringify(t4));
}


console.log(`\n${n - fails}/${n} pass${fails ? `, ${fails} FAIL` : ''}`);
process.exit(fails ? 1 : 0);
