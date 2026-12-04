// WargameTracks.ts -- the units' tracks over the run's window (GET /runs/{id}/tracks, 4 Dec 2026): where a track puts
// its unit at a clock time, the way gone by then, the clock's hours along a way, the bearing at its end, and Play's
// next clock time. Pure (no ArcGIS): WargameMap draws from it and tools/wargame-test checks it.
//
// The service reads its own picture (GET state) at every step of the window and keeps a point where the way turns, the
// unit stops or starts, or its state changes; between two points the unit goes straight at an even pace. So what the
// map plays is the picture the clock shows, not a second model of the moves.

import type { LonLat, Track } from './WargameContract';

/** A track's key, as the picture's units carry it: side, id and move. */
export function trackKey(side: string, id: string, move?: string): string {
  return `${side}|${id}|${move ?? ''}`;
}

/** Where a track puts its unit at h and its state then; null when h is outside the track (the unit not in the picture). */
export function trackAt(t: Track, h: number): { at: LonLat; state: string } | null {
  const p = t.points;
  const eps = 1e-6;
  if (!p.length || !Number.isFinite(h) || h < p[0].h - eps || h > p[p.length - 1].h + eps) return null;
  for (let i = 0; i + 1 < p.length; i++) {
    if (h > p[i + 1].h + eps) continue;
    if (Math.abs(h - p[i + 1].h) <= eps) return { at: p[i + 1].at, state: p[i + 1].state };
    const f = p[i + 1].h > p[i].h ? (h - p[i].h) / (p[i + 1].h - p[i].h) : 0;
    return { at: lerp(p[i].at, p[i + 1].at, f), state: p[i].state };
  }
  return { at: p[0].at, state: p[0].state };
}

/** The way gone by h: the places up to h and the unit's place at h (none before the track starts; all of it after). */
export function goneBy(t: Track, h: number): LonLat[] {
  const p = t.points;
  if (!p.length || h < p[0].h) return [];
  const out: LonLat[] = [];
  for (const q of p) {
    if (q.h > h) break;
    push(out, q.at);
  }
  const head = trackAt(t, h);
  if (head) push(out, head.at);
  return out;
}

/** The whole way as a line, a place repeated (a wait) once. */
export function wayOf(t: Track): LonLat[] {
  const out: LonLat[] = [];
  for (const q of t.points) push(out, q.at);
  return out;
}

/** Whether the unit moves at all on this track (its way longer than minM). */
export function moves(t: Track, minM = 25): boolean {
  const w = wayOf(t);
  let m = 0;
  for (let i = 1; i < w.length; i++) m += distM(w[i - 1], w[i]);
  return m > minM;
}

/**
 * The clock's hours along the way: where the unit is at each tick it is moving (none where it waits or has arrived, so
 * the marks never pile up at a place).
 */
export function tickMarks(t: Track, ticks: number[]): Array<{ h: number; at: LonLat }> {
  const out: Array<{ h: number; at: LonLat }> = [];
  for (const h of ticks) {
    const a = trackAt(t, h);
    if (a && a.state === 'moving') out.push({ h, at: a.at });
  }
  return out;
}

/** The bearing of the way's last leg that goes anywhere, degrees clockwise from north (null: the unit never moves). */
export function endBearing(t: Track): number | null {
  const w = wayOf(t);
  for (let i = w.length - 1; i > 0; i--) {
    if (distM(w[i - 1], w[i]) > 1) return bearing(w[i - 1], w[i]);
  }
  return null;
}

/**
 * Play's next clock time: speedH clock hours a second, dtMs since the last frame (slow frames keep the pace; a long
 * pause, a hidden tab, counts as a second at most); done once the window's end is reached.
 */
export function playStep(h: number, dtMs: number, speedH: number, toH: number): { h: number; done: boolean } {
  const dt = Math.max(0, Math.min(dtMs, 1000)) / 1000;
  const next = h + dt * Math.max(0, speedH);
  return next >= toH - 1e-9 ? { h: toH, done: true } : { h: next, done: false };
}

/** Play's speeds offered on the clock, clock hours a second, with their words. */
export const PLAY_SPEEDS: Array<{ h: number; label: string }> = [
  { h: 0.25, label: '15 min/s' },
  { h: 0.5, label: '30 min/s' },
  { h: 1, label: '1 h/s' },
  { h: 2, label: '2 h/s' },
  { h: 4, label: '4 h/s' },
  { h: 8, label: '8 h/s' },
];

const lerp = (a: LonLat, b: LonLat, f: number): LonLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

function push(out: LonLat[], p: LonLat): void {
  const l = out[out.length - 1];
  if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
}

/** Metres on a local flat earth (the tracks' own measure). */
export function distM(a: LonLat, b: LonLat): number {
  const c = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 111320 * c, (a[1] - b[1]) * 110574);
}

function bearing(a: LonLat, b: LonLat): number {
  const c = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const deg = (Math.atan2((b[0] - a[0]) * c, b[1] - a[1]) * 180) / Math.PI;
  return (deg + 360) % 360;
}
