// Low-poly furniture, plant and building props. Each draws around the origin: floor centre, front to +Z.
import { PAL, shade } from './materials.js';

const G = PAL.gun, W = PAL.birch, ST = PAL.steel;
const BOOKS = ['#8E3B2F', '#2D6A8E', '#C99A3B', '#1F5A4C', '#6B5B7B', '#C9C6B4', '#4B4F87', '#A85C44', '#54707A'];

function books(b, w, h, d, x, y, z, lean = true) {
  let cx = x - w / 2;
  while (cx < x + w / 2 - 0.05) {
    const t = 0.028 + b.rand() * 0.035;
    if (b.rand() < 0.13) { cx += t * 1.6; continue; }
    const hh = h * (0.68 + b.rand() * 0.27);
    b.box(t, hh, d * (0.8 + b.rand() * 0.18), BOOKS[Math.floor(b.rand() * BOOKS.length)], { x: cx + t / 2, y: y + hh / 2, z, skip: 'b', rz: lean && b.rand() < 0.06 ? 0.12 : 0 });
    cx += t + 0.002;
  }
}

function deskTop(b, w, h, d, top, frame) {
  b.box(w, 0.035, d, top, { y: h - 0.0175, c: 0.008, j: 0.02 });
  b.box(w - 0.12, 0.06, 0.03, frame, { y: h - 0.07, z: d / 2 - 0.06 });
  b.box(w - 0.12, 0.3, 0.02, shade(frame, 0.12), { y: h - 0.2, z: -d / 2 + 0.05 });
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) b.box(0.045, h - 0.06, 0.045, frame, { x: s * (w / 2 - 0.07), y: (h - 0.06) / 2 + 0.015, z: k * (d / 2 - 0.08) });
    b.box(0.055, 0.03, d - 0.08, frame, { x: s * (w / 2 - 0.07), y: 0.02, c: 0.008 });
  }
}

const P = {
  desk(b, col) {
    deskTop(b, 1.4, 0.74, 0.7, col || W, G);
    b.box(0.36, 0.46, 0.5, PAL.putty, { x: 0.44, y: 0.42, z: 0.02, c: 0.01 });
    for (const y of [0.29, 0.42, 0.55]) {
      b.box(0.32, 0.115, 0.012, shade(PAL.putty, 0.15), { x: 0.44, y, z: 0.274, skip: 'k' });
      b.box(0.1, 0.014, 0.014, G, { x: 0.44, y: y + 0.03, z: 0.285, skip: 'k' });
    }
  },
  'desk-long'(b, col) { deskTop(b, 2.4, 0.74, 0.8, col || W, G); },
  'table-round'(b, col) {
    b.cyl(0.43, 0.45, 0.035, 12, col || W, { y: 0.7225 });
    b.cyl(0.035, 0.035, 0.68, 6, G, { y: 0.37 });
    b.cyl(0.26, 0.05, 0.05, 8, G, { y: 0.025 });
  },
  counter(b, col) {
    const f = col || PAL.green;
    b.box(1.96, 0.94, 0.55, f, { y: 0.54, z: -0.02 });
    b.box(2.0, 0.05, 0.65, shade(W, -0.12), { y: 1.025, c: 0.012 });
    b.box(1.9, 0.09, 0.5, PAL.dark, { y: 0.045 });
    for (let i = 0; i < 5; i++) b.box(0.34, 0.76, 0.02, shade(f, 0.09), { x: -0.768 + i * 0.384, y: 0.55, z: 0.262, c: 0.008, skip: 'k' });
  },
  'shelf-low'(b, col) {
    const c = col || W;
    b.box(1.0, 0.03, 0.4, c, { y: 0.785, c: 0.006 });
    b.box(0.95, 0.03, 0.37, c, { y: 0.42 });
    b.box(0.95, 0.05, 0.37, c, { y: 0.05 });
    for (const s of [-1, 1]) b.box(0.03, 0.77, 0.38, shade(c, -0.05), { x: s * 0.485, y: 0.385 });
    b.box(0.94, 0.74, 0.012, shade(c, -0.18), { y: 0.4, z: -0.185 });
    books(b, 0.5, 0.31, 0.26, -0.2, 0.435, -0.02);
    books(b, 0.34, 0.3, 0.26, 0.28, 0.075, -0.02);
    b.box(0.34, 0.22, 0.28, '#7F9C92', { x: -0.24, y: 0.19, c: 0.012 });
  },
  chair(b, col) {
    const c = col || '#2F5F73';
    b.box(0.44, 0.07, 0.42, c, { y: 0.46, c: 0.02 });
    b.box(0.4, 0.4, 0.05, c, { y: 0.7, z: -0.21, rx: -0.12, c: 0.018 });
    b.box(0.05, 0.2, 0.03, G, { y: 0.52, z: -0.225 });
    b.cyl(0.025, 0.025, 0.32, 6, G, { y: 0.27 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box(0.04, 0.03, 0.23, G, { x: Math.sin(a) * 0.115, y: 0.075, z: Math.cos(a) * 0.115, ry: a });
      b.ico(0.028, 0.03, 0.028, PAL.black, { x: Math.sin(a) * 0.22, y: 0.03, z: Math.cos(a) * 0.22, lo: true });
    }
  },
  stool(b, col) {
    b.cyl(0.17, 0.18, 0.05, 10, col || W, { y: 0.675 });
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) / 4) * Math.PI * 2;
      b.box(0.025, 0.66, 0.025, G, { x: Math.sin(a) * 0.14, y: 0.33, z: Math.cos(a) * 0.14, rx: -0.09 * Math.cos(a), rz: 0.09 * Math.sin(a) });
    }
    b.cyl(0.13, 0.13, 0.018, 8, G, { y: 0.24 });
  },
  sofa(b, col) {
    const c = col || '#B4694A', l = shade(c, 0.1);
    b.box(1.8, 0.24, 0.8, c, { y: 0.22, c: 0.03 });
    b.box(1.8, 0.5, 0.2, c, { y: 0.54, z: -0.32, c: 0.045, rx: -0.06 });
    for (const s of [-1, 1]) {
      b.box(0.18, 0.36, 0.8, shade(c, -0.05), { x: s * 0.81, y: 0.42, c: 0.04 });
      b.box(0.7, 0.14, 0.58, l, { x: s * 0.355, y: 0.4, z: 0.08, c: 0.035 });
      b.box(0.68, 0.36, 0.14, l, { x: s * 0.355, y: 0.6, z: -0.18, c: 0.045, rx: -0.12 });
      for (const z of [-0.3, 0.3]) b.box(0.05, 0.1, 0.05, shade(W, -0.4), { x: s * 0.8, y: 0.05, z });
    }
    b.box(0.34, 0.34, 0.1, PAL.yellow, { x: -0.5, y: 0.62, z: -0.05, c: 0.035, rx: -0.35, rz: 0.15 });
  },
  bed(b, col) {
    const c = col || '#4E7F8C';
    b.box(1.4, 0.22, 2.0, shade(W, -0.08), { y: 0.2, c: 0.015 });
    b.box(1.34, 0.18, 1.92, PAL.white, { y: 0.39, c: 0.04 });
    b.box(1.4, 0.1, 1.3, c, { y: 0.46, z: 0.33, c: 0.04 });
    b.box(1.38, 0.05, 0.28, shade(c, 0.25), { y: 0.5, z: -0.25, c: 0.02 });
    for (const s of [-1, 1]) b.box(0.55, 0.12, 0.38, '#F4F1E6', { x: s * 0.32, y: 0.51, z: -0.7, c: 0.045, rx: -0.15 });
    b.box(1.4, 0.9, 0.06, shade(W, -0.08), { y: 0.45, z: -0.97, c: 0.015 });
    for (const x of [-0.62, 0.62]) for (const z of [-0.9, 0.9]) b.box(0.07, 0.1, 0.07, shade(W, -0.35), { x, y: 0.05, z });
  },
  bookshelf(b, col) {
    const c = col || shade(W, -0.08);
    for (const s of [-1, 1]) b.box(0.035, 2.0, 0.35, c, { x: s * 0.4825, y: 1.0 });
    b.box(0.93, 1.96, 0.012, shade(c, -0.25), { y: 1.0, z: -0.165 });
    for (let i = 0; i <= 5; i++) {
      const y = 0.06 + i * 0.384;
      b.box(0.93, 0.03, 0.33, c, { y });
      if (i < 5) books(b, 0.88, 0.31, 0.22, 0, y + 0.015, -0.03);
    }
  },
  'library-stack'(b, col) {
    const c = col || shade(W, -0.22);
    for (const x of [-1.48, -0.5, 0.5, 1.48]) b.box(0.04, 2.1, 0.5, c, { x, y: 1.05 });
    b.box(3.0, 0.05, 0.505, c, { y: 2.08 });
    b.box(2.92, 2.0, 0.012, shade(c, -0.3), { y: 1.03 });
    for (let i = 0; i < 5; i++) {
      const y = 0.09 + i * 0.4;
      b.box(2.92, 0.03, 0.46, c, { y });
      for (const x of [-0.99, 0, 0.99]) for (const s of [-1, 1]) books(b, 0.9, 0.33, 0.18, x, y + 0.015, s * 0.125, false);
    }
    b.box(2.92, 0.07, 0.44, shade(c, -0.3), { y: 0.035 });
  },
  cabinet(b, col) {
    const c = col || PAL.putty;
    b.box(0.9, 1.04, 0.45, c, { y: 0.58, c: 0.012 });
    b.box(0.84, 0.07, 0.4, G, { y: 0.035 });
    for (const s of [-1, 1]) {
      b.box(0.42, 0.96, 0.014, shade(c, 0.12), { x: s * 0.217, y: 0.58, z: 0.229, c: 0.005, skip: 'k' });
      b.box(0.015, 0.14, 0.02, G, { x: s * 0.03, y: 0.62, z: 0.243 });
    }
  },
  filing(b, col) {
    const c = col || '#8D9A94';
    b.box(0.5, 1.3, 0.6, c, { y: 0.65, c: 0.012 });
    for (let i = 0; i < 4; i++) {
      const y = 0.19 + i * 0.31;
      b.box(0.45, 0.28, 0.014, shade(c, 0.1), { y, z: 0.304, c: 0.005, skip: 'k' });
      b.box(0.14, 0.02, 0.022, G, { y: y + 0.03, z: 0.318 });
      b.box(0.1, 0.045, 0.006, PAL.paper, { y: y + 0.085, z: 0.312 });
    }
  },
  plant(b, col) {
    b.cyl(0.13, 0.18, 0.32, 8, col || '#C4714E', { y: 0.16 });
    b.cyl(0.165, 0.165, 0.02, 8, '#4A3628', { y: 0.315 });
    b.cyl(0.018, 0.014, 0.4, 5, '#6B5136', { y: 0.5 });
    for (let i = 0; i < 9; i++) {
      const c = shade(PAL.leaf, (b.rand() - 0.5) * 0.3);
      b.push(0, 0.5 + i * 0.045, 0, i * 2.4);
      b.push(0, 0, 0, 0, -(0.4 + (i % 3) * 0.32));
      for (const s of [-1, 1]) for (const f of [-1, 1]) b.face([[0, 0, 0], [s * 0.065, 0.16, 0.02], [0, 0.36, -0.02]], s > 0 ? c : shade(c, -0.1), { out: [0, 0, f] });
      b.pop().pop();
    }
  },
  lamp(b, col) {
    b.cyl(0.14, 0.13, 0.03, 10, G, { y: 0.015 });
    b.cyl(0.012, 0.012, 1.2, 6, G, { y: 0.62 });
    b.cyl(0.175, 0.11, 0.26, 10, col || '#FFE3B0', { y: 1.35, m: 'glow', open: true });
    b.cyl(0.165, 0.1, 0.25, 10, '#FFF3D8', { y: 1.35, m: 'glow' });
  },
  whiteboard(b) {
    const ink = ['#2D6A8E', PAL.fault, '#1F5A4C'], wh = '#F7F8F4';
    b.box(1.8, 1.1, 0.03, ST, { c: 0.008 });
    b.box(1.72, 1.02, 0.01, wh, { z: 0.014 });
    b.box(1.0, 0.03, 0.06, ST, { y: -0.53, z: 0.04 });
    for (let i = 0; i < 6; i++) b.box(0.3 + b.rand() * 0.4, 0.012, 0.002, ink[i % 3], { x: -0.45 + b.rand() * 0.2, y: 0.35 - i * 0.1, z: 0.021 });
    for (const [y, c] of [[0.2, ink[0]], [-0.15, ink[2]]]) {
      b.box(0.26, 0.16, 0.002, c, { x: 0.45, y, z: 0.021 });
      b.box(0.24, 0.14, 0.002, wh, { x: 0.45, y, z: 0.023 });
    }
    b.box(0.01, 0.2, 0.002, ink[1], { x: 0.45, y: 0.025, z: 0.021 });
  },
  monitor(b) {
    b.box(0.24, 0.015, 0.18, G, { y: 0.0075, c: 0.004 });
    b.box(0.05, 0.16, 0.03, G, { y: 0.09, z: -0.04 });
    b.box(0.55, 0.33, 0.035, PAL.dark, { y: 0.285, c: 0.008 });
    b.box(0.52, 0.295, 0.004, '#27495A', { y: 0.288, z: 0.018, m: 'glow' });
    b.box(0.52, 0.03, 0.004, '#3F6E80', { y: 0.42, z: 0.0195, m: 'glow' });
    for (let i = 0; i < 4; i++) b.box(0.16 + b.rand() * 0.2, 0.012, 0.003, '#7FA7B0', { x: -0.1, y: 0.37 - i * 0.045, z: 0.0205, m: 'glow' });
  },
  espresso(b, col) {
    const c = col || '#B5342A';
    b.box(0.7, 0.1, 0.48, G, { y: 0.06, c: 0.01 });
    b.box(0.7, 0.2, 0.44, c, { y: 0.39, z: -0.02, c: 0.03 });
    b.box(0.62, 0.2, 0.18, shade(c, -0.15), { y: 0.21, z: -0.13 });
    b.box(0.62, 0.012, 0.42, ST, { y: 0.496 });
    for (const x of [-0.18, 0.18]) {
      b.cyl(0.035, 0.04, 0.05, 8, ST, { x, y: 0.265, z: 0.12 });
      b.box(0.03, 0.02, 0.14, PAL.black, { x, y: 0.25, z: 0.2 });
      b.cyl(0.03, 0.036, 0.055, 8, PAL.white, { x, y: 0.137, z: 0.12 });
    }
    for (let i = 0; i < 4; i++) b.cyl(0.03, 0.036, 0.05, 7, PAL.white, { x: -0.24 + i * 0.09, y: 0.526, z: -0.05 });
    b.cyl(0.02, 0.02, 0.01, 8, PAL.white, { x: 0.27, y: 0.4, z: 0.205, rx: Math.PI / 2 });
  },
  microwave(b, col) {
    b.box(0.5, 0.29, 0.38, col || '#D8D9D2', { y: 0.15, c: 0.012 });
    b.box(0.33, 0.21, 0.008, PAL.dark, { x: -0.06, y: 0.15, z: 0.191 });
    b.box(0.015, 0.2, 0.025, ST, { x: 0.125, y: 0.15, z: 0.2 });
    b.box(0.07, 0.03, 0.006, '#5FBF7A', { x: 0.195, y: 0.23, z: 0.192, m: 'glow' });
    for (let i = 0; i < 3; i++) b.box(0.07, 0.022, 0.006, G, { x: 0.195, y: 0.17 - i * 0.04, z: 0.192 });
  },
  fridge(b, col) {
    const c = col || '#DDE0D8';
    b.box(0.8, 1.86, 0.66, c, { y: 0.97, c: 0.02 });
    b.box(0.74, 0.06, 0.6, G, { y: 0.03 });
    b.box(0.77, 1.2, 0.03, shade(c, 0.2), { y: 0.68, z: 0.34, c: 0.01, skip: 'k' });
    b.box(0.77, 0.56, 0.03, shade(c, 0.2), { y: 1.58, z: 0.34, c: 0.01, skip: 'k' });
    b.box(0.025, 0.5, 0.035, ST, { x: -0.33, y: 0.9, z: 0.37 });
    b.box(0.025, 0.28, 0.035, ST, { x: -0.33, y: 1.52, z: 0.37 });
    b.box(0.09, 0.12, 0.004, PAL.yellow, { x: 0.12, y: 1.6, z: 0.357, rz: 0.1 });
    b.box(0.08, 0.1, 0.004, '#7FB4C4', { x: 0.24, y: 1.55, z: 0.357, rz: -0.07 });
  },
  'school-desk'(b, col) {
    const f = '#5B7F8C';
    b.box(0.6, 0.03, 0.5, col || W, { y: 0.685, c: 0.008, j: 0.02 });
    b.box(0.52, 0.09, 0.4, f, { y: 0.61, skip: 'f' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.028, 0.67, 0.028, f, { x: sx * 0.26, y: 0.335, z: sz * 0.21, skip: 'tb' });
  },
  lockers(b, col) {
    const c = col || '#4F8A9B';
    b.box(1.8, 1.84, 0.44, shade(c, -0.15), { y: 0.98 });
    b.box(1.8, 0.06, 0.4, G, { y: 0.03 });
    for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) {
      const x = -0.75 + i * 0.3, y = 0.52 + k * 0.92;
      b.box(0.28, 0.89, 0.014, shade(c, i % 2 ? 0.1 : 0), { x, y, z: 0.226, c: 0.004, skip: 'k' });
      for (let q = 0; q < 3; q++) b.box(0.14, 0.008, 0.003, shade(c, -0.4), { x, y: y + 0.32 - q * 0.03, z: 0.2345 });
      b.box(0.02, 0.05, 0.02, ST, { x: x + 0.1, y, z: 0.238 });
    }
  },
  'pallet-rack'(b, col) {
    const up = '#2D6A8E', beam = col || '#E08A2E';
    for (const x of [-1.31, 1.31]) {
      for (const z of [-0.45, 0.45]) b.box(0.08, 4.0, 0.07, up, { x, y: 2.0, z, skip: 'b' });
      for (let i = 0; i < 4; i++) b.box(0.03, 1.2, 0.03, up, { x, y: 0.6 + i * 0.95, rx: i % 2 ? 0.72 : -0.72 });
    }
    for (const y of [1.3, 2.6, 3.8]) {
      for (const z of [-0.45, 0.45]) b.box(2.54, 0.11, 0.05, beam, { y, z });
      b.box(2.54, 0.02, 0.9, shade(W, -0.15), { y: y + 0.065, j: 0.03 });
    }
    for (const y of [0, 1.375, 2.675]) for (const x of [-0.64, 0.64]) {
      if (b.rand() < 0.16) continue;
      const h = 0.55 + b.rand() * 0.4, cc = ['#C09A68', '#B08A5A', '#C9A878', '#8FA3A0'][Math.floor(b.rand() * 4)];
      b.box(1.0, 0.1, 0.86, shade(W, -0.25), { x, y: y + 0.06 });
      if (b.rand() < 0.5) b.box(0.96, h, 0.82, cc, { x, y: y + 0.11 + h / 2, c: 0.012 });
      else {
        b.box(0.47, h * 0.6, 0.8, cc, { x: x - 0.24, y: y + 0.11 + h * 0.3 });
        b.box(0.47, h * 0.8, 0.8, shade(cc, -0.1), { x: x + 0.24, y: y + 0.11 + h * 0.4 });
        b.box(0.44, h * 0.35, 0.7, shade(cc, 0.12), { x: x - 0.24, y: y + 0.11 + h * 0.78 });
      }
      b.box(0.14, 0.1, 0.004, PAL.white, { x: x + 0.2, y: y + 0.11 + h * 0.4, z: 0.415 });
    }
  },
  pallet(b, col) {
    const c = col || '#C09A68';
    for (const x of [-0.54, 0, 0.54]) b.box(0.1, 0.09, 1.0, shade(W, -0.3), { x, y: 0.045 });
    for (let i = 0; i < 6; i++) b.box(1.2, 0.022, 0.12, shade(W, -0.12), { y: 0.101, z: -0.44 + i * 0.176, j: 0.05 });
    for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) {
      if (y === 2 && x === 1 && z === 1) continue;
      b.box(0.56, 0.315, 0.47, shade(c, (b.rand() - 0.5) * 0.18), { x: -0.29 + x * 0.58, y: 0.27 + y * 0.32, z: -0.245 + z * 0.49, c: 0.008 });
    }
  },
  crate(b, col) {
    const c = col || W;
    b.box(0.74, 0.74, 0.74, shade(c, -0.15), { y: 0.4 });
    for (const a of [-1, 1]) {
      for (const s of [-1, 1]) {
        b.box(0.09, 0.8, 0.04, c, { x: a * 0.355, y: 0.4, z: s * 0.38 });
        b.box(0.04, 0.8, 0.08, c, { x: s * 0.38, y: 0.4, z: a * 0.32 });
        b.box(0.62, 0.09, 0.038, c, { y: a > 0 ? 0.755 : 0.045, z: s * 0.38 });
        b.box(0.038, 0.09, 0.56, c, { x: s * 0.38, y: a > 0 ? 0.755 : 0.045 });
      }
      b.box(0.8, 0.09, 0.03, c, { y: 0.4, z: a * 0.38, rz: 0.8 });
      b.box(0.03, 0.09, 0.72, c, { x: a * 0.38, y: 0.4, rx: 0.8 });
    }
    b.box(0.72, 0.02, 0.72, shade(c, 0.05), { y: 0.78 });
  },
  forklift(b, col) {
    const c = col || PAL.yellow, X = Math.PI / 2;
    b.box(1.0, 0.5, 1.4, c, { y: 0.55, z: -0.45, c: 0.06 });
    b.box(1.06, 0.62, 0.4, shade(G, -0.1), { y: 0.62, z: -1.08, c: 0.08 });
    b.box(0.5, 0.12, 0.5, PAL.black, { y: 0.86, z: -0.6, c: 0.03 });
    b.box(0.5, 0.5, 0.1, PAL.black, { y: 1.1, z: -0.86, rx: -0.12, c: 0.03 });
    for (const s of [-1, 1]) {
      b.box(0.05, 1.2, 0.05, G, { x: s * 0.46, y: 1.4, z: -0.95 });
      b.box(0.05, 1.28, 0.05, G, { x: s * 0.46, y: 1.4, z: 0.1, rx: -0.12 });
      b.box(0.09, 2.05, 0.12, G, { x: s * 0.3, y: 1.05, z: 0.45 });
      b.box(0.13, 0.05, 0.85, ST, { x: s * 0.25, y: 0.09, z: 0.9 });
      b.cyl(0.25, 0.25, 0.2, 10, PAL.black, { x: s * 0.5, y: 0.25, z: 0.05, rz: X });
      b.cyl(0.12, 0.12, 0.22, 8, ST, { x: s * 0.5, y: 0.25, z: 0.05, rz: X });
      b.cyl(0.2, 0.2, 0.18, 10, PAL.black, { x: s * 0.45, y: 0.2, z: -0.95, rz: X });
    }
    b.box(1.0, 0.05, 1.15, G, { y: 2.03, z: -0.44 });
    b.box(0.8, 0.45, 0.05, G, { y: 0.35, z: 0.52 });
    for (const y of [0.7, 1.4, 1.98]) b.box(0.6, 0.07, 0.08, G, { y, z: 0.45 });
    b.cyl(0.02, 0.02, 0.45, 5, G, { y: 1.0, z: -0.08, rx: -0.5 });
    b.cyl(0.14, 0.14, 0.025, 8, PAL.black, { y: 1.2, z: -0.2, rx: -0.5 });
    b.cyl(0.05, 0.05, 0.09, 6, '#E8832A', { y: 2.1, z: -0.8, m: 'glow' });
  },
  conveyor(b, col) {
    b.box(4.0, 0.07, 0.62, PAL.black, { y: 0.84 });
    for (const s of [-1, 1]) b.box(4.0, 0.16, 0.06, col || PAL.yellow, { y: 0.81, z: s * 0.37, c: 0.01 });
    for (let i = 0; i < 20; i++) b.cyl(0.03, 0.03, 0.66, 6, ST, { x: -1.9 + i * 0.2, y: 0.862, rx: Math.PI / 2 });
    for (const x of [-1.8, -0.6, 0.6, 1.8]) for (const s of [-1, 1]) b.box(0.07, 0.75, 0.07, G, { x, y: 0.375, z: s * 0.33 });
    b.box(0.5, 0.32, 0.4, '#2D6A8E', { x: 0.1, y: 0.6, c: 0.02 });
    b.cyl(0.13, 0.13, 0.35, 8, G, { x: 0.5, y: 0.6, rz: Math.PI / 2 });
  },
  'exam-bed'(b, col) {
    const c = col || '#4F8F92';
    b.box(0.72, 0.1, 1.28, c, { y: 0.76, z: 0.3, c: 0.03 });
    b.box(0.72, 0.1, 0.62, c, { y: 0.8, z: -0.62, rx: 0.22, c: 0.03 });
    b.box(0.4, 0.012, 1.2, PAL.white, { y: 0.815, z: 0.3 });
    b.box(0.6, 0.06, 1.7, ST, { y: 0.66 });
    b.box(0.4, 0.42, 0.7, PAL.white, { y: 0.4, c: 0.02 });
    b.box(0.66, 0.12, 1.5, G, { y: 0.12, c: 0.02 });
    for (const x of [-0.28, 0.28]) for (const z of [-0.65, 0.65]) b.cyl(0.05, 0.05, 0.05, 7, PAL.black, { x, y: 0.05, z, rz: Math.PI / 2 });
  },
  curtain(b, col) {
    const c = col || '#9CC5BF', n = 14, w = 1.8 / n;
    b.cyl(0.015, 0.015, 1.84, 5, ST, { y: 1.98, rz: Math.PI / 2 });
    for (let i = 0; i < n; i++) {
      const z = i % 2 ? 0.03 : -0.03, x = -0.9 + i * w;
      const v = [[x, 0.25, z], [x + w, 0.25, -z], [x + w, 1.96, -z], [x, 1.96, z]];
      for (const f of [-1, 1]) b.face(v, shade(c, i % 2 ? -0.05 : 0.05), { out: [0, 0, f] });
    }
  },
  'scanner-mri'(b, col) {
    const c = col || '#EDEFEA', n = 16, cy = 1.06;
    const ring = (r, sq) => Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2, k = sq ? 1 / Math.max(Math.abs(Math.cos(a)) ** 0.7, Math.abs(Math.sin(a)) ** 0.7, 0.88) : 1;
      return [Math.cos(a) * r * k, cy + Math.sin(a) * Math.min(r * k, 1.04)];
    });
    const O = ring(1.02, true), I = ring(0.48), H = ring(0.38);
    for (let i = 0; i < n; i++) {
      const mx = I[i][0] + I[i + 1][0], my = I[i][1] + I[i + 1][1] - 2 * cy;
      for (const s of [-1, 1]) {
        const z = s * 0.62, zi = s * 0.7;
        b.face([[...O[i], z], [...O[i + 1], z], [...I[i + 1], zi], [...I[i], zi]], c, { out: [0, 0, s] });
        b.face([[...I[i], zi], [...I[i + 1], zi], [...H[i + 1], z], [...H[i], z]], '#7FB6B8', { out: [0, 0, s] });
      }
      b.face([[...O[i], -0.62], [...O[i + 1], -0.62], [...O[i + 1], 0.62], [...O[i], 0.62]], shade(c, -0.05), { out: [mx, my, 0] });
      b.face([[...H[i], -0.62], [...H[i + 1], -0.62], [...H[i + 1], 0.62], [...H[i], 0.62]], '#C9D6D3', { out: [-mx, -my, 0] });
    }
    b.box(0.6, 0.42, 0.5, c, { y: 0.21, z: 0.65, c: 0.03 });
    b.box(0.52, 0.1, 1.5, '#4F8F92', { y: 0.76, z: 0.12, c: 0.03 });
    b.box(0.44, 0.34, 0.24, shade(c, -0.08), { y: 0.55, z: 0.74, c: 0.02 });
  },
  crac(b, col) {
    const c = col || '#D3D7D2';
    b.box(1.2, 1.95, 0.86, c, { y: 1.02, c: 0.02 });
    b.box(1.16, 0.05, 0.8, G, { y: 0.025 });
    for (const x of [-0.29, 0.29]) {
      b.box(0.55, 1.2, 0.012, shade(c, 0.2), { x, y: 0.7, z: 0.432, skip: 'k' });
      for (let i = 0; i < 9; i++) b.box(0.44, 0.03, 0.02, G, { x, y: 0.28 + i * 0.1, z: 0.44, rx: 0.4 });
    }
    b.box(0.3, 0.18, 0.012, PAL.dark, { y: 1.62, z: 0.434 });
    b.box(0.24, 0.1, 0.004, '#8FD0C2', { y: 1.63, z: 0.442, m: 'glow' });
  },
  'cable-tray'(b, col) {
    const c = col || ST;
    for (const s of [-1, 1]) {
      b.box(2.0, 0.07, 0.012, c, { z: s * 0.144 });
      for (const x of [-0.7, 0.7]) b.box(0.012, 0.3, 0.012, G, { x, y: 0.15, z: s * 0.144 });
    }
    for (let i = 0; i < 8; i++) b.box(0.025, 0.012, 0.28, c, { x: -0.875 + i * 0.25, y: -0.035 });
  },
  tree(b, col) {
    const c = col || PAL.leaf, t = '#75583E';
    b.cyl(0.15, 0.09, 1.6, 6, t, { y: 0.8 });
    b.cyl(0.05, 0.03, 0.8, 5, t, { x: 0.22, y: 1.6, rz: -0.7 });
    b.ico(0.78, 0.8, 0.78, c, { y: 2.45, wob: 0.1, j: 0.09 });
    b.ico(0.56, 0.6, 0.56, shade(c, 0.1), { x: 0.2, y: 3.35, z: -0.1, wob: 0.1, j: 0.09 });
    b.ico(0.42, 0.4, 0.42, shade(c, -0.08), { x: -0.36, y: 1.95, z: 0.3, wob: 0.1, j: 0.09 });
  },
  bush(b, col) {
    const c = col || shade(PAL.leaf, -0.08);
    b.ico(0.42, 0.36, 0.42, c, { y: 0.32, wob: 0.12, j: 0.09 });
    b.ico(0.25, 0.22, 0.25, shade(c, 0.12), { x: 0.2, y: 0.46, z: 0.12, wob: 0.12, j: 0.09 });
  },
  fence(b, col) {
    const c = col || shade(W, -0.1), d = shade(c, -0.2);
    for (let i = 0; i < 9; i++) b.box(0.15, 1.02 + (i % 2) * 0.05, 0.022, c, { x: -0.89 + i * 0.2225, y: 0.62, z: 0.02, j: 0.05 });
    for (const y of [0.35, 0.95]) b.box(2.0, 0.08, 0.04, d, { y, z: -0.015 });
    for (const x of [-0.97, 0.97]) b.box(0.08, 1.2, 0.08, d, { x, y: 0.6, z: -0.03 });
  },
  bollard(b, col) {
    const c = col || PAL.yellow;
    b.cyl(0.09, 0.09, 0.86, 8, c, { y: 0.43 });
    b.cyl(0.09, 0.05, 0.04, 8, c, { y: 0.88 });
    b.cyl(0.093, 0.093, 0.12, 8, PAL.black, { y: 0.6, open: true });
    b.cyl(0.13, 0.1, 0.03, 8, G, { y: 0.015 });
  },
  dumpster(b, col) {
    const c = col || '#3E7A5E';
    b.box(1.7, 0.95, 0.95, c, { y: 0.63, c: 0.03 });
    for (const x of [-0.6, 0, 0.6]) b.box(0.08, 0.85, 0.04, shade(c, -0.15), { x, y: 0.62, z: 0.49 });
    b.box(1.78, 0.07, 1.06, PAL.dark, { y: 1.17, rx: 0.12, c: 0.02 });
    b.box(1.8, 0.07, 0.06, shade(c, 0.1), { y: 1.07, z: 0.49 });
    for (const x of [-0.7, 0.7]) for (const z of [-0.35, 0.35]) b.cyl(0.08, 0.08, 0.06, 7, PAL.black, { x, y: 0.08, z, rz: Math.PI / 2 });
  },
  'street-lamp'(b) {
    b.cyl(0.13, 0.11, 0.5, 8, G, { y: 0.25 });
    b.cyl(0.06, 0.045, 3.7, 6, G, { y: 2.3 });
    b.cyl(0.05, 0.14, 0.1, 8, G, { y: 4.1 });
    b.cyl(0.11, 0.14, 0.26, 8, '#FFDFA0', { y: 4.27, m: 'glow' });
    b.cyl(0.17, 0.03, 0.12, 8, G, { y: 4.46 });
  },
  'job-board'(b) {
    const post = shade(W, -0.25), pins = [PAL.fault, PAL.yellow, '#2D6A8E'];
    for (const x of [-0.82, 0.82]) {
      b.box(0.07, 1.82, 0.07, post, { x, y: 0.91 });
      b.box(0.09, 0.05, 0.15, post, { x, y: 0.025 });
    }
    b.box(1.72, 1.12, 0.05, PAL.green, { y: 1.25, z: 0.01, c: 0.01 });
    b.box(1.6, 1.0, 0.02, '#C39A66', { y: 1.25, z: 0.03 });
    b.box(1.8, 0.05, 0.14, PAL.green, { y: 1.85 });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
      b.push(-0.57 + i * 0.38 + (b.rand() - 0.5) * 0.04, 1.48 - k * 0.46, 0.043, 0, 0, (b.rand() - 0.5) * 0.14);
      b.box(0.27, 0.36, 0.004, PAL.paper);
      b.box(0.27, 0.055, 0.003, i === 1 && k ? PAL.yellow : PAL.green, { y: 0.15, z: 0.002 });
      for (let q = 0; q < 5; q++) b.box(0.12 + b.rand() * 0.09, 0.008, 0.002, '#8FA195', { x: -0.02, y: 0.08 - q * 0.045, z: 0.003 });
      b.cyl(0.012, 0.012, 0.02, 6, pins[(i + k) % 3], { y: 0.165, z: 0.01, rx: Math.PI / 2 });
      b.pop();
    }
  },
  workbench(b, col) {
    b.box(2.2, 0.07, 0.8, col || shade(W, -0.1), { y: 0.865, c: 0.012, j: 0.02 });
    for (const x of [-0.98, 0.98]) for (const z of [-0.3, 0.3]) b.box(0.1, 0.83, 0.1, shade(W, -0.3), { x, y: 0.415, z });
    b.box(1.9, 0.04, 0.66, shade(W, -0.22), { y: 0.22 });
    b.box(1.86, 0.12, 0.04, shade(W, -0.3), { y: 0.76, z: 0.3 });
    b.box(0.44, 0.24, 0.36, PAL.green, { x: -0.55, y: 0.36, c: 0.02 });
    b.box(0.3, 0.3, 0.3, '#C09A68', { x: 0.1, y: 0.39 });
    b.cyl(0.14, 0.14, 0.12, 10, '#2F6DB5', { x: 0.62, y: 0.3 });
  },
  'tool-chest'(b, col) {
    const c = col || '#B5342A';
    b.box(0.9, 0.86, 0.48, c, { y: 0.51, c: 0.015 });
    b.box(0.88, 0.05, 0.46, PAL.black, { y: 0.965 });
    [0.18, 0.35, 0.5, 0.62, 0.74, 0.86].forEach((y, i) => {
      const h = i < 2 ? 0.15 : 0.105;
      b.box(0.82, h, 0.012, shade(c, 0.1), { y, z: 0.245, skip: 'k' });
      b.box(0.74, 0.014, 0.02, ST, { y: y + h / 2 - 0.025, z: 0.255 });
    });
    for (const x of [-0.36, 0.36]) for (const z of [-0.17, 0.17]) b.cyl(0.045, 0.045, 0.04, 7, PAL.black, { x, y: 0.045, z, rz: Math.PI / 2 });
  },
  rug(b, col) {
    const c = col || '#A5553E';
    b.box(2.0, 0.012, 1.4, c, { y: 0.012, skip: 'b' });
    b.box(1.8, 0.004, 1.2, shade(c, 0.35), { y: 0.0195, skip: 'b' });
    b.box(1.7, 0.004, 1.1, shade(c, -0.06), { y: 0.0225, skip: 'b' });
    for (let i = 0; i < 5; i++) b.box(0.16, 0.003, 0.16, PAL.yellow, { x: -0.6 + i * 0.3, y: 0.026, ry: Math.PI / 4, skip: 'b' });
  },
  'box-stack'(b, col) {
    const c = col || '#C09A68', t = '#E3D2AC';
    b.box(0.66, 0.42, 0.64, c, { y: 0.21, c: 0.006 });
    b.box(0.52, 0.32, 0.5, shade(c, 0.1), { x: 0.03, y: 0.58, ry: 0.22, c: 0.006 });
    b.box(0.36, 0.24, 0.34, shade(c, -0.08), { x: -0.05, y: 0.86, ry: -0.3, c: 0.006 });
    b.box(0.07, 0.12, 0.002, t, { y: 0.36, z: 0.3215 });
    b.box(0.14, 0.09, 0.002, PAL.white, { x: 0.2, y: 0.18, z: 0.3215 });
  },
};

export const PROP_TYPES = Object.keys(P);

/** Draw a prop with the builder's current transform. Unknown types become a plain block. */
export function buildProp(b, type, color) {
  const f = P[type];
  if (f) f(b, color || null);
  else b.box(0.6, 0.6, 0.6, color || PAL.putty, { y: 0.3, c: 0.02 });
}

/** Van: bonnet to +Z, open rear doors at -Z. Footprint w x h x d. */
export const VAN_SIZE = [2.1, 2.4, 4.9];
export function buildVan(b) {
  const g = PAL.green, w = PAL.white, X = Math.PI / 2, glassy = '#8FB4BC', side = 0.95;
  for (const s of [-1, 1]) {
    b.box(0.06, 1.1, 3.35, g, { x: s * side, y: 0.95, z: -0.7, c: 0.02 });
    b.box(0.06, 0.72, 3.35, w, { x: s * (side - 0.015), y: 1.86, z: -0.7, c: 0.02 });
    b.box(0.066, 0.09, 3.35, PAL.yellow, { x: s * side, y: 1.5, z: -0.7 });
    b.box(0.07, 0.12, 4.3, PAL.dark, { x: s * side, y: 0.4, z: -0.2 });
    b.box(0.05, 1.72, 0.86, g, { x: s * (side + 0.06), y: 1.32, z: -1.92, c: 0.015 });
    b.box(0.055, 0.34, 0.5, glassy, { x: s * (side + 0.06), y: 1.86, z: -1.95 });
    b.box(0.12, 0.26, 0.07, PAL.fault, { x: s * 0.9, y: 0.72, z: -2.37 });
    b.box(0.12, 0.1, 0.07, '#E8A33A', { x: s * 0.9, y: 0.92, z: -2.37 });
    b.push(s * 0.9, 0, 0, -X);
    b.prism([[0.98, 0.42], [2.36, 0.42], [2.36, 0.98], [2.2, 1.12], [1.72, 1.24], [0.98, 1.24]], 0.12, g);
    b.prism([[0.98, 1.24], [1.72, 1.24], [1.24, 2.12], [0.98, 2.2]], 0.12, g);
    b.prism([[1.06, 1.28], [1.6, 1.28], [1.22, 1.98], [1.06, 2.02]], 0.135, glassy);
    b.box(0.13, 0.03, 0.14, PAL.black, { x: 1.2, y: 1.12 });
    b.pop();
    b.box(0.2, 0.16, 0.08, PAL.black, { x: s * 1.05, y: 1.36, z: 1.5, c: 0.02 });
    b.box(0.3, 0.18, 0.06, '#FFF4D0', { x: s * 0.7, y: 0.86, z: 2.37, c: 0.015 });
    b.box(0.12, 0.1, 0.06, '#E8A33A', { x: s * 0.88, y: 0.7, z: 2.37 });
    for (const z of [1.5, -1.45]) {
      b.cyl(0.36, 0.36, 0.24, 12, PAL.black, { x: s * 0.88, y: 0.36, z, rz: X });
      b.cyl(0.2, 0.2, 0.26, 8, ST, { x: s * 0.88, y: 0.36, z, rz: X });
      b.cyl(0.07, 0.07, 0.28, 6, PAL.yellow, { x: s * 0.88, y: 0.36, z, rz: X });
    }
    // shelves with kit inside
    for (const y of [0.78, 1.2, 1.62]) b.box(0.38, 0.025, 2.7, shade(W, -0.05), { x: s * 0.72, y, z: -0.75 });
    for (const z of [-2.08, 0.55]) b.box(0.38, 1.4, 0.03, shade(W, -0.15), { x: s * 0.72, y: 1.1, z });
    for (let i = 0; i < 9; i++) {
      const y = [0.79, 1.21, 1.63][i % 3], z = -1.8 + Math.floor(i / 3) * 0.8 + b.rand() * 0.2, k = b.rand();
      if (k < 0.4) b.box(0.3, 0.22, 0.4, ['#C09A68', '#B08A5A'][i % 2], { x: s * 0.72, y: y + 0.12, z });
      else if (k < 0.7) b.cyl(0.14, 0.14, 0.11, 10, ['#2F6DB5', '#7A4E9E', '#F0C419', '#9AA3A0'][i % 4], { x: s * 0.72, y: y + 0.07, z });
      else b.box(0.32, 0.075, 0.46, PAL.putty, { x: s * 0.72, y: y + 0.045, z });
    }
  }
  // windscreen, bonnet and nose; x runs along the van here
  b.push(0, 0, 0, -X);
  const slab = (x0, y0, x1, y1, col) => b.box(Math.hypot(x1 - x0, y1 - y0), 0.05, 1.7, col, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rz: Math.atan2(y1 - y0, x1 - x0) });
  slab(1.24, 2.12, 1.72, 1.24, glassy); slab(1.72, 1.24, 2.2, 1.12, g); slab(2.2, 1.12, 2.36, 0.98, g); slab(0.96, 2.2, 1.25, 2.11, g);
  b.box(0.05, 0.56, 1.7, g, { x: 2.34, y: 0.7 });
  b.box(0.06, 0.2, 0.9, PAL.dark, { x: 2.36, y: 0.86 });
  b.box(0.12, 0.2, 1.96, G, { x: 2.4, y: 0.48, c: 0.03 });
  b.box(0.012, 0.1, 0.44, PAL.yellow, { x: 2.466, y: 0.48 });
  b.pop();
  b.box(1.9, 0.06, 3.4, w, { y: 2.2, z: -0.7, c: 0.02 });
  b.box(1.84, 0.06, 3.36, G, { y: 0.45, z: -0.7 });
  b.box(1.8, 1.7, 0.05, PAL.putty, { y: 1.33, z: 0.94 });
  b.box(1.96, 0.14, 0.12, G, { y: 0.42, z: -2.4, c: 0.02 });
  for (const x of [-0.6, -0.1]) b.box(0.05, 0.07, 3.0, ST, { x, y: 2.3, z: -0.7 });
  for (let i = 0; i < 9; i++) b.box(0.5, 0.03, 0.04, ST, { x: -0.35, y: 2.31, z: -2.0 + i * 0.32 });
}

/** Standing figure from an NpcLook, about 1.8 m tall, facing +Z. */
export function buildPerson(b, look = {}) {
  const sh = look.shirt || '#4E7F8C', tr = look.trousers || G, sk = look.skin || '#C98F6B', ha = look.hair || '#2A211C';
  for (const s of [-1, 1]) {
    b.box(0.1, 0.07, 0.24, PAL.dark, { x: s * 0.09, y: 0.035, z: 0.03, c: 0.02 });
    b.box(0.135, 0.8, 0.15, tr, { x: s * 0.085, y: 0.46, c: 0.025 });
    b.box(0.1, 0.5, 0.11, sh, { x: s * 0.255, y: 1.17, rz: s * 0.12, c: 0.025 });
    b.box(0.085, 0.1, 0.09, sk, { x: s * 0.288, y: 0.88, z: 0.01, c: 0.02 });
    b.box(0.024, 0.03, 0.01, '#1B1B1B', { x: s * 0.052, y: 1.645, z: 0.112 });
    b.box(0.05, 0.012, 0.012, ha, { x: s * 0.052, y: 1.684, z: 0.113, rz: s * -0.1 });
  }
  b.box(0.33, 0.13, 0.2, tr, { y: 0.88, c: 0.025 });
  b.box(0.4, 0.54, 0.235, sh, { y: 1.18, c: 0.055 });
  b.box(0.12, 0.1, 0.1, sk, { y: 1.47, c: 0.015 });
  b.box(0.225, 0.27, 0.225, sk, { y: 1.62, c: 0.045 });
  b.box(0.035, 0.05, 0.04, shade(sk, -0.06), { y: 1.61, z: 0.122, c: 0.01 });
  b.box(0.05, 0.011, 0.01, shade(sk, -0.4), { y: 1.553, z: 0.112 });
  for (const s of [-1, 1]) b.box(0.02, 0.01, 0.01, shade(sk, -0.4), { x: s * 0.031, y: 1.558, z: 0.112, rz: s * 0.6 });
  if (look.hat) {
    b.box(0.26, 0.1, 0.26, look.hat, { y: 1.78, c: 0.045 });
    b.box(0.24, 0.02, 0.12, look.hat, { y: 1.74, z: 0.16 });
    b.box(0.24, 0.12, 0.08, ha, { y: 1.65, z: -0.085, c: 0.02 });
  } else {
    b.box(0.255, 0.11, 0.255, ha, { y: 1.745, z: -0.012, c: 0.045 });
    b.box(0.255, 0.2, 0.1, ha, { y: 1.65, z: -0.085, c: 0.03 });
    for (const s of [-1, 1]) b.box(0.03, 0.12, 0.12, ha, { x: s * 0.113, y: 1.68, z: -0.02 });
  }
  b.box(0.012, 0.22, 0.006, PAL.yellow, { x: 0.05, y: 1.31, z: 0.121, rz: 0.2 });
  b.box(0.055, 0.075, 0.008, PAL.white, { x: 0.025, y: 1.17, z: 0.123 });
}
