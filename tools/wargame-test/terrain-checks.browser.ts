// terrain-checks.browser.ts -- dev only (Wargame_Plan.md Phase 9 part C): Check my plan WITH the terrain on each course
// of the Wargame's defence examples, run in the harness, and sent to tools/wargame-test/terrain-checks.mjs, which keeps
// them in tools/wargame-test/terrain-checks/. make-examples.mjs then builds each defence example's scenario from those
// reports (its gates with the ground rows, its Own moves from the what-if) instead of the geometry-only check.
//
// Start the receiver first (`node tools/wargame-test/terrain-checks.mjs`); it prints the line to run in the harness
// console (npm run dev, the terrain bundle served at /terrain-bundle, planBuilder.useTerrain on):
//   await (await import('/tools/wargame-test/terrain-checks.browser.ts')).run({ to: 'http://127.0.0.1:6591', token: '...' })
//
// Each example is placed on the map (the board's Play list does the same), each course checked on its own symbols and
// the En's (only the example's: anything else on the map is left out), the check read again until the terrain tiles it
// needs are in and two reads agree, then the example taken off the map. The Intelligent Deployment tab must be at its
// defaults (En Auto / Auto, Ground Auto, no threat marker, no En front): the examples must not depend on what was set.
// A Div plan reads more terrain tiles than the tab keeps (planBuilder.cacheTiles, 256): while this runs the tab's tile
// cache holds at least `cacheTiles` (1024; the Div Def example needs about 370), and its own size is put back after.
// Nothing here is part of the library: Vite serves this file in dev only.

const EXAMPLES = '/MS/Data/Wargame/Examples';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The Intelligent Deployment tab, opened once, its doctrine and terrain reader loaded; else why not. */
async function openTab(se: any): Promise<any> {
  const db = se?._deploymentBuilderEngine;
  if (!db) throw new Error('the Deployment Mgr is not loaded');
  db.openWidget?.();
  await wait(300);
  db._showTab?.('build');
  const t0 = Date.now();
  for (;;) {
    const tab = db._buildTab;
    if (tab && tab._loadState === 'ready' && tab._probeState === 'ready' && tab._probe?.ready) return tab;
    if (tab && (tab._loadState === 'failed' || tab._probeState === 'missing' || tab._settings?.useTerrain === false)) break;
    if (Date.now() - t0 > 120000) break;
    await wait(500);
  }
  const tab = db._buildTab;
  if (!tab) throw new Error('the Intelligent Deployment tab could not be opened (planBuilder off?)');
  if (tab._settings?.useTerrain === false) throw new Error('planBuilder.useTerrain is off: turn it on in Settings');
  if (tab._loadState !== 'ready') throw new Error(`the Intelligent Deployment doctrine did not load (${tab._loadState})`);
  throw new Error(`the terrain bundle is not ready (${tab._probeState}): is it served at ${tab._probeUrl || '/terrain-bundle'}?`);
}

/** The tab's settings the check reads; the examples need them at their defaults. */
function tabState(tab: any): { state: Record<string, unknown>; off: string[] } {
  const state = { enEch: tab._enEch, enType: tab._enType, ground: tab._ground, threat: tab._startPoint?.(false) ?? null, front: tab._front ?? null, orbatUrl: tab._orbatUrl?.() ?? null };
  const off: string[] = [];
  if (state.enEch !== 'auto') off.push(`En force ${state.enEch}`);
  if (state.enType !== 'auto') off.push(`En type ${state.enType}`);
  if (state.ground !== 'auto') off.push(`Ground ${state.ground}`);
  if (state.threat) off.push('a threat marker (the tab\'s or the Ground Guide\'s)');
  if (state.front) off.push('an En front marked');
  return { state, off };
}

/**
 * The id the map gave this placement: every symbol placed from a plan file gets `<its id in the file>-<one uuid>`;
 * null when the ids do not share one. The reports keep the file's ids, so a check run again gives the same bytes.
 */
function placementSuffix(records: any[], planIds: Set<string>): string | null {
  const UUID = /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
  let suffix: string | null = null;
  for (const r of records) {
    const id = String(r?.attrs?.id ?? r?.id ?? '');
    const m = UUID.exec(id);
    if (!m || (suffix && m[1] !== suffix) || !planIds.has(id.slice(0, -m[0].length))) return null;
    suffix = m[1];
  }
  return suffix;
}

/** Check my plan on these records with the terrain: read again until no tile is pending and two reads agree. */
async function checkSettled(tab: any, records: any[], label: string): Promise<any> {
  let last = '';
  for (let i = 0; i < 80; i++) {
    const r = tab.checkRecords(records);
    if (!r?.report) throw new Error(`${label}: ${r?.note || 'no report'}`);
    if (tab._probe.pending()) { last = ''; await wait(700); continue; }
    const text = JSON.stringify(r.report);
    if (text === last) return JSON.parse(text);
    last = text;
    await wait(300);
  }
  throw new Error(`${label}: the terrain tiles did not settle`);
}

export interface TerrainChecksRun {
  /** The receiver, as terrain-checks.mjs prints it. */
  to: string;
  token: string;
  /** Only these examples (default: every example that is not an attack, and the crossings). */
  ids?: string[];
  /** Terrain tiles kept while this runs (default 1024). */
  cacheTiles?: number;
}

/**
 * Phase 12: an advance as the tab lays it on the ground (PlanAdvance.fitAdvance through the tab's own _fitOne): the axis
 * routed for tracks over the bundle's going, the bounds on the water ahead, the report lines on the lateral roads and
 * railways, the halting areas. Fitted at the example's place (the SP on `at`, the advance facing `brg`), read again until
 * no tile is pending and two reads agree. The items stay in the plan's own metres (the frame Web Mercator round `at`,
 * as PlanFit.toWorld), so make-examples.mjs places them as the tab would.
 */
async function fitSettled(tab: any, recipe: any, at: [number, number], brg: number, label: string): Promise<any> {
  const R = 6378137;
  const anchor = { x: (R * at[0] * Math.PI) / 180, y: R * Math.log(Math.tan(Math.PI / 4 + (at[1] * Math.PI) / 360)) };
  const bearing = (brg * Math.PI) / 180;
  let last = '';
  for (let i = 0; i < 80; i++) {
    const f = tab._fitOne(recipe, anchor, bearing, {});
    if (!f) throw new Error(`${label}: the tab could not fit the plan`);
    if (f.fit?.pending || tab._probe.pending()) { last = ''; await wait(700); continue; }
    const out = {
      recipe: { id: recipe.id, name: recipe.name }, pivotId: f.raw.pivotId, items: f.raw.items,
      terrain: f.terrain ?? null, rows: (f.res.rows ?? []).map((r: any) => ({ name: r.name, st: r.st, reason: r.reason })),
      assumptions: f.res.assumptions ?? [],
    };
    const text = JSON.stringify(out);
    if (text === last) return JSON.parse(text);
    last = text;
    await wait(300);
  }
  throw new Error(`${label}: the terrain tiles did not settle`);
}

/** Phase 12: fit every advance example (its fit request written by make-examples.mjs) and send the fits; the ids sent. */
export async function fitAdvances(o: TerrainChecksRun): Promise<string[]> {
  const se: any = (window as any).symbolEngine;
  if (!se) throw new Error('no symbolEngine: run this in the PAMS8 harness');
  const tab = await openTab(se);
  const ts = tabState(tab);
  if (ts.off.length) throw new Error(`set the Intelligent Deployment tab back to its defaults first: ${ts.off.join(', ')}`);
  const idx = await (await fetch(`${EXAMPLES}/index.json`, { cache: 'no-store' })).json();
  const list = (idx.examples as any[]).filter((e) => e.kind === 'adv' && (!o.ids?.length || o.ids.includes(e.id)));
  if (!list.length) throw new Error('no advance example to fit');
  let bundleBuilt: string | null = null;
  try { bundleBuilt = (await (await fetch(`${tab._probeUrl || '/terrain-bundle'}/manifest.json`, { cache: 'no-store' })).json())?.built ?? null; } catch { bundleBuilt = null; }
  const done: string[] = [];
  for (const e of list) {
    const reqRes = await fetch(`/tools/wargame-test/terrain-checks/${e.id}.fit-request.json`, { cache: 'no-store' });
    if (!reqRes.ok) throw new Error(`${e.id}: no fit request (run make-examples.mjs first)`);
    const request = await reqRes.json();
    const fits: Record<string, unknown> = {};
    for (const c of request.courses) {
      const recipe = await (await fetch(`/MS/Data/Deployments/Recipes/${c.recipe}.json`, { cache: 'no-store' })).json();
      fits[c.planId] = await fitSettled(tab, recipe, request.at, request.brg, `${e.id} ${c.planId}`);
    }
    const body = { format: 'pams8-wargame-advance-fit', version: 1, id: e.id, request, fitted: new Date().toISOString(), bundleBuilt, tab: ts.state, fits };
    const res = await fetch(`${o.to.replace(/\/+$/, '')}/fits`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': o.token }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${e.id}: the receiver said ${res.status} ${await res.text()}`);
    done.push(e.id);
    console.log(`[terrain-checks] ${e.id}: ${Object.keys(fits).length} course fit${Object.keys(fits).length > 1 ? 's' : ''} sent`);
  }
  await fetch(`${o.to.replace(/\/+$/, '')}/done`, { method: 'POST', headers: { 'x-token': o.token } }).catch(() => null);
  return done;
}

/** Check every defence example's courses with the terrain and send the reports to the receiver; the ids sent. */
export async function run(o: TerrainChecksRun): Promise<string[]> {
  const se: any = (window as any).symbolEngine;
  if (!se) throw new Error('no symbolEngine: run this in the PAMS8 harness');
  if (!se.wargame) se.toggleWargame?.(true);
  const wg: any = se.wargame ?? (await se.whenReady?.('wargame'));
  if (!wg) throw new Error('the Wargame board is not available (features.wargame)');
  const tab = await openTab(se);
  const ts = tabState(tab);
  if (ts.off.length) throw new Error(`set the Intelligent Deployment tab back to its defaults first: ${ts.off.join(', ')}`);
  const idx = await (await fetch(`${EXAMPLES}/index.json`, { cache: 'no-store' })).json();
  // Phase 11: the crossings (attacks read with the terrain: the water) too
  const list = (idx.examples as any[]).filter((e) => (o.ids?.length ? o.ids.includes(e.id) : e.kind !== 'attk' || e.crossing));
  if (!list.length) throw new Error('no example to check');
  let bundleBuilt: string | null = null;
  try { bundleBuilt = (await (await fetch(`${tab._probeUrl || '/terrain-bundle'}/manifest.json`, { cache: 'no-store' })).json())?.built ?? null; } catch { bundleBuilt = null; }
  const done: string[] = [];
  const skipped: string[] = [];
  // room for a Div plan's tiles while this runs (the tab's tile cache, a private field: left alone when it is not there)
  const cache = tab._probe?._probe?._cache;
  const capWas = typeof cache?._capacity === 'number' ? cache._capacity : null;
  const capRun = Math.max(capWas ?? 0, o.cacheTiles ?? 1024);
  if (capWas != null) cache._capacity = capRun;
  try {
    for (const e of list) {
      const t0 = performance.now();
      const planText = await (await fetch(`${EXAMPLES}/${e.plan}`, { cache: 'no-store' })).text();
      if (!(await wg.useExample(e.id))) throw new Error(`${e.id}: the example could not be placed`);
      const recs = (se.serializationEngine.planRecordsOf() as any[]).filter((r) => r?.attrs?.wargameExample === e.id);
      const planOf = (r: any) => String(r?.attrs?.pbPlanId ?? '');
      const pids = [...new Set(recs.map(planOf).filter(Boolean))];
      const reports: Record<string, unknown> = {};
      try {
        if (pids.length) {
          for (const pid of pids) reports[pid] = await checkSettled(tab, recs.filter((r) => !planOf(r) || planOf(r) === pid), `${e.id} ${pid}`);
        } else reports.own = await checkSettled(tab, recs, e.id);
      } catch (err) {
        skipped.push(`${e.id} (${err instanceof Error ? err.message : String(err)})`);
        console.warn(`[terrain-checks] ${e.id} left out: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      // the plan file's own ids, not the placement's
      const fileIds = new Set<string>();
      for (const ov of JSON.parse(planText)?.poObj?.plnOrdrOverlay ?? []) for (const s of ov?.plnOrdrSymbolSet ?? []) fileIds.add(String(s?.plnOrdrSymbolPK?.plnOrdrSymbolId ?? ''));
      const suffix = placementSuffix(recs, fileIds);
      if (!suffix) console.warn(`[terrain-checks] ${e.id}: the map ids do not read as the plan file's ids plus one placement id; kept as they are`);
      const kept = suffix ? JSON.parse(JSON.stringify(reports).split(`-${suffix}`).join('')) : reports;
      const body = {
        format: 'pams8-wargame-terrain-checks', version: 1, id: e.id, planSha: await sha256(planText),
        checked: new Date().toISOString(), bundleBuilt, tab: ts.state, cacheTiles: capRun, symbols: recs.length, reports: kept,
      };
      const res = await fetch(`${o.to.replace(/\/+$/, '')}/checks`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': o.token }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`${e.id}: the receiver said ${res.status} ${await res.text()}`);
      done.push(e.id);
      console.log(`[terrain-checks] ${e.id}: ${Object.keys(reports).length} course check${Object.keys(reports).length > 1 ? 's' : ''} sent (${Math.round(performance.now() - t0)} ms)`);
    }
    await fetch(`${o.to.replace(/\/+$/, '')}/done`, { method: 'POST', headers: { 'x-token': o.token } }).catch(() => null);
  } finally {
    wg.clearExample();
    if (capWas != null) cache._capacity = capWas;
  }
  if (skipped.length) console.warn(`[terrain-checks] left out: ${skipped.join('; ')}`);
  return done;
}
