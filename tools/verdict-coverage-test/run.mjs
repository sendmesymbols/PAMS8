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
  check('a straight-line pass reads "Screen", the route time named as not checked', scr.st === 'pass' && scr.word === 'Screen' && /not timed here/.test(scr.reason));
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
  check('Bn Def: the reserve\'s straight-line time in time reads "Screen", not "Pass"', rr?.st === 'pass' && rr.word === 'Screen', `${rr?.st} ${rr?.word}`);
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

console.log(`\n${n - fails} of ${n} checks passed`);
process.exit(fails ? 1 : 0);
