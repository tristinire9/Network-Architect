import { describe, expect, it } from 'vitest';
import { SITES } from '../../src/content/index.js';
import { WALL_LOSS_DB, SERVICES, getModel, getPort, normalizeConfig, validateConfig, isValidIp, INTERNET_HOSTS, CABLE_DEFS } from '../../src/sim/index.js';
import { createSiteState } from '../../src/core/state.js';
import { PROP_SIZES, blockers, clearAt, devicePose, reachSpot, sampleModel, walkable, boxDist } from './helpers.js';

const FLOORS = ['wood', 'carpet', 'tile', 'concrete', 'vinyl', 'asphalt', 'grass', 'raised'];
const dup = (a) => a.filter((x, i) => a.indexOf(x) !== i);
const REQ_TYPES = ['reach', 'isolate', 'publish', 'throughput', 'load', 'wifi', 'poe', 'addressing', 'separate', 'resilient', 'ups', 'dns', 'harden', 'monitored', 'mtu', 'tunnel', 'clean', 'diagnosis', 'removed'];

it('has the sites in order, each unlocking the next', () => {
  expect(SITES.map((s) => s.order)).toEqual(SITES.map((_, i) => i));
  SITES.slice(2).forEach((s, i) => expect(s.unlockAfter).toBe(SITES[i + 1].id));
});

describe.each(SITES.map((s) => [s.id, s]))('%s', (id, site) => {
  const L = site.layout;
  it('is well formed', () => {
    expect(JSON.parse(JSON.stringify(site))).toEqual(site);
    expect(dup([...site.devices.map((d) => d.id)])).toEqual([]);
    expect(dup(site.links.map((d) => d.id))).toEqual([]);
    expect(dup(L.mounts.map((d) => d.id))).toEqual([]);
    expect(dup(site.requirements.map((d) => d.id))).toEqual([]);
    L.props.forEach((p) => expect(PROP_SIZES, p.type).toHaveProperty(p.type));
    L.walls.forEach((w) => {
      expect(WALL_LOSS_DB).toHaveProperty(w.mat);
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      (w.openings ?? []).forEach((o) => {
        expect(o.at - o.w / 2, `${id} opening`).toBeGreaterThanOrEqual(0);
        expect(o.at + o.w / 2, `${id} opening at ${o.at}`).toBeLessThanOrEqual(len + 1e-9);
        if (o.sill === 0) expect(o.w).toBeGreaterThanOrEqual(1.1);
      });
    });
    L.floors.forEach((f) => expect(FLOORS).toContain(f.mat));
    const zones = L.zones.map((z) => z.id);
    L.mounts.forEach((m) => expect(zones).toContain(m.zone));
    L.zoneRuns.forEach((r) => { expect(zones).toContain(r.a); expect(zones).toContain(r.b); [r.a, r.b].forEach((z) => expect(L.zones.find((q) => q.id === z).duct).toBeTruthy()); });
  });

  it('has valid fixed devices and links', () => {
    const used = new Set();
    const slots = {};
    for (const d of site.devices) {
      const m = L.mounts.find((x) => x.id === d.mount);
      const model = getModel(d.model);
      expect(m, d.mount).toBeTruthy();
      expect(model.mounts, `${d.id} on ${m.kind}`).toContain(m.kind);
      if (m.accepts) expect(m.accepts).toContain(model.kind);
      if (m.kind === 'rack') {
        for (let s = d.slot; s < d.slot + model.u; s += 1) {
          expect(s).toBeLessThanOrEqual(m.units);
          expect(slots[`${m.id}/${s}`]).toBeUndefined();
          slots[`${m.id}/${s}`] = d.id;
        }
      } else { expect(used.has(m.id), m.id).toBe(false); used.add(m.id); }
      Object.keys(d.modules ?? {}).forEach((p) => expect(getPort(d.model, p)).toBeTruthy());
    }
    const st = createSiteState(site);
    Object.values(st.devices).forEach((d) => {
      expect(validateConfig(d.model, normalizeConfig(d.model, d.config)), d.id).toEqual([]);
      if (d.config.ports) expect(Object.keys(d.config.ports).filter((p) => !getPort(d.model, p))).toEqual([]);
    });
    const ends = [];
    site.links.forEach((l) => {
      expect(CABLE_DEFS).toHaveProperty(l.cable);
      [l.a, l.b].forEach((e) => { const [dv, p] = e.split(':'); expect(getPort(st.devices[dv].model, p), e).toBeTruthy(); ends.push(e); });
    });
    expect(dup(ends)).toEqual([]);
  });

  it('has requirements that refer to real things', () => {
    const tags = new Set(site.devices.flatMap((d) => d.tags));
    const sels = (v) => (Array.isArray(v) ? v : [v]);
    const check = (sel) => sels(sel).forEach((s) => {
      if (/^(internet|ip:|name:)/.test(s)) return;
      const [k, v] = [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)];
      if (k === 'dev') expect(site.devices.map((d) => d.id), s).toContain(v);
      else if (k === 'tag') expect([...tags], s).toContain(v);
      else if (k === 'mount') expect(L.mounts.map((d) => d.id), s).toContain(v);
      else expect(['kind', 'model', 'zone'], s).toContain(k);
    });
    for (const r of site.requirements) {
      expect(REQ_TYPES).toContain(r.type);
      expect(r.label && r.why && r.hint && r.objectives.length, r.id).toBeTruthy();
      const p = r.params;
      ['from', 'to', 'devices', 'clients', 'server', 'collector', 'exclude'].forEach((k) => { if (p[k] && r.type !== 'removed') check(p[k]); });
      (p.groups ?? []).forEach(check);
      (p.flows ?? []).forEach((f) => { check(f.from); check(f.to); });
      [p.service, ...(p.services ?? [])].filter(Boolean).forEach((s) => expect(SERVICES).toHaveProperty(s));
      if (r.type === 'diagnosis') { expect(p.options.map((o) => o.id)).toContain(p.answer); expect(p.options.length).toBeGreaterThanOrEqual(3); }
    }
    Object.values(site.publicDns).forEach((v) => { expect(isValidIp(v)).toBe(true); });
    expect(Object.keys(INTERNET_HOSTS).length).toBeGreaterThan(0);
  });

  it('can be walked: free spawn, reachable mounts, client, van and doors', () => {
    const blk = blockers(site);
    expect(clearAt(L.spawn.pos, blk, 0.6), 'spawn').toBe(true);
    const spots = walkable(site, blk);
    const near = (p, d) => spots.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < d);
    expect(near(site.contact.pos, 1.3), 'client').toBe(true);
    if (L.van) expect(near(L.van.pos, 3), 'van').toBe(true);
    const bad = [];
    for (const m of L.mounts) {
      const fixed = site.devices.filter((d) => d.mount === m.id);
      const samples = m.kind === 'rack'
        ? [...fixed, { model: sampleModel.rack, mount: m.id, slot: 1 }, { model: sampleModel.rack, mount: m.id, slot: m.units }]
        : (fixed.length ? fixed : [{ model: sampleModel[m.kind], mount: m.id }]);
      for (const d of samples) if (!reachSpot(site, devicePose(site, d), spots, blk)) bad.push(`${m.id} (${d.model})`);
    }
    expect(bad).toEqual([]);
    for (const w of L.walls) for (const o of w.openings.filter((x) => x.type === 'door')) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const p = [0, 1].map((k) => w.a[k] + ((w.b[k] - w.a[k]) * o.at) / len);
      expect(near(p, 0.25), `door at ${p}`).toBe(true);
    }
  });

  it('keeps props out of walls and off each other, and desk mounts on something', () => {
    const { walls, boxes } = blockers(site);
    const bad = [];
    const props = boxes.filter((b) => !['npc'].includes(b.name));
    const corner = (b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const [x, z] = [(i * b.w) / 2, (j * b.d) / 2];
      return [b.c[0] + x * Math.cos(b.yaw) + z * Math.sin(b.yaw), b.c[1] - x * Math.sin(b.yaw) + z * Math.cos(b.yaw)];
    });
    const aabb = (b) => { const c = corner(b); const xs = c.map((p) => p[0]); const zs = c.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; };
    const floorLevel = props.filter((b) => !L.props.some((p) => p.type === b.name && p.pos[0] === b.c[0] && p.pos[2] === b.c[1] && p.pos[1] > 0));
    floorLevel.forEach((b, i) => {
      const A = aabb(b);
      walls.forEach(([p, q]) => {
        const W = [Math.min(p[0], q[0]) - 0.075, Math.min(p[1], q[1]) - 0.075, Math.max(p[0], q[0]) + 0.075, Math.max(p[1], q[1]) + 0.075];
        if (A[0] < W[2] - 0.02 && A[2] > W[0] + 0.02 && A[1] < W[3] - 0.02 && A[3] > W[1] + 0.02) bad.push(`${b.name} ${b.c} in wall ${p} ${q}`);
      });
      floorLevel.slice(i + 1).forEach((o) => {
        const B = aabb(o);
        if (A[0] < B[2] - 0.02 && A[2] > B[0] + 0.02 && A[1] < B[3] - 0.02 && A[3] > B[1] + 0.02) bad.push(`${b.name} ${b.c} on ${o.name} ${o.c}`);
      });
    });
    L.mounts.filter((m) => m.kind === 'desk' && m.pos[1] > 0).forEach((m) => {
      if (!boxes.some((b) => Math.abs(b.h - m.pos[1]) < 0.02 && boxDist([m.pos[0], m.pos[2]], b.c, b.w, b.d, b.yaw) === 0)) bad.push(`${m.id} floats`);
    });
    L.mounts.filter((m) => m.kind === 'wall').forEach((m) => {
      const back = [m.pos[0] - Math.sin(m.yaw) * 0.1, m.pos[2] - Math.cos(m.yaw) * 0.1];
      const front = [m.pos[0] + Math.sin(m.yaw) * 0.1, m.pos[2] + Math.cos(m.yaw) * 0.1];
      const d = (p) => Math.min(...walls.map(([a, b]) => { const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)); return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])); }));
      for (const w of L.walls) for (const o of w.openings) {
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        const u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
        const [dx, dz] = [m.pos[0] - w.a[0], m.pos[2] - w.a[1]];
        const along = dx * u[0] + dz * u[1];
        const away = Math.abs(dx * u[1] - dz * u[0]);
        if (away < 0.12 && Math.abs(along - o.at) < o.w / 2 + 0.05 && m.pos[1] > o.sill - 0.1 && m.pos[1] < o.sill + o.h + 0.1) bad.push(`${m.id} hangs in an opening`);
      }
      if (d(back) > 0.09 || d(front) < 0.09) bad.push(`${m.id} is not on a wall face`);
    });
    expect(bad).toEqual([]);
  });
});
