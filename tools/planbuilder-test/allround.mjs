// allround.mjs -- the all round layout judged against the front (5 Dec 2026): a Bn laid all round fits where its flanks
// are open with no friendly troops near or the En may come from more than one side (IBB S54 para 8 b p 289); with a clear
// front it divides the Bn's firepower (para 8 d), so Auto lays two or three up. The desert lays three up first (OOW1 s27
// para 13 a p 82, IBB S59 para 7 c p 327; DW p 27's concentric circles are each strong point's, not a Bn ring), the
// mountains prepare every vulnerable direction and occupy by the direction of attack (MW s12 para 7 p 151). The extended
// layout (IBB Annex U App 7) is held to its own frontage row; a layout on an AT ditch the data cannot show ranks last.
//   node tools/planbuilder-test/allround.mjs          (add --quiet to print only failures and the summary)
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

register('../movement-test/hooks.mjs', import.meta.url);
const F = await import('../../MS/Engines/DeploymentBuilder/PlanFit.ts');
const C = await import('../../MS/Engines/DeploymentBuilder/PlanContext.ts');
const EV = await import('../../MS/Engines/DeploymentBuilder/PlanEvidence.ts');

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
const doc = { plan: json('MS/Data/PlanDoctrine.json'), ocoka: json('MS/Data/OcokaDoctrine.json') };
const ctx = { doc, symbols: json('MS/Data/Symbols.json') };
const rec = (id) => json(`MS/Data/Deployments/Recipes/${id}.json`);
const rules = json('MS/Data/terrain-bundle/rules.json');
const goingOf = (p) => ({ nogo: new Set(rules.profiles[p].nogo), caution: new Set(rules.profiles[p].caution ?? []) });
const idx = json('MS/Data/Deployments/Recipes/index.json');
const row = (rows, name) => rows.find((r) => r.name === name);

// synthetic ground: the plains (class 2), the desert (class 13), mountains (a rolling 30 m elevation); the approaches
// given as world paths (the plan at 0,0 facing north, the En 8 km ahead)
const ahead = () => { const path = []; for (let y = 8000; y >= 0; y -= 200) path.push({ x: 0, y }); return path; };
const fromRt = () => { const path = []; for (let x = 8000; x >= 0; x -= 200) path.push({ x, y: 0 }); return path; };
const ground = (kind, paths = [ahead()]) => ({
  cls: () => (kind === 'desert' ? 13 : 2),
  elev: (x, y) => (kind === 'mountain' ? 1500 + 300 * Math.sin(x / 1500) * Math.cos(y / 1700) : 200),
  going: goingOf, label: (c) => rules.classes[String(c)]?.label ?? `Class ${c}`,
  sight: () => 0.9, pending: () => false, dataLine: () => 'synthetic',
  avenues: () => paths.map((p) => ({ path: p, lengthM: 8000, goPct: 90, minWidthM: 900, chokes: [] })),
});
const fit = (id, kind, paths) => {
  const r = rec(id);
  return F.fitLayout({ recipe: r, ctx, opts: { alternates: 'visible' }, ground: ground(kind, paths), anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 }, enemy: C.defaultEnemy(doc, r.echelon, kind), terrain: kind });
};
// Auto as the tab ranks (PlanBuildTab._fitAll): the ground's first layout breaks ties, rankFits orders. The canal layouts
// are left out here: without the Movement Guide's water reader their Canal row is not added (in the tab it fails where no
// canal is read, PlanCrossing.canalPrep)
const autoOrder = (kind, paths) => {
  const fam = idx.families.find((f) => f.id === 'bn-def').recipes.filter((id) => !id.startsWith('bn3') && !/canal/.test(id));
  const out = fam.map((id) => fit(id, kind, paths)).filter(Boolean);
  const first = C.firstLayout(doc, kind);
  out.sort((a, b) => Number(b.recipe.layout === first) - Number(a.recipe.layout === first));
  return F.rankFits(out);
};

// ── the doctrine ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const d = doc.plan.terrain.kinds.desert, m = doc.plan.terrain.kinds.mountain;
  check('desert firstLayout three up (OOW1 p 82, IBB p 327), mountains three up (MW p 151); no ground lays a Bn all round first', d.firstLayout === 'three-up' && m.firstLayout === 'three-up' && Object.values(doc.plan.terrain.kinds).every((k) => k.firstLayout !== 'all-round'), `${d.firstLayout} / ${m.firstLayout}`);
  const a = doc.plan.fit.allRound;
  const ok = (r) => r.checked?.status === 'ok';
  check('fit.allRound: D with IBB p 289 (twice), OOW1 p 82 and MW p 151 found on their pages; flankDeg / entryM / frontWrapM are M with src', a?.basis === 'D' && a.refs.length === 4 && a.refs.every(ok) && [['IBB', '289'], ['OOW1', '82'], ['MW', '151']].every(([b, p]) => a.refs.some((r) => r.book === b && r.page === p)) && ['flankDeg', 'entryM', 'frontWrapM'].every((k) => a[k]?.basis === 'M' && a[k].src && Number.isFinite(a[k].value)), a?.refs?.map((r) => `${r.book} ${r.page} ${r.checked?.status}`).join(', '));
  const hints = doc.plan.layoutHints.rows;
  check('layoutHints: all round only where the flanks are open or the En comes from more than one side (IBB S54 para 8 b), never for the desert as such', hints.some((h) => h.first === 'all-round' && /flanks open/i.test(h.when) && /para 8 b p 289/.test(h.src)) && !hints.some((h) => h.first === 'all-round' && /desert/i.test(h.when)) && hints.some((h) => h.first === 'three-up' && /desert or mountains/i.test(h.when)));
}

// ── entryOffDeg: where an approach comes in ──────────────────────────────────────────────────────────────────────────
{
  const mid = { x: 0, y: 0 };
  const line = (x0, y0) => { const p = []; for (let i = 0; i <= 40; i++) p.push({ x: x0 * (1 - i / 40), y: y0 * (1 - i / 40) }); return p; };
  check('entryOffDeg: from straight ahead 0°, from the Rt +90°, from the Lt -90°, from the rear 180°', F.entryOffDeg(line(0, 6000), mid, 1500) === 0 && F.entryOffDeg(line(6000, 0), mid, 1500) === 90 && F.entryOffDeg(line(-6000, 0), mid, 1500) === -90 && Math.abs(F.entryOffDeg(line(0, -6000), mid, 1500)) === 180);
  check('entryOffDeg: a path that never reaches 1500 m out reads null', F.entryOffDeg(line(500, 500), mid, 1500) === null);
}

// ── allRoundRow ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const base = { flankDeg: 60, entryM: 1500, doc };
  const front = F.allRoundRow({ ...base, entries: [{ id: 'A1', offDeg: 10 }, { id: 'A2', offDeg: -25 }], frontSides: null, kind: 'plains' });
  check('every approach from the front: warn, the firepower divided (IBB S54 para 8 d, g p 289), two or three up (IBB p 277; OOW1 p 82)', front.st === 'warn' && /divides the Bn's firepower/.test(front.reason) && /para 8 d, g p 289/.test(front.reason) && /OOW1 s27 para 15 p 82/.test(front.reason) && front.detail?.fix?.length >= 2, front.reason);
  const flank = F.allRoundRow({ ...base, entries: [{ id: 'A1', offDeg: 5 }, { id: 'A2', offDeg: 85 }], frontSides: null, kind: 'plains' });
  check('an approach 85° off the front: pass, the En may come from more than one side (IBB S54 para 8 b p 289)', flank.st === 'pass' && /more than one side/.test(flank.reason) && /para 8 b, f p 289/.test(flank.reason), flank.reason);
  const wrap = F.allRoundRow({ ...base, entries: [{ id: 'A1', offDeg: 0 }], frontSides: ['Rt'], kind: 'plains' });
  check('a marked En front level with the plan on the Rt: pass', wrap.st === 'pass', wrap.reason);
  const none = F.allRoundRow({ ...base, entries: null, frontSides: null, kind: 'plains' });
  check('no approach read: not checked, never a pass', none.st === 'unchecked', none.reason);
  const des = F.allRoundRow({ ...base, entries: [{ id: 'A1', offDeg: 0 }], frontSides: null, kind: 'desert' });
  check('desert, clear front: warn naming DW p 22 (a front of localities) and p 27 (concentric circles inside each locality), three up on the extended frontage', des.st === 'warn' && /DW s7 para 4 b \(1\) p 22/.test(des.reason) && /p 27/.test(des.reason) && /three up/.test(des.reason), des.reason);
  const mtn = F.allRoundRow({ ...base, entries: [{ id: 'A1', offDeg: 0 }], frontSides: null, kind: 'mountain' });
  check('mountains, clear front: warn naming MW s12 para 7 p 151 (occupied by the direction of attack) and the tiers of p 152', mtn.st === 'warn' && /MW s12 para 7 p 151/.test(mtn.reason) && /p 152/.test(mtn.reason), mtn.reason);
  check('every outcome carries evidence: the entry angles as data, IBB S54 and fit.allRound.flankDeg as rules', [front, flank, none].every((c) => c.ev?.data?.length >= 2 && c.ev.rule.some((r) => /IBB S54/.test(r.ref)) && c.ev.rule.some((r) => r.b === 'M')));
}

// ── Auto on a clear front: never all round ───────────────────────────────────────────────────────────────────────────
for (const kind of ['plains', 'desert', 'mountain']) {
  const ranked = autoOrder(kind);
  const lay = ranked.map((x) => x.recipe.layout);
  const ar = ranked.find((x) => x.recipe.layout === 'all-round');
  check(`${kind}, every approach from the front: Auto does not lay the Bn all round; its All round row warns`, lay[0] !== 'all-round' && row(ar.res.rows, 'All round')?.st === 'warn', lay.join(' > '));
  const tail = lay.slice(-2).sort().join(',');
  check(`${kind}: the AT ditch (no ditch in the data, its AT ditch row not checked) and all round (clear front) rank after every layout that faces the front`, tail === 'all-round,ditch' && row(ranked.find((x) => x.recipe.layout === 'ditch').res.rows, 'AT ditch')?.st === 'unchecked', lay.join(' > '));
}
{
  const des = autoOrder('desert').map((x) => x.recipe.layout);
  check('desert, a clear front: Auto lays three up (the desert\'s first layout breaks the tie with two up)', des[0] === 'three-up', des.join(' > '));
  const pl = autoOrder('plains').map((x) => x.recipe.layout);
  check('plains, one approach ahead: Auto lays two up (the approach in one forward posn\'s sector)', pl[0] === 'two-up', pl.join(' > '));
}

// ── an approach from a flank: the all round layout fits ──────────────────────────────────────────────────────────────
{
  const f = fit('bn-def-all-round', 'plains', [ahead(), fromRt()]);
  const r = row(f.res.rows, 'All round');
  check('an approach in from the Rt flank: the All round row passes', r?.st === 'pass' && /more than one side/.test(r.reason), r?.reason);
  const f2 = fit('bn-def-two-up', 'plains', [ahead(), fromRt()]);
  check('the All round row is the all round layout\'s only (two up carries none)', !row(f2.res.rows, 'All round'));
}

// ── the extended layout on its own row (IBB Annex U App 7) ───────────────────────────────────────────────────────────
{
  const des = row(fit('bn-def-extended', 'desert').res.rows, 'Frontage');
  check('extended layout in the desert: Frontage passes on App 7\'s row (two Coys and three Pls up), not App 6\'s two up 4,500 m', des?.st === 'pass' && /extended frontages, two companies and three platoons up/i.test(`${des.limitSrc ?? ''} ${des.reason}`), `${des?.st} ${des?.reason}`);
  const mtn = row(fit('bn-def-extended', 'mountain').res.rows, 'Frontage');
  check('extended layout in the mountains: Frontage passes on App 7\'s row', mtn?.st === 'pass', `${mtn?.st} ${mtn?.reason}`);
  const pl = row(fit('bn-def-extended', 'plains').res.rows, 'Frontage');
  check('extended layout in the plains: Frontage warns (IBB S59: an extended frontage there is the exception)', pl?.st === 'warn', `${pl?.st} ${pl?.reason}`);
}

// ── the desert Flanks row: OOW1 s22, each locality all round ─────────────────────────────────────────────────────────
{
  const fl = row(fit('bn-def-three-up', 'desert').res.rows, 'Flanks');
  check('desert Flanks: no secure flanks, the tank threat from any direction, the rear too (OOW1 s22 paras 2-3 pp 68-69); each locality all round (DW s7 para 11 a p 27)', /OOW1 s22 paras 2-3 pp 68-69/.test(fl?.reason ?? '') && /each locality ready for all round defence/.test(fl.reason) && /DW s7 para 11 a p 27/.test(fl.reason), fl?.reason);
}

// ── rankFits: a layout on an unread obstacle goes last, whatever its counts ──────────────────────────────────────────
{
  const mk = (layout, warns) => ({ recipe: { task: 'defence', layout, echelon: '16' }, fit: { fails: 0, warns, unchecked: 0, screens: 0, score: 90 } });
  const r = F.rankFits([mk('ditch', 0), mk('two-up', 3), mk('three-up', 2)]).map((x) => x.recipe.layout);
  check('rankFits: the ditch layout with fewer warns still goes after two up and three up', r.join(',') === 'three-up,two-up,ditch', r.join(','));
  const alone = F.rankFits([mk('ditch', 1)]).map((x) => x.recipe.layout);
  check('rankFits: a ditch layout alone is still ranked (the hand-chosen case)', alone.join(',') === 'ditch');
  const withRow = (x, name, st) => ({ ...x, res: { frontageM: 0, rows: [{ name, st, reason: '' }] } });
  const ar = (st, fails = 0) => withRow({ ...mk('all-round', 0), fit: { fails, warns: 0, unchecked: 0, screens: 0, score: 95 } }, 'All round', st);
  const r2 = F.rankFits([ar('warn'), { ...mk('two-up', 2), fit: { fails: 2, warns: 2, unchecked: 0, screens: 0, score: 80 } }]).map((x) => x.recipe.layout);
  check('rankFits: all round on a clear front (All round warns) goes after two up even with fewer fails (it skips checks the others carry)', r2.join(',') === 'two-up,all-round', r2.join(','));
  const r3 = F.rankFits([ar('unchecked'), mk('two-up', 3)]).map((x) => x.recipe.layout);
  check('rankFits: all round with no approach read (All round not checked) also goes after', r3.join(',') === 'two-up,all-round', r3.join(','));
  const r4 = F.rankFits([ar('pass'), mk('two-up', 3)]).map((x) => x.recipe.layout);
  check('rankFits: all round where the En may come from more than one side (All round passes) ranks on its counts, first here', r4.join(',') === 'all-round,two-up', r4.join(','));
  const canal = (st) => withRow(mk('canal', 0), 'Canal', st);
  const r5 = F.rankFits([canal('fail'), { ...mk('three-up', 1), fit: { fails: 3, warns: 1, unchecked: 0, screens: 0, score: 70 } }]).map((x) => x.recipe.layout);
  const r6 = F.rankFits([canal('pass'), mk('three-up', 1)]).map((x) => x.recipe.layout);
  check('rankFits: a canal layout whose Canal row fails goes after the others whatever its counts; on a canal it ranks on its counts', r5.join(',') === 'three-up,canal' && r6.join(',') === 'canal,three-up', `${r5} / ${r6}`);
  const whyAr = EV.rankWhy(F.rankFits([ar('warn'), mk('two-up', 3)]));
  check('Compare\'s Rank row says why all round is below: the approaches do not show the En from more than one side (IBB S54 para 8 b p 289)', /more than one side/.test(whyAr[1].why) && /IBB S54 para 8 b p 289/.test(whyAr[1].why), whyAr[1].why);
  const why = EV.rankWhy(F.rankFits([mk('ditch', 0), mk('two-up', 3)]));
  check('Compare\'s Rank row (PlanEvidence.rankWhy) says why the ditch layout is last: the ditch is not in the data', /AT ditch the terrain data cannot show/.test(why[1].why) && /AT ditch/.test(why[0].why), why.map((w) => w.why).join(' | '));
  check('unreadObstacle: a defence on a ditch only; offItsGround names ditch / canal / all-round, never an attack', F.unreadObstacle({ task: 'defence', layout: 'ditch' }) && !F.unreadObstacle({ task: 'defence', layout: 'canal' }) && !F.unreadObstacle({ task: 'attack', layout: 'ditch' }) && F.offItsGround({ task: 'defence', layout: 'canal' }, [{ name: 'Canal', st: 'fail' }]) === 'canal' && F.offItsGround({ task: 'defence', layout: 'all-round' }, [{ name: 'All round', st: 'warn' }]) === 'all-round' && F.offItsGround({ task: 'attack', layout: 'frontal' }, [{ name: 'All round', st: 'warn' }]) === null);
}

// ── checks not done never rank a layout above one that was read and failed, in any family (the user, 5 Dec 2026) ─────
{
  const COV = await import('../../MS/Engines/DeploymentBuilder/PlanCoverage.ts');
  const lay = (layout, task, rows, slots = []) => {
    const all = [...rows, ...slots.flatMap((s) => s.checks)];
    const n = (st) => all.filter((c) => c.st === st).length;
    return { recipe: { task, layout, echelon: '16', family: 'f' }, res: { frontageM: 0, rows: rows.map((r) => ({ reason: '', ...r })), slots }, fit: { fails: n('fail'), warns: n('warn'), unchecked: n('unchecked'), screens: 0, score: 80 } };
  };
  // the Poonch case: lateral could not read the approaches (no Moves in time to fail), ridge read them and failed
  const lateral = lay('lateral', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Approaches covered', st: 'unchecked' }, { name: 'Moves in time', st: 'unchecked' }, { name: 'En FUP', st: 'unchecked' }, { name: 'Rear area', st: 'unchecked' }]);
  const ridge = lay('ridge', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Approaches covered', st: 'pass' }, { name: 'Moves in time', st: 'fail' }, { name: 'En FUP', st: 'warn' }, { name: 'Rear area', st: 'unchecked' }]);
  const pf = COV.possibleFails([lateral, ridge]);
  check('possibleFails: a check unread here that another layout failed at the spot (Moves in time); not one the other passed or warned, nor a gap common to both (Rear area)', pf[0].join(',') === 'Moves in time' && pf[1].length === 0, JSON.stringify(pf));
  const r = F.rankFits([lateral, ridge]).map((x) => x.recipe.layout);
  check('rankFits: level on fails and possible fails (2 each), the fewer known fails first: lateral (1 known) before ridge (2 known)', r.join(',') === 'lateral,ridge', r.join(','));
  const lateral2 = lay('lateral', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Approaches covered', st: 'unchecked' }, { name: 'Moves in time', st: 'unchecked' }, { name: 'Approach responsibility', st: 'unchecked' }]);
  const ridge2 = lay('ridge', 'defence', [{ name: 'Fields of fire', st: 'pass' }, { name: 'Approaches covered', st: 'fail' }, { name: 'Moves in time', st: 'fail' }, { name: 'Approach responsibility', st: 'pass' }]);
  const r2 = F.rankFits([lateral2, ridge2]).map((x) => x.recipe.layout);
  check('rankFits: 1 known fail + 2 possible (3) ranks after 2 known fails (2): the unread checks the other failed are not a free pass', r2.join(',') === 'ridge,lateral', r2.join(','));
  const w = EV.rankWhy(F.rankFits([lateral2, ridge2]));
  check('Compare\'s Rank row names the possible fails and why they count', /possible/.test(w[1].counts) && /Approaches covered, Moves in time/.test(w[1].why) && /another layout failed here counts as a possible fail/.test(w[1].why), `${w[1].counts} | ${w[1].why}`);
  check('the dock\'s line (aheadWhy with Auto\'s list) says the same', /the next's possible fails: Approaches covered, Moves in time/.test(EV.aheadWhy(ridge2, lateral2, [ridge2, lateral2])), EV.aheadWhy(ridge2, lateral2, [ridge2, lateral2]));
  // posn checks count once by name; a name the layout already fails somewhere is not counted again
  const a = lay('a', 'defence', [], [{ role: 'fwdL', checks: [{ name: 'Fd of fire', st: 'unchecked' }] }, { role: 'fwdR', checks: [{ name: 'Fd of fire', st: 'unchecked' }] }]);
  const b = lay('b', 'defence', [], [{ role: 'fwdL', checks: [{ name: 'Fd of fire', st: 'fail' }] }]);
  const c = lay('c', 'defence', [], [{ role: 'fwdL', checks: [{ name: 'Fd of fire', st: 'fail' }] }, { role: 'fwdR', checks: [{ name: 'Fd of fire', st: 'unchecked' }] }]);
  const pf2 = COV.possibleFails([a, b, c]);
  check('possibleFails: a posn check unread on two posns counts once; one already failed on another posn is not counted again', pf2[0].length === 1 && pf2[2].length === 0, JSON.stringify(pf2));
  // weighed (the Poonch, 5 Dec 2026): ridge fails Moves in time twice (the plan's row and the reserve's own); lateral's one
  // unread row stands for both, so they are level on fails and possible fails, and the reason names the known fails
  {
    const latW = lay('lateral', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Gaps', st: 'fail' }, { name: 'Approaches covered', st: 'unchecked' }, { name: 'Moves in time', st: 'unchecked' }]);
    const rdgW = lay('ridge', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Gaps', st: 'fail' }, { name: 'Approaches covered', st: 'pass' }, { name: 'Moves in time', st: 'fail' }], [{ role: 'res', checks: [{ name: 'Moves in time', st: 'fail' }] }]);
    const pnW = lay('penetrant', 'defence', [{ name: 'Fields of fire', st: 'fail' }, { name: 'Gaps', st: 'pass' }, { name: 'Approaches covered', st: 'pass' }, { name: 'Moves in time', st: 'fail' }]);
    const wts = COV.possibleFailWeights([latW, rdgW]);
    check('possibleFailWeights: an unread name stands for as many fails as the layout that failed it (row + reserve = 2)', wts[0].get('Moves in time') === 2 && wts[1].size === 0, JSON.stringify(wts.map((m) => [...m])));
    const wts3 = COV.possibleFailWeights([latW, rdgW, pnW]);
    check('...as the layout that failed it least often (penetrant once): 1', wts3[0].get('Moves in time') === 1, JSON.stringify([...wts3[0]]));
    const wl = EV.rankWhy([latW, rdgW]);
    check('the Rank row counts the weight: "2 fails (+2 possible)"', /^2 fails \(\+2 possible\)/.test(wl[0].counts), wl[0].counts);
    check('level on fails and possible fails: the known ones decide and are named (Moves in time)', /^level with the next on fails and possible fails, 2 fewer of them known \(Moves in time\)/.test(EV.aheadWhy(latW, rdgW, [latW, rdgW])) && /^as many fails and possible fails, 2 more of them known \(Moves in time\)/.test(EV.belowWhy(latW, rdgW, [latW, rdgW])), `${EV.aheadWhy(latW, rdgW, [latW, rdgW])} | ${EV.belowWhy(latW, rdgW, [latW, rdgW])}`);
  }
  // attacks too: a flank whose unread check the frontal failed is no longer a free "feasible flank"
  const flank = lay('right-flank', 'attack', [{ name: 'Approach hidden', st: 'unchecked' }, { name: 'FUP', st: 'pass' }]);
  const frontal = lay('frontal', 'attack', [{ name: 'Approach hidden', st: 'fail' }, { name: 'FUP', st: 'pass' }]);
  const r3 = F.rankFits([frontal, flank]).map((x) => x.recipe.layout);
  check('attack: level on fails and possible fails, the flank (no known fail) still before frontal', r3.join(',') === 'right-flank,frontal', r3.join(','));
  const frontal0 = lay('frontal', 'attack', [{ name: 'Approach hidden', st: 'pass' }, { name: 'FUP', st: 'fail' }]);
  const flank1 = lay('right-flank', 'attack', [{ name: 'Approach hidden', st: 'unchecked' }, { name: 'FUP', st: 'unchecked' }]);
  const r4 = F.rankFits([flank1, frontal0]).map((x) => x.recipe.layout);
  check('attack: a flank whose unread FUP the frontal failed has a possible fail: level, the known fail ranks after (flank first)', r4.join(',') === 'right-flank,frontal', r4.join(','));
}

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
