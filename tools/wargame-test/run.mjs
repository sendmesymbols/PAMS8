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
check('odds labelled by what they count (fog is not "In time")', F.oddsLabel('timespace') === 'In time' && F.oddsLabel('weather') === 'Fog' && F.oddsLabel('exposure') === 'Seen on the move' && F.oddsLabel('tracker') === 'Leading option' && F.oddsLabel('newmodel') === 'Odds' && F.oddsLabel(null) === 'Odds');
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

// ── 4 Dec 2026 (the audit): not steady and the cap said, the snapshot a run is gathered from, the readback before Run,
// Compare's "not checked" kept apart from "passed" ──
check('rests on: finished, not steady', F.restsOn({ basedOn: 1000, steady: false }, { oddsFromRuns: 100 }) === 'From 1,000 runs, not steady');
check('rests on: the cap, not steady', F.restsOn({ basedOn: 5000, steady: false }, { oddsFromRuns: 100 }, false, true) === 'From 5,000 runs: the cap, not steady');
check('rests on: a steady set is steady whatever the cap', F.restsOn({ basedOn: 900, steady: true }, { oddsFromRuns: 100 }, false, true) === 'Steady at 900 runs');
check('status: Auto at its cap is not "Done"', F.statusText({ status: 'done', stopped: false, capped: true, basedOn: 5000 }) === "Ended at Auto's cap of 5,000 runs before the findings were steady"
  && F.statusText({ status: 'done', stopped: false, basedOn: 300 }) === 'Done: 300 runs');
{
  const recA = [{ id: 'b', drawEss: { SIDC: 'x', CTRL_PTS: [{ x: 1, y: 2 }] }, attrs: { pbRole: 'fdl', visible: true } }, { id: 'a', drawEss: { SIDC: 'y' }, attrs: {} }];
  const k0 = F.mapKey(recA);
  check('map key: the count first, the same on every call', k0.startsWith('2:') && k0 === F.mapKey(recA));
  check('map key: order and showing / hiding leave it', k0 === F.mapKey([recA[1], { ...recA[0], attrs: { pbRole: 'fdl', visible: false } }]));
  check('map key: a moved point, a changed plan role, a new symbol or one removed change it',
    k0 !== F.mapKey([{ ...recA[0], drawEss: { SIDC: 'x', CTRL_PTS: [{ x: 1, y: 3 }] } }, recA[1]])
    && k0 !== F.mapKey([{ ...recA[0], attrs: { pbRole: 'alt' } }, recA[1]])
    && k0 !== F.mapKey([...recA, { id: 'c', drawEss: {} }]) && k0 !== F.mapKey([recA[0]]));
  const chk = {};
  const snap = { at: 1, source: 'map', map: k0, settings: { dataset: '{"bundle":"pk"}', H: '"05:30"', ground: '["dry",null]' }, aprc: '', guide: true, check: chk };
  const same = { map: k0, settings: { ...snap.settings }, aprc: '', guide: true, check: chk };
  check('stale: nothing changed, nothing said', F.staleReasons(snap, same).length === 0);
  const r = F.staleReasons(snap, { map: 'x', settings: { ...snap.settings, H: '"06:00"', ground: '["wet",null]' }, aprc: '{"by":"07:00"}', guide: false, check: {} });
  check('stale: each change named (symbols, settings by name, the Aprc, the guide, a new plan check)',
    r.length === 5 && r[0] === 'symbols on the map were added, moved, edited or removed' && r[1] === 'settings changed: H, ground'
    && r.some((x) => x.includes("Aprc's H")) && r.some((x) => x.includes('turned off')) && r.some((x) => x.includes('Check my plan')), r.join(' | '));
  const ex = { ...snap, source: 'example' };
  check('stale: an example as written minds only its symbols and the dataset',
    F.staleReasons(ex, { ...same, settings: { ...snap.settings, H: '"06:00"' }, guide: false, check: {}, aprc: 'x' }).length === 0
    && F.staleReasons(ex, { ...same, map: 'x' }).length === 1
    && F.staleReasons(ex, { ...same, settings: { ...snap.settings, dataset: '{"bundle":"x"}' } })[0] === 'settings changed: dataset');
  check('stale: no snapshot (or no reading now), no reasons', F.staleReasons(null, same).length === 0 && F.staleReasons(snap, null).length === 0);

  const psc = {
    clock: { hLocal: '05:30', utcOffsetH: 5, month: 12, fromH: -6, toH: 24 }, conditions: { ground: 'dry', visibility: 'odds' }, data: { bundle: 'pk', orbat: 'pk', doctrine: 'pams' },
    courses: [{ id: 'A', label: 'Two up', gates: [{ st: 'pass' }, { st: 'warn' }, { st: 'unchecked' }] }, { id: 'B', label: 'One up', gates: [] }],
    enOptions: [{ label: 'Main on axis 1', prior: 0.6 }, { label: 'Main on axis 2' }, { label: 'Main on axis 3' }], inputs: [{ path: 'detect.meanTimeMin', value: 6 }], bridges: [],
  };
  const pre = F.preflightRows(psc, { info: null, match: null, runs: 'auto', maxRuns: 5000, seed: 7, sources: { h: 'the default', zone: 'your setting', ground: 'the default', visibility: 'the default', window: 'the default' } });
  const row = (k, rows = pre) => rows.find((x) => x.k === k);
  check('readback: H with its zone and where both came from; H by default flagged', row('H')?.v === '05:30 local (UTC+5)' && row('H')?.note === 'H the default; zone your setting' && row('H')?.warn === true, JSON.stringify(row('H')));
  check('readback: no D Day says the month taken, flagged', row('D Day')?.v === 'None: the month is taken as December' && row('D Day')?.warn === true, row('D Day')?.v);
  check('readback: the window in H and local time', /^H-6:00 to H\+24:00 \(23:30 -1d to 05:30 \+1d\)$/.test(row('Window')?.v ?? ''), row('Window')?.v);
  check('readback: dry ground by default flagged; the data versions not read flagged', row('Ground')?.v === 'Dry in every run' && row('Ground')?.warn === true
    && row('Data')?.warn === true && /service has not answered/.test(row('Data')?.note ?? ''), JSON.stringify([row('Ground'), row('Data')]));
  check('readback: a course no gate judged is "Not checked", flagged, never passed', row('Gates B')?.v.startsWith('Not checked: no gate judged it') && row('Gates B')?.warn === true
    && row('Gates A')?.v === '1 warn, 1 pass, 1 not checked' && !row('Gates A')?.warn, JSON.stringify([row('Gates A'), row('Gates B')]));
  check('readback: En options with no prior share what is left', row('En options')?.v === 'Main on axis 1 60 %; Main on axis 2 20 %; Main on axis 3 20 %' && row('En options')?.note === 'options with no prior share what is left', row('En options')?.v);
  check("readback: runs, seed and the user's figures", row('Runs')?.v === 'Auto: until steady, at most 5,000' && row('Runs')?.note === 'seed 7' && row('Your figures')?.v === 'detect.meanTimeMin = 6');
  const pre2 = F.preflightRows({ ...psc, clock: { ...psc.clock, dDay: '2026-12-04' } }, {
    info: { data: { bundles: { pk: { built: '2026-11-30T10:00:00Z' } }, orbats: { pk: { version: 3 } }, doctrine: { pams: { files: { a: {}, b: {} } } } } },
    match: { state: 'match', lines: [] }, runs: 1, maxRuns: 5000, seed: 7, sources: { dDay: "the Aprc's" } });
  check('readback: with D Day the date and its source; the data with its versions, the same as PAMS8\'s',
    row('D Day', pre2)?.v === '2026-12-04' && row('D Day', pre2)?.note === "the Aprc's" && !row('D Day', pre2)?.warn
    && row('Data', pre2)?.v === 'bundle "pk" built 2026-11-30, ORBAT "pk" v3, doctrine "pams" (2 files)' && row('Data', pre2)?.note === "the same as PAMS8's copies" && !row('Data', pre2)?.warn
    && row('Runs', pre2)?.v === '1 (book rates)', JSON.stringify(row('Data', pre2)));
  check('readback: no scenario, no rows', F.preflightRows(null, { runs: 1, maxRuns: 1, seed: 1 }).length === 0);
  check('compare: failed, not checked (apart or ranked because asked), ranked',
    F.compareStanding({ failed: true, unchecked: true }) === 'failed' && F.compareStanding({ failed: false, unchecked: true }) === 'unchecked'
    && F.compareStanding({ failed: false, unchecked: true, ranked: true }) === 'unchecked-ranked' && F.compareStanding({ failed: false }) === 'ranked');
}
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
check('approaches: priors not made up; one option needs none, so nothing is said', sc2.enOptions[0].prior === undefined && !built2.notes.some((x) => x.includes('priors')));
{ // 7 Dec 2026: the note was the else of the detect test; it is said when two or more options have no priors
  const b2 = S.buildScenario({ records: plan, check: check1, apchs: { aas: [aa, { ...aa, id: 4 }] }, limits: { delayH: 6 }, options: OPTS });
  check('approaches: two options with no priors, said so', b2.scenario.enOptions.length === 2 && b2.scenario.enOptions.every((x) => x.prior === undefined) && b2.notes.some((x) => x.includes('priors')), JSON.stringify(b2.notes));
}
check('the Aprc delay is a delayFor test', sc2.success.length === 1 && sc2.success[0].kind === 'delayFor' && sc2.success[0].forH === 6);
check('the area takes the approach in', S.ringAreaKm2(sc2.area.ring) > S.ringAreaKm2(sc.area.ring));

// two built plans: the gates go to the one checked, the other is said to have none
const two = plan.map((r, i) => (r.attrs.pbPlanId && i % 2 ? { ...r, attrs: { ...r.attrs, pbPlanId: 'pb-2', deploymentName: 'Bn Def three up' } } : r));
const built3 = S.buildScenario({ records: two, check: { ...check1, planId: 'pb-2' }, options: OPTS });
check('two plans: two courses', built3.counts.courses === 2, String(built3.counts.courses));
const withGates = built3.scenario.courses.find((c) => c.gates.length);
check('two plans: the gates go to the plan checked', withGates && withGates.planId === 'pb-2');
check('two plans: the other is said to have no gates', built3.missing.some((m) => m.id.startsWith('gates-') && !m.blocking));

// change B (Wargame_Plan.md): each built plan checked on its own gives each course its own gates and moves
{
  const checkA = { ...check1, rows: [{ name: 'Frontage', st: 'pass', reason: 'A within the row' }] };
  const checkB = { ...check1, rows: [{ name: 'Frontage', st: 'fail', reason: 'B too wide' }, { name: 'Depth', st: 'warn', reason: 'B shallow' }] };
  const b4 = S.buildScenario({ records: two, check: { ...check1, planId: 'pb-2' }, checks: { 'pb-1': checkA, 'pb-2': checkB }, options: OPTS });
  const of = (b, id) => b.scenario.courses.find((c) => c.planId === id);
  check('change B: each course takes its own check\'s gates', of(b4, 'pb-1').gates.length === 1 && of(b4, 'pb-1').gates[0].reason === 'A within the row' && of(b4, 'pb-2').gates.length === 2 && of(b4, 'pb-2').gates[0].st === 'fail');
  check('change B: no course lacks gates; the notes say each was checked on its own', !b4.missing.some((m) => m.id.startsWith('gates')) && b4.notes.some((x) => x.startsWith('Each course checked on its own symbols')), b4.notes.join(' | '));
  check('change B: the gates are counted over the courses', b4.counts.gates === 3, String(b4.counts.gates));
  const why = 'the Intelligent Deployment tab has not been opened this session';
  const b5 = S.buildScenario({ records: two, check: { ...check1, planId: 'pb-2' }, checks: {}, checkWhy: { 'pb-1': why, 'pb-2': why }, options: OPTS });
  const m1 = b5.missing.find((m) => m.id === `gates-${of(b5, 'pb-1').id}`);
  check('change B: a course whose own check could not run says why and how to fix it', !!m1 && m1.text.includes(why) && /Intelligent Deployment once/.test(m1.fix ?? ''), m1?.text);
  check('change B: the last check still gates the course it was made on, and says so', of(b5, 'pb-2').gates.length === 3 && b5.notes.some((x) => x.includes('takes the last plan check\'s gates')));
  check('change B: without per-course checks the scenario is as before', JSON.stringify(S.buildScenario({ records: two, check: { ...check1, planId: 'pb-2' }, options: OPTS })) === JSON.stringify(built3));
  const anchor = merc(centre[0], centre[1]);
  const frame = { anchor, bearing: 0, k: 1 / Math.cos((centre[1] * Math.PI) / 180), pivot: { x: 0, y: 0 } };
  const trig = { triggers: [{ id: 'cpen-main', trigger: 'Penetration on 1', who: 'Nobody by that name', from: '', to: 'C Pen posn', route: { pts: [{ x: 0, y: 0 }, { x: 0, y: 1000 }], lengthM: 1000, min: 15, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 15, enemyMin: 60, st: 'pass', reason: '', coveredBy: '' }] };
  const b6 = S.buildScenario({ records: two, check: null, checks: { 'pb-1': { ...checkA, whatIf: trig, frame }, 'pb-2': { ...checkB, whatIf: trig, frame } }, options: OPTS });
  const k1 = of(b6, 'pb-1'), k2 = of(b6, 'pb-2');
  check('change B: each course gets the moves of its own check, made by one of its own units', k1.moves.length === 1 && k2.moves.length === 1 && k1.units.includes(k1.moves[0].unit) && k2.units.includes(k2.moves[0].unit) && k1.moves[0].id !== k2.moves[0].id,
    JSON.stringify([k1.moves.map((m) => m.unit), k2.moves.map((m) => m.unit)]));
}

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
{
  // 2 Dec 2026: a service bundle with the rain grid gives the odds itself
  const rain = S.buildScenario({ records: bnDef, options: { ...OPTS, ground: 'odds', rainOdds: true } });
  check('ground by the odds, no pWet, a bundle with the rain grid: sent with pWet null and said so', rain.scenario?.conditions.ground === 'odds' && rain.scenario.conditions.pWet === null
    && rain.notes.some((x) => x.includes('rain grid')) && !rain.missing.some((m) => m.id === 'pWet'));
  const none = S.buildScenario({ records: bnDef, options: { ...OPTS, ground: 'odds', rainOdds: false } });
  check('ground by the odds, no pWet, a bundle without the rain grid: blocks and says why', none.scenario === null && none.missing.some((m) => m.id === 'pWet' && m.blocking && m.text.includes('no rain grid')));
  const mine = S.buildScenario({ records: bnDef, options: { ...OPTS, ground: 'odds', pWet: 0.3, rainOdds: true } });
  check('ground by the odds with pWet: your chance is sent, the grid not named', mine.scenario?.conditions.pWet === 0.3 && !mine.notes.some((x) => x.includes('rain grid')));
}
const noDay = S.buildScenario({ records: bnDef, options: { ...OPTS, dDay: '', todayMonth: 3 } });
check('no D Day: the month is today\'s, and said so', noDay.scenario.clock.month === 3 && !noDay.scenario.clock.dDay && noDay.notes.some((x) => x.includes('month')));
check('ORBAT ids dropped without an ORBAT dataset', !JSON.stringify(S.buildScenario({ records: bnDef, options: { ...OPTS, dataset: { bundle: 'pk' } } }).scenario).includes('orbatUnit'));

// the Div Def sample and the 12 Bde fixture build too
for (const [name, p] of [['Div Def', 'MS/Data/Deployments/Plans/Own/Div Def.json'], ['12 Bde Def', 'tools/planbuilder-test/fixtures/Bde Def 12 Bde.json']]) {
  const b = S.buildScenario({ records: K.recordsFromPlanDoc(json(p)), options: OPTS });
  check(`${name}: a scenario is built`, !!b.scenario && b.counts.own > 0, `own ${b.counts.own}, area ${b.scenario ? S.ringAreaKm2(b.scenario.area.ring).toFixed(0) : '-'} km2`);
}

// ── the example scenarios: real plans (tools/wargame-test/make-examples.mjs) ──
{
  const idx = json('MS/Data/Wargame/Examples/index.json');
  check('examples: index lists real plans', idx.version === 2 && idx.examples.length >= 11 && idx.examples.every((e) => e.plan && e.file));
  for (const e of idx.examples) {
    const sc = json(`MS/Data/Wargame/Examples/${e.file}`);
    const doc = json(`MS/Data/Wargame/Examples/${e.plan}`);
    const recs = K.recordsFromPlanDoc(doc);
    const ids = recs.map((r) => r.id);
    check(`${e.id}: plan symbol ids unique`, new Set(ids).size === ids.length, `${ids.length}`);
    // what Gather reads off the placed plan (roles from PB, as the board's host puts them on the graphics)
    const attrsRecs = recs.map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: pb ? { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name } : {} }; });
    const b = S.buildScenario({ records: attrsRecs, options: { ...OPTS, kind: sc.kind } });
    check(`${e.id}: Gather on the placed plan gives the scenario's units and courses`, !!b.scenario && b.scenario.units.length === sc.units.length && b.scenario.courses.length === sc.courses.length && b.scenario.courses.every((c, k) => c.planId === sc.courses[k].planId),
      `${b.scenario?.units.length}/${sc.units.length} units, ${b.scenario?.courses.length}/${sc.courses.length} courses`);
    if (sc.kind === 'def' || sc.kind === 'delay') check(`${e.id}: a defence faces a drawn En with his ways in`, sc.units.some((u) => u.side === 'en') && sc.enOptions.length >= 1, `${sc.units.filter((u) => u.side === 'en').length} En, ${sc.enOptions.length} options`);
    // a withdrawal or delay is read by its plan check only with the terrain (Phase 10), a crossing too (Phase 11), an
    // advance too (Phase 12): its gates are in the terrain file
    const gated = (e.kind === 'wdr' || e.kind === 'delay' || e.crossing || e.kind === 'adv') && e.terrainFile ? json(`MS/Data/Wargame/Examples/${e.terrainFile}`) : sc;
    // Phase 14: an attack read from its symbols alone has no plan check, so no gates (said by the service)
    if (sc.courses.some((c) => c.attack?.from === 'symbols')) check(`${e.id}: read from its symbols, no course gated (no plan check)`, sc.courses.every((c) => c.gates.length === 0), sc.courses.map((c) => c.gates.length).join(','));
    else check(`${e.id}: every course gated by its own plan check${gated === sc ? '' : ' (with the terrain)'}`, gated.courses.every((c) => c.gates.length >= 3), gated.courses.map((c) => c.gates.length).join(','));
    if (/^ex[1-5]-/.test(e.id)) {
      check(`${e.id}: one course per plan, the En drawn with his ways in`, sc.courses.length >= 2 && sc.units.some((u) => u.side === 'en') && sc.enOptions.length >= 1 && sc.enOptions.every((o) => typeof o.prior === 'number'));
      check(`${e.id}: no Coy counted twice (posn and unit symbol)`, sc.units.filter((u) => u.side === 'own' && u.outline).every((u) => /^\d{20}$/.test(u.sidc ?? '') && u.sidc.slice(4, 6) !== '25'));
    }
  }
  const ex2 = json('MS/Data/Wargame/Examples/ex2-bn-attk-flanks.json');
  check('ex2: attack gates per axis (FUP, SL, BOF from the check\'s groups)', ex2.courses.every((c) => c.gates.some((g) => /: FUP from the Obj$/.test(g.name)) && c.gates.some((g) => /: BOF range$/.test(g.name))));
  check('ex2: the En posn on the Obj is the Obj (all En posns attacked or one left)', ex2.courses.every((c) => !/En Coy \(Obj\)/.test(c.gates.find((g) => g.name === 'Objectives')?.reason ?? '')));
  const ex6 = json('MS/Data/Wargame/Examples/ex6-own-bn-def.json');
  check('ex6 (your Bn Def): En options are his attack arrows, not his phase lines or start lines', ex6.enOptions.length >= 1 && ex6.enOptions.every((o) => /^(Main Attk|Sp Attk|Avenue of Apchs|Mob Corridor|C Attk)/.test(o.label)), ex6.enOptions.map((o) => o.label).join(' | '));
}

// ── part C: the defence examples checked with the terrain (terrain-checks.mjs), written with both gates ──
{
  const { createHash } = await import('node:crypto');
  const { existsSync } = await import('node:fs');
  const idx = json('MS/Data/Wargame/Examples/index.json');
  const doc = { plan: json('MS/Data/PlanDoctrine.json'), ocoka: json('MS/Data/OcokaDoctrine.json') };
  const withT = idx.examples.filter((e) => e.terrain);
  // Phase 10: the delay (ex4) and the withdrawals (ex12-ex14) too; Phase 11: the crossings (ex15, ex16), attacks read
  // only with the terrain; Phase 12: the advances (ex17, ex18); Phase 13: the C Tps battles (ex19, ex20) and the Div
  // defence with its SZ (ex21)
  const dry = (e) => e.kind === 'attk' && !e.crossing;
  check('part C: every example that is not a dry-ground attack was checked with the terrain, no such attack was', idx.examples.every((e) => dry(e) === !e.terrain) && withT.length === 18, withT.map((e) => e.id).join(','));
  check('part C: a dry-ground attack has one file, every other example a terrain file beside it', idx.examples.every((e) => (dry(e) ? !e.terrainFile : e.terrainFile === e.file.replace(/\.json$/, '.terrain.json'))));
  check('part C: the file by the gates (geometry: file; terrain: terrainFile where there is one)', F.exampleFileFor({ file: 'a.json', terrainFile: 'a.terrain.json' }, 'terrain') === 'a.terrain.json'
    && F.exampleFileFor({ file: 'a.json', terrainFile: 'a.terrain.json' }, 'geometry') === 'a.json' && F.exampleFileFor({ file: 'b.json', terrainFile: null }, 'terrain') === 'b.json' && F.exampleFileFor({ file: 'b.json' }, 'terrain') === 'b.json');
  let movesAll = 0;
  for (const e of withT) {
    const tc = json(`tools/wargame-test/terrain-checks/${e.id}.json`);
    const planText = readFileSync(resolve(repo, `MS/Data/Wargame/Examples/${e.plan}`), 'utf8');
    check(`part C ${e.id}: the terrain checks were made on this plan file (planSha), at the tab's defaults`, tc.planSha === createHash('sha256').update(planText).digest('hex')
      && tc.tab.enEch === 'auto' && tc.tab.enType === 'auto' && tc.tab.ground === 'auto' && !tc.tab.threat && !tc.tab.front && e.terrain.checked === tc.checked.slice(0, 10) && e.terrain.bundle === tc.bundleBuilt);
    check(`part C ${e.id}: the reports keep the plan file's ids (no placement id)`, !/-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/.test(JSON.stringify(tc.reports)));
    const geo = json(`MS/Data/Wargame/Examples/${e.file}`);
    const ter = existsSync(resolve(repo, `MS/Data/Wargame/Examples/${e.terrainFile}`)) ? json(`MS/Data/Wargame/Examples/${e.terrainFile}`) : null;
    const bare = (s) => { const x = structuredClone(s); x.name = ''; for (const c of x.courses) c.gates = []; return x; };
    check(`part C ${e.id}: the two files differ only in the gates and the name`, !!ter && JSON.stringify(bare(geo)) === JSON.stringify(bare(ter)) && ter.name === `${geo.name} (gates with the terrain)`);
    // the records by course as make-examples reads them: a course's own by its plan id, the En by the overlay 'En'
    const pd = JSON.parse(planText);
    const enIds = new Set(pd.poObj.plnOrdrOverlay.filter((o) => o.plnOrdrOverlayName === 'En').flatMap((o) => o.plnOrdrSymbolSet.map((s) => String(s.plnOrdrSymbolPK.plnOrdrSymbolId))));
    const recs = K.recordsFromPlanDoc(pd).map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: pb ? (pb.role === 'en' ? { pbRole: 'en', pbMeta: pb.meta } : { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name }) : {} }; });
    const enRecs = recs.filter((r) => enIds.has(String(r.id)));
    // a withdrawal or delay: none (the tab reads one only with the terrain; PlanCheck alone would read it as a defence);
    // a crossing: none (PlanCheck alone would read it as an attack without the water); an advance: none (Phase 12)
    const wdrKind = e.kind === 'wdr' || e.kind === 'delay' || !!e.crossing || e.kind === 'adv';
    // Phase 13: a built C Tps plan (a BG's, a Cbt Gp's) is a delay with its sz block; a Div defence's SZ stays a defence
    const ctps = geo.courses.some((c) => c.withdrawal?.sz && c.withdrawal.sz.level !== 'div');
    const geoOk = geo.courses.every((c) => {
      if (wdrKind) return Array.isArray(c.gates) && c.gates.length === 0;
      const own = c.planId ? recs.filter((r) => r.attrs.pbPlanId === c.planId) : recs.filter((r) => !enIds.has(String(r.id)));
      return JSON.stringify(c.gates) === JSON.stringify(S.gatesFromCheck(K.checkPlan([...own, ...enRecs], doc, {})));
    });
    check(`part C ${e.id}: the geometry gates are Check my plan without the ground on each course${wdrKind ? (e.crossing ? ' (a crossing: none)' : e.kind === 'adv' ? ' (an advance: none)' : ' (a withdrawal or delay: none)') : ''}`, geoOk);
    if (e.kind === 'adv') check(`part C ${e.id}: the terrain check read it as an advance (the axis route, its going and crossings)`, ter.courses.every((c) => ['Axis route', 'Going on the axis', 'Crossings on the axis'].every((n) => c.gates.some((g) => g.name === n && g.st === 'pass'))), ter.courses.map((c) => c.gates.map((g) => `${g.name}:${g.st}`).join(' | ')).join(' / '));
    if (e.crossing) check(`part C ${e.id}: the terrain check read it as a crossing (the water, the bridge, the tanks across)`, ter.courses.every((c) => ['Obstacle', 'Bridge', 'Tanks across'].every((n) => c.gates.some((g) => g.name === n)) && !c.gates.some((g) => g.name === 'Obstacle' && g.st === 'fail')), ter.courses.map((c) => c.gates.map((g) => g.name).slice(0, 5).join('/')).join(' | '));
    else if (ctps) check(`part C ${e.id}: the terrain check read it as a C Tps battle (the DLs, the delay, the BHOL and its passage or the Cbt Gp's C Tps)`, ter.courses.every((c) => ['Delaying lines', 'Delay', 'Fall-back routes'].every((n) => c.gates.some((g) => g.name === n)) && c.gates.some((g) => /^(BHOL and passage|Covering troops)$/.test(g.name) && g.st === 'pass')), ter.courses.map((c) => c.gates.map((g) => g.name).slice(-8).join('/')).join(' | '));
    else if (wdrKind && e.kind !== 'adv') check(`part C ${e.id}: the terrain check read it as a withdrawal or delay (its own rows, not a defence's)`, ter.courses.every((c) => !c.gates.some((g) => /^(Frontage|Depth)$/.test(g.name)) && c.gates.some((g) => /^(Routes hidden|Obstacles in front|Before daylight|By day|Int posn view|Routes back)/.test(g.name))), ter.courses.map((c) => c.gates.map((g) => g.name).slice(0, 4).join('/')).join(' | '));
    check(`part C ${e.id}: the terrain gates are its terrain check's rows`, !!ter && ter.courses.every((c) => JSON.stringify(c.gates) === JSON.stringify(S.gatesFromCheck(tc.reports[c.planId || 'own']))));
    // the moves: one per what-if trigger with a route (not blocked; under shelling only when the check times it by the
    // En attack timeline), ending where the route ends, ordered at the check's events when it has them (5 Dec 2026);
    // a C Tps plan none (Phase 13: its bodies move by its DLs, the check's Sup / C Pen moves are a defence's)
    const movesOk = geo.courses.every((c) => {
      if (c.withdrawal?.sz && c.withdrawal.sz.level !== 'div') return (c.moves ?? []).length === 0;
      const rep = tc.reports[c.planId || 'own'];
      const trig = (rep.whatIf?.triggers ?? []).filter((t) => (!String(t.id ?? '').startsWith('shell-') || S.moveEvents(t)) && t.route?.pts?.length && !t.route.blocked);
      const ms = c.moves ?? [];
      return ms.length === trig.length && ms.every((m, k) => {
        const end = S.toLonLat(S.planToWorld(rep.frame, trig[k].route.pts[trig[k].route.pts.length - 1]));
        const ev = S.moveEvents(trig[k]);
        const tOk = ev ? m.trigger?.from?.event === ev.from && m.trigger?.needBy?.event === ev.by && m.trigger.needBy.apch === ev.apch && !m.trigger.needBy.enAt : !!m.trigger?.needBy?.enAt;
        return Math.abs(m.to[0] - end[0]) < 1e-9 && Math.abs(m.to[1] - end[1]) < 1e-9 && m.route.length === Math.max(2, trig[k].route.pts.length) && m.mounted === !!trig[k].route.mounted && m.trigger?.kind === 'decision' && tOk;
      });
    });
    check(`part C ${e.id}: the Own moves are the terrain check's what-if (routes on the ground)${ctps ? ' (a C Tps plan: none)' : ''}`, movesOk, geo.courses.map((c) => (c.moves ?? []).length).join(','));
    movesAll += geo.courses.reduce((n, c) => n + (c.moves ?? []).length, 0);
    if (/^ex(1|3|5|6|10)-/.test(e.id)) check(`part C ${e.id}: every course has Own moves to time`, geo.courses.every((c) => (c.moves ?? []).length > 0));
  }
  check('part C: Own moves in the defence examples (none before part C)', movesAll >= 16, `${movesAll}`);
}

// ── Gather: attack check groups become gates ──
{
  const g = S.gatesFromCheck({ rows: [{ name: 'Force ratio', st: 'pass', reason: 'r' }], groups: [{ label: 'A Coy, B Coy', rows: [{ name: 'FUP from the Obj', st: 'warn', reason: 'x', detail: { fix: ['move it'] } }] }] });
  check('gatesFromCheck: plan rows, then each axis\'s rows named after it', g.length === 2 && g[1].name === 'A Coy, B Coy: FUP from the Obj' && g[1].st === 'warn' && g[1].detail?.fix?.[0] === 'move it');
}

// ── Phase 9: the Own attack and the En counter-attacks from the plan check; the Aprc's "captured by" ──
{
  const M = await import('../../MS/Engines/GroundAppreciation/AprcMechs.ts');
  const dts = ['0600 D+1', '0600 hrs D+1', 'D-1 1000', '06:00 D Day', '0600', '2359 D+2', '0000', '0630 hrs', '', 'abc', '24:00', 'D+1', '1730 D-2'];
  const bad = dts.filter((t) => S.dTimeMin(t) !== M.parseDTime(t));
  check('Phase 9: the D-time reading agrees with the Aprc\'s (AprcMechs.parseDTime)', bad.length === 0 && S.dTimeMin('0600 D+1') === 1800, bad.join(' | '));
  const planDoc = json('MS/Data/PlanDoctrine.json');
  const fig = S.attackFiguresFrom(planDoc);
  check('Phase 9: the attack figures from PlanDoctrine (Assy within 5 miles, IBB p 180; C Attk 4 km)', fig.assyFromObjMaxM === planDoc.attack.assyFromObjM.value[1] && fig.counterFromM === planDoc.attack.counter.fromM.value, JSON.stringify(fig));
  check('Phase 9: no attack figures from an empty document', JSON.stringify(S.attackFiguresFrom(null)) === '{}');
  const doc = { plan: planDoc, ocoka: json('MS/Data/OcokaDoctrine.json') };
  const recsOf = (pd) => K.recordsFromPlanDoc(pd).map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: pb ? { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name } : {} }; });
  const ex7Recs = recsOf(json('MS/Data/Wargame/Examples/ex7-own-bn-attk.plan.json'));
  const ck7 = K.checkPlan(ex7Recs, doc, {});
  const AO = { ...OPTS, kind: 'attk', attack: fig };
  const b7 = S.buildScenario({ records: ex7Recs, check: ck7, limits: { by: '0900', night: true }, options: AO });
  const a7 = b7.scenario?.courses[0].attack;
  check('Phase 9 ex7: three phases, Atk3 after Atk1 (beyond the phase line), onto the En Pl 3 (named En: an Own unit has the same name)', a7?.phases.length === 3 && a7.phases[2].label === 'Atk3' && a7.phases[2].after === 'p1' && a7.phases[2].objLabel === 'En Pl 3' && a7.phases[0].objLabel === 'En A Coy' && !a7.phases[0].after && !a7.phases[1].after,
    a7?.phases.map((p) => `${p.id} ${p.label} after ${p.after ?? '-'} onto ${p.objLabel}`).join(' | '));
  const u7 = (id) => b7.scenario.units.find((u) => u.id === id)?.label;
  check('Phase 9 ex7: one Coy each where phases go in side by side, the nearest to each start (A, B, then C Coy)', a7 && a7.phases.map((p) => p.units.map(u7).join('+')).join(',') === 'A Coy,B Coy,C Coy', a7?.phases.map((p) => p.units.map(u7).join('+')).join(','));
  const atk3 = ex7Recs.map((r) => K.readSymbols([r])[0]).find((s) => s?.label === 'Atk3');
  check('Phase 9 ex7: an axis runs from its first point to its arrowhead, as drawn (the check read Atk3 the other way)', atk3 && a7 && JSON.stringify(a7.phases[2].axis[0]) === JSON.stringify(S.toLonLat(atk3.pts[0])) && b7.notes.some((n) => n.includes('read from the arrowhead as drawn')));
  check('Phase 9 ex7: night from the Aprc; a later phase with no FUP starts at its axis', a7?.night === true && a7.phases[2].fup.length === 1 && JSON.stringify(a7.phases[2].fup[0]) === JSON.stringify(a7.phases[2].axis[0]));
  check('Phase 9 ex7: no Assy Area drawn and the Coys ahead of the FUP: no assy, said', a7 && !a7.phases[0].assy && !a7.phases[1].assy && b7.notes.some((n) => n.includes('Draw a 2525D Assembly Area')));
  const catk7 = b7.scenario?.enOptions.filter((o) => o.reaction);
  check('Phase 9 ex7: the depth Coy added behind the Obj counter-attacks from H as a Coy', catk7?.length === 1 && catk7[0].reaction.from === 'H' && catk7[0].reaction.echelon === '15' && /^C Attk by En Depth Coy from [NESW]{1,2}$/.test(catk7[0].label) && catk7[0].onto && !catk7[0].avenue,
    JSON.stringify(catk7));
  const cap = b7.scenario?.success.find((s) => s.kind === 'capturedBy');
  const objC = a7 && [a7.phases[2].obj.reduce((s, p) => s + p[0], 0) / a7.phases[2].obj.length, a7.phases[2].obj.reduce((s, p) => s + p[1], 0) / a7.phases[2].obj.length];
  check('Phase 9 ex7: "captured by 0900" with H 05:30 is H+3:30 at the deepest Obj (Pl 3)', cap && cap.byH === 3.5 && Math.abs(cap.at[0] - objC[0]) < 1e-6 && Math.abs(cap.at[1] - objC[1]) < 1e-6, JSON.stringify(cap));
  check('Phase 9 ex7: counts of phases and counter-attacks', b7.counts.phases === 3 && b7.counts.catk === 1, JSON.stringify(b7.counts));
  const early = S.buildScenario({ records: ex7Recs, check: ck7, limits: { by: '0400' }, options: AO });
  check('Phase 9: a "captured by" not after H is said, not sent', !early.scenario.success.some((s) => s.kind === 'capturedBy') && early.missing.some((m) => m.id === 'capturedBy' && m.text.includes('not after H')));
  // an Assembly Area drawn behind the FUP (ex2's, its role taken off, moved 1.7 km behind ex7's FUP)
  const ex2Doc = json('MS/Data/Wargame/Examples/ex2-bn-attk-flanks.plan.json');
  const assyRec = ex2Doc.poObj.plnOrdrOverlay.flatMap((o) => o.plnOrdrSymbolSet).find((s) => JSON.parse(s.drawEss).PB?.role === 'assy');
  const de = JSON.parse(assyRec.drawEss);
  delete de.PB;
  const cx = de.CTRL_PTS.reduce((s, p) => s + p.x, 0) / de.CTRL_PTS.length, cy = de.CTRL_PTS.reduce((s, p) => s + p.y, 0) / de.CTRL_PTS.length;
  for (const p of de.CTRL_PTS) { p.x += 74.085 - cx; p.y += 32.856 - cy; }
  const withAssy = [...ex7Recs, { id: 'assy-drawn', drawEss: de, attrs: {} }];
  const b7a = S.buildScenario({ records: withAssy, check: K.checkPlan(withAssy, doc, {}), options: AO });
  const as = b7a.scenario?.courses[0].attack?.phases;
  check('Phase 9 ex7: a 2525D Assembly Area drawn behind the FUP is the first phases\' Assy (the later one has none)', as && as[0].assy && as[1].assy && Math.abs(as[0].assy[0] - 74.085) < 1e-3 && Math.abs(as[0].assy[1] - 32.856) < 1e-3 && !as[2].assy, JSON.stringify(as?.map((p) => p.assy)));
  check('Phase 9 ex7: without the Aprc the light at H decides (night not known)', b7a.scenario?.courses[0].attack.night === null && !b7a.scenario.success.some((s) => s.kind === 'capturedBy'));
  // built plans: the Coys of the axis by their roles, the Assy by its role
  const ex2 = json('MS/Data/Wargame/Examples/ex2-bn-attk-flanks.json');
  const roleOf = (id) => ex2.units.find((u) => u.id === id)?.role;
  check('Phase 9 ex2: each course one phase, its assault Coys by role (asltL, asltR), Assy by role, by night', ex2.courses.every((c) => c.attack?.phases.length === 1 && c.attack.night === true && c.attack.phases[0].units.map(roleOf).sort().join(',') === 'asltL,asltR' && c.attack.phases[0].assy && c.attack.phases[0].sl?.length >= 2));
  check('Phase 9 ex2: the C Attk arrow drawn (the AFV Sqn its force) and the depth Coy counter-attack from H', ex2.enOptions.length === 2 && ex2.enOptions.every((o) => o.reaction?.from === 'H' && o.reaction.echelon === '15') && ex2.enOptions[0].avenue && /AFV Sqn/.test(ex2.enOptions[0].label) && ex2.enOptions[1].onto && !ex2.enOptions[1].avenue, ex2.enOptions.map((o) => o.label).join(' | '));
  check('Phase 9 ex2: "captured by 0600" with H 02:00 at the Obj', ex2.success.length === 1 && ex2.success[0].kind === 'capturedBy' && ex2.success[0].byH === 4);
  const ex9 = json('MS/Data/Wargame/Examples/ex9-own-bde-attk.json');
  const p9 = ex9.courses[0].attack?.phases ?? [];
  check('Phase 9 ex9: a Bde attack by its Bns (one each side by side), Axis 4 after Axis 2, the Bde reserve counter-attacks as a Bn', p9.length === 4 && p9.every((p) => p.units.length === 1 && ex9.units.find((u) => u.id === p.units[0]).echelon === '16') && p9[3].label === 'Axis 4' && p9[3].after === p9[0].id && p9[0].label === 'Axis 2'
    && ex9.enOptions.length === 1 && ex9.enOptions[0].reaction.echelon === '16', p9.map((p) => `${p.label}/${p.after ?? '-'}`).join(' ') + ' ' + JSON.stringify(ex9.enOptions.map((o) => o.reaction)));
  check('Phase 9 ex9: no SL inside the Obj (each first phase starts from an SL behind it)', p9.filter((p) => !p.after).every((p) => p.sl && p.sl.length >= 2));
  // a defence is gathered as before: no attack, a drawn C Attk is a plain option
  const idx = json('MS/Data/Wargame/Examples/index.json');
  const defs = idx.examples.filter((e) => e.kind !== 'attk').map((e) => json(`MS/Data/Wargame/Examples/${e.file}`));
  check('Phase 9: the defence examples carry no attack and no reaction', defs.every((d) => d.courses.every((c) => !c.attack) && d.enOptions.every((o) => !o.reaction) && !d.success.some((s) => s.kind === 'capturedBy')));
  const b1 = S.buildScenario({ records: bnDef, check: { task: 'defence', rows: [], groups: [] }, limits: { by: '0600', night: true }, options: { ...OPTS, attack: fig } });
  check('Phase 9: a defence check with the Aprc\'s "by" gives no attack and no capture test', b1.scenario && b1.scenario.courses.every((c) => !c.attack) && !b1.scenario.success.some((s) => s.kind === 'capturedBy') && b1.counts.phases === undefined);
}

// ── Phase 10: the withdrawal (by night, by day) and the delay, read from the built plan; the En follow-up; the Aprc's
//    timings and "clear of a line by" ──
{
  const PS = await import('../../MS/Engines/DeploymentBuilder/PlanSolve.ts');
  const PD = await import('../../MS/Engines/DeploymentBuilder/PlanDelay.ts');
  const PM = await import('../../MS/Engines/ImportExport/Plan.ts');
  const Plan = PM.default ?? PM.Plan;
  const planDoc10 = json('MS/Data/PlanDoctrine.json');
  const ctx10 = { doc: { plan: planDoc10, ocoka: json('MS/Data/OcokaDoctrine.json') }, symbols: json('MS/Data/Symbols.json') };
  const fig10 = S.withdrawalFiguresFrom(planDoc10);
  check('Phase 10: the withdrawal figures from PlanDoctrine (the programme, thin out before denial, the night foot rate)',
    JSON.stringify(fig10.programmeMin) === JSON.stringify(planDoc10.withdrawal.programmeMin.value) && fig10.thinOutBeforeDenialMin === planDoc10.withdrawal.thinOutBeforeDenialMin.value && fig10.nightFootKmh === planDoc10.attack.nightFootKmh.plains, JSON.stringify(fig10));
  check('Phase 10: no withdrawal figures from an empty document', JSON.stringify(S.withdrawalFiguresFrom(null)) === '{}');
  check('Phase 10: the kind from the recipe id', S.wdrKindOfRecipe('bn-wdr-night') === 'night' && S.wdrKindOfRecipe('bde-wdr-night') === 'night' && S.wdrKindOfRecipe('div-wdr-night') === 'night'
    && S.wdrKindOfRecipe('bn-wdr-day') === 'day' && S.wdrKindOfRecipe('bn-delay') === 'delay' && S.wdrKindOfRecipe('bn-def-two-up') === null && S.wdrKindOfRecipe(null) === null);
  // a recipe laid at a place facing west (the En to the west), as the Mgr places it; the En drawn ahead of it
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const rawToM = (p) => ({ x: (p.x * Math.PI * R) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (p.y * Math.PI) / 360)) });
  const refs = (de) => { const out = []; const add = (p) => { if (p && p.x != null && p.y != null) out.push(p); }; add(de.GEOM); add(de.OPTIONS?.GEOM); if (Array.isArray(de.CTRL_PTS)) de.CTRL_PTS.forEach(add); if (de.BASE_LN_PTS) { add(de.BASE_LN_PTS.startPt); add(de.BASE_LN_PTS.midPt); add(de.BASE_LN_PTS.endPt); } return [...new Set(out)]; };
  const AT = [74.67042, 32.36];
  const lay = (id, { alternate = false, dtg = {} } = {}) => {
    let rec = json(`MS/Data/Deployments/Recipes/${id}.json`);
    if (alternate) rec = PD.withDelayTechnique(rec, 'alternate');
    const res = PS.solveRecipe(rec, ctx10, { detail: 'coy', alternates: 'visible' });
    const pivot = res.items.find((i) => i.role === 'hq').pts[0];
    const kx = 111320 * Math.cos((AT[1] * Math.PI) / 180), ky = 110574;
    const move = (p) => { const x = p.x - pivot.x, y = p.y - pivot.y; return { x: r6(AT[0] + y / kx), y: r6(AT[1] - x / ky) }; };
    const out = PS.toPlanDocument(res, Plan.createSymbol, Plan.createOverlay, 1000, { labelSize: 7 });
    for (const o of out.doc.poObj.plnOrdrOverlay) for (const sym of o.plnOrdrSymbolSet) {
      const de = JSON.parse(sym.drawEss);
      for (const ref of refs(de)) { const q = move(rawToM(ref)); ref.x = q.x; ref.y = q.y; }
      const role = out.roles[sym.plnOrdrSymbolPK.plnOrdrSymbolId];
      if (role) de.PB = { role, recipe: rec.id, planId: 'P1', name: rec.name };
      if (role && dtg[role]) de.AMPLIFIER = { ...(de.AMPLIFIER ?? {}), DTG: dtg[role] };
      sym.drawEss = JSON.stringify(de);
    }
    return K.recordsFromPlanDoc(out.doc).map((r) => ({ id: r.id, drawEss: r.drawEss, attrs: r.drawEss.PB ? { pbRole: r.drawEss.PB.role, pbRecipe: r.drawEss.PB.recipe, pbPlanId: 'P1', deploymentName: rec.name } : {} }));
  };
  const enRecs = [
    { id: 'en-a', drawEss: { SIDC: '10062500001514030000', SYM_GEO_TYPE: 'Area', CTRL_PTS: [[74.56, 32.36], [74.60, 32.36], [74.63, 32.36]].map(([x, y]) => merc(x, y)), AMPLIFIER: { SIDC: '10062500001514030000', UNIQUE_DESIG: 'Main' } } },
    { id: 'en-u', drawEss: { SIDC: '10061000161211000000', SYM_GEO_TYPE: 'FPoint', CTRL_PTS: [merc(74.55, 32.36)], AMPLIFIER: { SIDC: '10061000161211000000', UNIQUE_DESIG: 'En Bn' } } },
  ];
  const O10 = { ...OPTS, hLocal: '17:00', dDay: '2026-12-10', fromH: -2, toH: 30, withdrawal: fig10 };
  const build = (records, limits = {}, o = {}) => S.buildScenario({ records: [...records, ...enRecs], check: null, apchs: null, limits, options: { ...O10, ...o } });

  // by night (OoW Vol III; IBB s75 pp 379-380)
  const night = lay('bn-wdr-night');
  const bn = build(night, { deny: '2000', noMovBefore: '1800', clearBy: '2330' });
  const wn = bn.scenario?.courses[0]?.withdrawal;
  check('Phase 10 night: a Bn withdrawal by night is the scenario kind wdr, its groups and posns counted', bn.scenario?.kind === 'wdr' && wn?.kind === 'night' && bn.counts.wdrGroups === 7 && bn.counts.wdrPosns === 2, JSON.stringify(bn.counts));
  const st = Object.fromEntries((wn?.steps ?? []).map((s) => [s.id, s.atMin]));
  check('Phase 10 night: the programme from last light in order (echelons ... final abandonment)', (wn?.steps ?? []).map((s) => s.id).join(',') === 'echelons,controlPoints,depthWithdraw,rearPartyIn,thinOut,denial,fwdClear,finalAbandonment'
    && (wn?.steps ?? []).every((s, i, a) => !i || s.atMin >= a[i - 1].atMin), JSON.stringify(wn?.steps?.map((s) => `${s.id}@${s.atMin}`)));
  check('Phase 10 night: thin out before denial by the doctrine\'s figure; final abandonment 30 min after the forward troops are clear (MIB p 223)', st.thinOut === st.denial - fig10.thinOutBeforeDenialMin && st.finalAbandonment === st.fwdClear + 30 && st.fwdClear > st.denial, JSON.stringify(st));
  const gl = (re) => wn?.groups.find((g) => re.test(g.label));
  check('Phase 10 night: forward Coys leave at denial, the depth (the HQ with the nearest) at depth withdraw, rear parties at final abandonment, the Cov Pl mounted at forward clear',
    gl(/^A Coy$/)?.leave === 'denial' && gl(/^B Coy$/)?.leave === 'denial' && gl(/^C Coy, Bn HQ$/)?.leave === 'depthWithdraw' && gl(/^C Coy, Bn HQ$/)?.units.length === 2 && gl(/^D Coy$/)?.leave === 'depthWithdraw'
    && gl(/^Rear Party A$/)?.leave === 'finalAbandonment' && gl(/^Rear Party B$/)?.leave === 'finalAbandonment' && gl(/^Cov Pl/)?.leave === 'fwdClear' && gl(/^Cov Pl/)?.mounted === true,
    JSON.stringify(wn?.groups.map((g) => `${g.label}:${g.leave}${g.mounted ? ':m' : ''}`)));
  const ip = wn?.posns.find((p) => p.id === 'intPosn');
  check('Phase 10 night: every group back to the new posn through the Int Posn, its passage points and contact point', wn?.groups.every((g) => g.to === 'newMain' && (g.via ?? []).join() === 'intPosn') && ip?.passage?.length === 2 && !!ip?.contact);
  check('Phase 10 night: the walkers have their routes and an EP; the Cov Pl drives the whole way', wn?.groups.filter((g) => !g.mounted).every((g) => g.foot?.length >= 2 && g.ep) && !gl(/^Cov Pl/)?.foot);
  check('Phase 10 night: the Aprc\'s denied until 2000 and no move before 1800, H 17:00: H+3 and H+1', wn?.denyH === 3 && wn?.noMoveBeforeH === 1, `${wn?.denyH} ${wn?.noMoveBeforeH}`);
  const cl = bn.scenario?.success.find((s) => s.kind === 'clearOfLineBy');
  check('Phase 10 night: "clear by 2330" with no line named is tested on the plan\'s BL at H+6.5, said', cl?.byH === 6.5 && cl.line.length >= 2 && bn.notes.some((n) => n.includes('clear of') && n.includes('2330')), JSON.stringify(cl));
  check('Phase 10 night: the En follows from first light after the final abandonment by default, said', bn.scenario?.enOptions.length === 1 && bn.scenario.enOptions[0].followUp?.from === 'firstLight' && bn.notes.some((n) => n.includes('at first light after the final abandonment (wargame.wdrFollowUp)')));
  check('Phase 10 night: the setting sets the follow-up (at the final abandonment, when seen)', build(night, {}, { wdrFollowUp: 'abandon' }).scenario.enOptions[0].followUp.from === 'abandon' && build(night, {}, { wdrFollowUp: 'seen' }).scenario.enOptions[0].followUp.from === 'seen');
  const named = build(night, { clearBy: '2330', clearLine: 'PL Zulu' });
  check('Phase 10 night: a line named that is not on the map is listed, never guessed', !named.scenario.success.some((s) => s.kind === 'clearOfLineBy') && named.missing.some((m) => m.id === 'clearOfLine' && m.text.includes('PL Zulu')));
  check('Phase 10 night: "clear by" that is not a D-time is listed', build(night, { clearBy: 'soon' }).missing.some((m) => m.id === 'clearOfLine' && m.text.includes('not a D-time')));
  const nofig = S.buildScenario({ records: [...night, ...enRecs], check: null, apchs: null, limits: {}, options: { ...O10, withdrawal: null } });
  check('Phase 10 night: without the figures the programme still comes (the defaults, the same as the doctrine\'s)', JSON.stringify(nofig.scenario.courses[0].withdrawal.steps) === JSON.stringify(wn?.steps));

  // by day (OoW Vol III s8 pp 40-43; MIB p 223): the leap-frog, the En in contact from H
  const db = build(lay('bn-wdr-day'), {}, { wdrFollowUp: 'seen' });
  const wd = db.scenario?.courses[0]?.withdrawal;
  check('Phase 10 day: six groups through eight posns, every one held (no programme)', wd?.kind === 'day' && db.counts.wdrGroups === 6 && db.counts.wdrPosns === 8 && !wd.steps && wd.groups.every((g) => g.hold?.posn && !g.leave), JSON.stringify(db.counts));
  check('Phase 10 day: a forward Coy back through the depth to its fresh posn, then on through the Int Posn ("A Coy from its fresh posn")',
    wd?.groups.some((g) => g.label === 'A Coy' && g.hold.posn === 'fwdL' && g.to === 'freshA' && (g.via ?? []).join() === 'depth') && wd.groups.some((g) => g.label === 'A Coy from its fresh posn' && g.hold.posn === 'freshA' && g.to === 'newMain'),
    JSON.stringify(wd?.groups.map((g) => g.label)));
  check('Phase 10 day: the passage points of the depth posn go to it', (wd?.posns.find((p) => p.id === 'depth')?.passage?.length ?? 0) === 2);
  check('Phase 10 day: the En follows from H whatever the setting says', db.scenario?.enOptions.every((o) => o.followUp?.from === 'H'));

  // the delay (MIB pp 233-239; OoW Vol III p 29)
  const dl = build(lay('bn-delay', { dtg: { pl2: '2100' } }));
  const wl = dl.scenario?.courses[0]?.withdrawal;
  check('Phase 10 delay: the scenario kind delay, DP 1 to DP 3, each Coy hop by hop', dl.scenario?.kind === 'delay' && wl?.kind === 'delay' && wl.posns.map((p) => p.id).join() === 'dp1,dp2,dp3' && dl.counts.wdrGroups === 8, JSON.stringify(dl.counts));
  check('Phase 10 delay: the phase line\'s DTG 2100 holds DP 2 until H+4, said; DP 1 by the hold rule', wl?.groups.filter((g) => g.hold.posn === 'dp2').every((g) => g.hold.untilH === 4) && wl.groups.filter((g) => g.hold.posn === 'dp1').every((g) => g.hold.untilH == null)
    && dl.notes.some((n) => n.includes('2100') && n.includes('H+4.00')));
  const alt = build(lay('bn-delay', { alternate: true }));
  check('Phase 10 delay: alternate posns: the Gp on DP 1 goes to DP 3; the Gp with no unit symbol is said, not timed', alt.scenario?.courses[0]?.withdrawal?.groups.every((g) => g.hold.posn === 'dp1' && g.to === 'dp3') && alt.notes.some((n) => n.includes('has no unit symbol on the map')));

  // a Bde by night: two Int Posns, EPs at the ends of the routes when none is drawn
  const bd = build(lay('bde-wdr-night'));
  const wb = bd.scenario?.courses[0]?.withdrawal;
  check('Phase 10 Bde night: five groups through two Int Posns to the new posn; EPs at the routes\' ends, said', wb?.groups.length === 5 && wb.groups.every((g) => (g.via ?? []).join() === 'intPosn,intPosn2' && g.ep) && bd.notes.some((n) => n.includes('no EP drawn near the end of their routes')));
  check('Phase 10 Bde night: final abandonment after the longest walk back (the routes as drawn at the night rate) and 30 min', (() => { const s = Object.fromEntries(wb.steps.map((x) => [x.id, x.atMin])); return s.finalAbandonment === s.fwdClear + 30 && s.fwdClear > s.denial; })());

  // a defence or an attack is not a withdrawal (Phase 13: a Div defence's SZ is its C Tps' delay, the defence kept)
  const idx10 = json('MS/Data/Wargame/Examples/index.json');
  const exs = idx10.examples.filter((e) => !['wdr', 'delay'].includes(e.kind)).map((e) => json(`MS/Data/Wargame/Examples/${e.file}`));
  const divSz = (d) => d.courses.some((c) => c.withdrawal?.sz?.level === 'div');
  check('Phase 10: the defence and attack examples carry no withdrawal and no follow-up (a Div defence\'s SZ apart: the En follows its C Tps from H)', exs.every((d) => d.courses.every((c) => !c.withdrawal || (c.withdrawal.kind === 'delay' && c.withdrawal.sz?.level === 'div'))
    && d.enOptions.every((o) => !o.followUp || (divSz(d) && o.followUp.from === 'H'))) && exs.filter(divSz).length === 1);

  // the Aprc text: THE WITHDRAWAL after THE ATTACK's place, a paragraph per finding
  const wf = (o) => ({ id: 'f', kind: 'measure', model: 'withdraw', trust: 'strong', course: 'A', title: 'x', decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 1, seed: 7, sample: [0] }, answer: { text: 'x', odds: null, range: null, unit: '' }, ...o });
  const wset = { rev: 1, basedOn: 1, steady: false, book: true, courses: [], findings: [
    wf({ id: 'f-wdr-a-thinout-s1', kind: 'decision', title: 'Thin out by', decideByH: 2.5, answer: { text: 'Thin out by H+2:30.', odds: null, range: null, unit: 'h from H' } }),
    wf({ id: 'f-wdr-a-programme', title: 'The programme on the clock', answer: { text: 'Last light 17:32; denial at H+3:00.', odds: null, range: null, unit: '' } }),
    wf({ id: 'f-wdr-a-g1', title: 'A Coy: in at New Main Posn', answer: { text: 'In at H+5:40.', odds: null, range: [5.6, 5.7], unit: 'h from H' } }),
  ] };
  const tw = F.aprcText(wset, { run: 'r-1', seed: 7 }, null, '17:00');
  check('Phase 10: the withdrawal goes to the Aprc as THE WITHDRAWAL, the thin-out with the decisions', /DECISIONS[\s\S]*Thin out by[\s\S]*THE WITHDRAWAL\s+a\. The programme on the clock \(Course A\): Last light 17:32[\s\S]*b\. A Coy: in at New Main Posn/.test(tw) && !/THE WITHDRAWAL[\s\S]*Thin out by/.test(tw), tw);
  const dw = F.aprcDrafts(wset, { run: 'r-1', seed: 7 }, null, '17:00');
  check('Phase 10: Send to the Aprc carries the withdrawal as its own heading', dw.items.some((x) => x.head === 'The Withdrawal' && x.children.length === 2 && x.children[0].key === 'f-wdr-a-programme'), JSON.stringify(dw.items.map((x) => x.head)));
  check('Phase 10: no withdrawal findings, no withdrawal block', !F.aprcText({ ...wset, findings: wset.findings.slice(0, 1) }, null, null, '17:00').includes('THE WITHDRAWAL'));

  // 5 Dec 2026: a move ordered at an event of the En attack: the deadline names the event on the board, in the alarm and
  // in the Aprc; ordered earlier than its event when the event comes too late; an old move keeps "Decide by"
  const evF = (o) => wf({ id: 'f-move-a-m1', kind: 'decision', model: 'timespace', title: 'Res Coy to C Pen 1', decideByH: 1.5, events: { from: 'E1', by: 'E2', apch: 'A1', fromH: 1.5, byH: 2 }, answer: { text: 'Ordered at E1 contact on A1 (H+1:30 at book rates), done by E2 the En H (H+2:00).', odds: null, range: null, unit: 'min' }, ...o });
  const d1 = F.decideWords(evF({}), '05:30');
  check('events: "Order at E1 contact" at the time of the event, local time beside', d1?.label === 'Order at E1 contact' && d1.by === 'H+1:30' && d1.local === '07:00' && d1.text === 'order it at E1 contact on A1, H+1:30 (07:00) at book rates', JSON.stringify(d1));
  const d2 = F.decideWords(evF({ decideByH: 1.2 }), '05:30');
  check('events: the event comes too late: decide by the earlier time, before E1 contact', d2?.label === 'Decide by, before E1 contact' && /^decide by H\+1:12 \(06:42\), before E1 contact on A1: the event that orders it comes too late$/.test(d2.text), JSON.stringify(d2));
  check('events: a move with no events keeps "Decide by"', F.decideWords(evF({ events: undefined }), '05:30')?.label === 'Decide by' && F.decideWords(evF({ decideByH: null }), '05:30') === null);
  check('events: the alarm names the event', F.alarmText({ f: evF({}), minutes: 20 }, '05:30') === 'Decide within 20 min: Res Coy to C Pen 1 (Course A), at E1 contact on A1, H+1:30 (07:00) at book rates.', F.alarmText({ f: evF({}), minutes: 20 }, '05:30'));
  const te = F.aprcText({ ...wset, findings: [evF({})] }, null, null, '05:30');
  check('events: the Aprc decision names both events and says order it at E1 contact', /DECISIONS[\s\S]*Res Coy to C Pen 1 \(Course A\): Ordered at E1 contact on A1[\s\S]*E2 the En H[\s\S]*Order it at E1 contact on A1, H\+1:30 \(07:00\) at book rates\./.test(te), te);
  check('events: the event words are those of the plan check', Object.values(F.EN_EVENT_WORDS).join('|') === 'E1 contact|E2 the En H|E3 the break-in on Own FDL|E4 Own forward Pls about to be overrun');
}

// ── Phase 11: the water crossing, read from the plan's terrain check (the water, its width, the crossing places and
//    the bridge site) and its symbols; the En minefield; the holder of the bridging ──
{
  const idx11 = json('MS/Data/Wargame/Examples/index.json');
  const xs = idx11.examples.filter((e) => e.crossing);
  check('Phase 11: two crossing examples, attacks with a terrain file', xs.map((e) => e.id).join() === 'ex15-bn-crossing,ex16-bde-crossing' && xs.every((e) => e.kind === 'attk' && e.terrainFile && e.terrain));
  const ex15 = json('MS/Data/Wargame/Examples/ex15-bn-crossing.json'), ex16 = json('MS/Data/Wargame/Examples/ex16-bde-crossing.json');
  const t15 = json('tools/wargame-test/terrain-checks/ex15-bn-crossing.json'), t16 = json('tools/wargame-test/terrain-checks/ex16-bde-crossing.json');
  const x15 = ex15.courses[0].attack?.crossing;
  check('Phase 11 ex15: the course carries the crossing: the obstacle line, its width rounded, the bridge site\'s gap, read from the plan check',
    !!x15 && x15.obstacle.line.length >= 2 && x15.obstacle.widthM === Math.round(t15.reports[ex15.courses[0].planId].crossing.obstacle.widthM) && x15.obstacle.widthFrom === "the plan check's reading" && /UPPER BARI DOAB/.test(x15.obstacle.label ?? ''), JSON.stringify(x15?.obstacle).slice(0, 200));
  check('Phase 11 ex15: the bridge site\'s width is the widest gap the check gives a bridge', x15?.obstacle.bridgeWidthM === Math.max(...t15.reports[ex15.courses[0].planId].crossing.bridges.map((b) => b.widthM)), String(x15?.obstacle.bridgeWidthM));
  check('Phase 11 ex15: crossing places, the bridge and the far-side observers as [lon, lat]', x15?.places?.length === 2 && x15.bridges?.length === 1 && (x15.observers?.length ?? 0) > 0 && [...x15.places, ...x15.bridges, ...x15.observers].every((p) => Math.abs(p[0] - 74.68) < 0.2 && Math.abs(p[1] - 31.45) < 0.2), JSON.stringify(x15?.places));
  check('Phase 11 ex15: an infantry division holds the bridging (a Bn recipe), no En minefield drawn', x15?.holder === 'infDiv' && !x15.minefield);
  const ph15 = ex15.courses[0].attack?.phases ?? [];
  check('Phase 11 ex15: three phases by night: A and B Coys at H across the water onto OBJ 1, C Coy after A Coy from the far bank',
    ex15.courses[0].attack.night === true && ph15.length === 3 && ph15.slice(0, 2).every((p) => !p.after) && ph15[2].after === ph15[0].id, ph15.map((p) => `${p.id}${p.after ? '<' + p.after : ''}`).join(' '));
  check('Phase 11 ex15: the Aprc\'s "captured by 0500" tested at the last Obj', ex15.success.some((s) => s.kind === 'capturedBy'));
  const x16 = ex16.courses.map((c) => c.attack?.crossing);
  check('Phase 11 ex16: both courses cross, the En minefield in front of the far bank read for its depth (about 950 m)', x16.every((x) => x && x.minefield && Math.abs(x.minefield.depthM - 950) <= 60 && x.places.length === 4), JSON.stringify(x16.map((x) => x?.minefield)));
  check('Phase 11 ex16: two Bns up and the third through (3 phases), against four Bns (4 phases)', ex16.courses.map((c) => c.attack.phases.length).join() === '3,4');
  check('Phase 11: the obstacle line is the canal as it runs, never folded back on itself (a point again only where two pieces join)', [...x16, x15].every((x) => { const ks = x.obstacle.line.map((p) => p.map((v) => v.toFixed(5)).join()); return ks.every((k, i) => ks.every((k2, j) => j <= i || k2 !== k || j === i + 1)); }), JSON.stringify(x16[0]?.obstacle.line));
  // Gather without the terrain check: the course is read as no attack, and the missing water is said
  const pd = json('MS/Data/Wargame/Examples/ex15-bn-crossing.plan.json');
  const recs = K.recordsFromPlanDoc(pd).map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: pb ? (pb.role === 'en' ? { pbRole: 'en', pbMeta: pb.meta } : { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name }) : {} }; });
  const noCk = S.buildScenario({ records: recs, check: null, apchs: null, limits: {}, options: { ...OPTS, kind: 'attk' } });
  check('Phase 11: without the plan check no crossing is guessed', !!noCk.scenario && noCk.scenario.courses.every((c) => !c.attack?.crossing));
  const ck = { ...t15.reports[ex15.courses[0].planId], crossing: { ...t15.reports[ex15.courses[0].planId].crossing, obstacle: { ...t15.reports[ex15.courses[0].planId].crossing.obstacle, line: [] } } };
  const noLine = S.buildScenario({ records: recs, check: ck, apchs: null, limits: {}, options: { ...OPTS, kind: 'attk' } });
  check('Phase 11: a plan check that has not read the water lists it, never guesses it', noLine.missing.some((m) => /has not read the water/.test(m.text)) && noLine.scenario?.courses.every((c) => !c.attack?.crossing), JSON.stringify(noLine.missing.map((m) => m.text)));
  const ckW = { ...t15.reports[ex15.courses[0].planId], crossing: { ...t15.reports[ex15.courses[0].planId].crossing, obstacle: { ...t15.reports[ex15.courses[0].planId].crossing.obstacle, widthM: null } } };
  const noW = S.buildScenario({ records: recs, check: ckW, apchs: null, limits: {}, options: { ...OPTS, kind: 'attk' } });
  check('Phase 11: no width read: the crossing goes without it and the width is listed as missing', noW.scenario?.courses[0].attack?.crossing && noW.scenario.courses[0].attack.crossing.obstacle.widthM == null && noW.missing.some((m) => /width/i.test(m.text)), JSON.stringify(noW.missing.map((m) => m.text)));
  check('Phase 11: the counts name the crossings', ex15.courses.length === 1 && S.buildScenario({ records: recs, check: t15.reports[ex15.courses[0].planId], apchs: null, limits: {}, options: { ...OPTS, kind: 'attk' } }).counts.crossings === 1);

  // the Aprc text: THE CROSSING after THE ATTACK
  const xf = (o) => ({ id: 'f', kind: 'measure', model: 'crossing', trust: 'strong', course: 'A', title: 'x', decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 1, seed: 7, sample: [0] }, answer: { text: 'x', odds: null, range: null, unit: '' }, ...o });
  const xset = { rev: 1, basedOn: 1, steady: false, book: true, courses: [], findings: [
    xf({ id: 'f-atk-a-p1', model: 'assault', title: 'A Coy onto OBJ 1', answer: { text: 'Taken at H+1:10.', odds: null, range: null, unit: 'h from H' } }),
    xf({ id: 'f-x-a-boats', title: 'Across by boat', answer: { text: '22 boats a wave, 3 waves.', odds: null, range: null, unit: '' } }),
    xf({ id: 'f-x-a-bridge', title: 'Bridge open', answer: { text: 'Open at H+9:40.', odds: null, range: null, unit: 'h from H' } }),
  ] };
  const tx = F.aprcText(xset, { run: 'r-1', seed: 7 }, null, '01:00');
  check('Phase 11: the crossing goes to the Aprc as THE CROSSING, after THE ATTACK', /THE ATTACK[\s\S]*THE CROSSING\s+a\. Across by boat \(Course A\): 22 boats[\s\S]*b\. Bridge open/.test(tx), tx);
  check('Phase 11: no crossing findings, no crossing block', !F.aprcText({ ...xset, findings: xset.findings.slice(0, 1) }, null, null, '01:00').includes('THE CROSSING'));
  const dx = F.aprcDrafts(xset, { run: 'r-1', seed: 7 }, null, '01:00');
  check('Phase 11: Send to the Aprc carries the crossing as its own heading', dx.items.some((x) => x.head === 'The Crossing' && x.children.length === 2), JSON.stringify(dx.items.map((x) => x.head)));
}

// ── Phase 12: the advance to contact, read from the built plan's symbols: the axis (run on past the leading troops to
//    the En), the SP, the echelons front first (the flank guards not timed), the bounds and report lines ──
{
  const PS = await import('../../MS/Engines/DeploymentBuilder/PlanSolve.ts');
  const PM = await import('../../MS/Engines/ImportExport/Plan.ts');
  const Plan = PM.default ?? PM.Plan;
  const ctx12 = { doc: { plan: json('MS/Data/PlanDoctrine.json'), ocoka: json('MS/Data/OcokaDoctrine.json') }, symbols: json('MS/Data/Symbols.json') };
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const rawToM = (p) => ({ x: (p.x * Math.PI * R) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (p.y * Math.PI) / 360)) });
  const refs = (de) => { const out = []; const add = (p) => { if (p && p.x != null && p.y != null) out.push(p); }; add(de.GEOM); add(de.OPTIONS?.GEOM); if (Array.isArray(de.CTRL_PTS)) de.CTRL_PTS.forEach(add); if (de.BASE_LN_PTS) { add(de.BASE_LN_PTS.startPt); add(de.BASE_LN_PTS.midPt); add(de.BASE_LN_PTS.endPt); } return [...new Set(out)]; };
  // laid with the SP at AT, the advance going east (the solver's y is forward; turned a quarter here)
  const AT = [74.67042, 32.36];
  const kx = 111320 * Math.cos((AT[1] * Math.PI) / 180), ky = 110574;
  const ahead = (m, dLat = 0) => merc(AT[0] + m / kx, AT[1] + dLat);
  const lay = (id, planId = 'P1') => {
    const rec = json(`MS/Data/Deployments/Recipes/${id}.json`);
    const res = PS.solveRecipe(rec, ctx12, { detail: 'coy' });
    const pivot = res.items.find((i) => i.role === 'sp').pts[0];
    const move = (p) => { const x = p.x - pivot.x, y = p.y - pivot.y; return { x: r6(AT[0] + y / kx), y: r6(AT[1] - x / ky) }; };
    const out = PS.toPlanDocument(res, Plan.createSymbol, Plan.createOverlay, 1000, { labelSize: 7 });
    for (const o of out.doc.poObj.plnOrdrOverlay) for (const sym of o.plnOrdrSymbolSet) {
      const de = JSON.parse(sym.drawEss);
      for (const ref of refs(de)) { const q = move(rawToM(ref)); ref.x = q.x; ref.y = q.y; }
      const role = out.roles[sym.plnOrdrSymbolPK.plnOrdrSymbolId];
      if (role) de.PB = { role, recipe: rec.id, planId, name: rec.name };
      sym.drawEss = JSON.stringify(de);
    }
    return K.recordsFromPlanDoc(out.doc).map((r) => ({ id: `${planId}-${r.id}`, drawEss: r.drawEss, attrs: r.drawEss.PB ? { pbRole: r.drawEss.PB.role, pbRecipe: r.drawEss.PB.recipe, pbPlanId: planId, deploymentName: rec.name } : {} }));
  };
  const line12 = (id, role, m, label) => ({ id, drawEss: { SIDC: '10032500001403000000', SYM_GEO_TYPE: 'Polyline', CTRL_PTS: [ahead(m, -0.02), ahead(m, 0.02)], AMPLIFIER: { SIDC: '10032500001403000000', UNIQUE_DESIG: label } }, attrs: { pbRole: role, pbRecipe: 'bde-advance-armd', pbPlanId: 'P1' } });
  const enPosn = { id: 'en-p', drawEss: { SIDC: '10061000151211000000', SYM_GEO_TYPE: 'FPoint', CTRL_PTS: [ahead(15000, 0.004)], AMPLIFIER: { SIDC: '10061000151211000000', UNIQUE_DESIG: 'En Coy' } } };
  const enArrow = { id: 'en-a', drawEss: { SIDC: '10062500001514030000', SYM_GEO_TYPE: 'Area', CTRL_PTS: [ahead(25000), ahead(20000), ahead(16000)], AMPLIFIER: { SIDC: '10062500001514030000', UNIQUE_DESIG: 'Main' } } };
  const O12 = { ...OPTS, hLocal: '06:00', dDay: '2026-12-10', fromH: -1, toH: 18 };
  const build = (records, o = {}) => S.buildScenario({ records, check: null, apchs: null, limits: {}, options: { ...O12, ...o } });

  check('Phase 12: an advance recipe by its id', ['bde-advance-armd', 'bn-advance-one-up', 'div-advance-inf', 'div-advance-two-bde'].every((id) => S.isAdvanceRecipe(id))
    && !S.isAdvanceRecipe('bn-def-two-up') && !S.isAdvanceRecipe('bn-wdr-night') && !S.isAdvanceRecipe(null));

  // the Armd Bde (OoW Vol II Fig 2) with a bound and a report line, an En Coy 15 km ahead
  const armd = [...lay('bde-advance-armd'), line12('bd-1', 'bd1', 3000, 'Bd 1'), line12('rl-1', 'rl1', 1000, 'RL 1')];
  const b1 = build([...armd, enPosn]);
  const adv = b1.scenario?.courses[0]?.advance;
  const ax = adv?.axes?.[0];
  check('Phase 12: the Armd Bde advance is the scenario kind adv, one axis and four echelons counted', b1.scenario?.kind === 'adv' && adv?.axes.length === 1 && b1.counts.advAxes === 1 && b1.counts.advEchelons === 4, JSON.stringify(b1.counts));
  check('Phase 12: the echelons front first: C Tps, Van Gd, Main Gd, Main Body, each its unit and its place at H', ax?.echelons.map((e) => e.role).join() === 'ctps,vanGd,mainGd,mainBody'
    && ax.echelons.every((e) => e.units.length === 1 && b1.scenario.courses[0].units.includes(e.units[0]) && e.at.every(Number.isFinite)), JSON.stringify(ax?.echelons.map((e) => e.label)));
  const lon = (p) => p[0];
  const aheadM = (p) => (lon(p) - AT[0]) * kx;
  check('Phase 12: the axis runs tail (the Main Body\'s end, west) to head (east)', ax && lon(ax.line[0]) < AT[0] && lon(ax.line[ax.line.length - 1]) > AT[0], JSON.stringify(ax?.line));
  const endM = ax ? aheadM(ax.line[ax.line.length - 1]) : 0;
  check('Phase 12: the axis as built ends at the C Tps, so it runs on to the En Coy on its line (15 km from the SP), said', Math.abs(endM - 15000) < 150 && b1.notes.some((n) => n.includes('run straight on past its head') && n.includes('to the nearest En on its line')), `${endM.toFixed(0)} m`);
  check('Phase 12: the SP is the SP drawn', ax && Math.abs(ax.sp[0] - AT[0]) < 1e-5 && Math.abs(ax.sp[1] - AT[1]) < 1e-5, JSON.stringify(ax?.sp));
  check('Phase 12: the bound and the report line on the axis with their kinds', ax?.lines?.map((l) => `${l.id}:${l.kind}:${l.label}`).join() === 'bd1:bound:Bd 1,rl1:rl:RL 1', JSON.stringify(ax?.lines));
  check('Phase 12: the flank guards are not timed, said', !ax?.echelons.some((e) => /^flank/.test(e.role ?? '')) && b1.notes.some((n) => n.includes('flank guards') && n.includes('not timed')));
  const units12 = Object.fromEntries((b1.scenario?.units ?? []).map((u) => [u.id, u]));
  check('Phase 12: an armoured advance: the C Tps (a recce symbol with no mover) go tracked, said', ax && units12[ax.echelons[0].units[0]].mover === 'tracked' && b1.notes.some((n) => n.includes('led by armour') && n.includes('C Tps')), units12[ax?.echelons[0].units[0]]?.mover);
  const ring = b1.scenario?.area.ring ?? [];
  check('Phase 12: the area takes in the axis as run on', ring.length === 4 && Math.max(...ring.map((p) => p[0])) > lon(ax.line[ax.line.length - 1]));

  // an En option moving toward the advance beyond the En Coy: the axis still ends at the nearest En on its line (15 km),
  // the ground beyond it (its water) not the leading troops' to cross
  const b2 = build([...armd, enPosn, enArrow]);
  const ax2 = b2.scenario?.courses[0]?.advance?.axes[0];
  const end2 = ax2 ? aheadM(ax2.line[ax2.line.length - 1]) : 0;
  check('Phase 12: with the En arrow drawn beyond the En Coy the axis still ends at the Coy (15 km); the arrow is an En option', Math.abs(end2 - 15000) < 150 && b2.scenario.enOptions.length === 1, `${end2.toFixed(0)} m`);
  // the En arrow alone: the axis runs to its nearest point, its head (16 km)
  const b2a = build([...armd, enArrow]);
  const ax2a = b2a.scenario?.courses[0]?.advance?.axes[0];
  const end2a = ax2a ? aheadM(ax2a.line[ax2a.line.length - 1]) : 0;
  check('Phase 12: the En arrow alone ahead: the axis runs to its head (16 km)', Math.abs(end2a - 16000) < 150, `${end2a.toFixed(0)} m`);
  // an En Coy 3.3 km off the line (none within 2 km of it): 2 km past the farthest En ahead (17 km), said
  const enOff = { ...enPosn, id: 'en-off', drawEss: { ...enPosn.drawEss, CTRL_PTS: [ahead(15000, 0.03)] } };
  const b2b = build([...armd, enOff]);
  const ax2b = b2b.scenario?.courses[0]?.advance?.axes[0];
  const end2b = ax2b ? aheadM(ax2b.line[ax2b.line.length - 1]) : 0;
  check('Phase 12: an En Coy 3.3 km off the line: the axis runs 2 km past it (17 km), said', Math.abs(end2b - 17000) < 150 && b2b.notes.some((n) => n.includes('past the farthest En ahead: none within 2 km of its line')), `${end2b.toFixed(0)} m`);
  // no En ahead: 10 km on, said
  const b3 = build(armd);
  const ax3 = b3.scenario?.courses[0]?.advance?.axes[0];
  const head3 = lay('bde-advance-armd').find((r) => r.attrs.pbRole === 'axis');
  const end3 = ax3 ? aheadM(ax3.line[ax3.line.length - 1]) : 0;
  check('Phase 12: no En ahead: the axis runs 10 km past its head, said', !!head3 && Math.abs(end3 - 15500) < 150 && b3.notes.some((n) => n.includes('(no En ahead)')), `${end3.toFixed(0)} m`);
  // an En posn drawn (a Battle Posn with its unit inside) holds its ground on an advance: it is not in the moving force
  // of the En options, the En that moves is (WargameDoctrine advance.contact: posns and moving En)
  const ring12 = (m, dLat) => [ahead(m - 200, dLat - 0.003), ahead(m + 200, dLat - 0.003), ahead(m + 200, dLat + 0.003), ahead(m - 200, dLat + 0.003)];
  const enBp = { id: 'en-bp', drawEss: { SIDC: '10062500151512000000', SYM_GEO_TYPE: 'Area', ECHELON: '15', CTRL_PTS: ring12(15000, 0.004), AMPLIFIER: { SIDC: '10062500151512000000', UNIQUE_DESIG: 'En Coy posn' } } };
  const enArmd = { id: 'en-k', drawEss: { SIDC: '10061000161205000000', SYM_GEO_TYPE: 'FPoint', CTRL_PTS: [ahead(26000)], AMPLIFIER: { SIDC: '10061000161205000000', UNIQUE_DESIG: 'Armd Regt' } } };
  const bHold = build([...armd, enBp, enPosn, enArmd, enArrow]);
  const en4 = (bHold.scenario?.units ?? []).filter((u) => u.side === 'en');
  const posn4 = en4.find((u) => (u.outline?.length ?? 0) >= 3), armd4 = en4.find((u) => u.label === 'Armd Regt');
  const force4 = bHold.scenario?.enOptions[0]?.force ?? [];
  check('Phase 12: on an advance an En posn drawn holds its ground: out of the En option\'s moving force, the En armour in it, said',
    en4.length === 2 && !!posn4 && !!armd4 && !force4.includes(posn4.id) && force4.includes(armd4.id) && bHold.notes.some((n) => n.includes('hold their ground') && n.includes('En Coy')), JSON.stringify({ force4, en: en4.map((u) => u.label) }));
  // the posn alone: no other En unit to move, so it stays in the force (as before Phase 12)
  const bAlone = build([...armd, enBp, enPosn, enArrow]);
  check('Phase 12: an En posn stays in the option\'s force when no other En unit is left to move', bAlone.scenario?.enOptions[0]?.force.length === (bAlone.scenario?.units ?? []).filter((u) => u.side === 'en').length && !bAlone.notes.some((n) => n.includes('hold their ground')), JSON.stringify(bAlone.scenario?.enOptions[0]?.force));
  // the two advance examples: fitted on the ground as the tab fits them, gated by the terrain check
  const advIdx = json('MS/Data/Wargame/Examples/index.json').examples.filter((e) => e.kind === 'adv');
  check('Phase 12: two advance examples, each with a terrain file', advIdx.map((e) => e.id).join() === 'ex17-armd-bde-advance,ex18-bn-adv-gd' && advIdx.every((e) => e.terrainFile && e.terrain));
  const ex17 = json('MS/Data/Wargame/Examples/ex17-armd-bde-advance.json'), ex18 = json('MS/Data/Wargame/Examples/ex18-bn-adv-gd.json');
  const f17 = json('tools/wargame-test/terrain-checks/ex17-armd-bde-advance.fit.json');
  const a17 = ex17.courses[0].advance?.axes[0], a18 = ex18.courses[0].advance?.axes[0];
  check('Phase 12 ex17: the axis is the tab\'s fit, routed (more than the two points of the recipe), then run on past the head', ex17.kind === 'adv' && !!a17 && a17.line.length > 3 && (f17.fits['ex17-armd-bde-advance-A']?.items.find((i) => i.role === 'axis')?.pts.length ?? 0) > 2, String(a17?.line.length));
  check('Phase 12 ex17: four echelons (C Tps, Van Gd, Main Gd, Main Body), the En Coy posn held (out of the moving force)',
    a17?.echelons.map((e) => e.role).join() === 'ctps,vanGd,mainGd,mainBody' && ex17.enOptions.length === 1 && ex17.enOptions[0].force.length === 1, JSON.stringify(ex17.enOptions[0]?.force));
  check('Phase 12 ex18: the Bn Adv Gd in its order of march, report lines on the lateral roads', a18?.echelons.map((e) => e.role).join() === 'vanTk,vanGd,atgm,bnHq,mor,mainGd' && (a18.lines ?? []).filter((l) => l.kind === 'rl').length >= 2, JSON.stringify(a18?.lines?.map((l) => l.label)));

  // a Bn as the Adv Gd: on foot but its tanks (not an armoured advance), its HQ, mortars and ATGMs echelons of their own
  const bn = build([...lay('bn-advance-one-up'), enPosn]);
  const axb = bn.scenario?.courses[0]?.advance?.axes[0];
  const ub = Object.fromEntries((bn.scenario?.units ?? []).map((u) => [u.id, u]));
  check('Phase 12: a Bn Adv Gd: its echelons front first, the tanks with the Van Gd ahead, the Main Gd last', axb?.echelons.map((e) => e.role).join() === 'vanTk,vanGd,atgm,bnHq,mor,mainGd', JSON.stringify(axb?.echelons.map((e) => e.role)));
  check('Phase 12: a Bn Adv Gd: the tanks tracked, the Van Gd on foot (not an armoured advance)', axb && axb.echelons.every((e) => ub[e.units[0]].mover === (e.role === 'vanTk' ? 'tracked' : 'dismounted')) && !bn.notes.some((n) => n.includes('led by armour')),
    JSON.stringify(axb?.echelons.map((e) => `${e.role}:${ub[e.units[0]].mover}`)));
  // an Armd Div on two axes: each axis its own C Tps first; the follow-up Bde and the Div Tac on the axis nearest, or not timed
  const dv = build([...lay('div-advance-two-bde'), enPosn]);
  const axd = dv.scenario?.courses[0]?.advance?.axes ?? [];
  check('Phase 12: an Armd Div on two axes: aL and aR, each led by its C Tps', axd.map((a) => a.id).join() === 'aL,aR' && axd.every((a) => a.echelons[0].role === (a.id === 'aL' ? 'ctpsL' : 'ctpsR')) && dv.counts.advAxes === 2,
    JSON.stringify(axd.map((a) => a.echelons.map((e) => e.role))));
  check('Phase 12: every unit of the Div on one axis at most, the flank guards on none', (() => { const all = axd.flatMap((a) => a.echelons.flatMap((e) => e.units)); return new Set(all).size === all.length && !axd.some((a) => a.echelons.some((e) => /^flank/.test(e.role ?? ''))); })());
  // not an advance: the defence, attack, withdrawal and crossing examples carry none
  const exs12 = json('MS/Data/Wargame/Examples/index.json').examples.filter((e) => !/advance|adv-gd/.test(e.id)).map((e) => json(`MS/Data/Wargame/Examples/${e.file}`));
  check('Phase 12: the earlier examples carry no advance', exs12.length >= 16 && exs12.every((d) => d.courses.every((c) => !c.advance)));
  // a drawn axis whose leading troops are well short of its head is not run on
  const longAxis = armd.map((r) => (r.attrs.pbRole === 'axis' ? { ...r, drawEss: { ...r.drawEss, CTRL_PTS: [...r.drawEss.CTRL_PTS, ahead(12000)] } } : r));
  const b4 = build([...longAxis, enPosn]);
  const ax4 = b4.scenario?.courses[0]?.advance?.axes[0];
  check('Phase 12: an axis drawn on past the leading troops is taken as drawn', ax4 && Math.abs(aheadM(ax4.line[ax4.line.length - 1]) - 12000) < 150 && !b4.notes.some((n) => n.includes('run straight on')), JSON.stringify(ax4?.line.slice(-1)));
  // no axis on the map: listed, not guessed
  const b5 = build(armd.filter((r) => r.attrs.pbRole !== 'axis'));
  check('Phase 12: no axis on the map: listed, the advance not timed', !b5.scenario?.courses[0]?.advance && b5.missing.some((m) => m.id === 'adv-A' && m.text.includes('axis is not on the map')));

  // the Aprc text: THE ADVANCE, its own heading in the sheet
  const af = (o) => ({ id: 'f', kind: 'measure', model: 'advance', trust: 'strong', course: 'A', title: 'x', decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 1, seed: 7, sample: [0] }, answer: { text: 'x', odds: null, range: null, unit: '' }, ...o });
  const aset = { rev: 1, basedOn: 1, steady: false, book: true, courses: [], findings: [
    af({ id: 'f-adv-a-a1', title: 'The march on Axis', answer: { text: 'C Tps at Bd 1 at H+0:40.', odds: null, range: null, unit: 'h from H' } }),
    af({ id: 'f-adv-a-a1-contact', title: 'Contact on Axis', answer: { text: 'C Tps meet En Coy at H+1:50.', odds: null, range: null, unit: 'h from H' } }),
    af({ id: 'f-adv-a-a1-w', kind: 'watch', title: 'w', answer: { text: 'w', odds: null, range: null, unit: '' } }),
  ] };
  const ta = F.aprcText(aset, { run: 'r-1', seed: 7 }, null, '06:00');
  check('Phase 12: the advance goes to the Aprc as THE ADVANCE (the measures; a watch under TO WATCH)', /THE ADVANCE\s+a\. The march on Axis \(Course A\): C Tps at Bd 1[\s\S]*b\. Contact on Axis[\s\S]*TO WATCH/.test(ta), ta);
  check('Phase 12: no advance findings, no advance block', !F.aprcText({ ...aset, findings: [aset.findings[2]] }, null, null, '06:00').includes('THE ADVANCE'));
  const da = F.aprcDrafts(aset, { run: 'r-1', seed: 7 }, null, '06:00');
  check('Phase 12: Send to the Aprc carries the advance as its own heading', da.items.some((x) => x.head === 'The Advance' && x.children.length === 2), JSON.stringify(da.items.map((x) => x.head)));
}

// ── Phase 13: the covering troops' battle (SZB, C&SC 2010), read from a built C Tps plan (a BG's, a Cbt Gp's: a delay
//    with its sz block) or a Div defence's SZ (the defence kept, its C Tps' delay beside it); the hold rule
//    (wargame.szHold); a DL's DTG; the C Tps plan's what-if moves left out ──
{
  const PS = await import('../../MS/Engines/DeploymentBuilder/PlanSolve.ts');
  const PM = await import('../../MS/Engines/ImportExport/Plan.ts');
  const Plan = PM.default ?? PM.Plan;
  const planDoc13 = json('MS/Data/PlanDoctrine.json');
  const ctx13 = { doc: { plan: planDoc13, ocoka: json('MS/Data/OcokaDoctrine.json') }, symbols: json('MS/Data/Symbols.json') };
  check('Phase 13: the level from the recipe id (BG options 1-3, Cbt Gp options 1-3; a Div defence is not one)', S.ctpsLevelOfRecipe('bg-ctps-two-up') === 'bg' && S.ctpsLevelOfRecipe('bg-ctps-narrow') === 'bg'
    && S.ctpsLevelOfRecipe('cbtgp-ctps-opt3') === 'cbtgp' && S.ctpsLevelOfRecipe('div-def-two-up') === null && S.ctpsLevelOfRecipe('bn-delay') === null && S.ctpsLevelOfRecipe(null) === null);
  const man = readFileSync(resolve(repo, 'MS/Engines/WargameSettingsManifest.ts'), 'utf8');
  const quoted = (v) => (v.includes("'") ? JSON.stringify(v) : `'${v}'`);
  check("Phase 13: wargame.szHold: the book's turn by default, outflank and reach beside it, worded as the setting words them", json('MS/Data/Settings.json').wargame?.szHold === 'turn' && Object.keys(S.SZ_HOLD_WORDS).join() === 'turn,outflank,reach'
    && Object.entries(S.SZ_HOLD_WORDS).every(([k, v]) => man.includes(`{ value: '${k}', label: ${quoted(v)} }`)));
  // a recipe laid as the Mgr places it: the solver's y (toward the En) to the east, the En drawn to the east of it
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const rawToM = (p) => ({ x: (p.x * Math.PI * R) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (p.y * Math.PI) / 360)) });
  const refs = (de) => { const out = []; const add = (p) => { if (p && p.x != null && p.y != null) out.push(p); }; add(de.GEOM); add(de.OPTIONS?.GEOM); if (Array.isArray(de.CTRL_PTS)) de.CTRL_PTS.forEach(add); if (de.BASE_LN_PTS) { add(de.BASE_LN_PTS.startPt); add(de.BASE_LN_PTS.midPt); add(de.BASE_LN_PTS.endPt); } return [...new Set(out)]; };
  const AT = [72.15, 28.47];
  const lay = (id, { dtg = {}, solve = {} } = {}) => {
    const rec = json(`MS/Data/Deployments/Recipes/${id}.json`);
    const res = PS.solveRecipe(rec, ctx13, { detail: 'coy', alternates: 'visible', ...solve });
    const pivot = res.items.find((i) => i.role === 'hq')?.pts[0] ?? res.items[0].pts[0];
    const kx = 111320 * Math.cos((AT[1] * Math.PI) / 180), ky = 110574;
    const move = (p) => { const x = p.x - pivot.x, y = p.y - pivot.y; return { x: r6(AT[0] + y / kx), y: r6(AT[1] - x / ky) }; };
    const out = PS.toPlanDocument(res, Plan.createSymbol, Plan.createOverlay, 1000, { labelSize: 7 });
    for (const o of out.doc.poObj.plnOrdrOverlay) for (const sym of o.plnOrdrSymbolSet) {
      const de = JSON.parse(sym.drawEss);
      for (const ref of refs(de)) { const q = move(rawToM(ref)); ref.x = q.x; ref.y = q.y; }
      const role = out.roles[sym.plnOrdrSymbolPK.plnOrdrSymbolId];
      if (role) de.PB = { role, recipe: rec.id, planId: 'P1', name: rec.name };
      if (role && dtg[role]) de.AMPLIFIER = { ...(de.AMPLIFIER ?? {}), DTG: dtg[role] };
      sym.drawEss = JSON.stringify(de);
    }
    return K.recordsFromPlanDoc(out.doc).map((r) => ({ id: r.id, drawEss: r.drawEss, attrs: r.drawEss.PB ? { pbRole: r.drawEss.PB.role, pbRecipe: r.drawEss.PB.recipe, pbPlanId: 'P1', deploymentName: rec.name } : {} }));
  };
  const enRecs = [
    { id: 'en-a', drawEss: { SIDC: '10062500001514030000', SYM_GEO_TYPE: 'Area', CTRL_PTS: [[72.40, 28.47], [72.30, 28.47], [72.22, 28.47]].map(([x, y]) => merc(x, y)), AMPLIFIER: { SIDC: '10062500001514030000', UNIQUE_DESIG: 'Main' } } },
    { id: 'en-u', drawEss: { SIDC: '10061000161211000000', SYM_GEO_TYPE: 'FPoint', CTRL_PTS: [merc(72.42, 28.47)], AMPLIFIER: { SIDC: '10061000161211000000', UNIQUE_DESIG: 'En Bn' } } },
  ];
  const O13 = { ...OPTS, hLocal: '07:00', dDay: '2026-12-10', fromH: -2, toH: 30 };
  const build = (records, o = {}) => S.buildScenario({ records: [...records, ...enRecs], check: null, apchs: null, limits: {}, options: { ...O13, ...o } });
  const chain = (w, unit) => w.groups.filter((g) => g.units[0] === unit).map((g) => `${g.hold.posn}>${g.to}`).join(' ');

  // a BG's C Tps battle, two CATs up and one in depth (SZB p 17 para 28 b (1))
  const two = build(lay('bg-ctps-two-up'));
  const w2 = two.scenario?.courses[0]?.withdrawal;
  const u2 = (role) => two.scenario?.units.find((u) => u.role === role);
  check("Phase 13 BG two up: a delay with its sz block (the BG's, successive, held by the book's turn by default, the BHOL its end, a KG)", w2?.kind === 'delay' && w2.sz?.level === 'bg' && w2.sz.technique === 'successive' && w2.sz.hold === 'turn' && w2.sz.bhol === 'bhol' && w2.sz.kgs?.length === 1, JSON.stringify(w2?.sz));
  check('Phase 13 BG two up: the posns in order back: the mask posn, DL 1-3, the BHOL with its two passage points (SZB pp 21-22 para 35)', w2?.posns.map((p) => `${p.id}/${p.kind}`).join() === 'mask/mask,dl1/dl,dl2/dl,dl3/dl,bhol/bhol' && w2.posns[4].passage?.length === 2 && w2.posns[4].line?.length >= 2,
    w2?.posns.map((p) => `${p.id}/${p.kind}`).join());
  check('Phase 13 BG two up: the mask Tp back to DL 1 (p 19 para 32 c); each CAT holds DL 1, 2 and 3 in turn, then the BHOL (pp 14-15)', w2 && chain(w2, u2('mask')?.id) === 'mask>dl1'
    && ['fwdLUnit', 'fwdRUnit', 'resUnit'].every((r) => chain(w2, u2(r)?.id) === 'dl1>dl2 dl2>dl3 dl3>bhol') && w2.groups.every((g) => g.mounted) && w2.groups.filter((g) => g.role === 'cat').length === 9,
    w2?.groups.map((g) => `${g.label}: ${g.hold.posn}>${g.to}`).join(' | '));
  check("Phase 13 BG two up: each CAT's first leg on its drawn fall-back route; the BG HQ back with the CAT nearest it", w2 && w2.groups.filter((g) => g.role === 'cat' && g.hold.posn === 'dl1').every((g) => g.route?.length >= 2) && w2.groups.filter((g) => g.units.includes(u2('hq')?.id)).length === 3
    && two.notes.some((n) => /BG HQ goes back with/.test(n)));
  check('Phase 13 BG two up: what was read said (the mask, the DLs held by the rule, the passage points), the bodies taken as tracked', two.notes.some((n) => /the BG's C Tps battle: the mask posn held until the En is within its reach[\s\S]*3 DLs on successive lines[\s\S]*each held 3 h from contact \(wargame\.szHold: turn\)[\s\S]*at 2 passage points/.test(n))
    && two.notes.some((n) => /taken as tracked: the C Tps are mobile troops/.test(n)) && two.counts.szDls === 3, two.notes.join(' | '));
  // the narrow sector: alternate DLs, the forward CAT back through the one behind (p 17 para 28 b (3), Fig 3 p 16)
  const nar = build(lay('bg-ctps-narrow'));
  const wn = nar.scenario?.courses[0]?.withdrawal;
  const un = (role) => nar.scenario?.units.find((u) => u.role === role)?.id;
  check('Phase 13 BG narrow: alternate DLs: the CATs on DL 1 go to DL 3, the CAT on DL 2 to the BHOL', wn?.sz?.technique === 'alternate' && chain(wn, un('fwdCUnit')) === 'dl1>dl3 dl3>bhol' && chain(wn, un('depthUnit')) === 'dl2>bhol' && chain(wn, un('resUnit')) === 'dl1>dl3 dl3>bhol',
    wn?.groups.map((g) => `${g.label}: ${g.hold.posn}>${g.to}`).join(' | '));
  // a Cbt Gp's: three BGs, no mask
  const cg = build(lay('cbtgp-ctps-opt1'));
  const wc = cg.scenario?.courses[0]?.withdrawal;
  check('Phase 13 Cbt Gp: its BGs hold every DL in turn (no mask posn), the BHOL with two passage points', wc?.sz?.level === 'cbtgp' && !wc.posns.some((p) => p.kind === 'mask') && wc.groups.length === 9 && wc.groups.every((g) => g.role === 'bg') && wc.posns.find((p) => p.id === 'bhol')?.passage?.length === 2
    && cg.notes.some((n) => /the Cbt Gp's C Tps battle: 3 DLs/.test(n)), wc?.groups.map((g) => g.label).join(' | '));
  // a DL's phase-line DTG overrides the rule for that DL
  const dt = build(lay('bg-ctps-two-up', { dtg: { dl2: '1300 D Day' } }));
  const wd = dt.scenario?.courses[0]?.withdrawal;
  check("Phase 13: a DL's DTG (1300 D Day, H 07:00) holds it until H+6:00, the other DLs by the rule, said", wd && wd.groups.filter((g) => g.hold.posn === 'dl2').every((g) => g.hold.untilH === 6) && wd.groups.filter((g) => g.hold.posn !== 'dl2').every((g) => g.hold.untilH == null)
    && dt.notes.some((n) => n.includes("DL 2 until 1300 D Day as its phase line's DTG says")));
  const dtBad = build(lay('bg-ctps-two-up', { dtg: { dl2: '1300 D Day' } }), { hLocal: '' });
  check("Phase 13: a DL's DTG with no H is said, not read (and H missing stops the scenario)", !dtBad.scenario && dtBad.missing.some((m) => m.id === 'clock' && m.blocking) && dtBad.notes.some((n) => /DL 2 1300 D Day: not read \(H is not set\)/.test(n)), dtBad.notes.filter((n) => /DL 2/.test(n)).join(' | '));
  // the hold rule set on an example already built (the Start view's chips)
  const sc2 = structuredClone(two.scenario);
  check('Phase 13: holdSz sets the rule on every C Tps battle and counts its DLs; none on a scenario without one', S.holdSz(sc2, 'outflank') === 3 && sc2.courses[0].withdrawal.sz.hold === 'outflank'
    && S.holdSz(json('MS/Data/Wargame/Examples/ex1-bn-def-plains.json'), 'reach') === null && S.holdSz(json('MS/Data/Wargame/Examples/ex12-bn-wdr-night.json'), 'reach') === null);
  const rch = build(lay('bg-ctps-two-up'), { szHold: 'reach' });
  check('Phase 13: wargame.szHold reach read into the sz block and the note', rch.scenario?.courses[0]?.withdrawal?.sz?.hold === 'reach' && rch.notes.some((n) => /each held until the En is within its reach \(wargame\.szHold: reach\)/.test(n)));

  // a Div defence's SZ in the desert (SZB p 3: 20-50 km): its C Tps on DL 1 back on three DLs to the BHOL, the defence kept
  const dd = build(lay('div-def-two-up', { solve: { ground: 'desert', szBorderM: 35000 } }));
  const wv = dd.scenario?.courses[0]?.withdrawal;
  const ct = dd.scenario?.units.filter((u) => u.role === 'ctps') ?? [];
  const cL = ct.find((u) => u.label === 'C Tps (L)'), cR = ct.find((u) => u.label === 'C Tps (R)');
  check("Phase 13 Div def (desert): the SZ as the Div's, three DLs to the BHOL, each C Tps every DL in turn", wv?.kind === 'delay' && wv.sz?.level === 'div' && wv.posns.map((p) => p.kind).join() === 'dl,dl,dl,bhol' && wv.groups.length === 6 && wv.groups.every((g) => g.role === 'ctps'),
    JSON.stringify(wv?.sz) + ' ' + wv?.posns.map((p) => p.kind).join());
  check('Phase 13 Div def (desert): the two C Tps told apart by their side facing the En (the En to the east: (L) to the north), the units renamed too', ct.length === 2 && !!cL && !!cR && cL.at[1] > cR.at[1]
    && wv.groups.filter((g) => g.units[0] === cL.id).every((g) => g.label.startsWith('C Tps (L) from')), ct.map((u) => `${u.label} ${u.at[1]}`).join(' | '));
  check('Phase 13 Div def (desert): it stays a defence, said', dd.notes.some((n) => /stays a defence: its Own moves are timed against the En as the C Tps hold him/.test(n)));

  // the examples: a C Tps plan's what-if moves are left out (the check reads it as a defence), the Div defence keeps its own
  const recsOf = (pd) => K.recordsFromPlanDoc(pd).map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: pb ? (pb.role === 'en' ? { pbRole: 'en', pbMeta: pb.meta } : { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name }) : {} }; });
  for (const [id, kind] of [['ex19-bg-ctps', 'delay'], ['ex21-div-def-desert-sz', 'def']]) {
    const tc = json(`tools/wargame-test/terrain-checks/${id}.json`);
    const b = S.buildScenario({ records: recsOf(json(`MS/Data/Wargame/Examples/${id}.plan.json`)), checks: tc.reports, apchs: null, limits: {}, options: { ...O13, kind, withdrawal: S.withdrawalFiguresFrom(planDoc13) } });
    const c = b.scenario?.courses[0];
    const trig = (tc.reports[c?.planId || 'own']?.whatIf?.triggers ?? []).filter((t) => !String(t.id ?? '').startsWith('shell-') && t.route?.pts?.length && !t.route.blocked);
    if (kind === 'delay') check(`Phase 13 ${id}: the plan check's what-if moves left out (the C Tps move by their DLs), said`, trig.length > 0 && (c?.moves ?? []).length === 0 && b.notes.some((n) => new RegExp(`Course ${c.id}: ${trig.length} what-if moves? of the plan check left out`).test(n)), `${trig.length} triggers, ${(c?.moves ?? []).length} moves`);
    else check(`Phase 13 ${id}: the Div defence keeps its what-if moves beside its SZ`, trig.length > 0 && c?.moves?.length === trig.length && c.withdrawal?.sz?.level === 'div', `${trig.length} triggers, ${(c?.moves ?? []).length} moves`);
  }
  const ex19 = json('MS/Data/Wargame/Examples/ex19-bg-ctps.json'), ex20 = json('MS/Data/Wargame/Examples/ex20-cbtgp-ctps.json'), ex21 = json('MS/Data/Wargame/Examples/ex21-div-def-desert-sz.json');
  check("Phase 13 examples: ex19 a BG's battle (mask, DLs, BHOL), ex20 a Cbt Gp's, ex21 a Div defence's SZ; each C Tps plan tested on its delay", ex19.courses[0].withdrawal?.sz?.level === 'bg' && ex19.courses[0].withdrawal.posns[0].kind === 'mask' && ex19.success.some((s) => s.kind === 'delayFor' && s.forH === 12)
    && ex20.courses[0].withdrawal?.sz?.level === 'cbtgp' && ex20.success.some((s) => s.kind === 'delayFor' && s.forH === 8) && ex21.kind === 'def' && ex21.courses[0].withdrawal?.sz?.level === 'div' && ex21.courses[0].withdrawal.posns.some((p) => p.kind === 'dl'));

  // the Aprc text: a course with a C Tps battle has its own block, a plain withdrawal keeps THE WITHDRAWAL
  const zf = (o) => ({ id: 'f', kind: 'measure', model: 'withdraw', trust: 'strong', course: 'A', title: 'x', decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 1, seed: 7, sample: [0] }, answer: { text: 'x', odds: null, range: null, unit: '' }, ...o });
  const zset = { rev: 1, basedOn: 1, steady: false, book: true, courses: [], findings: [
    zf({ id: 'f-wdr-a-dl1', title: 'DL 1: held, then falls back', answer: { text: 'Held from H+1:10 to H+4:10.', odds: null, range: null, unit: 'h from H' } }),
    zf({ id: 'f-wdr-a-kg-o1', title: 'The killing grounds: Main', answer: { text: 'In KG 1 for 25 min.', odds: null, range: null, unit: 'min' } }),
    zf({ id: 'f-wdr-a-bhol', title: 'Through BHOL before the En closes', answer: { text: 'Through at H+11:00.', odds: null, range: null, unit: 'h from H' } }),
    zf({ id: 'f-wdr-a-delay-o1', title: 'The delay gained: Main', answer: { text: '10.5 h gained.', odds: null, range: null, unit: 'h' } }),
    zf({ id: 'f-wdr-b-g1', course: 'B', title: 'A Coy: in at New Main Posn', answer: { text: 'In at H+5:40.', odds: null, range: null, unit: 'h from H' } }),
  ] };
  const tz = F.aprcText(zset, { run: 'r-1', seed: 7 }, null, '07:00');
  check('Phase 13: the C Tps battle goes to the Aprc as THE C TPS BATTLE (its DLs, KGs, BHOL and the delay gained), a plain withdrawal as THE WITHDRAWAL', /THE C TPS BATTLE\s+a\. DL 1: held, then falls back \(Course A\)[\s\S]*b\. The killing grounds: Main[\s\S]*c\. Through BHOL[\s\S]*d\. The delay gained: Main[\s\S]*THE WITHDRAWAL\s+a\. A Coy: in at New Main Posn \(Course B\)/.test(tz) && !/THE WITHDRAWAL[\s\S]*DL 1: held/.test(tz), tz);
  const dz = F.aprcDrafts(zset, { run: 'r-1', seed: 7 }, null, '07:00');
  check('Phase 13: Send to the Aprc carries the C Tps battle as its own heading', dz.items.some((x) => x.head === 'The C Tps Battle' && x.children.length === 4) && dz.items.some((x) => x.head === 'The Withdrawal' && x.children.length === 1), JSON.stringify(dz.items.map((x) => x.head)));
}

// ── Phase 14: an attack read from its symbols alone (no Check my plan): the arrow, its Obj, FUP and SL drawn (the user,
//    3 Dec 2026); units and Assy Area as Phase 9; no gates, said; a drawn advance left out, said ──
{
  const planDoc = json('MS/Data/PlanDoctrine.json');
  const doc = { plan: planDoc, ocoka: json('MS/Data/OcokaDoctrine.json') };
  const fig = S.attackFiguresFrom(planDoc);
  check('Phase 14: the echelon strengths from PlanDoctrine enemy.levels (a Bn 4 Coys, a Bde 12)', fig.levels?.['15'] === 1 && fig.levels['16'] === 4 && fig.levels['18'] === 12 && !('basis' in fig.levels), JSON.stringify(fig.levels));
  check('Phase 14: the check\'s attack echelon by strength (27 a Div, 9 a Bde, 3 a Bn, else a Coy)', K.attackEchelonOf(27) === '21' && K.attackEchelonOf(9) === '18' && K.attackEchelonOf(3) === '16' && K.attackEchelonOf(2.9) === '15');
  const AO = { ...OPTS, attack: fig };
  const recsOf = (pd, keep) => K.recordsFromPlanDoc(pd).map((r) => { const pb = r.drawEss.PB; return { id: r.id, drawEss: r.drawEss, attrs: keep && pb ? (pb.role === 'en' ? { pbRole: 'en', pbMeta: pb.meta } : { pbRole: pb.role, pbRecipe: pb.recipe, pbPlanId: pb.planId, pbMeta: pb.meta ?? undefined, deploymentName: pb.name }) : {} }; });
  const ex7Recs = recsOf(json('MS/Data/Wargame/Examples/ex7-own-bn-attk.plan.json'), false);
  const byCk = S.buildScenario({ records: ex7Recs, check: K.checkPlan(ex7Recs, doc, {}), options: AO }).scenario;
  const bs = S.buildScenario({ records: ex7Recs, check: null, options: AO });
  const as = bs.scenario?.courses[0].attack;
  check('Phase 14 ex7: with no check the attack is read from the symbols: Atk1 and Atk2 at H, Atk3 left out (no FUP of its own), said',
    as?.from === 'symbols' && as.phases.map((p) => p.label).join() === 'Atk1,Atk2' && JSON.stringify(as.leftOut) === '[{"label":"Atk3","lacks":["fup"]}]'
    && bs.notes.some((n) => n === 'Attack axis Atk3 left out: no FUP of its own within 4 km of its tail.'), JSON.stringify(as?.leftOut));
  const strip = (p) => { const { read, ...rest } = p; return JSON.stringify(rest); };
  check('Phase 14 ex7: each phase read from the symbols is the phase the check gives (units, FUP, SL, axis, Obj)', as && as.phases.every((p, i) => strip(p) === JSON.stringify(byCk.courses[0].attack.phases[i])),
    as?.phases.map((p, i) => `${strip(p) === JSON.stringify(byCk.courses[0].attack.phases[i])}`).join());
  check('Phase 14 ex7: how each phase was read (the nearest Coy, the SL drawn, an En posn)', as?.phases.every((p) => p.read?.units === 'nearest' && p.read.sl === 'sl' && p.read.obj === 'posn' && !p.read.assy), JSON.stringify(as?.phases.map((p) => p.read)));
  check('Phase 14 ex7: a checked attack carries no read and no "from"', byCk.courses[0].attack.from === undefined && byCk.courses[0].attack.phases.every((p) => !p.read) && !byCk.courses[0].attack.leftOut);
  check('Phase 14 ex7: no gates, said; the C Attk and its counts as with the check', bs.scenario.courses[0].gates.length === 0 && bs.missing.some((m) => m.id === 'gates') && bs.notes.some((n) => /has no plan check: its attack is read from the symbols alone/.test(n))
    && bs.scenario.enOptions.length === 1 && bs.scenario.enOptions[0].reaction?.echelon === '15' && bs.counts.phases === 2 && bs.counts.catk === 1 && bs.counts.atkFromSymbols === 1, JSON.stringify(bs.counts));
  check('Phase 14 ex7: the kind is an attack with no check and no kind given', bs.scenario.kind === 'attk');
  const cap = S.buildScenario({ records: ex7Recs, check: null, limits: { by: '0900', night: true }, options: AO }).scenario;
  check('Phase 14 ex7: the Aprc\'s night and "captured by" taken as with the check (at the deepest Obj read)', cap.courses[0].attack.night === true && cap.success.some((s) => s.kind === 'capturedBy' && s.byH === 3.5));
  // an arrow drawn far from any Obj: an advance drawn by hand, left out and said
  const atk1 = ex7Recs.find((r) => K.readSymbols([r])[0]?.label === 'Atk1');
  const far = structuredClone(atk1);
  far.id = 'adv-far';
  for (const p of far.drawEss.CTRL_PTS) p.x -= 0.15;
  if (far.drawEss.BASE_LN_PTS) for (const k of ['startPt', 'midPt', 'endPt']) far.drawEss.BASE_LN_PTS[k].x -= 0.15;
  far.drawEss.AMPLIFIER = { ...(far.drawEss.AMPLIFIER ?? {}), UNIQUE_DESIG: 'Adv 1' };
  const ba = S.buildScenario({ records: [...ex7Recs, far], check: null, options: AO });
  check('Phase 14: an arrow with no Obj near its head is an advance drawn by hand: left out, said with where to build it', ba.scenario?.courses[0].attack?.leftOut?.some((l) => l.label === 'Adv 1' && l.lacks.join() === 'obj')
    && ba.notes.some((n) => /Attack axis Adv 1 left out: no Obj within 2 km of its head: an advance drawn by hand is not timed \(build it in the Intelligent Deployment tab\)/.test(n)), JSON.stringify(ba.scenario?.courses[0].attack?.leftOut));
  // no SL drawn: every axis lacks it, so no attack, said
  const noSl = ex7Recs.filter((r) => K.readSymbols([r])[0]?.key !== '25140303');
  const bn = S.buildScenario({ records: noSl, check: null, options: AO });
  check('Phase 14: with no SL drawn no axis is read: no attack, each said', !bn.scenario?.courses[0].attack && bn.notes.some((n) => /Attack axis Atk1 left out: no SL \(a later phase: or phase line\) within 1\.5 km of its tail/.test(n)) && bn.notes.some((n) => /none of its axes can be read from the symbols/.test(n)) && bn.scenario?.kind !== 'attk');
  // a Bde attack (ex9): its Bns, one each; Axis 4 (no FUP of its own) left out, as the user's rule says
  const ex9Recs = recsOf(json('MS/Data/Wargame/Examples/ex9-own-bde-attk.plan.json'), false);
  const a9 = S.buildScenario({ records: ex9Recs, check: null, options: AO }).scenario?.courses[0].attack;
  check('Phase 14 ex9: a Bde attack read from its symbols: three Bns at H, Axis 4 left out (no FUP of its own)', a9?.phases.length === 3 && a9.phases.every((p) => p.units.length === 1 && !p.after) && a9.leftOut?.[0]?.label === 'Axis 4' && a9.leftOut[0].lacks.join() === 'fup', JSON.stringify(a9?.leftOut));
  // a built attack plan with no check: its Coy arrows (axisL / axisR) one axis, its Coys and Assy by role
  const ex2Recs = recsOf(json('MS/Data/Wargame/Examples/ex2-bn-attk-flanks.plan.json'), true);
  const b2 = S.buildScenario({ records: ex2Recs, check: null, checks: null, options: AO });
  check('Phase 14 ex2: a built attack plan with no check is read from its symbols, course by course: its Coy arrows one axis, its Coys and Assy Area by role',
    b2.scenario?.courses.length === 3 && b2.scenario.courses.every((c) => c.attack?.from === 'symbols' && c.attack.phases.length === 1 && c.attack.phases[0].units.length === 2 && c.attack.phases[0].read.units === 'role' && c.attack.phases[0].read.assy === 'drawn' && c.attack.phases[0].read.obj === 'objective') && b2.counts.atkFromSymbols === 3,
    JSON.stringify(b2.scenario?.courses.map((c) => c.attack?.phases.map((p) => p.read))));
  // Coy arrows drawn by hand side by side (ex2's left flank, roles taken off): one axis, its Coys named on the arrows
  const ownA = ex2Recs.filter((r) => r.attrs.pbPlanId === 'ex2-bn-attk-flanks-A' || r.attrs.pbRole === 'en' || !r.attrs.pbPlanId).map((r) => ({ ...r, attrs: r.attrs.pbRole === 'en' ? r.attrs : {} }));
  const bh = S.buildScenario({ records: ownA, check: null, options: AO });
  const ph = bh.scenario?.courses[0].attack?.phases;
  check('Phase 14: two Coy arrows drawn by hand side by side read as one axis (PlanCheck mergeCoyArrows), the Coys named on them', ph?.length === 1 && ph[0].label === 'A Coy, B Coy' && ph[0].read.units === 'label' && ph[0].units.length === 2, JSON.stringify(ph?.map((p) => [p.label, p.read])));
  // never a defence, a withdrawal, an advance or a crossing
  const idx = json('MS/Data/Wargame/Examples/index.json');
  const notAtk = idx.examples.filter((e) => e.kind !== 'attk' || e.crossing);
  const wrong = notAtk.filter((e) => {
    const b = S.buildScenario({ records: recsOf(json(`MS/Data/Wargame/Examples/${e.plan}`), true), check: null, checks: null, options: { ...AO, kind: e.kind } });
    return b.scenario?.courses.some((c) => c.attack?.from === 'symbols');
  }).map((e) => e.id);
  check('Phase 14: no defence, withdrawal, delay, advance, C Tps battle or crossing example is read as an attack from its symbols', notAtk.length >= 15 && wrong.length === 0, wrong.join(', '));
  // the example: ex22 (Plan 7, an Assembly Area drawn behind the FUP, no check, no gates)
  const e22 = idx.examples.find((e) => e.id === 'ex22-own-bn-attk-symbols');
  const s22 = e22 && json(`MS/Data/Wargame/Examples/${e22.file}`);
  const a22 = s22?.courses[0].attack;
  check('Phase 14 ex22: in the index, read from its symbols with the Assy Area drawn, no gates, Atk3 left out', !!e22 && e22.kind === 'attk' && !e22.terrainFile && a22?.from === 'symbols' && a22.phases.length === 2 && a22.phases.every((p) => p.assy && p.read.assy === 'drawn') && s22.courses[0].gates.length === 0 && a22.leftOut?.[0]?.label === 'Atk3',
    JSON.stringify(a22?.phases.map((p) => p.read)));
  // the board's words: THE ATTACK leads with the read finding
  const rf = (o) => ({ id: 'f', kind: 'measure', model: 'assault', trust: 'strong', course: 'A', title: 'x', decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 1, seed: 7, sample: [0] }, answer: { text: 'x', odds: null, range: null, unit: '' }, ...o });
  const rset = { rev: 1, basedOn: 1, steady: false, book: true, courses: [], findings: [
    rf({ id: 'f-atk-a-p1', title: 'Atk1: En A Coy', answer: { text: 'Taken at H+1:52. Read from the symbols (no plan check).', odds: null, range: null, unit: 'h from H' } }),
    rf({ id: 'f-atk-a-read', kind: 'watch', title: 'Read from the symbols (no plan check)', answer: { text: 'The attack was read from the symbols on the map, with no Check my plan.', odds: null, range: null, unit: '' } }),
  ] };
  const tr = F.aprcText(rset, { run: 'r-1', seed: 7 }, null, '05:30');
  check('Phase 14: Copy for the Aprc leads THE ATTACK with how it was read, each line closing with it', /THE ATTACK\s+a\. Read from the symbols \(no plan check\) \(Course A\): The attack was read from the symbols[\s\S]*b\. Atk1: En A Coy \(Course A\): Taken at H\+1:52\. Read from the symbols \(no plan check\)\./.test(tr), tr);
}

// ── the Ground Guide's own shapes: lines as [x, y] (MercXY), onto as a word, hitAt as [x, y] ──
{
  const arr = (p) => [p.x, p.y];
  const real = { id: 'A', viable: true, line: aa.line.map(arr), alongM: aa.alongM, widthM: aa.widthM, onto: 'frontal', hitAt: arr(aa.onto) };
  const br = S.buildScenario({ records: plan, check: check1, apchs: { aas: [real] }, options: OPTS });
  const o = br.scenario?.enOptions?.[0];
  const finite = (l) => l.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  check('approaches as the Ground Guide gives them ([x, y]): finite [lon, lat] lines and area', !!o && finite(o.avenue.line) && finite(br.scenario.area.ring) && o.avenue.widthM.length === o.avenue.line.length,
    JSON.stringify(o?.avenue.line[0]));
  check('approaches as the Ground Guide gives them: onto from hitAt, never from the word', !!o?.onto && Math.abs(o.onto[0] - sc2.enOptions[0].onto[0]) < 1e-9);
}

// ── Own moves: the check's what-if triggers, with their routes through the check's frame (phase 2) ──
{
  const ownU = sc2.units.filter((u) => u.side === 'own' && sc2.courses[0].units.includes(u.id));
  const who = ownU[0].label;
  const anchor = merc(centre[0], centre[1]);
  const frame = { anchor, bearing: 0, k: 1 / Math.cos((centre[1] * Math.PI) / 180), pivot: { x: 0, y: 0 } };
  const whatIf = { triggers: [
    { id: 'cpen-main', trigger: 'Penetration on 1 (main)', who, from: who, to: 'C Pen posn', route: { pts: [{ x: 0, y: 0 }, { x: 0, y: 1000 }, { x: 500, y: 2000 }], lengthM: 2100, min: 30, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 30, enemyMin: 60, st: 'pass', reason: '', coveredBy: '' },
    { id: 'shell-a', trigger: 'Heavy shelling on A', who, from: who, to: 'Alt A', route: { pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], lengthM: 100, min: 5, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 5, enemyMin: null, st: 'pass', reason: '', coveredBy: '' },
    { id: 'sup-2', trigger: 'Enemy on 2', who: 'Nobody by that name', from: '', to: 'Sup posn', route: { pts: [{ x: 3000, y: 0 }, { x: 3000, y: 800 }], lengthM: 800, min: 12, slowPct: 0, coveredPct: null, detour: false, blocked: true }, min: null, enemyMin: 40, st: 'fail', reason: '', coveredBy: '' },
  ] };
  const bm = S.buildScenario({ records: plan, check: { ...check1, whatIf, frame }, apchs: { aas: [aa] }, options: OPTS });
  const mv = bm.scenario.courses[0].moves;
  check('moves: one per what-if route, shelling and blocked routes left out', mv.length === 1, `${mv.length} moves`);
  check('moves: the unit named by the trigger, its route as [lon, lat] through the frame', mv[0].unit === ownU[0].id && mv[0].route.length === 3
    && Math.abs(mv[0].route[0][0] - centre[0]) < 1e-6 && Math.abs(mv[0].route[0][1] - centre[1]) < 1e-6 && mv[0].route[1][1] > centre[1] + 0.008 && mv[0].route[1][1] < centre[1] + 0.01,
    JSON.stringify(mv[0].route));
  check('moves: must beat the En to where the route ends', mv[0].trigger.kind === 'decision' && mv[0].trigger.needBy.enAt[0] === mv[0].to[0] && mv[0].to === mv[0].route[2] && !mv[0].trigger.needBy.option);
  check('moves: shelling left out, and said so', bm.notes.some((x) => x.includes('under shelling')));
  // 5 Dec 2026: a check with the En attack timeline: each move ordered at one event and done by another, sent as
  // from.event / needBy.event with the approach and where it meets Own FDL; a move under shelling is timed too; an event
  // the service does not time (E0) or a pair the wrong way round keeps the race to the place
  const tl = [{ apch: 'A1', main: true, e1: 40, e2: 100, e3: 120, e4: 190, at: { x: 0, y: 2500 } }, { apch: 'A2', main: false, e1: 50, e2: 110, e3: 130, e4: null }];
  const ev = (e, apch, min) => ({ ev: e, apch, min });
  const whatIfT = { timeline: tl, triggers: [
    { ...whatIf.triggers[0], orderedAt: ev('E3', 'A1', 120), dueBy: ev('E4', 'A1', 190), windowMin: 70 },
    { ...whatIf.triggers[1], orderedAt: ev('E1', 'A2', 50), dueBy: ev('E2', 'A2', 110), windowMin: 60 },
    { ...whatIf.triggers[0], id: 'sup-1', to: 'Sup posn 1', orderedAt: ev('E0', 'A1', 0), dueBy: ev('E2', 'A1', 100), windowMin: 100 },
    { ...whatIf.triggers[0], id: 'sup-3', to: 'Sup posn 3', orderedAt: ev('E2', 'A1', 100), dueBy: ev('E1', 'A1', 40), windowMin: -60 },
  ] };
  const be = S.buildScenario({ records: plan, check: { ...check1, whatIf: whatIfT, frame }, apchs: { aas: [aa] }, options: OPTS });
  const me = be.scenario.courses[0].moves;
  const fdl = S.toLonLat(S.planToWorld(frame, tl[0].at));
  check('moves (events): the C Pen ordered at E3, done by E4 on A1, where A1 meets Own FDL; no enAt', me.length === 4 && me[0].trigger.from?.event === 'E3' && me[0].trigger.needBy.event === 'E4'
    && me[0].trigger.needBy.apch === 'A1' && Math.abs(me[0].trigger.needBy.fdl[1] - fdl[1]) < 1e-12 && !me[0].trigger.needBy.enAt, JSON.stringify(me.map((m) => m.trigger)));
  check('moves (events): a move under shelling timed by its events (E1 to E2 on A2, no fdl on that timeline)', me[1].trigger.from?.event === 'E1' && me[1].trigger.needBy.event === 'E2' && me[1].trigger.needBy.apch === 'A2' && !me[1].trigger.needBy.fdl);
  check('moves (events): E0 or a pair the wrong way round keeps the race to the place', !!me[2].trigger.needBy.enAt && !me[2].trigger.from && !!me[3].trigger.needBy.enAt && !me[3].trigger.from);
  check('moves (events): said, with the events named, the shelled one counted, the missing fdl and the raced ones', be.notes.some((x) => /3 Own moves .* ordered at an event of the En attack .*E1 contact to E2 the En H, the C Pen E3 the break-in on Own FDL to E4 Own forward Pls about to be overrun.*1 of them under shelling/.test(x) || /2 Own moves .* ordered at an event of the En attack .*E1 contact to E2 the En H.*1 of them under shelling/.test(x))
    && be.notes.some((x) => /1 evented move without where its approach meets Own FDL/.test(x)) && be.notes.some((x) => /2 Own moves .*whichever approach reaches the place first \(the check gave no events of the En attack for them\)/.test(x)) && !be.notes.some((x) => x.includes('under shelling left out')), be.notes.filter((x) => /move/.test(x)).join(' | '));
  check('moveEvents: E1..E4 only, the earlier first, the approach from dueBy', JSON.stringify(S.moveEvents({ orderedAt: ev('E1', 'A1', 1), dueBy: ev('E2', 'A1', 2) })) === '{"from":"E1","by":"E2","apch":"A1"}'
    && S.moveEvents({ orderedAt: ev('E0', 'A1', 0), dueBy: ev('E2', 'A1', 2) }) === null && S.moveEvents({ orderedAt: ev('E2', 'A1', 2), dueBy: ev('E2', 'A1', 2) }) === null && S.moveEvents({}) === null);
  const r90 = S.planToWorld({ anchor: { x: 0, y: 0 }, bearing: Math.PI / 2, k: 1 }, { x: 0, y: 100 });
  check('planToWorld: the frame turns as PlanFit.toWorld (front to the east)', Math.abs(r90.x - 100) < 1e-9 && Math.abs(r90.y) < 1e-9, JSON.stringify(r90));
}

// ── Phase 6: fire units, killing areas and air avenues from the map ──
let p6 = null;
{
  const c0 = S.planCentre(plan);
  const [lo, la] = c0;
  const sym = (id, sidc, geo, pts, label, attrs) => ({ id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: geo, CTRL_PTS: pts.map(([x, y]) => merc(x, y)), ...(label ? { AMPLIFIER: { SIDC: sidc, UNIQUE_DESIG: label } } : {}) }, ...(attrs ? { attrs } : {}) });
  const box = (dx, dy, w, h) => [[lo + dx, la + dy], [lo + dx + w, la + dy], [lo + dx + w, la + dy + h], [lo + dx, la + dy + h]];
  // invented plan records: the unit and weapon ids are ids only, as a built plan's pbMeta carries them
  const arty = { id: 'test-fd-regt', name: 'Test Fd Regt', unit: 'regt', guns: 18, weapon: { id: '105-mm-how', name: '105 mm How' } };
  const ad = { id: 'test-ad-bty', name: 'Test AD Bty', unit: 'bty', fus: [{ name: 'FU 1', weapons: [{ id: 'rbs-70', name: 'RBS-70', count: 4, effM: 5000 }], effM: 5000 }] };
  const recs = [...plan,
    sym('paa', '10032500002405020000', 'Polygon', box(-0.01, -0.06, 0.01, 0.005), null, { pbPlanId: 'pb-1', pbRole: 'gunArea', pbMeta: { arty, ad } }),
    sym('fu1', '10031000001301000000', 'Point', [[lo + 0.004, la - 0.01]], 'FU 1', { pbPlanId: 'pb-1', pbRole: 'ad1', pbMeta: { arty, ad } }),
    sym('kz', '10032500002423020000', 'Polygon', box(-0.005, 0.03, 0.01, 0.005), 'KZ 1'),
    sym('paa2', '10032500002405020000', 'Polygon', box(0.02, -0.06, 0.01, 0.005), null, { pbRole: 'gunArea' }), // no built plan: left out
  ];
  const air = { side: 'enemy', bandM: [8, 24], routes: [{ id: '1', rank: 1, to: 'LZ 1', line: [[merc(lo - 0.05, la + 0.02).x, merc(lo - 0.05, la + 0.02).y], [merc(lo + 0.05, la + 0.02).x, merc(lo + 0.05, la + 0.02).y]] }] };
  const b = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] }, air, options: OPTS });
  const c = b.scenario?.courses.find((k) => k.planId === 'pb-1');
  const fires = c?.fires ?? [];
  const guns = fires.find((f) => f.kind === 'guns');
  check('Phase 6: a built gun area is a fire unit with the weapon and count its plan was built with', !!guns && guns.weapon === '105-mm-how' && guns.count === 18 && guns.orbatUnit === 'test-fd-regt' && Array.isArray(guns.at), JSON.stringify(guns));
  const fu = fires.find((f) => f.kind === 'ad');
  check('Phase 6: a built AD site is a fire unit with its FU\'s longest-reaching weapon', !!fu && fu.weapon === 'rbs-70' && fu.count === 4 && fu.label === 'FU 1', JSON.stringify(fu));
  const kz = fires.find((f) => f.kind === 'killingArea');
  check('Phase 6: a killing zone drawn by Own is a killing area (a ring)', !!kz && kz.ring.length === 4 && kz.label === 'KZ 1', JSON.stringify(kz));
  check('Phase 6: a gun area with no built plan is left out, said so', fires.filter((f) => f.kind === 'guns').length === 1 && b.notes.some((t) => /left out: no built plan says which unit/.test(t)), b.notes.join(' | '));
  const av = b.scenario?.air?.avenues ?? [];
  check('Phase 6: the Ground Guide\'s air avenues go with the scenario, the En\'s, with its band', av.length === 1 && av[0].side === 'en' && av[0].bandM[0] === 8 && av[0].bandM[1] === 24 && av[0].line.length === 2 && Math.abs(av[0].line[0][1] - (la + 0.02)) < 1e-6, JSON.stringify(av));
  check('Phase 6: the counts carry gun areas, AD fire units, killing areas and air avenues', b.counts.guns === 1 && b.counts.ad === 1 && b.counts.killing === 1 && b.counts.air === 1, JSON.stringify(b.counts));
  check('Phase 6: the scenario still carries no ORBAT content', !/"(children|strength|weapons|vehicles|planRangeM|rofRpm|ammoScale)"/.test(JSON.stringify(b.scenario)));
  const lltr = [...plan, sym('lltr', '10032500001702000000', 'Polyline', [[lo - 0.05, la], [lo + 0.05, la]], 'LLTR 1')];
  const nb = S.buildScenario({ records: lltr, check: check1, apchs: { aas: [aa] }, options: OPTS });
  check('Phase 6: an LLTR with no band of heights is a gap, not blocking', !nb.scenario?.air && nb.missing.some((m) => m.id === 'airBand' && !m.blocking), JSON.stringify(nb.missing));
  const wb = S.buildScenario({ records: lltr, check: check1, apchs: { aas: [aa] }, air: { side: 'enemy', bandM: [24, 61], routes: [] }, options: OPTS });
  check('Phase 6: an LLTR drawn is an air avenue when the Ground Guide gives the band', wb.scenario?.air?.avenues.length === 1 && wb.scenario.air.avenues[0].label === 'LLTR 1' && wb.scenario.air.avenues[0].bandM[1] === 61, JSON.stringify(wb.scenario?.air));
  check('Phase 6: no fires and no air on a plain map', S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario.courses.every((k) => k.fires.length === 0) && !S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario.air);
  p6 = b.scenario;
}

// ── 4 Dec 2026: the units' tracks (GET tracks) on the map and Play on the clock ──
{
  const T = await import('../../MS/Engines/Wargame/WargameTracks.ts');
  const CK = await import('../../MS/Engines/Wargame/WargameClock.ts');
  // a unit waits at A until H, goes north 1 km by H+1 (moving), turns east 1 km by H+2, arrives
  const A = [74.0, 32.0], B = [74.0, 32.0 + 1000 / 110574], E = [74.0 + 1000 / (111320 * Math.cos((32.009 * Math.PI) / 180)), 32.0 + 1000 / 110574];
  const tr = { id: 'u1', label: 'B Coy', side: 'own', move: 'm1', points: [
    { h: -2, at: A, state: 'waiting' }, { h: 0, at: A, state: 'moving' }, { h: 1, at: B, state: 'moving' }, { h: 2, at: E, state: 'arrived' }, { h: 6, at: E, state: 'arrived' }] };
  const near = (a, b, m = 0.5) => !!a && !!b && T.distM(a, b) <= m;
  check('Tracks: outside the track the unit is not there', T.trackAt(tr, -3) === null && T.trackAt(tr, 7) === null);
  check('Tracks: waiting before H at its place', T.trackAt(tr, -1)?.state === 'waiting' && near(T.trackAt(tr, -1)?.at, A));
  check('Tracks: half way up the first leg at H+0:30, moving', T.trackAt(tr, 0.5)?.state === 'moving' && Math.abs(T.distM(A, T.trackAt(tr, 0.5).at) - 500) < 1, JSON.stringify(T.trackAt(tr, 0.5)));
  check('Tracks: a kept point gives its own state', T.trackAt(tr, 2)?.state === 'arrived' && T.trackAt(tr, 0)?.state === 'moving');
  const g = T.goneBy(tr, 1.5);
  check('Tracks: the way gone by H+1:30 is A, B and the head half way east', g.length === 3 && near(g[0], A) && near(g[1], B) && Math.abs(T.distM(B, g[2]) - 500) < 1, JSON.stringify(g));
  check('Tracks: nothing gone before the track, the whole way after it', T.goneBy(tr, -5).length === 0 && T.goneBy(tr, 9).length === 3 && T.wayOf(tr).length === 3);
  check('Tracks: a way that goes somewhere moves, one that waits does not', T.moves(tr) && !T.moves({ ...tr, points: [{ h: 0, at: A, state: 'waiting' }, { h: 5, at: A, state: 'waiting' }] }));
  const tm = T.tickMarks(tr, [-2, 0, 0.5, 1, 1.5, 2, 4]);
  check("Tracks: the clock's hours only where the unit moves (none while it waits or after it arrives)", tm.map((m) => m.h).join(',') === '0,0.5,1,1.5', tm.map((m) => m.h).join(','));
  check('Tracks: the arrow at the end points east (90)', Math.abs(T.endBearing(tr) - 90) < 0.5 && T.endBearing({ ...tr, points: [tr.points[0]] }) === null, String(T.endBearing(tr)));
  check('Tracks: the key is side, id and move', T.trackKey('own', 'u1', 'm1') === 'own|u1|m1' && T.trackKey('en', 'o1') === 'en|o1|');
  const p1 = T.playStep(2, 100, 1, 24), p2 = T.playStep(23.99, 100, 1, 24), p3 = T.playStep(2, 5000, 4, 24), p4 = T.playStep(2, 600, 1, 24);
  check('Play: 1 h a second moves the clock 0.1 h in 100 ms, a slow 600 ms frame 0.6 h; the window end stops it; a long pause counts as a second',
    Math.abs(p1.h - 2.1) < 1e-9 && !p1.done && Math.abs(p4.h - 2.6) < 1e-9 && p2.h === 24 && p2.done && Math.abs(p3.h - 6) < 1e-9 && !p3.done, JSON.stringify([p1, p2, p3, p4]));
  const html = CK.clockHtml({ fromH: -6, toH: 24, h: 3, state: null, busy: false, error: null, playing: false, speedH: 2 });
  const htmlP = CK.clockHtml({ fromH: -6, toH: 24, h: 3, state: null, busy: false, error: null, playing: true, speedH: 3 });
  check('Play: the clock has Play and its speeds, the chosen one selected; playing it says Pause',
    html.includes('data-act="play"') && html.includes('▶ Play') && html.includes('<option value="2" selected>2 h/s</option>') && htmlP.includes('❚❚ Pause') && htmlP.includes('aria-pressed="true"') && htmlP.includes('<option value="3" selected>3 h/s</option>') && htmlP.includes('playing'));
}

// ── against a running service (optional) ──
const url = process.env.WARGAME_TEST_URL;
// ── Phase 3: sensors from the map (Own OPs and drones), the En's OPs as his fixed posns, the user's inputs ──
{
  const c0 = S.planCentre(plan);
  const pt = (id, sidc, lon, lat, label) => ({ id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: 'Point', CTRL_PTS: [merc(lon, lat)], ...(label ? { AMPLIFIER: { SIDC: sidc, UNIQUE_DESIG: label } } : {}) } });
  const recs = [...plan,
    pt('op1', '10032500001601000000', c0[0] + 0.01, c0[1] + 0.01, 'OP 1'),
    pt('uav1', '10032500001820000000', c0[0], c0[1] - 0.01),
    pt('enop1', '10062500001601000000', c0[0], c0[1] + 0.05),
  ];
  const ins = [{ path: 'detect.meanTimeMin', value: 6, reason: 'test' }, { path: 'bad path!', value: 1 }];
  const b = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] }, options: { ...OPTS, inputs: ins } });
  const scs = b.scenario;
  const sens = scs?.courses[0].sensors ?? [];
  check('Phase 3: an Own OP and a drone on the map are the sensors of the course', sens.length === 2 && sens.some((x) => x.kind === 'op') && sens.some((x) => x.kind === 'drone'), JSON.stringify(sens));
  check('Phase 3: sensor positions are [lon, lat] where drawn', sens.some((x) => Math.abs(x.at[0] - (c0[0] + 0.01)) < 1e-6 && Math.abs(x.at[1] - (c0[1] + 0.01)) < 1e-6));
  const enop = scs?.units.find((u) => u.role === 'op');
  check('Phase 3: the En OP is an En unit that looks, in the force of no option', !!enop && enop.side === 'en' && scs.enOptions.every((o) => !o.force.includes(enop.id)), JSON.stringify(enop));
  check('Phase 3: unit ids stay unique with the En OP', scs && new Set(scs.units.map((u) => u.id)).size === scs.units.length);
  check('Phase 3: a drone with no figures is a gap, not blocking', b.missing.some((m) => m.id === 'drone' && !m.blocking));
  check('Phase 3: the inputs of the user go with the scenario', scs && scs.inputs.length === 2 && scs.inputs[0].path === 'detect.meanTimeMin' && scs.inputs[0].value === 6);
  const noTau = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] }, options: OPTS });
  check('Phase 3: without a mean time to detect the notes say the sight findings give no odds', noTau.notes.some((t) => t.includes('detect.meanTimeMin')));
  check('Phase 3: a map with no sensors gives none', S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario.courses.every((c) => c.sensors.length === 0));

  // ── data gap 2: drone types from the books, the En's drones ──
  const wd = json('MS/Data/WargameDoctrine.json');
  const types = S.droneTypesFrom(wd);
  const byId = Object.fromEntries(types.map((t) => [t.id, t]));
  check('Gap 2: the drone types read from WargameDoctrine.json, sorted by id', types.length >= 4 && types.map((t) => t.id).join() === [...types.map((t) => t.id)].sort().join(), types.map((t) => t.id).join());
  check('Gap 2: a type lists the figures its book gives (Heron: endurance, speed, range, ceiling; no height)', byId.heron && ['enduranceH', 'cruiseKmh', 'rangeKm', 'ceilingM'].every((k) => byId.heron.figures.includes(k)) && !byId.heron.figures.includes('heightM') && !byId.heron.figures.includes('night'), JSON.stringify(byId.heron));
  check('Gap 2: the Raven is Own, the Heron the En\'s', byId.raven?.side === 'own' && byId.heron?.side === 'en');
  const of = (l) => S.droneTypeOf(l, types);
  check('Gap 2: labels find their type as the service does', of('Heron 1').type?.id === 'heron' && of('EN SEARCHER MK-II').type?.id === 'searcherMk2' && of('Searcher Mk I').type?.id === 'searcherMk1' && of('RQ-11B Raven').type?.id === 'raven',
    ['Heron 1', 'EN SEARCHER MK-II', 'Searcher Mk I', 'RQ-11B Raven'].map((l) => of(l).type?.id).join());
  check('Gap 2: an excluded word blocks a type (Heron TP is not a Heron)', of('Heron TP').type === null);
  check('Gap 2: a bare family word names no mark', of('Searcher').type === null && of('Searcher').family === 'searcher', JSON.stringify(of('Searcher')));
  check('Gap 2: a label naming no type, and no types, give none', of('UAV 3').type === null && S.droneTypeOf('Heron', null).type === null && S.droneTypeOf('', types).type === null);
  check('Gap 2: the service\'s word rule (case, dashes, padding)', S.droneWords('  Mk-II/Heron ') === ' mk ii heron ');

  const enUav = (id, lon, lat, label) => ({ id, drawEss: { SIDC: '10062500001820000000', SYM_GEO_TYPE: 'Point', CTRL_PTS: [merc(lon, lat)], ...(label ? { AMPLIFIER: { SIDC: '10062500001820000000', UNIQUE_DESIG: label } } : {}) } });
  const ownUav = (id, lon, lat, label) => ({ id, drawEss: { SIDC: '10032500001820000000', SYM_GEO_TYPE: 'Point', CTRL_PTS: [merc(lon, lat)], AMPLIFIER: { SIDC: '10032500001820000000', UNIQUE_DESIG: label } } });
  const gr = [...plan, enUav('eu1', c0[0], c0[1] + 0.06, 'Heron'), enUav('eu2', c0[0] + 0.02, c0[1] + 0.06, 'Searcher'), ownUav('ou1', c0[0], c0[1] - 0.01, 'Raven 1')];
  const g = S.buildScenario({ records: gr, check: check1, apchs: { aas: [aa] }, options: { ...OPTS, droneTypes: types } });
  const es = g.scenario?.enSensors ?? [];
  check('Gap 2: the En\'s drones go as scenario enSensors, ids ed1.., labels kept, never units or course sensors',
    es.length === 2 && es[0].id === 'ed1' && es[0].kind === 'drone' && es[0].label === 'Heron' && es[1].id === 'ed2'
    && !g.scenario.units.some((u) => u.role === 'op') && g.scenario.courses.every((c) => c.sensors.every((x) => !x.id.startsWith('ed'))), JSON.stringify(es));
  check('Gap 2: an En drone at [lon, lat] where drawn', Math.abs(es[0].at[0] - c0[0]) < 1e-6 && Math.abs(es[0].at[1] - (c0[1] + 0.06)) < 1e-6);
  check('Gap 2: the notes say which drones take the book\'s figures, and that a bare Searcher names no mark',
    g.notes.some((t) => t.includes('En Heron (ed1) as a Heron') && t.includes('Raven 1 (s1) as a RQ-11B Raven')) && g.notes.some((t) => t.includes('says searcher but not the mark')), g.notes.join(' | '));
  const gap = g.missing.find((m) => m.id === 'drone');
  check('Gap 2: the gap asks each drone only what its book leaves out (Heron: launch, turnaround, airframes, height, reach; never endurance)',
    !!gap && !gap.blocking && /En Heron \(ed1\): launch and recovery, turnaround, airframes, height, sensor reach/.test(gap.text) && !/En Heron \(ed1\): endurance/.test(gap.text)
    && /Raven 1 \(s1\): launch and recovery, turnaround, airframes, sensor reach/.test(gap.text), gap?.text);
  const ins2 = ['launchMin', 'turnMin', 'airframes', 'heightM', 'reachM'].map((k) => ({ path: `drone.en.${k}`, value: 1 }));
  const g2 = S.buildScenario({ records: gr, check: check1, apchs: { aas: [aa] }, options: { ...OPTS, droneTypes: types, inputs: [...ins2, { path: 'drone.ed2.enduranceH', value: 12 }] } });
  const gap2 = g2.missing.find((m) => m.id === 'drone');
  check('Gap 2: drone.en.<figure> answers for the En\'s drones only; drone.<id>.<figure> for one', !!gap2 && !gap2.text.includes('(ed1)') && !gap2.text.includes('(ed2)') && gap2.text.includes('Raven 1 (s1)'), gap2?.text);
  const g3 = S.buildScenario({ records: gr, check: check1, apchs: { aas: [aa] }, options: { ...OPTS, inputs: [] } });
  check('Gap 2: without the types every figure is asked, endurance too', /En Heron \(ed1\): endurance, /.test(g3.missing.find((m) => m.id === 'drone')?.text ?? ''));
  check('Gap 2: no En drone on the map, no enSensors', S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario.enSensors === undefined);
}

// ── Phase 5: the text for the Aprc ──
{
  const f = (o) => ({ id: 'f', kind: 'decision', model: 'timespace', trust: 'strong', course: 'A', title: 'Res Coy to C Pen 1', decideByH: 2.17, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 300, seed: 7, sample: [0] }, answer: { text: 'In time 8 in 10 if released by H+2:10.', odds: { n: 8, of: 10 }, range: null, unit: 'min' }, ...o });
  const set = { rev: 4, basedOn: 300, steady: true, book: false, courses: [], findings: [
    f({ failsWhen: { text: 'Late when released at H+2:10 if the ground is wet: 9 in 10 of the late runs are such runs, and 10 in 10 of such runs are late.', conditions: [], coverage: 0.9, density: 1 },
      fix: [{ id: 'x1', text: 'Release 20 min earlier, by H+1:50', odds: { n: 10, of: 10 }, cost: '20 min less to decide', change: {} }] }),
    f({ id: 'w', kind: 'watch', model: 'obstacle', title: 'Obstacles off the En\'s ways', decideByH: null, answer: { text: '2 of 5 obstacles lie across none of his ways.', odds: null, range: null, unit: '' } }),
  ] };
  const cmp = { runs: ['r-1'], basedOn: 300, courses: [{ id: 'A', label: 'Two up', run: 'r-1', failed: false }, { id: 'B', label: 'One up', run: 'r-1', failed: true, why: 'frontage' }], measures: [], byOption: { options: [], rows: [], bestFor: {}, notJudged: ['holding a line until a time (needs the combat models, phase 6)'], aim: 'x' }, weights: null, text: 'Not ranked (a failed gate): One up.' };
  const t = F.aprcText(set, { run: 'r-1', seed: 7 }, cmp, '05:30');
  check('Phase 5: the Aprc text leads with what it rests on and that it is a forecast', t.startsWith('WARGAME FORECAST (Steady at 300 runs; run r-1, seed 7)') && t.includes('Runs, not battles'));
  check('Phase 5: the Aprc text gives each decision with its local time, fails-when and lever', /DECISIONS[\s\S]*a\. Res Coy to C Pen 1 \(Course A\)/.test(t) && t.includes('Decide by H+2:10 (07:40)') && t.includes('if the ground is wet') && t.includes('Lever: Release 20 min earlier, by H+1:50 (in time 10 in 10); cost: 20 min less to decide.'), t);
  check('Phase 5: the Aprc text lists what to watch and the courses compared', t.includes('TO WATCH') && t.includes('COURSES COMPARED') && t.includes('Not judged by the runs yet: holding a line'), t);
  check('Phase 9: no attack findings, no attack block', !t.includes('THE ATTACK'));
  const atkSet = { ...set, findings: [...set.findings,
    f({ id: 'f-atk-a-p1', kind: 'measure', model: 'assault', title: 'Atk1: on the Obj, taken', decideByH: null, answer: { text: 'A Coy crosses the SL at H, is on Obj 1 at H+0:31, and has taken it at H+2:01.', odds: null, range: [2.01, 2.01], unit: 'h from H' } }),
    f({ id: 'f-atk-a-catk-o1', kind: 'measure', model: 'assault', title: 'Before the En C Attk: C Attk by Depth Coy', decideByH: null, answer: { text: 'Reorganised on Obj 1 before Depth Coy arrives 2 in 10.', odds: { n: 2, of: 10 }, range: [1, 1.2], unit: 'h from H' } })] };
  const ta9 = F.aprcText(atkSet, { run: 'r-1', seed: 7 }, null, '05:30');
  check('Phase 9: the attack goes to the Aprc phase by phase, after the decisions', /DECISIONS[\s\S]*THE ATTACK\s+a\. Atk1: on the Obj, taken \(Course A\): A Coy crosses the SL at H[\s\S]*b\. Before the En C Attk: C Attk by Depth Coy \(Course A\): Reorganised on Obj 1 before Depth Coy arrives 2 in 10\./.test(ta9), ta9);
  const da9 = F.aprcDrafts(atkSet, { run: 'r-1', seed: 7 }, null, '05:30');
  check('Phase 9: Send to the Aprc carries the attack as its own heading, a paragraph per finding', da9.items.some((x) => x.head === 'The Attack' && x.children.length === 2 && x.children[0].key === 'f-atk-a-p1'), JSON.stringify(da9.items.map((x) => x.head)));
  check('Phase 5: no findings, no text', F.aprcText(null, null, null, '05:30') === '' && F.aprcText({ ...set, findings: [] }, null, null, '05:30') === '');

  // ── Phase 7: the decision alarm, a branch in words, what changed ──
  const due = F.dueSoon(set, 1.75, 30);
  check('Phase 7: a decision 25 min after the clock is due with a 30 min alarm; none with 20', due.due.length === 1 && due.due[0].minutes === 25 && F.dueSoon(set, 1.75, 20).due.length === 0, JSON.stringify(due.due.map((d) => d.minutes)));
  check('Phase 7: a deadline the clock has passed is listed as passed, never as due', F.dueSoon(set, 2.5, 30).passed.length === 1 && F.dueSoon(set, 2.5, 30).due.length === 0);
  check('Phase 7: a watch finding never alarms', F.dueSoon({ findings: [set.findings[1]] }, 0, 600).due.length === 0);
  check('Phase 7: the alarm in words, with the local time', F.alarmText(due.due[0], '05:30') === 'Decide within 25 min: Res Coy to C Pen 1 (Course A), by H+2:10 (07:40).', F.alarmText(due.due[0], '05:30'));
  const brRun = { run: 'r-2', seed: 7, parent: 'r-1', branch: { atH: 2, label: 'Rpt 14', report: { option: 'o2', confidence: 'likely' }, orders: [{ move: 'm1' }],
    weighed: { agree: 312, of: 999, effective: 300.5, noneAgree: false, options: [{ id: 'o1', label: 'Apch 1', before: 0.6, after: 0.2 }, { id: 'o2', label: 'Apch 2', before: 0.4, after: 0.8 }] },
    restated: ['timespace', 'tracker'], reused: ['gate'], reprepared: [] } };
  check('Phase 7: a branch in words', F.branchHead(brRun) === 'Branch of r-1 at H+2:00: Rpt 14 (a report, 1 order)' && F.branchHead({ parent: null }) === '' && F.branchHead({ parent: 'r-1', branch: { atH: 0, restated: [], reused: [], reprepared: [] } }) === 'Branch of r-1 at H: (no change: a replay)'.replace('H: ', 'H '), F.branchHead(brRun));
  check('Phase 7: shares as n in 10, never decimals', F.tenths(0.38) === '4 in 10' && F.tenths(1) === '10 in 10' && F.tenths(null) === '–');
  check('Phase 7: an earlier deadline and worse odds draw in amber, later and better in green, passed in red',
    F.changeTone({ what: 'deadline', before: 2.2, after: 1.9 }) === 'slow' && F.changeTone({ what: 'odds', before: 0.6, after: 0.8 }) === 'go' && F.changeTone({ what: 'passed' }) === 'nogo' && F.changeTone({ what: 'new' }) === 'chk');
  check('Phase 7: a report in words names the unit and option by label', F.reportWords({ unit: 'e1', option: 'o2', at: [70.05, 30.07], errorM: 500, seenAtH: 1.75, confidence: 'likely' }, [{ id: 'e1', label: 'Tk Sqn' }], [{ id: 'o2', label: 'Apch 2' }])
    === 'En Tk Sqn seen within 500 m of 30.0700, 70.0500, on Apch 2 at H+1:45 (likely)');
  const bset = { ...set, changes: [{ finding: 'f', title: 'Res Coy to C Pen 1', what: 'deadline', before: 2.17, after: 1.9, text: 'Decide by H+1:54 (was H+2:10): 16 min earlier.' }] };
  const bt = F.aprcText(bset, brRun, null, '05:30');
  check('Phase 7: the Aprc text of a branch says what it is, the options after the report and what changed',
    bt.includes('Branch of r-1 at H+2:00: Rpt 14') && bt.includes('Apch 2 8 in 10 (was 4 in 10)') && /WHAT CHANGED[\s\S]*a\. Res Coy to C Pen 1: Decide by H\+1:54/.test(bt), bt.slice(0, 600));

  // ── change A: the same forecast as paragraphs for the Aprc sheet ("Send to the Aprc") ──
  const dr = F.aprcDrafts(set, { run: 'r-1', seed: 7 }, cmp, '05:30');
  const decs = dr?.items.find((i) => i.key === 'decisions');
  check('change A: the drafts say what they rest on first, then one sub-paragraph per finding keyed by its id, in the text\'s words',
    dr?.items[0].key === 'rests-on' && /^A forecast from the wargame \(Steady at 300 runs; run r-1, seed 7\)\. Runs, not battles/.test(dr.items[0].text) && decs?.children.length === 1 && decs.children[0].key === 'f' && t.includes(`a. ${decs.children[0].text}`) && dr.items.some((i) => i.key === 'watch') && dr.items.find((i) => i.key === 'courses')?.children.some((c) => /Not judged by the runs yet/.test(c.text)),
    JSON.stringify(dr?.items.map((i) => i.key)));
  check('change A: the heading\'s basis names the run and says it is a forecast', dr.basis.some((b) => b.kind === 'calc' && /run r-1, seed 7/.test(b.text)) && dr.basis.some((b) => b.kind === 'rule' && /Runs, not battles/.test(b.text)));
  check('change A: no findings, nothing to send', F.aprcDrafts(null, null, null, '05:30') === null && F.aprcDrafts({ ...set, findings: [] }, null, null, '05:30') === null);
  const bd = F.aprcDrafts(bset, brRun, null, '05:30');
  check('change A: a branch sends what it is, the options after the report and what changed',
    /Branch of r-1 at H\+2:00: Rpt 14/.test(bd.items[0].text) && bd.items[0].text.includes('Apch 2 8 in 10 (was 4 in 10)') && bd.items[1].key === 'changed' && /Decide by H\+1:54/.test(bd.items[1].children[0].text), bd.items[0].text);
}

// ── Phase 4: obstacles, bridges to blow, the supply source and medical sites from the map ──
{
  const c0 = S.planCentre(plan);
  const sym = (id, sidc, geo, pts, label) => ({ id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: geo, CTRL_PTS: pts.map(([lo, la]) => merc(lo, la)), ...(label ? { AMPLIFIER: { SIDC: sidc, UNIQUE_DESIG: label } } : {}) } });
  const [lo, la] = c0;
  const box = (dx, dy, w, h) => [[lo + dx, la + dy], [lo + dx + w, la + dy], [lo + dx + w, la + dy + h], [lo + dx, la + dy + h]];
  const recs = [...plan,
    sym('mf1', '10032500002707070000', 'Polygon', box(-0.01, 0.02, 0.02, 0.003), 'Mf A'), // a built mixed minefield
    sym('mf2', '10032510002707030000', 'Polygon', box(0.015, 0.02, 0.01, 0.003)), // a planned AT minefield
    sym('dcb1', '10032500002902010000', 'Polyline', [[lo - 0.02, la + 0.03], [lo + 0.02, la + 0.03]], 'DCB'),
    sym('decoy', '10032500002709000000', 'Polygon', box(0, -0.02, 0.01, 0.003)), // a decoy: left out
    sym('enmf', '10062500002707070000', 'Polygon', box(0, 0.05, 0.01, 0.003)), // his minefield: not read
    sym('br1', '10032500002714000000', 'Polyline', [[lo + 0.03, la + 0.04], [lo + 0.031, la + 0.04]], 'Br Alpha (reserved dml)'),
    sym('br2', '10032500002714000000', 'Polyline', [[lo - 0.03, la + 0.04], [lo - 0.031, la + 0.04]], 'Br Bravo'), // no dml word
    sym('supp', '10032500003217000000', 'Point', [[lo, la - 0.03]], 'Sup P'),
    sym('daa', '10032500001502020000', 'Polygon', box(0, -0.08, 0.02, 0.02), 'DAA'), // farther and a lesser kind
    sym('ads', '10032000001214120000', 'FPoint', [[lo + 0.005, la - 0.02]], 'ADS 1'),
    sym('ftc', '10032000001214120000', 'FPoint', [[lo + 0.01, la - 0.05]], 'FTC'),
  ];
  const b = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] }, options: OPTS });
  const c = b.scenario?.courses[0];
  const obs = c?.obstacles ?? [];
  check('Phase 4: Own minefields and a DCB on the map are the course\'s obstacles; a decoy and his minefield are not', obs.length === 3, JSON.stringify(obs.map((o) => o.kind)));
  const mfA = obs.find((o) => o.label === 'Mf A');
  check('Phase 4: a minefield is an area of kind minefield, built unless drawn planned', !!mfA && mfA.kind === 'minefield' && mfA.ring.length === 4 && mfA.state === 'built' && obs.some((o) => o.kind === 'minefield' && o.state === 'planned'), JSON.stringify(mfA));
  const dcb = obs.find((o) => o.kind === 'ditch');
  check('Phase 4: a DCB is a line obstacle of kind ditch', !!dcb && dcb.line?.length === 2 && !dcb.ring, JSON.stringify(dcb));
  check('Phase 4: his minefield is said not to be read', b.notes.some((t) => /En obstacle/.test(t)));
  check('Phase 4: only a bridge labelled for demolition is one; reserved when it says so', c.demolitions.length === 1 && c.demolitions[0].label.startsWith('Br Alpha') && c.demolitions[0].state === 'reserved', JSON.stringify(c.demolitions));
  check('Phase 4: the supply source is the Sup P (a supply point before an admin area)', c.supply?.source?.label === 'Sup P' && Math.abs(c.supply.source.at[1] - (la - 0.03)) < 1e-6, JSON.stringify(c.supply));
  const med = c.supply?.medical ?? [];
  check('Phase 4: medical facilities are the medical sites, their kind from the label', med.length === 2 && med.some((m) => m.kind === 'ads' && m.label === 'ADS 1') && med.some((m) => m.kind === 'ftc'), JSON.stringify(med));
  check('Phase 4: without a casualty load the notes say what to give', b.notes.some((t) => t.includes('casevac.intensity')));
  check('Phase 4: without stocks the notes say rations and POL come from the book', b.notes.some((t) => t.includes('supply.<class>.stockT')));
  check('Phase 4: medicalKind reads RAP, FTC, else ADS', S.medicalKind('RAP 2 FF') === 'rap' && S.medicalKind('Fwd Treatment Centre') === 'ftc' && S.medicalKind('Med') === 'ads');
  const bare = S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario.courses[0];
  check('Phase 4: a map with none of them gives empty lists and no supply', bare.obstacles.length === 0 && bare.demolitions.length === 0 && bare.supply === null);
  // 2 Dec 2026: bridge classes: a bridge symbol whose label gives its class (either side), then the planner's answers
  check('Bridges: a label gives a load class (Cl 60, Class 40, MLC 70); none, or out of 1-150, gives none',
    S.bridgeClassOf('Br 7 Cl 60') === 60 && S.bridgeClassOf('Class 40 (wooden)') === 40 && S.bridgeClassOf('MLC70') === 70 && S.bridgeClassOf('Br Alpha') === null && S.bridgeClassOf('Cl 400') === null);
  const brRecs = [...plan,
    sym('brc1', '10032500002714000000', 'Polyline', [[lo + 0.03, la + 0.04], [lo + 0.031, la + 0.04]], 'Br Charlie Cl 60'),
    sym('brc2', '10062500002714000000', 'Polyline', [[lo - 0.03, la + 0.04], [lo - 0.031, la + 0.04]], 'Br Delta Class 30'),
    sym('brc3', '10032500002714000000', 'Polyline', [[lo, la + 0.05], [lo + 0.001, la + 0.05]], 'Br Echo dml'),
  ];
  const answers = [{ at: [lo + 0.01, la + 0.01], class: 70, label: 'Br on N-5' }, { at: [lo + 5, la + 5], class: 40, label: 'far away' }, { at: [lo, la], class: 999 }];
  const bb = S.buildScenario({ records: brRecs, check: check1, apchs: { aas: [aa] }, options: { ...OPTS, bridgeClasses: answers } });
  const br = bb.scenario?.bridges ?? [];
  check('Bridges: symbols with a class are recce classes, then answers round the area; a far answer and a bad class left out',
    br.length === 3 && br[0].class === 60 && br[0].source === 'recce' && br[1].class === 30 && br[1].source === 'recce' && br[2].class === 70 && br[2].source === 'answer' && br[2].label === 'Br on N-5',
    JSON.stringify(br));
  check('Bridges: the notes say where the classes came from', bb.notes.some((x) => /2 from bridge symbols labelled with a class/.test(x) && /1 from your answers/.test(x)));
  check('Bridges: a bridge with a class is not a demolition unless labelled so', (bb.scenario?.courses[0].demolitions ?? []).length === 1);
  check('Bridges: none known, no bridges field', !('bridges' in S.buildScenario({ records: plan, check: check1, options: OPTS }).scenario));
  // a finding's asks in the contract shape
  const askF = { id: 'f-bridges', kind: 'watch', asks: [{ kind: 'bridgeClass', id: 'br-5', label: 'Bridge on N-5', at: [70.05, 30.02], why: 'The only way' }] };
  check('Bridges: a finding may carry asks (contract additive)', askF.asks[0].kind === 'bridgeClass' && Array.isArray(askF.asks[0].at));
}

// ── Phase 8: the Cells view: a picture on the map, the after-action table, the controller ──
{
  const C = await import('../../MS/Engines/Wargame/WargameCells.ts');
  const lanes = { en: [], own: [], fires: [], air: [], supply: [], weather: [], light: [] };
  const pic = { game: 'g-0001', side: 'blue', h: 2, clock: 'H+2:00', reports: [], lanes, notes: [], working: false, units: [
    { id: 'u1', label: 'A Coy', side: 'own', at: [70, 30], state: 'in posn', source: 'own' },
    { id: 'e1', label: 'Tk Sqn', side: 'en', at: [70.1, 30.1], state: 'moving', source: 'sensor', seenAtH: 1.5, reportedAtH: 1 + 40 / 60, asAtH: 1 + 50 / 60, option: 'o1' },
    { id: 'e2', label: 'En OP', side: 'en', at: [70.2, 30.2], state: 'as known at the start', source: 'report' },
    { id: 'u2', label: 'B Coy', side: 'own', at: [70.3, 30.3], state: 'in posn', source: 'overrule' },
  ] };
  const st = F.pictureState(pic);
  check('Phase 8: a picture drawn as a state: a sighting says when it was seen and the time its place is for',
    st.units[1].label === 'Tk Sqn' && st.units[1].note === 'seen H+1:30, as at H+1:50' && st.units[1].state === 'moving' && st.basedOn === 1 && st.bands.length === 0 && st.units[0].note === undefined, JSON.stringify(st.units[1]));
  check('Phase 8: what was known at the start is drawn faded with its word; a ruling is said', st.units[2].note === 'as known at the start' && st.units[2].state === 'waiting' && st.units[3].note === 'ruled seen');
  check('Phase 8: no picture, no state', F.pictureState(null) === null);
  const gst = { game: 'g-0001', name: 'G', status: 'open', course: 'A', clockH: 0, clock: 'H', fromH: -6, toH: 24, createdAt: '', working: false, reportDelayMin: { blue: 10, red: 5 } };
  const rec = { game: gst, seed: 7, option: 'o2', optionBy: 'red', truths: ['r-0003', 'r-0005'], overrules: [], firstSeen: { blue: 1 + 40 / 60, red: null }, entries: [
    { rev: 1, kind: 'create', atH: -1, clock: 'H-1:00', at: '2026-12-01T10:00:00Z', by: 'key:white', role: 'white', text: 'Game begun.' },
    { rev: 2, kind: 'inject', atH: 1, clock: 'H+1:00', at: '2026-12-01T10:05:00Z', by: 'key:white', role: 'white', side: 'red', text: 'Report: Own Coy at the canal', why: 'a deserter talked' },
    { rev: 3, kind: 'seen', atH: 1.5, clock: 'H+1:30', at: '2026-12-01T10:06:00Z', side: 'blue', text: 'Report at H+1:40: En Tk Sqn on Apch 2.' },
  ] };
  const rows = F.afterAction(rec, '05:30');
  check('Phase 8: the after-action table: every entry with who (cell and key), what and why, the local time',
    rows.length === 3 && rows[1].who === 'White (key:white)' && rows[1].why === 'a deserter talked' && rows[1].side === 'Red' && rows[2].who === 'Service' && rows[1].local === '06:30' && rows[0].at === '2026-12-01 10:00:00 UTC', JSON.stringify(rows[1]));
  const sum = F.afterActionSummary(rec, [{ id: 'o2', label: 'Apch 2' }]);
  check('Phase 8: the summary: the option and who set it, when each cell first had the other side, injects and rulings',
    sum[0] === 'The En was on Apch 2 (Red chose it); the truth was worked out 2 times (seed 7).' && sum[1] === 'Blue first had a report of the other side at H+1:40.' && sum[2] === 'Red had no report of the other side.' && sum[3] === 'White gave 1 inject and 0 rulings, each with its reason.', sum.join(' | '));
  check('Phase 8: no record, no table', F.afterAction(null, '05:30').length === 0 && F.afterActionSummary(null, []).length === 0);
  check('a range whose ends print alike is one figure (the board\'s tile, the clock, the after-action table: never "H+0:17 to H+0:17")',
    F.spanText('H+0:17', 'H+0:17') === 'H+0:17' && F.spanText('H+0:10', 'H+0:17') === 'H+0:10 to H+0:17' && F.spanText('3', '5', '-') === '3-5');
  // the controller against a fake client: the cell is the service's answer, a cell asks for its own picture only
  const fake = (cell, role, calls) => ({
    whoami: async () => ({ ok: true, data: { role, cell, by: `key:${role}`, restricted: true } }),
    games: async () => ({ ok: true, data: { games: [gst] } }),
    game: async (id) => ({ ok: true, data: { ...gst, game: id } }),
    followGame: () => () => {},
    picture: async (id, side) => { calls.push(`picture:${side ?? '(own)'}`); return { ok: true, data: { ...pic, side: side ?? cell } }; },
    record: async () => { calls.push('record'); return { ok: true, data: rec }; },
    gameInject: async () => { calls.push('inject'); return { ok: true, data: gst }; },
    gameOrders: async (id, req) => { calls.push(`orders:${JSON.stringify(req)}`); return { ok: true, data: gst }; },
  });
  const host = (client) => ({ client: () => client, scenario: () => null, hLocal: () => '05:30', render() {}, draw() {}, pick() {} });
  const bc = [];
  const blue = new C.WargameCells(host(fake('blue', 'blue', bc)));
  await blue.open();
  await blue.select('g-0001');
  const bv = blue.view();
  check('Phase 8: a Blue key asks for its own picture only and never the record', bv.sides.length === 1 && bv.sides[0] === 'blue' && bc.includes('picture:(own)') && !bc.some((c) => c.startsWith('picture:truth') || c === 'record') && bv.aar === null, bc.join(','));
  blue.set('side', 'truth');
  await new Promise((r) => setTimeout(r, 10));
  check('Phase 8: a Blue key asking for the truth still asks for its own picture', !bc.includes('picture:truth'), bc.join(','));
  const wc = [];
  const white = new C.WargameCells(host(fake('white', 'white', wc)));
  await white.open();
  await white.select('g-0001');
  const wv = white.view();
  check('Phase 8: White sees the truth first, may switch to either cell, and has the after-action table',
    wv.sides.join(',') === 'truth,blue,red' && wc.includes('picture:truth') && wc.includes('record') && wv.aar?.length === 3, wc.join(','));
  await white.inject();
  check('Phase 8: an inject with no reason is not sent', !wc.includes('inject') && /reason/.test(white.view().error ?? ''), white.view().error);
  white.set('injWhy', 'a deserter talked');
  white.set('injText', 'Own Coy at the canal');
  await white.inject();
  check('Phase 8: with its reason it is sent', wc.includes('inject'));
  white.set('option2', 'o2');
  await white.sendOption();
  check('Phase 8: White orders for Red by naming the cell', wc.some((c) => c === 'orders:{"side":"red","option":"o2"}'), wc.join(','));
  const pc = [];
  const planner = new C.WargameCells(host(fake('', 'planner', pc)));
  await planner.open();
  await planner.select('g-0001');
  check('Phase 8: a key that plays no cell reads no picture', planner.view().sides.length === 0 && !pc.some((c) => c.startsWith('picture')) && planner.view().picture === null, pc.join(','));
}

// ── Phase 8: the Analyst view: the batch's parts, its table and what moves each decision, what happened, calibration ──
{
  const A = await import('../../MS/Engines/Wargame/WargameAnalyst.ts');
  const g = F.parseVaryValues('conditions.ground', 'Dry, wet, mud, wet');
  check('Analyst: ground values read, the same one twice is one, a word it does not take is said', JSON.stringify(g.values) === '["dry","wet"]' && g.problems.length === 1 && g.problems[0].includes('"mud"'), JSON.stringify(g));
  check('Analyst: months by number, name and a run of them', JSON.stringify(F.parseVaryValues('clock.month', 'Jan, 3, 6..8').values) === '[1,3,6,7,8]');
  check('Analyst: local times with or without the colon', JSON.stringify(F.parseVaryValues('clock.hLocal', '530, 18:00, 24:00').values) === '["05:30","18:00"]' && F.parseVaryValues('clock.hLocal', '24:00').problems.length === 1);
  const pw = F.parseVaryValues('conditions.pWet', '20 %, 0.5, 1.2');
  check('Analyst: odds of wet ground as shares or per cent, never above 1', JSON.stringify(pw.values) === '[0.2,0.5]' && pw.problems.length === 1, JSON.stringify(pw));
  check('Analyst: seeds as whole numbers and runs', JSON.stringify(F.parseVaryValues('seed', '1..3, 3, 2.5').values) === '[1,2,3]' && F.parseVaryValues('seed', '2.5').problems.length === 1);
  check('Analyst: one of your figures takes numbers', JSON.stringify(F.parseVaryValues('inputs.detect.meanTimeMin', '5, 10, x').values) === '[5,10]');
  const bv = F.batchVary([{ path: 'conditions.ground', values: 'dry, wet' }, { path: 'seed', values: '1..3' }, { path: 'inputs.<path>', values: '5, 10', input: 'detect.meanTimeMin' }], { pWet: null });
  check('Analyst: the batch: 2 x 3 x 2 = 12 combinations, a figure named by its path', bv.combos === 12 && bv.problems.length === 0 && bv.vary[2].path === 'inputs.detect.meanTimeMin', JSON.stringify(bv));
  const bv2 = F.batchVary([{ path: 'seed', values: '1' }, { path: 'seed', values: '2' }, { path: 'units.0.at', values: '1' }, { path: 'inputs.<path>', values: '1', input: '' }], { pWet: null });
  check('Analyst: a part varied twice, a part a batch may not vary and a figure with no path are each said', bv2.problems.length === 3 && bv2.problems.some((p) => p.includes('twice')) && bv2.problems.some((p) => p.includes('units.0.at')) && bv2.problems.some((p) => p.includes('name its path')), bv2.problems.join(' | '));
  const big = F.batchVary([{ path: 'seed', values: '1..10' }, { path: 'clock.month', values: '1..12' }], { pWet: null });
  check('Analyst: more than 64 combinations is said before anything is sent', big.combos === 120 && big.problems.some((p) => p.startsWith('120 combinations')));
  check('Analyst: ground "odds" needs the odds of wet ground', F.batchVary([{ path: 'conditions.ground', values: 'dry, odds' }], { pWet: null }).problems.some((p) => p.includes('odds of wet ground'))
    && F.batchVary([{ path: 'conditions.ground', values: 'dry, odds' }], { pWet: 0.3 }).problems.length === 0
    && F.batchVary([{ path: 'conditions.ground', values: 'dry, odds' }, { path: 'conditions.pWet', values: '0.3' }], { pWet: null }).problems.length === 0);
  check('Analyst: ground "odds" with no odds is fine when the service bundle carries the rain grid', F.batchVary([{ path: 'conditions.ground', values: 'dry, odds' }], { pWet: null, rainOdds: true }).problems.length === 0
    && F.batchVary([{ path: 'conditions.ground', values: 'dry, odds' }], { pWet: null, rainOdds: false }).problems.some((p) => p.includes('no rain grid')));
  const opts3 = [{ id: 'o1', label: 'Apch 1', prior: 0.5 }, { id: 'o2', label: 'Apch 2', prior: 0.3 }, { id: 'o3', label: 'Apch 3', prior: 0.2 }];
  const sp = F.sharePriors({ o1: 0.8 }, opts3);
  check('Analyst: a prior varied, the others share what is left as the scenario\'s priors give them (3 : 2)', !sp.problem && Math.abs(sp.priors.o2 - 0.12) < 1e-9 && Math.abs(sp.priors.o3 - 0.08) < 1e-9, JSON.stringify(sp));
  const spA = F.sharePriors({ o1: 0.4 }, [{ id: 'o1' }, { id: 'o2', prior: 0.5 }, { id: 'o3' }]);
  check('Analyst: the others share alike when any of them has no prior', !spA.problem && Math.abs(spA.priors.o2 - 0.3) < 1e-9 && Math.abs(spA.priors.o3 - 0.3) < 1e-9, JSON.stringify(spA));
  check('Analyst: varied priors over 100 %, every option varied off 100 %, an option left at 0 are each said',
    !!F.sharePriors({ o1: 0.7, o2: 0.6 }, opts3).problem?.includes('add to 130 %: more than 100 %')
    && !!F.sharePriors({ o1: 0.6, o2: 0.6 }, opts3.slice(0, 2)).problem?.includes('add to 120 %, not 100 %')
    && !!F.sharePriors({ o1: 1 }, opts3).problem?.startsWith('Apch 2, Apch 3 would be left at 0 %')
    && !!F.sharePriors({ o1: 0 }, opts3).problem?.startsWith('Apch 1 would be left at 0 %'), F.sharePriors({ o1: 1 }, opts3).problem);
  const bp = F.batchVary([{ path: 'enOptions.o1.prior', values: '20 %, 50 %, 100 %' }, { path: 'seed', values: '1, 2' }], { pWet: null, options: opts3 });
  check('Analyst: each combination of the priors checked before sending, the same problem said once', bp.combos === 6 && bp.problems.length === 1 && bp.problems[0].startsWith('Apch 2, Apch 3 would be left at 0 %'), JSON.stringify(bp.problems));
  check('Analyst: a prior of an option the scenario does not have is said', F.batchVary([{ path: 'enOptions.o9.prior', values: '0.5' }], { pWet: null, options: opts3 }).problems.some((p) => p.includes('o9 is not an En option')));
  check('Analyst: priors that work are parsed as shares, nothing said', (() => { const r = F.batchVary([{ path: 'enOptions.o1.prior', values: '20 %, 0.5' }], { pWet: null, options: opts3 }); return JSON.stringify(r.vary) === '[{"path":"enOptions.o1.prior","values":[0.2,0.5]}]' && r.problems.length === 0; })());
  const vary = [{ path: 'conditions.ground', values: ['dry', 'wet'] }, { path: 'seed', values: [1, 2] }];
  check('Analyst: a variant in words', F.variantWords({ 'conditions.ground': 'wet', seed: 2 }, vary) === 'Ground wet · Seed 2' && F.variantWords({ 'clock.month': 3, 'conditions.pWet': 0.25 }, [{ path: 'clock.month' }, { path: 'conditions.pWet' }]) === 'Month Mar · Odds of wet ground 25 %');
  check('Analyst: a variant that varies a prior says what the others ran on', F.variantWords({ 'enOptions.o1.prior': 0.2 }, [{ path: 'enOptions.o1.prior' }], opts3, { o1: 0.2, o2: 0.48, o3: 0.32 }) === 'Prior: Apch 1 20 % · others Apch 2 48 %, Apch 3 32 %', F.variantWords({ 'enOptions.o1.prior': 0.2 }, [{ path: 'enOptions.o1.prior' }], opts3, { o1: 0.2, o2: 0.48, o3: 0.32 }));
  check('Analyst: an option the batch ran on that the scenario on the board lacks is named by its id', F.variantWords({ 'enOptions.o1.prior': 0.2 }, [{ path: 'enOptions.o1.prior' }], opts3.slice(0, 1), { o1: 0.2, x9: 0.8 }) === 'Prior: Apch 1 20 % · others x9 80 %');
  const v = (g2, s2, run, status = 'done') => ({ label: `conditions.ground="${g2}", seed=${s2}`, values: { 'conditions.ground': g2, seed: s2 }, run, status });
  const batch = { batch: 'b-0001', name: 'Ground', createdAt: '2026-12-02T10:00:00Z', vary,
    variants: [v('dry', 1, 'r-0011'), v('dry', 2, 'r-0012'), v('wet', 1, 'r-0013'), v('wet', 2, 'r-0014', 'running')],
    table: [
      { finding: 'f-dec-res', title: 'Commit the reserve', cells: [{ decideByH: 2, odds: { n: 8, of: 10 }, text: 'Commit by H+2:00' }, { decideByH: 2.1, text: 'x' }, { decideByH: 1.5, text: 'y' }, { decideByH: 1.4, text: 'z' }] },
      { finding: 'f-dec-dml', title: 'Blow the bridge', cells: [{ decideByH: 3 }, {}, { decideByH: 3 }, {}] },
    ] };
  const tb = F.batchTable(batch);
  check('Analyst: the batch table: each variant\'s deadline, the earliest and latest marked, how far apart',
    tb.length === 2 && tb[0].spreadMin === 42 && tb[0].cells[3].mark === 'earliest' && tb[0].cells[1].mark === 'latest' && tb[0].cells[0].mark === '' && tb[0].cells[0].odds === '8 in 10' && tb[0].cells[0].local === null
      && tb[0].text === 'Due H+1:24 to H+2:06 across the variants, 42 min apart.', JSON.stringify(tb[0]));
  check('Analyst: a decision only some variants have yet', tb[1].spreadMin === 0 && tb[1].cells[1].h === null && tb[1].text === 'Due H+3:00 in the 2 variants with findings.', JSON.stringify(tb[1]));
  const ef = F.batchEffects(batch);
  check('Analyst: what moves the decision: ground by 36 min, the seed not at all (left out)', ef.length === 1 && ef[0].path === 'conditions.ground' && ef[0].spreadMin === 36
    && ef[0].text === 'Ground moves it 36 min: wet H+1:27, dry H+2:03 (mean over 2 variants each).', JSON.stringify(ef));
  const hb = { ...batch, vary: [{ path: 'clock.hLocal', values: ['05:30', '18:00'] }], variants: [{ label: '', values: { 'clock.hLocal': '05:30' }, run: 'r-1', status: 'done' }, { label: '', values: { 'clock.hLocal': '18:00' }, run: 'r-2', status: 'done' }],
    table: [{ finding: 'f', title: 'T', cells: [{ decideByH: 2 }, { decideByH: 2 }] }] };
  const htb = F.batchTable(hb);
  check('Analyst: a local time only where the variant sets H itself', htb[0].cells[0].local === '07:30' && htb[0].cells[1].local === '20:00', JSON.stringify(htb[0].cells));
  check('Analyst: no table, no effects', F.batchTable(null).length === 0 && F.batchEffects({ ...batch, table: undefined }).length === 0);
  const W = { hLocal: '05:30', fromH: -6, toH: 24 };
  const pa = (t, u = 'h from H', o = W) => { const r = F.parseActual(t, u, o); return r.ok ? r.value : `x:${r.why}`; };
  check('Analyst: what happened in hours from H: H+2:30, H-0:45, 2.5, H', pa('H+2:30') === 2.5 && pa('h-0:45') === -0.75 && pa('2.5') === 2.5 && pa('H') === 0);
  check('Analyst: a local time inside the window, nearest H', pa('07:45') === 2.25 && pa('05:00') === -0.5 && pa('05:00 +1d') === 23.5 && pa('03:00') === -2.5, `${pa('07:45')} ${pa('05:00')} ${pa('05:00 +1d')}`);
  check('Analyst: a local time with no H, and words, are refused with why', String(pa('07:45', 'h from H', { ...W, hLocal: '' })).startsWith('x:') && String(pa('soon')).startsWith('x:') && String(pa('H+1:75')).startsWith('x:'));
  check('Analyst: durations in minutes or h:mm, hours in hours', pa('95', 'min') === 95 && pa('1:35', 'min') === 95 && pa('1:30', 'h') === 1.5 && pa('1.5', 'h') === 1.5 && String(pa('', 'min')).startsWith('x:'));
  check('Analyst: values in words', F.unitValue(2.5, 'h from H', '05:30') === 'H+2:30 (08:00)' && F.unitValue(95, 'min') === '95 min' && F.unitValue(null, 'min') === '–');
  check('Analyst: forecast kinds in words', F.forecastKindWord('timespace/decision') === 'Time and space: decide by' && F.forecastKindWord('newmodel/watch') === 'newmodel: watch');
  const fnd = (id, model, kind, range, unit) => ({ id, model, kind, course: 'A', title: id, trust: 'book', answer: { text: '', odds: null, range, unit }, decideByH: null, why: null, failsWhen: null, fix: [], proof: [], map: { lines: [], polys: [], marks: [] }, runs: { n: 37, seed: 7, sample: [] } });
  const set = { findings: [fnd('f1', 'timespace', 'decision', [1.5, 2.5], 'h from H'), fnd('f2', 'reserve', 'measure', null, 'min'), fnd('f3', 'reserve', 'measure', [40, 70], 'min')] };
  const acts = [{ run: 'r-0001', finding: 'f1', title: 'f1', kind: 'timespace/decision', unit: 'h from H', value: 2.75, range: [1.5, 2.5], where: 'above', note: 'Ex 1', at: '' }];
  const ar = F.actualRows(set, acts, '05:30');
  check('Analyst: only findings with a range can take what happened; what was recorded is shown with where it fell',
    ar.length === 2 && ar[0].finding === 'f1' && ar[1].finding === 'f3' && ar[0].rangeText === 'H+1:30 (07:00) to H+2:30 (08:00)' && ar[0].actualText === 'H+2:45 (08:15), above the range' && ar[1].actual === null && ar[0].kind === 'timespace/decision', JSON.stringify(ar));
  const cal = { minActuals: 10, notes: ['A kind is judged once it has 10 actuals.'], kinds: [
    { kind: 'timespace/decision', unit: 'h from H', n: 12, inside: 6, below: 1, above: 5, share: 0.5, expected: 0.8, p: 0.02, verdict: 'too narrow', text: 'only 6 of 12' },
    { kind: 'reserve/measure', unit: 'min', n: 3, inside: 3, below: 0, above: 0, share: 1, expected: 0.8, p: 1, verdict: 'too few', text: '7 more needed' }],
    proposals: [{ kind: 'Time and space (h from H)', change: 'widen', text: 'Widen the spreads.', restsOn: ['IBB p 248'], status: 'proposed', at: '' }] };
  const cr = F.calibrationRows(cal);
  check('Analyst: calibration rows with their tones', cr.length === 2 && cr[0].tone === 'nogo' && cr[0].share === '50 %' && cr[0].word === 'Time and space: decide by' && cr[1].tone === 'chk');
  const ct = F.calibrationText(cal, '2026-12-02');
  check('Analyst: the report as text: every kind, the proposals for the user, never applied', ct.includes('6 of 12 inside the 8-in-10 range (50 %), 1 below, 5 above: too narrow.') && ct.includes('changes no doctrine file') && ct.includes('Rests on: IBB p 248') && F.calibrationText(null) === '', ct);

  // the controller against a fake client: what a key may do is the service's answer; nothing is sent while the form is wrong
  const scen = { contract: 1, name: 'Bn Def', kind: 'defence', data: { bundle: 'pk' }, area: { ring: [] }, clock: { hLocal: '05:30', utcOffsetH: 5, fromH: -6, toH: 24 },
    conditions: { ground: 'dry', pWet: null, visibility: 'odds' }, units: [], courses: [], enOptions: [], success: [], inputs: [{ path: 'detect.meanTimeMin', value: 6, reason: 'mine' }] };
  const fakeA = (role, calls, o = {}) => ({
    whoami: async () => ({ ok: true, data: { role, cell: '', by: `key:${role}`, restricted: true } }),
    batches: async () => { calls.push('batches'); return { ok: true, data: { batches: [] } }; },
    batch: async (id) => { calls.push(`batch:${id}`); return { ok: true, data: { ...batch, batch: id } }; },
    startBatch: async (req) => { calls.push(`start:${JSON.stringify({ vary: req.vary, options: req.options, name: req.name ?? null })}`); return { ok: true, data: { ...batch, batch: 'b-0002' } }; },
    list: async () => { calls.push('list'); return { ok: true, data: { runs: [{ run: 'r-0001', name: 'A', status: 'done', createdAt: '2026-12-02T09:00:00Z', basedOn: 37, parent: null, kind: 'defence' }, { run: 'r-0002', name: 'B', status: 'running', createdAt: '2026-12-02T10:00:00Z', basedOn: 3, parent: null, kind: 'defence' }] } }; },
    findings: async () => ({ ok: true, data: set }),
    actuals: async () => ({ ok: true, data: { run: 'r-0001', actuals: [] } }),
    recordActuals: async (run, list) => { calls.push(`record:${run}:${JSON.stringify(list)}`); return { ok: true, data: { run, actuals: list.map((x) => ({ ...x, run, title: x.finding, kind: 'k', unit: 'min', range: [0, 1], where: 'inside', at: '' })) } }; },
    calibration: async () => { calls.push('calibration'); return { ok: true, data: cal }; },
    ...o,
  });
  const hostA = (client, sc = scen) => ({ client: () => client, scenario: () => sc, runOptions: () => ({ runs: 'auto', seed: 7, maxRuns: 5000 }), current: () => ({ run: 'r-0001', done: true }),
    hLocal: () => '05:30', window: () => ({ fromH: -6, toH: 24 }), render() {}, openRun(id) { client.opened = id; }, copy: async () => false });
  const blueC = [];
  const blueA = new A.WargameAnalyst(hostA(fakeA('blue', blueC)));
  await blueA.open();
  check('Analyst: a Blue key may neither run batches nor record, and asks for neither', !blueA.view().may.batch && !blueA.view().may.actuals && !blueC.includes('batches'), blueC.join(','));
  const ac = [];
  const anC = fakeA('analyst', ac);
  const an = new A.WargameAnalyst(hostA(anC));
  await an.open();
  check('Analyst: an analyst key lists the batches', an.view().may.batch && ac.includes('batches'));
  check('Analyst: the parts offered name the scenario\'s own figures; no prior when the scenario has no En options', an.view().offered.some((o) => o.path === 'inputs.detect.meanTimeMin') && !an.view().offered.some((o) => o.path.includes('prior')));
  an.set('vary:0:values', 'dry, mud');
  await an.startBatch();
  check('Analyst: a batch with a value it cannot read is not sent', !ac.some((c) => c.startsWith('start:')) && /mud/.test(an.view().error ?? ''), an.view().error);
  an.set('vary:0:values', 'dry, wet');
  an.act('add-vary');
  an.set('vary:1:path', 'seed');
  check('Analyst: a part chosen is filled with an example of what it takes', an.view().draft.vary[1].values === '1..3' && an.view().plan.combos === 6, JSON.stringify(an.view().draft.vary));
  an.set('runs', '50');
  an.set('name', 'Ground and seed');
  await an.startBatch();
  const sent = ac.find((c) => c.startsWith('start:'));
  check('Analyst: the batch is sent as parsed, with the runs each and the board\'s seed', sent === `start:${JSON.stringify({ vary: [{ path: 'conditions.ground', values: ['dry', 'wet'] }, { path: 'seed', values: [1, 2, 3] }], options: { runs: 50, seed: 7 }, name: 'Ground and seed' })}`, sent);
  const av = an.view();
  check('Analyst: the batch shown: variants in words, the table, what moves it, and followed while a variant runs', av.batch?.batch === 'b-0002' && av.variantLabels[2] === 'Ground wet · Seed 1' && av.table.length === 2 && av.effects.length === 1 && av.pending === 1 && ac.includes('batch:b-0002'), JSON.stringify(av.variantLabels));
  an.act('open-run', 'r-0013');
  check('Analyst: a variant opens on the Board', anC.opened === 'r-0013');
  const noSc = new A.WargameAnalyst(hostA(fakeA('analyst', []), null));
  await noSc.startBatch();
  check('Analyst: no scenario gathered, no batch', /Gather the plan first/.test(noSc.view().error ?? ''));
  an.act('section', 'actuals');
  await new Promise((r) => setTimeout(r, 10));
  const av2 = an.view();
  check('Analyst: What happened lists the runs that ended, the board\'s run chosen, its ranged findings', av2.runs.length === 1 && av2.runs[0].current && av2.draft.run === 'r-0001' && av2.rows.length === 2, JSON.stringify(av2.runs));
  an.set('val:f1', 'H+2:30');
  an.set('val:f3', 'soon');
  await an.record();
  check('Analyst: nothing is recorded while a value cannot be read; the row says why', !ac.some((c) => c.startsWith('record:')) && /not minutes/.test(an.view().rowErrors.f3 ?? ''), JSON.stringify(an.view().rowErrors));
  an.set('val:f3', '1:05');
  an.set('note:f3', 'Ex 2, serial 4');
  await an.record();
  const rec2 = ac.find((c) => c.startsWith('record:'));
  check('Analyst: what happened is sent in each finding\'s unit with its note, and the boxes clear', rec2 === `record:r-0001:${JSON.stringify([{ finding: 'f1', value: 2.5 }, { finding: 'f3', value: 65, note: 'Ex 2, serial 4' }])}` && !an.view().draft.values.f1 && /Recorded 2/.test(an.view().note ?? ''), rec2);
  an.act('section', 'calibration');
  await new Promise((r) => setTimeout(r, 10));
  check('Analyst: the calibration report is read', ac.includes('calibration') && an.view().calRows.length === 2);
  await an.copyCalibration();
  check('Analyst: the clipboard refused, the report is shown to copy by hand', (an.view().copied ?? '').includes('too narrow'));
  an.close();
  // a batch that varies a prior: offered per option, checked before sending, the note says who shares what is left
  const pcalls = [];
  const scenP = { ...scen, enOptions: [{ id: 'o1', label: 'Apch 1', prior: 0.6, force: [] }, { id: 'o2', label: 'Apch 2', prior: 0.4, force: [] }] };
  const anP = new A.WargameAnalyst(hostA(fakeA('analyst', pcalls), scenP));
  await anP.open();
  check('Analyst: each En option\'s prior is offered', anP.view().offered.filter((o) => o.path.endsWith('.prior')).map((o) => o.label).join('|') === 'Prior: Apch 1|Prior: Apch 2', JSON.stringify(anP.view().offered));
  anP.set('vary:0:path', 'enOptions.o1.prior');
  check('Analyst: a prior chosen is filled with shares; the note says the other option takes what is left', anP.view().draft.vary[0].values === '20 %, 50 %, 80 %' && anP.view().plan.problems.length === 0
    && anP.view().plan.notes.some((n) => n.includes('Apch 2 shares what the varied prior leaves, in proportion')), JSON.stringify(anP.view().plan));
  anP.set('vary:0:values', '50 %, 100 %');
  await anP.startBatch();
  check('Analyst: a prior that leaves an option at 0 is not sent', !pcalls.some((c) => c.startsWith('start:')) && /Apch 2 would be left at 0 %/.test(anP.view().error ?? ''), anP.view().error);
  anP.set('vary:0:values', '20 %, 80 %');
  await anP.startBatch();
  check('Analyst: priors that work are sent', pcalls.some((c) => c.startsWith('start:') && c.includes('{"path":"enOptions.o1.prior","values":[0.2,0.8]}')), pcalls.join(' | '));
  anP.close();
  // a month must agree with D Day: varied, the batch goes without D Day, and says so
  const dc = [];
  const ddSc0 = { ...scen, clock: { ...scen.clock, dDay: '2026-12-04' } };
  const dd = new A.WargameAnalyst(hostA(fakeA('analyst', dc, { startBatch: async (req) => { dc.push(req.scenario.clock); return { ok: true, data: { ...batch, batch: 'b-0003' } }; } }), ddSc0));
  await dd.open();
  dd.set('vary:0:path', 'clock.month');
  dd.set('vary:0:values', 'Jan, Jul');
  check('Analyst: varying the month says D Day is left out', dd.view().plan.notes.some((n) => n.startsWith('D Day (2026-12-04) is left out')), JSON.stringify(dd.view().plan));
  await dd.startBatch();
  dd.set('vary:0:path', 'conditions.ground');
  await dd.startBatch();
  const clocks = dc.filter((x) => typeof x === 'object');
  check('Analyst: the batch varying the month goes without D Day; one that does not keeps it', clocks.length === 2 && !('dDay' in clocks[0]) && clocks[0].month === 12 && clocks[0].hLocal === '05:30' && clocks[1].dDay === '2026-12-04' && dd.view().plan.notes.length === 0, JSON.stringify(clocks));
  dd.close();
  const refused = new A.WargameAnalyst(hostA(fakeA('planner', [], { startBatch: async () => ({ ok: false, reason: 'bad-request', error: 'invalid request', details: ['variant conditions.ground="wet": conditions.pWet: want a share'] }) })));
  await refused.open();
  await refused.startBatch();
  check('Analyst: the service\'s refusal is shown with its paths', /variant conditions\.ground="wet"/.test(refused.view().error ?? ''), refused.view().error);
  refused.close();
}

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
  // phase 2 models read the ground before run 0: allow up to two minutes
  for (let i = 0; i < 1200; i++) {
    st = (await get(`/runs/${one.body.run}`)).body;
    if (st.status !== 'queued' && st.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const fs1 = (await get(`/runs/${one.body.run}/findings`)).body;
  check('service: runs 1 is the book run with no odds', st.status === 'done' && st.basedOn === 1 && fs1.book && fs1.findings.every((f) => f.answer.odds === null));
  const gates1 = fs1.findings.filter((f) => f.kind === 'gate');
  check('service: the gates come back as findings', gates1.length === 3 && gates1[0].gate.st === 'warn', gates1.map((f) => f.gate?.st).join(','));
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
  // phase 2: the picture at a clock time and one finding in full
  const pic = await get(`/runs/${auto.body.run}/state?h=1`);
  check('service: the state at H+1 has its clock, the light and the clock\'s lanes', pic.status === 200 && pic.body.clock === 'H+1:00' && ['day', 'night'].includes(pic.body.light) && pic.body.lanes.light.length > 0 && pic.body.basedOn === 37,
    `${pic.status} ${pic.body?.clock} ${pic.body?.light}`);
  const fs37 = (await get(`/runs/${auto.body.run}/findings`)).body;
  check('service: light and weather findings', fs37.findings.some((f) => f.model === 'light') && fs37.findings.some((f) => f.model === 'weather'), fs37.findings.map((f) => f.model).join(','));
  const f0 = fs37.findings.find((f) => f.kind !== 'gate') ?? fs37.findings[0];
  const det = await get(`/runs/${auto.body.run}/findings/${encodeURIComponent(f0.id)}`);
  check('service: a finding in full, with its sample runs', det.status === 200 && det.body.finding.id === f0.id && det.body.samples.length > 0 && det.body.samples[0].run === 0, f0.id);
  check('service: a bad clock time is refused', (await get(`/runs/${auto.body.run}/state?h=soon`)).status === 400);
  // 4 Dec 2026: the tracks agree with the picture at the clock times the service read
  {
    const T = await import('../../MS/Engines/Wargame/WargameTracks.ts');
    const tk = await get(`/runs/${auto.body.run}/tracks`);
    const t = tk.body ?? {};
    check('service: the tracks over the window, for the runs the findings rest on', tk.status === 200 && t.basedOn === 37 && Array.isArray(t.tracks) && t.tracks.length > 0 && t.stepH >= 1 / 60 - 1e-9 && t.toH > t.fromH,
      `${tk.status} ${JSON.stringify(t).slice(0, 200)}`);
    let worst = 0, states = 0, missing = 0, asked = 0;
    for (let k = 0; t.tracks && k * t.stepH <= t.toH - t.fromH + 1e-9; k += 11) {
      const h = Math.round((t.fromH + k * t.stepH) * 1e4) / 1e4;
      const st = (await get(`/runs/${auto.body.run}/state?h=${h}`)).body;
      asked++;
      for (const u of st?.units ?? []) {
        const x = t.tracks.map((tr) => (tr.side === u.side && tr.id === u.id && (tr.move ?? '') === (u.move ?? '') ? T.trackAt(tr, h) : null)).find(Boolean);
        if (!x) { missing++; continue; }
        worst = Math.max(worst, T.distM(x.at, u.at));
        if (x.state !== u.state) states++;
      }
    }
    check(`service: at ${asked} clock times every unit of the picture is on its track, within its tolerance, in the same state`,
      asked > 5 && missing === 0 && states === 0 && worst <= (t.toleranceM ?? 10) + 0.5, `worst ${worst.toFixed(1)} m, ${states} states differ, ${missing} on no track`);
    check('service: the tracks of no such run are 404', (await get('/runs/r-99999/tracks')).status === 404);
  }
  // Phase 3: an OP on the map watches the approach; an En OP looks at the Own moves; the mean time to detect is given
  {
    const c0 = S.planCentre(plan);
    const pt = (id, sidc, lon, lat) => ({ id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: 'Point', CTRL_PTS: [merc(lon, lat)] } });
    const recs = [...plan, pt('op1', '10032500001601000000', c0[0] + 0.005, c0[1] + 0.02), pt('enop1', '10062500001601000000', c0[0] - 0.01, c0[1] + 0.04)];
    const sc3 = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] },
      options: { ...OPTS, hLocal: '10:00', movers, maxAreaKm2: inf.body.limits?.maxAreaKm2, inputs: [{ path: 'detect.meanTimeMin', value: 6, reason: 'test figure' }] } }).scenario;
    const v3 = await post('/scenarios/validate', sc3);
    check('service: a scenario with sensors is valid', v3.status === 200 && v3.body.valid, JSON.stringify(v3.body.problems ?? []).slice(0, 300));
    const r3 = await post('/runs', { scenario: sc3, options: { runs: 40, seed: 7 } });
    let st3 = null;
    for (let i = 0; i < 1800; i++) {
      st3 = (await get(`/runs/${r3.body.run}`)).body;
      if (st3.status !== 'queued' && st3.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const fs3 = (await get(`/runs/${r3.body.run}/findings`)).body;
    const models3 = new Set(fs3.findings.map((f) => f.model));
    check('service: Phase 3 models give findings (detect, look, exposure)', st3.status === 'done' && ['detect', 'look', 'exposure'].every((m) => models3.has(m)), [...models3].join(','));
    const det3 = fs3.findings.find((f) => f.model === 'detect' && f.kind !== 'watch' && /Apch/.test(f.title));
    check('service: the finding of the OP carries the input and the data of the bundle', !!det3 && det3.proof.some((p) => p.kind === 'input' && /meanTimeMin/.test(p.path ?? '')) && det3.proof.some((p) => p.kind === 'data'), det3?.answer?.text ?? fs3.findings.filter((f) => f.model === 'detect').map((f) => f.answer.text).join(' | '));
    check('service: no Phase 3 model left out for want of a figure', !fs3.findings.some((f) => /^(detect|look|exposure)$/.test(f.model) && /cannot|left out/i.test(f.answer.text)), fs3.findings.filter((f) => /left out|cannot/i.test(f.answer.text)).map((f) => f.answer.text).join(' | ').slice(0, 300));
  }
  // Data gap 2: an En Heron over the plan and an Own Raven; the book gives their figures, the user the rest
  {
    const c0 = S.planCentre(plan);
    const uav = (id, side, lon, lat, label) => { const sidc = `100${side}2500001820000000`; return { id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: 'Point', CTRL_PTS: [merc(lon, lat)], AMPLIFIER: { SIDC: sidc, UNIQUE_DESIG: label } } }; };
    const recs = [...plan, uav('eu1', '6', c0[0], c0[1] + 0.02, 'Heron'), uav('ou1', '3', c0[0], c0[1] + 0.01, 'Raven 1')];
    const ins = [{ path: 'drone.en.launchMin', value: 30 }, { path: 'drone.en.heightM', value: 1500 }, { path: 'drone.en.reachM', value: 8000 },
      { path: 'drone.launchMin', value: 5 }, { path: 'drone.reachM', value: 2000 }].map((i) => ({ ...i, reason: 'test figure' }));
    const types = S.droneTypesFrom(json('MS/Data/WargameDoctrine.json'));
    // an Own move for the En drone to watch: the reserve to the C Pen posn (the check's what-if)
    const who = live.units.filter((u) => u.side === 'own' && live.courses[0].units.includes(u.id))[0].label;
    const frame = { anchor: merc(centre[0], centre[1]), bearing: 0, k: 1 / Math.cos((centre[1] * Math.PI) / 180), pivot: { x: 0, y: 0 } };
    const whatIf = { triggers: [{ id: 'cpen-main', trigger: 'Penetration on 1 (main)', who, from: who, to: 'C Pen posn', route: { pts: [{ x: 0, y: 0 }, { x: 0, y: 1000 }, { x: 500, y: 2000 }], lengthM: 2100, min: 30, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 30, enemyMin: 60, st: 'pass', reason: '', coveredBy: '' }] };
    // a clear day: the exposure model caps every observer's reach at the day's view (December's mean view is 2.5 km,
    // fog 0.5 km), and this check is of the drone, not the weather
    const scd = S.buildScenario({ records: recs, check: { ...check1, whatIf, frame }, apchs: { aas: [aa] },
      options: { ...OPTS, visibility: 'clear', hLocal: '10:00', movers, maxAreaKm2: inf.body.limits?.maxAreaKm2, inputs: ins, droneTypes: types } }).scenario;
    const vd = await post('/scenarios/validate', scd);
    check('service: a scenario with an En drone (enSensors) is valid', vd.status === 200 && vd.body.valid && scd.enSensors?.length === 1, JSON.stringify(vd.body.problems ?? []).slice(0, 300));
    const rd = await post('/runs', { scenario: scd, options: { runs: 1, seed: 7 } });
    let std = null;
    for (let i = 0; i < 1800; i++) {
      std = (await get(`/runs/${rd.body.run}`)).body;
      if (std.status !== 'queued' && std.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const fsd = (await get(`/runs/${rd.body.run}/findings`)).body;
    const en = fsd.findings.find((f) => f.id === 'f-drone-en-ed1');
    check('service: the En Heron takes the book\'s figures at the high end (52 h, 350 km) and says what the En holds',
      std.status === 'done' && !!en && /Read as a Heron from the book: endurance 52 h \(the high end of 36-52\)/.test(en.answer.text) && /UAV Bty/.test(en.answer.text)
      && en.proof.some((p) => p.basis === 'R' && /drone\.types\.heron/.test(p.path ?? '')) && en.map.marks.some((m) => m.style === 'drone-en'), en?.answer?.text ?? std.status);
    const own = fsd.findings.find((f) => f.model === 'dronewatch' && f.course && /Raven/.test(f.title));
    check('service: the Own Raven takes the low end of the book\'s height and its endurance', !!own && /Read as a RQ-11B Raven from the book: endurance 1 h \(the low end of 1-1\.5\)/.test(own.answer.text), own?.answer?.text);
    const exp = fsd.findings.filter((f) => f.model === 'exposure');
    check('service: the exposure model counts the En Heron as an observer of the Own moves', exp.some((f) => /En Heron/.test(f.answer.text) && f.map.marks.some((m) => m.style === 'drone-en')), exp.map((f) => f.answer.text).join(' | ').slice(0, 400));
  }
  // Phase 4: an Own minefield across the approach, a Sup P and an ADS behind the plan, the user's supply and casualty
  // figures: every phase 4 model gives its finding with its proof, none left out for want of a doctrine figure
  {
    const [lo, la] = S.planCentre(plan);
    const sym = (id, sidc, geo, pts, label) => ({ id, drawEss: { SIDC: sidc, SYM_GEO_TYPE: geo, CTRL_PTS: pts.map(([x, y]) => merc(x, y)), ...(label ? { AMPLIFIER: { SIDC: sidc, UNIQUE_DESIG: label } } : {}) } });
    const recs = [...plan,
      sym('mf1', '10032500002707070000', 'Polygon', [[lo - 0.03, la + 0.025], [lo + 0.03, la + 0.025], [lo + 0.03, la + 0.028], [lo - 0.03, la + 0.028]], 'Mf A'),
      sym('supp', '10032500003217000000', 'Point', [[lo, la - 0.03]], 'Sup P'),
      sym('ads', '10032000001214120000', 'FPoint', [[lo + 0.005, la - 0.02]], 'ADS 1'),
    ];
    // the fixture plan names no ORBAT units, so the strength is given
    const ins = [{ path: 'casevac.intensity', value: 2, reason: 'test figure' }, { path: 'casevac.strength', value: 600, reason: 'test figure' }, { path: 'supply.ammo.stockT', value: 30, reason: 'test figure' },
      { path: 'supply.ammo.rateTPerDay', value: 40, reason: 'test figure' }, { path: 'supply.lift.vehicles', value: 2, reason: 'test figure' }, { path: 'supply.lift.payloadT', value: 5, reason: 'test figure' }];
    // the Aprc's limits give a delay to impose (phase 5: the aim then has a test the runs can judge)
    const sc4 = S.buildScenario({ records: recs, check: check1, apchs: { aas: [aa] }, limits: { delayH: 2 },
      options: { ...OPTS, hLocal: '10:00', movers, maxAreaKm2: inf.body.limits?.maxAreaKm2, inputs: ins } }).scenario;
    const v4 = await post('/scenarios/validate', sc4);
    check('service: a scenario with obstacles and supply is valid', v4.status === 200 && v4.body.valid, JSON.stringify(v4.body.problems ?? []).slice(0, 300));
    const t0 = Date.now();
    const r4 = await post('/runs', { scenario: sc4, options: { runs: 40, seed: 7 } });
    let st4 = null;
    for (let i = 0; i < 3000; i++) {
      st4 = (await get(`/runs/${r4.body.run}`)).body;
      if (st4.status !== 'queued' && st4.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const fs4 = (await get(`/runs/${r4.body.run}/findings`)).body;
    const models4 = new Set(fs4.findings.map((f) => f.model));
    const p4 = ['obstacle', 'interdict', 'supply', 'msr', 'casevac'];
    check('service: Phase 4 models give findings (obstacle, interdict, supply, msr, casevac)', st4.status === 'done' && p4.every((m) => models4.has(m)), `${st4.status} ${st4.message ?? ''} ${[...models4].join(',')}`);
    check('service: every Phase 4 finding carries a rule, data or decision proof', fs4.findings.filter((f) => p4.includes(f.model)).every((f) => f.proof.some((p) => ['rule', 'data', 'decision'].includes(p.kind))));
    check('service: no Phase 4 model left out for want of a figure', !fs4.findings.some((f) => /model .* (could not|cannot) (run|prepare)|left out/i.test(f.answer.text) && p4.includes(f.model)), fs4.findings.filter((f) => /left out|could not/i.test(f.answer.text)).map((f) => `${f.model}: ${f.answer.text}`).join(' | ').slice(0, 400));
    const cas = fs4.findings.find((f) => f.model === 'casevac' && f.course);
    // 600 all ranks at the book's moderate infantry rate (0.8 %) and 0.10 % sick: 5.4 a day
    check('service: the casualty load comes from the book\'s rates, the ADS run against the limit', !!cas && /Load: 5\.4 casualties a day/.test(cas.answer.text) && /Slowest to the ADS/.test(cas.answer.text) && cas.proof.some((p) => p.kind === 'rule' && p.book === 'lsf' && p.page === '50'), cas?.answer?.text);
    const sup = fs4.findings.find((f) => f.model === 'supply' && f.course);
    check('service: days in hand: the user\'s ammunition with the lift, rations from the book', !!sup && /Ammunition: 30 t held/.test(sup.answer.text) && /Rations: 4 days/.test(sup.answer.text), sup?.answer?.text);
    if (!quiet) console.log(`INFO  phase 4 run of 40: ${((Date.now() - t0) / 1000).toFixed(1)} s; ${fs4.findings.filter((f) => p4.includes(f.model) || ['reserve', 'release'].includes(f.model)).map((f) => `\n      [${f.model}] ${f.answer.text.slice(0, 260)}`).join('')}`);
    // Phase 5: the courses compared, the aim against each option; weights only when given
    const cmp = await post('/compare', { runs: [r4.body.run] });
    check('service: compare answers with the courses, measures and the aim', cmp.status === 200 && cmp.body.courses.length >= 1 && Array.isArray(cmp.body.measures) && typeof cmp.body.text === 'string' && cmp.body.weights === null,
      `${cmp.status} ${JSON.stringify(cmp.body).slice(0, 300)}`);
    check('service: the aim finding is in the set', fs4.findings.some((f) => f.model === 'aim'), [...models4].join(','));
    const cmpW = await post('/compare', { runs: [r4.body.run], weights: { decideBy: 1 } });
    check('service: compare with a weight answers (a ranking needs two courses in play)', cmpW.status === 200, `${cmpW.status}`);
    const badW = await post('/compare', { runs: [r4.body.run], weights: { decideBy: 9 } });
    check('service: a weight outside 0 to 3 is refused with its reason', badW.status === 400 && /0 to 3/.test(JSON.stringify(badW.body)), JSON.stringify(badW.body));
    const noRun = await post('/compare', { runs: ['r-999999'] });
    check('service: compare of a run the service does not have is 404', noRun.status === 404, `${noRun.status}`);
    // Phase 6: every model on (the owner's ruling, 1 Dec 2026, "use whatever you have now": losses at the book's
    // planning casualty rates, the limit at TC 3-09.81's marks, the salvo on the Stinger's kill chance)
    const info6 = (await get('/info')).body;
    const mi = (id) => info6.models.find((m) => m.id === id);
    const p6ids = ['fires', 'adcover', 'airsupport', 'ratio', 'attrition', 'breakpoint', 'salvo'];
    check('service: every phase 6 model is on, none needing figures', p6ids.every((id) => mi(id)?.enabled && !(mi(id).needsFigures ?? []).length), JSON.stringify(p6ids.map(mi)).slice(0, 500));
    if (p6) {
      const t6 = Date.now();
      // ORBAT ids (ids only) so the losses have strengths: the Own Coys a rifle Coy, the En an infantry Bn; the raid size
      const p6b = JSON.parse(JSON.stringify(p6));
      for (const u of p6b.units) {
        if (u.side === 'own' && u.echelon === '15') u.orbatUnit = 'inf-coy-std-rifle';
        if (u.side === 'en' && u.role !== 'op') u.orbatUnit = 'en-inf-bn';
      }
      p6b.inputs = [...(p6b.inputs ?? []), { path: 'air.raid', value: 4, reason: 'test raid' }];
      const r6 = await post('/runs', { scenario: p6b, options: { runs: 30, seed: 7 } });
      let st6 = r6.body;
      for (let i = 0; i < 240 && !['done', 'failed', 'cancelled'].includes(st6.status); i++) { await new Promise((r) => setTimeout(r, 500)); st6 = (await get(`/runs/${r6.body.run}`)).body; }
      const fs6 = (await get(`/runs/${r6.body.run}/findings`)).body.findings ?? [];
      const by = (m) => fs6.filter((f) => f.model === m);
      check('service: phase 6 run done', st6.status === 'done', `${st6.status} ${st6.message ?? ''}`);
      check('service: the fires model times the En under the guns\' reach, trust strong, with the handbook\'s pages', by('fires').some((f) => f.kind === 'measure' && f.trust === 'strong' && f.proof.some((p) => p.kind === 'data' && /SO's Handbook/.test(p.book ?? ''))), by('fires').map((f) => f.answer.text).join(' | ').slice(0, 500));
      check('service: AD cover reads the air avenue against the course\'s fire unit', by('adcover').some((f) => /RBS-70|sees/.test(f.answer.text)), by('adcover').map((f) => f.answer.text).join(' | ').slice(0, 400));
      check('service: close air support carries the book\'s times and the weather', by('airsupport').some((f) => /air alert/.test(f.answer.text) && f.proof.some((p) => p.book === 'sd2')), by('airsupport').map((f) => f.answer.text).join(' | ').slice(0, 300));
      check('service: no phase 6 model needs figures', !fs6.some((f) => f.id.startsWith('f-needs-')), fs6.filter((f) => f.id.startsWith('f-needs-')).map((f) => f.id).join(','));
      check('service: losses at the book\'s planning casualty rates, whole numbers of all ranks, from LSF p 50',
        by('attrition').some((f) => /loses \d+ of \d+ all ranks/.test(f.answer.text) && /planning casualty rates/.test(f.answer.text) && f.proof.some((p) => p.book === 'lsf' && p.page === '50')), by('attrition').map((f) => f.answer.text).join(' | ').slice(0, 500));
      check('service: the casualty limit gives the book\'s marks (TC 3-09.81 p 3-22)', by('breakpoint').some((f) => /neutralized/.test(f.answer.text) && f.proof.some((p) => p.book === 'tc30981')), by('breakpoint').map((f) => f.answer.text).join(' | ').slice(0, 400));
      check('service: the salvo runs on the Stinger\'s kill chance, the stand-in said so', by('salvo').some((f) => /of a raid of 4/.test(f.answer.text) && /takes? the Stinger's kill chance/.test(f.answer.text)), by('salvo').map((f) => f.answer.text).join(' | ').slice(0, 400));
      check('service: every combat finding says it is not yet checked against results', fs6.filter((f) => ['ratio', 'attrition', 'breakpoint', 'salvo'].includes(f.model)).every((f) => /Not yet checked against results/.test(f.answer.text) && ['fitted', 'judgement'].includes(f.trust)));
      if (!quiet) console.log(`INFO  phase 6 run of 30: ${((Date.now() - t6) / 1000).toFixed(1)} s; ${fs6.filter((f) => p6ids.includes(f.model)).map((f) => `\n      [${f.model}] ${f.answer.text.slice(0, 360)}`).join('')}`);
    }
  }
  // Phase 7: a new report, an order, a branch (POST /runs/{id}/branch). Two approaches and a move of the reserve.
  {
    const t7 = Date.now();
    const who = sc2.units.filter((u) => u.side === 'own' && sc2.courses[0].units.includes(u.id))[0].label;
    const frame = { anchor: merc(centre[0], centre[1]), bearing: 0, k: 1 / Math.cos((centre[1] * Math.PI) / 180), pivot: { x: 0, y: 0 } };
    const whatIf = { triggers: [{ id: 'cpen-main', trigger: 'Penetration on 1 (main)', who, from: who, to: 'C Pen posn', route: { pts: [{ x: 0, y: 0 }, { x: 0, y: 1000 }, { x: 500, y: 2000 }], lengthM: 2100, min: 30, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 30, enemyMin: 60, st: 'pass', reason: '', coveredBy: '' }] };
    const aa2 = { id: 4, viable: true, line: [merc(centre[0] + 0.04, centre[1] + 0.06), merc(centre[0] + 0.03, centre[1] + 0.03), merc(centre[0] + 0.005, centre[1] + 0.005)], alongM: [0, 3500, 7000], widthM: [1200, 900, 600], onto: merc(centre[0], centre[1]) };
    const sc7 = S.buildScenario({ records: plan, check: { ...check1, whatIf, frame }, apchs: { aas: [aa, aa2] }, options: { ...OPTS, hLocal: '10:00', movers, maxAreaKm2: inf.body.limits?.maxAreaKm2 } }).scenario;
    const ended = async (id) => {
      let st = null;
      for (let i = 0; i < 3000; i++) {
        st = (await get(`/runs/${id}`)).body;
        if (!['queued', 'running'].includes(st.status)) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      return st;
    };
    const findings = async (id) => (await get(`/runs/${id}/findings`)).body;
    const r7 = await post('/runs', { scenario: sc7, options: { runs: 150, seed: 7 } });
    const st7 = await ended(r7.body.run);
    const fs7 = await findings(r7.body.run);
    check('service: phase 7 parent run done, with two options and the reserve\'s move', st7.status === 'done' && sc7.enOptions.length === 2 && sc7.courses[0].moves.length === 1, `${st7.status} ${sc7.enOptions.length} ${sc7.courses[0].moves.length}`);
    const pb = `/runs/${r7.body.run}/branch`;
    const b0 = await post(pb, { atH: 1 });
    const s0 = await ended(b0.body.run);
    const f0 = await findings(b0.body.run);
    check('service: a branch with no change replays the parent: the same findings, nothing worked out again', b0.status === 202 && s0.status === 'done' && s0.parent === r7.body.run && JSON.stringify(f0.findings) === JSON.stringify(fs7.findings) && s0.branch.restated.length === 0,
      `${b0.status} ${s0.status} restated ${s0.branch?.restated}`);
    const o2 = sc7.enOptions[1].id;
    const b1 = await post(pb, { atH: 1, label: 'Rpt 1', report: { option: o2, confidence: 'confirmed', text: 'Tks seen on the eastern track' } });
    const s1 = await ended(b1.body.run);
    const f1 = await findings(b1.body.run);
    const sh1 = s1.branch?.weighed?.options.find((o) => o.id === o2);
    check('service: a confirmed report on an option puts every run on it; the tracker finding says so with the report as your input',
      !!sh1 && sh1.after === 1 && sh1.before < 1 && f1.findings.some((f) => f.id === 'f-tracker' && f.proof.some((p) => p.kind === 'input' && /eastern track/.test(p.text))), JSON.stringify(s1.branch?.weighed));
    const mv1 = f1.findings.find((f) => f.model === 'timespace' && f.course);
    check('service: after it the reserve\'s move is timed against that option only, and the branch says what changed',
      !!mv1 && /timed against/.test(mv1.answer.text) && Array.isArray(f1.changes), mv1?.answer?.text);
    const mid = sc7.courses[0].moves[0].id;
    const b2 = await post(pb, { atH: 0.5, course: sc7.courses[0].id, orders: [{ move: mid }] });
    const s2 = await ended(b2.body.run);
    const f2 = await findings(b2.body.run);
    const mv2 = f2.findings.find((f) => f.model === 'timespace' && f.course);
    check('service: an order sets the move off: no longer a decision, in time or late at that release',
      s2.status === 'done' && !!mv2 && mv2.kind === 'measure' && /Released at H\+0:30 by an order/.test(mv2.answer.text) && (f2.changes ?? []).some((c) => c.what === 'order'), mv2?.answer?.text);
    check('service: the order works out again only what reads moves (gate, light and weather carried over)',
      ['gate', 'light', 'weather'].every((m) => s2.branch.reused.includes(m)) && s2.branch.reprepared.includes('timespace'), `reused ${s2.branch?.reused} reprepared ${s2.branch?.reprepared}`);
    const b5 = await post(pb, { atH: 1, report: { kind: 'tracked', at: [centre[0] - 0.09, centre[1] - 0.09], errorM: 200, seenAtH: 0.5, confidence: 'confirmed' } });
    const s5 = await ended(b5.body.run);
    const f5 = await findings(b5.body.run);
    check('service: a report no run agrees with says so and gives the reach from the sighting',
      s5.branch?.weighed?.noneAgree === true && f5.findings[0]?.id === 'f-tracker' && f5.findings.some((f) => f.model === 'reach' && f.map.marks.length), JSON.stringify(f5.findings.map((f) => f.id)));
    const b6 = await post(pb, { atH: 1, report: { option: o2, confidence: 'likely' } });
    const s6 = await ended(b6.body.run);
    const sh6 = s6.branch?.weighed?.options.find((o) => o.id === o2);
    check('service: a likely report moves the odds toward its option, not all the way (report.weight.likely)', !!sh6 && sh6.after > sh6.before && sh6.after < 1, JSON.stringify(sh6));
    const bad = await post(pb, { atH: 99, report: { confidence: 'sure' } });
    check('service: a bad branch is refused with every problem and its path', bad.status === 400 && /atH/.test(JSON.stringify(bad.body)) && /report\.confidence/.test(JSON.stringify(bad.body)), JSON.stringify(bad.body).slice(0, 300));
    check('service: a branch of a run the service does not have is 404', (await post('/runs/r-999999/branch', { atH: 1 })).status === 404);
    if (!quiet) console.log(`INFO  phase 7 (a run of 150 and six branches): ${((Date.now() - t7) / 1000).toFixed(1)} s; ${[s1, s2, s5, s6].map((s) => `\n      [${s.run}] ${s.branch?.weighed ? `agree ${s.branch.weighed.agree}/${s.branch.weighed.of}, ` : ''}restated ${s.branch?.restated?.join(',')}`).join('')}`);
  }

  // ── Phase 8: a game played against the service (no keys: every caller is admin and plays White) ──
  {
    const t8 = Date.now();
    const cg = await post('/games', { name: 'run.mjs game', scenario: live, course: live.courses[0].id, seed: 7, reportDelayMin: { blue: 10, red: 5 }, startH: -1 });
    check('service: White makes a game', cg.status === 201 && /^g-\d+$/.test(cg.body.game), JSON.stringify(cg.body).slice(0, 300));
    const gid = cg.body.game;
    let gs = cg.body;
    for (let i = 0; i < 1200 && gs.working; i++) { await new Promise((r) => setTimeout(r, 100)); gs = (await get(`/games/${gid}`)).body; }
    check('service: the truth is worked out', gs.working === false && gs.clockH === -1, JSON.stringify(gs).slice(0, 200));
    const pb = (await get(`/games/${gid}/picture?side=blue`)).body;
    check("service: Blue's picture: its own units, the En as known at the start, no option", pb.units.some((u) => u.side === 'own' && u.source === 'own') && !pb.units.some((u) => u.source === 'truth') && !pb.option, JSON.stringify(pb.units.map((u) => [u.id, u.source])).slice(0, 300));
    const ck = await post(`/games/${gid}/clock`, { toH: 2 });
    check('service: the clock moves on', ck.status === 200 && ck.body.clockH === 2);
    check('service: the clock never goes back', (await post(`/games/${gid}/clock`, { toH: 1 })).status === 400);
    const pt = (await get(`/games/${gid}/picture?side=truth`)).body;
    check('service: the truth names the En option', !!pt.option && pt.units.some((u) => u.side === 'en' && u.source === 'truth'), JSON.stringify({ option: pt.option, n: pt.units.length }));
    const nowhy = await post(`/games/${gid}/injects`, { kind: 'report', to: 'blue', text: 'x' });
    check('service: an inject needs its reason', nowhy.status === 400);
    await post(`/games/${gid}/injects`, { kind: 'report', to: 'blue', text: 'Tracks heard north of the canal', why: 'run.mjs' });
    await post(`/games/${gid}/end`, { why: 'run.mjs' });
    const rc = (await get(`/games/${gid}/record`)).body;
    check('service: the record has every inject with who and why, and the game ended', rc.game?.status === 'ended' && rc.entries.some((e) => e.kind === 'inject' && e.why === 'run.mjs' && e.by), JSON.stringify(rc.entries?.map((e) => e.kind)));
    check('service: no file path in the game answers', !/[A-Za-z]:\\|\/Projects\//.test(JSON.stringify([cg.body, pb, pt, rc])));
    if (!quiet) console.log(`INFO  phase 8 (a game made, truth worked out, clock, inject, end): ${((Date.now() - t8) / 1000).toFixed(1)} s`);
  }
  // Phase 8, the analyst's side: a batch built by the board's own parser, what happened against a ranged finding, the report
  {
    const ta = Date.now();
    // an approach and a move of the reserve, so the runs give decisions and 8-in-10 ranges
    const who = live.units.find((u) => u.side === 'own' && live.courses[0].units.includes(u.id)).label;
    const frame = { anchor: merc(centre[0], centre[1]), bearing: 0, k: 1 / Math.cos((centre[1] * Math.PI) / 180), pivot: { x: 0, y: 0 } };
    const whatIf = { triggers: [{ id: 'cpen-main', trigger: 'Penetration on 1 (main)', who, from: who, to: 'C Pen posn', route: { pts: [{ x: 0, y: 0 }, { x: 0, y: 1000 }, { x: 500, y: 2000 }], lengthM: 2100, min: 30, slowPct: 0, coveredPct: null, detour: false, blocked: false }, min: 30, enemyMin: 60, st: 'pass', reason: '', coveredBy: '' }] };
    const scA = S.buildScenario({ records: plan, check: { ...check1, whatIf, frame }, apchs: { aas: [aa] }, options: { ...OPTS, hLocal: '10:00', movers, maxAreaKm2: inf.body.limits?.maxAreaKm2 } }).scenario;
    const bv = F.batchVary([{ path: 'conditions.ground', values: 'dry, wet' }], { pWet: null });
    const bs = await post('/batches', { name: 'run.mjs batch', scenario: scA, options: { runs: 60, seed: 7 }, vary: bv.vary });
    check('service: a batch from the board\'s form starts, one run per combination', bs.status === 202 && /^b-\d+$/.test(bs.body.batch) && bs.body.variants.length === 2 && bs.body.variants.every((x) => /^r-\d+$/.test(x.run)), JSON.stringify(bs.body).slice(0, 300));
    let bt = bs.body;
    for (let i = 0; i < 2400 && bt.variants.some((x) => x.status === 'queued' || x.status === 'running'); i++) {
      await new Promise((r) => setTimeout(r, 100));
      bt = (await get(`/batches/${bs.body.batch}`)).body;
    }
    check('service: every variant ends', bt.variants.every((x) => x.status === 'done'), bt.variants.map((x) => x.status).join(','));
    const words = bt.variants.map((x) => F.variantWords(x.values, bt.vary));
    check('service: the variants in the board\'s words', words.join(' | ') === 'Ground dry | Ground wet', words.join(' | '));
    const tb = F.batchTable(bt);
    check('service: the batch table reads as the board draws it: a decision in each variant', Array.isArray(bt.table) && bt.table.length > 0 && tb.length === bt.table.length && tb.every((r) => r.cells.length === 2) && tb.some((r) => r.cells.every((c) => c.h !== null)), `${bt.table?.length} decisions: ${tb.map((r) => r.text).join(' | ')}`);
    const fx = F.batchEffects(bt);
    if (!quiet) console.log(`INFO  what moves each decision: ${fx.length ? fx.map((e) => `${e.title}: ${e.text}`).join(' | ') : 'nothing moves by a minute or more'}`);
    // ground "odds" with no pWet: refused unless the service's bundle carries the rain grid (2 Dec 2026), as the board says before sending
    const rainGrid = (inf.body.data?.bundles?.pk?.grids ?? []).includes('rain');
    const refused = await post('/batches', { scenario: { ...live, conditions: { ...live.conditions, pWet: null } }, options: { runs: 1, seed: 7 }, vary: [{ path: 'conditions.ground', values: ['odds'] }] });
    const boardSays = F.batchVary([{ path: 'conditions.ground', values: 'odds' }], { pWet: null, rainOdds: rainGrid }).problems.length;
    if (rainGrid) {
      check('service: ground "odds" with no pWet on a bundle with the rain grid is taken, as the board says before sending', refused.status === 202 && boardSays === 0, JSON.stringify(refused.body).slice(0, 200));
    } else {
      check('service: ground "odds" with no odds of wet ground is refused, as the board says before sending', refused.status === 400 && JSON.stringify(refused.body).includes('pWet') && boardSays === 1, JSON.stringify(refused.body).slice(0, 200));
    }
    // a prior varied: the service gives the options not varied what is left, as the board's check works it out
    {
      const scP = structuredClone(scA);
      if (scP.enOptions.length < 2) scP.enOptions.push({ ...structuredClone(scP.enOptions[0]), id: 'o-run-mjs', label: 'Second (run.mjs)' });
      scP.enOptions.forEach((o) => { delete o.prior; });
      const popts = scP.enOptions.map((o) => ({ id: o.id, label: o.label, prior: null }));
      const first = scP.enOptions[0].id;
      const pv = F.batchVary([{ path: `enOptions.${first}.prior`, values: '20 %, 70 %' }], { pWet: null, options: popts });
      const pb = await post('/batches', { name: 'run.mjs priors', scenario: scP, options: { runs: 1, seed: 7 }, vary: pv.vary });
      const want = pv.vary[0].values.map((v) => F.sharePriors({ [first]: v }, popts).priors);
      const same = pb.status === 202 && pb.body.variants.length === 2 && pb.body.variants.every((x, i) => Object.keys(want[i]).every((id) => Math.abs((x.priors?.[id] ?? -1) - want[i][id]) < 1e-9));
      check('service: a prior varied, the others share what is left, as the board works it out', pv.problems.length === 0 && same, JSON.stringify(pb.body.variants ?? pb.body).slice(0, 300));
      const pw = pb.body.variants?.map((x) => F.variantWords(x.values, pb.body.vary, popts, x.priors)).join(' | ');
      if (!quiet) console.log(`INFO  priors varied: ${pw}`);
      const pz = await post('/batches', { scenario: scP, options: { runs: 1 }, vary: [{ path: `enOptions.${first}.prior`, values: [1] }] });
      check('service: a prior that leaves an option at 0 is refused, as the board says before sending', pz.status === 400 && JSON.stringify(pz.body).includes('would have a prior of 0')
        && F.batchVary([{ path: `enOptions.${first}.prior`, values: '100 %' }], { pWet: null, options: popts }).problems.some((p) => p.includes('would be left at 0 %')), JSON.stringify(pz.body).slice(0, 300));
    }
    const runA = bt.variants[0].run;
    const fsA = (await get(`/runs/${runA}/findings`)).body;
    const ranged = fsA.findings.find((f) => Array.isArray(f.answer.range));
    if (ranged) {
      const mid = (ranged.answer.range[0] + ranged.answer.range[1]) / 2;
      const typed = F.unitValue(mid, ranged.answer.unit, '').split(' (')[0];
      const p = F.parseActual(ranged.answer.unit === 'h from H' ? typed : String(mid), ranged.answer.unit, { hLocal: scA.clock.hLocal, fromH: scA.clock.fromH, toH: scA.clock.toH });
      const ra = await post(`/runs/${runA}/actuals`, { actuals: [{ finding: ranged.id, value: p.ok ? p.value : mid, note: 'run.mjs' }] });
      check('service: what happened, typed as the board takes it, falls inside the range', ra.status === 200 && ra.body.actuals.some((x) => x.finding === ranged.id && x.where === 'inside'), JSON.stringify(ra.body).slice(0, 300));
      const rows = F.actualRows(fsA, ra.body.actuals, scA.clock.hLocal);
      check('service: the board\'s row shows it recorded', rows.some((r) => r.finding === ranged.id && r.actualText?.endsWith('inside')));
      const cb = (await get('/calibration')).body;
      const kind = `${ranged.model}/${ranged.kind}`;
      check('service: the calibration report counts it, too few to judge yet', cb.kinds?.some((k) => k.kind === kind && k.n >= 1 && (k.n >= cb.minActuals || k.verdict === 'too few')) && F.calibrationRows(cb).length === cb.kinds.length, JSON.stringify(cb.kinds).slice(0, 300));
      check('service: no file path in the analyst\'s answers', !/[A-Za-z]:\\|\/Projects\//.test(JSON.stringify([bs.body, bt, ra.body, cb])));
    } else check('service: a variant of 60 runs gives a finding with an 8-in-10 range', false, fsA.findings.map((f) => `${f.model}/${f.kind}`).join(','));
    if (!quiet) console.log(`INFO  phase 8 analyst (batch of 2, actuals, calibration): ${((Date.now() - ta) / 1000).toFixed(1)} s`);
  }

  // Phase 11: the Bn crossing example (ex15, its terrain file) played as the book run: the boats, the engineers once
  // OBJ 1 is taken, the rafts, the bridge, the tanks; C Coy marches from the landing past the canal and its bund
  {
    const tx = Date.now();
    const sx = json('MS/Data/Wargame/Examples/ex15-bn-crossing.terrain.json');
    const vx = await post('/scenarios/validate', sx);
    check('service: the crossing example is valid', vx.status === 200 && vx.body.valid, JSON.stringify(vx.body.problems ?? []).slice(0, 300));
    const rx = await post('/runs', { scenario: sx, options: { runs: 1, seed: 7 } });
    let stx = null;
    for (let i = 0; i < 3000; i++) {
      stx = (await get(`/runs/${rx.body.run}`)).body;
      if (stx.status !== 'queued' && stx.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const fx = (await get(`/runs/${rx.body.run}/findings`)).body;
    const byId = Object.fromEntries((fx.findings ?? []).map((f) => [f.id, f]));
    check('service: the crossing\'s findings (boats, engineers, rafts, bridge, tanks, by first light)', stx?.status === 'done' && ['f-x-a-boats', 'f-x-a-eng', 'f-x-a-raft', 'f-x-a-bridge', 'f-x-a-tanks', 'f-x-a-light'].every((id) => byId[id]),
      (fx.findings ?? []).filter((f) => f.id.startsWith('f-x-')).map((f) => f.id).join(','));
    check('service: the engineers start once OBJ 1 is taken, named once', /once OBJ 1 is taken/.test(byId['f-x-a-eng']?.answer.text ?? ''), byId['f-x-a-eng']?.answer.text);
    const gap = byId['f-atk-a-p3-gap']?.answer.text ?? '';
    const km = Number(/from the landing on the far bank to the FUP \(([\d.]+) km\)/.exec(gap)?.[1]);
    check('service: C Coy marches from the landing past the canal and its bund, not round by a bridge', km > 0 && km < 1, gap.slice(0, 200));
    check('service: A Coy enters the water at H (the water line its start line)', /enters the water at H/.test(byId['f-atk-a-p1']?.answer.text ?? ''));
    if (!quiet) console.log(`INFO  phase 11 crossing (ex15, book run): ${((Date.now() - tx) / 1000).toFixed(1)} s`);
  }

  // Phase 12: the advance examples (their terrain files) played as the book run: the march, contact, closing up, the
  // water on the axis and the light
  for (const [file, lead, contactWith] of [['ex17-armd-bde-advance', 'C Tps', 'En Coy'], ['ex18-bn-adv-gd', 'Tks (Van Gd)', 'En Pl']]) {
    const tv = Date.now();
    const sv = json(`MS/Data/Wargame/Examples/${file}.terrain.json`);
    const vv = await post('/scenarios/validate', sv);
    check(`service: ${file} is valid`, vv.status === 200 && vv.body.valid, JSON.stringify(vv.body.problems ?? []).slice(0, 300));
    const rv = await post('/runs', { scenario: sv, options: { runs: 1, seed: 7 } });
    let stv = null;
    for (let i = 0; i < 3000; i++) {
      stv = (await get(`/runs/${rv.body.run}`)).body;
      if (stv.status !== 'queued' && stv.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const fv = (await get(`/runs/${rv.body.run}/findings`)).body;
    const byV = Object.fromEntries((fv.findings ?? []).map((f) => [f.id, f]));
    check(`service: ${file}: the advance's findings (march, contact, closing up, water, light)`, stv?.status === 'done' && ['f-adv-a-a1', 'f-adv-a-a1-contact', 'f-adv-a-a1-up', 'f-adv-a-a1-light'].every((id) => byV[id]),
      (fv.findings ?? []).filter((f) => f.model === 'advance').map((f) => f.id).join(','));
    check(`service: ${file}: ${lead} makes contact with the ${contactWith} posn, which holds its ground`, byV['f-adv-a-a1-contact']?.kind === 'measure' && (byV['f-adv-a-a1-contact']?.answer.text ?? '').startsWith(`${lead} within reach of ${contactWith}`), byV['f-adv-a-a1-contact']?.answer.text);
    // contact comes short of the end of the axis: the light races the contact, the leading troops not timed on through the En
    check(`service: ${file}: the light races the contact, short of the end of the axis`, (byV['f-adv-a-a1-light']?.answer.text ?? '').startsWith(`Contact comes first: ${lead} within reach of ${contactWith}`) && (byV['f-adv-a-a1-light']?.answer.text ?? '').includes(`so ${lead} is not timed on to it`), byV['f-adv-a-a1-light']?.answer.text);
    if (file === 'ex17-armd-bde-advance') {
      const xv = byV['f-adv-a-a1-x'];
      check('service: ex17: the canal\'s bridge of unrecorded class holds the tracked column, its class asked for', /the canal [\d.]+ km past the SP \(a bridge of unrecorded class\)/.test(xv?.answer.text ?? '') && (xv?.asks ?? []).some((q) => q.kind === 'bridgeClass'), xv?.answer.text?.slice(0, 300));
      // the axis runs on only to the En Coy posn (its near edge 11.2 km past the SP): no water beyond it is listed
      const pastSp = [...(xv?.answer.text ?? '').matchAll(/([\d.]+) km past the SP/g)].map((m) => Number(m[1]));
      check('service: ex17: the water listed lies short of the En Coy posn (none beyond it, where the leading troops never go)', pastSp.length >= 2 && pastSp.every((km) => km <= 11.2), pastSp.join(', '));
    }
    if (!quiet) console.log(`INFO  phase 12 advance (${file}, book run): ${((Date.now() - tv) / 1000).toFixed(1)} s`);
  }

  // Phase 13: the C Tps battle (ex19, the BG's, geometry gates) and the Div defence with its SZ (ex21) played as the
  // book run: the mask posn's race, each DL held and fallen back with its margin, the KG times, the passage through the
  // BHOL, the delay gained against the delay ordered; then ex19 held by each rule of wargame.szHold
  {
    const tz = Date.now();
    const playZ = async (scZ) => {
      const r = await post('/runs', { scenario: scZ, options: { runs: 1, seed: 7 } });
      let st = null;
      for (let i = 0; i < 3000; i++) {
        st = (await get(`/runs/${r.body.run}`)).body;
        if (st.status !== 'queued' && st.status !== 'running') break;
        await new Promise((res) => setTimeout(res, 100));
      }
      const fz = (await get(`/runs/${r.body.run}/findings`)).body;
      return { status: st?.status, byId: Object.fromEntries((fz.findings ?? []).map((f) => [f.id, f])) };
    };
    const s19 = json('MS/Data/Wargame/Examples/ex19-bg-ctps.json');
    const v19 = await post('/scenarios/validate', s19);
    check('service: ex19-bg-ctps is valid', v19.status === 200 && v19.body.valid, JSON.stringify(v19.body.problems ?? []).slice(0, 300));
    const p19 = await playZ(s19);
    const z = (id) => p19.byId[id]?.answer.text ?? '';
    check('service: ex19: the mask posn\'s race back to DL 1 (to spare or late, a race not a fight)', p19.status === 'done' && /^Mask posn/.test(p19.byId['f-wdr-a-g1-back']?.title ?? '') && /min (to spare|late)[\s\S]*A race, not a fight/.test(z('f-wdr-a-g1-back')), z('f-wdr-a-g1-back'));
    check('service: ex19: each DL held 3 h from contact by the book\'s turn, then falls back', ['dl1', 'dl2', 'dl3'].every((d) => /falls back at H\+\d+:\d\d at book rates: 3 h 00 min in contact, the time the book gives the En's shallow manoeuvre/.test(z(`f-wdr-a-${d}`))), z('f-wdr-a-dl1'));
    check('service: ex19: the margin of each CAT back to the next DL', Object.keys(p19.byId).filter((id) => /^f-wdr-a-g\d+-back$/.test(id)).length === 10);
    check('service: ex19: the En\'s time in the KG on each option (SZB p 13 para 25 e)', ['o1', 'o2'].every((o) => /KG 1: \d+ h \d\d min in it/.test(z(`f-wdr-a-kg-${o}`))), z('f-wdr-a-kg-o1'));
    check('service: ex19: the C Tps through the BHOL, the handover (SZB pp 21-22 para 35)', /the last through at H\+\d+:\d\d[\s\S]*The handover of the battle/.test(z('f-wdr-a-bhol')), z('f-wdr-a-bhol'));
    check('service: ex19: the delay gained against the delay ordered (12 h), the DLs\' share said', ['o1', 'o2'].every((o) => /At BHOL [\s\S]*H\+12:00, the delay ordered\. The DLs' holds give \d+ h \d\d min of it/.test(z(`f-wdr-a-delay-${o}`))), z('f-wdr-a-delay-o1'));
    check('service: ex19: the C Tps\' own losses and the aim judged', p19.byId['f-wdr-a-losses']?.kind === 'measure' && /casualties/.test(z('f-wdr-a-losses')) && !!p19.byId['f-aim-a']);
    for (const hold of ['outflank', 'reach']) {
      const sh = structuredClone(s19);
      const nDl = S.holdSz(sh, hold);
      const ph = await playZ(sh);
      const t = ph.byId['f-wdr-a-dl1']?.answer.text ?? '';
      check(`service: ex19 held by ${hold} (wargame.szHold): DL 1 held by that rule, not the book's turn`, nDl === 3 && ph.status === 'done' && (hold === 'outflank' ? /the time the En's follow-up takes to get round its quicker open end/.test(t) : /held only until the En is within its reach \(march only\)/.test(t)), t.slice(0, 240));
    }
    const s21 = json('MS/Data/Wargame/Examples/ex21-div-def-desert-sz.json');
    const p21 = await playZ(s21);
    const y = (id) => p21.byId[id]?.answer.text ?? '';
    check('service: ex21: the Div\'s C Tps hold each DL and come back through the BHOL', p21.status === 'done' && ['dl1', 'dl2', 'dl3'].every((d) => /3 h 00 min in contact/.test(y(`f-wdr-a-${d}`))) && !!p21.byId['f-wdr-a-bhol'], y('f-wdr-a-dl1'));
    check('service: ex21: the En on to the end of his approach (the FDL), later by the DLs\' holds', /On to the end of his approach, [\d.]+ km beyond BHOL, at H\+\d+:\d\d, held by the DLs/.test(y('f-wdr-a-en-o1')), y('f-wdr-a-en-o1'));
    // 5 Dec 2026: the move goes on the En attack timeline (ordered at E1 contact, done by E2 the En H); the event clock
    // reads the En lead as the C Tps hold him on the DLs, so contact comes late (the old form, the En at the place, kept)
    const m21 = p21.byId['f-move-a-m1'];
    check('service: ex21: the defence\'s own move timed against the En as the C Tps hold him', m21?.kind === 'decision'
      && (m21.events?.from === 'E1' && /rdered at E1 contact[^:]*?\(H\+([5-9]|\d\d):\d\d at book rates\)/.test(y('f-move-a-m1'))
        || /Release by H\+\d+:\d\d[\s\S]*reaches the place at H\+([5-9]|\d\d):\d\d/.test(y('f-move-a-m1'))), y('f-move-a-m1'));
    if (!quiet) console.log(`INFO  phase 13 C Tps battle (ex19 x3, ex21, book runs): ${((Date.now() - tz) / 1000).toFixed(1)} s`);
  }

  // Phase 14: the attack read from its symbols alone (ex22: Plan 7 with an Assembly Area drawn, no plan check) played as
  // the book run: the leave from the Assy Area, on / taken / reorganised per Obj, the race against the En C Attk, the read
  // finding first, every attack finding closing with it; the course played with no gates
  {
    const t14 = Date.now();
    const s22 = json('MS/Data/Wargame/Examples/ex22-own-bn-attk-symbols.json');
    const v22 = await post('/scenarios/validate', s22);
    check('service: ex22 (read from its symbols) is valid', v22.status === 200 && v22.body.valid, JSON.stringify(v22.body.problems ?? []).slice(0, 300));
    const r22 = await post('/runs', { scenario: s22, options: { runs: 1, seed: 7 } });
    let st22 = null;
    for (let i = 0; i < 3000; i++) {
      st22 = (await get(`/runs/${r22.body.run}`)).body;
      if (st22.status !== 'queued' && st22.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const f22 = (await get(`/runs/${r22.body.run}/findings`)).body;
    const by22 = Object.fromEntries((f22.findings ?? []).map((f) => [f.id, f]));
    const t = (id) => by22[id]?.answer.text ?? '';
    const atk = (f22.findings ?? []).filter((f) => f.model === 'assault');
    check('service: ex22 played with no gates (no plan check), not stopped', st22?.status === 'done' && f22.courses?.[0]?.stopped === false && !(f22.findings ?? []).some((f) => f.model === 'gate'));
    check('service: ex22: the read finding says how each phase was read, what was left out, and that the check\'s rows are not judged',
      by22['f-atk-a-read']?.kind === 'watch' && /no Check my plan: the course has no gates, and the check's rows[\s\S]*are not judged/.test(t('f-atk-a-read'))
      && /Atk1: the Obj an En posn \(En A Coy\), the FUP drawn, the SL drawn, A Coy, the nearest to the axis \(none named on it\), the Assy Area drawn/.test(t('f-atk-a-read'))
      && /Left out: Atk3 \(no FUP of its own within 4 km of its tail\)/.test(t('f-atk-a-read'))
      && by22['f-atk-a-read'].proof.some((p) => p.kind === 'decision' && p.basis === 'E' && /3 Dec 2026/.test(p.decided ?? '') && !!p.searched), t('f-atk-a-read').slice(0, 300));
    check('service: ex22: the leave from the Assy Area drawn, a decision', ['p1', 'p2'].every((p) => by22[`f-atk-a-${p}-leave`]?.kind === 'decision' && /^Leave the Assy Area by H-\d+:\d\d to cross the SL at H/.test(t(`f-atk-a-${p}-leave`))), t('f-atk-a-p1-leave').slice(0, 200));
    check('service: ex22: on, taken and reorganised on En A Coy for each phase', ['p1', 'p2'].every((p) => /crosses the SL at H, is on En A Coy at H\+\d+:\d\d, and has taken it at H\+\d+:\d\d, reorganised at H\+\d+:\d\d/.test(t(`f-atk-a-${p}`))), t('f-atk-a-p1').slice(0, 200));
    check('service: ex22: the race against the En Depth Coy\'s C Attk', /^At book rates reorganised on En A Coy at H\+\d+:\d\d and En Depth Coy arrives at H\+\d+:\d\d/.test(t('f-atk-a-catk-o1')), t('f-atk-a-catk-o1').slice(0, 200));
    check('service: ex22: every attack finding closes with "Read from the symbols (no plan check)."', atk.length >= 6 && atk.filter((f) => f.id !== 'f-atk-a-read').every((f) => f.answer.text.endsWith('Read from the symbols (no plan check).')), atk.map((f) => f.id).join(','));
    // the checked attack (ex7) keeps its words: no read finding, no closing words
    const s7 = json('MS/Data/Wargame/Examples/ex7-own-bn-attk.json');
    const r7 = await post('/runs', { scenario: s7, options: { runs: 1, seed: 7 } });
    for (let i = 0; i < 3000; i++) { const s = (await get(`/runs/${r7.body.run}`)).body; if (s.status !== 'queued' && s.status !== 'running') break; await new Promise((r) => setTimeout(r, 100)); }
    const f7 = (await get(`/runs/${r7.body.run}/findings`)).body;
    check('service: ex7 (read from its check) has no read finding and no closing words', (f7.findings ?? []).some((f) => f.model === 'assault') && !(f7.findings ?? []).some((f) => f.id.endsWith('-read') || f.answer.text.includes('Read from the symbols')));
    if (!quiet) console.log(`INFO  phase 14 attack from the symbols (ex22, ex7, book runs): ${((Date.now() - t14) / 1000).toFixed(1)} s`);
  }
  // ── 4 Dec 2026 (the audit): Auto's cap said, a replay of the recorded inputs ──
  {
    const waitRun = async (id) => { let s = null; for (let i = 0; i < 3000; i++) { s = (await get(`/runs/${id}`)).body; if (s.status !== 'queued' && s.status !== 'running') break; await new Promise((r) => setTimeout(r, 100)); } return s; };
    const rc = await post('/runs', { scenario: live, options: { runs: 'auto', maxRuns: 20, seed: 11 } });
    const s1 = rc.status === 202 ? await waitRun(rc.body.run) : null;
    check('service: Auto stopped by its cap says so (capped, not steady)', s1?.status === 'done' && s1.capped === true && s1.steady === false && s1.basedOn === 20 && (s1.stream?.steadyChecks ?? 0) >= 1,
      JSON.stringify({ st: rc.status, s: s1?.status, c: s1?.capped, b: s1?.basedOn, k: s1?.stream?.steadyChecks }));
    check('service: the board says the cap ended it', F.statusText(s1).startsWith("Ended at Auto's cap of 20 runs"), F.statusText(s1));
    const rp = s1 ? await post(`/runs/${rc.body.run}/replay`, {}) : { status: 0, body: {} };
    const s2 = rp.status === 202 ? await waitRun(rp.body.run) : null;
    const fa = s1 ? (await get(`/runs/${rc.body.run}/findings`)).body : null;
    const fb = s2 ? (await get(`/runs/${rp.body.run}/findings`)).body : null;
    check('service: a replay plays the recorded scenario, seed and runs again: the same findings, its runs held',
      rp.status === 202 && rp.body.replayOf === rc.body.run && s2?.status === 'done' && s2.replayOf === rc.body.run && s2.basedOn === 20
      && !!fa && JSON.stringify(fa.findings) === JSON.stringify(fb?.findings) && (await get(`/runs/${rp.body.run}/state?h=0`)).status === 200,
      `${rp.status} ${JSON.stringify(rp.body).slice(0, 200)}`);
    check('service: a replay of no such run is 404', (await post('/runs/r-99999/replay', {})).status === 404);
  }
} else if (!quiet) {
  console.log('SKIP  service checks (set WARGAME_TEST_URL to run them)');
}

console.log(`\n${n - fails} of ${n} passed${fails ? `, ${fails} FAILED` : ''}`);
process.exit(fails ? 1 : 0);
