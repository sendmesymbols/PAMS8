// WargameExampleMap.ts -- paints an example scenario (WargameExampleScene) on the Wargame's own overlay layer
// `ms-wargame-example`: units as their 2525D icons (milsymbol, window.MS) with the label beside, the area dashed, the
// En options' avenues as red arrows with the share each is given, own moves dashed blue, minefields, demolitions and OPs.
// Nothing here is an ordinary symbol: Gather never reads it, Esc / undo never touch it, and clear() takes it all away.

import Graphic from '@arcgis/core/Graphic';
import Extent from '@arcgis/core/geometry/Extent';
import Point from '@arcgis/core/geometry/Point';
import Polygon from '@arcgis/core/geometry/Polygon';
import Polyline from '@arcgis/core/geometry/Polyline';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import SimpleFillSymbol from '@arcgis/core/symbols/SimpleFillSymbol';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import TextSymbol from '@arcgis/core/symbols/TextSymbol';
import type { ExampleFeature } from './WargameExampleScene';

export const WARGAME_EXAMPLE_LAYER_ID = 'ms-wargame-example';
const WGS84 = { wkid: 4326 };
const ICON_PX = 34;
const OWN: [number, number, number] = [37, 99, 235];
const EN: [number, number, number] = [220, 38, 38];

const halo = (color: number[], size = 9, weight: 'normal' | 'bold' = 'bold') =>
  new TextSymbol({
    text: '', color, haloColor: [255, 255, 255, 0.92], haloSize: 1.5,
    font: { size, family: 'Arial', weight },
  } as any);

export class WargameExampleMap {
  private _layer: GraphicsLayer | null = null;
  private _map: any = null;
  private _icons = new Map<string, PictureMarkerSymbol | null>();
  private _last: ExampleFeature[] | null = null;

  constructor(private readonly _getView: () => any) {}

  /** Draw the features (replacing what was drawn before). */
  show(features: ExampleFeature[]): void {
    this._last = features;
    const view = this._getView();
    const map = view?.map;
    if (!map) return;
    this._ensure(map);
    const L = this._layer!;
    L.removeAll();
    const gs: Graphic[] = [];
    for (const f of features) gs.push(...this._graphics(f));
    L.addMany(gs);
  }

  /**
   * Bring the whole example into view ([xmin, ymin, xmax, ymax] lon / lat) with a margin round it, above the part of
   * the map the board covers at the foot (`coverPx` from the window's bottom).
   */
  fit(ext: [number, number, number, number], coverPx = 0): void {
    const view = this._getView();
    if (!view?.goTo) return;
    const [x0, y0, x1, y1] = ext;
    const dx = Math.max((x1 - x0) * 0.15, 0.01), dy = Math.max((y1 - y0) * 0.15, 0.01);
    // the map's own bottom edge on the page: only what the board hides of the map counts
    let hidden = 0;
    try {
      const r = (view.container as HTMLElement | null)?.getBoundingClientRect();
      if (r && r.height > 0) hidden = Math.min(r.height * 0.7, Math.max(0, coverPx - Math.max(0, window.innerHeight - r.bottom)));
      if (r && r.height > 0) hidden = hidden / r.height; // as a share of the map's height
    } catch { hidden = 0; }
    const ymin = y0 - dy, ymax = y1 + dy;
    const grow = hidden > 0 ? ((ymax - ymin) * hidden) / (1 - hidden) : 0;
    const target = new Extent({ xmin: x0 - dx, ymin: ymin - grow, xmax: x1 + dx, ymax, spatialReference: WGS84 });
    try { void view.goTo(target)?.catch?.(() => undefined); } catch { /* the map move is a nicety */ }
  }

  clear(): void {
    this._last = null;
    this._layer?.removeAll();
  }

  /** The view changed (2D / 3D): draw the same features on the new view's map. */
  onViewChanged(): void {
    if (this._last) this.show(this._last);
  }

  destroy(): void {
    this.clear();
    this._detach();
    this._layer?.destroy();
    this._layer = null;
    this._icons.clear();
  }

  private _ensure(map: any): void {
    if (!this._layer) this._layer = new GraphicsLayer({ id: WARGAME_EXAMPLE_LAYER_ID, title: 'Wargame example', listMode: 'hide', elevationInfo: { mode: 'relative-to-ground', offset: 0 } } as any);
    if (this._map !== map) {
      this._detach();
      map.add(this._layer);
      this._map = map;
    }
  }

  private _detach(): void {
    if (this._map && this._layer) {
      try { this._map.remove(this._layer); } catch { /* the map may be gone */ }
    }
    this._map = null;
  }

  private _icon(sidc: string): PictureMarkerSymbol | null {
    const hit = this._icons.get(sidc);
    if (hit !== undefined) return hit;
    let sym: PictureMarkerSymbol | null = null;
    try {
      const ms = new (window as any).MS.symbol(sidc, { size: ICON_PX });
      ms.getMarker();
      const canvas: HTMLCanvasElement = ms.asCanvas();
      const w = ms.width || canvas.width || ICON_PX, h = ms.height || canvas.height || ICON_PX;
      const a = ms.markerAnchor || { x: w / 2, y: h / 2 };
      sym = new PictureMarkerSymbol({ url: canvas.toDataURL(), width: `${w}px`, height: `${h}px`, xoffset: `${w / 2 - a.x}px`, yoffset: `${a.y - h / 2}px` });
    } catch {
      sym = null;
    }
    this._icons.set(sidc, sym);
    return sym;
  }

  private _text(at: [number, number], text: string, color: number[], opts: { dx?: number; dy?: number; size?: number; align?: 'left' | 'center' | 'right'; weight?: 'normal' | 'bold' } = {}): Graphic {
    const s = halo(color, opts.size ?? 9, opts.weight ?? 'bold');
    s.text = text;
    s.xoffset = opts.dx ?? 0;
    s.yoffset = opts.dy ?? 0;
    s.horizontalAlignment = opts.align ?? 'center';
    return new Graphic({ geometry: new Point({ x: at[0], y: at[1], spatialReference: WGS84 }), symbol: s, attributes: { wargameExample: true } });
  }

  private _graphics(f: ExampleFeature): Graphic[] {
    const attr = { wargameExample: true, kind: f.kind };
    switch (f.kind) {
      case 'area':
        return [new Graphic({
          geometry: new Polygon({ rings: [[...f.ring, f.ring[0]]], spatialReference: WGS84 }),
          symbol: new SimpleFillSymbol({ color: [0, 0, 0, 0], outline: { color: [60, 60, 60, 0.8], width: 1.5, style: 'dash' } }),
          attributes: attr,
        })];
      case 'avenue': {
        const g: Graphic[] = [new Graphic({
          geometry: new Polyline({ paths: [f.line], spatialReference: WGS84 }),
          symbol: new SimpleLineSymbol({ color: [...EN, 0.85], width: 3, style: 'solid', marker: { style: 'arrow', placement: 'end', color: [...EN, 0.95] } } as any),
          attributes: attr,
        })];
        const mid = f.line[Math.floor((f.line.length - 1) / 2)];
        g.push(this._text(mid, f.label, EN, { dy: 10, size: 8.5 }));
        return g;
      }
      case 'onto':
        return [new Graphic({
          geometry: new Point({ x: f.at[0], y: f.at[1], spatialReference: WGS84 }),
          symbol: new SimpleMarkerSymbol({ style: 'x', size: 11, color: [...EN, 1], outline: { color: [...EN, 1], width: 2.5 } }),
          attributes: attr,
        })];
      case 'move':
        return [
          new Graphic({
            geometry: new Polyline({ paths: [f.line], spatialReference: WGS84 }),
            symbol: new SimpleLineSymbol({ color: [...OWN, 0.9], width: 2, style: 'dash', marker: { style: 'arrow', placement: 'end', color: [...OWN, 1] } } as any),
            attributes: attr,
          }),
          this._text(f.line[f.line.length - 1], f.label, OWN, { dy: -14, size: 8, weight: 'normal' }),
        ];
      case 'obstacle': {
        const c = [140, 30, 160];
        const ring = [...f.ring, f.ring[0]];
        const cx = f.ring.reduce((s, p) => s + p[0], 0) / f.ring.length, cy = f.ring.reduce((s, p) => s + p[1], 0) / f.ring.length;
        return [
          new Graphic({
            geometry: new Polygon({ rings: [ring], spatialReference: WGS84 }),
            symbol: new SimpleFillSymbol({ style: 'diagonal-cross', color: [...c, 0.6], outline: { color: [...c, 0.9], width: 1.5, style: f.planned ? 'dash' : 'solid' } }),
            attributes: attr,
          }),
          this._text([cx, cy], f.label, c, { size: 8, weight: 'normal' }),
        ];
      }
      case 'demolition':
        return [
          new Graphic({ geometry: new Point({ x: f.at[0], y: f.at[1], spatialReference: WGS84 }), symbol: new SimpleMarkerSymbol({ style: 'diamond', size: 11, color: [234, 88, 12, 0.9], outline: { color: [255, 255, 255, 1], width: 1 } }), attributes: attr }),
          this._text(f.at, f.label, [180, 60, 0], { dx: 9, align: 'left', size: 8, weight: 'normal' }),
        ];
      case 'sensor':
        return [
          new Graphic({ geometry: new Point({ x: f.at[0], y: f.at[1], spatialReference: WGS84 }), symbol: new SimpleMarkerSymbol({ style: 'triangle', size: 12, color: [...OWN, 0.9], outline: { color: [255, 255, 255, 1], width: 1 } }), attributes: attr }),
          this._text(f.at, f.label, OWN, { dx: 9, align: 'left', size: 8, weight: 'normal' }),
        ];
      case 'unit': {
        const color = f.side === 'en' ? EN : OWN;
        const out: Graphic[] = [];
        if (f.outline) {
          out.push(new Graphic({
            geometry: new Polygon({ rings: [[...f.outline, f.outline[0]]], spatialReference: WGS84 }),
            symbol: new SimpleFillSymbol({ color: [...color, 0.08], outline: { color: [...color, 0.8], width: 1.5 } }),
            attributes: attr,
          }));
        }
        const icon = this._icon(f.sidc) ?? new SimpleMarkerSymbol({ style: f.side === 'en' ? 'diamond' : 'square', size: 14, color: [...color, 0.85], outline: { color: [255, 255, 255, 1], width: 1 } });
        out.push(new Graphic({ geometry: new Point({ x: f.at[0], y: f.at[1], spatialReference: WGS84 }), symbol: icon, attributes: { ...attr, id: f.id, sidc: f.sidc, label: f.label } }));
        out.push(this._text(f.at, f.label, color, { dx: ICON_PX / 2 + 4, dy: 2, align: 'left' }));
        if (f.note) out.push(this._text(f.at, f.note, color, { dx: ICON_PX / 2 + 4, dy: -9, align: 'left', size: 7.5, weight: 'normal' }));
        return out;
      }
    }
  }
}
