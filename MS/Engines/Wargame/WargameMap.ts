// WargameMap.ts -- the Wargame's map layer `ms-wargame`: the En bands at the clock time (likely filled, possible
// outlined), where the units are then, and the open finding's ways and marks. Positions come as [lon, lat]; the layer
// is in WGS 84 and the view projects it, in 2D and 3D. Rebuilt on the host's view switch, removed on disable.

import Graphic from '@arcgis/core/Graphic';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Point from '@arcgis/core/geometry/Point';
import Polygon from '@arcgis/core/geometry/Polygon';
import Polyline from '@arcgis/core/geometry/Polyline';
import type { Finding, LonLat, RunState } from './WargameContract';

export const WARGAME_LAYER_ID = 'ms-wargame';

const EN = [229, 72, 77];
const OWN = [79, 160, 230];
const WGS = { wkid: 4326 };

const rgba = (c: number[], a: number) => [c[0], c[1], c[2], a];

// Phase 3 (sight): stretches of an En approach an Own sensor sees (amber), stretches of an Own move the En sees
// (orange, dashed), and the marks the sight findings carry: an Own OP or post (triangle), a site the service proposes
// for one (hollow circle), an En OP (red triangle), a drone's launch site and orbit (square, hollow square).
const SEEN = [240, 180, 40];
const EXPOSED = [245, 120, 40];
const LINE_STYLE: Record<string, { c: number[]; width: number; dash: string }> = {
  seen: { c: SEEN, width: 5, dash: 'solid' },
  exposed: { c: EXPOSED, width: 5, dash: 'dash' },
};
const MARK_STYLE: Record<string, { style: string; size: number; c: number[]; hollow?: boolean }> = {
  sensor: { style: 'triangle', size: 13, c: OWN },
  look: { style: 'circle', size: 14, c: OWN, hollow: true },
  'en-sensor': { style: 'triangle', size: 13, c: EN },
  drone: { style: 'square', size: 11, c: OWN },
  'drone-orbit': { style: 'square', size: 16, c: OWN, hollow: true },
};

/** Label text in a map label: plain, short. */
const short = (s: string | undefined, n = 40) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export class WargameMap {
  private _layer: GraphicsLayer | null = null;
  private _view: any = null;
  private _state: RunState | null = null;
  private _finding: Finding | null = null;

  constructor(private readonly _getView: () => any) {}

  /** Draw the picture at a clock time and the open finding (either may be null). */
  draw(state: RunState | null, finding: Finding | null): void {
    this._state = state;
    this._finding = finding;
    this._paint();
  }

  /** The host switched views (2D / 3D): the layer moves to the new view's map. */
  onViewChanged(): void {
    this._detach();
    this._paint();
  }

  clear(): void {
    this._state = null;
    this._finding = null;
    this._layer?.removeAll();
  }

  destroy(): void {
    this._detach();
    this._layer?.destroy();
    this._layer = null;
  }

  private _detach(): void {
    if (this._layer && this._view?.map) {
      try { this._view.map.remove(this._layer); } catch { /* the map is gone */ }
    }
    this._view = null;
  }

  private _ensure(): GraphicsLayer | null {
    const view = this._getView();
    if (!view?.map) return null;
    if (!this._layer) this._layer = new GraphicsLayer({ id: WARGAME_LAYER_ID, title: 'Wargame', listMode: 'hide' } as any);
    if (this._view !== view) {
      this._detach();
      this._view = view;
      view.map.add(this._layer);
    }
    return this._layer;
  }

  private _paint(): void {
    if (!this._state && !this._finding) {
      this._layer?.removeAll();
      return;
    }
    const layer = this._ensure();
    if (!layer) return;
    const g: Graphic[] = [];
    const ring = (r: LonLat[]) => new Polygon({ rings: [r.map((p) => [p[0], p[1]])], spatialReference: WGS });
    const line = (l: LonLat[]) => new Polyline({ paths: [l.map((p) => [p[0], p[1]])], spatialReference: WGS });
    const pt = (p: LonLat) => new Point({ x: p[0], y: p[1], spatialReference: WGS });
    const label = (p: LonLat, text: string, color: number[]) => new Graphic({
      geometry: pt(p),
      symbol: { type: 'text', text, color: [255, 255, 255, 0.85], haloColor: rgba(color, 0.85), haloSize: 1.5, yoffset: 10,
        font: { size: 9, weight: 'bold', family: 'Arial' } } as any,
    });
    for (const b of this._state?.bands ?? []) {
      const c = b.side === 'en' ? EN : OWN;
      if (b.possible.length >= 4) {
        g.push(new Graphic({ geometry: ring(b.possible), symbol: { type: 'simple-fill', color: rgba(c, 0.07), outline: { color: rgba(c, 0.9), width: 1.5, style: 'dash' } } as any,
          attributes: { kind: 'possible', option: b.option ?? '' } }));
      }
      if (b.likely.length >= 4) {
        g.push(new Graphic({ geometry: ring(b.likely), symbol: { type: 'simple-fill', color: rgba(c, 0.22), outline: { color: rgba(c, 0.9), width: 1 } } as any,
          attributes: { kind: 'likely', option: b.option ?? '' } }));
        const top = b.likely.reduce((a, p) => (p[1] > a[1] ? p : a), b.likely[0]);
        g.push(label(top, `${short(b.label, 24)}: likely / possible by ${short(this._state?.clock, 10)}`, c));
      }
    }
    const f = this._finding;
    for (const l of f?.map?.lines ?? []) {
      if (!l.line || l.line.length < 2) continue;
      const ls = LINE_STYLE[l.style ?? ''];
      const c = ls ? ls.c : /^en/.test(l.style ?? '') ? EN : OWN;
      g.push(new Graphic({ geometry: line(l.line), symbol: { type: 'simple-line', color: rgba(c, ls ? 0.8 : 0.95), width: ls?.width ?? 3, style: ls?.dash ?? (/^en/.test(l.style ?? '') ? 'short-dash' : 'solid') } as any }));
      if (l.label) g.push(label(l.line[Math.floor(l.line.length / 2)], short(l.label), c));
    }
    for (const p of f?.map?.polys ?? []) {
      if (!p.ring || p.ring.length < 4) continue;
      g.push(new Graphic({ geometry: ring(p.ring), symbol: { type: 'simple-fill', color: rgba(EN, 0.06), outline: { color: rgba(EN, 0.8), width: 1.2, style: 'dash' } } as any }));
    }
    for (const m of f?.map?.marks ?? []) {
      const ms = MARK_STYLE[m.style ?? ''];
      const sym = ms
        ? { type: 'simple-marker', style: ms.style, size: ms.size, color: ms.hollow ? [0, 0, 0, 0] : rgba(ms.c, 0.95), outline: { color: ms.hollow ? rgba(ms.c, 1) : [255, 255, 255, 0.95], width: ms.hollow ? 2.5 : 1.5 } }
        : { type: 'simple-marker', style: 'diamond', size: 11, color: [255, 255, 255, 0.95], outline: { color: [20, 24, 29, 1], width: 1.5 } };
      g.push(new Graphic({ geometry: pt(m.at), symbol: sym as any }));
      if (m.label) g.push(label(m.at, short(m.label), ms ? ms.c : [20, 24, 29]));
    }
    for (const u of this._state?.units ?? []) {
      const c = u.side === 'en' ? EN : OWN;
      g.push(new Graphic({ geometry: pt(u.at), symbol: { type: 'simple-marker', style: 'circle', size: u.state === 'moving' ? 10 : 8,
        color: rgba(c, u.state === 'waiting' ? 0.45 : 0.95), outline: { color: [255, 255, 255, 0.9], width: 1.2 } } as any }));
      g.push(label(u.at, `${short(u.label, 20)} (${u.state})`, c));
    }
    layer.removeAll();
    layer.addMany(g);
  }
}
