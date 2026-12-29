// Cables: routing, draping, tubes, connectors, transceivers and the live preview.
import * as THREE from 'three';
import { getCable, getModule, getPort, cableRun, RACK } from '../sim/index.js';
import { makeCollider } from './world.js';
import { MAT, Builder, disposeTree, lin, shade, rng, PAL } from './materials.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RADIUS = { rj45: 0.0031, lc: 0.002, dac10: 0.0034, dac100: 0.0044 };
const BOOT = 0.026; // how far a plug sticks out before the cable starts
const MODULE_LATCH = { 'sfp-1g-sx': '#17191A', 'sfp-1g-lx': '#2F6DB5', 'sfp-10g-sr': '#CDBB94', 'sfp-10g-lr': '#2F6DB5', 'sfp-1g-t': '#6E9A4B' };

/** One end of a cable in world space. */
export function cableEnd(layer, end) {
  const it = layer.items.get(end.dev);
  if (!it) return null;
  const def = getPort(it.device.model, end.port);
  if (!def) return null;
  const at = (x, y, z) => V(x, y, z).applyMatrix4(it.matrix);
  return { it, def, at, p: at(def.x, def.y, 0), n: V(0, 0, 1).transformDirection(it.matrix), hidden: def.hidden, module: it.device.modules?.[end.port] || null };
}

/** Round the corners of a polyline. */
export function fillet(pts, r = 0.05) {
  const out = [pts[0].clone()];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const la = a.distanceTo(b), lc = c.distanceTo(b);
    const k = Math.min(r, la * 0.48, lc * 0.48);
    if (k < 1e-4) continue;
    const p = b.clone().lerp(a, k / la), q = b.clone().lerp(c, k / lc);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const u = 1 - t;
      out.push(V(u * u * p.x + 2 * u * t * b.x + t * t * q.x, u * u * p.y + 2 * u * t * b.y + t * t * q.y, u * u * p.z + 2 * u * t * b.z + t * t * q.z));
    }
  }
  out.push(pts[pts.length - 1].clone());
  return out.filter((p, i) => i === 0 || p.distanceToSquared(out[i - 1]) > 1e-8);
}

/** Let a slack rope settle under gravity on floors, furniture and walls. */
function drape(a0, a1, b1, b0, colliders, slack) {
  const direct = a1.distanceTo(b1);
  const L = direct * 1.08 + slack;
  const n = Math.max(12, Math.min(44, Math.ceil(L / 0.06)));
  const seg = L / (n - 1);
  const pts = [], old = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = a1.clone().lerp(b1, t);
    p.y -= Math.sin(t * Math.PI) * slack * 0.4;
    pts.push(p); old.push(p.clone());
  }
  const lo = V(Math.min(a1.x, b1.x) - 0.7, 0, Math.min(a1.z, b1.z) - 0.7), hi = V(Math.max(a1.x, b1.x) + 0.7, 0, Math.max(a1.z, b1.z) + 0.7);
  const near = colliders.filter((c) => {
    const r = Math.hypot(c.hw, c.hd);
    return c.x + r > lo.x && c.x - r < hi.x && c.z + r > lo.z && c.z - r < hi.z;
  });
  const m = 0.011;
  const d = V();
  for (let step = 0; step < 170; step++) {
    const g = step < 130 ? 0.0032 : 0.0012;
    for (let i = 2; i < n - 2; i++) {
      const p = pts[i], o = old[i];
      const vx = (p.x - o.x) * 0.86, vy = (p.y - o.y) * 0.86, vz = (p.z - o.z) * 0.86;
      o.copy(p);
      p.x += vx; p.y += vy - g; p.z += vz;
    }
    for (let k = 0; k < 5; k++) for (let i = 0; i < n - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      d.subVectors(q, p);
      const l = d.length() || 1e-6;
      const e = (l - seg) / l;
      const fp = i <= 0, fq = i + 1 >= n - 1;
      if (fp && fq) continue;
      const wp = fp ? 0 : fq ? 1 : 0.5;
      p.addScaledVector(d, e * wp); q.addScaledVector(d, -e * (1 - wp));
    }
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i];
      if (p.y < m) p.y = m;
      for (const c of near) {
        if (p.y >= c.y1 + m || p.y <= c.y0) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        const x = dx * c.cos - dz * c.sin, z = dx * c.sin + dz * c.cos;
        const px = c.hw + m - Math.abs(x), pz = c.hd + m - Math.abs(z), py = c.y1 + m - p.y;
        if (px <= 0 || pz <= 0) continue;
        if (py < 0.09 || (py < px && py < pz)) p.y = c.y1 + m;
        else if (px < pz) { const s = (x < 0 ? -1 : 1) * px; p.x += s * c.cos; p.z -= s * c.sin; } else { const s = (z < 0 ? -1 : 1) * pz; p.x += s * c.sin; p.z += s * c.cos; }
      }
    }
  }
  return [a0, ...pts, b0];
}

/** Leave a port tidily. Returns the fixed first part of the route; the last point is where the free run starts. */
function leadOut(e, jit, world, toTray, other = null) {
  const { it, def, at } = e;
  const [w, h, d] = it.kit.size;
  const z0 = BOOT + (e.module ? 0.012 : 0);
  const kind = it.mount?.kind;
  if (e.hidden) return [at(def.x, def.y, -d + 0.01)];
  const start = [at(def.x, def.y, z0)];
  if (kind === 'rack') {
    // towards the other end when it is another rack or the wall, else the nearer upright
    const across = other ? other.p.clone().sub(e.p).dot(V(1, 0, 0).transformDirection(it.matrix)) : 0;
    const side = Math.abs(across) > 0.3 ? Math.sign(across) : def.x < -0.1 ? -1 : 1;
    const y = -h / 2 - 0.004 + jit.b * 0.004, z = 0.046 + jit.a * 0.012;
    const X = side * (0.272 + jit.b * 0.018);
    start.push(at(def.x, def.y, z0 + 0.012), at(def.x + side * 0.012, y, z), at(X, y, z + 0.004));
    if (toTray) start.push(at(X, y + 0.05, z + 0.006));
    if (other) { // follow the upright, then leave at the foot or the head of the rack
      const m = it.mount, up = other.p.y > 1.2 && other.it.mount?.kind !== 'rack';
      const y1 = up ? m.pos[1] + RACK.BASE + (m.units || 12) * RACK.U + 0.05 : m.pos[1] + 0.05;
      const q = start[start.length - 1].clone();
      if (Math.abs(q.y - y1) > 0.05) start.push(q.setY(y1));
    }
    e.side = side; e.sideX = X; e.sideZ = z;
    return start;
  }
  if (kind === 'ceiling') {
    const s = def.y < 0 ? -1 : 1;
    start.push(at(def.x, def.y + s * 0.02, z0 + 0.008), at(def.x + jit.b * 0.02, s * (h / 2 + 0.02), 0.004), at(def.x + jit.b * 0.02, s * (h / 2 + 0.02), -d + 0.01));
    return start;
  }
  if (!toTray) { start.push(at(def.x, def.y - 0.003, z0 + 0.02)); return start; }
  // wall and desk: round the side of the body, back to the wall, then up
  const side = def.x < 0 ? -1 : 1;
  const X = side * (w / 2 + 0.018 + jit.a * 0.012);
  start.push(at(def.x, def.y, z0 + 0.012), at(X, def.y - 0.004, 0.03), at(X, def.y - 0.004, -d + 0.014));
  if (kind === 'desk') {
    const back = V(0, 0, -1).transformDirection(it.matrix);
    const from = at(X, def.y, -d + 0.014);
    const hit = world?.wallHit(from, back, 0.9);
    if (hit != null) start.push(from.clone().addScaledVector(back, Math.max(0.01, hit - 0.012)));
    else e.pole = [from, at(X, -h / 2, -d + 0.014).y];
  }
  return start;
}

/** Kit standing on desks, as obstacles for loose cables. */
function bodies(layer) {
  return [...layer.items.values()].filter((it) => it.mount?.kind === 'desk').map((it) => {
    const [w, h, d] = it.kit.size, [x, y, z] = it.pose.pos, yaw = it.pose.yaw;
    return makeCollider(x - Math.sin(yaw) * d / 2, z - Math.cos(yaw) * d / 2, w, d, y - h / 2, y + h / 2, yaw);
  });
}

function trayLeg(from, to, trayY, jit) {
  const y = trayY + 0.012 + jit.a * 0.016, ox = jit.b * 0.05, oz = jit.c * 0.05;
  return [V(from.x, y, from.z + 0), V(from.x + 0, y, from.z + oz), V(to.x + ox, y, from.z + oz), V(to.x + ox, y, to.z), V(to.x, y, to.z)];
}

const dedupe = (pts) => pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 0.004);

/** World polylines for one link; one or two of them. */
export function routeLink(site, siteState, layer, world, link) {
  const A = cableEnd(layer, link.a), B = cableEnd(layer, link.b);
  if (!A || !B || (A.hidden && B.hidden)) return { lines: [], poles: [] };
  const r = rng(link.id + link.a.port + link.b.port);
  const jit = { a: r(), b: r(), c: r() };
  const run = cableRun(site, siteState, link.a, link.b);
  const trayY = site.layout.trayY ?? 2.6;
  const poles = [];
  const pole = (e) => { if (e.pole) poles.push([...e.pole, trayY]); };
  if (run.paths.length < 2) {
    const sameRack = A.it.mount === B.it.mount && A.it.mount?.kind === 'rack';
    const direct = !run.ok || run.paths[0]?.length <= 2;
    if (sameRack) {
      const pa = leadOut(A, jit, world, false), pb = leadOut(B, jit, world, false);
      const dy = Math.abs(A.p.y - B.p.y);
      if (dy < RACK.U * 1.6) {
        // neighbours: a short loop straight across
        const z0 = BOOT + (A.module ? 0.012 : 0), z1 = BOOT + (B.module ? 0.012 : 0), out = 0.07 + jit.a * 0.02 + Math.min(0.03, Math.abs(A.def.x - B.def.x) * 0.1);
        const a = A.at(A.def.x, A.def.y, z0), b = B.at(B.def.x, B.def.y, z1);
        const a2 = A.at(A.def.x, A.def.y - 0.004, out), b2 = B.at(B.def.x, B.def.y - 0.004, out);
        return { lines: [bezier(a, a2, b2, b, 14)], poles };
      }
      if (A.side !== B.side) { // meet on the right-hand manager
        const [e, lead] = A.side < 0 ? [A, pa] : [B, pb];
        const X = 0.272 + jit.b * 0.018;
        lead[lead.length - 1] = e.at(X, -e.it.kit.size[1] / 2 - 0.004 + jit.b * 0.004, e.sideZ + 0.004);
      }
      return { lines: [fillet(dedupe([...pa, ...pb.reverse()]), 0.03)], poles };
    }
    if (direct) {
      const pa = leadOut(A, jit, world, false, B), pb = leadOut(B, jit, world, false, A);
      const a1 = pa[pa.length - 1], b1 = pb[pb.length - 1];
      const rope = drape(a1, a1, b1, b1, [...(world?.colliders ?? []), ...bodies(layer)], 0.12 + jit.a * 0.12);
      const lead = (p) => (p.length > 1 ? fillet(dedupe(p), 0.03).slice(0, -1) : []);
      return { lines: [[...lead(pa), ...smooth(rope), ...lead(pb).reverse()]], poles };
    }
    const pa = leadOut(A, jit, world, true), pb = leadOut(B, jit, world, true);
    pole(A); pole(B);
    return { lines: [fillet(dedupe([...pa, ...trayLeg(pa[pa.length - 1], pb[pb.length - 1], trayY, jit), ...pb.reverse()]), 0.05)], poles };
  }
  const lines = [[A, run.paths[0]], [B, run.paths[1]]].map(([e, path]) => {
    const duct = V(...path[path.length - 1]);
    const p = leadOut(e, jit, world, true);
    pole(e);
    duct.x += (jit.b - 0.5) * 0.05; duct.z += (jit.c - 0.5) * 0.05;
    return fillet(dedupe([...p, ...trayLeg(p[p.length - 1], duct, trayY, jit), duct]), 0.05);
  });
  return { lines, poles };
}

function bezier(a, b, c, d, n) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return V().addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
  });
}

/** Two passes of neighbour averaging, ends kept. */
function smooth(pts) {
  const p = pts.filter((q, i) => i === 0 || q.distanceToSquared(pts[i - 1]) > 1e-7);
  for (let k = 0; k < 2; k++) for (let i = 2; i < p.length - 2; i++) p[i].multiplyScalar(0.5).addScaledVector(p[i - 1], 0.25).addScaledVector(p[i + 1], 0.25);
  return p;
}

/** Append a tube to flat arrays, with smooth radial normals. */
export function tube(out, pts, radius, color, sides = 6) {
  if (pts.length < 2) return;
  const c = lin(color);
  const t = V(), n = V(), b = V(), prev = V();
  let ring = null;
  const cs = Array.from({ length: sides + 1 }, (_, i) => [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)]);
  for (let i = 0; i < pts.length; i++) {
    t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    if (i === 0) { n.set(0, 1, 0); if (Math.abs(t.y) > 0.9) n.set(1, 0, 0); } else n.copy(prev);
    n.addScaledVector(t, -n.dot(t)).normalize();
    prev.copy(n);
    b.crossVectors(t, n);
    const p = pts[i];
    const cur = cs.map(([x, y]) => { const nx = n.x * x + b.x * y, ny = n.y * x + b.y * y, nz = n.z * x + b.z * y; return [p.x + nx * radius, p.y + ny * radius, p.z + nz * radius, nx, ny, nz]; });
    if (ring) for (let k = 0; k < sides; k++) for (const v of [ring[k], ring[k + 1], cur[k + 1], ring[k], cur[k + 1], cur[k]]) {
      out.p.push(v[0], v[1], v[2]); out.n.push(v[3], v[4], v[5]); out.c.push(c[0], c[1], c[2]);
    }
    ring = cur;
  }
}

/** Plug at the origin of a port frame, pointing out along +Z. */
function plug(b, connector, color, def) {
  if (connector === 'rj45') {
    const w = Math.min(0.0118, def.w * 0.86);
    b.box(w, 0.0088, 0.016, '#c4d0d2', { z: 0.0, skip: 'k' });
    b.box(w * 0.42, 0.0022, 0.02, '#dfe6e6', { y: -0.0056, z: 0.004, rx: 0.1 });
    b.push(0, 0, 0.0075, 0, R90);
    b.cyl(w * 0.62, 0.0042, 0.019, 4, color, { y: 0.0095 });
    b.pop();
  } else if (connector === 'lc') {
    for (const s of [-1, 1]) { b.box(0.0055, 0.0065, 0.014, color === '#F0C419' ? '#2F6DB5' : shade(color, 0.35), { x: s * 0.0037, z: 0.004 }); b.box(0.0038, 0.0045, 0.014, color, { x: s * 0.0033, z: 0.0165 }); }
    b.box(0.008, 0.0045, 0.006, color, { z: 0.024 });
  } else {
    const w = connector === 'dac100' ? 0.022 : 0.0165;
    b.box(w, 0.0118, 0.03, '#a9b1b1', { z: 0.004, skip: 'k' }); b.box(w * 0.86, 0.0104, 0.008, '#2B2B2B', { z: 0.0215 });
    b.box(w * 0.5, 0.0012, 0.03, connector === 'dac100' ? '#2F6DB5' : '#17191A', { y: 0.0064, z: 0.025 });
  }
}
const R90 = Math.PI / 2;

function moduleBody(b, moduleId, def) {
  const m = getModule(moduleId), w = def.w * 0.78, h = def.h * 0.72;
  b.box(w, h, 0.024, '#b3baba', { z: -0.002 });
  const latch = MODULE_LATCH[moduleId] || '#17191A';
  if (m.connector === 'lc') for (const s of [-1, 1]) b.box(w * 0.36, h * 0.62, 0.001, '#111516', { x: s * w * 0.22, z: 0.0103 });
  else b.box(w * 0.66, h * 0.66, 0.001, '#111516', { z: 0.0103 });
  b.box(w, 0.0014, 0.004, latch, { y: h / 2 - 0.0004, z: 0.0115 });
  for (const s of [-1, 1]) b.box(0.0014, h, 0.004, latch, { x: s * (w / 2 - 0.0002), z: 0.0115 });
}

function flatGeometry(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
  return g;
}

/** All cables, plugs and modules of a site in two or three draw calls. */
export class CableLayer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.cache = new Map(); // key -> {lines, poles, geo}
    this.runs = new Map(); // linkId -> {lines, box}
    this.previewGeo = new THREE.BufferGeometry();
    this.preview = new THREE.Mesh(this.previewGeo, MAT.lit);
    this.preview.frustumCulled = false;
    this.preview.visible = false;
    scene.add(this.preview);
  }

  rebuild(site, siteState, layer, world) {
    this.clear();
    this.group = new THREE.Group();
    this.scene.add(this.group);
    const acc = { p: [], n: [], c: [] };
    const b = new Builder('plugs');
    const next = new Map();
    for (const link of Object.values(siteState.links)) {
      const cable = getCable(link.cable);
      const spot = (e) => { const d = siteState.devices[e.dev]; return `${e.dev}:${e.port}@${d?.mount}/${d?.slot}/${d?.modules?.[e.port] || ''}`; };
      const key = `${link.id}|${link.cable}|${spot(link.a)}|${spot(link.b)}`;
      let r = this.cache.get(key);
      if (!r) {
        r = routeLink(site, siteState, layer, world, link);
        r.geo = { p: [], n: [], c: [] };
        for (const line of r.lines) tube(r.geo, line, RADIUS[cable.connector], cable.color, 6);
        r.box = new THREE.Box3();
        for (const line of r.lines) for (const p of line) r.box.expandByPoint(p);
        r.box.expandByScalar(0.03);
      }
      next.set(key, r);
      for (const k of ['p', 'n', 'c']) for (let i = 0; i < r.geo[k].length; i++) acc[k].push(r.geo[k][i]);
      if (r.lines.length) this.runs.set(link.id, { ...r, color: cable.color, radius: RADIUS[cable.connector] });
      for (const [p, y0, top] of r.poles) { b.box(0.03, top - y0, 0.03, '#d5d8d0', { x: p.x, y: (top + y0) / 2, z: p.z - 0.024, c: 0.006 }); b.box(0.08, 0.012, 0.08, '#aeb4ae', { x: p.x, y: y0 + 0.006, z: p.z - 0.024, c: 0.003 }); }
      for (const e of [link.a, link.b]) {
        const end = cableEnd(layer, e);
        if (!end || end.hidden || (cableEnd(layer, e === link.a ? link.b : link.a)?.hidden && !r.lines.length)) continue;
        b.stack.push(end.it.matrix.clone());
        b.push(end.def.x, end.def.y, end.module ? 0.012 : 0);
        plug(b, cable.connector, cable.color, end.def);
        b.pop(); b.stack.pop();
      }
    }
    this.cache = next;
    for (const it of layer.items.values()) for (const [portId, mod] of Object.entries(it.device.modules || {})) {
      const def = mod && getPort(it.device.model, portId);
      if (!def) continue;
      b.stack.push(it.matrix.clone());
      b.push(def.x, def.y, 0);
      moduleBody(b, mod, def);
      b.pop(); b.stack.pop();
    }
    if (acc.p.length) {
      const mesh = new THREE.Mesh(flatGeometry(acc), MAT.lit);
      mesh.castShadow = false; mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    for (const mesh of b.meshes({ cast: false })) this.group.add(mesh);
  }

  /** Nearest cable to a ray: {linkId, t} or null. */
  pick(origin, dir, maxT) {
    let best = null;
    const ray = new THREE.Ray(origin, dir);
    const hit = V(), on = V();
    for (const [linkId, r] of this.runs) {
      if (!r.box.containsPoint(origin)) { const h = ray.intersectBox(r.box, hit); if (!h || h.distanceTo(origin) > maxT) continue; }
      for (const line of r.lines) for (let i = 0; i < line.length - 1; i++) {
        const dd = ray.distanceSqToSegment(line[i], line[i + 1], on, null);
        const t = on.distanceTo(origin);
        const lim = r.radius + 0.004 + t * 0.0035;
        if (dd < lim * lim && t < maxT && (!best || t < best.t)) best = { linkId, t };
      }
    }
    return best;
  }

  /** Yellow sleeve over one cable, for the highlight. */
  sleeve(linkId) {
    const r = this.runs.get(linkId);
    if (!r) return null;
    const o = { p: [], n: [], c: [] };
    for (const line of r.lines) tube(o, line, r.radius * 1.9, PAL.yellow, 6);
    return flatGeometry(o);
  }

  /** Live cable from a pending port to a hand or aimed point. */
  setPreview(end, target, cableId, targetNormal) {
    if (!end || !target) { this.preview.visible = false; return; }
    const cable = getCable(cableId);
    const z0 = BOOT + (end.module ? 0.012 : 0);
    const a = end.p.clone().addScaledVector(end.n, z0);
    const dist = a.distanceTo(target);
    const a2 = a.clone().addScaledVector(end.n, Math.min(0.12, 0.03 + dist * 0.12));
    const b2 = target.clone();
    if (targetNormal) b2.addScaledVector(targetNormal, Math.min(0.12, 0.03 + dist * 0.12));
    const mid = a2.clone().lerp(b2, 0.5);
    mid.y = Math.max(0.02, Math.min(a2.y, b2.y) - Math.min(0.5, 0.06 + dist * 0.16));
    const pts = [a, ...bezier(a2, a2.clone().lerp(mid, 0.6).setY(mid.y), b2.clone().lerp(mid, 0.6).setY(mid.y), b2, 20)];
    if (targetNormal) pts.push(target.clone());
    const o = { p: [], n: [], c: [] };
    tube(o, pts, RADIUS[cable.connector], cable.color, 6);
    const b = new Builder('pv');
    b.stack.push(end.it.matrix.clone());
    b.push(end.def.x, end.def.y, end.module ? 0.012 : 0);
    plug(b, cable.connector, cable.color, end.def);
    const B = b.bucket('lit');
    for (const k of ['p', 'n', 'c']) o[k].push(...B[k]);
    this.preview.geometry.dispose();
    this.preview.geometry = flatGeometry(o);
    this.preview.visible = true;
  }

  clear() {
    if (this.group) disposeTree(this.group);
    this.group = null;
    this.runs.clear();
  }

  reset() { this.clear(); this.cache.clear(); this.preview.visible = false; }
}

/** The plug alone, for the hand model. */
export function buildPlug(b, cableId) {
  const c = getCable(cableId);
  plug(b, c.connector, c.color, { w: 0.02, h: 0.02 });
}
export { moduleBody };
