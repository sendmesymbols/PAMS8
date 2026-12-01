/**
 * SerializationEngine.ts
 *
 * Singleton responsible for all Plan file serialization and deserialization.
 * Owns savePlanToFile / loadPlanFromFile and every private helper that supports
 * them (geometry conversion, amplifier normalization, drawEss builders, etc.).
 *
 * Uses EngineLogger for all log output.
 *
 * Initialize via:
 *   SerializationEngine.getInstance().start(layerManager, loadSymbolCallback);
 *
 * Then call via:
 *   engine.serializationEngine.savePlanToFile();
 *   engine.serializationEngine.loadPlanFromFile();
 */

import Graphic from '@arcgis/core/Graphic';
import * as webMercatorUtils from '@arcgis/core/geometry/support/webMercatorUtils';

import GraphicsLayerManager, {
  LAYER_NAMES,
  LEGACY_MIL_SYMBOLS_LAYER_ID,
} from '../../Managers/GraphicsLayerManager';
import EngineLogger from '../../Support/EngineLogger';
import Plan from './Plan.ts';
import symbolData from '../../Data/Symbols.json';
import ContextMenuManager, { ContextMenuItem } from '../../Managers/ContextMenuManager';
import settingsData from '../../Data/Settings.json';

type LoadSymbolCallback = (data: any) => unknown;
type LoadTemplateCallback = (data: any) => void;

class SerializationEngine {
  // ── Singleton ────────────────────────────────────────────────────────────
  private static _instance: SerializationEngine | null = null;
  private static readonly ENGINE_NAME = 'Serialization Engine';

  private _layerManager: GraphicsLayerManager | null = null;
  private _onLoadSymbol: LoadSymbolCallback | null = null;
  private _onLoadTemplate: LoadTemplateCallback | null = null;

  private constructor() {}

  public static getInstance(): SerializationEngine {
    if (!SerializationEngine._instance) {
      SerializationEngine._instance = new SerializationEngine();
    }
    return SerializationEngine._instance;
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  public start(
    layerManager: GraphicsLayerManager,
    onLoadSymbol: LoadSymbolCallback,
    onLoadTemplate?: LoadTemplateCallback,
  ): void {
    this._layerManager = layerManager;
    this._onLoadSymbol = onLoadSymbol;
    this._onLoadTemplate = onLoadTemplate ?? null;
    EngineLogger.success(SerializationEngine.ENGINE_NAME, 'Plan serialization initialized');
  }

  // ── Public API ───────────────────────────────────────────────────────────

  /** What other engines keep inside a plan file (`pamsExtras.<key>`), by key. */
  private _planExtras = new Map<string, { save: () => unknown; load: (data: unknown) => void }>();

  /**
   * Let another engine keep its own data inside the plan file: Save Plan writes `save()` under `pamsExtras.<key>`
   * (left out when it returns null or undefined), Load Plan hands it back to `load()` after the symbols. Returns a
   * function that takes the registration off. Hosts that read plan files see one more top-level key, as with the
   * Deployment Mgr's `pamsOrigin`.
   */
  public registerPlanExtra(key: string, handlers: { save: () => unknown; load: (data: unknown) => void }): () => void {
    this._planExtras.set(key, handlers);
    return () => {
      if (this._planExtras.get(key) === handlers) this._planExtras.delete(key);
    };
  }

  /** Hand each registered engine its part of a loaded plan document. */
  private _loadPlanExtras(parsed: any): void {
    const ex = parsed?.pamsExtras;
    if (!ex || typeof ex !== 'object') return;
    for (const [key, data] of Object.entries(ex)) {
      const h = this._planExtras.get(key);
      if (!h) continue;
      try {
        h.load(data);
      } catch (err) {
        EngineLogger.error(SerializationEngine.ENGINE_NAME, `Plan extra "${key}" could not be loaded: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** Download all graphics as a Plan JSON file. */
  public savePlanToFile(filename?: string): void {
    if (!this._layerManager) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Save plan failed: engine not initialized');
      return;
    }

    EngineLogger.nextStep(SerializationEngine.ENGINE_NAME, 'Saving plan to file');
    try {
      const built = this.planDocument();
      if (!built) return;
      this._downloadJSON(built.doc, filename ?? `pams8_plan_${Date.now()}.json`);
      EngineLogger.success(
        SerializationEngine.ENGINE_NAME,
        `Plan saved — ${built.symbols} symbols across ${built.overlays} overlays`,
      );
    } catch (err) {
      EngineLogger.error(
        SerializationEngine.ENGINE_NAME,
        `Save plan failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Every symbol on the map as a Plan document (what Save Plan writes), with the counts. A symbol placed by the
   * Deployment Mgr's Intelligent Deployment keeps its plan roles (`pbRole`, `pbRecipe`, `pbPlanId`, `pbMeta`) in its
   * drawEss as `PB`, so Check my plan reads a saved and opened plan as built (Load Plan puts them back).
   */
  public planDocument(): { doc: any; symbols: number; overlays: number } | null {
    if (!this._layerManager) return null;
    {
      const planId = Date.now();
      const plan = new Plan(Plan.createDefaultObject(planId));
      const layerIds = [
        LAYER_NAMES.TACT,
        LAYER_NAMES.TACT_PT,
        LAYER_NAMES.FORCE,
        LEGACY_MIL_SYMBOLS_LAYER_ID,
      ];
      let overlaySeq = 1;
      let totalSymbols = 0;

      for (const layerId of layerIds) {
        const layer = this._layerManager.getOrCreateLayer(layerId) as any;
        if (!layer?.graphics?.length) continue;

        const overlayId = this._generateUUID();
        const symbols: ReturnType<typeof Plan.createSymbol>[] = [];

        (layer.graphics as any).forEach((g: Graphic) => {
          try {
            const drawEssObj = this._buildPlanDrawEss(g);
            if (!drawEssObj) return;
            // Pin-to-Screen state (ScreenAnchorEngine) — attribute-level, since
            // drawEssentials is rebuilt from scratch by symbol classes on load.
            if (g.attributes?.pinned === true) {
              drawEssObj.PINNED = true;
              drawEssObj.PIN_X_PCT = g.attributes.xPct;
              drawEssObj.PIN_Y_PCT = g.attributes.yPct;
            }
            // a built plan's roles (Deployment Mgr, Intelligent Deployment): kept so Check my plan reads it as built
            if (g.attributes?.pbRole) {
              drawEssObj.PB = { role: g.attributes.pbRole, recipe: g.attributes.pbRecipe ?? null, planId: g.attributes.pbPlanId ?? null, meta: g.attributes.pbMeta ?? null, ...(g.attributes.deploymentName ? { name: g.attributes.deploymentName } : {}) };
            }
            const symbolId = g.attributes?.id || this._generateUUID();
            symbols.push(
              Plan.createSymbol(planId, overlayId, symbolId, JSON.stringify(drawEssObj)),
            );
          } catch (err) {
            EngineLogger.error(
              SerializationEngine.ENGINE_NAME,
              `Could not serialize graphic: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        });

        if (!symbols.length) continue;
        totalSymbols += symbols.length;

        plan.addOverlay(
          Plan.createOverlay(
            planId,
            overlayId,
            (layer?.title ?? layerId).trim(),
            overlaySeq++,
            symbols,
          ),
        );
      }

      const doc: any = plan.toJSON();
      const extras: Record<string, unknown> = {};
      for (const [key, h] of this._planExtras) {
        try {
          const v = h.save();
          if (v !== null && v !== undefined) extras[key] = v;
        } catch (err) {
          EngineLogger.error(SerializationEngine.ENGINE_NAME, `Plan extra "${key}" could not be saved: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (Object.keys(extras).length) doc.pamsExtras = extras;
      return { doc, symbols: totalSymbols, overlays: overlaySeq - 1 };
    }
  }

  /** Open a Plan JSON file and restore all symbols from it. */
  public loadPlanFromFile(): void {
    if (!this._onLoadSymbol) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Load plan failed: engine not initialized');
      return;
    }

    EngineLogger.nextStep(SerializationEngine.ENGINE_NAME, 'Loading plan from file');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const parsed = JSON.parse(evt.target?.result as string);
          if (!Plan.isPlanDocument(parsed)) {
            EngineLogger.error(
              SerializationEngine.ENGINE_NAME,
              'File does not appear to be a valid Plan document',
            );
            return;
          }
          let loaded = 0;
          for (const overlay of parsed.poObj.plnOrdrOverlay) {
            for (const sym of overlay.plnOrdrSymbolSet) {
              if (sym.isDelete === 'Y') continue;
              this._loadPlanSymbol(sym.drawEss, sym.plnOrdrSymbolPK.plnOrdrSymbolId);
              loaded++;
            }
          }
          EngineLogger.success(
            SerializationEngine.ENGINE_NAME,
            `Loaded ${loaded} symbols from plan`,
          );
          this._loadPlanExtras(parsed);
        } catch (err) {
          EngineLogger.error(
            SerializationEngine.ENGINE_NAME,
            `Failed to parse plan file: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  /**
   * Load symbols from a pre-parsed PlanDocument, applying an optional coordinate
   * transform to every point. Used by DeploymentBuilderEngine to offset/rotate
   * plan symbols to a chosen anchor position without touching the file-picker flow.
   *
   * @param planDoc  - Already-parsed JSON matching Plan.isPlanDocument()
   * @param coordTransform - Optional function called for every {x, y} coordinate
   *   (in WGS84 degrees). Return a new {x, y} to apply offset / rotation.
   * @param opts.onLoaded - Called per symbol with the graphic the load produced
   *   (null if the host callback returns none) and the id it was given.
   * @returns Number of symbols loaded, or -1 if the document is invalid.
   */
  public loadPlanSymbolsFromData(
    planDoc: any,
    coordTransform?: (pt: { x: number; y: number }) => { x: number; y: number },
    opts?: { onLoaded?: (graphic: Graphic | null, id: string) => void },
  ): number {
    if (!this._onLoadSymbol) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'loadPlanSymbolsFromData: engine not initialized');
      return -1;
    }
    if (!Plan.isPlanDocument(planDoc)) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'loadPlanSymbolsFromData: not a valid Plan document');
      return -1;
    }

    const applyTransform = (p: any): any => {
      if (!p || p.x == null || p.y == null || !coordTransform) return p;
      const moved = coordTransform({ x: p.x, y: p.y });
      return { ...p, x: moved.x, y: moved.y };
    };

    let loaded = 0;
    const placementId = this._generateUUID();
    for (const overlay of planDoc.poObj.plnOrdrOverlay) {
      for (const sym of overlay.plnOrdrSymbolSet) {
        if (sym.isDelete === 'Y') continue;
        try {
          const sourceSymbolId = sym.plnOrdrSymbolPK.plnOrdrSymbolId;
          const drawEssObj = JSON.parse(sym.drawEss);
          const pinned = drawEssObj?.PINNED === true;
          const normalizedDrawEss = Plan.normalizeDrawEssForRuntime(drawEssObj);
          const amplifier: any = normalizedDrawEss?.AMPLIFIER ?? {};
          if (normalizedDrawEss?.SIDC && !amplifier.SIDC) amplifier.SIDC = normalizedDrawEss.SIDC;

          const de: any = { ...normalizedDrawEss };

          // Patch WGS1SP tags → explicit wkid 4326, then apply caller's transform
          if (de.GEOM?.sp === 'WGS1SP') {
            de.GEOM = applyTransform(this._patchPlanPoint(de.GEOM));
          }
          if (Array.isArray(de.CTRL_PTS)) {
            de.CTRL_PTS = de.CTRL_PTS.map((p: any) => applyTransform(this._patchPlanPoint(p)));
          }
          if (de.BASE_LN_PTS) {
            de.BASE_LN_PTS = {
              startPt: applyTransform(this._patchPlanPoint(de.BASE_LN_PTS.startPt)),
              midPt:   applyTransform(this._patchPlanPoint(de.BASE_LN_PTS.midPt)),
              endPt:   applyTransform(this._patchPlanPoint(de.BASE_LN_PTS.endPt)),
            };
          }
          if (de.OPTIONS?.GEOM?.sp === 'WGS1SP') {
            de.OPTIONS = { ...de.OPTIONS, GEOM: applyTransform(this._patchPlanPoint(de.OPTIONS.GEOM)) };
          }

          const symbolId = `${sourceSymbolId}-${placementId}`;
          const created = this._onLoadSymbol!({
            id: symbolId,
            sourceSymbolId,
            suppressDrawingLifecycle: true,
            sidc: amplifier?.SIDC || normalizedDrawEss?.SIDC,
            amplifier,
            drawEssentials: de,
            ...(pinned
              ? { pinned: true, xPct: drawEssObj.PIN_X_PCT, yPct: drawEssObj.PIN_Y_PCT }
              : {}),
          });
          opts?.onLoaded?.((created as Graphic | null | undefined) ?? null, symbolId);
          loaded++;
        } catch (err) {
          EngineLogger.error(
            SerializationEngine.ENGINE_NAME,
            `loadPlanSymbolsFromData: failed for symbol ${sym.plnOrdrSymbolPK?.plnOrdrSymbolId}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    EngineLogger.success(
      SerializationEngine.ENGINE_NAME,
      `Deployment: placed ${loaded} symbols from plan`,
    );
    return loaded;
  }

  /**
   * Plan records for these graphics, or for every symbol on the symbol layers (hidden ones too): the drawEss Save Plan
   * writes (lon / lat points), with the graphic's attributes. The Deployment Mgr's Check my plan reads them; nothing
   * is changed.
   */
  public planRecordsOf(graphics?: Graphic[]): { id: string; drawEss: Record<string, any>; attrs: Record<string, any> }[] {
    let list: Graphic[] = graphics ?? [];
    if (!graphics) {
      if (!this._layerManager) return [];
      for (const layerId of [LAYER_NAMES.TACT, LAYER_NAMES.TACT_PT, LAYER_NAMES.FORCE, LEGACY_MIL_SYMBOLS_LAYER_ID]) {
        const layer = this._layerManager.getOrCreateLayer(layerId) as any;
        if (layer?.graphics?.length) list = list.concat(layer.graphics.toArray());
      }
    }
    const out: { id: string; drawEss: Record<string, any>; attrs: Record<string, any> }[] = [];
    for (const g of list) {
      try {
        const de = this._buildPlanDrawEss(g);
        if (de) out.push({ id: String(g.attributes?.id ?? out.length), drawEss: de, attrs: { ...(g.attributes ?? {}), visible: g.visible } });
      } catch { /* a graphic that cannot be written as a plan symbol is left out */ }
    }
    return out;
  }

  /** Serialize a single graphic to a plain JSON-safe PAMS8 object. */
  public saveSymbolToJSON(graphic: Graphic): object {
    const de: any = graphic.attributes?.drawEssentials;
    const amplifier: any = de?.AMPLIFIER;
    const sp = (pt: any) => this._serializePoint(pt);

    const ctrlPts = de?.CTRL_PTS ? de.CTRL_PTS.map(sp) : undefined;
    const baseLnPts = de?.BASE_LN_PTS
      ? {
          startPt: sp(de.BASE_LN_PTS.startPt),
          midPt: sp(de.BASE_LN_PTS.midPt),
          endPt: sp(de.BASE_LN_PTS.endPt),
        }
      : undefined;

    let geom: object | undefined;
    if (de?.GEOM) {
      geom = sp(de.GEOM) ?? undefined;
    } else if (!ctrlPts && !baseLnPts && graphic.geometry?.type === 'point') {
      geom = sp(graphic.geometry) ?? undefined;
    }

    const deJson: any = { ...de };
    delete deJson.SCOPE;
    delete deJson.AMPLIFIER;
    delete deJson.CTRL_PTS;
    delete deJson.BASE_LN_PTS;
    delete deJson.GEOM;
    if (ctrlPts) deJson.CTRL_PTS = ctrlPts;
    if (baseLnPts) deJson.BASE_LN_PTS = baseLnPts;
    if (geom) deJson.GEOM = geom;

    return {
      pams8Version: '2.0',
      type: 'pams8-symbol',
      layerId:
        graphic.origin?.layer?.id ??
        this._layerManager?.getSymbolLayer()?.id ??
        LAYER_NAMES.FORCE,
      id: graphic.attributes?.id,
      sidc: amplifier?.SIDC || de?.SIDC,
      amplifier: amplifier ? { ...amplifier } : {},
      drawEssentials: deJson,
      // Pin-to-Screen state (ScreenAnchorEngine) — attribute-level round-trip.
      ...(graphic.attributes?.pinned === true
        ? {
            pinned: true,
            xPct: graphic.attributes.xPct,
            yPct: graphic.attributes.yPct,
          }
        : {}),
    };
  }

  /** Serialise every graphic across all symbol layers into a JSON array. */
  public exportLayerToJSON(): object[] {
    if (!this._layerManager) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Export failed: engine not initialized');
      return [];
    }
    const result: object[] = [];
    const layerIds = [
      LAYER_NAMES.TACT,
      LAYER_NAMES.TACT_PT,
      LAYER_NAMES.FORCE,
      LEGACY_MIL_SYMBOLS_LAYER_ID,
    ];
    for (const layerId of layerIds) {
      const layer = this._layerManager.getOrCreateLayer(layerId) as any;
      if (!layer?.graphics) continue;
      (layer.graphics as any).forEach((g: Graphic) => {
        try {
          result.push(this.saveSymbolToJSON(g));
        } catch {
          /* skip */
        }
      });
    }
    return result;
  }

  /** Reconstruct all graphics from a serialised PAMS8 JSON array. */
  public importLayerFromJSON(data: object[]): void {
    if (!this._onLoadSymbol) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Import failed: engine not initialized');
      return;
    }
    data.forEach((item) => this._onLoadSymbol!(item as any));
    EngineLogger.success(SerializationEngine.ENGINE_NAME, `Imported ${data.length} symbols`);
  }

  /** Download all symbols as a PAMS8 JSON file. */
  public saveToFile(filename?: string): void {
    const data = this.exportLayerToJSON();
    this._downloadJSON(data, filename ?? `pams8_symbols_${Date.now()}.json`);
    EngineLogger.success(SerializationEngine.ENGINE_NAME, `Exported ${data.length} symbols`);
  }

  /** Open a file picker; loads from PAMS8 JSON, template, or GeoJSON file. */
  public loadFromFile(): void {
    if (!this._onLoadSymbol) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Load failed: engine not initialized');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.geojson,application/json';
    input.onchange = (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const parsed = JSON.parse(evt.target?.result as string);
          if (parsed?.type === 'FeatureCollection') {
            this.importFromGeoJSON(parsed);
          } else if (parsed?.type === 'pams8-template') {
            if (!this._onLoadTemplate) {
              EngineLogger.error(
                SerializationEngine.ENGINE_NAME,
                'Template load failed: no template callback registered',
              );
              return;
            }
            this._onLoadTemplate(parsed);
          } else if (Array.isArray(parsed)) {
            this.importLayerFromJSON(parsed);
          } else {
            this._onLoadSymbol!(parsed);
          }
        } catch (err) {
          EngineLogger.error(
            SerializationEngine.ENGINE_NAME,
            `Failed to parse file: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  /** Export all symbol layers as a standard GeoJSON FeatureCollection. */
  public exportToGeoJSON(): object {
    if (!this._layerManager) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'GeoJSON export failed: engine not initialized');
      return { type: 'FeatureCollection', features: [] };
    }
    const features: any[] = [];
    const layerIds = [
      LAYER_NAMES.TACT,
      LAYER_NAMES.TACT_PT,
      LAYER_NAMES.FORCE,
      LEGACY_MIL_SYMBOLS_LAYER_ID,
    ];
    const sp = (pt: any) => this._serializePoint(pt);

    for (const layerId of layerIds) {
      const layer = this._layerManager.getOrCreateLayer(layerId) as any;
      if (!layer?.graphics) continue;

      (layer.graphics as any).forEach((g: Graphic) => {
        try {
          // Pinned (screen-anchored) graphics carry a screen-position snapshot,
          // not real geography — exclude them from geographic exports.
          if (g.attributes?.pinned === true) return;

          const de: any = g.attributes?.drawEssentials;
          const amplifier = de?.AMPLIFIER;

          let geom: any = g.geometry;
          const wkid = geom?.spatialReference?.wkid;
          if (geom && (wkid === 102100 || wkid === 3857)) {
            geom = webMercatorUtils.webMercatorToGeographic(geom);
          }

          let geoJsonGeom: any = null;
          if (geom?.type === 'point') {
            geoJsonGeom = {
              type: 'Point',
              coordinates: [geom.longitude ?? geom.x, geom.latitude ?? geom.y],
            };
          } else if (geom?.type === 'polyline') {
            geoJsonGeom = {
              type: 'MultiLineString',
              coordinates: geom.paths ?? [],
            };
          } else if (geom?.type === 'polygon') {
            geoJsonGeom = {
              type: 'Polygon',
              coordinates: geom.rings ?? [],
            };
          }

          if (!geoJsonGeom) return;

          const ctrlPts = de?.CTRL_PTS ? de.CTRL_PTS.map(sp) : undefined;
          const baseLnPts = de?.BASE_LN_PTS
            ? {
                startPt: sp(de.BASE_LN_PTS.startPt),
                midPt: sp(de.BASE_LN_PTS.midPt),
                endPt: sp(de.BASE_LN_PTS.endPt),
              }
            : undefined;
          const deGeom = de?.GEOM
            ? sp(de.GEOM)
            : !ctrlPts && !baseLnPts && g.geometry?.type === 'point'
              ? sp(g.geometry)
              : undefined;

          const deJson: any = { ...de };
          delete deJson.AMPLIFIER;
          delete deJson.SCOPE;
          delete deJson.CTRL_PTS;
          delete deJson.BASE_LN_PTS;
          delete deJson.GEOM;
          if (ctrlPts) deJson.CTRL_PTS = ctrlPts;
          if (baseLnPts) deJson.BASE_LN_PTS = baseLnPts;
          if (deGeom) deJson.GEOM = deGeom;

          features.push({
            type: 'Feature',
            geometry: geoJsonGeom,
            properties: {
              pams8: true,
              id: g.attributes?.id,
              layerId,
              sidc: amplifier?.SIDC || de?.SIDC,
              amplifier: amplifier ? { ...amplifier } : {},
              drawEssentials: deJson,
            },
          });
        } catch {
          /* skip */
        }
      });
    }

    return { type: 'FeatureCollection', features };
  }

  /** Reconstruct symbols from a pams8 GeoJSON FeatureCollection. */
  public importFromGeoJSON(geojson: any): void {
    if (!this._onLoadSymbol) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'GeoJSON import failed: engine not initialized');
      return;
    }
    if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, 'Expected a GeoJSON FeatureCollection');
      return;
    }

    let count = 0;
    let failed = 0;
    let skippedForeign = 0;
    for (const feature of geojson.features) {
      try {
        const props = feature.properties ?? {};
        if (!props.pams8) { skippedForeign++; continue; }

        const deData = props.drawEssentials ?? {};
        const deOut: any = { ...deData };
        const geomType = feature.geometry?.type;
        const coords = feature.geometry?.coordinates;
        const toPt = (c: any) =>
          Array.isArray(c) && c[0] != null && c[1] != null
            ? { x: c[0], y: c[1], spatialReference: { wkid: 4326 } }
            : null;

        if (!deOut.GEOM && !deOut.CTRL_PTS && !deOut.BASE_LN_PTS) {
          if (geomType === 'Point') {
            deOut.GEOM = {
              x: coords?.[0],
              y: coords?.[1],
              spatialReference: { wkid: 4326 },
            };
          } else if (geomType === 'LineString') {
            const pts = Array.isArray(coords) ? coords.map(toPt).filter(Boolean) : [];
            if (pts.length) deOut.CTRL_PTS = pts;
          } else if (geomType === 'MultiLineString') {
            const flat: any[] = Array.isArray(coords) ? ([] as any[]).concat(...coords) : [];
            const pts = flat.map(toPt).filter(Boolean);
            if (pts.length) deOut.CTRL_PTS = pts;
          } else if (geomType === 'Polygon') {
            const ring = Array.isArray(coords) ? coords[0] : undefined;
            const pts = Array.isArray(ring) ? ring.map(toPt).filter(Boolean) : [];
            if (pts.length) deOut.CTRL_PTS = pts;
          } else if (geomType === 'MultiPolygon') {
            const ring = Array.isArray(coords) ? coords[0]?.[0] : undefined;
            const pts = Array.isArray(ring) ? ring.map(toPt).filter(Boolean) : [];
            if (pts.length) deOut.CTRL_PTS = pts;
          }
        }

        this._onLoadSymbol!({
          pams8Version: '2.0',
          type: 'pams8-symbol',
          layerId: props.layerId,
          id: props.id,
          sidc: props.sidc,
          amplifier: props.amplifier ?? {},
          drawEssentials: deOut,
        });
        count++;
      } catch (e) {
        failed++;
        EngineLogger.error(SerializationEngine.ENGINE_NAME, `Skipped a GeoJSON feature that failed to import: ${(e as Error)?.message ?? String(e)}`);
      }
    }
    if (count > 0) {
      EngineLogger.success(SerializationEngine.ENGINE_NAME, `Imported ${count} symbols from GeoJSON`);
    }
    if (failed > 0) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, `${failed} feature(s) could not be imported and were skipped`);
    }
    if (count === 0 && skippedForeign > 0) {
      EngineLogger.error(SerializationEngine.ENGINE_NAME, `No PAMS8 symbols imported — ${skippedForeign} feature(s) are not PAMS8 GeoJSON (missing the 'pams8' property)`);
    }
  }

  /** Download all symbols as a standard GeoJSON file. */
  public saveToGeoJSONFile(filename?: string): void {
    const data = this.exportToGeoJSON();
    this._downloadJSON(data, filename ?? `pams8_geojson_${Date.now()}.geojson`);
    EngineLogger.success(SerializationEngine.ENGINE_NAME, 'GeoJSON exported');
  }

  /** Open a file picker and load symbols from a GeoJSON or PAMS8 JSON file. */
  public loadFromGeoJSONFile(): void {
    this.loadFromFile();
  }

  /** Register Save/Load submenu with the given ContextMenuManager. */
  public registerContextMenuItems(contextMenuManager: ContextMenuManager): void {
    contextMenuManager.addDynamicItemProvider(() => {
      if ((settingsData as any).features?.saveLoad === false) return [];
      return [
        {
          id: 'saveload-submenu',
          label: 'Save / Load',
          icon: '<span class="menu-icon-text">⬇</span>',
          children: [
            { id: 'save-all-symbols', label: 'Save All Symbols', icon: '<span class="menu-icon-text">▣</span>', action: () => this.saveToFile() },
            { id: 'load-symbols', label: 'Load Symbols', icon: '<span class="menu-icon-text">⬆</span>', action: () => this.loadFromFile() },
            { id: 'save-plan', label: 'Save Plan', icon: '<span class="menu-icon-text">⌖</span>', action: () => this.savePlanToFile() },
            { id: 'load-plan', label: 'Load Plan', icon: '<span class="menu-icon-text">▣</span>', action: () => this.loadPlanFromFile() },
            { id: 'export-geojson', label: 'Export as GeoJSON', icon: '<span class="menu-icon-text">↥</span>', action: () => this.saveToGeoJSONFile() },
            { id: 'import-geojson', label: 'Import GeoJSON', icon: '<span class="menu-icon-text">↧</span>', action: () => this.loadFromGeoJSONFile() },
          ],
        } as ContextMenuItem,
      ];
    });
  }

  // ── Private — Plan loading ────────────────────────────────────────────────

  private _serializePoint(pt: any): object | null {
    if (!pt) return null;
    return {
      x: pt.x,
      y: pt.y,
      spatialReference: pt.spatialReference?.toJSON?.() ?? pt.spatialReference,
    };
  }

  /**
   * Patch a PlanPoint ({type, x, y, sp:"WGS1SP"}) so that loadSymbolFromJSON's
   * `new Point({x, y, spatialReference})` receives an explicit WGS84 reference.
   */
  private _patchPlanPoint(p: any): any {
    if (!p || p.sp !== 'WGS1SP') return p;
    return { x: p.x, y: p.y, spatialReference: { wkid: 4326 } };
  }

  /**
   * Convert a Plan drawEss JSON string back into the format expected by loadSymbolFromJSON.
   * PlanPoints tagged with sp:"WGS1SP" get an explicit 4326 spatialReference.
   */
  private _loadPlanSymbol(drawEssRaw: string, symbolId: string): void {
    let drawEssObj: any;
    try {
      drawEssObj = JSON.parse(drawEssRaw);
    } catch {
      EngineLogger.error(
        SerializationEngine.ENGINE_NAME,
        `Could not parse drawEss for symbol ${symbolId}`,
      );
      return;
    }

    const normalizedDrawEss = Plan.normalizeDrawEssForRuntime(drawEssObj);
    const amplifier: any = normalizedDrawEss?.AMPLIFIER ?? {};
    if (normalizedDrawEss?.SIDC && !amplifier.SIDC) amplifier.SIDC = normalizedDrawEss.SIDC;

    const de: any = { ...normalizedDrawEss };

    if (de.GEOM?.sp === 'WGS1SP') {
      de.GEOM = this._patchPlanPoint(de.GEOM);
    }
    if (Array.isArray(de.CTRL_PTS)) {
      de.CTRL_PTS = de.CTRL_PTS.map((p: any) => this._patchPlanPoint(p));
    }
    if (de.BASE_LN_PTS) {
      de.BASE_LN_PTS = {
        startPt: this._patchPlanPoint(de.BASE_LN_PTS.startPt),
        midPt:   this._patchPlanPoint(de.BASE_LN_PTS.midPt),
        endPt:   this._patchPlanPoint(de.BASE_LN_PTS.endPt),
      };
    }
    if (de.OPTIONS?.GEOM?.sp === 'WGS1SP') {
      de.OPTIONS = { ...de.OPTIONS, GEOM: this._patchPlanPoint(de.OPTIONS.GEOM) };
    }
    // a built plan's roles (saved as PB): back on the graphic, not in the symbol's drawEssentials
    const pb = de.PB && typeof de.PB === 'object' ? de.PB : null;
    delete de.PB;

    const created = this._onLoadSymbol!({
      id: symbolId,
      sidc: amplifier?.SIDC || normalizedDrawEss?.SIDC,
      amplifier,
      drawEssentials: de,
    }) as Graphic | null | undefined;
    if (pb?.role && created?.attributes) {
      created.attributes.pbRole = pb.role;
      if (pb.recipe) created.attributes.pbRecipe = pb.recipe;
      if (pb.planId) created.attributes.pbPlanId = pb.planId;
      if (pb.meta) created.attributes.pbMeta = pb.meta;
      if (pb.name && !created.attributes.deploymentName) created.attributes.deploymentName = pb.name;
    }
  }

  // ── Private — Plan saving helpers ────────────────────────────────────────

  /**
   * Dispatch to the correct drawEss serializer based on the graphic's SYM_GEO_TYPE.
   * Returns null for graphics that cannot be represented in plan format.
   */
  private _buildPlanDrawEss(graphic: Graphic): Record<string, any> | null {
    const rawDe: any = graphic.attributes?.drawEssentials;
    if (!rawDe) return null;
    const amplifier: any = rawDe?.AMPLIFIER ?? {};
    const geoType: string = rawDe?.SYM_GEO_TYPE ?? '';

    if (geoType === 'FPoint') {
      return this._buildFPointPlanDrawEss(this._enrichDe(rawDe, graphic), amplifier);
    }
    if (geoType === 'Area' || geoType === 'Line') {
      return this._buildAreaLinePlanDrawEss(rawDe, amplifier);
    }
    if (geoType === 'Point') {
      return this._buildPointPlanDrawEss(this._enrichDe(rawDe, graphic), amplifier);
    }
    // Fallback: infer type from geometry shape
    if (rawDe.CTRL_PTS?.length > 0) {
      return this._buildAreaLinePlanDrawEss(rawDe, amplifier);
    }
    if (rawDe.GEOM || graphic.geometry?.type === 'point') {
      const hasUEI = rawDe.UEI === '1' || amplifier?.SIDC?.length > 10;
      const enriched = this._enrichDe(rawDe, graphic);
      if (hasUEI) return this._buildFPointPlanDrawEss(enriched, amplifier);
      return this._buildPointPlanDrawEss(enriched, amplifier);
    }
    return null;
  }

  /**
   * Build drawEss JSON for UEI / milsymbol (FPoint) graphics.
   * OPTIONS uses de.OPTIONS when available (converting any nested GEOM to PlanPoint),
   * or builds the milsymbol options structure from amplifier/de fields.
   */
  private _buildFPointPlanDrawEss(de: any, amplifier: any): Record<string, any> {
    const geom = this._toPlanPoint(de?.GEOM);
    const sidc: string = amplifier?.SIDC || de?.SIDC || '';

    let options: Record<string, any>;
    const existingOpts = de?.OPTIONS;
    if (existingOpts && typeof existingOpts === 'object' &&
        (existingOpts.size !== undefined || existingOpts.symType !== undefined ||
         existingOpts.uniqueDesignation !== undefined || existingOpts.SIDC !== undefined)) {
      options = { ...existingOpts };
      if (options.GEOM && options.GEOM.x != null) {
        options.GEOM = this._toPlanPoint(options.GEOM) ?? options.GEOM;
      }
    } else {
      options = {
        alphaNum: 100,
        size: String(de?.SIZE ?? 25),
        ANGLE: de?.ANGLE ?? 0,
        symType: 'FPoint',
        SIDC: sidc,
        uniqueDesignation:    amplifier?.UNIQUE_DESIG    ?? ' ',
        uniqueDesignationID:  amplifier?.UNIQUE_DESIG_ID ?? '',
        higherFormation:      amplifier?.HIGHER_FORM      ?? '',
        hfid:                 amplifier?.hfid             ?? '',
        staffComments:        amplifier?.STAFF_COM        ?? '',
        additionalInformation: amplifier?.ADDL_INFO       ?? '',
        ECHELON:  de?.ECHELON ?? '00',
        opacity:  de?.opacity ?? 1,
        labelOptions: de?.labelOptions ?? {},
      };
      if (geom) options.GEOM = geom;
    }

    return {
      SYM_GEO_TYPE: 'FPoint',
      SID:      de?.SID      ?? '',
      SYM_NAME: de?.SYM_NAME ?? '',
      OPTIONS:  options,
      GEOM:     geom,
      AMPLIFIER: {},
      UEI:  '1',
      SIDC: sidc,
      labelOptions: de?.labelOptions ?? {},
      opacity: de?.opacity ?? 1,
    };
  }

  /** Build drawEss JSON for Area / Line graphics (including those with BASE_LN_PTS). */
  private _buildAreaLinePlanDrawEss(de: any, amplifier: any): Record<string, any> {
    const geoType: string = de?.SYM_GEO_TYPE ?? 'Area';
    const ctrlPts = (de?.CTRL_PTS as any[])?.map((p: any) => this._toPlanPoint(p)).filter(Boolean) ?? [];
    const sidc: string = amplifier?.SIDC || de?.SIDC || '';
    const result: Record<string, any> = {
      SYM_GEO_TYPE: geoType,
      SID:      de?.SID      ?? '',
      SYM_NAME: de?.SYM_NAME ?? '',
      CTRL_PTS: ctrlPts,
      AMPLIFIER: this._serializeAmplifierForPlan(amplifier),
    };

    const optionals = [
      'DRAW_TYPE', 'ECHELON', 'FACE_GAP',
      'ISFHAND', 'FRHNDSZ', 'FRHNDWDTH',
      'drawExtendType',
    ];
    for (const k of optionals) {
      if (de?.[k] !== undefined) result[k] = de[k];
    }

    if (de?.HEAD_RATIO !== undefined) {
      const hr = de.HEAD_RATIO;
      result.HEAD_RATIO = typeof hr === 'string' ? hr : `${hr}`;
    }
    if (de?.TAIL_FACTOR !== undefined) {
      const tf = de.TAIL_FACTOR;
      result.TAIL_FACTOR = typeof tf === 'string' ? tf : `${tf}`;
    }

    result.SIDC = sidc;
    result.labelOptions = de?.labelOptions ?? {};
    result.opacity = de?.opacity ?? 1;

    if (de?.BASE_LN_PTS) {
      const blp = de.BASE_LN_PTS;
      result.BASE_LN_PTS = {
        startPt: this._toPlanPoint(blp.startPt),
        midPt:   this._toPlanPoint(blp.midPt),
        endPt:   this._toPlanPoint(blp.endPt),
      };
      if (de.BK_LN_DIST_RATIO  !== undefined) result.BK_LN_DIST_RATIO   = de.BK_LN_DIST_RATIO;
      if (de.BK_LN_ANGL_RATIO  !== undefined) result.BK_LN_ANGL_RATIO   = de.BK_LN_ANGL_RATIO;
      if (de.FRNT_LN_ANGL_RATIO !== undefined) result.FRNT_LN_ANGL_RATIO = de.FRNT_LN_ANGL_RATIO;
      if (de.drawExtendType !== undefined) result.drawExtendType = de.drawExtendType;
    }

    return result;
  }

  /** Build drawEss JSON for TacticalPoint (SYM_GEO_TYPE "Point") graphics. */
  private _buildPointPlanDrawEss(de: any, amplifier: any): Record<string, any> {
    const geom = this._toPlanPoint(de?.GEOM);
    const sidc: string = amplifier?.SIDC || de?.SIDC || '';
    const result: Record<string, any> = {
      SYM_GEO_TYPE: 'Point',
      SID:      de?.SID      ?? '',
      SYM_NAME: de?.SYM_NAME ?? '',
    };

    if (de?.SIZE  !== undefined) result.SIZE  = de.SIZE;
    if (de?.ANGLE !== undefined) result.ANGLE = de.ANGLE;

    result.GEOM = geom;
    result.AMPLIFIER = this._serializeAmplifierForPlan(amplifier);

    if (de?.ISFHAND !== undefined) result.ISFHAND = de.ISFHAND;

    result.SIDC = sidc;
    result.labelOptions = de?.labelOptions ?? {};

    if (de?.FRHNDSZ  !== undefined) result.FRHNDSZ  = de.FRHNDSZ;
    if (de?.FRHNDWDTH !== undefined) result.FRHNDWDTH = de.FRHNDWDTH;

    result.opacity = de?.opacity ?? 1;

    return result;
  }

  /**
   * Enrich a DrawEssentials object with data that UEI/milsymbol symbol classes may
   * not store explicitly in drawEssentials but is derivable from the graphic:
   * - GEOM: falls back to graphic.geometry (milsymbol symbols store position there)
   * - SID:  derived from SIDC chars 11-16 when absent (maps to Symbols.json key)
   * - SYM_NAME: looked up in symbolData by SID when absent
   */
  private _enrichDe(de: any, graphic: Graphic): any {
    let out = de;

    if (!out.GEOM && graphic.geometry?.type === 'point') {
      out = { ...out, GEOM: graphic.geometry };
    }

    const sidc: string = out.SIDC || out.AMPLIFIER?.SIDC || '';
    if ((!out.SID || !out.SYM_NAME) && sidc.length >= 16) {
      const sid = sidc.substring(10, 16);
      const entry = (symbolData as any)[sid];
      if (!out.SID)      out = { ...out, SID: sid };
      if (!out.SYM_NAME && entry?.Name) out = { ...out, SYM_NAME: entry.Name };
    }

    return out;
  }

  /**
   * Convert an ArcGIS Point (or plain {x,y}) to the Plan PlanPoint format.
   * Web Mercator coordinates (wkid 102100 / 3857) are converted to WGS84 geographic
   * degrees so the Plan file is consumable by the legacy system (sp:"WGS1SP").
   */
  private _toPlanPoint(pt: any): { type: 'point'; x: number; y: number; sp: string } | null {
    if (!pt || pt.x == null || pt.y == null) return null;
    let x: number = pt.x;
    let y: number = pt.y;
    const wkid = pt.spatialReference?.wkid ?? pt.spatialReference?.latestWkid;
    if (wkid === 102100 || wkid === 3857) {
      [x, y] = webMercatorUtils.xyToLngLat(x, y);
    }
    return { type: 'point', x, y, sp: 'WGS1SP' };
  }

  /**
   * Build the AMPLIFIER block for Area / Line / TacticalPoint symbols.
   * Always emits all 9 required legacy fields with correct defaults.
   * SIDC is intentionally excluded — it lives at the top level of drawEss.
   */
  private _serializeAmplifierForPlan(amplifier: any): Record<string, any> {
    const amp: Record<string, any> = {
      UNIQUE_DESIG:          amplifier?.UNIQUE_DESIG          ?? ' ',
      UNIQUE_DESIG_ID:       amplifier?.UNIQUE_DESIG_ID       ?? '',
      HIGHER_FORM:           amplifier?.HIGHER_FORM            ?? '',
      hfid:                  amplifier?.hfid                   ?? '',
      STAFF_COM:             amplifier?.STAFF_COM              ?? '',
      ADDL_INFO:             amplifier?.ADDL_INFO              ?? '',
      MULTI_LINE_LABEL_TEXT: amplifier?.MULTI_LINE_LABEL_TEXT  ?? '',
      MULTI_LINE_LABEL_COLOR: amplifier?.MULTI_LINE_LABEL_COLOR ?? '#000000',
      MULTI_LINE_LABEL_ALIGN: amplifier?.MULTI_LINE_LABEL_ALIGN ?? 'center',
    };
    if (amplifier?.DTG)              amp.DTG              = amplifier.DTG;
    if (amplifier?.DTGTO)            amp.DTGTO            = amplifier.DTGTO;
    if (amplifier?.TARGET_DESIGNATOR) amp.TARGET_DESIGNATOR = amplifier.TARGET_DESIGNATOR;
    return amp;
  }

  // ── Private — Utilities ──────────────────────────────────────────────────

  private _downloadJSON(data: any, filename: string): void {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  private _generateUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}

export default SerializationEngine;
