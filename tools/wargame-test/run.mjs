// run.mjs -- the Wargame board's pure parts (MS/Engines/Wargame): the scenario builder on the plan fixtures, the
// formatting of findings and runs, the data-match light, and the contract constants.
//   node tools/wargame-test/run.mjs                     (add --quiet to print only failures and the summary)
//   WARGAME_TEST_URL=http://127.0.0.1:8749/wargame node tools/wargame-test/run.mjs
//     also sends the scenario built from the Bn Def sample to a running wargame service: validate, then a run of 1
//     (book rates) and a run streamed to its end. Skipped when unset.
// Synthetic inputs only (invented check rows, approaches and findings); nothing from the ORBAT. Exit code 1 on a failure.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

register('../movement-test/hooks.mjs', import.meta.url);
const K = await import('../../MS/Engines/DeploymentBuilder/PlanCheck.ts');
const C = await import('../../MS/Engines/Wargame/WargameContract.ts');
const S = await import('../../MS/Engines/Wargame/WargameScenario.ts');
const F = await import('../../MS/Engines/Wargame/WargameFormat.ts');
const X = await import('../../MS/Engines/Wargame/WargameExampleScene.ts');

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const quiet = process.argv.includes('--quiet');
const json = (p) => JSON.parse(readFileSync(resolve(repo, p), 'utf8'));
let fails = 0, n = 0;
function check(name, ok, info = '') {
  n++;
  if (!ok) fails++;
  if (!ok || !quiet) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
}

const R = 6378137;
const merc = (lon, lat) => ({ x: (lon * Math.PI * R) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) });
const OPTS = {
  dataset: { bundle: 'pk', orbat: 'pk', doctrine: 'pams' }, hLocal: '05:30', dDay: '2026-12-04', utcOffsetH: 5,
  fromH: -6, toH: 24, ground: 'dry', pWet: null, visibility: 'odds',
};

// ── contract ──
check('contract number is 1', C.CONTRACT === 1);

// ── formatting ──
check('odds as n in 10', F.oddsText({ n: 8, of: 10 }) === '8 in 10' && F.oddsText(null) === null);
check('H+2:10 from 2.17 h', F.hClock(2.17) === 'H+2:10', F.hClock(2.17));
check('H-1:00 and H', F.hClock(-1) === 'H-1:00' && F.hClock(0) === 'H' && F.hClock(null) === null);
check('local clock from H 05:30', F.localClock(2.17, '05:30') === '07:40', F.localClock(2.17, '05:30'));
check('local clock over midnight', F.localClock(20, '05:30') === '01:30 +1d' && F.localClock(-6, '05:30') === '23:30 -1d', `${F.localClock(20, '05:30')} / ${F.localClock(-6, '05:30')}`);
check('1,000 the same on every machine', F.count(1000) === '1,000' && F.count(1234567) === '1,234,567');
check('escape', F.esc('<b a="1">&\'') === '&lt;b a=&quot;1&quot;&gt;&amp;&#39;');
check('rests on: book run', F.restsOn({ basedOn: 1, steady: false }) === 'Book rates, one run');
check('rests on: too few for odds', F.restsOn({ basedOn: 30, steady: false }, { oddsFromRuns: 100 }, true) === 'From 30 runs, odds not yet shown');
check('rests on: tightening', F.restsOn({ basedOn: 300, steady: false }, { oddsFromRuns: 100 }, true) === 'From 300 runs, still tightening');
check('rests on: steady', F.restsOn({ basedOn: 1000, steady: true }, { oddsFromRuns: 100 }) === 'Steady at 1,000 runs');
check('rests on: nothing yet', F.restsOn(null, null, true).startsWith('Working out run 0'));
check('status words', F.statusText({ status: 'done', stopped: true, basedOn: 30 }) === 'Stopped here at 30 runs'
  && F.statusText({ status: 'running', stage: 'runs', done: 340, of: null }) === 'Running: 340 runs'
  && F.statusText({ status: 'failed', message: 'interrupted' }) === 'Failed: interrupted');
const set = {
  rev: 4, basedOn: 30, steady: false, book: false,
  courses: [{ id: 'A', label: 'Two up', stopped: false }, { id: 'B', label: 'One up', stopped: true, why: 'Failed gate: Frontage.' }],
  findings: [
    { id: 'g1', kind: 'gate', course: 'A', gate: { name: 'Frontage', st: 'pass' } },
    { id: 'g2', kind: 'gate', course: 'A', gate: { name: 'Reserve reach', st: 'warn' } },
    { id: 'g3', kind: 'gate', course: 'B', gate: { name: 'Frontage', st: 'fail' } },
  ],
};
const tally = F.gateTally(set);
check('gate tally per course', tally.length === 2 && tally[0].pass === 1 && tally[0].warn === 1 && tally[1].fail === 1 && tally[1].stopped);
check('gate tones', F.gateTone('pass') === 'go' && F.gateTone('warn') === 'slow' && F.gateTone('fail') === 'nogo' && F.gateTone('unchecked') === 'chk');

// ── data-match light ──
const info = {
  data: {
    bundles: { pk: { name: 'x', built: '2026-11-20T16:07:51Z', dataVersion: 2, network: 'abc', profiles: [] } },
    orbats: { pk: { version: 3, stamp: 'st1' } },
    doctrine: { pams: { files: { 'IpbDoctrine.json': { version: '1', stamp: 'd1' }, 'GunDoctrine.json': { version: '1', stamp: 'd2' } } } },
  },
};
const local = {
  bundle: { built: '2026-11-20T16:07:51Z', dataVersion: 2, network: 'abc' },
  orbat: { version: 3, stamp: 'st1' },
  doctrine: { 'IpbDoctrine.json': { version: '1', stamp: 'd1' }, 'GunDoctrine.json': { version: '1', stamp: 'd2' } },
};
const keys = { bundle: 'pk', orbat: 'pk', doctrine: 'pams' };
check('data and rules match', F.dataMatch(info, local, keys).state === 'match');
const m2 = F.dataMatch(info, { ...local, doctrine: { ...local.doctrine, 'GunDoctrine.json': { version: '1', stamp: 'zz' } } }, keys);
check('a doctrine file that differs is named', m2.state === 'differs' && m2.lines.some((l) => l.includes('GunDoctrine.json')), m2.lines.join(' '));
const m3 = F.dataMatch(info, { ...local, bundle: { ...local.bundle, built: 'other' } }, keys);
check('a bundle built at another time differs', m3.state === 'differs' && m3.lines[0].includes('built'));
check('what PAMS8 could not read is not a match', F.dataMatch(info, { bundle: local.bundle }, keys).state === 'unknown');
check('no answer is unknown', F.dataMatch(null, local, keys).state === 'unknown');
check('a dataset the service lacks differs', F.dataMatch(info, local, { ...keys, orbat: 'xx' }).state === 'differs');

// ── geometry helpers ──
const ll = S.toLonLat(merc(70.05, 30.05));
check('Web Mercator to lon/lat', Math.abs(ll[0] - 70.05) < 1e-6 && Math.abs(ll[1] - 30.05) < 1e-6, ll.join(','));
const km2 = S.ringAreaKm2([[70, 30], [70.1, 30], [70.1, 30.1], [70, 30.1]]);
check('area as the service works it out (0.1 deg at 30 N, about 107 km2)', km2 > 100 && km2 < 120, km2.toFixed(1));
const w = S.widthsAtVertices([[70, 30], [70, 30.01], [70, 30.02]], [0, 2223], [900, 500]);
check('widths at the vertices of an avenue', w && w[0] === 900 && Math.abs(w[1] - 700) < 20 && w[2] === 500, String(w));

// ── the scenario from the Bn Def sample (records as Save Plan writes them) ──
const bnDef = K.recordsFromPlanDoc(json('MS/Data/Deployments/Plans/Own/Bn Def.json'));
const built = S.buildScenario({ records: bnDef, options: OPTS });
const sc = built.scenario;
check('Bn Def sample: a scenario is built', !!sc, built.missing.filter((m) => m.blocking).map((m) => m.text).join(' '));
check('Bn Def sample: Own units read', built.counts.own > 0, `own ${built.counts.own}, en ${built.counts.en}`);
check('Bn Def sample: one course, as drawn', sc && sc.courses.length === 1 && sc.courses[0].label === 'As drawn' && sc.courses[0].units.length === built.counts.own);
check('Bn Def sample: every position is [lon, lat] in the bundle\'s frame', sc && sc.units.every((u) => u.at[0] > 59.5 && u.at[0] < 80.5 && u.at[1] > 20.5 && u.at[1] < 37.5));
check('Bn Def sample: an area ring round them', sc && sc.area.ring.length === 4 && S.ringAreaKm2(sc.area.ring) > 1 && S.ringAreaKm2(sc.area.ring) < 2500, sc ? S.ringAreaKm2(sc.area.ring).toFixed(0) : '');
check('Bn Def sample: no plan check said missing, not blocking', built.missing.some((m) => m.id === 'gates' && !m.blocking));
check('Bn Def sample: no En options said in the plan\'s words', built.missing.some((m) => m.id === 'enOptions' && m.text === 'No En options: turn on the Ground Guide, or draw an approach.') || built.counts.options > 0);
check('Bn Def sample: En units carry a confidence', !sc || sc.units.filter((u) => u.side === 'en').every((u) => ['confirmed', 'likely', 'templated'].includes(u.confidence)));
check('Bn Def sample: ids u1.. and e1..', sc && sc.units.every((u, i) => /^[ue]\d+$/.test(u.id)) && new Set(sc.units.map((u) => u.id)).size === sc.units.length);
check('Bn Def sample: contract 1, dataset by key', sc && sc.contract === 1 && sc.data.bundle === 'pk' && sc.clock.dDay === '2026-12-04');
const again = S.buildScenario({ records: bnDef, options: OPTS });
check('the same map gives the same scenario', JSON.stringify(again) === JSON.stringify(built));
const text = JSON.stringify(sc);
check('the scenario carries no ORBAT content', !/"(children|strength|weapons|vehicles|planRangeM)"/.test(text));

// ── a built plan (pbPlanId), its check, an approach, the Aprc's delay ──
const plan = bnDef.map((r, i) => ({ ...r, attrs: i % 5 === 4 ? {} : { pbPlanId: 'pb-1', deploymentName: 'Bn Def two up', pbRole: `r${i}` } }));
const ownSyms = K.readSymbols(plan).filter((s) => s.side === 'own' && S.isUnit(s));
const check1 = {
  task: 'defence',
  rows: [
    { name: 'Frontage', st: 'pass', reason: 'Within the row' },
    { name: 'Reserve reach', st: 'warn', reason: 'One move late', detail: { head: '1 of 2 moves in time', items: ['Res to C Pen: late'], why: 'Long way round.', fix: ['Site the reserve nearer'] } },
    { name: 'Odd', st: 'maybe', reason: '' },
  ],
};
const centre = S.planCentre(plan);
const aa = {
  id: 2, viable: true,
  line: [merc(centre[0], centre[1] + 0.06), merc(centre[0], centre[1] + 0.03), merc(centre[0], centre[1] + 0.005)],
  alongM: [0, 3000, 6000], widthM: [1200, 900, 600], onto: merc(centre[0], centre[1]),
};
const built2 = S.buildScenario({ records: plan, check: check1, apchs: { aas: [aa, { id: 3, viable: false, line: aa.line }] }, limits: { delayH: 6 }, options: OPTS });
const sc2 = built2.scenario;
check('built plan: the course is the plan, by its id', sc2 && sc2.courses.length === 1 && sc2.courses[0].planId === 'pb-1' && sc2.courses[0].label === 'Bn Def two up');
check('built plan: units not in it are left out, and said so', ownSyms.length > sc2.courses[0].units.length ? built2.notes.some((x) => x.includes('not part of a built plan')) : true);
check('built plan: the check rows are its gates', sc2.courses[0].gates.length === 3 && sc2.courses[0].gates[1].detail.fix[0] === 'Site the reserve nearer' && sc2.courses[0].gates[2].st === 'unchecked');
check('built plan: roles kept', sc2.units.filter((u) => u.side === 'own' && sc2.courses[0].units.includes(u.id)).every((u) => /^r\d+$/.test(u.role)));
check('approaches: viable ones only, as [lon, lat] lines', sc2.enOptions.length === 1 && sc2.enOptions[0].avenue.line.length === 3 && sc2.enOptions[0].label === 'Apch 2');
check('approaches: one width per vertex', sc2.enOptions[0].avenue.widthM.length === 3 && sc2.enOptions[0].avenue.widthM[0] === 1200, String(sc2.enOptions[0].avenue.widthM));
check('approaches: onto, and every En unit in the force', !!sc2.enOptions[0].onto && sc2.enOptions[0].force.length === built2.counts.en);
check('approaches: priors not made up, said so', sc2.enOptions[0].prior === undefined && built2.notes.some((x) => x.includes('priors')));
check('the Aprc delay is a delayFor test', sc2.success.length === 1 && sc2.success[0].kind === 'delayFor' && sc2.success[0].forH === 6);
check('the area takes the approach in', S.ringAreaKm2(sc2.area.ring) > S.ringAreaKm2(sc.area.ring));

// two built plans: the gates go to the one checked, the other is said to have none
const two = plan.map((r, i) => (r.attrs.pbPlanId && i % 2 ? { ...r, attrs: { ...r.attrs, pbPlanId: 'pb-2', deploymentName: 'Bn Def three up' } } : r));
const built3 = S.buildScenario({ records: two, check: { ...check1, planId: 'pb-2' }, options: OPTS });
check('two plans: two courses', built3.counts.courses === 2, String(built3.counts.courses));
const withGates = built3.scenario.courses.find((c) => c.gates.length);
check('two plans: the gates go to the plan checked', withGates && withGates.planId === 'pb-2');
check('two plans: the other is said to have no gates', built3.missing.some((m) => m.id.startsWith('gates-') && !m.blocking));

// movers
const sym = (sidc, side = 'own', extra = {}) => ({ id: 'x', key: '', name: '', geo: 'Point', sidc, side, status: sidc[6], hqtf: sidc[7], ech: '15', label: 'X', pts: [merc(70, 30)], base: null, ...extra });
check('mover: armour tracked', S.moverFor(sym('10031000151205000000'), 'own').mover === 'tracked');
check('mover: motorised infantry wheeled', S.moverFor(sym('10031000151211040000'), 'own').mover === 'wheeled');
check('mover: infantry on foot', S.moverFor(sym('10031000151211000000'), 'own').mover === 'dismounted');
check('mover: a tank role tracked', S.moverFor(sym('10032500001514000000', 'own', { pbRole: 'tkLeaguer' }), 'own').mover === 'tracked');
check('mover: unknown En taken as tracked, said assumed', S.moverFor(sym('10062500001514000000', 'enemy'), 'en').mover === 'tracked' && S.moverFor(sym('10062500001514000000', 'enemy'), 'en').assumed);
const builtM = S.buildScenario({ records: bnDef, options: { ...OPTS, movers: ['generic', 'wheeled'] } });
check('movers the bundle lacks are replaced, and said so', builtM.scenario.units.every((u) => ['generic', 'wheeled'].includes(u.mover)) && builtM.notes.some((x) => x.includes('not in the bundle')));

// blocking gaps
const none = S.buildScenario({ records: [], options: OPTS });
check('nothing on the map: no scenario, Own units needed', none.scenario === null && none.missing.some((m) => m.id === 'units' && m.blocking));
check('a bad H blocks', S.buildScenario({ records: bnDef, options: { ...OPTS, hLocal: '25:00' } }).missing.some((m) => m.id === 'clock' && m.blocking));
check('an area larger than the service takes blocks', S.buildScenario({ records: bnDef, options: { ...OPTS, maxAreaKm2: 1 } }).missing.some((m) => m.id === 'area' && m.blocking));
check('ground by the odds without pWet blocks', S.buildScenario({ records: bnDef, options: { ...OPTS, ground: 'odds' } }).scenario === null);
const noDay = S.buildScenario({ records: bnDef, options: { ...OPTS, dDay: '', todayMonth: 3 } });
check('no D Day: the month is today\'s, and said so', noDay.scenario.clock.month === 3 && !noDay.scenario.clock.dDay && noDay.notes.some((x) => x.includes('month')));
check('ORBAT ids dropped without an ORBAT dataset', !JSON.stringify(S.buildScenario({ records: bnDef, options: { ...OPTS, dataset: { bundle: 'pk' } } }).scenario).includes('orbatUnit'));

// the Div Def sample and the 12 Bde fixture build too
for (const [name, p] of [['Div Def', 'MS/Data/Deployments/Plans/Own/Div Def.json'], ['12 Bde Def', 'tools/planbuilder-test/fixtures/Bde Def 12 Bde.json']]) {
  const b = S.buildScenario({ records: K.recordsFromPlanDoc(json(p)), options: OPTS });
  check(`${name}: a scenario is built`, !!b.scenario && b.counts.own > 0, `own ${b.counts.own}, area ${b.scenario ? S.ringAreaKm2(b.scenario.area.ring).toFixed(0) : '-'} km2`);
}

// ── the example scenarios drawn on the map (WargameExampleScene) ──
{
  const idx = json('MS/Data/Wargame/Examples/index.json');
  for (const e of idx.examples) {
    const sc = json(`MS/Data/Wargame/Examples/${e.file}`);
    const f = X.exampleScene(sc);
    const units = f.filter((x) => x.kind === 'unit');
    check(`example ${e.id}: every unit drawn with a 20-digit SIDC`, units.length === sc.units.length && units.every((u) => /^\d{20}$/.test(u.sidc)), `${units.length}/${sc.units.length}`);
    check(`example ${e.id}: own friend, En hostile`, units.every((u) => u.sidc[3] === (u.side === 'en' ? '6' : '3')));
    check(`example ${e.id}: area, avenues and an extent`, f.some((x) => x.kind === 'area') && f.filter((x) => x.kind === 'avenue').length === sc.enOptions.length && !!X.sceneExtent(f));
  }
  const s1 = X.exampleScene(json('MS/Data/Wargame/Examples/ex1-bn-def-plains.json'));
  const u = (id) => s1.find((x) => x.kind === 'unit' && x.id === id);
  check('ex1: Tk Sqn armour Sqn', u('u-tk').sidc === '10031000151205000000', u('u-tk').sidc);
  check('ex1: Bn HQ is an HQ', u('u-hq').sidc.slice(7, 8) === '2', u('u-hq').sidc);
  check('ex1: MIB likely = planned status, mech inf', u('e-2').sidc === '10061010161211020000', u('e-2').sidc);
  check('ex1: Inf Bn confirmed = present', u('e-3').sidc === '10061000161211000000', u('e-3').sidc);
  check('ex1: a three-up Coy marked with its course', u('u-a3').note === 'Course B' && u('u-a').note === 'Course A', `${u('u-a3').note} / ${u('u-a').note}`);
  check('ex1: the Tk move and the minefield drawn', s1.some((x) => x.kind === 'move') && s1.some((x) => x.kind === 'obstacle'));
  check('entity: armd recce is recce, mortar, LAT, mules', X.unitEntity({ orbatUnit: 'armr-recce-sqn' }) === '121300' && X.unitEntity({ orbatUnit: 'inf-pl-std-mor' }) === '130800'
    && X.unitEntity({ orbatUnit: 'inf-coy-lat-jeep' }) === '120400' && X.unitEntity({ orbatUnit: 'inf-pl-mtn-adm', label: 'Adm Pl (mules)' }) === '163600');
}

// ── against a running service (optional) ──
const url = process.env.WARGAME_TEST_URL;
if (url) {
  const base = url.replace(/\/+$/, '');
  const post = async (path, body) => { const r = await fetch(`${base}/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const get = async (path) => { const r = await fetch(`${base}/v1${path}`); return { status: r.status, body: await r.json() }; };
  const inf = await get('/info');
  check('service: info answers contract 1', inf.status === 200 && inf.body.contract === 1);
  const movers = inf.body.data?.bundles?.pk?.profiles ?? null;
  const live = S.buildScenario({ records: plan, check: check1, options: { ...OPTS, movers, maxAreaKm2: inf.body.limits?.maxAreaKm2 } }).scenario;
  const v = await post('/scenarios/validate', live);
  check('service: the built scenario is valid', v.status === 200 && v.body.valid, JSON.stringify(v.body.problems ?? []).slice(0, 300));
  const bad = await post('/scenarios/validate', { ...live, kind: 'raid', units: [{ ...live.units[0], mover: 'hovercraft' }] });
  check('service: an invalid one lists its problems with paths', bad.body.valid === false && bad.body.problems.some((p) => p.path === 'kind') && bad.body.problems.some((p) => p.path === 'units[0].mover'));
  check('service: no file path in the answers', !/[A-Za-z]:\\|\/Projects\//.test(JSON.stringify([inf.body, v.body, bad.body])));
  const one = await post('/runs', { scenario: live, options: { runs: 1, seed: 7 } });
  check('service: a run of 1 starts', one.status === 202 && /^r-\d+$/.test(one.body.run));
  let st = null;
  for (let i = 0; i < 100; i++) {
    st = (await get(`/runs/${one.body.run}`)).body;
    if (st.status !== 'queued' && st.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const fs1 = (await get(`/runs/${one.body.run}/findings`)).body;
  check('service: runs 1 is the book run with no odds', st.status === 'done' && st.basedOn === 1 && fs1.book && fs1.findings.every((f) => f.answer.odds === null));
  check('service: the gates come back as findings', fs1.findings.filter((f) => f.kind === 'gate').length === 3 && fs1.findings[0].gate.st === 'warn', fs1.findings.map((f) => f.gate?.st).join(','));
  check('service: every finding carries a rule, data or decision proof', fs1.findings.every((f) => f.proof.some((p) => ['rule', 'data', 'decision'].includes(p.kind))));
  // the stream, read to its end
  const auto = await post('/runs', { scenario: live, options: { runs: 37, seed: 7 } });
  const resp = await fetch(`${base}/v1/runs/${auto.body.run}/events`);
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = '', events = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, cut); buf = buf.slice(cut + 2);
      const ev = /^event: (.*)$/m.exec(block)?.[1], id = /^id: (.*)$/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1];
      if (ev) events.push({ ev, id: Number(id), data: data ? JSON.parse(data) : null });
    }
    if (events.some((e) => e.ev === 'end')) break;
  }
  const kinds = events.map((e) => e.ev);
  check('service: the stream gives stage, findings with rising rev, then end', kinds[0] === 'stage' && kinds.at(-1) === 'end' && events.every((e, i) => !i || e.id > events[i - 1].id));
  const sets = events.filter((e) => e.ev === 'findings').map((e) => e.data.basedOn);
  check('service: 37 runs exactly, published at the checkpoints', sets.at(-1) === 37 && sets[0] === 1, sets.join(','));
} else if (!quiet) {
  console.log('SKIP  service checks (set WARGAME_TEST_URL to run them)');
}

console.log(`\n${n - fails} of ${n} passed${fails ? `, ${fails} FAILED` : ''}`);
process.exit(fails ? 1 : 0);
