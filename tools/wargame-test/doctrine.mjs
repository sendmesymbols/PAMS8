// doctrine.mjs -- the wargame's own figures (MS/Data/WargameDoctrine.json) are all backed (Wargame_Plan.md section 14):
// every figure has a basis the file defines; R / U / S figures carry refs with book, page and words, each checked by
// tools/doctrine-refs/verify.py; E figures say who decided and where it was searched; M figures give their reason.
// Run: node tools/wargame-test/doctrine.mjs
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const doc = JSON.parse(readFileSync(resolve(repo, 'MS/Data/WargameDoctrine.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (cond, name, why = '') => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL  ${name}${why ? `: ${why}` : ''}`);
  }
};

const codes = doc.basisKey ?? doc.basisCodes ?? {};
ok(Object.keys(codes).length > 0, 'the file defines its basis codes');
for (const k of ['R', 'U', 'S', 'E', 'M']) ok(typeof codes[k] === 'string' && codes[k].length > 10, `basis ${k} is described`);

// every node with a value or a basis is a figure; walk them all
const figures = [];
const walk = (node, path) => {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  if ('basis' in node || 'value' in node) {
    figures.push([path, node]);
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    if (['basisKey', 'basisCodes', 'sources'].includes(k) && !path) continue;
    walk(v, path ? `${path}.${k}` : k);
  }
};
walk(doc, '');
ok(figures.length >= 10, 'the file holds the phase 2 figures', `${figures.length} found`);

for (const [path, f] of figures) {
  ok(typeof f.basis === 'string' && f.basis in codes, `${path}: basis`, `"${f.basis}" is not one the file defines`);
  ok('value' in f, `${path}: value`);
  ok(typeof f.src === 'string' && f.src.length > 20, `${path}: the reason or source is written`);
  if (['R', 'U', 'S'].includes(f.basis)) {
    ok(Array.isArray(f.refs) && f.refs.length > 0, `${path}: a cited figure has refs`);
    for (const r of f.refs ?? []) {
      ok(r.book && r.page && r.quote, `${path}: ref has book, page and words`);
      ok(r.checked && (r.checked.status === 'ok' || r.checked === true || typeof r.checked === 'string'), `${path}: ref checked by verify.py`, JSON.stringify(r.checked ?? null));
    }
  }
  if (f.basis === 'E') {
    ok(typeof f.decided === 'string' && f.decided.length > 5, `${path}: a decision says who decided and when`);
    ok(typeof f.searched === 'string' && f.searched.length > 20, `${path}: a decision says where it was searched`);
  }
  // phase 6: a figure still needed holds no value and says where it was looked for; its model stays off
  if (f.basis === 'N') {
    ok(f.value === null, `${path}: a needed figure holds no value`, JSON.stringify(f.value));
    ok(typeof f.searched === 'string' && f.searched.length > 40, `${path}: a needed figure says where it was searched`);
    ok(!f.refs?.length, `${path}: a needed figure cites nothing`);
  }
}

// phase 6: the figures the service's phase 6 models read (Wargame_Plan.md section 7): each either cited (R / U / S with
// refs checked) or needed (N, so the model is off and says "needs figures"); never E or M for a combat coefficient
const P6 = ['combat.direct', 'combat.indirect', 'combat.factor.night', 'combat.factor.haze', 'combat.factor.fog', 'combat.factor.defending',
  'combat.ratio.counterAttack', 'combat.breakpoint.neutralizedPct', 'combat.breakpoint.ineffectivePct', 'air.salvo.pk',
  'air.request.airAlertMin', 'air.request.groundAlertMin', 'air.request.availableMaxMin', 'air.request.emergencyMaxH', 'air.wx.casVisKm'];
ok(typeof codes.N === 'string' && codes.N.length > 40 && /decision/.test(codes.N), 'basis N is described (and reads as a decision to the service, never as a rule)');
for (const p of P6) {
  const f = figures.find(([q]) => q === p)?.[1];
  ok(!!f && ['R', 'U', 'S', 'N'].includes(f.basis), `${p}: cited or needed`, f ? f.basis : 'missing');
}
const band = (p) => figures.find(([q]) => q === p)?.[1]?.value;
for (const p of ['air.request.airAlertMin', 'air.request.groundAlertMin']) {
  const v = band(p);
  ok(Array.isArray(v) && v.length === 2 && v[0] <= v[1], `${p} is a band [least, most]`, JSON.stringify(v));
}
// the owner's ruling (1 Dec 2026, "use whatever you have now"): the stand-ins the combat models run on are decisions
// that say so; the Stinger's kill chance is cited
for (const p of ['combat.contactIntensity', 'combat.enAtOwnRates', 'air.salvo.pkStandIn', 'air.salvo.perLauncher']) {
  const f = figures.find(([q]) => q === p)?.[1];
  ok(!!f && f.basis === 'E' && /use whatever you have now/.test(f.decided ?? ''), `${p}: a decision under the owner's ruling`, f ? f.basis : 'missing');
}
ok(band('air.salvo.pk')?.stinger === 0.7, 'air.salvo.pk: the Stinger 70 % (IBB p 81)');
ok(['intense', 'moderate', 'low'].includes(band('combat.contactIntensity')), 'combat.contactIntensity is an intensity the casualty table holds');
const vis = band('air.wx.casVisKm');
ok(vis && vis.favourable > vis.marginal && vis.marginal > 0, 'air.wx.casVisKm: favourable above marginal', JSON.stringify(vis));

// the figures the service reads must be there, with the right kind of value
const num = (p) => {
  const f = figures.find(([q]) => q === p)?.[1];
  return f && typeof f.value === 'number' ? f.value : null;
};
for (const p of ['stream.oddsFromRuns', 'stream.every', 'stream.steadyMin', 'stream.steadyFromRuns', 'stream.defaultMaxRuns', 'decide.inTimeAt', 'move.reactionMin', 'light.twilightZenithDeg'])
  ok(num(p) !== null, `${p} is a number`);
const cps = figures.find(([q]) => q === 'stream.checkpoints')?.[1]?.value;
ok(Array.isArray(cps) && cps.length > 0 && cps.every((x, i) => Number.isInteger(x) && x > 0 && (i === 0 || x > cps[i - 1])), 'stream.checkpoints rise');
ok(num('decide.inTimeAt') > 0 && num('decide.inTimeAt') < 1, 'decide.inTimeAt is a share');
ok(num('light.twilightZenithDeg') > 90 && num('light.twilightZenithDeg') < 110, 'light.twilightZenithDeg is below the horizon');
ok(num('stream.steadyFromRuns') >= num('stream.oddsFromRuns'), 'nothing is steady before odds are shown');

console.log(`\n${pass} of ${pass + fail} passed`);
process.exit(fail ? 1 : 0);
