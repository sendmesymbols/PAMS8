// terrain-stub.mjs -- the Mercator helpers of MS/Engines/GroundGuide/TerrainTileCache.ts, for Node (see hooks.mjs).
const MERC_ORIGIN = 20037508.342789244;
export function lngLatToMercator(lng, lat) {
  const x = (lng * MERC_ORIGIN) / 180;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const y = (Math.log(Math.tan(((90 + clamped) * Math.PI) / 360)) / (Math.PI / 180)) * (MERC_ORIGIN / 180);
  return [x, y];
}
export function mercatorToLngLat(x, y) {
  return [(x * 180) / MERC_ORIGIN, (Math.atan(Math.exp((y * Math.PI) / MERC_ORIGIN)) * 360) / Math.PI - 90];
}
