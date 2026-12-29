// Palette, shared materials, the flat-shaded geometry builder and the text atlas.
import * as THREE from 'three';

export const PAL = Object.freeze({
  green: '#1F5A4C', yellow: '#F4C21B', putty: '#C9C6B4', gun: '#3A4144', brick: '#A85C44', plaster: '#E4E6DC',
  birch: '#CDA873', slate: '#7C8788', leaf: '#6E9A4B', fault: '#D8412F',
  ink: '#17322B', tape: '#17191A', tapeText: '#F6F6F0', paper: '#E9EFE3',
  steel: '#9AA2A3', dark: '#23282A', black: '#15181A', white: '#F2F3EC', rubber: '#2B2F31', gold: '#D9B04A',
});

export const BRANDS = Object.freeze({
  hearth: '#E07A3E', fieldgate: '#2D6A8E', palisade: '#B5342A', ledger: '#2E7D5B', meridian: '#4B4F87',
  halo: '#F7F7F2', plainway: '#8C8C84', ballast: '#5B5348',
});

export const LED = Object.freeze({ off: '#22282a', up: '#6FCF4B', slow: '#F2A51E', down: '#D8412F', blocked: '#8A8F8C' });

const linCache = new Map();
/** Hex to linear rgb triple. */
export function lin(hex) {
  let c = linCache.get(hex);
  if (!c) {
    const k = new THREE.Color(hex);
    c = [k.r, k.g, k.b];
    linCache.set(hex, c);
  }
  return c;
}

/** Shade a hex colour: t < 0 darkens, t > 0 lightens. */
export function shade(hex, t) {
  const c = new THREE.Color(hex);
  if (t < 0) c.lerp(new THREE.Color('#0d1412'), -t); else c.lerp(new THREE.Color('#ffffff'), t);
  return '#' + c.getHexString();
}

/** Small deterministic generator, so a site always looks the same. */
export function rng(seed) {
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h |= 0; h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared for the life of the page; never disposed on site change.
export const MAT = {
  lit: new THREE.MeshLambertMaterial({ vertexColors: true }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  glass: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }),
  ceiling: new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide }),
  // Multiplied onto what is below: white leaves it alone, grey darkens it. Used for soft contact shadows.
  decal: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
};
/** Running-bond brickwork, white-balanced so vertex colour still sets the hue. Made on first use. */
export function brickMaterial() {
  if (MAT.brick) return MAT.brick;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d'), r = rng('brick');
  g.fillStyle = '#d9cdbd'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
    const l = 178 + Math.floor(r() * 62), w = Math.floor(r() * 12);
    g.fillStyle = `rgb(${l + w},${l},${l - w})`;
    const px = x * 64 + (y % 2) * 32;
    g.fillRect(px + 2, y * 32 + 2, 60, 28);
    if (px < 0) g.fillRect(px + 514, y * 32 + 2, 60, 28);
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  MAT.brick = new THREE.MeshLambertMaterial({ vertexColors: true, map: t });
  return MAT.brick;
}
MAT.lit.name = 'lit'; MAT.glow.name = 'glow'; MAT.glass.name = 'glass';

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);

const ICO = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  const tris = [];
  for (let i = 0; i < p.count; i += 3) {
    tris.push([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]));
  }
  g.dispose();
  return tris;
})();
const ICO0 = (() => {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.getAttribute('position');
  const tris = [];
  for (let i = 0; i < p.count; i += 3) {
    tris.push([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]));
  }
  g.dispose();
  return tris;
})();

/**
 * Collects flat-shaded, vertex-coloured geometry into buckets, one mesh per bucket.
 * Primitive options: x,y,z centre; rx,ry,rz rotation; m bucket name; c chamfer; j colour jitter.
 */
export class Builder {
  constructor(seed = 'b') {
    this.buckets = {};
    this.stack = [new THREE.Matrix4()];
    this.rand = rng(seed);
  }

  get mat() { return this.stack[this.stack.length - 1]; }

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    const m = new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(s, s, s));
    this.stack.push(m.premultiply(this.mat));
    return this;
  }

  pop() { this.stack.pop(); return this; }

  bucket(name = 'lit') {
    return (this.buckets[name] ??= { p: [], n: [], c: [], u: null });
  }

  /** Convex polygon. `out` (local direction) fixes the winding. cols = one hex or one per vertex. */
  face(verts, cols, { m = 'lit', out = null, local = null, uv = null, mul = 1 } = {}) {
    const B = this.bucket(m);
    const M = local ? _m.multiplyMatrices(this.mat, local) : this.mat;
    const P = verts.map((v) => new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(M));
    _a.subVectors(P[1], P[0]); _b.subVectors(P[2], P[0]); _n.crossVectors(_a, _b);
    if (_n.lengthSq() < 1e-14 && P.length > 3) { _a.subVectors(P[2], P[1]); _b.subVectors(P[3], P[1]); _n.crossVectors(_a, _b); }
    _n.normalize();
    let flip = false;
    if (out) {
      _v.set(out[0], out[1], out[2]).transformDirection(M);
      if (_n.dot(_v) < 0) { flip = true; _n.negate(); }
    }
    const many = Array.isArray(cols);
    if (uv && !B.u) B.u = [];
    for (let i = 1; i < P.length - 1; i++) {
      const tri = flip ? [0, i + 1, i] : [0, i, i + 1];
      for (const k of tri) {
        const q = P[k];
        B.p.push(q.x, q.y, q.z);
        B.n.push(_n.x, _n.y, _n.z);
        const c = lin(many ? cols[k] : cols);
        B.c.push(c[0] * mul, c[1] * mul, c[2] * mul);
        if (B.u) { const t = uv ? uv[k] : [0, 0]; B.u.push(t[0], t[1]); }
      }
    }
    return this;
  }

  _local(o) {
    if (!(o.x || o.y || o.z || o.rx || o.ry || o.rz)) return null;
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    return new THREE.Matrix4().compose(new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0), new THREE.Quaternion().setFromEuler(_e), new THREE.Vector3(1, 1, 1));
  }

  _mul(o) { return o.j ? 1 + (this.rand() - 0.5) * 2 * o.j : 1; }

  /** Box centred at x,y,z. `c` chamfers every edge. `skip` = string of faces to omit, e.g. 'b' bottom, 'k' back, 'f' front. */
  box(w, h, d, col, o = {}) {
    const local = this._local(o);
    const X = w / 2, Y = h / 2, Z = d / 2;
    const c = Math.min(o.c || 0, X * 0.9, Y * 0.9, Z * 0.9);
    const skip = o.skip || '';
    const F = (v, out) => this.face(v, col, { m: o.m, out, local, mul: this._mul(o) });
    const x = X - c, y = Y - c, z = Z - c;
    if (!skip.includes('t')) F([[-x, Y, -z], [x, Y, -z], [x, Y, z], [-x, Y, z]], [0, 1, 0]);
    if (!skip.includes('b')) F([[-x, -Y, -z], [x, -Y, -z], [x, -Y, z], [-x, -Y, z]], [0, -1, 0]);
    if (!skip.includes('r')) F([[X, -y, -z], [X, y, -z], [X, y, z], [X, -y, z]], [1, 0, 0]);
    if (!skip.includes('l')) F([[-X, -y, -z], [-X, y, -z], [-X, y, z], [-X, -y, z]], [-1, 0, 0]);
    if (!skip.includes('f')) F([[-x, -y, Z], [x, -y, Z], [x, y, Z], [-x, y, Z]], [0, 0, 1]);
    if (!skip.includes('k')) F([[-x, -y, -Z], [x, -y, -Z], [x, y, -Z], [-x, y, -Z]], [0, 0, -1]);
    if (c > 0) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        if (!(b < 0 && skip.includes('b'))) {
          F([[-x, b * Y, a * z], [x, b * Y, a * z], [x, b * y, a * Z], [-x, b * y, a * Z]], [0, b, a]);
          F([[a * x, b * Y, -z], [a * x, b * Y, z], [a * X, b * y, z], [a * X, b * y, -z]], [a, b, 0]);
        }
        F([[a * X, -y, b * z], [a * X, y, b * z], [a * x, y, b * Z], [a * x, -y, b * Z]], [a, 0, b]);
        for (const g of [-1, 1]) {
          F([[a * x, b * Y, g * z], [a * X, b * y, g * z], [a * x, b * y, g * Z]], [a, b, g]);
        }
      }
    }
    return this;
  }

  /** Cylinder or cone along Y, centred. r0 bottom radius, r1 top radius. */
  cyl(r0, r1, h, seg, col, o = {}) {
    const local = this._local(o);
    const ring = (r, y) => Array.from({ length: seg }, (_, i) => {
      const a = ((i + 0.5) / seg) * Math.PI * 2;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    const lo = ring(r0, -h / 2), hi = ring(r1, h / 2);
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      const out = [lo[i][0] + lo[k][0] + hi[i][0] + hi[k][0], (r0 - r1) * 2, lo[i][2] + lo[k][2] + hi[i][2] + hi[k][2]];
      const v = r1 < 1e-5 ? [lo[i], lo[k], hi[i]] : r0 < 1e-5 ? [lo[i], hi[i], hi[k]] : [lo[i], lo[k], hi[k], hi[i]];
      this.face(v, col, { m: o.m, out, local, mul: this._mul(o) });
    }
    if (r1 > 1e-5 && !o.open) this.face(hi, col, { m: o.m, out: [0, 1, 0], local });
    if (r0 > 1e-5 && !o.open && !o.noBottom) this.face(lo, col, { m: o.m, out: [0, -1, 0], local });
    return this;
  }

  /** Faceted blob. */
  ico(rx, ry, rz, col, o = {}) {
    const local = this._local(o);
    const wob = o.wob || 0;
    const key = new Map();
    const w = (v) => {
      const k = v.map((n) => n.toFixed(3)).join();
      if (!key.has(k)) key.set(k, 1 + (this.rand() - 0.5) * 2 * wob);
      const s = key.get(k);
      return [v[0] * rx * s, v[1] * ry * s, v[2] * rz * s];
    };
    for (const t of (o.lo ? ICO0 : ICO)) {
      const out = [t[0][0] + t[1][0] + t[2][0], t[0][1] + t[1][1] + t[2][1], t[0][2] + t[1][2] + t[2][2]];
      this.face(t.map(w), col, { m: o.m, out, local, mul: this._mul(o) });
    }
    return this;
  }

  /** Extrude a convex 2D outline (x,y) along Z, centred on z. */
  prism(pts, depth, col, o = {}) {
    const local = this._local(o);
    const Z = depth / 2;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    this.face(pts.map((p) => [p[0], p[1], Z]), col, { m: o.m, out: [0, 0, 1], local });
    this.face(pts.map((p) => [p[0], p[1], -Z]), col, { m: o.m, out: [0, 0, -1], local });
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const mx = (p[0] + q[0]) / 2 - cx, my = (p[1] + q[1]) / 2 - cy;
      let nx = q[1] - p[1], ny = p[0] - q[0];
      if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
      this.face([[p[0], p[1], -Z], [q[0], q[1], -Z], [q[0], q[1], Z], [p[0], p[1], Z]], col, { m: o.m, out: [nx, ny, 0], local, mul: this._mul(o) });
    });
    return this;
  }

  /** Merge every bucket into geometry. Returns {bucketName: BufferGeometry}. */
  geometries() {
    const out = {};
    for (const [name, B] of Object.entries(this.buckets)) {
      if (!B.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
      if (B.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2));
      out[name] = g;
    }
    return out;
  }

  /** Build plain meshes with the shared materials. */
  meshes({ cast = true, receive = true } = {}) {
    return Object.entries(this.geometries()).map(([name, g]) => {
      const mesh = new THREE.Mesh(g, MAT[name]);
      mesh.name = name;
      mesh.castShadow = cast && (name !== 'glow' && name !== 'glass' && name !== 'decal');
      mesh.receiveShadow = receive && (name !== 'glow' && name !== 'glass' && name !== 'decal');
      if (name === 'glass') mesh.renderOrder = 2;
      if (name === 'decal') mesh.renderOrder = 1;
      return mesh;
    });
  }
}

export const FONT_LABEL = '"Roboto Condensed","Arial Narrow","Avenir Next Condensed","Liberation Sans Narrow",Arial,sans-serif';

/** One canvas that holds many short texts, drawn as one mesh of quads. */
export class LabelSheet {
  constructor(size = 1024) {
    this.w = size; this.h = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w; this.canvas.height = this.h;
    this.g = this.canvas.getContext('2d');
    this.x = 2; this.y = 2; this.row = 0;
    this.cache = new Map();
    this.quads = [];
  }

  /** Draw text on a coloured tape; returns {u0,v0,u1,v1,aspect} or null when the sheet is full. */
  text(text, { px = 40, fg = PAL.tapeText, bg = PAL.tape, pad = 0.35, weight = 600, border = null } = {}) {
    const key = [text, px, fg, bg, pad, weight, border].join('|');
    if (this.cache.has(key)) return this.cache.get(key);
    const g = this.g;
    g.font = `${weight} ${px}px ${FONT_LABEL}`;
    const p = Math.round(px * pad);
    const w = Math.min(this.w - 8, Math.ceil(g.measureText(text).width) + p * 2);
    const h = Math.ceil(px * 1.12) + Math.round(p * 0.8);
    if (this.x + w + 2 > this.w) { this.x = 2; this.y += this.row + 3; this.row = 0; }
    if (this.y + h + 2 > this.h) return null;
    if (bg) { g.fillStyle = bg; g.fillRect(this.x - 1, this.y - 1, w + 2, h + 2); }
    if (border) { g.strokeStyle = border; g.lineWidth = Math.max(2, px * 0.07); g.strokeRect(this.x + px * 0.12, this.y + px * 0.12, w - px * 0.24, h - px * 0.24); }
    g.fillStyle = fg;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText(text, this.x + w / 2, this.y + h / 2 + px * 0.04, w - p);
    const r = { u0: this.x / this.w, v0: 1 - (this.y + h) / this.h, u1: (this.x + w) / this.w, v1: 1 - this.y / this.h, aspect: w / h };
    this.x += w + 3;
    this.row = Math.max(this.row, h);
    this.cache.set(key, r);
    return r;
  }

  /** Add a quad of the given height, centred on the matrix origin and facing its +Z. */
  add(r, matrix, height, maxWidth = Infinity) {
    if (!r) return 0;
    let h = height, w = height * r.aspect;
    if (w > maxWidth) { h *= maxWidth / w; w = maxWidth; }
    this.quads.push({ r, matrix: matrix.clone(), w, h });
    return w;
  }

  mesh({ basic = false } = {}) {
    if (!this.quads.length) return null;
    const p = [], n = [], u = [];
    for (const q of this.quads) {
      const X = q.w / 2, Y = q.h / 2;
      const v = [[-X, -Y], [X, -Y], [X, Y], [-X, Y]].map((c) => new THREE.Vector3(c[0], c[1], 0).applyMatrix4(q.matrix));
      const t = [[q.r.u0, q.r.v0], [q.r.u1, q.r.v0], [q.r.u1, q.r.v1], [q.r.u0, q.r.v1]];
      const nn = new THREE.Vector3(0, 0, 1).transformDirection(q.matrix);
      for (const k of [0, 1, 2, 0, 2, 3]) { p.push(v[k].x, v[k].y, v[k].z); n.push(nn.x, nn.y, nn.z); u.push(t[k][0], t[k][1]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    const map = canvasTexture(this.canvas);
    const mat = basic
      ? new THREE.MeshBasicMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
      : new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'labels';
    mesh.userData.own = true; // material and map belong to this mesh
    return mesh;
  }
}

export function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Free the GPU data of a subtree. Shared materials are kept. */
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry && !o.userData.keepGeometry) o.geometry.dispose();
    if (o.userData.own && o.material) { o.material.map?.dispose(); o.material.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
  root.removeFromParent();
}
