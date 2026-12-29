// The front panel of a device, drawn from the same port positions the 3D view uses.
import { h } from './dom.js';
import { getModel, getPorts } from '../sim/index.js';

const STRIPE = { Hearth: '#E07A3E', Fieldgate: '#2D6A8E', Palisade: '#B5342A', Ledger: '#2E7D5B', Meridian: '#4B4F87', Halo: '#8FA39A', Plainway: '#8C8C84' };
export const LED = { up: '#6FCF4B', slow: '#F2A51E', down: '#D8412F', blocked: '#8A8F8C', off: '#22282A' };
const WORD = { up: 'up', slow: 'up, slower than it could be', down: 'cabled but down', blocked: 'blocked by spanning tree', off: 'empty' };

/** Link light for one port, from the analysis. */
export function portLight(analysis, deviceId, portId) {
  const p = analysis?.ports[`${deviceId}:${portId}`];
  if (!p?.linkId) return 'off';
  if (!p.up) return 'down';
  const l = analysis.links[p.linkId];
  if (l?.stp === 'blocked') return 'blocked';
  if (l?.errors || analysis.issues.some((i) => i.code === 'speed-below-port' && i.linkId === p.linkId)) return 'slow';
  return 'up';
}

/**
 * @param {{modelId:string, light?:(portId)=>string, selected?:Set<string>, onPort?:(portId, event)=>void, disabled?:(portId)=>boolean, note?:(portId)=>string, scale?:number}} o
 */
export function frontPanel(o) {
  const model = getModel(o.modelId);
  const mm = 1000;
  const [w, hgt] = [model.size[0] * mm, model.size[1] * mm];
  const ports = getPorts(o.modelId).filter((p) => !p.hidden);
  if (!ports.length) return null;
  // Tall devices only need the strip that holds the ports.
  const top = Math.max(...ports.map((p) => p.y + p.h / 2)) * mm + 14;
  const bottom = Math.min(...ports.map((p) => p.y - p.h / 2)) * mm - 8;
  const y0 = Math.max(-hgt / 2, bottom);
  const y1 = Math.min(hgt / 2, top);
  const vh = y1 - y0;
  const brand = model.name.split(' ')[0];
  const stripe = STRIPE[brand];
  return h('svg.front', { viewBox: `${-w / 2} ${-y1} ${w} ${vh}`, role: o.onPort ? 'group' : 'img', 'aria-label': `Front of ${model.name}`, style: { 'max-width': `${w * (o.scale ?? 2.4)}px`, 'aspect-ratio': `${w} / ${vh}` } },
    h('rect', { x: -w / 2, y: -y1, width: w, height: vh, fill: '#C9C6B4', stroke: '#8d8b7c', 'stroke-width': 0.8 }),
    stripe ? h('rect', { x: -w / 2, y: -y1, width: 4, height: vh, fill: stripe }) : null,
    ports.map((p) => {
      const [pw, ph] = [p.w * mm, p.h * mm];
      const [x, y] = [p.x * mm - pw / 2, -p.y * mm - ph / 2];
      const light = o.light?.(p.id) ?? 'off';
      const sel = o.selected?.has(p.id);
      const off = o.disabled?.(p.id);
      const cage = p.media !== 'rj45';
      const above = p.y >= 0;
      const fs = Math.min(5.2, Math.max(4, pw * 0.36));
      return h('g', {
        key: p.id, class: `fp-port${sel ? ' sel' : ''}${o.onPort ? ' live' : ''}`, 'data-port': p.id,
        onclick: o.onPort ? (e) => o.onPort(p.id, e) : undefined,
      },
      h('title', null, `${p.label}: ${off ? 'shut down, ' : ''}${WORD[light]}${o.note ? `. ${o.note(p.id)}` : ''}`),
      sel ? h('rect', { x: x - 1.6, y: y - 1.6, width: pw + 3.2, height: ph + 3.2, fill: '#F4C21B', stroke: '#17322B', 'stroke-width': 0.8 }) : null,
      h('rect', { x, y, width: pw, height: ph, fill: '#3A4144' }),
      cage ? h('rect', { x: x + 1.4, y: y + 1.4, width: pw - 2.8, height: ph - 2.8, fill: '#59635f' })
        : h('path', { d: `M${x + pw * 0.14} ${y + ph * 0.18}h${pw * 0.72}v${ph * 0.46}h${-pw * 0.18}v${ph * 0.18}h${-pw * 0.36}v${-ph * 0.18}h${-pw * 0.18}z`, fill: '#1c2122' }),
      h('rect', { x: x + pw - 4.2, y: above ? y + 0.6 : y + ph - 2.8, width: 3.6, height: 2.2, fill: LED[light], stroke: '#10100f', 'stroke-width': 0.3 }),
      off ? h('path', { d: `M${x + 1} ${y + 1}l${pw - 2} ${ph - 2}M${x + pw - 1} ${y + 1}l${2 - pw} ${ph - 2}`, stroke: '#E8604E', 'stroke-width': 1.4 }) : null,
      h('text', { x: x + pw / 2, y: above ? y - 2.8 : y + ph + fs * 0.95 + 1.4, 'font-size': fs, 'text-anchor': 'middle', fill: '#17191A' }, p.label));
    }));
}
