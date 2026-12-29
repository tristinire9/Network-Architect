import { describe, expect, it } from 'vitest';
import { analyze, trace } from '../../src/sim/index.js';
import { access, defaultVia, host, ip, isp, lab, pool, rule, trunk, vlans, wan } from './lab.js';

const nat = (outside = ['ge0']) => ({ enabled: true, outside, portForwards: [] });
/** ISP, router and one PC. */
const edge = (router = {}, pcCfg = host('10.0.1.5', '10.0.1.1')) => lab({
  isp: isp(), r: ['rt-branch', { l3: { ge0: wan(), ge1: ip('10.0.1.1') }, routes: [defaultVia('203.0.113.1')], nat: nat(), ...router }], pc: ['pc', pcCfg],
}, ['isp:lan1 r:ge0', 'r:ge1 pc:eth0']);

describe('rules 14 and 15: hosts', () => {
  const two = (a, b) => lab({ s: ['sw-u8'], a: ['pc', a], b: ['pc', b] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
  it('talks inside a subnet without a gateway', () => expect(two(host('10.0.0.1'), host('10.0.0.2')).ping('a', 'b').ok).toBe(true));
  it('needs a gateway to leave it', () => expect(two(host('10.0.0.1'), host('10.0.1.2')).ping('a', 'b').reason).toBe('no-gateway'));
  it('loses the reply when only the far end has the wrong mask', () => {
    const r = two(host('10.0.0.1', null, 16), host('10.0.1.2', null, 24)).ping('a', 'b');
    expect(r.reason).toBe('no-return');
    expect(r.message).toContain('b has no default gateway');
  });
  it('rejects a gateway outside the subnet', () => {
    const n = two(host('10.0.0.1', '10.0.5.1'), host('10.0.1.2'));
    expect(n.issue('gateway-outside-subnet').message).toContain('10.0.5.1');
    expect(n.ping('a', 'b').message).toContain('outside its own subnet');
  });
  it('finds address conflicts', () => {
    const n = lab({ s: ['sw-u8'], a: ['pc', host('10.0.0.1')], b: ['pc', host('10.0.0.2')], c: ['pc', host('10.0.0.2')] }, ['s:ge1 a:eth0', 's:ge2 b:eth0', 's:ge3 c:eth0']);
    expect(n.codes()).toContain('ip-conflict');
    expect(n.ping('a', 'b').reason).toBe('ip-conflict');
  });
  it('says when nothing is plugged in', () => expect(lab({ a: ['pc', host('10.0.0.1')], b: ['pc'] }).ping('a', 'b')).toMatchObject({ ok: false, reason: 'link-down' }));
});

describe('rule 16: DHCP', () => {
  const home = (extra = {}, links = []) => lab({ isp: isp(), r: ['rt-home'], a: ['pc'], b: ['pc'], ...extra }, ['isp:lan1 r:wan', 'r:lan1 a:eth0', 'r:lan2 b:eth0', ...links]);
  it('gives a home network addresses, a gateway and names', () => {
    const n = home();
    expect(n.analysis.devices.r.ifs.wan).toMatchObject({ ip: '203.0.113.2', source: 'dhcp' });
    expect(n.analysis.devices.a).toMatchObject({ gateway: '192.168.1.1', dns: ['192.168.1.1'] });
    expect(n.analysis.devices.a.ifs.eth0).toMatchObject({ ip: '192.168.1.100', prefix: 24, source: 'dhcp' });
    expect(n.ping('a', 'name:www.example.com', { service: 'https' })).toMatchObject({ ok: true, natted: true, mbps: 500 });
  });
  it('gives a lonely host a 169.254 address and explains why', () => {
    const n = lab({ s: ['sw-u8'], a: ['pc'] }, ['s:ge1 a:eth0']);
    expect(n.analysis.devices.a.ifs.eth0).toMatchObject({ source: 'apipa', prefix: 16 });
    expect(n.analysis.devices.a.ifs.eth0.ip).toMatch(/^169\.254\./);
    expect(n.codes()).toContain('apipa');
    expect(n.ping('a', 's').reason).toBe('no-ip');
  });
  it('never raises apipa for switch management', () => expect(lab({ s: ['sw-m24'], a: ['pc', host('10.0.0.1')] }, ['s:ge1 a:eth0']).codes()).not.toContain('apipa'));
  it('skips static addresses, honours reservations and runs out', () => {
    const small = pool('10.0.1.0', { start: '10.0.1.1', end: '10.0.1.4', reservations: [{ deviceId: 'd', ip: '10.0.1.2' }] });
    const n = lab({ r: ['rt-branch', { l3: { ge1: ip('10.0.1.1') }, dhcp: { enabled: true, pools: [small] } }], s: ['sw-u8'], a: ['pc'], b: ['pc'], c: ['pc'], d: ['pc'], z: ['pc', host('10.0.1.3')] },
      ['r:ge1 s:ge1', 's:ge2 a:eth0', 's:ge3 b:eth0', 's:ge4 c:eth0', 's:ge5 d:eth0', 's:ge6 z:eth0']);
    const held = Object.fromEntries(n.analysis.leases.map((l) => [l.deviceId, l.ip]));
    expect(held).toEqual({ a: '10.0.1.4', d: '10.0.1.2' });
    expect(n.codes().filter((c) => c === 'dhcp-exhausted')).toHaveLength(2);
  });
  it('flags a rogue server, and the nearest one wins', () => {
    const n = lab({ r: ['rt-branch', { l3: { ge1: ip('10.0.1.1') }, dhcp: { enabled: true, pools: [pool('10.0.1.0')] } }], s: ['sw-u8'], s2: ['sw-u8'], rogue: ['rt-home'], a: ['pc'] },
      ['r:ge1 s:ge1', 's:ge2 s2:ge1', 's2:ge2 rogue:lan1', 's2:ge3 a:eth0']);
    expect(n.codes()).toContain('rogue-dhcp');
    expect(n.analysis.leases.find((l) => l.deviceId === 'a').serverId).toBe('rogue');
  });
  const relay = (helper, serverPool = pool('10.0.10.0')) => lab({
    r: ['rt-branch', { l3: { 'ge0.10': ip('10.0.10.1', 24, { helper }), 'ge0.20': ip('10.0.20.1') } }], s: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge2: access(20), ge24: trunk([10, 20]) } }],
    srv: ['server-tower', host('10.0.20.5', '10.0.20.1', 24, { dhcp: { enabled: true, pools: [serverPool] } })], a: ['pc'],
  }, ['r:ge0 s:ge24', 's:ge1 a:eth0', 's:ge2 srv:eth0']);
  it('relays across VLANs only with a helper address', () => {
    expect(relay('10.0.20.5').analysis.devices.a.ifs.eth0.ip).toBe('10.0.10.100');
    expect(relay(null).analysis.devices.a.ifs.eth0.source).toBe('apipa');
    expect(relay('10.0.20.9').issue('apipa').message).toContain('cannot reach it');
    expect(relay('10.0.20.5', pool('10.0.99.0')).issue('apipa').message).toContain('no pool for the 10.0.10.0/24');
  });
  it('blames the pool for a gateway outside the subnet', () => {
    const n = lab({ r: ['rt-branch', { l3: { ge1: ip('10.0.1.1') }, dhcp: { enabled: true, pools: [pool('10.0.1.0', { gateway: '10.0.2.1' })] } }], a: ['pc'] }, ['r:ge1 a:eth0']);
    expect(n.issue('gateway-outside-subnet')).toMatchObject({ deviceId: 'r' });
  });
  it('gives out one address per ISP line', () => {
    const n = lab({ isp: isp(), s: ['sw-u8'], a: ['pc'], b: ['pc'] }, ['isp:lan1 s:ge1', 's:ge2 a:eth0', 's:ge3 b:eth0']);
    expect(n.analysis.devices.a.ifs.eth0.ip).toBe('203.0.113.2');
    expect(n.codes()).toContain('dhcp-exhausted');
  });
});

describe('rule 17: routing', () => {
  /** pc1 - r1 - r2 - pc2 */
  const chain = (r1, r2) => lab({
    r1: ['rt-branch', { l3: { ge0: ip('10.9.9.0', 31), ge1: ip('10.0.1.1') }, ...r1 }], r2: ['rt-branch', { l3: { ge0: ip('10.9.9.1', 31), ge1: ip('10.0.2.1') }, ...r2 }],
    a: ['pc', host('10.0.1.5', '10.0.1.1')], b: ['pc', host('10.0.2.5', '10.0.2.1')],
  }, ['r1:ge0 r2:ge0', 'r1:ge1 a:eth0', 'r2:ge1 b:eth0']);
  const to = (dst, via) => ({ routes: [{ id: 'x', dst, prefix: 24, via, distance: 1 }] });
  it('needs a route each way', () => {
    expect(chain(to('10.0.2.0', '10.9.9.1'), to('10.0.1.0', '10.9.9.0')).ping('a', 'b').ok).toBe(true);
    const oneWay = chain(to('10.0.2.0', '10.9.9.1'), {}).ping('a', 'b');
    expect(oneWay.reason).toBe('no-return');
    expect(oneWay.message).toContain('r2 has no route to 10.0.1.5');
    expect(chain({}, {}).ping('a', 'b')).toMatchObject({ reason: 'no-route', failAt: { deviceId: 'r1' } });
  });
  it('detects routing loops', () => {
    const all = (via) => ({ routes: [defaultVia(via)] });
    expect(chain(all('10.9.9.1'), all('10.9.9.0')).ping('a', 'ip:10.50.0.1').reason).toBe('ttl-expired');
  });
  it('prefers the longest prefix over a shorter distance', () => {
    const n = lab({
      r: ['rt-branch', { l3: { ge0: ip('10.0.0.1', 30), ge1: ip('10.0.0.5', 30), ge2: ip('10.0.1.1') }, routes: [{ id: 'a', dst: '10.8.0.0', prefix: 16, via: '10.0.0.2', distance: 1 }, { id: 'b', dst: '10.8.5.0', prefix: 24, via: '10.0.0.6', distance: 200 }] }],
      x: ['rt-branch', { l3: { ge0: ip('10.0.0.2', 30), lo0: ip('10.8.5.5', 32) } }], y: ['rt-branch', { l3: { ge0: ip('10.0.0.6', 30), lo0: ip('10.8.5.5', 32) } }], a: ['pc', host('10.0.1.5', '10.0.1.1')],
    }, ['r:ge0 x:ge0', 'r:ge1 y:ge0', 'r:ge2 a:eth0']);
    expect(n.ping('a', 'ip:10.8.5.5').hops.at(-1).deviceId).toBe('y');
  });
  it('fails over to a floating static route', () => {
    const n = lab({ i1: isp(0), i2: isp(1), r: ['rt-branch', { l3: { ge0: wan(0), ge1: wan(1), ge2: ip('10.0.1.1') }, nat: nat(['ge0', 'ge1']), routes: [defaultVia('203.0.113.1'), defaultVia('203.0.113.5', 10, 'route2')] }], a: ['pc', host('10.0.1.5', '10.0.1.1')] },
      ['i1:lan1 r:ge0', 'i2:lan1 r:ge1', 'r:ge2 a:eth0']);
    expect(n.analysis.routes.r.filter((x) => x.prefix === 0).map((x) => x.via)).toEqual(['203.0.113.1']);
    const lost = analyze(n.site, n.state, { down: { devices: ['i1'], links: [] } });
    expect(lost.routes.r.filter((x) => x.prefix === 0).map((x) => x.via)).toEqual(['203.0.113.5']);
    expect(trace(lost, 'a', 'internet').ok).toBe(true);
  });
  it('shares equal static routes by flow', () => {
    const via = (id, hop) => ({ id, dst: '10.8.0.0', prefix: 24, via: hop, distance: 1 });
    const n = lab({ r: ['rt-branch', { l3: { ge0: ip('10.0.0.1', 30), ge1: ip('10.0.0.5', 30), ge2: ip('10.0.1.1') }, routes: [via('a', '10.0.0.2'), via('b', '10.0.0.6')] }], x: ['rt-branch', { l3: { ge0: ip('10.0.0.2', 30), lo0: ip('10.8.0.1', 32) } }], y: ['rt-branch', { l3: { ge0: ip('10.0.0.6', 30), lo0: ip('10.8.0.1', 32) } }], a: ['pc', host('10.0.1.5', '10.0.1.1')] },
      ['r:ge0 x:ge0', 'r:ge1 y:ge0', 'r:ge2 a:eth0']);
    expect([0, 1, 2].map((flowIndex) => n.ping('a', 'ip:10.8.0.1', { flowIndex }).hops.at(-1).deviceId)).toEqual(['x', 'y', 'x']);
  });
  it('routes between VLANs on a layer 3 switch', () => {
    const n = lab({ s: ['sw-l3-24', { vlans: vlans(10, 20), l3: { vlan10: ip('10.0.10.1'), vlan20: ip('10.0.20.1') }, ports: { ge1: access(10), ge2: access(20) } }], a: ['pc', host('10.0.10.5', '10.0.10.1')], b: ['pc', host('10.0.20.5', '10.0.20.1')] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
    expect(n.ping('a', 'b')).toMatchObject({ ok: true, path: ['a', 's', 'b'] });
  });
  it('moves a VRRP address to the backup', () => {
    const leg = (n, priority) => ({ l3: { ge1: ip(`10.0.1.${n}`, 24, { vrrp: { group: 1, vip: '10.0.1.1', priority } }), lo0: ip('10.8.8.8', 32) } });
    const n = lab({ r1: ['rt-branch', leg(2, 200)], r2: ['rt-branch', leg(3, 100)], s: ['sw-u8'], a: ['pc', host('10.0.1.5', '10.0.1.1')] }, ['r1:ge1 s:ge1', 'r2:ge1 s:ge2', 's:ge3 a:eth0']);
    expect(n.analysis.devices.r1.ifs.ge1.vrrpMaster).toBe(true);
    expect(n.ping('a', 'ip:10.0.1.1').targetId).toBe('r1');
    const lost = analyze(n.site, n.state, { down: { devices: ['r1'], links: [] } });
    expect(trace(lost, 'a', 'ip:10.8.8.8')).toMatchObject({ ok: true, targetId: 'r2' });
  });
  it('reports overlapping subnets on one router', () => {
    expect(lab({ r: ['rt-branch', { l3: { ge0: ip('10.0.0.1', 16), ge1: ip('10.0.1.1') } }], a: ['pc'], b: ['pc'] }, ['r:ge0 a:eth0', 'r:ge1 b:eth0']).codes()).toContain('subnet-overlap');
  });
});

describe('rule 18: OSPF', () => {
  const area = (n = 0, more = {}) => ({ area: n, passive: false, cost: null, ...more });
  const trio = (change = {}) => lab({
    r1: ['rt-branch', { l3: { ge0: ip('10.9.0.1', 30), ge1: ip('10.9.0.5', 30), ge2: ip('10.0.1.1') }, ospf: { enabled: true, interfaces: { ge0: area(), ge1: area(), ge2: area(0, { passive: true }) } } }],
    r2: ['rt-branch', { l3: { ge0: ip('10.9.0.2', 30), ge1: ip('10.9.0.9', 30) }, ospf: { enabled: true, interfaces: { ge0: area(), ge1: area() } } }],
    r3: ['rt-branch', { l3: { ge0: ip('10.9.0.6', 30), ge1: ip('10.9.0.10', 30), ge2: ip('10.0.3.1') }, ospf: { enabled: true, interfaces: { ge0: area(), ge1: area(), ge2: area(0, { passive: true }) } }, ...change }],
    a: ['pc', host('10.0.1.5', '10.0.1.1')], b: ['pc', host('10.0.3.5', '10.0.3.1')],
  }, ['r1:ge0 r2:ge0', 'r1:ge1 r3:ge0', 'r2:ge1 r3:ge1', 'r1:ge2 a:eth0', 'r3:ge2 b:eth0']);
  it('learns networks, prefers the cheap path and reroutes', () => {
    const n = trio();
    expect(n.analysis.ospfNeighbors.r1).toHaveLength(2);
    expect(n.analysis.routes.r1.find((r) => r.dst === '10.0.3.0')).toMatchObject({ proto: 'ospf', distance: 110, metric: 200, via: '10.9.0.6' });
    const lost = analyze(n.site, n.state, { down: { links: ['l2'], devices: [] } });
    expect(trace(lost, 'a', 'b')).toMatchObject({ ok: true, path: ['a', 'r1', 'r2', 'r3', 'b'] });
  });
  it('needs matching areas and active interfaces', () => {
    const only = (interfaces) => trio({ ospf: { enabled: true, interfaces } });
    expect(only({ ge0: area(1), ge1: area(1), ge2: area(1) }).ping('a', 'b').ok).toBe(false);
    expect(only({ ge0: area(0, { passive: true }), ge1: area(0, { passive: true }), ge2: area() }).analysis.ospfNeighbors.r3).toBeUndefined();
  });
  it('spreads a default route when told to', () => {
    const n = lab({ isp: isp(), r1: ['rt-branch', { l3: { ge0: wan(), ge1: ip('10.9.0.1', 30) }, nat: nat(), routes: [defaultVia('203.0.113.1')], ospf: { enabled: true, originateDefault: true, interfaces: { ge1: area() } } }], r2: ['rt-branch', { l3: { ge1: ip('10.9.0.2', 30), ge2: ip('10.0.1.1') }, ospf: { enabled: true, interfaces: { ge1: area(), ge2: area() } } }], a: ['pc', host('10.0.1.5', '10.0.1.1')] },
      ['isp:lan1 r1:ge0', 'r1:ge1 r2:ge1', 'r2:ge2 a:eth0']);
    expect(n.ping('a', 'internet').ok).toBe(true);
  });
  it('uses equal paths side by side', () => {
    const leaf = (n) => ['sw-leaf', { ports: { xe1: access(1), qe1: { mode: 'routed' }, qe2: { mode: 'routed' } }, l3: { vlan1: ip(`10.0.${n}.1`), qe1: ip(`10.9.1.${n * 2}`, 31), qe2: ip(`10.9.2.${n * 2}`, 31) }, ospf: { enabled: true, interfaces: { vlan1: area(0, { passive: true }), qe1: area(), qe2: area() } } }];
    const spine = (n) => ['sw-spine', { ports: { qe1: { mode: 'routed' }, qe2: { mode: 'routed' } }, l3: { qe1: ip(`10.9.${n}.3`, 31), qe2: ip(`10.9.${n}.5`, 31) }, ospf: { enabled: true, interfaces: { qe1: area(), qe2: area() } } }];
    const srv = (n) => ['server-rack', { l3: { eth0: null, xe0: ip(`10.0.${n}.9`) }, gateway: `10.0.${n}.1` }];
    const net = lab({ l1: leaf(1), l2: leaf(2), s1: spine(1), s2: spine(2), a: srv(1), b: srv(2) }, ['l1:qe1 s1:qe1 dac-100g 3', 'l2:qe1 s1:qe2 dac-100g 3', 'l1:qe2 s2:qe1 dac-100g 3', 'l2:qe2 s2:qe2 dac-100g 3', 'l1:xe1 a:xe0 dac-10g 2', 'l2:xe1 b:xe0 dac-10g 2']);
    expect(net.analysis.routes.l1.filter((r) => r.dst === '10.0.2.0')).toHaveLength(2);
    expect([0, 1].map((flowIndex) => net.ping('a', 'b', { flowIndex }).path[2])).toEqual(['s1', 's2']);
    expect(net.ping('a', 'b').mbps).toBe(10000);
    expect(net.check('resilient', { from: 'dev:a', to: 'dev:b', fail: ['link'] })).toMatchObject({ pass: true });
    expect(net.check('resilient', { from: 'dev:a', to: 'dev:b', fail: ['device'] })).toMatchObject({ pass: false });
    expect(net.check('resilient', { from: 'dev:a', to: 'dev:b', fail: ['device'], exclude: ['dev:l1', 'dev:l2'] })).toMatchObject({ pass: true });
  });
});

describe('rule 19: traffic rules', () => {
  const fw = (rules, model = 'fw-small', more = {}) => lab({ f: [model, { l3: { ge1: ip('10.0.1.1'), ge2: ip('10.0.2.1') }, rules, ...more }], a: ['pc', host('10.0.1.5', '10.0.1.1')], b: ['server-tower', host('10.0.2.5', '10.0.2.1', 24, { services: ['https', 'sql', 'ssh'] })] }, ['f:ge1 a:eth0', 'f:ge2 b:eth0']);
  it('denies by default on a firewall and allows by default on a router', () => {
    expect(fw([]).ping('a', 'b').message).toContain('default action is deny');
    expect(fw([], 'rt-branch').ping('a', 'b').ok).toBe(true);
  });
  it('allows one service one way, with replies', () => {
    const n = fw([rule('r', 'allow', { from: 'ge1', to: 'ge2', src: '10.0.1.0/24', dst: '10.0.2.5/32', service: 'https' })]);
    expect(n.ping('a', 'b', { service: 'https' }).ok).toBe(true);
    expect(n.ping('a', 'b', { service: 'sql' }).reason).toBe('blocked');
    expect(n.ping('b', 'a').reason).toBe('blocked');
  });
  it('stops at the first match', () => {
    const n = fw([rule('1', 'allow'), rule('2', 'deny', { service: 'sql' })]);
    expect(n.ping('a', 'b', { service: 'sql' }).ok).toBe(true);
    expect(fw([rule('2', 'deny', { service: 'sql' }), rule('1', 'allow')]).ping('a', 'b', { service: 'sql' }).message).toContain('rule 1 denies');
  });
  it('does not filter traffic to the device itself', () => expect(fw([]).ping('a', 'f', { service: 'ssh' }).ok).toBe(true));
});

describe('rules 20 and 21: NAT and the internet', () => {
  it('needs translation to leave', () => {
    expect(edge().ping('pc', 'internet')).toMatchObject({ ok: true, natted: true });
    const none = edge({ nat: { enabled: false, outside: [], portForwards: [] } }).ping('pc', 'internet');
    expect(none.reason).toBe('private-source');
    expect(none.message).toContain('Turn on NAT on r');
    expect(edge({ nat: nat(['ge1']) }).ping('pc', 'internet').reason).toBe('private-source');
  });
  it('has no internet route to private or unknown addresses', () => {
    expect(edge().ping('pc', 'ip:10.77.0.1').reason).toBe('no-route');
    expect(edge().ping('pc', 'ip:9.9.9.9').reason).toBe('no-route');
  });
  it('hides inside hosts, and forwards one port when told to', () => {
    expect(edge().ping('internet', 'pc').reason).toBe('no-route');
    const forward = { ...nat(), portForwards: [{ id: 'f', proto: 'tcp', outsidePort: 443, insideIp: '10.0.1.5', insidePort: 443 }] };
    const n = edge({ nat: forward }, host('10.0.1.5', '10.0.1.1', 24, { services: ['https'] }));
    expect(n.ping('internet', 'ip:203.0.113.2', { service: 'https' })).toMatchObject({ ok: true, targetId: 'pc' });
    expect(n.ping('internet', 'ip:203.0.113.2', { service: 'http' }).targetId).toBe('r');
    expect(edge({ nat: forward }, host('10.0.1.5', null, 24, { services: ['https'] })).ping('internet', 'ip:203.0.113.2', { service: 'https' }).reason).toBe('no-return');
  });
  it('works through two layers of NAT', () => {
    const n = lab({ isp: isp(), r: ['rt-branch', { l3: { ge0: wan(), ge1: ip('10.0.1.1') }, routes: [defaultVia('203.0.113.1')], nat: nat(), dhcp: { enabled: true, pools: [pool('10.0.1.0')] } }], h: ['rt-home'], pc: ['pc'] }, ['isp:lan1 r:ge0', 'r:ge1 h:wan', 'h:lan1 pc:eth0']);
    expect(n.ping('pc', 'name:www.example.com', { service: 'https' }).ok).toBe(true);
  });
  it('caps the line at the speed paid for', () => expect(edge().ping('pc', 'internet').mbps).toBe(500));
});

describe('rule 22: VPN', () => {
  const site = (n, t, more = {}) => ['rt-branch', { l3: { ge0: wan(n), ge1: ip(`10.${n + 1}.0.1`), tun1: ip(`172.16.0.${n + 1}`, 30) }, nat: nat(), routes: [defaultVia(`203.0.113.${n * 4 + 1}`), { id: 'v', dst: `10.${2 - n}.0.0`, prefix: 24, via: 'tun1', distance: 1 }], tunnels: [{ id: 'tun1', localIf: 'ge0', remoteIp: `203.0.113.${(1 - n) * 4 + 2}`, psk: 'secret', ike: 'ikev2', encryption: 'aes256', ...t }], ...more }];
  const net = (t = {}, more) => lab({ i1: isp(0), i2: isp(1), r1: site(0, {}), r2: site(1, t, more), a: ['pc', host('10.1.0.5', '10.1.0.1')], b: ['pc', host('10.2.0.5', '10.2.0.1')] }, ['i1:lan1 r1:ge0', 'i2:lan1 r2:ge0', 'r1:ge1 a:eth0', 'r2:ge1 b:eth0']);
  it('carries private traffic untranslated', () => {
    const r = net().ping('a', 'b');
    expect(r).toMatchObject({ ok: true, viaTunnel: true, natted: false, mbps: 400 });
    expect(r.hops.map((h) => h.deviceId)).toEqual(['a', 'r1', 'r2', 'b']);
    expect(net().ping('a', 'internet').viaTunnel).toBe(false);
  });
  it.each([['pre-shared keys', { psk: 'other' }], ['ikev1', { ike: 'ikev1' }], ['aes128', { encryption: 'aes128' }], ['points at', { remoteIp: '203.0.113.9' }]])('names the difference: %s', (word, t) => {
    const n = net(t);
    expect(n.analysis.tunnels['r1:tun1'].up).toBe(false);
    expect(n.issue('tunnel-mismatch').message).toContain(word);
    expect(n.ping('a', 'b').reason).toBe('tunnel-down');
  });
  it('needs tunnel addresses in one subnet', () => expect(net({}, { l3: { ge0: wan(1), ge1: ip('10.2.0.1'), tun1: ip('172.16.9.1', 30) } }).issue('tunnel-mismatch').message).toContain('not in one subnet'));
  it('loses replies without a route back', () => expect(net({}, { routes: [defaultVia('203.0.113.5')] }).ping('a', 'b').reason).toBe('no-return'));
});

describe('rules 23 to 25: services, names and measurements', () => {
  const lan = (dns = {}, records = []) => lab({ s: ['sw-u8'], srv: ['server-tower', host('10.0.0.5', null, 24, { dns: { enabled: true, forwarder: null, records, ...dns } })], a: ['pc', host('10.0.0.1', null, 24, { dnsServers: ['10.0.0.5'] })] }, ['s:ge1 srv:eth0', 's:ge2 a:eth0']);
  const rec = (id, name, type, value) => ({ id, name, type, value });
  it('answers only the services a device runs', () => {
    expect(lan().ping('a', 'srv', { service: 'smb' }).ok).toBe(true);
    expect(lan().ping('a', 'srv', { service: 'dns' }).ok).toBe(true);
    expect(lan().ping('a', 'srv', { service: 'https' }).reason).toBe('service-closed');
  });
  it('resolves A and CNAME records, and stops at a CNAME loop', () => {
    const records = [rec('1', 'files.lab', 'CNAME', 'srv.lab'), rec('2', 'srv.lab', 'A', '10.0.0.5'), rec('3', 'x.lab', 'CNAME', 'y.lab'), rec('4', 'y.lab', 'CNAME', 'x.lab')];
    expect(lan({}, records).ping('a', 'name:FILES.lab').ok).toBe(true);
    expect(lan({}, records).ping('a', 'name:x.lab').reason).toBe('unknown-host');
    expect(lan({}, records).ping('a', 'name:nope.lab').reason).toBe('unknown-host');
  });
  it('fails when the server is dead or its forwarder is out of reach', () => {
    expect(lan({ enabled: false }).ping('a', 'name:files.lab').reason).toBe('dns-fail');
    expect(lan({ forwarder: '1.1.1.1' }).ping('a', 'name:www.example.com').message).toContain('forwarder');
  });
  it('tries the second DNS server when the first is dead', () => {
    const n = edge({}, host('10.0.1.5', '10.0.1.1', 24, { dnsServers: ['10.0.1.99', '8.8.8.8'] }));
    expect(n.ping('pc', 'name:www.example.com', { service: 'https' }).ok).toBe(true);
  });
  it('knows names published by the site', () => {
    const n = lab({ isp: isp(), a: ['pc'] }, ['isp:lan1 a:eth0'], { site: { publicDns: { 'pay.lab.example': '198.51.100.44' } } });
    expect(n.ping('a', 'name:pay.lab.example', { service: 'https' }).ok).toBe(true);
  });
  it('reports the smallest MTU and mixed LANs', () => {
    const big = (sw) => lab({ s: ['sw-m24', { mtu: sw }], a: ['pc', { ...host('10.0.0.1'), mtu: 9000 }], b: ['pc', { ...host('10.0.0.2'), mtu: 9000 }] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
    expect(big(9000).ping('a', 'b').mtu).toBe(9000);
    expect(big(9000).codes()).not.toContain('mtu-mismatch');
    expect(big(1500).ping('a', 'b').mtu).toBe(1500);
    expect(big(1500).codes()).toContain('mtu-mismatch');
  });
  it('accepts a jumbo switch among standard hosts', () => {
    expect(lab({ s: ['sw-m24', { mtu: 9000 }], a: ['pc', host('10.0.0.1')], b: ['pc', host('10.0.0.2')] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']).codes()).not.toContain('mtu-mismatch');
  });
});
