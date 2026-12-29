/** Where devices and ports sit in the room, and how long a cable between them must be. */
import { getModel, getPort } from './catalog.js';

export const RACK = Object.freeze({ W: 0.62, D: 0.62, U: 0.08, BASE: 0.10 });
const RACK_FACE = 0.29;
const DIRECT_MAX_M = 4.0;
const DEFAULT_TRAY_Y = 2.6;

const prop = (w, h, d, solid = true) => Object.freeze({ w, h, d, solid });

/** Footprint of every prop: width, height, depth in metres. `solid: false` = the player walks through it. */
export const PROP_SIZES = Object.freeze({
  desk: prop(1.4, 0.74, 0.7), 'desk-long': prop(2.4, 0.74, 0.8), 'table-round': prop(0.9, 0.74, 0.9), counter: prop(2.0, 1.05, 0.65),
  'shelf-low': prop(1.0, 0.8, 0.4), chair: prop(0.5, 0.9, 0.5), stool: prop(0.4, 0.7, 0.4), sofa: prop(1.8, 0.8, 0.85), bed: prop(1.4, 0.55, 2.0),
  bookshelf: prop(1.0, 2.0, 0.35), 'library-stack': prop(3.0, 2.1, 0.5), cabinet: prop(0.9, 1.1, 0.45), filing: prop(0.5, 1.3, 0.6),
  plant: prop(0.45, 1.1, 0.45), lamp: prop(0.35, 1.5, 0.35), whiteboard: prop(1.8, 1.1, 0.05, false), monitor: prop(0.55, 0.45, 0.2, false),
  espresso: prop(0.7, 0.5, 0.5), microwave: prop(0.5, 0.3, 0.4), fridge: prop(0.8, 1.9, 0.7), 'school-desk': prop(0.6, 0.7, 0.5),
  lockers: prop(1.8, 1.9, 0.45), 'pallet-rack': prop(2.7, 4.0, 1.0), pallet: prop(1.2, 1.1, 1.0), crate: prop(0.8, 0.8, 0.8),
  forklift: prop(1.3, 2.1, 2.6), conveyor: prop(4.0, 0.9, 0.8), 'exam-bed': prop(0.75, 0.85, 1.9), curtain: prop(1.8, 2.0, 0.05, false),
  'scanner-mri': prop(2.2, 2.1, 1.8), crac: prop(1.2, 2.0, 0.9), 'cable-tray': prop(2.0, 0.1, 0.3, false), tree: prop(1.6, 4.0, 1.6),
  bush: prop(0.9, 0.7, 0.9), fence: prop(2.0, 1.2, 0.1), bollard: prop(0.2, 0.9, 0.2), dumpster: prop(1.8, 1.3, 1.1),
  'street-lamp': prop(0.3, 4.5, 0.3), 'job-board': prop(1.8, 1.9, 0.15), workbench: prop(2.2, 0.9, 0.8), 'tool-chest': prop(0.9, 1.0, 0.5),
  rug: prop(2.0, 0.01, 1.4, false), 'box-stack': prop(0.7, 1.0, 0.7),
});

/** @typedef {{pos:[number,number,number], yaw:number, pitch:number}} Pose  Euler order 'YXZ', rotation.x = pitch */

export function distance(p, q) {
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

export function getMount(site, mountId) {
  return site.layout?.mounts?.find((m) => m.id === mountId) ?? null;
}

/** Pose of the centre of the device's front face. An unknown mount gives the origin. */
export function devicePose(site, device) {
  const mount = getMount(site, device.mount);
  if (!mount) return { pos: [0, 0, 0], yaw: 0, pitch: 0 };
  const model = getModel(device.model);
  const [, h, d] = model.size;
  const [x, y, z] = mount.pos;
  const yaw = mount.yaw ?? 0;
  const front = [Math.sin(yaw), Math.cos(yaw)];
  const at = (forward, up) => [x + front[0] * forward, y + up, z + front[1] * forward];
  switch (mount.kind) {
    case 'wall': return { pos: at(d, 0), yaw, pitch: 0 };
    case 'ceiling': return { pos: at(0, -d), yaw, pitch: Math.PI / 2 };
    case 'rack': return { pos: at(RACK_FACE, RACK.BASE + ((device.slot ?? 1) - 1) * RACK.U + ((model.u ?? 1) * RACK.U) / 2), yaw, pitch: 0 };
    default: return { pos: at(d / 2, h / 2), yaw, pitch: 0 };
  }
}

/** World position of a point in the face frame. `z` is local depth, negative into the body. */
export function panelToWorld(pose, x, y, z = 0) {
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const y1 = y * cp - z * sp;
  const z1 = y * sp + z * cp;
  return [pose.pos[0] + x * cy + z1 * sy, pose.pos[1] + y1, pose.pos[2] - x * sy + z1 * cy];
}

/** World position of a port. Hidden ports sit at the back of the body. Unknown ports give the face centre. */
export function portWorldPos(site, siteState, deviceId, portId) {
  const device = siteState.devices[deviceId];
  if (!device) return [0, 0, 0];
  const pose = devicePose(site, device);
  const port = getPort(device.model, portId);
  if (!port) return pose.pos;
  return panelToWorld(pose, port.x, port.y, port.hidden ? -getModel(device.model).size[2] : 0);
}

/** Tray run: up to the tray, along X, along Z, down, plus 10% slack. */
function trayRun(p, q, trayY) {
  const lengthM = Math.ceil((Math.abs(p[0] - q[0]) + Math.abs(p[2] - q[2]) + Math.abs(trayY - p[1]) + Math.abs(trayY - q[1])) * 1.1);
  return { lengthM, path: [p, [p[0], trayY, p[2]], [q[0], trayY, p[2]], [q[0], trayY, q[2]], q] };
}

/**
 * Cable length and route between two ports.
 * @returns {{ok:boolean, reason:null|'no-path', lengthM:number, paths:Array<Array<[number,number,number]>>}}
 */
export function cableRun(site, siteState, a, b) {
  const fail = { ok: false, reason: 'no-path', lengthM: 0, paths: [] };
  const mountA = getMount(site, siteState.devices[a.dev]?.mount);
  const mountB = getMount(site, siteState.devices[b.dev]?.mount);
  if (!mountA || !mountB) return fail;
  const p = portWorldPos(site, siteState, a.dev, a.port);
  const q = portWorldPos(site, siteState, b.dev, b.port);
  const trayY = site.layout.trayY ?? DEFAULT_TRAY_Y;
  if (mountA.zone === mountB.zone) {
    const straight = distance(p, q);
    const sameRack = mountA === mountB && mountA.kind === 'rack';
    if (sameRack || straight <= DIRECT_MAX_M) return { ok: true, reason: null, lengthM: Math.ceil(straight * 1.2 + 0.5), paths: [[p, q]] };
    const run = trayRun(p, q, trayY);
    return { ok: true, reason: null, lengthM: run.lengthM, paths: [run.path] };
  }
  const between = (site.layout.zoneRuns ?? []).find((r) => (r.a === mountA.zone && r.b === mountB.zone) || (r.a === mountB.zone && r.b === mountA.zone));
  const ductOf = (zoneId) => (site.layout.zones ?? []).find((z) => z.id === zoneId)?.duct ?? null;
  const ductA = ductOf(mountA.zone);
  const ductB = ductOf(mountB.zone);
  if (!between || !ductA || !ductB) return fail;
  const legA = trayRun(p, [...ductA], trayY);
  const legB = trayRun(q, [...ductB], trayY);
  return { ok: true, reason: null, lengthM: legA.lengthM + between.lengthM + legB.lengthM, paths: [legA.path, legB.path] };
}

const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Parameter t (0..1) along p->q where the 2D segments cross, or null. Points are [x, z]. */
export function crossingAt(p, q, a, b) {
  const d1 = orient(a, b, p);
  const d2 = orient(a, b, q);
  if ((d1 > 0) === (d2 > 0) || (orient(p, q, a) > 0) === (orient(p, q, b) > 0)) return null;
  return d1 / (d1 - d2);
}

/** Corners [x, z] of a prop's footprint after rotation and scale. */
export function propCorners(item) {
  const size = PROP_SIZES[item.type];
  if (!size) return [];
  const s = item.scale ?? 1;
  const c = Math.cos(item.yaw ?? 0);
  const n = Math.sin(item.yaw ?? 0);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const x = (i * size.w * s) / 2;
    const z = (j * size.d * s) / 2;
    return [item.pos[0] + x * c + z * n, item.pos[2] - x * n + z * c];
  });
}
