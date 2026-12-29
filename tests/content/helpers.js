import { PROP_SIZES, crossingAt, devicePose, getModel, propCorners } from '../../src/sim/index.js';
import { createGame } from '../../src/core/game.js';
import { applySolution } from '../../src/core/solution.js';

const noStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

export function openSite(id) {
  const g = createGame({ storage: noStorage });
  g.actions.travel(id, { force: true });
  return g;
}

/** Plays steps on a fresh site. Alternatives may dip into own cash, so it is topped up. */
export function play(id, steps, { cash = 100000 } = {}) {
  const g = openSite(id);
  g.store.get().career.cash = cash;
  const r = applySolution(g, { siteId: id, design: 'test', steps });
  return { g, errors: r.errors, report: g.report() };
}
export const failed = (report) => report.results.filter((r) => !r.pass).map((r) => r.id);
export const detail = (report, id) => { const r = report.results.find((x) => x.id === id); return `${r.detail} ${r.evidence.join(' ')}`; };
export const loud = (report) => report.issues.filter((i) => i.severity !== 'info').map((i) => `${i.code}: ${i.message}`);

/* ---- walking about ---- */
const R = 0.3;
const segDist = (p, a, b) => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
/** Solid pieces of a wall, doors and gaps cut out. */
export function wallPieces(w) {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const at = (d) => [w.a[0] + ((w.b[0] - w.a[0]) * d) / len, w.a[1] + ((w.b[1] - w.a[1]) * d) / len];
  let from = 0;
  const out = [];
  for (const o of (w.openings ?? []).filter((x) => x.sill === 0).sort((a, b) => a.at - b.at)) {
    if (o.at - o.w / 2 > from + 0.01) out.push([at(from), at(o.at - o.w / 2)]);
    from = o.at + o.w / 2;
  }
  if (from < len - 0.01) out.push([at(from), at(len)]);
  return out;
}
const boxDist = (p, c, w, d, yaw) => {
  const [x, z] = [p[0] - c[0], p[1] - c[1]];
  const lx = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) - w / 2;
  const lz = Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) - d / 2;
  return Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
};
export function blockers(site) {
  const L = site.layout;
  const walls = L.walls.flatMap((w) => wallPieces(w));
  const boxes = L.props.filter((p) => PROP_SIZES[p.type]?.solid && p.pos[1] < 1.5).map((p) => {
    const s = PROP_SIZES[p.type]; const k = p.scale ?? 1;
    return { c: [p.pos[0], p.pos[2]], w: s.w * k, d: s.d * k, h: p.pos[1] + s.h * k, yaw: p.yaw, name: p.type };
  });
  L.mounts.filter((m) => m.kind === 'rack').forEach((m) => boxes.push({ c: [m.pos[0], m.pos[2]], w: 0.62, d: 0.62, h: 2, yaw: m.yaw, name: m.id }));
  if (L.van) boxes.push({ c: L.van.pos, w: 2, d: 4.6, h: 2.2, yaw: L.van.yaw, name: 'van' });
  boxes.push({ c: site.contact.pos, w: 0.5, d: 0.5, h: 1.7, yaw: 0, name: 'npc' });
  return { walls, boxes };
}
export const clearAt = (p, { walls, boxes }, r = R) => walls.every(([a, b]) => segDist(p, a, b) >= r + 0.075)
  && boxes.every((b) => boxDist(p, b.c, b.w, b.d, b.yaw) >= r);

const STEP = 0.2;
export function walkable(site, blk = blockers(site)) {
  const { min, max } = site.layout.bounds;
  const key = (i, j) => `${i},${j}`;
  const start = site.layout.spawn.pos;
  const seen = new Map([[key(0, 0), start]]);
  const queue = [[0, 0]];
  while (queue.length) {
    const [i, j] = queue.shift();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [ni, nj] = [i + a, j + b];
      const p = [start[0] + ni * STEP, start[1] + nj * STEP];
      if (seen.has(key(ni, nj)) || p[0] < min[0] + R || p[1] < min[1] + R || p[0] > max[0] - R || p[1] > max[1] - R || !clearAt(p, blk)) continue;
      seen.set(key(ni, nj), p);
      queue.push([ni, nj]);
    }
  }
  return [...seen.values()];
}
/** Can a player standing on a reachable spot see and touch the face at this pose? */
export function reachSpot(site, pose, spots, blk, reach = 3.1) {
  const [x, y, z] = pose.pos;
  const f = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
  const flat = pose.pitch === 0;
  return spots.find((p) => {
    const [dx, dz] = [p[0] - x, p[1] - z];
    const d = Math.hypot(dx, dz, 1.65 - y);
    if (d > reach || Math.hypot(dx, dz) < 0.35) return false;
    if (flat && (dx * f[0] + dz * f[1]) / d < 0.45) return false;
    const target = [x + f[0] * (flat ? 0.03 : 0), z + f[1] * (flat ? 0.03 : 0)];
    if (blk.walls.some(([a, b]) => crossingAt(p, target, a, b) != null)) return false;
    // A prop hides the face if the sight line passes through its box below its height.
    for (let t = 0.05; t < 0.97; t += 0.05) {
      const s = [p[0] + (target[0] - p[0]) * t, p[1] + (target[1] - p[1]) * t];
      const h = 1.65 + (y - 1.65) * t;
      if (blk.boxes.some((b) => b.name !== 'npc' && h < b.h - 0.01 && boxDist(s, b.c, b.w, b.d, b.yaw) === 0)) return false;
    }
    return true;
  }) ?? null;
}
export const sampleModel = { rack: 'sw-m24', desk: 'rt-branch', wall: 'rt-branch', ceiling: 'ap-std' };
export { PROP_SIZES, devicePose, getModel, propCorners, boxDist };
