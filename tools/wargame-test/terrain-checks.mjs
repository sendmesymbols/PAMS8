// terrain-checks.mjs -- dev only (Wargame_Plan.md Phase 9 part C): keeps the terrain Check my plan reports of the
// Wargame's defence examples, run in the harness by terrain-checks.browser.ts, in tools/wargame-test/terrain-checks/.
//   node tools/wargame-test/terrain-checks.mjs [--port 6591]
// then, in the harness console (npm run dev with the terrain bundle served), the line this prints; then
//   node tools/wargame-test/make-examples.mjs
// which builds each defence example's scenario from these reports (gates with the ground rows, Own moves from the
// what-if) while the example's plan file is the one they were checked on (planSha).
//
// The receiver listens on 127.0.0.1 only, takes a request only with the token it prints, writes only
// terrain-checks/<id>.json for an example in Examples/index.json that is not an attack, and stops once every one has
// come in (or on POST /done, or Ctrl+C).
// Phase 12: it also takes the advance examples' fits (POST /fits, sent by fitAdvances in terrain-checks.browser.ts) as
// terrain-checks/<id>.fit.json: each advance laid on the ground as the tab lays it, which make-examples.mjs then places.

import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const OUT = resolve(here, 'terrain-checks');
const argPort = process.argv.indexOf('--port');
const PORT = argPort > 0 ? Number(process.argv[argPort + 1]) : 6591;
const token = randomBytes(12).toString('hex');
const MAX_BYTES = 32 * 1024 * 1024;

const index = JSON.parse(readFileSync(resolve(repo, 'MS/Data/Wargame/Examples/index.json'), 'utf8'));
// Phase 11: the crossings (attacks read with the terrain) too
const wanted = new Set(index.examples.filter((e) => e.kind !== 'attk' || e.crossing).map((e) => e.id));
const got = new Set();
// Phase 12: the advances, fitted on the ground before they are checked
const advances = new Set(index.examples.filter((e) => e.kind === 'adv').map((e) => e.id));

/** Only a page served from this machine may call (the harness on localhost / 127.0.0.1, any port). */
function allowOrigin(req) {
  const o = String(req.headers.origin ?? '');
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ? o : null;
}

function reply(req, res, code, text) {
  const o = allowOrigin(req);
  if (o) {
    res.setHeader('access-control-allow-origin', o);
    res.setHeader('access-control-allow-headers', 'content-type, x-token');
    res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
    res.setHeader('vary', 'origin');
  }
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function finish() {
  const missing = [...wanted].filter((id) => !got.has(id));
  console.log(`\n${got.size} example${got.size === 1 ? '' : 's'} checked with the terrain${missing.length ? `; not sent: ${missing.join(', ')}` : ''}.`);
  console.log('Next: node tools/wargame-test/make-examples.mjs');
  server.close();
  setTimeout(() => process.exit(0), 100).unref();
}

const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') return reply(req, res, allowOrigin(req) ? 204 : 403, '');
  if (req.method !== 'POST') return reply(req, res, 405, 'POST only');
  if (!allowOrigin(req) && req.headers.origin) return reply(req, res, 403, 'origin not allowed');
  if (req.headers['x-token'] !== token) return reply(req, res, 403, 'wrong token');
  if (req.url === '/done') { reply(req, res, 200, 'ok'); return finish(); }
  if (req.url !== '/checks' && req.url !== '/fits') return reply(req, res, 404, 'not found');
  const fits = req.url === '/fits';
  const parts = [];
  let size = 0;
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BYTES) { reply(req, res, 413, 'too large'); req.destroy(); } else parts.push(c);
  });
  req.on('end', () => {
    if (size > MAX_BYTES) return;
    let body;
    try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return reply(req, res, 400, 'not JSON'); }
    if (fits) {
      if (body?.format !== 'pams8-wargame-advance-fit' || typeof body.id !== 'string' || !advances.has(body.id) || !body.fits || typeof body.fits !== 'object') return reply(req, res, 400, 'not the fit of an advance example of index.json');
      mkdirSync(OUT, { recursive: true });
      writeFileSync(resolve(OUT, `${body.id}.fit.json`), JSON.stringify(body, null, 1) + '\n');
      console.log(`  ${body.id}: ${Object.keys(body.fits).length} course fit(s), bundle ${body.bundleBuilt ?? 'not stamped'}`);
      return reply(req, res, 200, 'kept');
    }
    if (body?.format !== 'pams8-wargame-terrain-checks' || typeof body.id !== 'string' || !wanted.has(body.id)) return reply(req, res, 400, 'not an example of index.json that is not an attack (or a crossing)');
    if (!/^[0-9a-f]{64}$/.test(String(body.planSha ?? '')) || !body.reports || typeof body.reports !== 'object') return reply(req, res, 400, 'no planSha or reports');
    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, `${body.id}.json`), JSON.stringify(body, null, 1) + '\n');
    got.add(body.id);
    const n = Object.keys(body.reports).length;
    console.log(`  ${body.id}: ${n} course report${n === 1 ? '' : 's'}, ${body.symbols} symbols, bundle ${body.bundleBuilt ?? 'not stamped'}`);
    reply(req, res, 200, 'kept');
    if ([...wanted].every((id) => got.has(id))) finish();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Waiting for the terrain checks of ${wanted.size} examples (every one but the attacks, and the crossings) on http://127.0.0.1:${PORT}`);
  console.log('In the harness console (npm run dev, the terrain bundle served, planBuilder.useTerrain on), run:\n');
  console.log(`  await (await import('/tools/wargame-test/terrain-checks.browser.ts')).run({ to: 'http://127.0.0.1:${PORT}', token: '${token}' })\n`);
  if (advances.size) console.log(`An advance is fitted on the ground first (then make-examples.mjs, then the checks):\n\n  await (await import('/tools/wargame-test/terrain-checks.browser.ts')).fitAdvances({ to: 'http://127.0.0.1:${PORT}', token: '${token}' })\n`);
});
