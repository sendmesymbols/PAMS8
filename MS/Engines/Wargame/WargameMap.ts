// WargameMap.ts -- the Wargame's map layer `ms-wargame`: the En bands at the clock time (likely filled, possible
// outlined), where the units are then, and the open finding's ways and marks. Positions come as [lon, lat]; the layer
// is in WGS 84 and the view projects it, in 2D and 3D. Rebuilt on the host's view switch, removed on disable.
// Phase 7: while the Report view is open, the Own units are handles to drag ("move a unit and see"), a report's place
// is marked with its error circle, the orders not yet sent are dashed lines, and one click can pick a place.
// 4 Dec 2026 (tracks and Play): with the run's tracks (GET tracks) every unit's way is drawn faint and dashed, solid
// where the unit has been by the clock time, with the clock's hours along it where the unit is moving and an arrow at
// its end; the unit's dot rides at its head. setClock moves the heads and the solid part in place (no redraw), so Play
// runs on the map without asking the service for each moment.

import Graphic from '@arcgis/core/Graphic';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Point from '@arcgis/core/geometry/Point';
import Polygon from '@arcgis/core/geometry/Polygon';
import Polyline from '@arcgis/core/geometry/Polyline';
import type { Finding, LonLat, RunState, RunTracks, Track } from './WargameContract';
import { ticks } from './WargameClock';
import { hClock } from './WargameFormat';
import { endBearing, goneBy, moves, tickMarks, trackAt, trackKey, wayOf } from './WargameTracks';

export const WARGAME_LAYER_ID = 'ms-wargame';

const EN = [229, 72, 77];
const OWN = [79, 160, 230];
const WGS = { wkid: 4326 };

const rgba = (c: number[], a: number) => [c[0], c[1], c[2], a];

// Phase 3 (sight): stretches of an En approach an Own sensor sees (amber), stretches of an Own move the En sees
// (orange, dashed), and the marks the sight findings carry: an Own OP or post (triangle), a site the service proposes
// for one (hollow circle), an En OP (red triangle), a drone's launch site and orbit (square, hollow square; red for
// the En's drones).
const SEEN = [240, 180, 40];
const EXPOSED = [245, 120, 40];
// Phase 4 (obstacles, reserve, supply): an Own obstacle (brown), the supply route and the way round its weakest link
// (green), a casevac run (rose); the En's way after the bridges are blown (red, dotted) and round an obstacle (red,
// dash-dot). Marks: a bridge to blow (red X), another candidate bridge (hollow grey square), where the En meets an
// obstacle (red diamond), the reserve's best sites (hollow blue circles) and where it is now (blue circle), its tasks
// (hollow blue diamond), the supply source (green square), the weakest link (amber X), a medical site (rose cross).
const OBST = [176, 112, 60];
const SUPPLY = [70, 180, 105];
const MED = [225, 80, 120];
const GREY = [150, 156, 164];
// Phase 6 (fires and air): the stretch of an En approach within reach of Own guns (orange), a killing area (orange
// area), a gun area (orange square); an air avenue (the En's red, Own blue, dashed), the stretch of it no AD fire unit
// sees (violet, thick), an Own AD site (blue star) and an En AD unit (red star).
const FIRE = [224, 122, 63];
const GAP = [176, 110, 230];
// Phase 9 (the Own attack): the march from the Assy Area to the FUP (blue, dashed), the assault from the SL onto the Obj
// (blue, thick), the FUP (hollow blue square), the Obj (hollow red diamond); the En counter-attack's way is en-way.
// Phase 10 (the withdrawal): a group's walk back (blue, dashed) and its drive (blue), the En follow-up (red, short dash),
// the line to be clear of by a time (amber, long dash); an EP (blue square), a passage point (hollow blue circle), a
// bridge on the way back (hollow grey square).
// Phase 11 (the crossing): the water obstacle (blue-green, thick), the boats' leg across it (blue, short dash); the bridge
// site (blue square), a crossing place (hollow blue circle), a far-bank place that sees the crossing (hollow red circle).
const WATER = [60, 150, 200];
// Phase 12 (the advance to contact): the axis (blue, long dash), a bound or report line across it (grey); where the
// leading troops make contact (hollow red diamond), the En unit or posn met (red circle), a water feature on the axis
// (blue-green square).
// Phase 13 (the covering troops' battle): a DL (blue, thick, dash-dot), the BHOL (blue, thick), the En follow-up's way
// round a DL's open end (red, dash-dot); a KG (orange area, dashed, as a killing area); a passage point as phase 10's.
// 7 Dec 2026: the styles the service sent with no entry here (they drew in the fallback look): an Own move's way (blue)
// and the place it must beat the En to (amber diamond: "Beat the En here", "E1 / E2 here"), an En option's way (red,
// short dash), the narrowest point of an avenue and a shared defile (brown), a sighting (amber circle), a report and
// its error circle (red, as the Report view draws them), the En's possible reach (as the picture's possible band).
const LINE_STYLE: Record<string, { c: number[]; width: number; dash: string }> = {
  'own-move': { c: OWN, width: 4, dash: 'solid' },
  'en-way': { c: EN, width: 3, dash: 'short-dash' },
  'wdr-foot': { c: OWN, width: 3, dash: 'dash' },
  'wdr-drive': { c: OWN, width: 4, dash: 'solid' },
  'wdr-en': { c: EN, width: 3, dash: 'short-dash' },
  'wdr-clear': { c: SEEN, width: 4, dash: 'long-dash' },
  'atk-march': { c: OWN, width: 3, dash: 'dash' },
  'atk-assault': { c: OWN, width: 5, dash: 'solid' },
  'atk-boats': { c: OWN, width: 4, dash: 'short-dash' },
  // phase 14: an axis of an attack read from its symbols alone (no plan check)
  'atk-read': { c: OWN, width: 3, dash: 'dot' },
  'x-obstacle': { c: WATER, width: 6, dash: 'solid' },
  'adv-axis': { c: OWN, width: 4, dash: 'long-dash' },
  'adv-line': { c: GREY, width: 3, dash: 'solid' },
  'sz-dl': { c: OWN, width: 4, dash: 'dash-dot' },
  'sz-bhol': { c: OWN, width: 5, dash: 'solid' },
  'sz-flank': { c: EN, width: 3, dash: 'dash-dot' },
  seen: { c: SEEN, width: 5, dash: 'solid' },
  exposed: { c: EXPOSED, width: 5, dash: 'dash' },
  'en-way-after': { c: EN, width: 3, dash: 'dot' },
  'en-way-round': { c: EN, width: 3, dash: 'dash-dot' },
  obstacle: { c: OBST, width: 4, dash: 'solid' },
  'supply-route': { c: SUPPLY, width: 3, dash: 'solid' },
  'supply-round': { c: SUPPLY, width: 3, dash: 'dash' },
  casevac: { c: MED, width: 3, dash: 'short-dash' },
  'fire-reach': { c: FIRE, width: 5, dash: 'solid' },
  'air-en': { c: EN, width: 2, dash: 'long-dash' },
  'air-own': { c: OWN, width: 2, dash: 'long-dash' },
  'air-gap': { c: GAP, width: 6, dash: 'solid' },
};
const MARK_STYLE: Record<string, { style: string; size: number; c: number[]; hollow?: boolean }> = {
  need: { style: 'diamond', size: 15, c: SEEN },
  narrows: { style: 'x', size: 15, c: OBST, hollow: true },
  defile: { style: 'square', size: 14, c: OBST, hollow: true },
  sighting: { style: 'circle', size: 13, c: SEEN },
  report: { style: 'diamond', size: 13, c: EN },
  'wdr-ep': { style: 'square', size: 12, c: OWN },
  'wdr-pp': { style: 'circle', size: 13, c: OWN, hollow: true },
  'wdr-br': { style: 'square', size: 13, c: GREY, hollow: true },
  'atk-fup': { style: 'square', size: 13, c: OWN, hollow: true },
  'atk-obj': { style: 'diamond', size: 16, c: EN, hollow: true },
  'x-bridge': { style: 'square', size: 13, c: OWN },
  'x-place': { style: 'circle', size: 12, c: OWN, hollow: true },
  'x-obs': { style: 'circle', size: 15, c: EN, hollow: true },
  'adv-contact': { style: 'diamond', size: 16, c: EN, hollow: true },
  'adv-en': { style: 'circle', size: 12, c: EN },
  'adv-x': { style: 'square', size: 13, c: WATER },
  sensor: { style: 'triangle', size: 13, c: OWN },
  look: { style: 'circle', size: 14, c: OWN, hollow: true },
  'en-sensor': { style: 'triangle', size: 13, c: EN },
  drone: { style: 'square', size: 11, c: OWN },
  'drone-orbit': { style: 'square', size: 16, c: OWN, hollow: true },
  // data gap 2: an En drone (where it is drawn) and the orbit given for it
  'drone-en': { style: 'square', size: 11, c: EN },
  'drone-en-orbit': { style: 'square', size: 16, c: EN, hollow: true },
  demolish: { style: 'x', size: 16, c: EN, hollow: true },
  bridge: { style: 'square', size: 11, c: GREY, hollow: true },
  // 2 Dec 2026: a bridge of unrecorded class a finding asks about (Bridges to confirm)
  ask: { style: 'square', size: 14, c: SEEN, hollow: true },
  'obstacle-meet': { style: 'diamond', size: 11, c: EN },
  'reserve-site': { style: 'circle', size: 15, c: OWN, hollow: true },
  'reserve-now': { style: 'circle', size: 11, c: OWN },
  task: { style: 'diamond', size: 13, c: OWN, hollow: true },
  'supply-source': { style: 'square', size: 12, c: SUPPLY },
  'weak-link': { style: 'x', size: 16, c: SEEN, hollow: true },
  medical: { style: 'cross', size: 15, c: MED, hollow: true },
  guns: { style: 'square', size: 12, c: FIRE },
  'ad-own': { style: 'triangle', size: 14, c: OWN, hollow: true },
  'ad-en': { style: 'triangle', size: 14, c: EN, hollow: true },
};
const POLY_STYLE: Record<string, { c: number[]; fill: number; dash: string }> = {
  'reach-possible': { c: EN, fill: 0.07, dash: 'dash' },
  'report-error': { c: EN, fill: 0.08, dash: 'dash' },
  obstacle: { c: OBST, fill: 0.18, dash: 'solid' },
  'killing-area': { c: FIRE, fill: 0.14, dash: 'dash' },
  'sz-kg': { c: FIRE, fill: 0.14, dash: 'dash' },
};

/** Label text in a map label: plain, short. */
const short = (s: string | undefined, n = 40) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const toLine = (l: LonLat[]) => new Polyline({ paths: [l.map((p) => [p[0], p[1]])], spatialReference: WGS });
const toPt = (p: LonLat) => new Point({ x: p[0], y: p[1], spatialReference: WGS });
/** A unit's dot: bigger while it moves, faint while it waits. */
const dotSymbol = (c: number[], state: string) => ({ type: 'simple-marker', style: 'circle', size: state === 'moving' ? 10 : 8,
  color: rgba(c, state === 'waiting' ? 0.45 : 0.95), outline: { color: [255, 255, 255, 0.9], width: 1.2 } } as any);
const labelSymbol = (text: string, color: number[], size = 9, yoffset = 10) => ({ type: 'text', text, color: [255, 255, 255, 0.85],
  haloColor: rgba(color, 0.85), haloSize: 1.5, yoffset, font: { size, weight: 'bold', family: 'Arial' } } as any);

/** One track on the layer: the solid part gone by the clock time, the unit's dot and its label, moved in place. */
interface DynTrack { t: Track; c: number[]; moving: boolean; trail: Graphic; head: Graphic; label: Graphic; state: string }

/** Phase 7: an Own unit the Report view lets the user drag. */
export interface MapHandle { id: string; label: string; at: LonLat }
/** Phase 7: an order not yet sent: from where the unit is to where it is ordered. */
export interface MapOrder { label: string; from: LonLat; to: LonLat }

/** A ring r metres round p (an equirectangular offset: within a fraction of a per cent at report errors). */
function circle(p: LonLat, r: number): LonLat[] {
  const cos = Math.max(0.01, Math.cos((p[1] * Math.PI) / 180));
  const out: LonLat[] = [];
  for (let k = 0; k <= 36; k++) {
    const a = (k * 10 * Math.PI) / 180;
    out.push([p[0] + (r * Math.sin(a)) / (111320 * cos), p[1] + (r * Math.cos(a)) / 111320]);
  }
  return out;
}

export class WargameMap {
  private _layer: GraphicsLayer | null = null;
  private _view: any = null;
  private _state: RunState | null = null;
  private _finding: Finding | null = null;
  // phase 7
  private _handles: MapHandle[] = [];
  private _orders: MapOrder[] = [];
  private _report: { at: LonLat; errorM: number } | null = null;
  private _drag: { id: string; from: LonLat; at: LonLat } | null = null;
  private _hover: string | null = null;
  private _onDrop: ((id: string, at: LonLat) => void) | null = null;
  private _onPick: ((at: LonLat) => void) | null = null;
  private _evts: Array<{ remove(): void }> = [];
  private _evView: any = null;
  private _hoverSeq = 0;
  private _raf = 0;
  // 4 Dec 2026: the run's tracks, the clock time they are drawn at, and the graphics moved in place
  private _tracks: RunTracks | null = null;
  private _times = true;
  private _h = 0;
  private _dyn: DynTrack[] = [];

  constructor(private readonly _getView: () => any) {}

  /** Phase 7: the Own units to drag (empty: none), and what a drop does. */
  setHandles(handles: MapHandle[], onDrop: ((id: string, at: LonLat) => void) | null): void {
    this._handles = handles;
    this._onDrop = onDrop;
    if (!handles.length) { this._drag = null; this._hover = null; if (!this._onPick) this._cursor(''); }
    this._bind();
    this._paint();
  }

  /** Phase 7: the orders not yet sent, drawn as dashed lines. */
  setOrders(orders: MapOrder[]): void {
    this._orders = orders;
    this._paint();
  }

  /** Phase 7: the report's place and error circle (null: none). */
  setReport(rep: { at: LonLat; errorM: number } | null): void {
    this._report = rep;
    this._paint();
  }

  /** Phase 7: the next click on the map gives a place (cb null cancels). */
  pick(cb: ((at: LonLat) => void) | null): void {
    this._onPick = cb;
    this._cursor(cb ? 'crosshair' : '');
    this._bind();
  }

  get picking(): boolean {
    return !!this._onPick;
  }

  private _cursor(c: string): void {
    try {
      const el = this._getView()?.container as HTMLElement | undefined;
      if (el) el.style.cursor = c;
    } catch { /* no view */ }
  }

  /** Listen on the view while there is something to drag or a place to pick; let go otherwise. */
  private _bind(): void {
    const view = this._getView();
    const want = !!view && (this._handles.length > 0 || !!this._onPick);
    if (!want || this._evView !== view) {
      for (const h of this._evts) { try { h.remove(); } catch { /* gone */ } }
      this._evts = [];
      this._evView = null;
    }
    if (!want || this._evView === view || typeof view.on !== 'function') return;
    this._evView = view;
    const toLonLat = (e: { x: number; y: number }): LonLat | null => {
      try {
        const p = view.toMap({ x: e.x, y: e.y });
        return p && Number.isFinite(p.longitude) ? [p.longitude, p.latitude] : null;
      } catch { return null; }
    };
    this._evts.push(view.on('immediate-click', (e: any) => {
      if (!this._onPick) return;
      const at = toLonLat(e);
      if (!at) return;
      e.stopPropagation();
      const cb = this._onPick;
      this.pick(null);
      cb(at);
    }));
    this._evts.push(view.on('pointer-move', (e: any) => {
      if (!this._handles.length || this._drag || !this._layer) return;
      const seq = ++this._hoverSeq;
      Promise.resolve(view.hitTest(e, { include: [this._layer] })).then((r: any) => {
        if (seq !== this._hoverSeq) return;
        const hit = (r?.results ?? []).find((x: any) => x?.graphic?.attributes?.kind === 'handle');
        this._hover = hit ? String(hit.graphic.attributes.id) : null;
        if (!this._onPick) this._cursor(this._hover ? 'grab' : '');
      }).catch(() => undefined);
    }));
    this._evts.push(view.on('drag', (e: any) => {
      if (e.action === 'start') {
        const h = this._hover ? this._handles.find((x) => x.id === this._hover) : null;
        if (!h || !this._onDrop) return;
        e.stopPropagation();
        this._drag = { id: h.id, from: h.at, at: h.at };
        this._cursor('grabbing');
        return;
      }
      if (!this._drag) return;
      e.stopPropagation();
      const at = toLonLat(e);
      if (at) this._drag.at = at;
      if (e.action === 'end') {
        const d = this._drag;
        this._drag = null;
        this._cursor(this._hover ? 'grab' : '');
        this._paint();
        if (d && (d.at[0] !== d.from[0] || d.at[1] !== d.from[1])) this._onDrop?.(d.id, d.at);
        return;
      }
      if (!this._raf && typeof requestAnimationFrame === 'function') {
        this._raf = requestAnimationFrame(() => { this._raf = 0; this._paint(); });
      }
    }));
  }

  /**
   * 4 Dec 2026: the run's tracks (null: none, the units from the picture as before); times: the clock's hours along
   * each way.
   */
  setTracks(t: RunTracks | null, times = true): void {
    if (t === this._tracks && times === this._times) return;
    this._tracks = t;
    this._times = times;
    this._paint();
  }

  /** 4 Dec 2026: the clock time the tracks are drawn at: their heads and solid parts move in place. */
  setClock(h: number): void {
    if (!Number.isFinite(h)) return;
    this._h = h;
    this._moveTracks();
  }

  /** Draw the picture at a clock time and the open finding (either may be null). */
  draw(state: RunState | null, finding: Finding | null): void {
    this._state = state;
    this._finding = finding;
    this._paint();
  }

  /** The host switched views (2D / 3D): the layer moves to the new view's map. */
  onViewChanged(): void {
    this._detach();
    this._bind();
    this._paint();
  }

  clear(): void {
    this._state = null;
    this._finding = null;
    this._handles = [];
    this._orders = [];
    this._report = null;
    this._drag = null;
    this._tracks = null;
    this._dyn = [];
    this.pick(null);
    this._layer?.removeAll();
  }

  destroy(): void {
    this._handles = [];
    this._onPick = null;
    this._bind();
    if (this._raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._raf);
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
    if (!this._state && !this._finding && !this._handles.length && !this._orders.length && !this._report && !this._tracks) {
      this._dyn = [];
      this._layer?.removeAll();
      return;
    }
    const layer = this._ensure();
    if (!layer) return;
    const g: Graphic[] = [];
    const ring = (r: LonLat[]) => new Polygon({ rings: [r.map((p) => [p[0], p[1]])], spatialReference: WGS });
    const line = toLine;
    const pt = toPt;
    const label = (p: LonLat, text: string, color: number[]) => new Graphic({ geometry: pt(p), symbol: labelSymbol(text, color) });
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
      if (!p.ring || p.ring.length < 3) continue;
      const ps = POLY_STYLE[p.style ?? ''];
      const c = ps ? ps.c : EN;
      // a ring the service sends closed or open: close it for the polygon
      const r = p.ring[0][0] === p.ring[p.ring.length - 1][0] && p.ring[0][1] === p.ring[p.ring.length - 1][1] ? p.ring : [...p.ring, p.ring[0]];
      g.push(new Graphic({ geometry: ring(r), symbol: { type: 'simple-fill', color: rgba(c, ps ? ps.fill : 0.06), outline: { color: rgba(c, 0.85), width: ps ? 2 : 1.2, style: ps?.dash ?? 'dash' } } as any }));
      if (ps && p.label) g.push(label(r[0], short(p.label), c));
    }
    for (const m of f?.map?.marks ?? []) {
      const ms = MARK_STYLE[m.style ?? ''];
      const sym = ms
        ? { type: 'simple-marker', style: ms.style, size: ms.size, color: ms.hollow ? [0, 0, 0, 0] : rgba(ms.c, 0.95), outline: { color: ms.hollow ? rgba(ms.c, 1) : [255, 255, 255, 0.95], width: ms.hollow ? 2.5 : 1.5 } }
        : { type: 'simple-marker', style: 'diamond', size: 11, color: [255, 255, 255, 0.95], outline: { color: [20, 24, 29, 1], width: 1.5 } };
      g.push(new Graphic({ geometry: pt(m.at), symbol: sym as any }));
      if (m.label) g.push(label(m.at, short(m.label), ms ? ms.c : [20, 24, 29]));
    }
    // 4 Dec 2026: each unit's way, faint and dashed ahead, solid where it has been; the clock's hours where it moves,
    // an arrow at its end; its dot and label at the head (moved in place by setClock)
    const tracked = new Set<string>();
    const dyn: DynTrack[] = [];
    if (this._tracks) {
      const tk = ticks(this._tracks.fromH, this._tracks.toH);
      for (const t of this._tracks.tracks) {
        if (!t.points?.length) continue;
        tracked.add(trackKey(t.side, t.id, t.move));
        const c = t.side === 'en' ? EN : OWN;
        const mv = moves(t);
        if (mv) {
          const w = wayOf(t);
          g.push(new Graphic({ geometry: line(w), attributes: { kind: 'way', id: t.id, move: t.move ?? '' },
            symbol: { type: 'simple-line', color: rgba(c, 0.5), width: 2, style: 'dash' } as any }));
          const b = endBearing(t);
          if (b != null) {
            g.push(new Graphic({ geometry: pt(w[w.length - 1]), symbol: { type: 'simple-marker', style: 'triangle', size: 9, angle: b,
              color: rgba(c, 0.75), outline: { color: [255, 255, 255, 0.7], width: 0.8 } } as any }));
          }
          if (this._times) {
            for (const m of tickMarks(t, tk)) {
              g.push(new Graphic({ geometry: pt(m.at), symbol: { type: 'simple-marker', style: 'circle', size: 5, color: [255, 255, 255, 0.9],
                outline: { color: rgba(c, 0.95), width: 1.5 } } as any }));
              g.push(new Graphic({ geometry: pt(m.at), symbol: labelSymbol(hClock(m.h) ?? '', c, 7.5, -10) }));
            }
          }
        }
        dyn.push({ t, c, moving: mv, state: '',
          trail: new Graphic({ symbol: { type: 'simple-line', color: rgba(c, 0.95), width: 3.5, style: 'solid' } as any }),
          head: new Graphic({ symbol: dotSymbol(c, 'waiting') }),
          label: new Graphic({ symbol: labelSymbol('', c) }) });
      }
      for (const d of dyn) if (d.moving) g.push(d.trail);
    }
    for (const u of this._state?.units ?? []) {
      if (tracked.has(trackKey(u.side, u.id, u.move))) continue; // its track's head shows it
      const c = u.side === 'en' ? EN : OWN;
      g.push(new Graphic({ geometry: pt(u.at), symbol: dotSymbol(c, u.state) }));
      g.push(label(u.at, `${short(u.label, 20)} (${u.note ?? u.state})`, c));
    }
    for (const d of dyn) g.push(d.head, d.label);
    this._dyn = dyn;
    this._moveTracks();
    // phase 7: the report's place and error, the orders not yet sent, the Own units to drag
    if (this._report) {
      g.push(new Graphic({ geometry: ring(circle(this._report.at, this._report.errorM)), symbol: { type: 'simple-fill', color: rgba(EN, 0.08), outline: { color: rgba(EN, 0.95), width: 1.5, style: 'dash' } } as any }));
      g.push(new Graphic({ geometry: pt(this._report.at), symbol: { type: 'simple-marker', style: 'diamond', size: 13, color: rgba(EN, 0.95), outline: { color: [255, 255, 255, 0.95], width: 1.5 } } as any }));
      g.push(label(this._report.at, `Reported (within ${Math.round(this._report.errorM)} m)`, EN));
    }
    for (const o of this._orders) {
      g.push(new Graphic({ geometry: line([o.from, o.to]), symbol: { type: 'simple-line', color: rgba(OWN, 0.95), width: 2.5, style: 'dash' } as any }));
      g.push(new Graphic({ geometry: pt(o.to), symbol: { type: 'simple-marker', style: 'circle', size: 12, color: rgba(OWN, 0.95), outline: { color: [255, 255, 255, 0.95], width: 1.5 } } as any }));
      g.push(label(o.to, `Order: ${short(o.label, 24)}`, OWN));
    }
    for (const h of this._handles) {
      const dragging = this._drag?.id === h.id;
      g.push(new Graphic({ geometry: pt(h.at), attributes: { kind: 'handle', id: h.id },
        symbol: { type: 'simple-marker', style: 'circle', size: 18, color: rgba(OWN, dragging ? 0.08 : 0.18), outline: { color: rgba(OWN, 1), width: 2.5 } } as any }));
      if (!dragging) g.push(label(h.at, `${short(h.label, 20)}: drag to move`, OWN));
    }
    if (this._drag) {
      g.push(new Graphic({ geometry: line([this._drag.from, this._drag.at]), symbol: { type: 'simple-line', color: rgba(OWN, 0.95), width: 2.5, style: 'dash' } as any }));
      g.push(new Graphic({ geometry: pt(this._drag.at), symbol: { type: 'simple-marker', style: 'circle', size: 14, color: rgba(OWN, 0.95), outline: { color: [255, 255, 255, 0.95], width: 1.5 } } as any }));
    }
    layer.removeAll();
    layer.addMany(g);
  }

  /** Put each track's head, label and solid part where the clock time puts them (in place: no graphic is added). */
  private _moveTracks(): void {
    const h = this._h;
    for (const d of this._dyn) {
      if (d.moving) {
        const gone = goneBy(d.t, h);
        d.trail.geometry = (gone.length >= 2 ? toLine(gone) : null) as any;
      }
      const at = trackAt(d.t, h);
      if (!at) {
        d.head.geometry = null as any;
        d.label.geometry = null as any;
        continue;
      }
      const p = toPt(at.at);
      d.head.geometry = p;
      d.label.geometry = p;
      if (at.state !== d.state) {
        d.state = at.state;
        d.head.symbol = dotSymbol(d.c, at.state);
        d.label.symbol = labelSymbol(`${short(d.t.label || d.t.id, 20)} (${at.state})`, d.c);
      }
    }
  }
}
