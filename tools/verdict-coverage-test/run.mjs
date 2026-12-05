// run.mjs -- checks the verdict-safety fixes of 4 Dec 2026 (a review of how terrain and rule data become a verdict):
//   GroundGuide: a missing profile rule reads "not assessed", never all GO; shares are area shares of the part read;
//   DeploymentBuilder: a pass on part of a read is "not checked" (PlanCoverage), a straight-line reserve time is a
//   screen, and plains on a sparse read is assumed, not read.
//   node tools/verdict-coverage-test/run.mjs          (add --quiet to print only failures and the summary)
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

register('./hooks.mjs', import.meta.url);
const E = await import('../../MS/Engines/GroundGuide/GroundGuideEvaluator.ts');
const SM = await import('../../MS/Engines/GroundGuide/GroundGuideSampling.ts');
const C = await import('../../MS/Engines/DeploymentBuilder/PlanCoverage.ts');
const S = await import('../../MS/Engines/DeploymentBuilder/PlanSolve.ts');
const F = await import('../../MS/Engines/DeploymentBuilder/PlanFit.ts');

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

// synthetic rules: class 2 open, 5 water (NO-GO for wheels), 9 sand (SLOW-GO for wheels)
const rules = { classes: { 2: { label: 'Open' }, 5: { label: 'Water' }, 9: { label: 'Sand' } }, profiles: { wheeled: { label: 'Wheeled vehicles', nogo: [5], caution: [9] } } };
const opts = { nearThresholdM: 100, partialFraction: 0.2, farM: 2000 };
const smp = (c, d = 5000) => ({ classCode: c, distanceM: d });

// ── GroundGuide: a missing rule fails closed ──────────────────────────────────────────────────────────────────
{
  const p = E.compileProfile(rules, 'tracked');
  check('compileProfile: no rule for the profile is flagged noRule', p.noRule === true && !p.exempt);
  const v = E.evaluateSamples([smp(2), smp(2)], p, opts, rules);
  check('...and its verdict is "not assessed" (unknown), never ok', v.verdict === 'unknown' && v.noRule === true && /not assessed/.test(v.message), v.message);
  const w = E.compileProfile(rules, 'wheeled');
  check('a profile with a rule is not flagged', !w.noRule);
}

// ── GroundGuide: shares are of the part read, area-weighted ──────────────────────────────────────────────────────
{
  const w = E.compileProfile(rules, 'wheeled');
  const ok = E.evaluateSamples([smp(2), smp(2), smp(2), smp(2)], w, opts, rules);
  check('all read, all open: ok, assessed 1', ok.verdict === 'ok' && ok.assessed === 1);
  const part = E.evaluateSamples([smp(5), smp(5), smp(2), smp(2), { classCode: null, distanceM: null }], w, opts, rules);
  check('part of the shape not read: the share is said of the part read', /of the Part Read/.test(part.message) && Math.abs(part.assessed - 0.8) < 1e-9, part.message);
  // weights: NO-GO on the edge only (weight 0) still finds it; the share stays above zero (encroaching)
  const edge = E.evaluateSamples([smp(5), smp(2), smp(2), smp(2), smp(2)], w, opts, rules, [0, 1, 1, 1, 1]);
  check('NO-GO on the edge only: encroaching (near, fraction > 0), shown as <1%', edge.verdict === 'near' && edge.fraction > 0 && /<1%/.test(edge.message), `${edge.verdict} ${edge.message}`);
  const mid = E.evaluateSamples([smp(2), smp(2), smp(5), smp(5), smp(2), smp(2)], w, opts, rules, [0, 0, 1, 1, 1, 1]);
  check('NO-GO on half the interior: an area share of 50 % (in), edge samples not counted', mid.verdict === 'in' && Math.abs(mid.fraction - 0.5) < 1e-9, `${mid.verdict} ${mid.fraction}`);
  check('pctText: "<1" below half a percent, never 0 for something there', E.pctText(0.001) === '<1' && E.pctText(0.34) === '34');
}

// ── GroundGuide: weighted sampling ─────────────────────────────────────────────────────────────────────────────
{
  const sq = { kind: 'area', parts: [[[0, 0], [1000, 0], [1000, 1000], [0, 1000]]] };
  const { pts, weights } = SM.samplePointsWeighted(sq, 30, 400);
  const edgeN = weights.filter((x) => x === 0).length, inN = weights.filter((x) => x === 1).length;
  check('an area: edge samples weigh 0, the interior grid 1', edgeN > 0 && inN >= 4 && pts.length === weights.length, `${edgeN} edge, ${inN} interior`);
  const inside = pts.filter((p, i) => weights[i] === 1).every((p) => p[0] > 0 && p[0] < 1000 && p[1] > 0 && p[1] < 1000);
  check('...and the weighed ones are inside it', inside);
  const line = { kind: 'line', parts: [[[0, 0], [1000, 0]]] };
  const L = SM.samplePointsWeighted(line, 30, 400);
  check('a line: every sample weighs 1 (length shares)', L.weights.every((x) => x === 1));
  check('samplePoints still gives the same points', SM.samplePoints(sq, 30, 400).length === pts.length);
}

// ── PlanCoverage: the contract ──────────────────────────────────────────────────────────────────────────────────
{
  const pass = { name: 'X', st: 'pass', reason: 'fine' };
  const full = C.gateByCover(pass, { read: 10, of: 10, what: 'the axis' });
  check('fully read: the pass stands unchanged', full === pass);
  const g = C.gateByCover(pass, { read: 6, of: 10, what: 'the axis' });
  check('part read: a pass becomes not checked, saying how much was read', g.st === 'unchecked' && /60 % of the axis read/.test(g.reason) && !!g.detail?.fix?.length, g.reason);
  const robust = C.gateByCover(pass, { read: 6, of: 10, what: 'the SL' }, false);
  check('part read, but the rest could not change it: the pass stands, the share said', robust.st === 'pass' && /could not change it/.test(robust.reason));
  const fail = C.gateByCover({ name: 'X', st: 'fail', reason: 'NO-GO' }, { read: 6, of: 10, what: 'the axis' });
  check('a fail stands (the rest can only add to it), the share said', fail.st === 'fail' && /60 %/.test(fail.reason));
  const warn = C.gateByCover({ name: 'X', st: 'warn', reason: 'slow' }, { read: 9999, of: 10000, what: 'the axis' });
  check('a share just short of all is never rounded up to 100 %', warn.st === 'warn' && /99 %/.test(warn.reason), warn.reason);
  const scr = C.straightLineScreen({ name: 'Reserve reach', st: 'pass', reason: 'Res in 12 min, straight line' });
  check('a straight-line pass reads "Straight line" (not "Screen": an Army word for a security element), the route time named as not checked', scr.st === 'pass' && scr.word === 'Straight line' && /not timed here/.test(scr.reason));
  const w2 = C.straightLineScreen({ name: 'Reserve reach', st: 'warn', reason: 'late' });
  check('...a straight-line warn stands as it is (the route is only longer)', w2.word === undefined && w2.reason === 'late');
}

// ── DeploymentBuilder: the solver's reserve reach and the sparse plains read ──────────────────────────────────────
const doc = { plan: json('MS/Data/PlanDoctrine.json'), ocoka: json('MS/Data/OcokaDoctrine.json') };
const ctx = { doc, symbols: json('MS/Data/Symbols.json') };
const rec = (id) => json(`MS/Data/Deployments/Recipes/${id}.json`);
const brules = json('MS/Data/terrain-bundle/rules.json');
const goingOf = (p) => ({ nogo: new Set(brules.profiles[p]?.nogo ?? []), caution: new Set(brules.profiles[p]?.caution ?? []) });
function ground({ cls = () => 2, elev = () => 200, sight = () => 0.2 } = {}) {
  return {
    cls, elev, going: goingOf, label: (c) => brules.classes[String(c)]?.label ?? `Class ${c}`, sight: (ox, oy, e, tx, ty) => sight(tx, ty),
    avenues: (from) => [{ path: (() => { const p = []; for (let y = from.y; y >= -500; y -= 100) p.push({ x: 0, y }); return p; })(), lengthM: from.y, goPct: 100, minWidthM: 900, chokes: [] }],
    pending: () => false, dataLine: () => 'synthetic',
  };
}
{
  const r2 = rec('bn-def-two-up');
  const res = S.solveRecipe(r2, ctx, {});
  const rr = res.rows.find((r) => r.name === 'Reserve reach');
  check('Bn Def: the reserve\'s straight-line time in time reads "Straight line", not "Pass"', rr?.st === 'pass' && rr.word === 'Straight line', `${rr?.st} ${rr?.word}`);
  const f = { anchor: { x: 0, y: 0 }, bearing: 0, k: 1, pivot: res.items.find((i) => i.id === res.pivotId).pts[0] };
  const all = F.detectTerrain(ground(), f, res, r2, doc);
  check('plains read in full: source auto', all?.kind === 'plains' && all.source === 'auto', `${all?.kind} ${all?.source}`);
  // the class read only on a small patch round the pivot: the rest could be desert or an obstacle
  const patch = (x, y) => (Math.hypot(x - f.anchor.x, y - f.anchor.y) < 900 ? 2 : null);
  const sparse = F.detectTerrain(ground({ cls: patch }), f, res, r2, doc);
  check('plains on a sparse read: assumed (not "read from the terrain"), saying what was not read', sparse?.kind === 'plains' && sparse.source === 'assumed' && /not read/.test(sparse.why ?? ''), `${sparse?.source}: ${sparse?.why}`);
}

// ── DeploymentBuilder: an attack axis read in part does not pass ─────────────────────────────────────────────────
{
  const ra = rec('bn-attk-frontal');
  const inp = (g) => ({ recipe: ra, ctx, opts: {}, ground: g, anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
  const full = F.fitLayout(inp(ground()));
  const ag = full.res.rows.find((r) => r.name === 'Approach going');
  check('Bn Attk on open ground read in full: Approach going passes', ag?.st === 'pass', `${ag?.st}: ${ag?.reason}`);
  // no class data beyond 1 km ahead of the anchor (outside the terrain data)
  const half = F.fitLayout(inp(ground({ cls: (x, y) => (y > 1000 ? null : 2) })));
  const ah = half.res.rows.find((r) => r.name === 'Approach going');
  check('...with part of the axis outside the data: not checked, the share read said', ah && ah.st !== 'pass' && (ah.st !== 'unchecked' || /% of the axis read/.test(ah.reason)), `${ah?.st}: ${ah?.reason}`);
}

// ── Evidence (items 3 and 4): rows taken apart, Compare's rank reasons and What differs ───────────────────────────
const EV = await import('../../MS/Engines/DeploymentBuilder/PlanEvidence.ts');
{
  const r2 = rec('bn-def-two-up');
  const res = S.solveRecipe(r2, ctx, {});
  const rr = res.rows.find((r) => r.name === 'Reserve reach');
  const e = EV.evidenceOf(rr);
  check('Reserve reach taken apart: data, rules with refs, the straight line assumed, a ground check, a line on the map',
    e.split && e.data.length >= 2 && e.rule.length >= 3 && e.rule.every((x) => x.ref) && e.assumed.some((x) => /straight line/i.test(x)) && e.verify.length > 0 && e.at?.kind === 'line' && e.at.frame === 'plan',
    JSON.stringify({ d: e.data.length, r: e.rule.length, at: e.at?.kind }));
  check('...its foot rate cites the book (IBB p 18, basis D)', e.rule.some((x) => /IBB p 18/.test(x.ref ?? '') && x.b === 'D'), e.rule.map((x) => x.ref).join(' | '));
  const plain = EV.evidenceOf({ name: 'Gaps', st: 'warn', reason: 'widest gap 900 m', detail: { fix: ['close it'] } });
  check('a row not taken apart keeps its one line under Data, no rule made up, its fix kept', !plain.split && plain.data[0] === 'widest gap 900 m' && plain.rule.length === 0 && plain.fix[0] === 'close it');
  check('a pass shows no fix', EV.evidenceOf({ name: 'X', st: 'pass', reason: 'ok', detail: { fix: ['x'] } }).fix.length === 0);
  const txt = EV.evidenceLines(rr).join('\n');
  check('evidence as text: Data, Rule, Assumed, Check on Gr lines', /Data:/.test(txt) && /Rule:/.test(txt) && /Assumed:/.test(txt) && /Check on Gr:/.test(txt), txt.split('\n')[0]);
  const dr = EV.docRule(doc, 'fit.ground.nogoFailShare', 'X');
  check('docRule: a figure with no refs names its path and basis', dr.ref === 'PlanDoctrine fit.ground.nogoFailShare' && dr.b === 'M', `${dr.ref} ${dr.b}`);

  // the fit's rows: posn Ground with its outline, attack axis with its NO-GO stretch, coverage carried into the evidence
  const fitD = F.fitLayout({ recipe: r2, ctx, opts: {}, ground: ground(), anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
  const gch = Object.values(fitD.fit.slots).flat().find((c) => c.name === 'Ground');
  check('a posn\'s Ground check: 15 points, the shares, the NO-GO rules with their figures, its outline on the map',
    gch?.ev && /15 points/.test(gch.ev.data[0]) && gch.ev.rule.some((x) => /fit\.ground\.nogoFailShare/.test(x.ref ?? '')) && gch.ev.at?.kind === 'area', gch?.ev?.data?.[0]);
  for (const nm of ['Flanks', 'Fields of fire', 'Dominating Gr']) {
    const r = fitD.res.rows.find((x) => x.name === nm);
    check(`a fitted defence's ${nm}: data, rules with refs${nm === 'Flanks' ? ', the open flank on the map' : ''}`,
      r?.ev && r.ev.data.length > 0 && r.ev.rule.length > 0 && r.ev.rule.every((x) => x.ref) && (nm !== 'Flanks' || r.st === 'pass' || r.ev.at?.kind === 'area'), `${r?.st} ${JSON.stringify(r?.ev?.at?.label)}`);
  }
  const ra = rec('bn-attk-frontal');
  const marsh =Object.entries(brules.classes).find(([, v]) => /marsh/i.test(v.label ?? ''))?.[0];
  const footNo = new Set(brules.profiles.dismounted?.nogo ?? []);
  const noGoCls = marsh && footNo.has(Number(marsh)) ? Number(marsh) : [...footNo][0];
  const band = F.fitLayout({ recipe: ra, ctx, opts: {}, ground: ground({ cls: (x, y) => (y > 1200 && y < 1500 ? noGoCls : 2) }), anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
  const ag = band.res.rows.find((r) => r.name === 'Approach going');
  check('an axis across a NO-GO band: the row points at the stretch, not the whole axis', ag?.ev?.at && /NO-GO on the axis/.test(ag.ev.at.label ?? ''), `${ag?.st} ${ag?.ev?.at?.label}`);
  const half = F.fitLayout({ recipe: ra, ctx, opts: {}, ground: ground({ cls: (x, y) => (y > 1000 ? null : 2) }), anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
  const ah = half.res.rows.find((r) => r.name === 'Approach going');
  check('part of the axis not read: the evidence carries the share read and the coverage rule', ah?.ev?.cover && ah.ev.cover.read < ah.ev.cover.of && ah.ev.rule.some((x) => /coverage rule/.test(x.ref ?? '')), JSON.stringify(ah?.ev?.cover));

  // Compare: the rank's reasons follow rankFits' keys
  const L = (lay, fails, warns, score, rows = [], task = 'defence', ech = '16') => ({ recipe: { task, layout: lay, echelon: ech, family: 'f' }, fit: { fails, warns, score }, res: { rows } });
  const a = L('two-up', 0, 2, 80, [{ name: 'Depth', st: 'pass' }]), b = L('three-up', 0, 3, 85, [{ name: 'Depth', st: 'warn' }]), c = L('one-up', 1, 0, 90, [{ name: 'Ground', st: 'fail' }]);
  const rw = EV.rankWhy([a, b, c]);
  check('rank: fewer warns decides over a higher Fit index (the same fails)', /1 more warn or check not known to pass \(Depth\)/.test(rw[1].why), rw[1].why);
  check('rank: a fail more decides, naming the check', /1 fail more \(Ground\)/.test(rw[2].why), rw[2].why);
  check('rank: the first says what it leads on', /fewer/.test(rw[0].why) && rw[0].place === '1st' && rw[2].place === '3rd', rw[0].why);
  const coyTwo = L('two-up', 0, 2, 70, [], 'defence', '15'), coyThree = L('three-up', 0, 1, 80, [], 'defence', '15');
  check('rank: a Coy\'s three up after two up cites IC s74 para 11 p 391', /IC s74 para 11 p 391/.test(EV.belowWhy(coyTwo, coyThree)));
  const fl = L('left', 0, 3, 60, [], 'attack'), fr = L('frontal', 0, 0, 90, [], 'attack');
  check('rank: frontal after a feasible flank, said as the rule', /frontal ranks after a feasible flank/.test(EV.belowWhy(fl, fr)));
  const d = EV.differs([{ name: 'A', st: 'pass' }, { name: 'B', st: 'warn' }, { name: 'C', st: 'pass', word: 'Straight line' }], [{ name: 'A', st: 'pass' }, { name: 'B', st: 'fail' }, { name: 'C', st: 'pass' }, { name: 'D', st: 'warn' }]);
  check('What differs: only the checks the two disagree on (a Straight line is not a Pass; one side only counts)', d.map((x) => x.name).join(',') === 'B,C,D', d.map((x) => x.name).join(','));
  const ag2 = EV.fittedAgainst({ terrain: { kind: 'plains', source: 'assumed', why: 'east not read' }, enemy: { echelon: '16', type: 'mech', source: 'default' }, fit: { from: {}, fromAssumed: true, fromAssumedM: 3000, pending: false }, res: { rows: [{ st: 'unchecked' }] } },
    { terrain: (k) => k, echelon: (e) => e, enemyType: (t) => t });
  check('Fitted against: ground assumed with why, En Auto, threat assumed, checks not done', /assumed \(east not read\)/.test(ag2[0]) && /Auto/.test(ag2[1]) && /En start 3 km in front of Own FDL \(your figure: no En marked\)/.test(ag2[2]) && /1 check not done/.test(ag2[3]), ag2.join(' | '));
}

// ── Auto's ranking and the layout chips (review of 4 Dec 2026, items 1, 2, 4 and 5) ───────────────────────────────
{
  const L = (lay, fit, task = 'defence', rows = []) => ({ recipe: { task, layout: lay, echelon: '16', family: 'f' }, fit: { score: 70, ...fit }, res: { rows } });
  // item 2: a check not done never ranks a layout above a known warn
  const known = L('known', { fails: 0, warns: 1, unchecked: 0, score: 60 }, 'defence', [{ name: 'Gaps', st: 'warn' }]);
  const unknown = L('unknown', { fails: 0, warns: 0, unchecked: 1, score: 90 }, 'defence', [{ name: 'Dominating Gr', st: 'unchecked' }]);
  check('Auto: a layout with a known warn ranks before one with a check not done in its place (whatever the Fit index)', F.rankFits([unknown, known])[0] === known);
  const twoWarns = L('two', { fails: 0, warns: 2, unchecked: 0, score: 95 });
  check('...but one check not done still ranks before two known warns', F.rankFits([twoWarns, unknown])[0] === unknown);
  const screened = L('scr', { fails: 0, warns: 0, unchecked: 0, screens: 1, score: 99 }, 'defence', [{ name: 'Reserve reach', st: 'pass', word: 'Straight line' }]);
  const clean = L('clean', { fails: 0, warns: 0, unchecked: 0, screens: 0, score: 80 });
  check('...a straight-line screen counts as not known: every check passed ranks first', F.rankFits([screened, clean])[0] === clean);
  check('...the rank says why: a known warn before a check not done', /a known warn ranks before a check not done/.test(EV.belowWhy(known, unknown)), EV.belowWhy(known, unknown));
  check('...and the counts show the checks not done', /1 not checked/.test(EV.rankWhy([known, unknown])[1].counts), EV.rankWhy([known, unknown])[1].counts);
  // item 3: an attack keeps its own rule (fewest fails, flank before frontal, then the factors)
  const flank = L('left-flank', { fails: 0, warns: 4, unchecked: 2, score: 55 }, 'attack'), front = L('frontal', { fails: 0, warns: 0, unchecked: 0, score: 90 }, 'attack');
  check('Attack: a feasible flank before frontal whatever its warns and checks not done (the user\'s rule)', F.rankFits([front, flank])[0] === flank);
  check('...said of the pick: a feasible flank', /a feasible flank/.test(EV.aheadWhy(flank, front)), EV.aheadWhy(flank, front));
  // item 5: a screen is half in the Fit index and counted apart; no Reserve reach row is never a reserve in time
  check('Fit index: a straight-line screen scores 1/2, a pass 1, a missing row 1/2', F.checkValue({ st: 'pass', word: 'Straight line' }) === 0.5 && F.checkValue({ st: 'pass' }) === 1 && F.checkValue(undefined) === 0.5);
  const t = F.tallyChecks([{ st: 'pass' }, { st: 'pass', word: 'Straight line' }, { st: 'unchecked' }, { st: 'warn' }, { st: 'fail' }]);
  check('tallyChecks: fails, warns, checks not done and screens counted apart', t.fails === 1 && t.warns === 1 && t.unchecked === 1 && t.screens === 1 && F.openOf(t) === 2, JSON.stringify(t));
  // the real fit carries the counts the chips use (item 1: grey, not green, with checks not done)
  const fd = F.fitLayout({ recipe: rec('bn-def-two-up'), ctx, opts: {}, ground: ground(), anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
  check('a fitted Bn Def counts its straight-line screen (Reserve reach) for the chips and the rank', fd.fit.screens >= 1 && typeof fd.fit.unchecked === 'number', `screens ${fd.fit.screens}, unchecked ${fd.fit.unchecked}`);
  // item 4: the attack's approach read in part is never wholly hidden
  const ra = rec('bn-attk-frontal');
  const at = (g) => F.fitLayout({ recipe: ra, ctx, opts: {}, ground: g, anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } }).fit.attack?.factors.find((x) => x.key === 'approachHidden');
  const fullH = at(ground()), partH = at(ground({ sight: (x, y) => (Math.abs(x) < 1 && y > 3100 ? null : 0.2) }));
  check('Attack: Approach hidden read in full: 100 % hidden', fullH?.v === 1, fullH?.reason);
  check('...a third of the route not read: the rest taken as seen, the share read said (was 100 % on the part read)', partH && partH.v < 0.9 && /taken as seen/.test(partH.reason), partH?.reason);
}

console.log(`\n${n - fails} of ${n} checks passed`);
process.exit(fails ? 1 : 0);
