/** Builds small networks for tests without going through the game. */
import { analyze, defaultConfig, evaluate, getModel, normalizeConfig, trace } from '../../src/sim/index.js';

export function merge(base, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
  for (const [key, value] of Object.entries(patch)) out[key] = merge(out[key], value);
  return out;
}

/**
 * @param {Record<string, [string, object?, object?]>} devices  id -> [model, config patch, {pos, modules, zone, rack, slot, tags}]
 * @param {string[]} links  'a:port b:port [cable] [length]' or objects
 */
export function lab(devices, links = [], extra = {}) {
  const mounts = [];
  const site = {
    id: 'lab', name: 'Lab', budget: 1000, targetSpend: 500, fee: 100, publicDns: {}, requirements: [], ...extra.site,
    layout: { trayY: 2.6, zones: [{ id: 'z', name: 'Room', rect: [0, 0, 9, 9], duct: [0, 2, 0] }], zoneRuns: [], walls: [], props: [], rf: [], mounts, ...extra.layout },
  };
  const state = { siteId: 'lab', rev: 1, devices: {}, links: {}, inventory: {}, spent: 0, answers: {}, ...extra.state };
  Object.entries(devices).forEach(([id, [model, patch = {}, o = {}]], i) => {
    const mount = o.rack ?? `m-${id}`;
    if (!mounts.some((m) => m.id === mount)) {
      mounts.push({ id: mount, name: mount, kind: o.rack ? 'rack' : getModel(model).mounts.includes('desk') ? 'desk' : getModel(model).mounts[0], pos: o.pos ?? [i * 0.1, 1, 0], yaw: 0, zone: o.zone ?? 'z', units: 24 });
    }
    state.devices[id] = {
      id, model, mount, slot: o.slot ?? null, name: id, tags: o.tags ?? [], fixed: false, locked: false, removable: true,
      config: normalizeConfig(model, merge(defaultConfig(model, id), patch)), modules: o.modules ?? {},
    };
  });
  links.forEach((text, i) => {
    const [a, b, cable = 'cat6', lengthM = '5', fault = null] = text.split(' ');
    const end = (s) => ({ dev: s.split(':')[0], port: s.split(':')[1] });
    state.links[`l${i + 1}`] = { id: `l${i + 1}`, cable, a: end(a), b: end(b), lengthM: Number(lengthM), fault, fixed: false, removable: true };
  });
  const net = { site, state };
  net.analysis = analyze(site, state);
  net.ping = (from, to, opts) => trace(net.analysis, from, to, opts);
  net.codes = () => net.analysis.issues.map((x) => x.code);
  net.issue = (code) => net.analysis.issues.find((x) => x.code === code);
  /** Evaluates one requirement. */
  net.check = (type, params, more = {}) => evaluate({ ...site, requirements: [{ id: 'r', required: true, type, params }] }, { ...state, ...more }).results[0];
  return net;
}

export const ip = (address, prefix = 24, more = {}) => ({ ip: address, prefix, dhcp: false, ...more });
export const host = (address, gateway = null, prefix = 24, more = {}) => ({ l3: { eth0: ip(address, prefix) }, gateway, ...more });
export const access = (vlan, more = {}) => ({ mode: 'access', accessVlan: vlan, ...more });
export const trunk = (allowedVlans = 'all', more = {}) => ({ mode: 'trunk', allowedVlans, ...more });
export const vlans = (...ids) => [1, ...ids].map((id) => ({ id, name: `v${id}` }));
export const isp = (n = 0, more = {}) => ['isp-ont', { l3: { lan1: ip(`203.0.113.${n * 4 + 1}`, 30) }, isp: { clientIp: `203.0.113.${n * 4 + 2}`, dhcp: true, mbps: 500, ...more } }];
export const wan = (n = 0) => ip(`203.0.113.${n * 4 + 2}`, 30);
export const defaultVia = (via, distance = 1, id = 'route1') => ({ id, dst: '0.0.0.0', prefix: 0, via, distance });
export const pool = (network, more = {}) => {
  const base = network.split('.').slice(0, 3).join('.');
  return { id: `pool-${base}`, network, prefix: 24, start: `${base}.100`, end: `${base}.199`, gateway: `${base}.1`, dns: ['1.1.1.1'], leaseHours: 24, reservations: [], ...more };
};
export const rule = (id, action, more = {}) => ({ id, action, from: 'any', to: 'any', src: 'any', dst: 'any', service: 'any', log: false, ...more });
export const ssid = (name, more = {}) => ({ id: name, name, security: 'wpa2-psk', psk: 'long-enough-key', vlan: 1, bands: ['2.4', '5'], hidden: false, isolation: false, captivePortal: false, ...more });
export const joins = (name, psk = 'long-enough-key', more = {}) => ({ wifi: { ssid: name, psk, eap: false, ...more } });
