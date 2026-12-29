// Static world of a site: floors, walls, props, racks, van, client, lights and colliders.
import * as THREE from 'three';
import { RACK, PROP_SIZES, canPlace, getModel } from '../sim/index.js';
import { PAL, Builder, LabelSheet, brickMaterial, disposeTree, shade, rng } from './materials.js';
import { buildProp, buildVan, buildPerson, VAN_SIZE } from './props.js';

export const WALL_T = 0.15;
const WALL_COLOR = { drywall: '#E9E8DC', glass: '#A9C8CC', brick: '#B5705A', concrete: '#A8ADA6', metal: '#93A6AC' };
/** Paint band on plasterboard, so sites do not share one white room. */
const DADO = { hub: '#5F8576', cafe: '#3F6B5C', office: null, school: '#7FAEBB', warehouse: '#6C8791', library: '#6B4F3C', clinic: '#8FC0B8', branches: '#C98A5E', datacentre: '#59676C', home: null };
/** Sites whose brick outer walls are plastered on the room side. */
const PLASTERED = new Set(['home', 'office', 'school', 'library', 'clinic', 'datacentre']);
const TINT = { home: '#EADFCB', cafe: '#EFE3CC', library: '#D9CDB5', hub: '#E2E0D0', school: '#ECE8D6' };

const FLOOR = {
  wood: { col: '#B98A5A', w: 0.16, l: 1.3, j: 0.13, stagger: true }, carpet: { col: '#6F858A', w: 0.5, l: 0.5, j: 0.035 },
  tile: { col: '#D3D1C2', w: 0.4, l: 0.4, j: 0.03, grout: '#A9A798', check: 0.06 }, concrete: { col: '#A5A79F', w: 3, l: 3, j: 0.03, grout: '#85877f' },
  vinyl: { col: '#B7C4BE', w: 0.9, l: 0.9, j: 0.02 }, asphalt: { col: '#6A6F70', w: 2.2, l: 2.2, j: 0.035 },
  grass: { col: '#7FA257', w: 1.3, l: 1.3, j: 0.07 }, raised: { col: '#BFC5C2', w: 0.6, l: 0.6, j: 0.025, grout: '#7f8785' },
};

const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

export function makeCollider(x, z, w, d, y0, y1, yaw = 0, extra = {}) {
  return { x, z, hw: w / 2, hd: d / 2, y0, y1, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), ...extra };
}

/** Ray against an upright box; returns entry distance (0 when inside) or null. */
export function rayCollider(c, o, d, maxT) {
  const dx = o.x - c.x, dz = o.z - c.z;
  const ox = dx * c.cos - dz * c.sin, oz = dx * c.sin + dz * c.cos;
  const vx = d.x * c.cos - d.z * c.sin, vz = d.x * c.sin + d.z * c.cos;
  let t0 = 0, t1 = maxT;
  for (const [p, v, lo, hi] of [[ox, vx, -c.hw, c.hw], [o.y, d.y, c.y0, c.y1], [oz, vz, -c.hd, c.hd]]) {
    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    let a = (lo - p) / v, b = (hi - p) / v;
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return t0;
}

function drawFloor(b, rect, mat, i, rand) {
  const [ax, az, bx, bz] = rect;
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  const F = FLOOR[mat] || FLOOR.concrete;
  const W = x1 - x0, D = z1 - z0, y = 0.002 + i * 0.0025;
  const scale = Math.max(1, Math.sqrt((W * D) / (F.w * F.l) / 1500));
  const w = F.w * scale, l = F.l * scale;
  const g = F.grout ? Math.min(0.012 * scale, 0.02) : 0;
  if (g) b.face([[x0, y - 0.0015, z0], [x1, y - 0.0015, z0], [x1, y - 0.0015, z1], [x0, y - 0.0015, z1]], F.grout, { out: [0, 1, 0] });
  // planks run along the longer side
  const alongX = W >= D, U = alongX ? D : W, L = alongX ? W : D;
  const nu = Math.max(1, Math.round(U / w));
  for (let u = 0; u < nu; u++) {
    const a = (u / nu) * U + g / 2, c = ((u + 1) / nu) * U - g / 2;
    let p = F.stagger ? -rand() * l : 0, k = 0;
    const n = Math.max(1, Math.round(L / l)), len = F.stagger ? l : L / n;
    while (p < L - 1e-4) {
      const s = Math.max(0, p) + g / 2, e = Math.min(L, p + len) - g / 2;
      if (e - s > 0.01) {
        const v = alongX ? [[x0 + s, y, z0 + a], [x0 + e, y, z0 + a], [x0 + e, y, z0 + c], [x0 + s, y, z0 + c]] : [[x0 + a, y, z0 + s], [x0 + c, y, z0 + s], [x0 + c, y, z0 + e], [x0 + a, y, z0 + e]];
        const m = 1 + (rand() - 0.5) * 2 * F.j - (F.check && (u + k) % 2 ? F.check : 0);
        b.face(v, F.col, { out: [0, 1, 0], mul: m });
      }
      p += len; k++;
    }
  }
}

/** Soft dark skirt under a footprint, drawn in multiply. */
function contact(b, w, d, y, grey = 0.6, spread = 0.16) {
  const g = '#' + new THREE.Color().setRGB(grey, grey, grey * 1.02, THREE.SRGBColorSpace).getHexString(), n = '#ffffff';
  const X = w / 2, Z = d / 2, x = X * 0.96, z = Z * 0.96, ox = X + spread, oz = Z + spread;
  const f = (v, c) => b.face(v.map((p) => [p[0], y, p[1]]), c, { m: 'decal', out: [0, 1, 0] });
  f([[-x, -z], [x, -z], [x, z], [-x, z]], g);
  f([[-x, z], [x, z], [ox, oz], [-ox, oz]], [g, g, n, n]); f([[-x, -z], [x, -z], [ox, -oz], [-ox, -oz]], [g, g, n, n]);
  f([[x, -z], [x, z], [ox, oz], [ox, -oz]], [g, g, n, n]); f([[-x, -z], [-x, z], [-ox, oz], [-ox, -oz]], [g, g, n, n]);
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.root = null;
    this.colliders = [];
    this.walls = [];
    this.lampPool = [];
    this.sites = null;
    this.hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1);
    this.sun = new THREE.DirectionalLight('#ffffff', 1);
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.fill = new THREE.PointLight('#fff4e2', 0.5, 4, 1.4);
    scene.add(this.fill);
    this.setLamps(6);
  }

  setLamps(n) {
    while (this.lampPool.length > n) { const l = this.lampPool.pop(); this.scene.remove(l); l.dispose(); }
    while (this.lampPool.length < n) { const l = new THREE.PointLight('#ffffff', 0, 8, 1.5); this.lampPool.push(l); this.scene.add(l); }
  }

  build(site) {
    this.clear();
    this.site = site;
    const L = site.layout;
    const root = this.root = new THREE.Group();
    this.scene.add(root);
    const b = new Builder(site.id), rand = rng(site.id + 'f');
    const sheet = this.sheet = new LabelSheet(2048);
    const M = new THREE.Matrix4();
    const matrix = (x, y, z, yaw) => new THREE.Matrix4().makeRotationY(yaw || 0).setPosition(x, y, z);
    this.sheetAdd = (text, m, h, max, style) => sheet.add(sheet.text(text, style), m, h, max);

    // --- sky and surroundings
    const ground = FLOOR[L.ground]?.col || L.ground || FLOOR.grass.col; // a floor material or a colour
    const min = L.bounds.min, max = L.bounds.max;
    const cx = (min[0] + max[0]) / 2, cz = (min[1] + max[1]) / 2, half = Math.max(max[0] - min[0], max[1] - min[1]) / 2;
    this.centre = [cx, cz]; this.half = half;
    this.scene.background = new THREE.Color(L.sky);
    const lum = new THREE.Color(L.sky).getHSL({}).l;
    this.dark = lum < 0.35;
    const horizon = mix(L.sky, this.dark ? '#5b6f86' : '#fff8ea', this.dark ? 0.35 : 0.6);
    this.scene.fog = L.fog ? new THREE.Fog(horizon, L.fog[0], L.fog[1]) : new THREE.Fog(horizon, half * 2 + 40, half * 2 + 260);
    root.add(this.dome(L.sky, horizon, cx, cz, half));
    const G = half + 160;
    b.push(cx, -0.03, cz);
    const gc = [ground, ground, mix(ground, horizon, 0.5), mix(ground, horizon, 0.5)];
    b.face([[-half - 8, 0, -half - 8], [half + 8, 0, -half - 8], [half + 8, 0, half + 8], [-half - 8, 0, half + 8]], ground, { out: [0, 1, 0] });
    const h8 = half + 8;
    for (const [p, q, r, s] of [[[-h8, -h8], [h8, -h8], [G, -G], [-G, -G]], [[-h8, h8], [h8, h8], [G, G], [-G, G]], [[-h8, -h8], [-h8, h8], [-G, G], [-G, -G]], [[h8, -h8], [h8, h8], [G, G], [G, -G]]]) b.face([p, q, r, s].map((v) => [v[0], 0, v[1]]), gc, { out: [0, 1, 0] });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rand() * 0.2, r = half + 60 + rand() * 60, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const c = mix(mix(ground, PAL.leaf, 0.35), horizon, 0.3 + rand() * 0.25);
      if (i % 3) b.ico(16 + rand() * 18, 4 + rand() * 9, 16 + rand() * 18, c, { x, z, y: -1, wob: 0.12, j: 0.03 });
      else for (let k = 0; k < 3; k++) { const h = 5 + rand() * 11; b.box(5 + rand() * 6, h, 5 + rand() * 6, mix('#8d9a98', horizon, 0.45 + rand() * 0.2), { x: x + (k - 1) * 8, z: z + rand() * 6, y: h / 2, ry: a }); }
    }
    b.pop();

    // --- floors
    L.floors.forEach((f, i) => drawFloor(b, f.rect, f.mat, i, rand));
    this.floorTop = 0.004 + L.floors.length * 0.0025;

    // --- ceilings, only seen from below
    for (const c of L.ceilings || []) {
      const [x0, z0, x1, z1] = [Math.min(c.rect[0], c.rect[2]), Math.min(c.rect[1], c.rect[3]), Math.max(c.rect[0], c.rect[2]), Math.max(c.rect[1], c.rect[3])];
      const W = x1 - x0, D = z1 - z0, big = c.y > 3.6, s = big ? 3 : 1.2;
      const nx = Math.min(24, Math.max(1, Math.round(W / s))), nz = Math.min(24, Math.max(1, Math.round(D / s)));
      const col = big ? '#B9C0BE' : '#F1EFE4';
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const a = x0 + (i / nx) * W, e = x0 + ((i + 1) / nx) * W, f = z0 + (k / nz) * D, g = z0 + ((k + 1) / nz) * D;
        b.face([[a, c.y, f], [e, c.y, f], [e, c.y, g], [a, c.y, g]], col, { m: 'ceiling', out: [0, -1, 0], mul: 1 - ((i + k) % 2) * 0.03 - rand() * 0.015 });
      }
      if (big) for (let i = 1; i < nx; i++) b.box(0.12, 0.3, D, '#7F8C8E', { x: x0 + (i / nx) * W, y: c.y - 0.15, z: (z0 + z1) / 2, skip: 'tfk', m: 'ceiling' });
      this.ceilings.push({ x0, z0, x1, z1, y: c.y });
    }

    // --- walls
    if (L.walls.some((w) => w.mat === 'brick')) brickMaterial();
    const accent = DADO[site.id];
    for (const w of L.walls) this.wall(b, w, accent, TINT[site.id], rand);

    // --- props
    for (const p of L.props || []) {
      const s = p.scale || 1, size = PROP_SIZES[p.type] || { w: 0.6, h: 0.6, d: 0.6, solid: true };
      b.push(p.pos[0], p.pos[1], p.pos[2], p.yaw || 0, 0, 0, s);
      buildProp(b, p.type, p.color);
      if (size.solid && p.pos[1] < 0.1 && !['tree', 'street-lamp', 'fence', 'bollard'].includes(p.type)) contact(b, size.w, size.d, (this.floorTop + 0.001) / s, 0.62);
      b.pop();
      if (size.solid) {
        const thin = p.type === 'tree' ? 0.35 : 1;
        this.colliders.push(makeCollider(p.pos[0], p.pos[2], size.w * s * thin, size.d * s * thin, p.pos[1], p.pos[1] + size.h * s, p.yaw || 0, { kind: p.type === 'job-board' ? 'board' : 'prop', type: p.type }));
      }
      if (p.type === 'job-board') this.sheetAdd('Jobs', matrix(p.pos[0], p.pos[1], p.pos[2], p.yaw).multiply(M.makeTranslation(0, 1.78, 0.055)), 0.09, 1, { px: 60, bg: PAL.green, fg: PAL.yellow });
    }

    // --- racks
    for (const m of L.mounts) if (m.kind === 'rack') {
      const h = this.rack(b, m);
      this.colliders.push(makeCollider(m.pos[0], m.pos[2], RACK.W, RACK.D, m.pos[1], m.pos[1] + h, m.yaw, { kind: 'rack', mountId: m.id }));
    }

    // --- hangers for ceiling mounts that sit below the slab
    for (const m of L.mounts) if (m.kind === 'ceiling') {
      const y = this.ceilings.filter((c) => m.pos[0] >= c.x0 && m.pos[0] <= c.x1 && m.pos[2] >= c.z0 && m.pos[2] <= c.z1 && c.y > m.pos[1] + 0.005).map((c) => c.y).sort((p, q) => p - q)[0];
      if (y == null || y - m.pos[1] > 4) continue;
      const long = y - m.pos[1] > 0.2;
      b.cyl(long ? 0.018 : 0.05, long ? 0.018 : 0.06, y - m.pos[1], 8, long ? PAL.gun : '#c9cdc6', { x: m.pos[0], y: (y + m.pos[1]) / 2, z: m.pos[2] });
      if (long) b.cyl(0.07, 0.07, 0.015, 8, PAL.gun, { x: m.pos[0], y: m.pos[1] + 0.008, z: m.pos[2] });
    }

    // --- van
    if (L.van) {
      const { pos, yaw } = L.van;
      b.push(pos[0], 0, pos[1], yaw || 0);
      buildVan(b);
      contact(b, 1.9, 4.6, this.floorTop + 0.001, 0.5, 0.3);
      b.pop();
      const vm = matrix(pos[0], 0, pos[1], yaw);
      for (const s of [-1, 1]) this.sheetAdd('Network Architect', vm.clone().multiply(new THREE.Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * 0.985, 1.84, -0.24)), 0.34, 2.3, { px: 110, bg: PAL.white, fg: PAL.green, weight: 700 });
      this.colliders.push(makeCollider(pos[0], pos[1], VAN_SIZE[0], VAN_SIZE[2], 0, VAN_SIZE[1], yaw || 0, { kind: 'van' }));
      this.van = { pos, yaw: yaw || 0 };
    }

    // --- signs
    for (const l of L.labels || []) this.sheetAdd(l.text, matrix(...l.pos, l.yaw), Math.max(0.08, l.size * 1.5), 3, { px: 72, bg: PAL.green, fg: '#F4F7EE', border: '#F4F7EE' });

    // --- lamps
    this.fixtures(b, L);

    for (const mesh of b.meshes()) root.add(mesh);
    const labels = sheet.mesh();
    if (labels) root.add(labels);

    // --- client
    this.npc = null;
    if (site.contact?.look) {
      const n = new Builder('npc');
      buildPerson(n, site.contact.look);
      const g = new THREE.Group();
      for (const mesh of n.meshes()) g.add(mesh);
      g.position.set(site.contact.pos[0], this.floorTop, site.contact.pos[1]);
      g.rotation.y = site.contact.yaw || 0;
      root.add(g);
      const mk = new Builder('mk');
      mk.ico(0.07, 0.1, 0.07, PAL.yellow, { lo: true, m: 'glow' });
      const marker = mk.meshes()[0];
      marker.position.y = 2.08;
      g.add(marker);
      const sh = new Builder('sh');
      contact(sh, 0.34, 0.28, 0.001, 0.55, 0.14);
      for (const mesh of sh.meshes()) g.add(mesh);
      this.npc = { group: g, marker, yaw: site.contact.yaw || 0 };
      this.colliders.push(makeCollider(site.contact.pos[0], site.contact.pos[1], 0.5, 0.42, 0, 1.8, site.contact.yaw || 0, { kind: 'npc' }));
    }

    // --- light
    const dir = new THREE.Vector3(...L.sun.dir).normalize();
    if (dir.y < 0) dir.negate(); // accepted either as "towards the sun" or "the way light travels"
    this.sunDir = dir;
    this.sun.color.set(L.sun.color);
    this.sunPower = L.sun.intensity * 2.6;
    this.flat(this.noShadows);
    this.hemi.color.set(mix(L.sky, '#ffffff', this.dark ? 0.45 : 0.55));
    this.hemi.groundColor.set(mix(mix(ground, '#e6d8bf', 0.85), '#ffffff', 0.3));
    this.hemi.intensity = Math.max(0.9, L.ambient * (this.dark ? 2.7 : 3.6));
    this.fill.intensity = this.dark ? 0.9 : 0.2;
    this.lamps = (L.lights || []).map((l) => ({ pos: new THREE.Vector3(l.pos[0], l.pos[1] - 0.35, l.pos[2]), color: new THREE.Color(l.color), intensity: l.intensity, range: l.range, w: 0 }));
    this.shadowAt = null;
  }

  /** Without shadows the sun would light every room through the roof, so it is turned down. */
  flat(on) {
    this.noShadows = !!on;
    this.sun.intensity = (this.sunPower || 0) * (on ? 0.4 : 1);
  }

  dome(sky, horizon, cx, cz, half) {
    const g = new THREE.SphereGeometry(half + 190, 20, 10);
    const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
    const top = new THREE.Color(sky), hz = new THREE.Color(horizon), k = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const t = Math.max(0, Math.min(1, p.getY(i) / (half + 190) / 0.55)); k.copy(hz).lerp(top, Math.sqrt(t)); c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    mesh.userData.own = true;
    mesh.position.set(cx, -4, cz);
    mesh.renderOrder = -1;
    return mesh;
  }

  wall(b, w, accent, tint, rand) {
    const [ax, az] = w.a, [bx, bz] = w.b;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) return;
    const yaw = Math.atan2(-(bz - az), bx - ax), mat = w.mat in WALL_COLOR ? w.mat : 'drywall';
    this.walls.push({ a: w.a, b: w.b, h: w.h });
    const cos = Math.cos(yaw), sin = Math.sin(yaw), T = WALL_T / 2;
    // run into corners, but stop dead where another wall carries straight on
    const ends = [w.a, w.b].map((e) => (this.site.layout.walls.some((o) => o !== w && [o.a, o.b].some((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 0.01)
      && Math.abs((o.b[0] - o.a[0]) * (bz - az) - (o.b[1] - o.a[1]) * (bx - ax)) < 0.01) ? 0 : 0.07));
    const base = mat === 'drywall' && tint ? tint : WALL_COLOR[mat];
    b.push(ax, 0, az, yaw);
    const solid = (x0, x1, y0, y1, kind = 'wall') => {
      const m = (x0 + x1) / 2;
      this.colliders.push(makeCollider(ax + m * cos, az - m * sin, x1 - x0, WALL_T, y0, y1, yaw, { kind }));
    };
    const indoors = (m, s) => {
      const x = ax + m * cos + s * 0.35 * sin, z = az - m * sin + s * 0.35 * cos;
      return this.ceilings.some((c) => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);
    };
    const piece = (x0, x1, y0, y1, ends = [null, null]) => { // ends = the height range left bare by an opening on each side
      if (x1 - x0 < 0.004 || y1 - y0 < 0.004) return;
      solid(x0, x1, y0, y1);
      if (mat === 'glass') {
        b.box(x1 - x0, y1 - y0, 0.03, WALL_COLOR.glass, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, m: 'glass' });
        const n = Math.max(1, Math.round((x1 - x0) / 1.2));
        for (let i = 0; i <= n; i++) b.box(0.05, y1 - y0, 0.07, PAL.gun, { x: Math.min(x1 - 0.025, Math.max(x0 + 0.025, x0 + ((x1 - x0) * i) / n)), y: (y0 + y1) / 2 });
        for (const y of [y0 + 0.03, y1 - 0.03]) b.box(x1 - x0, 0.06, 0.075, PAL.gun, { x: (x0 + x1) / 2, y });
        return;
      }
      const plaster = [-1, 1].map((s) => mat === 'drywall' || (mat === 'brick' && PLASTERED.has(this.site.id) && indoors((x0 + x1) / 2, s)));
      const dado = plaster.some(Boolean) && accent ? 1.05 : -1;
      const ys = [y0, 0.35, dado, w.h - 0.5, y1].filter((y, i, a) => (i === 0 || i === 4 || (y > y0 && y < y1)) && a.indexOf(y) === i).sort((p, q) => p - q);
      const tone = (y) => (y < 0.35 ? 0.84 + (y / 0.35) * 0.16 : y > w.h - 0.5 ? 1 - ((y - w.h + 0.5) / 0.5) * 0.07 : 1);
      for (const s of [-1, 1]) for (let i = 0; i < ys.length - 1; i++) {
        const lo = ys[i], hi = ys[i + 1], pl = plaster[(s + 1) / 2], col = !pl ? base : (lo + hi) / 2 < dado ? accent : tint || WALL_COLOR.drywall;
        const a = shade(col, tone(lo) - 1), c = shade(col, tone(hi) - 1);
        const uv = mat === 'brick' && !pl ? [[x0, lo], [x1, lo], [x1, hi], [x0, hi]].map(([u, v]) => [u / 1.76, v / 1.28]) : null;
        const e = y0 > 0 || y1 < w.h ? 0.002 : 0; // overlap neighbours a touch, so no seams show round openings
        b.face([[x0 - e, lo, s * T], [x1 + e, lo, s * T], [x1 + e, hi, s * T], [x0 - e, hi, s * T]], [a, a, c, c], { out: [0, 0, s], uv, m: uv ? 'brick' : 'lit' });
      }
      const edge = shade(base, -0.06);
      ends.forEach((r, i) => {
        const x = i ? x1 : x0;
        if (r) b.face([[x, r[0], -T], [x, r[1], -T], [x, r[1], T], [x, r[0], T]], edge, { out: [i ? 1 : -1, 0, 0] });
      });
      b.face([[x0, y1, -T], [x1, y1, -T], [x1, y1, T], [x0, y1, T]], shade(base, -0.2), { out: [0, 1, 0] });
      if (y0 > 0.01) b.face([[x0, y0, -T], [x1, y0, -T], [x1, y0, T], [x0, y0, T]], edge, { out: [0, -1, 0] });
      const mid = (x0 + x1) / 2, W = x1 - x0;
      for (const s of [-1, 1]) {
        const pl = plaster[(s + 1) / 2];
        if (y0 < 0.01) {
          if (pl) b.box(W, 0.1, 0.014, accent ? shade(accent, -0.35) : '#F6F4EA', { x: mid, y: 0.05, z: s * (T + 0.007), skip: s > 0 ? 'k' : 'f' });
          const y = this.floorTop + 0.0008; // dark line where wall meets floor
          b.face([[x0, y, s * T], [x1, y, s * T], [x1, y, s * (T + 0.32)], [x0, y, s * (T + 0.32)]], ['#b9b9bb', '#b9b9bb', '#ffffff', '#ffffff'], { m: 'decal', out: [0, 1, 0] });
        }
        if (pl && accent && y0 < dado && y1 > dado) b.box(W, 0.035, 0.016, shade(accent, 0.45), { x: mid, y: dado, z: s * (T + 0.008), skip: s > 0 ? 'k' : 'f' });
        if (mat === 'metal') {
          const n = Math.min(80, Math.floor(W / 0.3));
          for (let i = 0; i < n; i++) b.box(0.09, y1 - y0, 0.025, shade(base, 0.08), { x: x0 + ((i + 0.5) / n) * W, y: (y0 + y1) / 2, z: s * (T + 0.0125), skip: s > 0 ? 'kb' : 'fb' });
        } else if (mat === 'concrete') {
          for (let x = x0 + 1.5; x < x1 - 0.2; x += 1.5) b.box(0.015, y1 - y0, 0.002, shade(base, -0.25), { x, y: (y0 + y1) / 2, z: s * (T + 0.001), skip: 'tb' });
        }
      }
    };
    const ops = [...(w.openings || [])].sort((p, q) => p.at - q.at);
    let x = -ends[0], bare = [0, w.h];
    for (const o of ops) {
      const l = o.at - o.w / 2, r = o.at + o.w / 2, sill = o.type === 'window' ? o.sill || 0 : 0, top = Math.min(w.h, sill + o.h);
      piece(x, l, 0, w.h, [bare, [sill, top]]);
      bare = [sill, top];
      if (sill > 0) piece(l, r, 0, sill);
      piece(l, r, top, w.h);
      if (o.type === 'window') {
        solid(l, r, sill, top, 'glass');
        const fr = '#F4F2E8', H = top - sill, cy = (top + sill) / 2, D = WALL_T + 0.04;
        b.box(o.w, H, 0.012, '#BFD8DC', { x: o.at, y: cy, m: 'glass' });
        for (const s of [-1, 1]) b.box(0.055, H, D, fr, { x: o.at + s * (o.w / 2 - 0.0275), y: cy });
        b.box(o.w, 0.055, D, fr, { x: o.at, y: top - 0.0275 });
        b.box(o.w + 0.12, 0.04, WALL_T + 0.14, fr, { x: o.at, y: sill + 0.02, c: 0.008 });
        const n = Math.max(1, Math.round(o.w / 0.9));
        for (let i = 1; i < n; i++) b.box(0.035, H, 0.05, fr, { x: l + (o.w * i) / n, y: cy });
        if (H > 1) b.box(o.w, 0.035, 0.05, fr, { x: o.at, y: sill + H * 0.68 });
      } else if (o.type === 'door') {
        const c = PAL.green, D = WALL_T + 0.05;
        for (const s of [-1, 1]) b.box(0.07, top, D, c, { x: o.at + s * (o.w / 2 + 0.02), y: top / 2, c: 0.008 });
        b.box(o.w + 0.11, 0.07, D, c, { x: o.at, y: top + 0.02, c: 0.008 });
        b.box(o.w - 0.02, 0.006, WALL_T, PAL.gun, { x: o.at, y: this.floorTop + 0.003 });
      }
      x = r;
    }
    piece(x, len + ends[1], 0, w.h, [bare, [0, w.h]]);
    b.pop();
  }

  rack(b, m) {
    const units = m.units || 12, H = RACK.BASE + units * RACK.U + 0.05, g = PAL.gun, dk = shade(g, -0.2);
    b.push(m.pos[0], m.pos[1], m.pos[2], m.yaw || 0);
    for (const x of [-0.292, 0.292]) {
      b.box(0.036, H - 0.06, 0.036, g, { x, y: H / 2, z: -0.29 });
      b.box(0.012, H - 0.12, 0.56, dk, { x: x * 1.02, y: H / 2, z: -0.01 });
      b.box(0.058, H - 0.1, 0.02, '#59646a', { x: x * 0.965, y: H / 2, z: 0.273 });
      for (let u = 0; u < units; u++) for (const q of [-0.024, 0, 0.024]) b.box(0.007, 0.007, 0.002, PAL.black, { x: x * 0.92, y: RACK.BASE + (u + 0.5) * RACK.U + q, z: 0.2835, skip: 'ktblr' });
    }
    b.box(RACK.W, 0.05, RACK.D, g, { y: H - 0.025, c: 0.008 });
    b.box(RACK.W, 0.07, RACK.D, g, { y: 0.045, c: 0.008 });
    b.box(0.55, H - 0.12, 0.01, PAL.black, { y: H / 2, z: -0.285 });
    for (const x of [-0.27, 0.27]) for (const z of [-0.27, 0.27]) b.cyl(0.02, 0.025, 0.02, 6, PAL.black, { x, y: 0.01, z });
    if (m.pos[1] < 0.1) contact(b, 0.62, 0.62, this.floorTop + 0.001, 0.5, 0.2);
    const base = b.mat.clone();
    for (let u = 0; u < units; u++) this.sheetAdd(String(u + 1), base.clone().multiply(new THREE.Matrix4().makeTranslation(0.297, RACK.BASE + (u + 0.5) * RACK.U, 0.2842)), 0.013, 0.02, { px: 24, bg: '#59646a', fg: '#dfe5e0' });
    this.sheetAdd(m.name, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, H - 0.025, 0.3115)), 0.036, 0.5, { px: 56 });
    b.pop();
    return H;
  }

  fixtures(b, L) {
    for (const l of L.lights || []) {
      const [x, y, z] = l.pos;
      const nearLamp = (L.props || []).some((p) => ['lamp', 'street-lamp'].includes(p.type) && Math.hypot(p.pos[0] - x, p.pos[2] - z) < 1.2);
      if (nearLamp || y < 1.8) continue;
      const c = this.ceilings.filter((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && q.y >= y - 0.1).sort((p, q) => p.y - q.y)[0];
      if (!c) continue;
      const k = new THREE.Color(l.color), warm = k.r - k.b > 0.18, glow = mix(l.color, '#ffffff', 0.55);
      const drop = c.y - y;
      if (warm) {
        const yy = drop > 0.25 ? y : c.y - 0.45;
        b.cyl(0.006, 0.006, c.y - yy - 0.05, 4, PAL.dark, { x, y: (c.y + yy + 0.05) / 2, z });
        b.cyl(0.17, 0.045, 0.16, 10, PAL.green, { x, y: yy + 0.06, z, open: true });
        b.cyl(0.165, 0.16, 0.012, 10, glow, { x, y: yy - 0.012, z, m: 'glow' });
      } else {
        const yy = drop > 0.6 ? y : c.y - 0.035;
        const along = c.x1 - c.x0 >= c.z1 - c.z0;
        b.box(along ? 1.2 : 0.26, 0.05, along ? 0.26 : 1.2, '#DADDD6', { x, y: yy, z });
        b.box(along ? 1.12 : 0.18, 0.006, along ? 0.18 : 1.12, glow, { x, y: yy - 0.028, z, m: 'glow' });
        if (drop > 0.6) for (const s of [-0.45, 0.45]) b.box(0.01, c.y - yy, 0.01, PAL.gun, { x: x + (along ? s : 0), y: (c.y + yy) / 2, z: z + (along ? 0 : s) });
      }
    }
  }

  /** Distance to the nearest wall along a flat direction, or null. */
  wallHit(p, dir, max) {
    let best = null;
    for (const c of this.colliders) if (c.kind === 'wall') { const t = rayCollider(c, p, dir, max); if (t != null && (best == null || t < best)) best = t; }
    return best;
  }

  /** Brackets on free mounts; those that take the held item turn yellow. */
  markers(siteState, held) {
    if (this.markerGroup) disposeTree(this.markerGroup);
    this.markerGroup = new THREE.Group();
    this.scene.add(this.markerGroup);
    const used = new Set(Object.values(siteState.devices).map((d) => d.mount));
    const b = new Builder('m');
    for (const m of this.site.layout.mounts) {
      if (m.kind === 'rack' || used.has(m.id)) continue;
      const ok = held && canPlace(this.site, siteState, held, m.id, null).ok;
      const col = ok ? PAL.yellow : m.kind === 'desk' ? '#6f7a76' : '#c9cdc6', mm = ok ? 'glow' : 'lit';
      b.push(...m.pos, m.yaw || 0);
      const size = held && ok ? getModel(held).size : [0.24, 0.1, 0.18];
      const corner = (X, Z, plane) => {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const t = ok ? 0.008 : 0.005, l = 0.04;
          if (plane === 'floor') { b.box(l, 0.003, t, col, { x: sx * (X - l / 2), y: 0.004, z: sz * Z, m: mm }); b.box(t, 0.003, l, col, { x: sx * X, y: 0.004, z: sz * (Z - l / 2), m: mm }); } else { b.box(l, t, 0.004, col, { x: sx * (X - l / 2), y: sz * Z, z: 0.004, m: mm }); b.box(t, l, 0.004, col, { x: sx * X, y: sz * (Z - l / 2), z: 0.004, m: mm }); }
        }
      };
      if (m.kind === 'desk') corner(size[0] / 2 + 0.012, size[2] / 2 + 0.012, 'floor');
      else if (m.kind === 'wall') {
        b.box(0.09, 0.09, 0.008, '#c9cdc6', { z: 0.004, c: 0.002 });
        for (const s of [-1, 1]) b.cyl(0.006, 0.006, 0.006, 6, PAL.gun, { x: s * 0.028, z: 0.009, rx: Math.PI / 2 });
        if (ok) corner(size[0] / 2 + 0.012, size[1] / 2 + 0.012, 'wall');
      } else {
        b.cyl(0.055, 0.055, 0.012, 10, '#c9cdc6', { y: -0.006 });
        b.cyl(0.012, 0.012, 0.01, 6, PAL.gun, { y: -0.016 });
        if (ok) { b.push(0, -0.004, 0); corner(size[0] / 2 + 0.012, size[1] / 2 + 0.012, 'floor'); b.pop(); }
      }
      b.pop();
    }
    for (const mesh of b.meshes({ cast: false })) this.markerGroup.add(mesh);
  }

  /** Per frame: lamps near the viewer, shadow box, client. */
  update(dt, eye, look, opts) {
    // nearest lamps get the pooled lights; weights ease in and out so nothing pops
    const scored = this.lamps.map((l) => { l.d = l.pos.distanceTo(eye) - Math.min(4, l.range * 0.4); return l; }).sort((a, b) => a.d - b.d);
    const n = this.lampPool.length;
    const edge = scored[n]?.d ?? Infinity;
    for (let i = 0; i < n; i++) {
      const L = this.lampPool[i], s = scored[i];
      if (!s) { L.intensity = 0; continue; }
      const w = Number.isFinite(edge) ? Math.min(1, Math.max(0, (edge - s.d) / 2.5)) : 1;
      L.position.copy(s.pos); L.color.copy(s.color); L.distance = Math.max(4, s.range * 1.25);
      L.intensity = (s.intensity <= 3 ? s.intensity * 3.4 : s.intensity * 0.7) * w;
    }
    this.fill.position.copy(eye).addScaledVector(look, 0.25);
    if (opts.shadows) {
      const step = opts.span / 6;
      const x = Math.round((eye.x + look.x * opts.span * 0.35) / step) * step, z = Math.round((eye.z + look.z * opts.span * 0.35) / step) * step;
      if (!this.shadowAt || this.shadowAt[0] !== x || this.shadowAt[1] !== z || this.shadowAt[2] !== opts.span) {
        this.shadowAt = [x, z, opts.span];
        const cam = this.sun.shadow.camera, S = opts.span;
        cam.left = -S; cam.right = S; cam.top = S; cam.bottom = -S; cam.near = 1; cam.far = 90;
        cam.updateProjectionMatrix();
        this.sun.target.position.set(x, 0, z);
        this.sun.position.set(x, 0, z).addScaledVector(this.sunDir, 45);
        this.sun.target.updateMatrixWorld();
        opts.renderer.shadowMap.needsUpdate = true;
      }
    } else { this.sun.position.copy(this.sunDir).multiplyScalar(45); this.sun.target.position.set(0, 0, 0); this.sun.target.updateMatrixWorld(); }
    if (this.npc) {
      const g = this.npc.group, dx = eye.x - g.position.x, dz = eye.z - g.position.z, d = Math.hypot(dx, dz);
      const want = d < 4.5 ? Math.atan2(dx, dz) : this.npc.yaw;
      let e = want - g.rotation.y; e = Math.atan2(Math.sin(e), Math.cos(e));
      g.rotation.y += e * Math.min(1, dt * 4);
      if (!opts.still) g.scale.y = 1 + Math.sin(opts.time * 1.7) * 0.004;
      this.npc.marker.visible = !!opts.unread;
      this.npc.marker.position.y = 2.08 + (opts.still ? 0 : Math.sin(opts.time * 2.6) * 0.04);
      this.npc.marker.rotation.y = opts.time;
    }
  }

  clear() {
    if (this.root) disposeTree(this.root);
    if (this.markerGroup) disposeTree(this.markerGroup);
    this.root = null; this.markerGroup = null; this.npc = null; this.van = null;
    this.colliders = []; this.walls = []; this.ceilings = []; this.lamps = [];
  }
}
