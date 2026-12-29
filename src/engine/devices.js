// Every catalogue model, built in the front-face frame: z = 0 is the face, the body runs to -Z.
import * as THREE from 'three';
import { getModel, getPorts, getPort, devicePose, getMount } from '../sim/index.js';
import { PAL, BRANDS, LED, MAT, Builder, LabelSheet, FONT_LABEL, canvasTexture, disposeTree, shade } from './materials.js';

const R90 = Math.PI / 2;
const RECESS = 0.014;

/** Printed name: [brand key, brand text, model text]. */
const PRINT = {
  'rt-home': ['hearth', 'Hearth', 'AX18'], 'rt-branch': ['fieldgate', 'Fieldgate', 'R210'],
  'fw-small': ['palisade', 'Palisade', 'F60'], 'fw-large': ['palisade', 'Palisade', 'F400'],
  'sw-u8': ['plainway', 'Plainway', '8'], 'sw-m8p': ['ledger', 'Ledger', '8P'], 'sw-m24': ['ledger', 'Ledger', '24'],
  'sw-m24p': ['ledger', 'Ledger', '24P'], 'sw-m48p': ['ledger', 'Ledger', '48P'], 'sw-l3-24': ['ledger', 'Ledger', 'Core 24'],
  'sw-leaf': ['meridian', 'Meridian', 'Leaf 24X'], 'sw-spine': ['meridian', 'Meridian', 'Spine 16C'],
  'poe-inj': ['plainway', '', 'PoE'], 'mc-sx': ['plainway', '', ''], 'ups-1500': ['ballast', 'Ballast', '1500'], 'ups-3000': ['ballast', 'Ballast', '3000'],
  'server-rack': ['slate', 'Server', ''], 'isp-ont': ['isp', 'ISP', 'Fibre'], 'isp-10g': ['isp', 'ISP', '10G handoff'],
};
const DARK_FACE = new Set(['sw-leaf', 'sw-spine', 'server-rack', 'patch-24', 'ups-1500', 'ups-3000', 'isp-10g', 'fw-large']);
const stripeOf = (id) => BRANDS[PRINT[id]?.[0]] || (PRINT[id]?.[0] === 'isp' ? '#7B5EA7' : PAL.slate);

/** Where a port's link light sits: between the rows on stacked ports, otherwise above the port. */
export function ledRect(ports, p) {
  const stacked = ports.some((q) => q !== p && Math.abs(q.x - p.x) < 0.006 && Math.abs(q.y - p.y) > 0.015);
  const w = p.w * 0.62, h = 0.0032;
  const below = stacked && p.y > 0;
  return { x: p.x, y: p.y + (below ? -1 : 1) * (p.h / 2 + 0.0034), w, h, stacked };
}

/** Rectangles left of `band` after removing ports, so the plate has real holes. */
function plateCells(rect, ports) {
  const x0 = rect.x - rect.w / 2, x1 = rect.x + rect.w / 2, y0 = rect.y - rect.h / 2, y1 = rect.y + rect.h / 2;
  const ys = [...new Set([y0, y1, ...ports.flatMap((p) => [p.y - p.h / 2, p.y + p.h / 2])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
  const cells = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const a = ys[i], b = ys[i + 1];
    if (b - a < 1e-6) continue;
    const mid = (a + b) / 2;
    const holes = ports.filter((p) => mid > p.y - p.h / 2 && mid < p.y + p.h / 2).sort((p, q) => p.x - q.x);
    let x = x0;
    for (const p of holes) { if (p.x - p.w / 2 > x) cells.push([x, a, p.x - p.w / 2, b]); x = p.x + p.w / 2; }
    if (x < x1) cells.push([x, a, x1, b]);
  }
  return cells;
}

function portHole(b, p) {
  const X = p.w / 2, Y = p.h / 2, sfp = p.media !== 'rj45', D = sfp ? 0.03 : RECESS;
  const near = sfp ? '#565f61' : '#5a6265', far = sfp ? '#0a0c0d' : '#14181a', back = sfp ? '#050607' : '#1d2224';
  b.push(p.x, p.y, 0);
  b.face([[-X, Y, 0], [X, Y, 0], [X, Y, -D], [-X, Y, -D]], [near, near, far, far], { out: [0, -1, 0] });
  b.face([[-X, -Y, 0], [X, -Y, 0], [X, -Y, -D], [-X, -Y, -D]], [near, near, far, far], { out: [0, 1, 0] });
  b.face([[-X, -Y, 0], [-X, Y, 0], [-X, Y, -D], [-X, -Y, -D]], [near, near, far, far], { out: [1, 0, 0] });
  b.face([[X, -Y, 0], [X, Y, 0], [X, Y, -D], [X, -Y, -D]], [near, near, far, far], { out: [-1, 0, 0] });
  b.face([[-X, -Y, -D], [X, -Y, -D], [X, Y, -D], [-X, Y, -D]], back, { out: [0, 0, 1] });
  if (sfp) {
    // metal cage lip
    const c = '#AEB6B6', t = 0.0012, z = 0.0016;
    for (const s of [-1, 1]) {
      b.box(p.w + t * 2, t, 0.003, c, { y: s * (Y + t / 2), z, skip: 'k' });
      b.box(t, p.h, 0.003, c, { x: s * (X + t / 2), z, skip: 'k' });
    }
    b.box(p.w * 0.4, 0.0008, 0.008, '#3d4648', { y: -Y + 0.0009, z: -0.012 });
  } else {
    // eight contacts under the roof, latch notch below
    const n = 8, pitch = (p.w * 0.72) / n;
    for (let i = 0; i < n; i++) {
      const x = (i - 3.5) * pitch, hw = pitch * 0.3;
      b.face([[x - hw, Y - 0.0012, -0.002], [x + hw, Y - 0.0012, -0.002], [x + hw, Y * 0.35, -D + 0.001], [x - hw, Y * 0.35, -D + 0.001]], PAL.gold, { out: [0, -0.4, 1] });
    }
    b.box(p.w * 0.24, p.h * 0.2, D * 0.7, '#3a4144', { x: -X + p.w * 0.12, y: -Y + p.h * 0.1, z: -D * 0.35 - 0.0005, skip: 'kbl' });
    b.box(p.w * 0.24, p.h * 0.2, D * 0.7, '#3a4144', { x: X - p.w * 0.12, y: -Y + p.h * 0.1, z: -D * 0.35 - 0.0005, skip: 'kbr' });
  }
  b.pop();
}

/** Canvas painter in face metres. */
class Plate {
  constructor(rect, bg) {
    this.r = rect;
    this.k = Math.min(5200, 2600 / rect.w, 2600 / rect.h);
    this.c = document.createElement('canvas');
    this.c.width = Math.max(8, Math.round(rect.w * this.k));
    this.c.height = Math.max(8, Math.round(rect.h * this.k));
    this.g = this.c.getContext('2d');
    this.rect(rect.x, rect.y, rect.w, rect.h, bg);
  }
  px(x) { return (x - this.r.x + this.r.w / 2) * this.k; }
  py(y) { return (this.r.y + this.r.h / 2 - y) * this.k; }
  rect(x, y, w, h, col) { this.g.fillStyle = col; this.g.fillRect(this.px(x - w / 2), this.py(y + h / 2), w * this.k, h * this.k); }
  frame(x, y, w, h, col, t = 0.0008) { this.g.strokeStyle = col; this.g.lineWidth = t * this.k; this.g.strokeRect(this.px(x - w / 2), this.py(y + h / 2), w * this.k, h * this.k); }
  text(s, x, y, h, col, { align = 'center', weight = 600, rot = 0, max = 1 } = {}) {
    const g = this.g;
    g.save();
    g.translate(this.px(x), this.py(y));
    g.rotate(rot);
    g.font = `${weight} ${h * 1.32 * this.k}px ${FONT_LABEL}`;
    g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(s, 0, h * 0.06 * this.k, max * this.k);
    g.restore();
  }
}

/** Labels, port frames and stripes shared by every plate. */
function printPorts(pl, model, ports, ink, dark) {
  const poe = model.poe?.role === 'pse';
  for (const p of ports) {
    const led = ledRect(ports, p);
    pl.frame(p.x, p.y, p.w + 0.0016, p.h + 0.0016, dark ? '#5a6366' : '#7d7d70', 0.0009);
    if (led.stacked) {
      const up = p.y > 0;
      const h = Math.min(0.0062, p.w * 0.42);
      pl.text(p.label, p.x, p.y + (up ? 1 : -1) * (p.h / 2 + (p.media === 'rj45' ? 0.0052 : 0.0066)), h, ink, { weight: 700, max: p.w * 1.1 });
    } else {
      const roomAbove = pl.r.y + pl.r.h / 2 - (p.y + p.h / 2);
      const y = roomAbove > 0.012 ? p.y + p.h / 2 + 0.0098 : p.y - p.h / 2 - 0.006;
      pl.text(p.label, p.x, y, Math.min(0.0072, p.w * 0.36), ink, { weight: 700, max: p.w * 1.35 });
    }
  }
  const cu = ports.filter((p) => p.media === 'rj45' && p.poe);
  if (poe && cu.length > 2) {
    const x0 = Math.min(...cu.map((p) => p.x - p.w / 2)), x1 = Math.max(...cu.map((p) => p.x + p.w / 2));
    pl.rect((x0 + x1) / 2, -pl.r.h / 2 + 0.0008, x1 - x0, 0.0016, PAL.yellow);
  }
}

function rackPlate(model, ports) {
  const [w, h] = model.size, id = model.id, dark = DARK_FACE.has(id);
  const bg = dark ? (id === 'patch-24' ? '#1d2123' : '#343b3e') : PAL.putty;
  const ink = dark ? '#eef1ea' : '#22302b';
  const pl = new Plate({ x: 0, y: 0, w, h }, bg);
  pl.frame(0, 0, w - 0.002, h - 0.002, dark ? '#4d5659' : '#dedccd', 0.0016);
  const [, brand, name] = PRINT[id] || ['', '', model.name];
  const stripe = stripeOf(id);
  const L = -w / 2;
  if (id === 'patch-24') {
    for (const y of [0.0325, -0.0325]) pl.rect(0, y, 0.42, 0.0076, '#e9ebe2');
    printPorts(pl, model, ports, '#17191A', false);
    pl.text('Patch', -0.226, 0.006, 0.009, '#d8dcd4'); pl.text('24', -0.226, -0.009, 0.012, '#d8dcd4');
    return pl;
  }
  pl.rect(L + 0.003, 0, 0.006, h, stripe);
  const left = ports.length ? Math.min(...ports.map((p) => p.x - p.w / 2)) : w / 2;
  const free = left - (L + 0.008);
  if (free < 0.04) {
    pl.text(`${brand} ${name}`, L + 0.0118, 0, 0.0074, ink, { rot: -R90, max: h - 0.006 });
  } else if (h > 0.1) { // UPS
    pl.rect(0, 0, 0.17, 0.1, '#22282a'); pl.frame(0, 0, 0.17, 0.1, '#5a6366');
    pl.rect(0, 0.014, 0.13, 0.05, '#b9d6b4'); pl.text('On line', -0.025, 0.02, 0.013, '#1c3a24'); pl.text('100%', 0.035, 0.006, 0.015, '#1c3a24');
    for (let i = 0; i < 5; i++) pl.rect(-0.052 + i * 0.009, 0.001, 0.007, 0.01, '#1c3a24');
    for (const x of [-0.04, 0, 0.04]) pl.rect(x, -0.033, 0.022, 0.012, '#4d5659');
    pl.text(brand, -0.165, 0.02, 0.022, ink); pl.text(name, -0.165, -0.012, 0.024, PAL.yellow);
    for (let i = 0; i < 14; i++) pl.rect(0.17, 0.052 - i * 0.008, 0.11, 0.0035, '#1b1f21');
  } else if (id === 'server-rack') {
    for (let i = 0; i < 6; i++) { // drive carriers
      const x = -0.205 + i * 0.049;
      pl.rect(x, -0.002, 0.045, 0.058, '#22282a'); pl.frame(x, -0.002, 0.045, 0.058, '#59635f', 0.001);
      for (let k = 0; k < 4; k++) pl.rect(x - 0.004, 0.016 - k * 0.009, 0.028, 0.004, '#0f1213');
      pl.rect(x + 0.016, -0.002, 0.004, 0.046, '#8b9393');
    }
    pl.text(brand, 0.083, 0.012, 0.009, ink, { max: 0.05 });
    pl.rect(0.083, -0.012, 0.03, 0.01, '#22282a');
  } else {
    const cx = L + 0.012 + Math.min(free, 0.2) / 2 - 0.002;
    const wmax = Math.min(free, 0.2) - 0.012;
    pl.text(brand, cx, 0.013, Math.min(0.0115, wmax * 0.17), ink, { max: wmax });
    pl.text(name, cx, -0.005, Math.min(0.012, wmax * 0.17), dark ? '#ffffff' : stripe, { weight: 700, max: wmax });
    const note = model.poe?.role === 'pse' ? `PoE ${model.poe.budgetW} W` : model.caps.includes('rules') && model.kind === 'firewall' ? 'Firewall' : model.caps.includes('l3') && model.kind === 'switch' ? 'Layer 3' : model.kind === 'router' ? 'Router' : model.kind === 'switch' ? 'Managed' : '';
    if (note) pl.text(note, cx, -0.022, 0.0068, ink, { weight: 500, max: wmax });
    if (free > 0.24) { // vents in the empty part of the plate
      const x0 = L + 0.215, x1 = left - 0.016;
      for (let x = x0; x < x1; x += 0.007) pl.rect(x, 0, 0.0032, 0.04, dark ? '#1b1f21' : '#8d8b7e');
    }
  }
  printPorts(pl, model, ports, ink, dark);
  return pl;
}

function smallPlate(model, ports, rect, bg, ink, extra) {
  const pl = new Plate(rect, bg);
  extra?.(pl);
  printPorts(pl, model, ports, ink, false);
  return pl;
}

const chassis = (b, w, h, d, col, c = 0) => b.push(0, 0, -d / 2).box(w, h, d, col, { skip: 'f', c }).pop();
const screwEars = (b, h) => {
  for (const s of [-1, 1]) {
    b.box(0.034, h, 0.003, '#8c9390', { x: s * 0.267, z: -0.002 });
    for (const k of [-1, 1]) b.cyl(0.0042, 0.0042, 0.003, 6, '#4b5355', { x: s * 0.268, y: k * h * 0.32, z: 0.001, rx: R90 });
  }
};
/** Small bezel for ports on shaped kit; returns the plate rectangle. */
const bezel = (ports, pad = 0.007, top = 0.016) => {
  const x0 = Math.min(...ports.map((p) => p.x - p.w / 2)) - pad, x1 = Math.max(...ports.map((p) => p.x + p.w / 2)) + pad;
  const y0 = Math.min(...ports.map((p) => p.y - p.h / 2)) - 0.004, y1 = Math.max(...ports.map((p) => p.y + p.h / 2)) + top;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};
const screen = (b, w, h, col, o) => b.box(w, h, 0.003, col, { ...o, m: 'glow', skip: 'k' });

/** Shapes for kit that is not a plain box. Each returns {plate} or nothing. */
const SHAPES = {
  'rt-home'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, PAL.white);
    b.box(w - 0.03, 0.006, d - 0.03, '#dcdcd3', { y: h / 2 + 0.003, z: -d / 2, c: 0.002 });
    b.box(w * 0.5, 0.003, 0.012, BRANDS.hearth, { y: h / 2 + 0.0075, z: -d * 0.72 });
    for (const x of [-0.115, -0.04, 0.04, 0.115]) {
      b.cyl(0.008, 0.008, 0.02, 6, PAL.dark, { x, y: 0.02, z: -d - 0.006, rx: R90 });
      b.box(0.014, 0.17, 0.01, PAL.dark, { x: x * 1.12, y: 0.1, z: -d - 0.012, rz: -x * 1.4, c: 0.003 });
    }
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#f4f4ee', '#22302b', (pl) => {
      pl.rect(0, 0.0275, w, 0.005, BRANDS.hearth);
      pl.text('Hearth', -0.092, 0.0195, 0.0068, BRANDS.hearth, { weight: 700 });
      pl.rect(-0.085, -0.0275, 0.026, 0.003, '#2D6A8E'); pl.rect(0.024, -0.0275, 0.135, 0.003, PAL.yellow);
    });
  },
  'sw-u8'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, '#7c7c74');
    for (let i = 0; i < 6; i++) b.box(0.1, 0.002, 0.005, '#4d4d47', { x: 0, y: h / 2 + 0.001, z: -0.035 - i * 0.012 });
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#8C8C84', '#17191A', (pl) => { pl.rect(0, -0.0215, w, 0.007, '#6f6f68'); pl.text('Plainway 8  unmanaged', 0, -0.021, 0.0055, '#f2f3ec'); });
  },
  'poe-inj'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, PAL.dark);
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#2b3032', '#f2f3ec', (pl) => { pl.text('PoE 30 W', 0, -0.019, 0.006, PAL.yellow, { max: 0.06 }); pl.text('>', 0, 0, 0.012, PAL.yellow); });
  },
  'mc-sx'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, '#6d7a80');
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#8b989d', '#17191A', (pl) => pl.text('Media converter', 0, -0.0185, 0.0062, '#17191A'));
  },
  'isp-ont'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, PAL.white);
    b.cyl(0.004, 0.004, 0.05, 6, '#F0C419', { x: -0.09, y: h / 2 + 0.02, z: -d * 0.7 });
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#eceee6', '#22302b', (pl) => {
      pl.rect(-w / 2 + 0.003, 0, 0.006, h, '#7B5EA7'); pl.text('Fibre ONT', -0.055, 0.012, 0.011, '#22302b'); pl.text('Property of your ISP', -0.05, -0.006, 0.0065, '#5b6761', { weight: 500 });
      pl.text('Power   Fibre   LAN', -0.05, -0.027, 0.005, '#5b6761', { weight: 500 });
    });
  },
  'jack-2'(b, m, ports) {
    const [w, h, d] = m.size;
    chassis(b, w, h, d, '#f3f3ec', 0);
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#f6f6f0', '#22302b', (pl) => { pl.frame(0, 0, w - 0.004, h - 0.004, '#d8d8cd'); pl.text('Data', 0, -0.029, 0.006, '#66736c'); });
  },
  pc(b, m, ports) {
    const [w, h, d] = m.size, c = '#4a5357';
    b.push(0, 0, -d / 2); b.box(w, h, d, c, { skip: 'f' }); b.pop();
    b.box(w, 0.2, 0.004, shade(c, 0.12), { y: 0.098, z: 0 });
    b.box(w - 0.05, 0.028, 0.004, PAL.dark, { y: 0.16, z: 0.002 }); b.box(w - 0.05, 0.028, 0.004, PAL.dark, { y: 0.12, z: 0.002 });
    b.cyl(0.012, 0.012, 0.006, 8, PAL.steel, { x: 0.06, y: 0.055, z: 0.002, rx: R90 });
    for (let i = 0; i < 6; i++) b.box(w - 0.06, 0.004, 0.003, PAL.dark, { y: -0.02 - i * 0.012, z: 0.0005 });
    return smallPlate(m, ports, { x: 0, y: -0.101, w, h: 0.198 }, '#5b6569', '#f2f3ec', (pl) => { for (let i = 0; i < 7; i++) pl.rect(0, -0.018 - i * 0.011, 0.14, 0.005, '#33393c'); });
  },
  laptop(b, m, ports) {
    const [w, h, d] = m.size, base = 0.034, y0 = -h / 2, c = '#9aa3a5';
    b.push(0, y0 + base / 2, -d / 2); b.box(w, base, d, c, { skip: 'f' }); b.pop();
    b.box(w - 0.04, 0.002, d * 0.45, '#343b3e', { y: y0 + base, z: -d * 0.62 });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 11; k++) b.box(0.021, 0.003, 0.018, '#20262a', { x: -0.13 + k * 0.026, y: y0 + base + 0.002, z: -d * 0.46 - i * 0.022, skip: 'b' });
    b.box(0.09, 0.002, 0.055, '#7f888a', { y: y0 + base + 0.0005, z: -0.05 });
    b.push(0, y0 + base, -d + 0.012, 0, -0.16);
    b.box(w, h - base, 0.01, c, { y: (h - base) / 2, c: 0.003 });
    screen(b, w - 0.024, h - base - 0.024, '#2d5566', { y: (h - base) / 2, z: 0.0056 });
    for (const [x, y, sw, sh, cc] of [[-0.07, 0.125, 0.13, 0.05, '#dfe7e0'], [0.075, 0.11, 0.11, 0.08, '#c9d8d5'], [-0.07, 0.07, 0.13, 0.03, '#7fa7b0']]) screen(b, sw, sh, cc, { x, y, z: 0.0068 });
    b.pop();
    return smallPlate(m, ports, { x: 0, y: y0 + base / 2, w, h: base }, '#aab2b3', '#17191A');
  },
  printer(b, m, ports) {
    const [w, h, d] = m.size, c = '#d9dad3';
    b.push(0, 0, -d / 2); b.box(w, h, d, c, { skip: 'f' }); b.pop();
    b.box(w - 0.02, 0.03, d - 0.06, PAL.gun, { y: h / 2 + 0.006, z: -d / 2 - 0.01, c: 0.01 });
    b.box(w * 0.66, 0.05, 0.05, '#15181a', { y: 0.045, z: -0.022 }); b.box(w * 0.6, 0.004, 0.09, PAL.white, { y: 0.028, z: 0.03, rx: 0.12 });
    b.box(0.13, 0.05, 0.02, PAL.gun, { x: 0.12, y: 0.13, z: 0.004, rx: -0.5 }); screen(b, 0.06, 0.03, '#8fd0c2', { x: 0.1, y: 0.132, z: 0.016, rx: -0.5 });
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#e2e3dc', '#22302b', (pl) => { pl.rect(0, 0.045, w * 0.7, 0.066, '#2b3032'); pl.rect(-0.02, -0.075, 0.3, 0.09, '#cfd0c8'); pl.frame(-0.02, -0.075, 0.3, 0.09, '#9a9b92'); pl.rect(-0.02, -0.045, 0.1, 0.008, '#6d7270'); });
  },
  pos(b, m, ports) {
    const [w, h, d] = m.size, y0 = -h / 2, bh = 0.055;
    b.push(0, y0 + bh / 2, -d / 2); b.box(w * 0.72, bh, d, PAL.gun, { skip: 'f' }); b.pop();
    b.box(0.07, 0.15, 0.04, PAL.dark, { y: -0.05, z: -0.15, rx: -0.2 });
    b.push(0, 0.06, -0.1, 0, -0.42);
    b.box(w, 0.21, 0.024, PAL.dark, { c: 0.006 }); screen(b, w - 0.022, 0.186, '#e9efe3', { z: 0.012 });
    screen(b, w - 0.022, 0.024, PAL.green, { y: 0.081, z: 0.0135 });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) screen(b, 0.04, 0.036, ['#F4C21B', '#7fa7b0', '#cda873', '#c9d8d5'][(i + k) % 4], { x: -0.12 + i * 0.047, y: 0.04 - k * 0.043, z: 0.0135 });
    for (let k = 0; k < 4; k++) screen(b, 0.07, 0.008, '#8FA195', { x: 0.095, y: 0.045 - k * 0.02, z: 0.0135 });
    screen(b, 0.078, 0.028, '#2E7D4F', { x: 0.095, y: -0.065, z: 0.0135 });
    b.pop();
    b.box(0.07, 0.11, 0.03, PAL.black, { x: 0.2, y: y0 + 0.07, z: -0.05, rx: -0.6, c: 0.006 }); screen(b, 0.05, 0.03, '#8fd0c2', { x: 0.2, y: y0 + 0.099, z: -0.052, rx: -0.6 });
    return smallPlate(m, ports, { x: 0, y: y0 + bh / 2, w: w * 0.72, h: bh }, '#4b5458', '#f2f3ec');
  },
  tv(b, m, ports) {
    const [w, h, d] = m.size;
    b.push(0, 0, -d / 2); b.box(w, h, d, PAL.dark, { skip: 'f' }); b.pop();
    screen(b, w - 0.03, h - 0.075, '#27495a', { y: 0.022, z: 0.0015 });
    screen(b, w * 0.42, 0.08, PAL.yellow, { x: -0.24, y: 0.19, z: 0.0032 });
    for (let i = 0; i < 4; i++) screen(b, 0.36 - (i % 2) * 0.09, 0.028, '#dfe7e0', { x: -0.28 - (i % 2) * 0.045, y: 0.09 - i * 0.065, z: 0.0032 });
    screen(b, 0.4, 0.34, '#6e9a4b', { x: 0.28, y: 0.03, z: 0.0032 }); screen(b, 0.4, 0.12, '#cda873', { x: 0.28, y: -0.08, z: 0.0045 });
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#23282a', '#f2f3ec');
  },
  'phone-voip'(b, m, ports) {
    const [w, h, d] = m.size, y0 = -h / 2, c = '#31383b';
    b.push(0, 0, 0, R90);
    b.prism([[0, y0], [d, y0], [d, y0 + 0.15], [d - 0.03, y0 + 0.155], [0, y0 + 0.055]], w, c); b.pop();
    b.push(0, y0 + 0.108, -0.082, 0, -0.98);
    b.box(0.045, 0.165, 0.03, PAL.black, { x: -0.068, z: 0.02, c: 0.01 }); b.box(0.05, 0.04, 0.045, PAL.black, { x: -0.068, y: 0.06, z: 0.012, c: 0.01 }); b.box(0.05, 0.04, 0.045, PAL.black, { x: -0.068, y: -0.06, z: 0.012, c: 0.01 });
    screen(b, 0.09, 0.04, '#b9d6b4', { x: 0.03, y: 0.055, z: 0.005 });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) b.box(0.02, 0.013, 0.006, '#c9cdc6', { x: 0.002 + k * 0.028, y: 0.018 - i * 0.021, z: 0.004, skip: 'k' });
    b.pop();
    return smallPlate(m, ports, { x: 0, y: y0 + 0.027, w: 0.1, h: 0.052 }, '#3f474a', '#f2f3ec');
  },
  'camera-ip'(b, m, ports) {
    const [, , d] = m.size, c = PAL.white, r = bezel(ports, 0.012, 0.012);
    b.cyl(0.055, 0.055, 0.02, 10, '#c9cdc6', { z: -d + 0.01, rx: R90 });
    b.box(0.03, 0.03, 0.05, '#c9cdc6', { y: 0.01, z: -d + 0.035 });
    b.box(0.1, 0.085, d - 0.05, c, { y: 0.017, z: -(d - 0.05) / 2 - 0.002, c: 0.016 });
    b.box(0.112, 0.008, d - 0.03, '#dfe2da', { y: 0.062, z: -(d - 0.05) / 2 + 0.004 });
    b.cyl(0.03, 0.03, 0.012, 12, PAL.black, { y: 0.018, z: 0.003, rx: R90 }); b.cyl(0.016, 0.02, 0.008, 10, '#24485a', { y: 0.018, z: 0.011, rx: R90 });
    b.box(r.w, r.h, 0.05, '#dfe2da', { x: r.x, y: r.y, z: -0.0255, skip: 'f' });
    return smallPlate(m, ports, r, '#eceee6', '#22302b');
  },
  'camera-ptz'(b, m, ports) {
    const [, , d] = m.size, c = PAL.white, r = bezel(ports, 0.012, 0.012);
    b.cyl(0.08, 0.085, 0.05, 12, c, { z: -d + 0.025, rx: -R90 });
    b.cyl(0.062, 0.062, 0.05, 12, '#c9cdc6', { z: -d + 0.07, rx: R90 });
    b.ico(0.075, 0.075, 0.075, '#dfe2da', { y: 0.008, z: -0.075 });
    b.box(0.07, 0.07, 0.03, PAL.black, { y: 0.024, z: -0.012, c: 0.012 }); b.cyl(0.021, 0.024, 0.012, 12, '#24485a', { y: 0.024, z: 0.004, rx: R90 });
    b.box(r.w, r.h, 0.1, '#dfe2da', { x: r.x, y: r.y, z: -0.0505, skip: 'f' });
    return smallPlate(m, ports, r, '#eceee6', '#22302b');
  },
  tablet(b, m) {
    const [w, h, d] = m.size;
    b.box(w, h, d, PAL.dark, { z: -d / 2, c: 0.003 }); screen(b, w - 0.018, h - 0.018, '#e9efe3', { z: 0.001 });
    screen(b, w - 0.018, 0.018, '#2D6A8E', { y: h / 2 - 0.018, z: 0.0022 });
    for (let i = 0; i < 3; i++) screen(b, 0.055, 0.06, ['#F4C21B', '#6E9A4B', '#E07A3E'][i], { x: -0.066 + i * 0.066, y: 0.005, z: 0.0022 });
    for (let i = 0; i < 2; i++) screen(b, 0.18, 0.008, '#8FA195', { y: -0.043 - i * 0.016, z: 0.0022 });
    b.box(w * 0.4, h * 0.8, 0.004, PAL.gun, { y: -h * 0.12, z: -d - 0.022, rx: 0.28 });
  },
  mobile(b, m) {
    const [w, h, d] = m.size;
    b.box(w, h, d, PAL.dark, { z: -d / 2, c: 0.003 }); screen(b, w - 0.007, h - 0.012, '#d5e4e2', { z: 0.001 });
    screen(b, w - 0.007, 0.012, PAL.green, { y: h / 2 - 0.013, z: 0.0022 });
    for (let i = 0; i < 4; i++) screen(b, 0.05, 0.02, i % 2 ? '#ffffff' : '#9cc5bf', { x: i % 2 ? 0.004 : -0.004, y: 0.04 - i * 0.028, z: 0.0022 });
    b.box(w * 0.8, 0.02, 0.05, PAL.gun, { y: -h / 2 + 0.01, z: -d - 0.012, c: 0.004 }); b.box(w * 0.5, 0.08, 0.004, PAL.gun, { y: -0.03, z: -d - 0.014, rx: 0.2 });
  },
  scanner(b, m) {
    const [, h, d] = m.size;
    b.box(0.07, 0.12, 0.035, PAL.gun, { y: -0.03, z: -0.055, rx: 0.12, c: 0.01 }); b.box(0.085, 0.05, d, PAL.yellow, { y: h / 2 - 0.03, z: -d / 2, c: 0.012 });
    b.box(0.066, 0.03, 0.006, PAL.black, { y: h / 2 - 0.03, z: 0.001 }); screen(b, 0.05, 0.003, PAL.fault, { y: h / 2 - 0.03, z: 0.005 });
    b.box(0.018, 0.03, 0.02, PAL.fault, { y: 0.025, z: -0.03 }); b.box(0.08, 0.025, 0.1, PAL.dark, { y: -h / 2 + 0.0125, z: -0.06, c: 0.006 });
  },
  sensor(b, m) {
    const [w, , d] = m.size;
    b.cyl(w / 2, w / 2 - 0.008, d, 10, PAL.white, { z: -d / 2, rx: R90 }); b.cyl(0.012, 0.012, 0.003, 8, '#8fa39c', { z: 0.001, rx: R90 });
  },
  'med-monitor'(b, m, ports) {
    const [w, h, d] = m.size;
    b.push(0, 0, -d / 2); b.box(w, h, d, '#e4e8e2', { skip: 'f' }); b.pop();
    b.box(w * 0.5, 0.02, 0.03, '#4F8F92', { y: h / 2 + 0.02, z: -d / 2 });
    for (const s of [-1, 1]) b.box(0.02, 0.03, 0.03, '#4F8F92', { x: s * w * 0.24, y: h / 2 + 0.01, z: -d / 2 });
    screen(b, 0.28, 0.185, '#10201f', { y: 0.042, z: 0.0015 });
    const wave = (y, col, f) => { let p = null; for (let i = 0; i <= 26; i++) { const q = [-0.13 + i * 0.0072, y + f(i)]; if (p) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); b.box(L + 0.001, 0.0024, 0.001, col, { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: 0.0038, rz: Math.atan2(q[1] - p[1], q[0] - p[0]), m: 'glow', skip: 'ktblr' }); } p = q; } };
    wave(0.095, '#6FCF4B', (i) => (i % 9 === 4 ? 0.026 : i % 9 === 5 ? -0.01 : 0)); wave(0.042, '#5EC5DC', (i) => Math.sin(i * 0.7) * 0.01); wave(-0.008, PAL.yellow, (i) => Math.abs(Math.sin(i * 0.35)) * 0.014);
    for (const [y, c] of [[0.098, '#6FCF4B'], [0.042, '#5EC5DC'], [-0.005, PAL.yellow]]) for (const x of [0.09, 0.115]) { screen(b, 0.017, 0.003, c, { x, y: y + 0.013, z: 0.0032 }); screen(b, 0.003, 0.026, c, { x: x + 0.008, y, z: 0.0032 }); screen(b, 0.017, 0.003, c, { x, y: y - 0.013, z: 0.0032 }); }
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#eef1ec', '#22302b', (pl) => { pl.rect(0, -0.071, w, 0.004, '#4F8F92'); for (let i = 0; i < 4; i++) { pl.rect(-0.12 + i * 0.034, -0.105, 0.024, 0.016, ['#c9d0ca', '#c9d0ca', PAL.yellow, PAL.fault][i]); } });
  },
  'med-imaging'(b, m, ports) {
    const [w, h, d] = m.size;
    b.push(0, 0, -d / 2); b.box(w, h, d, '#e4e8e2', { skip: 'f' }); b.pop();
    b.box(w + 0.02, 0.02, d + 0.02, '#4F8F92', { y: h / 2 + 0.01, z: -d / 2, c: 0.006 });
    screen(b, 0.4, 0.28, '#10201f', { y: 0.12, z: 0.0015 });
    for (const [x, r] of [[-0.09, 0.1], [0.1, 0.075]]) { b.cyl(r, r, 0.002, 14, '#51686a', { x, y: 0.125, z: 0.004, rx: R90, m: 'glow' }); b.cyl(r * 0.78, r * 0.78, 0.002, 12, '#9fb3b2', { x, y: 0.125, z: 0.006, rx: R90, m: 'glow' }); b.cyl(r * 0.3, r * 0.3, 0.002, 8, '#24383a', { x: x + r * 0.2, y: 0.14, z: 0.008, rx: R90, m: 'glow' }); }
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#eef1ec', '#22302b', (pl) => { pl.rect(0, -0.06, w, 0.006, '#4F8F92'); pl.rect(-0.06, -0.17, 0.32, 0.16, '#dde2dc'); pl.frame(-0.06, -0.17, 0.32, 0.16, '#a9b4ad'); for (let i = 0; i < 8; i++) pl.rect(-0.06, -0.11 - i * 0.014, 0.26, 0.005, '#a9b4ad'); });
  },
  nas(b, m, ports) {
    const [w, h, d] = m.size;
    b.push(0, 0, -d / 2); b.box(w, h, d, PAL.dark, { skip: 'f' }); b.pop();
    for (const x of [-0.041, 0.041]) { b.box(0.074, 0.105, 0.008, '#3c4447', { x, y: 0.03, z: 0.003, c: 0.003 }); b.box(0.05, 0.008, 0.006, PAL.steel, { x, y: 0.066, z: 0.009 }); b.box(0.004, 0.004, 0.002, '#6FCF4B', { x: x + 0.028, y: -0.012, z: 0.008, m: 'glow' }); }
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#2b3032', '#f2f3ec', (pl) => pl.text('Storage', -0.053, -0.075, 0.009, '#c9cdc6'));
  },
  'server-tower'(b, m, ports) {
    const [w, h, d] = m.size;
    b.push(0, 0, -d / 2); b.box(w, h, d, '#2b3134', { skip: 'f' }); b.pop();
    for (let i = 0; i < 4; i++) { b.box(w - 0.04, 0.036, 0.008, '#414a4d', { y: 0.185 - i * 0.042, z: 0.003, c: 0.003 }); b.box(0.03, 0.01, 0.006, PAL.steel, { x: -0.065, y: 0.185 - i * 0.042, z: 0.008 }); b.box(0.005, 0.005, 0.002, '#6FCF4B', { x: 0.075, y: 0.185 - i * 0.042, z: 0.008, m: 'glow' }); }
    return smallPlate(m, ports, { x: 0, y: 0, w, h }, '#343b3e', '#f2f3ec', (pl) => { for (let y = 0; y < 13; y++) for (let x = 0; x < 11; x++) pl.rect(-0.08 + x * 0.016, 0.012 - y * 0.0115, 0.01, 0.0065, '#1b1f21'); });
  },
  'ap-std': apShape, 'ap-pro': apShape,
  'ap-rugged'(b, m, ports) {
    const [w, , d] = m.size, r = bezel(ports, 0.012, 0.014);
    b.box(w, w, d, '#aeb6b3', { z: -d / 2 - 0.001, c: 0.02 }); b.box(w * 0.62, w * 0.42, 0.006, '#c4cbc7', { y: 0.03, z: 0.001, c: 0.003 });
    b.box(w * 0.5, 0.01, 0.003, BRANDS.halo, { y: 0.03, z: 0.005 });
    for (const x of [-1, 1]) for (const y of [-1, 1]) { b.cyl(0.012, 0.012, 0.02, 6, PAL.gun, { x: x * (w / 2 + 0.008), y: y * w * 0.36, z: -d / 2, rz: R90 }); b.cyl(0.01, 0.007, 0.16, 6, PAL.gun, { x: x * (w / 2 + 0.018), y: y * w * 0.36, z: 0.05, rx: R90 }); }
    b.box(r.w, r.h, 0.02, '#c4cbc7', { x: r.x, y: r.y, z: -0.0098, skip: 'f' });
    return smallPlate(m, ports, r, '#dfe2da', '#22302b');
  },
};
function apShape(b, m, ports) {
  const [w, , d] = m.size, r = bezel(ports, 0.012, 0.014), pro = m.id === 'ap-pro';
  const oct = (k) => Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * Math.PI * 2; const s = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const q = 0.5 / (0.25 + 0.75 * s); return [Math.cos(a) * w * k * q, Math.sin(a) * w * k * q]; });
  b.push(0, 0, -d * 0.6); b.prism(oct(1), d * 0.8, '#e6e8e1'); b.pop();
  b.push(0, 0, -d * 0.12); b.prism(oct(0.9), d * 0.2, PAL.white); b.pop();
  b.cyl(0.03, 0.03, 0.004, 12, pro ? '#9aa9c4' : '#c9cdc6', { y: 0.02, z: 0.0005, rx: R90 }); b.cyl(0.024, 0.024, 0.005, 12, PAL.white, { y: 0.02, z: 0.0005, rx: R90 });
  b.box(r.w, r.h, 0.02, '#dfe2da', { x: r.x, y: r.y, z: -0.0098, skip: 'f' });
  return smallPlate(m, ports, r, '#eceee6', '#22302b');
}

const modelCache = new Map();
let glowLevel = 0.1;
/** Printed faces keep a little light of their own, so ports stay readable in dark rooms. */
export function faceGlow(v) {
  glowLevel = v;
  for (const k of modelCache.values()) if (k.faceMat) k.faceMat.emissiveIntensity = v;
}
/** Geometry, face texture and light positions of a model; built once and kept. */
export function modelKit(modelId) {
  let kit = modelCache.get(modelId);
  if (kit) return kit;
  const m = getModel(modelId);
  const ports = getPorts(modelId).filter((p) => !p.hidden);
  const [w, h, d] = m.size;
  const b = new Builder(modelId);
  let plate;
  if (SHAPES[modelId]) plate = SHAPES[modelId](b, m, ports);
  else if (w >= 0.48) {
    const dark = DARK_FACE.has(modelId);
    chassis(b, w, h, d, dark ? '#2b3134' : '#b5b2a1');
    screwEars(b, h);
    plate = rackPlate(m, ports);
  } else {
    chassis(b, w, h, d, PAL.putty);
    plate = smallPlate(m, ports, { x: 0, y: 0, w, h }, PAL.putty, PAL.ink);
  }
  for (const p of ports) portHole(b, p);
  const leds = ports.map((p) => ({ portId: p.id, z: 0.0012, ...ledRect(ports, p) }));
  // power light
  if (w >= 0.48 && h < 0.1) leds.push({ portId: '#pwr', x: -w / 2 + 0.0125, y: -0.0315, w: 0.005, h: 0.005, z: 0.0012 });
  else if (['ap-std', 'ap-pro'].includes(modelId)) leds.push({ portId: '#pwr', x: 0, y: 0.02, w: 0.018, h: 0.018, z: 0.0035 });
  else if (modelId === 'ap-rugged') leds.push({ portId: '#pwr', x: 0.05, y: 0.065, w: 0.02, h: 0.008, z: 0.005 });
  else if (modelId === 'isp-ont') leds.push({ portId: '#pwr', x: -0.09, y: -0.018, w: 0.006, h: 0.006, z: 0.0012 });
  else if (modelId === 'rt-home') leds.push({ portId: '#pwr', x: -0.055, y: 0.0195, w: 0.012, h: 0.004, z: 0.0012 });
  const geos = b.geometries();
  kit = { model: m, ports, leds, geos, face: null, faceMat: null, size: m.size };
  if (plate) {
    const pos = [], nor = [], uv = [], r = plate.r;
    for (const [x0, y0, x1, y1] of plateCells(r, ports)) {
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]) {
        pos.push(x, y, 0); nor.push(0, 0, 1);
        uv.push((x - r.x) / r.w + 0.5, (y - r.y) / r.h + 0.5);
      }
    }
    kit.face = new THREE.BufferGeometry();
    kit.face.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    kit.face.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    kit.face.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const map = canvasTexture(plate.c);
    kit.faceMat = new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: glowLevel });
  }
  modelCache.set(modelId, kit);
  return kit;
}

const _o = new THREE.Object3D();
/** World matrix of a front-face pose. */
export function poseMatrix(pose, out = new THREE.Matrix4()) {
  _o.position.set(...pose.pos);
  _o.rotation.set(pose.pitch || 0, pose.yaw || 0, 0, 'YXZ');
  _o.scale.setScalar(1);
  _o.updateMatrix();
  return out.copy(_o.matrix);
}

/** A stand-alone copy of a model, for the ghost and the hand. */
export function modelObject(modelId, material = null) {
  const kit = modelKit(modelId);
  const g = new THREE.Group();
  for (const [name, geo] of Object.entries(kit.geos)) { const mesh = new THREE.Mesh(geo, material || MAT[name]); mesh.userData.keepGeometry = true; g.add(mesh); }
  if (kit.face) { const mesh = new THREE.Mesh(kit.face, material || kit.faceMat); mesh.userData.keepGeometry = true; g.add(mesh); }
  return g;
}

const ledGeo = new THREE.BoxGeometry(1, 1, 1);
const ledMat = new THREE.MeshBasicMaterial();
const _c = new THREE.Color();

/** All devices of the current site: instanced per model, plus one instanced mesh of lights. */
export class DeviceLayer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.items = new Map(); // deviceId -> {device, kit, pose, matrix, inverse}
    this.lights = [];
  }

  rebuild(site, siteState) {
    this.clear();
    this.group = new THREE.Group();
    this.scene.add(this.group);
    const byModel = new Map();
    for (const device of Object.values(siteState.devices)) {
      const pose = devicePose(site, device);
      const matrix = poseMatrix(pose);
      const kit = modelKit(device.model);
      const item = { device, kit, pose, matrix, inverse: matrix.clone().invert(), mount: getMount(site, device.mount) };
      this.items.set(device.id, item);
      if (!byModel.has(device.model)) byModel.set(device.model, []);
      byModel.get(device.model).push(item);
    }
    for (const list of byModel.values()) {
      const { kit } = list[0];
      const parts = Object.entries(kit.geos).map(([n, g]) => [g, MAT[n], n === 'lit']);
      if (kit.face) parts.push([kit.face, kit.faceMat, false]);
      for (const [geo, mat, cast] of parts) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.userData.keepGeometry = true;
        list.forEach((it, i) => mesh.setMatrixAt(i, it.matrix));
        mesh.castShadow = cast;
        mesh.receiveShadow = mat !== MAT.glow;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
      }
    }
    // link lights
    this.lights = [];
    for (const it of this.items.values()) for (const l of it.kit.leds) this.lights.push({ it, l, state: '', blink: false });
    if (this.lights.length) {
      this.leds = new THREE.InstancedMesh(ledGeo, ledMat, this.lights.length);
      this.leds.userData.keepGeometry = true;
      const local = new THREE.Matrix4();
      this.lights.forEach((x, i) => {
        local.makeScale(x.l.w, x.l.h, 0.0024).setPosition(x.l.x, x.l.y, x.l.z);
        this.leds.setMatrixAt(i, local.premultiply(x.it.matrix));
        this.leds.setColorAt(i, _c.set(LED.off));
      });
      this.leds.computeBoundingSphere();
      this.group.add(this.leds);
    }
    this.labels(site);
  }

  /** Name tapes on or beside each device. */
  labels() {
    const sheet = new LabelSheet(2048);
    const local = new THREE.Matrix4();
    for (const it of this.items.values()) {
      const { device, kit, mount } = it;
      if (!mount || mount.kind === 'ceiling' || device.model === 'jack-2') continue;
      const [, h, d] = kit.size;
      const r = sheet.text(device.name, { px: 40 });
      if (!r) break;
      let height = 0.016, max = 0.26;
      if (mount.kind === 'rack') { local.makeTranslation(-0.281, 0, 0.0035); height = 0.0125; max = 0.056; } else if (mount.kind === 'wall') local.makeTranslation(0, -h / 2 - 0.02, -d + 0.004);
      else local.makeRotationX(-0.35).setPosition(0, h / 2 + 0.009, -Math.min(d * 0.3, 0.03));
      if (device.model === 'mobile') max = 0.14;
      sheet.add(r, local.premultiply(it.matrix), height, max);
    }
    const mesh = sheet.mesh();
    if (mesh) this.group.add(mesh);
  }

  /** Set light colours from the analysis. */
  refreshLights(analysis) {
    if (!this.leds) return;
    this.lights.forEach((x, i) => {
      const id = x.it.device.id;
      let s = 'off';
      if (x.l.portId === '#pwr') s = analysis?.devices[id]?.powered ? 'up' : 'off';
      else {
        const p = analysis?.ports[`${id}:${x.l.portId}`];
        if (p?.linkId) {
          const link = analysis.links[p.linkId];
          if (!analysis.devices[id]?.powered && x.it.device.model !== 'patch-24' && x.it.device.model !== 'jack-2') s = 'off';
          else if (!p.up) s = 'down';
          else if (link?.stp === 'blocked') s = 'blocked';
          else s = link?.errors || (p.mbps && p.mbps < this.best(id, x.l.portId, p.peer)) ? 'slow' : 'up';
          if (x.it.device.model === 'patch-24' || x.it.device.model === 'jack-2') s = s === 'down' ? 'off' : s;
        }
      }
      x.state = s;
      x.phase = (i * 0.37) % 1;
      this.leds.setColorAt(i, _c.set(LED[s]));
    });
    this.leds.instanceColor.needsUpdate = true;
  }

  /** Best speed both ends could run. */
  best(dev, port, peer) {
    const top = (d, p) => { const it = this.items.get(d); const def = it && getPort(it.device.model, p); return def?.speeds?.length ? Math.max(...def.speeds) : 0; };
    const a = top(dev, port), b = peer ? top(peer.dev, peer.port) : a;
    return Math.min(a || b, b || a);
  }

  /** Slow blink for dead cables, faint traffic flicker for live ones. */
  tick(t) {
    if (!this.leds) return;
    const step = Math.floor(t * 8);
    if (step === this.step) return;
    this.step = step;
    let dirty = false;
    this.lights.forEach((x, i) => {
      if (x.l.portId === '#pwr' || (x.state !== 'down' && x.state !== 'up' && x.state !== 'slow')) return;
      let k;
      if (x.state === 'down') k = (t * 0.8) % 1 < 0.5 ? 1 : 0.12;
      else k = Math.sin((step * 12.9898 + i * 78.233) * 43.7585) > 0.72 ? 0.55 : 1;
      if (k === x.k) return;
      x.k = k; dirty = true;
      this.leds.setColorAt(i, _c.set(LED[x.state]).multiplyScalar(k));
    });
    if (dirty) this.leds.instanceColor.needsUpdate = true;
  }

  clear() {
    if (this.group) disposeTree(this.group);
    this.group = null; this.leds = null; this.items.clear(); this.lights = [];
  }
}

