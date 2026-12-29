import { describe, expect, it } from 'vitest';
import * as sim from '../../src/sim/index.js';
import { access, ip, lab, trunk } from './lab.js';

/** Small seeded generator, so failures repeat. */
function dice(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}

const JUNK = [null, undefined, '', 'x', -1, 0, 99999, {}, [], true, '10.0.0.1', '300.1.1.1', 'any'];

/** Replaces random leaves of a config with nonsense. */
function scramble(value, d) {
  if (d.chance(0.04)) return d.pick(JUNK);
  if (Array.isArray(value)) return value.map((v) => scramble(v, d));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scramble(v, d)]));
  return value;
}

function randomNet(seed) {
  const d = dice(seed);
  const addr = () => `10.0.${d.pick([0, 0, 1, 2])}.${1 + Math.floor(d.next() * 6)}`;
  const models = Object.keys(sim.MODELS);
  const devices = {};
  for (let i = 0; i < 14; i += 1) {
    const model = d.pick(models);
    const def = sim.getModel(model);
    const config = sim.defaultConfig(model, `d${i}`);
    if (config.l3) {
      for (const p of sim.getPorts(model)) if (d.chance(0.4)) config.l3[p.id] = ip(addr(), d.pick([24, 24, 16, 30, 31]), { dhcp: d.chance(0.3) });
      if (def.caps.includes('vpn')) config.l3.tun1 = ip(addr(), 30);
    }
    for (const id of Object.keys(config.ports)) config.ports[id] = { ...config.ports[id], ...d.pick([{}, {}, access(2), trunk([2]), { speed: 100, duplex: 'full' }, { lag: 1 }, { bpduGuard: true }, { mode: 'routed' }]) };
    if (config.vlans) config.vlans.push({ id: 2, name: 'two' });
    if ('gateway' in config) config.gateway = addr();
    if (config.dnsServers) config.dnsServers = [addr(), '1.1.1.1'];
    if (config.routes) config.routes = [{ id: 'a', dst: '0.0.0.0', prefix: 0, via: d.pick([addr(), 'tun1']), distance: 1 }];
    if (config.nat) config.nat = { enabled: true, outside: [sim.getPorts(model)[0].id], portForwards: [{ id: 'f', proto: 'tcp', outsidePort: 443, insideIp: addr(), insidePort: 443 }] };
    if (config.dhcp) config.dhcp = { enabled: d.chance(0.6), pools: [{ id: 'p', network: '10.0.0.0', prefix: 24, start: '10.0.0.2', end: '10.0.0.5', gateway: addr(), dns: [addr()], leaseHours: 1, reservations: [] }] };
    if (config.dns) config.dns = { enabled: true, forwarder: addr(), records: [{ id: 'r', name: 'a.b', type: 'CNAME', value: 'a.b' }] };
    if (config.ospf) config.ospf = { enabled: true, routerId: '', originateDefault: true, interfaces: Object.fromEntries(Object.keys(config.l3).map((k) => [k, { area: 0, passive: false, cost: null }])) };
    if (config.tunnels) config.tunnels = [{ id: 'tun1', localIf: sim.getPorts(model)[0].id, remoteIp: addr(), psk: 'k', ike: 'ikev2', encryption: 'aes256' }];
    if (config.ssids) config.ssids = [{ id: 's', name: 'N', security: d.pick(sim.WIFI_SECURITY), psk: 'long-enough', vlan: d.pick([1, 2]), bands: ['2.4', '5'], hidden: false, isolation: d.chance(0.5), captivePortal: false }];
    if (config.radius) config.radius = { serverIp: addr(), secret: 's' };
    if (config.radiusServer) config.radiusServer = { enabled: true, secret: 's' };
    if (config.wifi) config.wifi = { ssid: 'N', psk: 'long-enough', eap: true };
    if (config.isp) config.isp = { clientIp: addr(), dhcp: true, mbps: 100 };
    const modules = Object.fromEntries(sim.getPorts(model).filter((p) => p.media.startsWith('sfp') && d.chance(0.7)).map((p) => [p.id, d.pick(Object.keys(sim.MODULE_DEFS))]));
    devices[`d${i}`] = [model, d.chance(0.5) ? scramble(config, d) : config, { modules, pos: [d.next() * 20, 1, d.next() * 20], ...(def.mounts.includes('rack') && d.chance(0.5) ? { rack: 'r', slot: i + 1 } : {}) }];
  }
  const free = Object.entries(devices).flatMap(([id, [model]]) => sim.getPorts(model).slice(0, 8).map((p) => `${id}:${p.id}`));
  const links = [];
  for (let i = 0; i < 24 && free.length > 1; i += 1) {
    const take = () => free.splice(Math.floor(d.next() * free.length), 1)[0];
    links.push([take(), take(), d.pick([...sim.CABLES, 'cat6', 'cat6', 'cat6']), Math.ceil(d.next() * 120), ...(d.chance(0.1) ? [d.pick(sim.LINK_FAULTS)] : [])].join(' '));
  }
  return { devices, links };
}

const everything = [
  ['reach', { from: 'kind:endpoint', to: 'internet' }], ['isolate', { from: 'kind:endpoint', to: 'kind:server' }], ['publish', { server: 'kind:server', service: 'https' }],
  ['throughput', { from: 'kind:endpoint', to: 'kind:server', minMbps: 10 }], ['load', { flows: [{ from: 'kind:endpoint', to: 'kind:server', mbps: 10 }] }], ['wifi', { clients: 'kind:endpoint' }], ['poe', { devices: 'kind:ap' }],
  ['addressing', { devices: 'kind:endpoint', within: '10.0.0.0/8' }], ['separate', { groups: ['kind:endpoint', 'kind:server'] }], ['resilient', { from: 'kind:endpoint', to: 'kind:endpoint', fail: ['link', 'device'] }], ['ups', { devices: 'kind:switch' }],
  ['dns', { from: 'kind:endpoint', name: 'a.b', expect: 'dev:ghost' }], ['harden', { devices: ['kind:switch', 'kind:router', 'kind:ap'], checks: ['strong-password', 'unused-ports-off', 'edge-protected', 'wifi-strong', 'snmp-safe', 'no-cleartext', 'ssh-or-https'] }],
  ['monitored', { devices: 'kind:switch', collector: 'kind:server', methods: ['snmp', 'syslog', 'ntp'] }], ['mtu', { from: 'kind:endpoint', to: 'kind:server', min: 9000 }], ['tunnel', { from: 'kind:endpoint', to: 'kind:server' }], ['clean', { codes: ['l2-storm'] }],
  ['diagnosis', { answer: 'x' }], ['removed', { devices: ['d1'] }],
].map(([type, params]) => ({ id: type, required: true, type, params }));

describe('random networks', () => {
  it('never throw, always explain themselves, and give the same answer twice', () => {
    let reached = 0;
    for (let seed = 1; seed <= 150; seed += 1) {
      const { devices, links } = randomNet(seed);
      const net = lab(devices, links, { site: { requirements: everything } });
      const before = JSON.stringify(net.state);
      const report = sim.evaluate(net.site, net.state);
      for (const r of report.results) expect(r.detail, `${seed} ${r.id}`).toBeTruthy();
      for (const i of report.issues) {
        expect(sim.ISSUES[i.code], i.code).toBeTruthy();
        expect(i.message, i.code).not.toMatch(/undefined|null|NaN|\[object/);
      }
      const ids = Object.keys(devices);
      for (const a of ids) for (const b of [...ids, 'internet', 'name:www.example.com', 'ip:1.1.1.1', 'ip:bad', 'ghost']) {
        const t = sim.trace(net.analysis, a, b, { service: 'https', flowIndex: seed });
        expect(sim.TRACE_REASONS).toContain(t.reason);
        expect(t.message, `${seed} ${a} ${b}`).not.toMatch(/undefined|null|NaN/);
        if (t.ok) reached += 1;
      }
      for (const l of Object.values(net.analysis.links)) expect(sim.LINK_REASONS).toContain(l.reason);
      for (const id of ids) for (const c of sim.commandsFor(net.analysis, id)) sim.runCommand(net.analysis, id, `${c.name} 10.0.0.1`);
      sim.wifiAt(net.analysis, [1, 1, 1]);
      for (const id of ids) sim.validateConfig(devices[id][0], devices[id][1]);
      expect(JSON.stringify(sim.analyze(net.site, net.state))).toBe(JSON.stringify(net.analysis));
      expect(JSON.stringify(net.state)).toBe(before);
    }
    expect(reached).toBeGreaterThan(20);
  }, 60000);
});
