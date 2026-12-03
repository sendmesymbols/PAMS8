// WargameClock.ts -- the battle clock: the run's window as a strip of lanes (En, Own moves, Fires, Air, Supply, Weather,
// Light) with a
// slider for the clock time the board and the map show. Pure: it returns HTML from the service's state (GET
// /runs/{id}/state); every text from the service goes through esc().

import { TONE } from '../GroundGuide/GroundGuideTokens';
import type { LaneItem, RunState } from './WargameContract';
import { esc, hClock } from './WargameFormat';

export interface ClockView {
  fromH: number;
  toH: number;
  h: number;
  state: RunState | null;
  busy: boolean;
  error: string | null;
}

/** The lanes shown, top to bottom, with their words. */
export const LANES: Array<{ key: keyof RunState['lanes']; label: string }> = [
  { key: 'en', label: 'En' },
  { key: 'own', label: 'Own moves' },
  // Phase 6: the time each option's lead is within reach of Own guns (a span); the air alert strike (a moment) or a
  // day of haze or fog that holds close air support (a span over the window)
  { key: 'fires', label: 'Fires' },
  { key: 'air', label: 'Air' },
  // Phase 4: a stock below half (a moment) and out (a span to the window's end)
  { key: 'supply', label: 'Supply' },
  { key: 'weather', label: 'Weather' },
  { key: 'light', label: 'Light' },
];

/** Clock times on the axis: whole hours, thinned to about a dozen ticks. */
export function ticks(fromH: number, toH: number): number[] {
  const span = Math.max(1, toH - fromH);
  const step = [1, 2, 3, 4, 6, 12, 24].find((s) => span / s <= 12) ?? 24;
  const out: number[] = [];
  for (let t = Math.ceil(fromH / step) * step; t <= toH + 1e-9; t += step) out.push(t);
  return out;
}

const CSS = `
.ms-wgc{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:9px;background:#20262e;border:1px solid rgba(255,255,255,.1)}
.ms-wgc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ms-wgc-top b{font-size:15px;color:#fff;min-width:64px}
.ms-wgc-top input[type=range]{flex:1;min-width:200px;accent-color:#8ec1ea}
.ms-wgc-lane{display:grid;grid-template-columns:76px 1fr;align-items:center;gap:8px}
.ms-wgc-lane>span{font-size:12px;color:#c3cbd3;text-align:right}
.ms-wgc-bar{position:relative;height:20px;border-radius:5px;background:#171b21;overflow:hidden}
.ms-wgc-it{position:absolute;top:2px;bottom:2px;border-radius:4px;min-width:3px;font:600 11px/16px system-ui,Segoe UI,Arial,sans-serif;color:#14181d;padding:0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}
.ms-wgc-it[data-fid]{cursor:pointer}
.ms-wgc-rg{position:absolute;top:8px;height:4px;border-radius:2px;background:rgba(255,255,255,.45)}
.ms-wgc-now{position:absolute;top:0;bottom:0;width:2px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.ms-wgc-ax{position:relative;height:14px;margin-left:84px;font-size:11px;color:#9aa4ae}
.ms-wgc-ax span{position:absolute;transform:translateX(-50%);white-space:nowrap}
`;

/** The clock's CSS, for the board to add once. */
export const CLOCK_CSS = CSS;

const FILL: Record<string, string> = {
  night: '#2b3a55', day: '#d9c77a', move: TONE.chk.fill, deadline: TONE.nogo.fill, arrive: TONE.slow.fill, weather: '#7d8c9c',
  'supply-half': TONE.slow.fill, 'supply-out': TONE.nogo.fill,
  fire: '#e07a3f', air: '#8ec1ea', 'air-hold': '#5b6573', ratio: TONE.slow.fill,
};
const FG: Record<string, string> = { night: '#c9d6ee', day: '#14181d', deadline: '#fff', 'supply-out': '#fff', 'air-hold': '#f1f3f6' };

/** The clock as HTML. */
export function clockHtml(c: ClockView): string {
  const span = Math.max(1e-6, c.toH - c.fromH);
  const pct = (h: number) => `${(Math.max(0, Math.min(1, (h - c.fromH) / span)) * 100).toFixed(3)}%`;
  const wid = (a: number, b: number) => `${(Math.max(0, Math.min(1, (Math.min(b, c.toH) - Math.max(a, c.fromH)) / span)) * 100).toFixed(3)}%`;
  const s = c.state;
  const light = s?.light ? ` · ${s.light === 'night' ? 'night' : 'day'}` : '';
  const head = `<div class="ms-wgc-top"><b>${esc(hClock(c.h) ?? 'H')}</b>`
    + `<input type="range" data-clock min="${c.fromH}" max="${c.toH}" step="0.25" value="${c.h}" aria-label="Clock time, hours from H">`
    + `<span class="ms-wg-meta">${c.busy ? 'reading…' : c.error ? esc(c.error) : s ? `the picture at ${esc(s.clock)}${esc(light)}` : 'no picture yet'}</span></div>`;
  const item = (it: LaneItem): string => {
    const kind = it.kind ?? 'move';
    const moment = it.toH <= it.fromH;
    const fill = FILL[kind] ?? TONE.chk.fill;
    const fg = FG[kind] ?? (kind === 'move' ? TONE.chk.fg : '#14181d');
    const left = pct(moment ? it.fromH - span * 0.004 : it.fromH);
    const w = moment ? '6px' : wid(it.fromH, it.toH);
    const when = moment ? hClock(it.fromH) : `${hClock(it.fromH)} to ${hClock(it.toH)}`;
    const lo = it.range ? hClock(it.range[0]) : null, hi = it.range ? hClock(it.range[1]) : null;
    const title = `${it.text} (${when})${it.range ? `; 8 runs in 10 ${lo === hi ? `at ${lo}` : `between ${lo} and ${hi}`}` : ''}`;
    const rg = it.range ? `<div class="ms-wgc-rg" style="left:${pct(it.range[0])};width:${wid(it.range[0], it.range[1])}"></div>` : '';
    return `<div class="ms-wgc-it"${it.finding ? ` data-fid="${esc(it.finding)}" data-act="finding"` : ''} style="left:${left};width:${w};background:${fill};color:${fg}" title="${esc(title)}">${moment ? '' : esc(it.text)}</div>${rg}`;
  };
  const now = `<div class="ms-wgc-now" style="left:${pct(c.h)}"></div>`;
  const lanes = LANES.map((l) => {
    const items = s?.lanes?.[l.key] ?? [];
    return `<div class="ms-wgc-lane"><span>${esc(l.label)}</span><div class="ms-wgc-bar">${items.map(item).join('')}${now}</div></div>`;
  }).join('');
  const ax = `<div class="ms-wgc-ax">${ticks(c.fromH, c.toH).map((t) => `<span style="left:${pct(t)}">${esc(hClock(t) ?? '')}</span>`).join('')}</div>`;
  return `<div class="ms-wgc" aria-label="Battle clock">${head}${lanes}${ax}</div>`;
}
