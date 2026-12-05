// whatif.mjs -- checks the Build tab's what-if and trigger table (MS/Engines/DeploymentBuilder/PlanWhatIf.ts).
//   node tools/planbuilder-test/whatif.mjs          (add --quiet to print only failures and the summary)
// Synthetic ground round 0,0 (a metre is a metre), the plan facing north, the enemy 8 km out: moves to the alternates,
// to a supplementary posn facing a secondary approach and to the C Pen posn astride the main one, with times on foot
// at the IPB rates against the enemy's lead tanks (the IPB rates to his FUP, then his assault pace: IC s114 p 684); a
// canal across a route forces a detour; a lake under an alternate fails it; Copy as Text carries the trigger table.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

register('../movement-test/hooks.mjs', import.meta.url);
const S = await import('../../MS/Engines/DeploymentBuilder/PlanSolve.ts');
const F = await import('../../MS/Engines/DeploymentBuilder/PlanFit.ts');
const W = await import('../../MS/Engines/DeploymentBuilder/PlanWhatIf.ts');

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
const rules = json('MS/Data/terrain-bundle/rules.json');
const goingOf = (p) => ({ nogo: new Set(rules.profiles[p].nogo), caution: new Set(rules.profiles[p].caution ?? []) });
const r2 = json('MS/Data/Deployments/Recipes/bn-def-two-up.json');

function ground({ canalY = null, lakes = [], avenues = [0, 3600], from = 8000 } = {}) {
  const inRect = (r, x, y) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
  const cls = (x, y) => (lakes.some((r) => inRect(r, x, y)) ? 4 : canalY !== null && Math.abs(y - canalY) < 30 ? 20 : 2);
  return {
    cls, elev: () => 200, going: goingOf, label: (c) => rules.classes[String(c)].label, sight: () => 0.2,
    avenues: () => avenues.map((ax, i) => {
      const path = []; for (let y = from; y >= -500; y -= 100) path.push({ x: i === 0 ? ax : ax - (ax * Math.max(0, 2000 - y)) / 2500, y });
      return { path, lengthM: from, goPct: 100, minWidthM: 900, chokes: [] };
    }),
    pending: () => false, dataLine: () => 'synthetic',
  };
}
// a test doctrine with the C Pen posn decided 0.5-0.75 h after the En H (IBB p 310: 1.5-2 h), so the C Pen move is late
const docTight = { ...doc, plan: { ...doc.plan, cpen: { ...doc.plan.cpen, decisionH: { ...doc.plan.cpen.decisionH, value: [0.5, 0.75] } } } };
const ctxTight = { ...ctx, doc: docTight };
const inp = (g, opts = { alternates: 'visible' }, c = ctx) => ({ recipe: r2, ctx: c, opts, ground: g, anchor: { x: 0, y: 0 }, bearing: 0, threat: { x: 0, y: 8000 } });
const run = (g, opts, c = ctx) => { const i = inp(g, opts, c); const fl = F.fitLayout(i); return W.withMoves(fl, i); };
// the En type set (as the Enemy step sets it)
const runEn = (g, enemy) => { const i = { ...inp(g), enemy }; return W.withMoves(F.fitLayout(i), i); };
const INF = { echelon: '15', type: 'inf', source: 'user' };
// the En infantry assault pace from the En FUP (IC s114 p 684; PlanDoctrine moves.enemyAssaultMinPer100m)
const bookPace = Number(doc.plan.moves?.enemyAssaultMinPer100m?.value ?? 2);

// open ground
const a = run(ground());
const t = (id) => a.whatIf.triggers.find((x) => x.id === id);
check('a trigger for each shelled forward posn', !!t('shell-fwdL') && !!t('shell-fwdR'));
const sh = t('shell-fwdL');
const want = Math.round(((sh.route.lengthM / 1000) / 4) * 60 * 1.5 + 5);
check('shelled move: on foot at 4 km/h (IPB p 18), half as long again under fire, + 5 min', Math.abs(sh.min - want) <= 1, `${sh.min} min for ${Math.round(sh.route.lengthM)} m`);
// the FDL's world y (the plan's pivot is not its origin): the En way to it is measured from there
const fyA = Math.max(...a.raw.slots.filter((s) => r2.slots.find((x) => x.role === s.role)?.kind === 'fwd').map((s) => s.centre.y + s.hM / 2));
const yFdlA = F.toWorld(a.frame, { x: 0, y: fyA }).y;
{
  // En mech from 8 km out: 24 km/h (IPB p 18) all the way: no assault pace for a mounted attack is printed (the user,
  // 23 Nov 2026: the IC s114 p 684 pace for En infantry only)
  const exp = ((8000 - yFdlA) / 1000 / 24) * 60;
  check('the En lead tanks to the FDL: 24 km/h (IPB p 18) all the way (no mounted assault pace printed)', Math.abs(a.whatIf.enemyToFdlMin - exp) <= 2, `${a.whatIf.enemyToFdlMin} min, ${Math.round(exp)} wanted over ${Math.round(8000 - yFdlA)} m`);
}
check('a supplementary posn faces the secondary approach', a.whatIf.sups.length === 1 && a.whatIf.sups[0].apch === 'A2', JSON.stringify(a.whatIf.sups.map((s) => s.label + ' ' + s.apch)));
check('the reserve moves to it', t('sup-A2')?.who === 'D Coy' && t('sup-A2')?.to === 'Sup 1');
check('a C Pen posn astride the main approach behind the FDL', !!a.whatIf.cpen && t('cpen-main')?.who === 'D Coy', JSON.stringify(a.whatIf.cpen));
check('Sup and C Pen posns are in the plan, planned (dashed)', a.raw.items.some((i) => i.role === 'sup' && i.planned) && a.raw.items.some((i) => i.role === 'cpenPosn' && i.planned && i.key === '25151201'));
check('a "Moves in time" row joins the checks', a.res.rows.some((r) => r.name === 'Moves in time'));
check('hidden routes: low sight gives a high covered share', sh.route.coveredPct >= 70, String(sh.route.coveredPct));
const none = run(ground(), { alternates: 'none' });
check('alternates none: no Sup or C Pen posn created (the trigger table still says who would move)', !none.raw.items.some((i) => i.planned) && none.whatIf.triggers.length > 0);

// a canal across the reserve's route to the Sup posn: the route goes round it, or reports no route
// in world metres: the frame pivot sits off the anchor, so plan metres are not world metres
const resW = F.toWorld(a.frame, a.raw.slots.find((s) => s.role === 'res').centre), supW = F.toWorld(a.frame, a.whatIf.sups[0].centre);
const dY = resW.y, supY = supW.y;
const midY = (resW.y + supW.y) / 2;
const c = run(ground({ canalY: midY, lakes: [] }));
const cs = c.whatIf.triggers.find((x) => x.id === 'sup-A2');
check('a canal across the route: no way round within 1.5 km is reported, not drawn through', cs.route.blocked === true && cs.st === 'fail', cs.reason);
// a canal with a gap (a bridge) 600 m off the line: the route detours through it
const gapX = (resW.x + supW.x) / 2 + 600;
const gB = ground({ canalY: midY });
const gBr = { ...gB, cls: (x, y) => (Math.abs(x - gapX) < 200 && Math.abs(y - midY) < 40 ? 39 : gB.cls(x, y)) };
const cb = W.withMoves(F.fitLayout(inp(gBr)), inp(gBr)).whatIf.triggers.find((x) => x.id === 'sup-A2');
check('a bridge 600 m off the line: the route goes round through it', cb.route.detour === true && !cb.route.blocked, `${Math.round(cb.route.lengthM)} m, ${cb.min} min`);
check('the detour takes longer than the straight move would', cb.route.lengthM > Math.hypot(supW.x - resW.x, supY - dY));

// a lake under Alt A
const altA = a.raw.alternates.find((x) => x.of === 'fwdL');
const lk = run(ground({ lakes: [[altA.centre.x - 200 - a.frame.pivot.x * 0, altA.centre.y - 200, altA.centre.x + 200, altA.centre.y + 200].map((v, i) => v + (i % 2 ? -a.frame.pivot.y : -a.frame.pivot.x))] }));
const lkT = lk.whatIf.triggers.find((x) => x.id === 'shell-fwdL');
check('an alternate on a lake fails its trigger', lkT.st === 'fail' && /NO-GO/.test(lkT.reason), lkT.reason);

// the enemy far away: moves pass; close: they fail (the enemy there first)
const far = run(ground({ from: 30000 }));
check('the enemy 30 km out: the shelled move is in time', far.whatIf.triggers.find((x) => x.id === 'shell-fwdL').st === 'pass', far.whatIf.triggers.find((x) => x.id === 'shell-fwdL').reason);
// distances from the FDL (the click is on the Bn HQ behind the depth Coys, not on the FDL)
const near = run(ground({ from: Math.round(yFdlA + 1500) }));
const nearMv = near.res.rows.find((r) => r.name === 'Moves in time');
const nearSh = near.whatIf.triggers.find((x) => x.id === 'shell-fwdL'), nearCp = near.whatIf.triggers.find((x) => x.id === 'cpen-main');
const nearTl = near.whatIf.timeline?.find((x) => x.main);
check('the En mech 2.5 km out: the readjustment still has contact to H (60 min, MIB p 89), in time; the C Pen move has the break-in to Own forward Pls about to be overrun, the En H + 90 min (IBB p 310 para 11 a, the low end of 1.5-2 h): in time', nearSh.st !== 'fail' && nearSh.windowMin === 60 && nearCp?.st !== 'fail' && !!nearTl && nearTl.e4 - nearTl.e2 === 90 && nearCp.windowMin === nearTl.e4 - nearTl.e3 && nearMv?.st !== 'fail', `${nearSh.reason} / ${nearCp?.reason} / ${nearMv?.word}`);
const tight = run(ground({ from: Math.round(yFdlA + 1500) }), undefined, ctxTight);
const tightMv = tight.res.rows.find((r) => r.name === 'Moves in time'), tightCp = tight.whatIf.triggers.find((x) => x.id === 'cpen-main'), tightTl = tight.whatIf.timeline?.find((x) => x.main);
check('...with the C Pen decided 0.5-0.75 h after the En H (a test doctrine) the C Pen move is too late, and the Moves row reads "Too late", not "Fail" (the user, 23 Nov 2026)', tightCp?.st === 'fail' && !!tightTl && tightTl.e4 - tightTl.e2 === 30 && tightCp.windowMin === tightTl.e4 - tightTl.e3 && tightMv?.st === 'fail' && tightMv.word === 'Too late', `${tightCp?.reason} / ${tightMv?.word}`);
check('...Copy as Text: the row and the trigger table say "Too late"', /\n {2}Moves in time {8}Too late/.test(S.planText(tight.res, '', W.triggerLines(tight.whatIf))) && W.triggerLines(tight.whatIf).some((l) => /\[Too late\]/.test(l)));
const noWay = W.movesRow({ ...near.whatIf, triggers: near.whatIf.triggers.map((x, k) => (k ? x : { ...x, st: 'fail', min: null, route: { ...x.route, blocked: true } })) });
check('...a move with no route on foot keeps "Fail" (it is not late, it cannot go)', noWay.st === 'fail' && !noWay.word);
// En infantry 2.5 km out: 4 km/h on foot to the En FUP (1 km out, IBB p201), then the En assault pace (IC s114 p 684)
const infN = runEn(ground({ from: Math.round(yFdlA + 1500) }), INF);
const infExp = ((Math.round(yFdlA + 1500) - yFdlA - 1000) / 1000 / 4) * 60 + (1000 / 100) * bookPace;
check(`En infantry 2.5 km out: on foot to the En FUP, then 100 m in ${bookPace} min (IC s114 p 684) to the FDL; the shelled move is not too late`, Math.abs(infN.whatIf.enemyToFdlMin - infExp) <= 2 && infN.whatIf.triggers.find((x) => x.id === 'shell-fwdL').st !== 'fail', `${infN.whatIf.enemyToFdlMin} min (${Math.round(infExp)} wanted); ${infN.whatIf.triggers.find((x) => x.id === 'shell-fwdL').reason}`);

// Copy as Text
const txt = S.planText(a.res, '', W.triggerLines(a.whatIf));
check('Copy as Text carries the trigger table: the En attack timeline, each move against the time it has between two of its events', /TRIGGERS \(who moves/.test(txt) && /The En attack on A\d \(main\) from .*: E1 contact at the En FUP \([\d.]+ k?m in front of Own FDL\) at \d+ min, E2 the En H at \d+ min, E3 the break-in on Own FDL at \d+ min, E4 Own forward Pls about to be overrun at \d+ min/.test(txt) && /Heavy shelling on A Coy: .*; \d+ min; it has 60 min, E1 contact at \d+ min to E2 the En H at \d+ min \[/.test(txt), txt.split('\n').filter((l) => /En attack|Heavy shelling/.test(l)).join(' / '));

// attack: no what-if
const ra = json('MS/Data/Deployments/Recipes/bn-attk-frontal.json');
const ai = { ...inp(ground()), recipe: ra };
const at = W.withMoves(F.fitLayout(ai), ai);
check('attack: no trigger table (defence only)', at.whatIf.triggers.length === 0);

// ── where the enemy's times start, and his climb in the mountains (the user, 15 Nov 2026: "why it says fail?") ──────
{
  const base = F.fitLayout(inp(ground()));
  const fy = Math.max(...base.raw.slots.filter((s) => r2.slots.find((x) => x.role === s.role)?.kind === 'fwd').map((s) => s.centre.y + s.hM / 2));
  // the synthetic ground is in world metres: the FDL's world y (the plan's pivot is not its origin)
  const yFdl = F.toWorld(base.frame, { x: 0, y: fy }).y;
  // a threat marker 400 m in front of the FDL: inside his FUP distance, so his times start from his FUP
  const near = (enemy, c = ctx) => { const g = ground({ from: Math.round(yFdl + 400), avenues: [0] }); const i = { ...inp(g, undefined, c), threat: { x: 0, y: yFdl + 400 }, enemy }; return W.withMoves(F.fitLayout(i), i); };
  // the test doctrine (C Pen decided 0.5-0.75 h after the En H), so the C Pen move is late and the row is laid out in full
  const mech = near(null, ctxTight);
  check('Threat marker inside the En FUP distance: En times start from the En FUP (tanks 2.5 km, IBB p214), not the marker', mech.whatIf.enemyFromFup && Math.abs(mech.whatIf.enemyFromFup.markerM - 400) <= 100 && mech.whatIf.enemyFromFup.fupM === 2500 && Math.abs(mech.whatIf.enemyToFdlMin - Math.round((2500 / 1000 / 24) * 60)) <= 1, `${JSON.stringify(mech.whatIf.enemyFromFup)}, ${mech.whatIf.enemyToFdlMin} min to the FDL`);
  const inf = near({ echelon: '15', type: 'inf', source: 'user' });
  check(`...En infantry from theirs, 1 km out (IBB p201): 1 km at the En assault pace, 100 m in ${bookPace} min (IC s114 p 684)`, inf.whatIf.enemyFromFup?.fupM === 1000 && Math.abs(inf.whatIf.enemyToFdlMin - 10 * bookPace) <= 1, `${inf.whatIf.enemyToFdlMin} min`);
  const mr = mech.res.rows.find((r) => r.name === 'Moves in time');
  check('...the Moves row and the trigger table say so', /the En FUP 2\.5 km in front of Own FDL \(the En is marked [3-5]\d0 m in front of Own FDL/.test(mr?.reason ?? '') && W.triggerLines(mech.whatIf).some((l) => /the En FUP 2\.5 km in front of Own FDL/.test(l)), mr?.reason);
  check('...a fail names each move\'s times', mr?.st !== 'fail' || /\d+ min against the \d+ min it has|\d+ min against En \d+ min|no route on foot/.test(mr.reason), mr?.reason);
  // the row laid out for the reader (the user, 15 Nov 2026: "keep it honest, format it well, suggest why and how to fix")
  const d = mr?.detail;
  check('Moves in time laid out: a headline, one line per move with both times', d && /^\d+ of \d+ in time$/.test(d.head) && d.items.length === mech.whatIf.triggers.length && d.items.every((x) => /: (\d+ min (on foot|mounted)|no route on foot|not timed); it has [\d-]+ min, E\d [a-zA-Z -]+ at \d+ min to E\d [a-zA-Z -]+ at \d+ min \((\d+ min spare|in time by \d+ min only|\d+ min late|not timed|no route on foot)\)$/.test(x)), d?.items.join(' | '));
  check('...why: the En attack timeline from the En FUP (contact at once, H 60 min later, the break-in, Own forward Pls about to be overrun 30 min after H in the test doctrine), the books\' events, and Own Coys on foot +5 min to occupy', /^The En attack on A\d \(main\) from the En FUP 2\.5 km in front of Own FDL .*: E1 contact at the En FUP \(2\.5 km in front of Own FDL\) at 0 min, E2 the En H at 60 min, E3 the break-in on Own FDL at \d+ min, E4 Own forward Pls about to be overrun at 90 min \(the En lead vehicles at 24 km\/h on GO \(IPB p 18\) to the En FUP; H 60 min after contact, a Bn attack at the quickest of MIB p 89's 60-100 min; the assault at the same rate \(no mounted assault pace is printed\)/.test(d?.why ?? '') && /The En start moves this clock, not the time a move has/.test(d?.why ?? '') && /the C Pen posn is occupied only once the En has broken in \(IBB p 307 para 6\) and decided not later than 0\.5-0\.75 h after the En H, when Own forward Pls are about to be completely overrun \(IBB p 310 para 11 a\); manned by the En H \+ 30 min, the earlier end \(E: the book gives the latest decision, not when it is manned\): \d+ min from the break-in/.test(d?.why ?? '') && /Own Coys move on foot at 4 km\/h(, x 1\.5 under shelling \(E\))?, and each move adds 5 min to occupy the posn \(E\)/.test(d?.why ?? ''), d?.why);
  check('...fixes tied to the cause: pre-position the reserve or site the C Pen posn nearer, mount the Bn, J; never the En start or type (they move the clock only)', d?.fix[0]?.startsWith('Pre-position part of the reserve at the C Pen posn') && d.fix.some((x) => /MIB or ABIB/.test(x)) && d.fix.some((x) => /^J moves the reserve/.test(x)) && !d.fix.some((x) => /En type: Inf|Mark where the En is|drag it/.test(x)), d?.fix.join(' | '));
  check('...the card\'s short forms: a move a line with the move and the time it has, a one-line why', d?.short?.length === d?.items?.length && d.short.every((x) => /^[A-D] Coy → (alt \(shelled\)|C Pen|Sup \d): (\d+ vs [\d-]+ min|no route|not timed)$/.test(x)) && /^Own Coys on foot at 4 km\/h need more than the En attack gives: \d+ min break-in to Own forward Pls overrun$/.test(d.whyShort ?? ''), `${d?.short?.join(' | ')} / ${d?.whyShort}`);
  const infRow = inf.res.rows.find((r) => r.name === 'Moves in time');
  check('...against infantry set by the user: no "set En type" fix offered', !infRow?.detail?.fix?.some((x) => /En type/.test(x)), infRow?.detail?.fix?.join(' | '));
  const passRow = W.movesRow({ ...a.whatIf, triggers: a.whatIf.triggers.map((x) => ({ ...x, st: 'pass' })) });
  check('...all in time: the headline and the moves, no why or fix', passRow.st === 'pass' && passRow.detail.items.length && !passRow.detail.why && !passRow.detail.fix);
  const txt = S.planText(mech.res, null, null);
  check('...Copy as Text carries the moves, Why and Fix under the row, the row as "Too late"', /Moves in time {8}Too late[^\n]*(\n {6}- [^\n]+)*\n {6}- [^\n]+min late\)[\s\S]*\n {6}Why: The En attack on A\d[\s\S]*\n {6}Fix:\n {8}- Pre-position part of the reserve/.test(txt), txt.split('\n').filter((l) => /Moves in time|^ {6}/.test(l)).slice(0, 6).join(' / '));
  const resChk = mech.res.slots.flatMap((s) => s.checks).find((c) => c.name === 'Moves in time');
  check('...the reserve\'s own check is laid out the same way', !resChk || (resChk.detail && /^D Coy: \d+ of \d+ in time$/.test(resChk.detail.head)), resChk?.detail?.head);
  check('A marker beyond his FUP is his start, as before', a.whatIf.enemyFromFup === null && /where the En is marked/.test(a.res.rows.find((r) => r.name === 'Moves in time')?.reason ?? ''));
  // the mountains: his infantry pay the climb on the way, as the own moves do; read on a fixed path rising 300 m
  const f0 = base.frame, path = [0, 1, 2, 3].map((k) => F.toWorld(f0, { x: 0, y: 3000 - k * 1000 }));
  const rising = { elev: (x, y) => 200 + (F.toLocal(f0, { x, y }).y < 3000 ? (3000 - F.toLocal(f0, { x, y }).y) * 0.1 : 0) };
  const infE = { echelon: '15', type: 'inf', source: 'user' }, mechE = { echelon: '15', type: 'mech', source: 'user' };
  const T0 = { x: 0, y: 0 };
  const mFlat = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'mountain'), mUp = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'mountain', { g: rising });
  check('Mountains: his infantry pay 30-60 min per 300 m of climb (MW p 81): 3 km at 3 km/h and 300 m up = 60 + 45 min', mFlat === 60 && mUp === 105, `${mFlat} without the climb, ${mUp} with it`);
  check('...his vehicles do not (they keep to their rates, as the own mounted moves do)', W.enemyMinutesTo(f0, doc, path, 100, T0, mechE, 'mountain', { g: rising }) === W.enemyMinutesTo(f0, doc, path, 100, T0, mechE, 'mountain'));
  check('...nor his infantry on plains ground (the climb figure is the mountains\')', W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'plains', { g: rising }) === 40, '3 km at the En 4.5 km/h of IC s113 p 664 = 40 min');
  const hill = (g) => ({ ...g, elev: (x, y) => 200 + Math.max(0, 3000 - y) * 0.1 });
  const up = (() => { const i = { ...inp(hill(ground())), terrain: 'mountain', enemy: infE }; return W.withMoves(F.fitLayout(i), i); })();
  check('...and the plan says so: the Moves row names it', up.whatIf.enemyClimbs && /En infantry pay the climb as Own troops do \(MW p 81\)/.test(up.res.rows.find((r) => r.name === 'Moves in time')?.reason ?? ''), up.res.rows.find((r) => r.name === 'Moves in time')?.reason);
  // broken ground: a NO-GO wall between A Coy and its alternate, its only gap 4 km aside (beyond the 1.5 km detour)
  const sh0 = a.whatIf.triggers.find((x) => x.id === 'shell-fwdL');
  const mid = { x: (sh0.route.pts[0].x + sh0.route.pts[sh0.route.pts.length - 1].x) / 2, y: (sh0.route.pts[0].y + sh0.route.pts[sh0.route.pts.length - 1].y) / 2 };
  const mW = F.toWorld(a.frame, mid), gx = mW.x + 4000, yW = mW.y;
  const walled = (wayRound) => {
    const g0 = ground();
    return { ...g0, cls: (x, y) => (Math.abs(y - yW) < 40 && Math.abs(x - gx) > 150 ? 4 : 2),
      avenues: (from, to, wd, prof) => (from.y > 5000 ? g0.avenues(from, to, wd, prof)
        : wayRound ? [{ path: [from, { x: gx, y: from.y > to.y ? yW + 200 : yW - 200 }, { x: gx, y: from.y > to.y ? yW - 200 : yW + 200 }, to], lengthM: 0, goPct: 100, minWidthM: 200, chokes: [] }] : null) };
  };
  const shOf = (g) => W.withMoves(F.fitLayout(inp(g)), inp(g)).whatIf.triggers.find((x) => x.id === 'shell-fwdL');
  const noWay = shOf(walled(false)), round = shOf(walled(true));
  check('Broken ground: no short detour gets round and no way is found: still "no route"', noWay.route.blocked && noWay.st === 'fail' && /no route on foot/.test(noWay.reason), noWay.reason);
  check('...a way round on the ground (as his approach is found) is taken: the move has a route, through the gap, timed by its length', !round.route.blocked && round.route.detour && round.route.pts.some((p) => Math.abs(F.toWorld(a.frame, p).x - gx) < 1) && round.min > sh0.min && round.route.lengthM > 7000, `${round.min} min for ${Math.round(round.route.lengthM)} m (open ground ${sh0.min} min)`);
  // a way that does not start and end at the move is not taken (a stray path)
  const stray = shOf({ ...walled(false), avenues: (from, to, wd, prof) => (from.y > 5000 ? ground().avenues(from, to, wd, prof) : [{ path: [{ x: gx, y: yW + 3000 }, { x: gx, y: yW - 3000 }], lengthM: 0, goPct: 100, minWidthM: 200, chokes: [] }]) });
  check('...a way that does not start and end where the move does is not taken', stray.route.blocked);
  // the found way's straight stretch between two of its points clips the wall at a bend (seen at Kotli: a river bank)
  const viaPts = (ys) => (from, to, wd, prof) => (from.y > 5000 ? ground().avenues(from, to, wd, prof) : [{ path: [from, ...ys.map((y) => ({ x: gx + 160, y: from.y > to.y ? yW + y : yW - y })), to], lengthM: 0, goPct: 100, minWidthM: 200, chokes: [] }]);
  const clip = shOf({ ...walled(false), avenues: viaPts([200, -200]) });
  check('...a found way that clips NO-GO between two of its points is still a way (counted SLOW-GO)', !clip.route.blocked && clip.route.slowPct > 0, `${clip.min} min, ${clip.route.slowPct} % SLOW-GO`);
  const onIt = shOf({ ...walled(false), avenues: viaPts([200, 0, -200]) });
  check('...one with a point of its own in NO-GO is not', onIt.route.blocked);
  // enemyMinutesTo itself: the pad adds his way back to the FUP at his rates
  const m0 = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'plains'), m1 = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'plains', { padM: 1000 });
  // IC review (27 Nov 2026): En infantry in the plains at the En's own 4.5 km/h by day (IC s113 para 20 c (1) p 664), faster
  // than IPB p 18's 4 (it drives, safety first); the desert keeps IBB's 3
  check('enemyMinutesTo: 3 km at the En 4.5 km/h (IC s113 p 664) = 40 min; 1 km of pad adds 13', m0 === 40 && m1 === 53, `${m0}, ${m1}`);
  check('...IPB 4 km/h told beside it; in the desert the ground 3 km/h stands (the IC figure is for the plains); vehicles at IPB 24', /IPB p 18 4 km\/h beside/.test(W.enemyRate(doc, 'inf', 'plains').goSrc) && W.enemyRate(doc, 'inf', 'desert').go === 3 && W.enemyRate(doc, 'mech', 'plains').go === 24);
  // IC16: from the En FUP on, 2 min per 100 m drives (the fastest IC gives); 4 against a well-prepared defence, timed beside
  const fast = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'plains', { fupAtM: 2000 }), prep = W.enemyMinutesTo(f0, doc, path, 100, T0, infE, 'plains', { fupAtM: 2000, assaultMin: 4 });
  check('IC16: 2 km at 4.5 km/h then 1 km at 2 min per 100 m = 47 min; at 4 min per 100 m (prepared defence, IC s114 para 35 k p 684) = 67', fast === 47 && prep === 67, `${fast}, ${prep}`);
  // IC17: the En quick attack by own drills (MIB p 89) drives; IC s113 para 20 b (3) p 664 (a Foxland Bn, 2-3 h) beside
  const qa = W.quickAttackRow({ enemyToFdlMin: 40 }, { echelon: '16', type: 'mech', source: 'default' }, doc);
  check('IC17: the En Bn quick attack 60-100 min (MIB p 89) drives; the Foxland 2-3 h told beside (IC s113 para 20 b (3) p 664), its H 160-220 min', /60-100 min/.test(qa?.reason ?? '') && /IC s113 para 20 b \(3\) p 664/.test(qa?.reason ?? '') && /H about 160-220 min/.test(qa?.reason ?? '') && !/IC s113/.test(W.quickAttackRow({ enemyToFdlMin: 40 }, { echelon: '15', type: 'inf', source: 'user' }, doc)?.reason ?? ''), qa?.reason);
  const plainInf = (() => { const i = { ...inp(ground()), terrain: 'plains', enemy: infE }; return W.withMoves(F.fitLayout(i), i); })();
  const pRow = plainInf.res.rows.find((r) => r.name === 'Moves in time');
  check('IC16: En infantry on the plains: the FDL time at the prepared-defence pace is timed beside (longer), and any Why names 2 min as the hasty-defence pace, 4 against a well-prepared one', plainInf.whatIf.enemyToFdlPreparedMin > plainInf.whatIf.enemyToFdlMin && (!pRow?.detail?.why || (/hastily prepared defence/.test(pRow.detail.why) && /no faster than 100 m in 4 min/.test(pRow.detail.why) && !/in a deliberate attack\)/.test(pRow.detail.why))), `${plainInf.whatIf.enemyToFdlMin} / ${plainInf.whatIf.enemyToFdlPreparedMin} min; ${pRow?.detail?.why ?? pRow?.reason}`);
}

// ── the En attack timeline (the user, 5 Dec 2026: "Yes, build it"): each Own move ordered at one event, done by another ──
{
  const tlA = a.whatIf.timeline?.[0];
  check('Timeline: one per approach meeting Own FDL, the main first; E1 < E2 < E3 < E4; H 60 min after contact (an En Bde: a Bn attack at the quickest of MIB p 89), E4 Own forward Pls about to be overrun 90 min after H (IBB p 310 para 11 a, the low end of 1.5-2 h)', a.whatIf.timeline.length >= 1 && tlA.main && tlA.e1 > 0 && tlA.e2 - tlA.e1 === 60 && tlA.e3 > tlA.e2 && tlA.e4 - tlA.e2 === 90 && a.whatIf.cpenDueMin === 90 && a.whatIf.timeline.slice(1).every((t) => !t.main && t.e4 === null), JSON.stringify(a.whatIf.timeline));
  const sh = a.whatIf.triggers.filter((t) => t.id.startsWith('shell-')), sp = a.whatIf.triggers.filter((t) => t.id.startsWith('sup-')), cp = a.whatIf.triggers.filter((t) => /cpen/.test(t.id));
  check('...the alternates: ordered at E1 contact (IBB p 316 para 24), done by E2 the En H (IBB p 307 para 6): 60 min', sh.length && sh.every((t) => t.orderedAt?.ev === 'E1' && t.dueBy?.ev === 'E2' && t.windowMin === 60), sh.map((t) => `${t.orderedAt?.ev}-${t.dueBy?.ev} ${t.windowMin}`).join(', '));
  check('...a Sup posn: E1 to E2 on its own approach', sp.length && sp.every((t) => t.orderedAt?.ev === 'E1' && t.dueBy?.ev === 'E2' && t.orderedAt.apch === t.id.slice(4) && t.windowMin === 60), sp.map((t) => `${t.id} ${t.orderedAt?.apch} ${t.windowMin}`).join(', '));
  check('...the C Pen posn: ordered at E3 the break-in (IBB p 307 para 6), manned by E4 Own forward Pls about to be overrun (IBB p 310): E4 - E3', cp.length && cp.every((t) => t.orderedAt?.ev === 'E3' && t.dueBy?.ev === 'E4' && t.windowMin === tlA.e4 - tlA.e3 && !t.overMin), cp.map((t) => `${t.orderedAt?.ev}-${t.dueBy?.ev} ${t.windowMin}`).join(', '));
  const shFar = far.whatIf.triggers.find((x) => x.id === 'shell-fwdL'), shA = a.whatIf.triggers.find((x) => x.id === 'shell-fwdL');
  check('...the En start moves the clock, not the time a move has: 30 km out, contact later, the same window and verdict', far.whatIf.timeline[0].e1 > tlA.e1 && shFar.windowMin === shA.windowMin && shFar.st === shA.st, `${far.whatIf.timeline[0].e1} / ${tlA.e1} min; ${shFar.windowMin} / ${shA.windowMin}`);
  const coyEn = runEn(ground(), { echelon: '15', type: 'mech', source: 'user' });
  check('...an En Coy: a Coy attack, H 30 min after contact (MIB p 89: 30-60 min)', coyEn.whatIf.timeline[0].e2 - coyEn.whatIf.timeline[0].e1 === 30 && coyEn.whatIf.triggers.filter((t) => t.id.startsWith('shell-')).every((t) => t.windowMin === 30), JSON.stringify(coyEn.whatIf.timeline[0]));
  const fromFup = (() => { const g = ground({ from: Math.round(yFdlA + 400) }); const i = { ...inp(g), threat: { x: 0, y: yFdlA + 400 } }; return W.withMoves(F.fitLayout(i), i); })();
  check('...the En marked inside the En FUP distance: contact at once (E1 0)', fromFup.whatIf.timeline[0]?.e1 === 0, JSON.stringify(fromFup.whatIf.timeline[0]));
  // the verdict against the window: a pass wants it 2 x the move (moves.margin, E)
  const e1 = { ev: 'E1', apch: 'A1', min: 30 }, e2 = { ev: 'E2', apch: 'A1', min: 90 };
  const v = (m) => W.windowVerdict(doc, m, e1, e2, false);
  check('windowVerdict: 20 of 60 min passes (40 min spare); 40 warns (in time by 20 min only); 60 fails (0 min spare); 70 fails (10 min late); no route fails', v(20).st === 'pass' && /40 min spare/.test(v(20).reason) && v(40).st === 'warn' && /in time by 20 min only/.test(v(40).reason) && v(60).st === 'fail' && /0 min spare/.test(v(60).reason) && v(70).st === 'fail' && /10 min late/.test(v(70).reason) && W.windowVerdict(doc, 20, e1, e2, true).st === 'fail' && /ordered at E1 contact on A1 at 30 min, done by E2 the En H on A1 at 90 min/.test(v(20).reason), [20, 40, 60, 70].map((m) => v(m).reason).join(' | '));
  check('moveSpare against the window: "0 min spare" when done just as due', W.moveSpare({ min: 60, enemyMin: 200, st: 'fail', route: null, windowMin: 60 }) === '0 min spare' && W.moveSpare({ min: 20, enemyMin: 10, st: 'pass', route: null, windowMin: 60 }) === '40 min spare');
  // the Evidence view: the timeline under Data, the books' events under Rule
  const ev = a.res.rows.find((r) => r.name === 'Moves in time')?.ev;
  check('Evidence: Data has the En attack timeline and each move against the time it has; Rule the books (IBB p 316, p 307, p 310, MIB p 89); Assumed the start and contact', ev && /^The En attack on A\d \(main\): E1 contact/.test(ev.data[0]) && ev.data.some((x) => /it has 60 min, E1 contact/.test(x)) && ev.rule.some((r) => /IBB S57 para 24 p 316/.test(r.ref ?? '')) && ev.rule.some((r) => /para 11 a p 310 \(cpen\.decisionH\)/.test(r.ref ?? '')) && ev.rule.some((r) => r.b === 'E' && /moves\.timeline\.cpenDue/.test(r.ref ?? '')) && ev.rule.some((r) => /MIB s12 para 31 c p 89/.test(r.ref ?? '')) && ev.assumed.some((x) => /moves the clock, not the time a move has/.test(x)) && ev.assumed.some((x) => /Contact is the En lead at the En FUP distance/.test(x)), JSON.stringify(ev?.data));
  // the En quick attack row now reads its contact off the timeline
  const qaRow = a.res.rows.find((r) => r.name === 'En quick attack');
  check('En quick attack row: contact on the main approach at E1, its H at E1 + 60-100, the quickest = E2 of the timeline', qaRow && new RegExp(`contact on A\\d \\(main\\), the En lead at the En FUP, about ${tlA.e1} min from the En start`).test(qaRow.reason) && new RegExp(`H at ${tlA.e2} min, is E2 of the En attack timeline`).test(qaRow.reason), qaRow?.reason);
}

// no approach read (5 Dec 2026, the Poonch: a mountain layout ranked first because its moves were never timed): the
// row is there as not checked, never left out, and the fit's open count carries it (Auto's keys, possible fails)
{
  const none = run(ground({ avenues: [] }), { alternates: 'none' });
  const mv = none.res.rows.find((r) => r.name === 'Moves in time');
  check('no approach read: Moves in time is not checked, not left out', mv?.st === 'unchecked' && /no approach was read/.test(mv.reason) && !none.whatIf.triggers.length, mv ? `${mv.st}: ${mv.reason}` : 'no row');
  const open = [...none.res.rows, ...none.res.slots.flatMap((s) => s.checks)].filter((c) => c.st === 'unchecked').length;
  check('...and the fit\'s open count includes it (tallied after the moves rows)', none.fit.unchecked === open, `${none.fit.unchecked} vs ${open}`);
  const some = run(ground(), { alternates: 'none' });
  check('...with approaches read the row is the timed one', some.res.rows.filter((r) => r.name === 'Moves in time').length === 1 && some.res.rows.find((r) => r.name === 'Moves in time').st !== 'unchecked');
}

console.log(`\n${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
