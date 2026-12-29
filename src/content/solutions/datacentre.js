import { addr, fit, place, plug, pool, route, rule, safeMgmt, set, shutUnused } from '../kit.js';

const letters = ['a', 'b', 'c'];
const routed = (cost = null) => ({ area: 0, passive: false, cost });
const passive = { area: 0, passive: true, cost: null };
const port = { mode: 'routed' };
const MTU = 9000;

/** Leaf i (0..2) links to spine s (0..1) on 10.90.255.x/30. */
const linkNet = (i, s) => 10 * (s + 1) + i;
export const spineIp = (i, s) => `10.90.${200 + linkNet(i, s)}.1`;
export const leafIp = (i, s) => `10.90.${200 + linkNet(i, s)}.2`;

export const leafConfig = (i, spines = 2) => {
  const n = i + 1;
  const ups = Array.from({ length: spines }, (_, s) => s);
  const edgeLink = i === 0;
  return set(`leaf-${letters[i]}`, {
    mtu: MTU, vlans: [{ id: 1, name: 'default' }, { id: 10, name: 'servers' }],
    ports: { xe1: { mode: 'access', accessVlan: 10, portfast: true }, xe2: { mode: 'access', accessVlan: 10, portfast: true }, ...Object.fromEntries(ups.map((s) => [`qe${s + 1}`, port])), ...(edgeLink ? { xe24: port } : {}) },
    l3: { vlan10: addr(`10.90.${n}.1`), ...Object.fromEntries(ups.map((s) => [`qe${s + 1}`, addr(leafIp(i, s), 30)])), ...(edgeLink ? { xe24: addr('10.90.250.2', 30) } : {}) },
    ospf: { enabled: true, routerId: `10.90.255.${n}`, originateDefault: false, interfaces: { vlan10: passive, ...Object.fromEntries(ups.map((s) => [`qe${s + 1}`, routed()])), ...(edgeLink ? { xe24: routed() } : {}) } },
    dhcp: { enabled: true, pools: [pool('pool1', `10.90.${n}.0`, 24, `10.90.${n}.10`, `10.90.${n}.99`, `10.90.${n}.1`, '1.1.1.1')] },
    mgmt: safeMgmt(`northline-leaf-${letters[i]}-77`),
  });
};
export const spineConfig = (s) => set(`spine-${s + 1}`, {
  mtu: MTU, ports: Object.fromEntries(letters.map((_, i) => [`qe${i + 1}`, port])),
  l3: Object.fromEntries(letters.map((_, i) => [`qe${i + 1}`, addr(spineIp(i, s), 30)])),
  ospf: { enabled: true, routerId: `10.90.255.${11 + s}`, originateDefault: false, interfaces: Object.fromEntries(letters.map((_, i) => [`qe${i + 1}`, routed()])) },
  mgmt: safeMgmt(`northline-spine-${s + 1}-88`),
});
export const edgeSteps = [
  place('fw1', 'fw-large', 'rack-d', 17), fit('fw1', 'xe1', 'sfp-10g-lr'), plug('isp:xe1', 'fw1:xe1', 'smf-os2'), plug('fw1:xe2', 'leaf-a:xe24', 'dac-10g'), plug('mgmt-pc:eth0', 'fw1:ge1'),
  set('fw1', {
    mtu: MTU, l3: { xe1: addr('203.0.113.66', 30), xe2: addr('10.90.250.1', 30), ge1: addr('10.90.99.1') },
    routes: [route('route1', '0.0.0.0', 0, '203.0.113.65')], nat: { enabled: true, outside: ['xe1'] },
    ospf: { enabled: true, routerId: '10.90.255.99', originateDefault: true, interfaces: { xe2: routed(), ge1: passive } },
    dhcp: { enabled: true, pools: [pool('pool1', '10.90.99.0', 24, '10.90.99.10', '10.90.99.20', '10.90.99.1', '10.90.99.1')] },
    rules: [rule('rule1', 'allow', 'xe2', 'xe1', '10.90.0.0/16', 'any', 'any'), rule('rule2', 'allow', 'ge1', 'any', 'any', 'any', 'any')],
    mgmt: safeMgmt('northline-edge-999'), ports: shutUnused(4, ['ge1']),
  }),
  set('mgmt-pc', { mtu: MTU }),
];
export const serverCables = letters.flatMap((k) => [1, 2].map((n) => plug(`srv-${k}${n}:xe0`, `leaf-${k}:xe${n}`, 'dac-10g')));
export const jumbo = letters.flatMap((k) => [1, 2].map((n) => set(`srv-${k}${n}`, { mtu: MTU })));
export const batteries = ['a', 'b', 'c', 'd'].map((k) => place(`ups-${k}`, 'ups-1500', `rack-${k}`, 1));
export const fabric = (spineModel = 'sw-spine', spines = 2) => {
  const all = Array.from({ length: spines }, (_, s) => s);
  return [
    ...letters.map((k) => place(`leaf-${k}`, 'sw-leaf', `rack-${k}`, 16)), ...all.map((s) => place(`spine-${s + 1}`, spineModel, 'rack-d', 12 + 2 * s)),
    ...letters.flatMap((k, i) => all.map((s) => plug(`leaf-${k}:qe${s + 1}`, `spine-${s + 1}:qe${i + 1}`, 'dac-100g'))),
    ...letters.map((_, i) => leafConfig(i, spines)), ...all.map(spineConfig),
  ];
};
export const datacentreSolution = {
  siteId: 'datacentre', design: 'Two spines, three leaves, 100 Gbps routed links with OSPF and ECMP, firewall on leaf A',
  steps: [...fabric(), ...serverCables, ...edgeSteps, ...jumbo, ...batteries],
};
