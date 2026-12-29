// What is the player looking at? Analytic rays against ports, devices, mounts, cables and scenery.
import * as THREE from 'three';
import { RACK, getModel, canPlace } from '../sim/index.js';
import { rayCollider } from './world.js';
import { poseMatrix } from './devices.js';

export const REACH = 3.5;
const _o = new THREE.Vector3(), _d = new THREE.Vector3();

/** Entry distance of a ray into an axis box given as centre and half sizes, or null. */
function rayBox(o, d, cx, cy, cz, hx, hy, hz, maxT) {
  let t0 = 0, t1 = maxT;
  for (const [p, v, c, h] of [[o.x, d.x, cx, hx], [o.y, d.y, cy, hy], [o.z, d.z, cz, hz]]) {
    if (Math.abs(v) < 1e-9) { if (Math.abs(p - c) > h) return null; continue; }
    let a = (c - h - p) / v, b = (c + h - p) / v;
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return t0;
}

const MOUNT_BOX = { desk: [0.3, 0.16, 0.26], wall: [0.22, 0.22, 0.07], ceiling: [0.26, 0.26, 0.07] };

/** Pose matrix of an empty mount, in its own frame: y up the wall, or up from the surface. */
function mountBox(m, size) {
  const [w, h, d] = size;
  const f = [Math.sin(m.yaw || 0), Math.cos(m.yaw || 0)];
  if (m.kind === 'wall') return { pose: { pos: [m.pos[0] + f[0] * d, m.pos[1], m.pos[2] + f[1] * d], yaw: m.yaw || 0, pitch: 0 }, size };
  if (m.kind === 'ceiling') return { pose: { pos: [m.pos[0], m.pos[1] - d, m.pos[2]], yaw: m.yaw || 0, pitch: Math.PI / 2 }, size };
  return { pose: { pos: [m.pos[0] + f[0] * d / 2, m.pos[1] + h / 2, m.pos[2] + f[1] * d / 2], yaw: m.yaw || 0, pitch: 0 }, size: [w, h, d] };
}

export class Picker {
  constructor(world, layer, cables) { this.world = world; this.layer = layer; this.cables = cables; }

  setSite(site) {
    this.site = site;
    this.mounts = site.layout.mounts.map((m) => {
      const yaw = m.yaw || 0;
      const rack = m.kind === 'rack';
      const inv = rack ? poseMatrix({ pos: [m.pos[0] + Math.sin(yaw) * 0.29, m.pos[1], m.pos[2] + Math.cos(yaw) * 0.29], yaw, pitch: 0 }).invert() : null;
      return { m, inv, cache: new Map() };
    });
  }

  _mountInv(entry, size, key) {
    let r = entry.cache.get(key);
    if (!r) { const q = mountBox(entry.m, size); r = { inv: poseMatrix(q.pose).invert(), size: q.size }; entry.cache.set(key, r); }
    return r;
  }

  /** @returns {{target:object, t:number}|null} */
  pick(origin, dir, siteState, held, maxT = REACH) {
    const cands = [];
    const add = (target, t, rank, mount, extra) => cands.push({ target, t, rank, mount, ...extra });
    const free = new Map(); // mountId -> occupied
    for (const it of this.layer.items.values()) {
      free.set(it.device.mount, true);
      const [w, h, d] = it.kit.size;
      if (_o.copy(origin).distanceTo(_d.fromArray(it.pose.pos)) > maxT + w + d) continue;
      _o.copy(origin).applyMatrix4(it.inverse);
      _d.copy(dir).transformDirection(it.inverse);
      const rack = it.mount?.kind === 'rack';
      if (_d.z < 0) {
        let best = null;
        for (const p of it.kit.ports) {
          const t = rayBox(_o, _d, p.x, p.y, 0.015, p.w * 0.625, p.h * 0.625, 0.0155, maxT);
          if (t == null) continue;
          const tz = Math.max(0, (0.004 - _o.z) / _d.z); // compare on the face, so neighbours do not steal the aim
          const off = Math.hypot(_o.x + _d.x * tz - p.x, _o.y + _d.y * tz - p.y);
          if (!best || off < best.off) best = { p, t, off };
        }
        if (best) add({ kind: 'port', deviceId: it.device.id, portId: best.p.id }, best.t, 0, it.mount);
      }
      let t = null;
      if (rack) {
        if (_d.z < 0) {
          const tz = -_o.z / _d.z;
          if (tz > 0 && tz <= maxT && Math.abs(_o.x + _d.x * tz) < 0.27 && Math.abs(_o.y + _d.y * tz) < h / 2 + 0.003) t = tz;
        }
      } else t = rayBox(_o, _d, 0, 0, -d / 2, w / 2 + 0.008, h / 2 + 0.008, d / 2 + 0.008, maxT);
      if (t != null) add({ kind: 'device', deviceId: it.device.id }, t, 2, it.mount);
    }
    for (const e of this.mounts) {
      const { m } = e;
      if (_d.fromArray(m.pos).distanceTo(origin) > maxT + 2.5) continue;
      if (e.inv) {
        _o.copy(origin).applyMatrix4(e.inv); _d.copy(dir).transformDirection(e.inv);
        if (_d.z >= 0) continue;
        const t = -_o.z / _d.z, x = _o.x + _d.x * t, y = _o.y + _d.y * t, units = m.units || 12;
        if (t < 0 || t > maxT || Math.abs(x) > 0.3 || y < 0 || y > RACK.BASE + units * RACK.U + 0.05) continue;
        const slot = Math.max(1, Math.min(units, Math.floor((y - RACK.BASE) / RACK.U) + 1));
        const taken = [...this.layer.items.values()].some((it) => it.device.mount === m.id && slot >= it.device.slot && slot < it.device.slot + (it.kit.model.u || 1));
        add({ kind: 'mount', mountId: m.id, slot: taken ? null : slot }, t + 0.001, 3, m);
      } else if (!free.get(m.id)) {
        const fits = held && canPlace(this.site, siteState, held, m.id, null).ok;
        const r = this._mountInv(e, fits ? getModel(held).size.map((v) => Math.max(0.1, v)) : MOUNT_BOX[m.kind] || MOUNT_BOX.desk, fits ? held : '-');
        _o.copy(origin).applyMatrix4(r.inv); _d.copy(dir).transformDirection(r.inv);
        const t = rayBox(_o, _d, 0, 0, -r.size[2] / 2, r.size[0] / 2, r.size[1] / 2, r.size[2] / 2, maxT);
        if (t != null) add({ kind: 'mount', mountId: m.id, slot: null }, t, 3, m);
      }
    }
    const blocks = [];
    for (const c of this.world.colliders) {
      const t = rayCollider(c, origin, dir, maxT);
      if (t == null) continue;
      blocks.push({ c, t });
      if (c.kind === 'npc' || c.kind === 'van' || c.kind === 'board') add({ kind: c.kind }, t, 1, null, { own: c });
    }
    const cable = this.cables.pick(origin, dir, maxT);
    if (cable) add({ kind: 'cable', linkId: cable.linkId }, cable.t, 1, null, { cable: true });
    const inside = (c, m) => {
      if (!m) return false;
      const dx = m.pos[0] - c.x, dz = m.pos[2] - c.z;
      return Math.abs(dx * c.cos - dz * c.sin) < c.hw + 0.02 && Math.abs(dx * c.sin + dz * c.cos) < c.hd + 0.02 && m.pos[1] > c.y0 - 0.02 && m.pos[1] < c.y1 - 0.02;
    };
    const visible = cands.filter((k) => !blocks.some(({ c, t }) => c !== k.own && t < k.t - 0.03 && !(c.kind === 'rack' && k.mount?.id === c.mountId) && !((c.kind === 'prop' || c.kind === 'wall') && inside(c, k.mount)) && !(k.cable && t > k.t - 0.08)));
    if (!visible.length) return null;
    visible.sort((a, b) => a.t - b.t);
    const first = visible[0];
    // a port just behind a cable or a device edge still wins
    const port = visible.find((k) => k.rank === 0 && k.t < first.t + (first.cable ? 0.16 : 0.05));
    return port || first;
  }
}
