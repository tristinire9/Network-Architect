import { h } from './dom.js';
import { wifiAt } from '../sim/index.js';
import { securityName, signal } from './device-misc.js';
import { btn, empty, section } from './widgets.js';

const AXIS = { '2.4': { lo: 2400, hi: 2484, ticks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }, 5: { lo: 5160, hi: 5835, ticks: [36, 44, 52, 60, 100, 108, 116, 124, 132, 140, 149, 157] } };
const BLOCKS = [36, 52, 100, 116, 132, 149];
const freq = (band, ch) => (band === '2.4' ? 2407 + ch * 5 : 5000 + ch * 5);
/** Channels a radio really occupies: 5 GHz bonds fixed blocks. */
function span(n) {
  if (n.band === '2.4') return [freq(n.band, n.channel) - n.width / 2, freq(n.band, n.channel) + n.width / 2];
  const base = [...BLOCKS].reverse().find((b) => n.channel >= b) ?? 36;
  const size = n.width / 20;
  const first = base + Math.floor((n.channel - base) / 4 / size) * size * 4;
  return [freq('5', first) - 10, freq('5', first) - 10 + n.width];
}
const FLOOR = -95; const TOP = -20;

function chart(band, nets) {
  const W = 560; const H = 232; const L = 40; const B = 26; const T = 14;
  const ax = AXIS[band];
  const x = (f) => Math.max(L, Math.min(W - 6, L + ((f - ax.lo) / (ax.hi - ax.lo)) * (W - L - 6)));
  const y = (db) => T + ((TOP - Math.max(FLOOR, Math.min(TOP, db))) / (TOP - FLOOR)) * (H - T - B);
  // Labels step up when two shapes peak at the same place.
  const used = [];
  return h('svg.air', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${band} GHz: ${nets.length ? nets.map((n) => `${n.ssid || n.label} on channel ${n.channel} at ${Math.round(n.rssi)} dBm`).join('; ') : 'nothing heard'}` },
    [-30, -50, -67, -80].map((db) => h('g', { key: db }, h('line', { x1: L, x2: W - 6, y1: y(db), y2: y(db), stroke: db === -67 ? '#9A6200' : '#B9C8B8', 'stroke-width': db === -67 ? 1.8 : 1, 'stroke-dasharray': db === -67 ? '5 4' : undefined }), h('text', { x: L - 5, y: y(db) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#4C6259' }, db))),
    ax.ticks.map((c) => h('text', { key: `t${c}`, x: x(freq(band, c)), y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: '#17322B' }, c)),
    [...nets].reverse().map((n) => {
      const [a, b] = span(n); const mine = !!n.apId; const slope = Math.min(12, (x(b) - x(a)) * 0.12);
      return h('path', { key: n.k, d: `M${x(a)} ${y(FLOOR)}L${x(a) + slope} ${y(n.rssi)}L${x(b) - slope} ${y(n.rssi)}L${x(b)} ${y(FLOOR)}Z`, fill: mine ? '#1F5A4C' : '#A85C44', 'fill-opacity': 0.22, stroke: mine ? '#1F5A4C' : '#A85C44', 'stroke-width': 2, 'stroke-dasharray': mine ? undefined : '6 3' });
    }),
    nets.map((n) => {
      const [a, b] = span(n); const text = `${n.no}`; const cx = Math.max(L + 10, Math.min(W - 16, x((a + b) / 2))); let ty = y(n.rssi) - 5;
      while (used.some(([ux, uy]) => Math.abs(ux - cx) < 18 && Math.abs(uy - ty) < 15)) ty += 16;
      used.push([cx, ty]);
      return h('g', { key: `l${n.k}` }, h('rect', { x: cx - 9, y: ty - 12, width: 18, height: 15, fill: n.apId ? '#1F5A4C' : '#A85C44' }), h('text', { x: cx, y: ty, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: '#F6F6F0' }, text));
    }),
    h('line', { x1: L, x2: W - 6, y1: y(FLOOR), y2: y(FLOOR), stroke: '#4C6259' }));
}

export function wifiPanel(ctx) {
  const { game } = ctx;
  return {
    title: 'Wi-Fi analyser', size: 'wide tall',
    headExtra: () => h('span', null, 'Reading where you are standing'),
    view() {
      if (!game.siteState()) return h('div.sheet-body', null, empty('Nothing to scan here.'));
      const [px, py, pz] = game.store.get().player.pos;
      const all = wifiAt(game.analysis(), [px, py > 0.5 ? py : 1.2, pz]).map((n, i) => ({ ...n, k: `${i}`, no: i + 1 }));
      const heard = all.filter((n) => n.rssi >= FLOOR);
      return h('div.sheet-body', null,
        h('div.split-even.air-pair', null, ['2.4', '5'].map((b) => section(`${b} GHz`, chart(b, heard.filter((n) => n.band === b))))),
        h('p.legend', null, h('span.key.mine', null), 'Your access points ', h('span.key.other', null), 'Neighbours and other sources ', h('span.key.line', null), '-67 dBm, the weakest signal to design for. Height is strength, width is how much of the band is used.'),
        heard.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'No.'), h('th', null, 'Network'), h('th', null, 'From'), h('th', null, 'Channel'), h('th', null, 'Signal'), h('th', null, 'Security'), h('th', null, ''))),
          h('tbody', null, heard.map((n) => h('tr', { key: n.k }, h('td.mono', null, n.no), h('td', null, n.ssid || h('span.dim', null, n.apId ? '(no network set)' : '(no name)')), h('td', null, n.label), h('td', null, `${n.channel}, ${n.width} MHz, ${n.band} GHz`), h('td', null, signal(n.rssi)), h('td', null, n.security ? securityName(n.security) : ''),
            h('td', null, n.apId && game.siteState().devices[n.apId] ? btn('Open', () => ctx.go('device', { deviceId: n.apId, tab: 'wireless' }), { small: true, quiet: true, label: `Open ${n.label}` }) : null))))) : empty('Nothing heard here. Install an access point, or walk closer.'));
    },
  };
}
