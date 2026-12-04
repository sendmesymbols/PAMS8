// hooks.mjs -- loads the library's TypeScript for run.mjs: an import without an extension is tried again with '.ts'
// (as tools/movement-test/hooks.mjs), and GroundGuide's TerrainTileCache.ts (parameter properties: Node cannot strip
// them) is swapped for terrain-stub.mjs, which carries the two Mercator helpers GroundGuideSampling uses.
const STUB = new URL('./terrain-stub.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (/(^|\/)TerrainTileCache(\.ts)?$/.test(specifier)) return { url: STUB, shortCircuit: true };
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && (specifier.startsWith('.') || specifier.startsWith('/')) && !specifier.endsWith('.ts')) {
      return next(`${specifier}.ts`, context);
    }
    throw err;
  }
}
