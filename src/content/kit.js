/** Small builders that keep site data short. Everything they return is plain JSON. */

/** Facing directions for mounts, props and people. North is -Z, east is +X. */
export const S = 0;
export const E = Math.PI / 2;
export const N = Math.PI;
export const W = -Math.PI / 2;

const r3 = (n) => Math.round(n * 1000) / 1000;

/** Local offset (lx to the side, lz to the front) of something at x,z facing yaw. */
export const off = (x, z, yaw, lx, lz) => [
  r3(x + lx * Math.cos(yaw) + lz * Math.sin(yaw)),
  r3(z - lx * Math.sin(yaw) + lz * Math.cos(yaw)),
];

export const door = (at, w = 1.3) => ({ at, w, h: 2.1, sill: 0, type: 'door' });
export const gap = (at, w = 2) => ({ at, w, h: 2.4, sill: 0, type: 'gap' });
export const win = (at, w = 1.6) => ({ at, w, h: 1.2, sill: 0.95, type: 'window' });

export const wall = (x0, z0, x1, z1, mat = 'drywall', openings = [], h = 2.8) => ({ a: [x0, z0], b: [x1, z1], h, mat, openings });

/** Four walls. Opening positions are measured from the west end (n, s) or the north end (e, w). */
export const shell = (x0, z0, x1, z1, mat, { n = [], s = [], e = [], w = [] } = {}, h = 2.8) => [
  wall(x0, z0, x1, z0, mat, n, h), wall(x0, z1, x1, z1, mat, s, h),
  wall(x0, z0, x0, z1, mat, w, h), wall(x1, z0, x1, z1, mat, e, h),
];

export const prop = (type, x, z, yaw = 0, extra = {}) => {
  const { y = 0, ...rest } = extra;
  return { type, pos: [x, y, z], yaw, ...rest };
};

const mount = (kind) => (id, name, x, y, z, yaw, zone, extra = {}) => ({ id, kind, name, pos: [x, y, z], yaw, zone, ...extra });
export const onDesk = mount('desk');
export const onWall = mount('wall');
export const onCeiling = mount('ceiling');
export const rack = (id, name, x, z, yaw, zone, units) => ({ id, kind: 'rack', name, pos: [x, 0, z], yaw, zone, units });

/** A desk with a computer spot, a monitor and a chair pushed to one side. Returns {props, mounts}. */
export function workstation(id, name, x, z, yaw, zone, { type = 'desk', chair = true } = {}) {
  const [mx, mz] = off(x, z, yaw, -0.38, 0);
  const [sx, sz] = off(x, z, yaw, 0.2, -0.12);
  const [cx, cz] = off(x, z, yaw, 0.6, 0.72);
  const props = [prop(type, x, z, yaw), prop('monitor', sx, sz, yaw, { y: 0.74 })];
  if (chair) props.push(prop('chair', cx, cz, yaw + Math.PI));
  return { props, mounts: [onDesk(id, name, mx, 0.74, mz, yaw, zone)] };
}

export const person = (name, x, z, yaw, look) => ({ name, look, pos: [x, z], yaw });

/** Requirement builder: req('id', 'type', {params}, {label, why, hint, objectives, bonus}). */
export const req = (id, type, params, { label, why, hint, objectives, bonus = false }) => ({
  id, label, why, required: !bonus, objectives, hint, type, params,
});

export const lamp = (x, y, z, color = '#FFE9C7', intensity = 0.8, range = 9) => ({ pos: [x, y, z], color, intensity, range });
export const sign = (text, x, y, z, yaw, size = 0.18) => ({ text, pos: [x, y, z], yaw, size });

/* ---- helpers for reference solutions ---- */

export const place = (id, model, mountId, slot) => ({ op: 'place', id, model, mount: mountId, ...(slot ? { slot } : {}) });
export const fit = (dev, port, module) => ({ op: 'module', dev, port, module });
export const plug = (a, b, cable = 'cat6') => ({ op: 'connect', a, b, cable });
export const unplug = (port) => ({ op: 'disconnect', port });
export const set = (dev, patch) => ({ op: 'config', dev, patch });
export const answer = (r, value) => ({ op: 'answer', req: r, value });

export const access = (vlan, extra = {}) => ({ mode: 'access', accessVlan: vlan, ...extra });
/** An access port with a client on it: no waiting for spanning tree, and shut if a switch appears. */
export const edge = (vlan) => access(vlan, { portfast: true, bpduGuard: true });
export const trunk = (allowed, native = 1, extra = {}) => ({ mode: 'trunk', allowedVlans: allowed, nativeVlan: native, ...extra });

/** Shuts every numbered copper port not named in `used`. */
export const shutUnused = (count, used, prefix = 'ge') => Object.fromEntries(
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).filter((p) => !used.includes(p)).map((p) => [p, { enabled: false }]),
);

export const vlans = (names) => [{ id: 1, name: 'default' }, ...Object.entries(names).map(([id, name]) => ({ id: Number(id), name }))];
export const safeMgmt = (password, extra = {}) => ({ password, telnet: false, http: false, snmp: 'off', ...extra });
export const ssid = (id, name, vlan, psk, extra = {}) => ({
  id, name, security: 'wpa2-wpa3', psk, vlan, bands: ['2.4', '5'], hidden: false, isolation: false, captivePortal: false, ...extra,
});
export const pool = (id, network, prefix, start, end, gateway, dns, reservations = []) => ({
  id, network, prefix, start, end, gateway, dns: Array.isArray(dns) ? dns : [dns], leaseHours: 24, reservations,
});
export const rule = (id, action, from, to, src, dst, service, log = false) => ({ id, action, from, to, src, dst, service, log });
export const route = (id, dst, prefix, via, distance = 1) => ({ id, dst, prefix, via, distance });
export const addr = (ip, prefix = 24) => ({ ip, prefix, dhcp: false });
