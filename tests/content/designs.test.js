import { describe, expect, it } from 'vitest';
import { SOLUTIONS, getSite } from '../../src/content/index.js';
import { access, addr, answer, fit, place, plug, pool, route, rule, safeMgmt, set, ssid, trunk } from '../../src/content/kit.js';
import { routerConfig } from '../../src/content/solutions/cafe.js';
import * as off from '../../src/content/solutions/office.js';
import * as sch from '../../src/content/solutions/school.js';
import * as wh from '../../src/content/solutions/warehouse.js';
import * as lib from '../../src/content/solutions/library.js';
import * as cli from '../../src/content/solutions/clinic.js';
import * as br from '../../src/content/solutions/branches.js';
import * as dc from '../../src/content/solutions/datacentre.js';
import { detail, failed, play } from './helpers.js';

const base = (id) => SOLUTIONS[id].steps;
const codes = (r) => new Set(r.issues.map((i) => i.code));
/** Plays, insists the build itself went in cleanly, and returns the report. */
const run = (id, steps) => { const { errors, report } = play(id, steps); expect(errors).toEqual([]); return report; };
/** Replaces the steps that `match` picks out. */
const swap = (steps, match, ...by) => { const i = steps.findIndex(match); expect(i).toBeGreaterThanOrEqual(0); return [...steps.slice(0, i), ...by, ...steps.slice(i + 1)].filter((s, j) => j < i || by.includes(s) || !match(s)); };
const conf = (dev) => (s) => s.op === 'config' && s.dev === dev;
const placed = (id) => (s) => s.op === 'place' && s.id === id;
const between = (a, b) => (s) => s.op === 'connect' && [s.a, s.b].some((e) => e === a) && [s.a, s.b].some((e) => e === b);
const requiredOk = (r) => { expect(failed(r).filter((id) => getSite(r.siteId).requirements.find((q) => q.id === id).required).map((id) => detail(r, id))).toEqual([]); expect(r.passed).toBe(true); };

describe('wrong designs fail for the right reason', () => {
  it('home: a router in the cupboard leaves the bedroom weak', () => {
    const r = run('home', swap(base('home'), placed('r1'), place('r1', 'rt-home', 'shelf-cupboard')));
    expect(failed(r)).toContain('bedroom');
    expect(r.stars).toBeLessThan(3);
  });
  it('home: the ONT in a LAN port gives no internet', () => {
    const r = run('home', swap(base('home'), between('ont:lan1', 'r1:wan'), plug('ont:lan1', 'r1:lan4')));
    expect(failed(r)).toContain('net');
  });
  it('home: factory settings are not good enough', () => {
    const r = run('home', base('home').filter((s) => !conf('r1')(s)));
    expect(failed(r)).toEqual(expect.arrayContaining(['wifi', 'secure']));
  });

  it('cafe: one flat home router gets everyone online, tills included', () => {
    const r = run('cafe', [
      place('r1', 'rt-home', 'counter-spare'), plug('ont:lan1', 'r1:wan'), plug('till-1:eth0', 'r1:lan1'), plug('till-2:eth0', 'r1:lan2'), plug('office-pc:eth0', 'r1:lan3'), plug('printer:eth0', 'r1:lan4'),
      set('r1', { ssids: [ssid('ssid1', 'Copper Kettle Staff', 1, 'beans-and-ledgers-9'), ssid('ssid2', 'Copper Kettle Guest', 1, 'flat-white-2-go')], mgmt: safeMgmt('kettle-counter-12') }),
    ]);
    expect(failed(r)).not.toContain('payments');
    expect(failed(r)).toEqual(expect.arrayContaining(['guest-wall', 'guest-subnet']));
    expect(detail(r, 'guest-wall')).toMatch(/Till 1/);
  });
  it('cafe: VLANs without a rule still let guests through the router', () => {
    const r = run('cafe', [...base('cafe'), set('r1', { rules: [] })]);
    expect(failed(r)).toEqual(['guest-wall']);
  });

  it('office: a router link left as an access port cuts everyone off', () => {
    const r = run('office', [...base('office'), set('sw1', { ports: { ge24: access(1) } })]);
    expect(failed(r)).toEqual(expect.arrayContaining(['dhcp', 'internet', 'files']));
    expect(codes(r)).toContain('apipa');
  });
  it('office: a pool with the wrong gateway', () => {
    const wrong = off.pools.map((p) => (p.id === 'pool2' ? { ...p, gateway: '10.20.0.1' } : p));
    const r = run('office', [...base('office'), set('r1', { dhcp: { pools: wrong } })]);
    expect(failed(r)).toContain('internet');
    expect(codes(r)).toContain('gateway-outside-subnet');
    expect(detail(r, 'internet')).toMatch(/Finance/);
  });
  it('office: four equal /26 subnets leave sales short', () => {
    const r = run('office', [...base('office'), set('r1', { l3: { 'ge1.10': addr('10.20.0.1', 26) }, dhcp: { pools: [pool('pool1', '10.20.0.0', 26, '10.20.0.10', '10.20.0.60', '10.20.0.1', '10.20.0.1'), ...off.pools.slice(1)] } })]);
    expect(failed(r)).toEqual(['size-sales']);
  });

  it('school: a 120 W switch runs out with pro access points', () => {
    const r = run('school', schoolSmallFar('ap-pro'));
    expect(failed(r)).toContain('power');
    expect(codes(r)).toContain('poe-exceeded');
  });
  it('school: a second uplink between unmanaged switches is a storm', () => {
    const r = run('school', [
      place('fw1', 'rt-branch', 'rack-main', 12), place('u1', 'sw-u8', 'wall-main'), place('u2', 'sw-u8', 'wall-far'),
      plug('ont:lan1', 'fw1:ge0'), plug('fw1:ge1', 'u1:ge1'), plug('recorder:eth0', 'u1:ge2'), plug('cam-3:eth0', 'u2:ge1'), plug('u1:ge7', 'u2:ge7'), plug('u1:ge8', 'u2:ge8'), sch.router,
    ]);
    expect(failed(r)).toContain('no-loop');
    expect(codes(r)).toContain('l2-storm');
  });
  it('school: one uplink works until it is unplugged', () => {
    const r = run('school', base('school').filter((s) => !between('sw1:ge24', 'sw2:ge24')(s)));
    expect(failed(r)).toEqual(['spare', 'spare-lessons']);
  });

  it('warehouse: copper to the gatehouse is too long', () => {
    const r = run('warehouse', [...wh.core, ...wh.conveyorCable, ...wh.radios, set('sw1', { ports: { ge12: { ...trunk([10, 20, 30, 40]), enabled: true } } }), set('sw3', { ports: { ge8: { ...trunk([10, 20, 30, 40]), enabled: true } } }), plug('sw1:ge12', 'sw3:ge8', 'cat6a')]);
    expect(failed(r)).toContain('gatehouse');
    expect(r.issues.some((i) => i.code === 'link-down' && /100 m|too long/i.test(i.message))).toBe(true);
  });
  it('warehouse: multimode modules on single-mode fibre stay dark', () => {
    const r = run('warehouse', [...wh.core, ...wh.conveyorCable, ...wh.radios, fit('sw1', 'xe2', 'sfp-1g-sx'), fit('sw3', 'sfp1', 'sfp-1g-sx'), plug('sw1:xe2', 'sw3:sfp1', 'smf-os2')]);
    expect(failed(r)).toContain('gatehouse');
    expect(codes(r)).toContain('link-down');
  });
  it('warehouse: unshielded cable picks up the conveyor', () => {
    const r = run('warehouse', [...wh.core, ...wh.gateFibre, ...wh.radios, plug('conveyor:eth0', 'sw2:ge5', 'cat6')]);
    expect(failed(r)).toEqual(['conveyor', 'tidy']);
    expect(codes(r)).toContain('emi');
  });
  it('warehouse: one ordinary access point cannot see through the steel', () => {
    const r = run('warehouse', [...wh.core, ...wh.gateFibre, ...wh.conveyorCable, place('ap1', 'ap-std', 'ceil-middle'), plug('ap1:eth0', 'sw2:ge1'), wh.apStep('ap1', 100)]);
    expect(failed(r)).toContain('scan-signal');
  });

  const failsWithout = { loop: ['storm', 'staff-web', 'public-web'], rogue: ['public-web', 'rogue'], cable: ['links'], mask: ['public-web'], trunk: ['staff-web'], duplex: ['print-speed', 'links'], dns: ['staff-web'] };
  it.each(Object.entries(failsWithout))('library: leaving the %s fault is noticed', (k, want) => {
    const { [k]: _, ...rest } = lib.fixes;
    const r = run('library', [...Object.values(rest).flat(), ...lib.answers]);
    expect(failed(r)).toEqual(expect.arrayContaining(want));
    if (k === 'loop') expect(detail(r, 'staff-web')).toMatch(/storm|flood|loop/i);
  });
  it('library: guessing the diagnosis costs marks', () => {
    const r = run('library', [answer('t-storm', 'isp'), answer('t-names', 'nat'), ...base('library')]);
    expect(r.passed).toBe(true);
    expect(r.score).toBe(90);
  });

  it('clinic: "allow any" above the rest undoes every wall', () => {
    const r = run('clinic', [...base('clinic'), set('fw1', { rules: [rule('rule0', 'allow', 'any', 'any', 'any', 'any', 'any'), ...cli.rules] })]);
    expect(failed(r)).toEqual(['least', 'med-offline', 'med-wall', 'no-sql', 'visitor-wall']);
  });
  it('clinic: a mistyped RADIUS secret locks staff out', () => {
    const r = run('clinic', [...base('clinic'), ...['ap1', 'ap2'].map((a) => set(a, { radius: { secret: 'fernhill-radius-key-8' } }))]);
    expect(failed(r)).toContain('enterprise');
  });

  it('branches: both shops on 192.168.1.0/24', () => {
    const same = { net: '192.168.1' };
    const r = run('branches', [...br.kit, set('fw1', { ...br.hoConfig, routes: [...br.hoConfig.routes.slice(0, 2), route('route3', '192.168.1.0', 24, 'tun1'), route('route4', '192.168.1.0', 24, 'tun2')] }), br.shop('a', { ...br.shopA, ...same }), br.shop('b', { ...br.shopB, ...same }), ...br.servers]);
    expect(failed(r)).toContain('overlap');
    expect(r.passed).toBe(false);
  });
  it('branches: no return route from head office', () => {
    const r = run('branches', [...base('branches'), set('fw1', { routes: br.hoConfig.routes.filter((x) => x.via !== 'tun1') })]);
    expect(failed(r)).toEqual(expect.arrayContaining(['tunnels', 'stock', 'transfers']));
    expect(detail(r, 'tunnels')).toMatch(/Harbour/);
  });
  it('branches: the web server on the inside network is a way in', () => {
    const r = run('branches', [...br.kit.map((s) => (s.op === 'connect' && s.a === 'web:eth0' ? plug('web:eth0', 'sw-ho:ge5') : s)),
      set('fw1', { ...br.hoConfig, nat: { ...br.hoConfig.nat, portForwards: [{ id: 'fwd1', proto: 'tcp', outsidePort: 443, insideIp: '10.1.0.11', insidePort: 443 }] }, rules: [...br.hoRules.slice(0, 5), rule('rule6', 'allow', 'wan1', 'ge1', 'any', '10.1.0.11/32', 'https')] }),
      br.shop('a', br.shopA), br.shop('b', br.shopB), br.servers[0], set('web', { l3: { eth0: addr('10.1.0.11') }, gateway: '10.1.0.1' })]);
    expect(failed(r)).not.toContain('shop-online');
    expect(failed(r)).toEqual(expect.arrayContaining(['dmz', 'overlap']));
  });

  it('datacentre: one spine passes everything except the failure tests', () => {
    const r = run('datacentre', [...dc.fabric('sw-spine', 1), ...dc.serverCables, ...dc.edgeSteps, ...dc.jumbo, ...dc.batteries]);
    expect(failed(r)).toEqual(['links', 'cores']);
  });
  it('datacentre: stretching one VLAN over every rack breaks the design', () => {
    const r = run('datacentre', flatDc());
    expect(failed(r)).toContain('racks');
    expect(codes(r)).toContain('stp-blocked');
  });
  it('datacentre: a 10 Gbps core has no headroom', () => {
    const r = run('datacentre', tenGigDc());
    expect(failed(r)).not.toContain('ten');
    expect(failed(r)).toContain('busy');
  });
});

function schoolSmallFar(model) {
  const far = { ...sch.farPorts, sfp1: trunk([10, 20, 30, 40]), sfp2: trunk([10, 20, 30, 40]) };
  return [
    place('fw1', 'rt-branch', 'rack-main', 12), place('sw1', 'sw-m24p', 'rack-main', 10), place('sw2', 'sw-m8p', 'rack-far', 10), ...sch.aps(model),
    ...sch.mainCabling, ...sch.farCabling, ...[1, 2].flatMap((n) => [fit('sw1', `xe${n}`, 'sfp-1g-sx'), fit('sw2', `sfp${n}`, 'sfp-1g-sx'), plug(`sw1:xe${n}`, `sw2:sfp${n}`, 'mmf-om4')]),
    sch.router, set('sw1', { vlans: sch.names, mgmt: safeMgmt('hollin-main-rack'), ports: { ...sch.mainPorts, xe1: trunk([10, 20, 30, 40], 1, { lag: 1 }), xe2: trunk([10, 20, 30, 40], 1, { lag: 1 }) } }),
    set('sw2', { vlans: sch.names, mgmt: safeMgmt('hollin-far-rack-1'), ports: { ...far, sfp1: { ...far.sfp1, lag: 1 }, sfp2: { ...far.sfp2, lag: 1 } } }),
    sch.apConfig('ap1', 52), sch.apConfig('ap2', 100), sch.apConfig('ap3', 116), sch.apConfig('ap4', 149),
  ];
}
function flatDc() {
  const sw = (id) => set(id, { vlans: [{ id: 1, name: 'default' }, { id: 10, name: 'servers' }], mgmt: safeMgmt('northline-flat-55'), ports: Object.fromEntries([...(id.startsWith('leaf') ? [['xe1', access(10)], ['xe2', access(10)], ['xe24', access(10)]] : []), ...[1, 2, 3].map((n) => [`qe${n}`, trunk([10])])]) });
  return [...dc.fabric().filter((s) => s.op !== 'config'), ...dc.serverCables, ...dc.edgeSteps, ...['leaf-a', 'leaf-b', 'leaf-c', 'spine-1', 'spine-2'].map(sw),
    set('fw1', { dhcp: { pools: [pool('pool2', '10.90.250.0', 24, '10.90.250.10', '10.90.250.99', '10.90.250.1', '1.1.1.1')] }, l3: { xe2: addr('10.90.250.1') } })];
}
function tenGigDc() {
  const L = ['a', 'b', 'c'];
  const m = (s) => ({ qe1: 'xe3', qe2: 'xe4', xe24: 'ge24' }[s] ?? s);
  const rename = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [m(k), v]));
  const leaf = (i) => { const c = dc.leafConfig(i).patch; return set(`leaf-${L[i]}`, { ...c, ports: rename(c.ports), l3: rename(c.l3), ospf: { ...c.ospf, interfaces: rename(c.ospf.interfaces) } }); };
  const sp = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace('qe', 'xe'), v]));
  const spine = (s) => { const c = dc.spineConfig(s).patch; return set(`spine-${s + 1}`, { ...c, ports: sp(c.ports), l3: sp(c.l3), ospf: { ...c.ospf, interfaces: sp(c.ospf.interfaces) } }); };
  const edgeCopper = dc.edgeSteps.filter((s) => !(s.op === 'connect' && s.a === 'fw1:xe2')).map((s) => (s.op === 'config' && s.dev === 'fw1' ? set('fw1', JSON.parse(JSON.stringify({ ...s.patch, ports: {} }).replaceAll('"xe2"', '"ge2"'))) : s));
  return [...L.map((k) => place(`leaf-${k}`, 'sw-l3-24', `rack-${k}`, 16)), place('spine-1', 'sw-l3-24', 'rack-d', 12), place('spine-2', 'sw-l3-24', 'rack-d', 14),
    ...L.flatMap((k, i) => [0, 1].map((s) => plug(`leaf-${k}:xe${3 + s}`, `spine-${s + 1}:xe${i + 1}`, 'dac-10g'))), ...L.map((_, i) => leaf(i)), spine(0), spine(1),
    ...dc.serverCables, ...edgeCopper, plug('fw1:ge2', 'leaf-a:ge24')];
}

describe('different designs that do the job also pass', () => {
  it('home: Cat 5e and a separate switch for the spare room', () => {
    const r = run('home', [place('r1', 'rt-home', 'shelf-router'), place('sw', 'sw-u8', 'wall-spare'), plug('ont:lan1', 'r1:wan', 'cat5e'), plug('r1:lan1', 'sw:ge1', 'cat5e'),
      ...['pc', 'nas', 'printer'].map((d, i) => plug(`${d}:eth0`, `sw:ge${i + 2}`, 'cat5e')), ...base('home').filter((s) => s.op === 'config')]);
    requiredOk(r); expect(failed(r)).toEqual([]);
  });
  it('cafe: a firewall and a single access point in the passage', () => {
    const steps = base('cafe').filter((s) => !['ap1', 'ap2', 'r1'].includes(s.id) && !/^ap|^r1/.test(s.dev ?? '') && !/ap1|ap2|r1/.test(`${s.a}${s.b}`));
    const ren = JSON.parse(JSON.stringify(routerConfig).replaceAll('ge0', 'wan1'));
    const r = run('cafe', [...steps, place('f', 'fw-small', 'desk-comms'), place('ap', 'ap-std', 'ceil-passage'), plug('ont:lan1', 'f:wan1'), plug('f:ge1', 'sw1:ge1'), plug('ap:eth0', 'sw1:ge7'),
      set('f', { ...ren, defaultAction: 'deny', rules: ['10', '20', '30'].map((v, i) => rule(`rule${i + 1}`, 'allow', `ge1.${v}`, 'wan1', 'any', 'any', 'any')) }),
      set('ap', { ssids: [ssid('ssid1', 'Copper Kettle Staff', 20, 'beans-and-ledgers-9'), ssid('ssid2', 'Copper Kettle Guest', 30, 'flat-white-2-go')], radios: { '2.4': { channel: 1 }, '5': { channel: 100 } }, mgmt: safeMgmt('kettle-ceiling-88') })]);
    requiredOk(r); expect(failed(r)).toEqual([]);
  });
  it('office: layer 3 switch, server does DHCP and DNS with relay, injectors for the phones', () => {
    const P = off.pools.map((p) => ({ ...p, dns: ['10.20.0.226'] }));
    const svi = (ip, prefix, helper = '10.20.0.226') => ({ ...addr(ip, prefix), helper });
    const r = run('office', [
      place('r1', 'rt-branch', 'rack-main', 10), place('sw1', 'sw-l3-24', 'rack-main', 8), place('inj1', 'poe-inj', 'desk-injector'), place('inj2', 'poe-inj', 'wall-spare'),
      plug('ont:lan1', 'r1:ge0'), plug('r1:ge1', 'sw1:ge24'),
      ...off.cabling.filter((s) => !['phone-front:eth0', 'phone-meeting:eth0'].includes(s.a) && !(s.a === 'panel:f13')),
      plug('phone-front:eth0', 'inj1:out'), plug('inj1:in', 'jack4:f1'), plug('phone-meeting:eth0', 'jack7:f1'), plug('panel:f13', 'inj2:out'), plug('inj2:in', 'sw1:ge8'),
      set('r1', { l3: { ge0: addr('203.0.113.10', 30), ge1: addr('10.20.0.245', 30) }, routes: [route('route1', '0.0.0.0', 0, '203.0.113.9'), route('route2', '10.20.0.0', 24, '10.20.0.246')], nat: { enabled: true, outside: ['ge0'] }, mgmt: safeMgmt('larkspur-gate-73'), ports: { ge2: { enabled: false }, ge3: { enabled: false } } }),
      set('sw1', { vlans: off.names, ports: { ...off.switchPorts, ge24: { mode: 'routed' } }, mgmt: safeMgmt('larkspur-rack-28'),
        l3: { vlan10: svi('10.20.0.1', 25), vlan20: svi('10.20.0.129', 26), vlan40: svi('10.20.0.193', 27), vlan30: addr('10.20.0.225', 28), ge24: addr('10.20.0.246', 30) },
        routes: [route('route1', '0.0.0.0', 0, '10.20.0.245')], rules: [rule('rule1', 'deny', 'vlan10', 'vlan20', 'any', 'any', 'any')] }),
      set('files', { l3: { eth0: addr('10.20.0.226', 28) }, gateway: '10.20.0.225', dnsServers: ['10.20.0.226'], dhcp: { enabled: true, pools: P }, dns: { enabled: true, forwarder: '1.1.1.1', records: [{ id: 'rec1', name: 'files.larkspur.example', type: 'A', value: '10.20.0.226' }] } }),
    ]);
    requiredOk(r); expect(failed(r)).toEqual([]);
    expect(r.spent).toBeLessThanOrEqual(getSite('office').budget);
  });
  it('school: fibre LACP uplinks and a small far switch', () => { const r = run('school', schoolSmallFar('ap-std')); requiredOk(r); expect(failed(r)).toEqual(['battery']); });
  it('warehouse: multimode to the gatehouse and three ordinary access points', () => {
    const r = run('warehouse', [...wh.core, ...wh.conveyorCable, fit('sw1', 'xe2', 'sfp-1g-sx'), fit('sw3', 'sfp1', 'sfp-1g-sx'), plug('sw1:xe2', 'sw3:sfp1', 'mmf-om4'),
      ...[['ap1', 'ceil-west', 100], ['ap2', 'ceil-east', 149], ['ap3', 'ceil-north', 52]].flatMap(([id, m, ch], i) => [place(id, 'ap-std', m), plug(`${id}:eth0`, `sw2:ge${20 + i}`), wh.apStep(id, ch)]),
      set('sw2', { ports: Object.fromEntries([20, 21, 22].map((n) => [`ge${n}`, { ...trunk([30]), enabled: true }])) })]);
    requiredOk(r); expect(failed(r)).toEqual([]);
  });
  it('branches: OSPF over the tunnels', () => {
    const o = (id, ifs, originateDefault = false) => ({ enabled: true, routerId: id, originateDefault, interfaces: Object.fromEntries(ifs.map((i) => [i, { area: 0, passive: i.startsWith('ge'), cost: null }])) });
    const r = run('branches', [...base('branches'), set('fw1', { routes: br.hoConfig.routes.slice(0, 2), ospf: o('10.1.0.1', ['ge1', 'tun1', 'tun2']) }),
      set('r-a', { routes: [route('route1', '0.0.0.0', 0, br.shopA.gw)], ospf: o('10.2.0.1', ['ge1', 'tun1']) }), set('r-b', { routes: [route('route1', '0.0.0.0', 0, br.shopB.gw)], ospf: o('10.3.0.1', ['ge1', 'tun1']) })]);
    requiredOk(r); expect(r.stars).toBe(3);
  });
  it('datacentre: leaf switches used as spines', () => {
    const r = run('datacentre', [...dc.fabric('sw-leaf'), ...dc.serverCables, ...dc.edgeSteps, ...dc.jumbo, ...dc.batteries]);
    requiredOk(r); expect(r.stars).toBe(3);
  });
});

