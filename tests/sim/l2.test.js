import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/sim/index.js';
import { access, host, ip, lab, trunk, vlans } from './lab.js';

const pc = (n, vlanNet = 0) => ['pc', host(`10.0.${vlanNet}.${n}`)];
/** Two managed switches with a PC on each, joined ge24 to ge24. */
const pair = (left, right, more = {}) => lab({ s1: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge24: left } }], s2: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge24: right }, ...more }], a: pc(1), b: pc(2) },
  ['s1:ge1 a:eth0', 's2:ge1 b:eth0', 's1:ge24 s2:ge24']);

describe('rule 7: VLANs', () => {
  it('keeps VLANs apart on one switch', () => {
    const n = (v) => lab({ s: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge2: access(v) } }], a: pc(1), b: pc(2) }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
    expect(n(10).ping('a', 'b').ok).toBe(true);
    expect(n(20).ping('a', 'b').reason).toBe('arp-fail');
    expect(Object.keys(n(20).analysis.domains).length).toBeGreaterThan(Object.keys(n(10).analysis.domains).length);
  });
  it('carries VLANs over a trunk only when allowed, and says where they stop', () => {
    expect(pair(trunk([10]), trunk([10])).ping('a', 'b').ok).toBe(true);
    const missing = pair(trunk([10]), trunk([20])).ping('a', 'b');
    expect(missing.reason).toBe('arp-fail');
    expect(missing.message).toContain('VLAN 10 is not allowed on the trunk port ge24 of s2');
    expect(pair(trunk([10]), access(1)).ping('a', 'b').message).toContain('should be a trunk');
    expect(pair(access(1), trunk([10])).ping('a', 'b').message).toContain('access port in VLAN 1');
  });
  it('kills a port in a VLAN the switch does not have', () => {
    const n = pair(trunk('all'), trunk('all'), { vlans: vlans(20) });
    expect(n.ping('a', 'b').ok).toBe(false);
    expect(n.issue('vlan-missing')).toMatchObject({ deviceId: 's2', portId: 'ge1' });
  });
  it('always passes the native VLAN, untagged', () => {
    expect(pair(trunk([20], { nativeVlan: 10 }), trunk([20], { nativeVlan: 10 })).ping('a', 'b').ok).toBe(true);
  });
  it('moves untagged frames between VLANs when native VLANs differ', () => {
    const n = lab({ s1: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge24: trunk('all', { nativeVlan: 10 }) } }], s2: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(20), ge24: trunk('all', { nativeVlan: 20 }) } }], a: pc(1), b: pc(2) },
      ['s1:ge1 a:eth0', 's2:ge1 b:eth0', 's1:ge24 s2:ge24']);
    expect(n.codes()).toContain('native-vlan-mismatch');
    expect(n.ping('a', 'b').ok).toBe(true);
  });
  it('gives router subinterfaces their tag', () => {
    const router = { l3: { 'ge0.10': ip('10.0.10.1'), 'ge0.20': ip('10.0.20.1') } };
    const n = (mode) => lab({ r: ['rt-branch', router], s: ['sw-m24', { vlans: vlans(10, 20), ports: { ge1: access(10), ge2: access(20), ge24: mode } }], a: ['pc', host('10.0.10.5', '10.0.10.1')], b: ['pc', host('10.0.20.5', '10.0.20.1')] },
      ['r:ge0 s:ge24', 's:ge1 a:eth0', 's:ge2 b:eth0']);
    expect(n(trunk([10, 20])).ping('a', 'b').ok).toBe(true);
    const wrong = n(access(10)).ping('a', 'b');
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain('r');
  });
  it('lets an unmanaged switch pass tags', () => {
    const n = lab({ s1: ['sw-m24', { vlans: vlans(10), ports: { ge1: access(10), ge24: trunk([10]) } }], u: ['sw-u8'], s2: ['sw-m24', { vlans: vlans(10), ports: { ge1: access(10), ge24: trunk([10]) } }], a: pc(1), b: pc(2) },
      ['s1:ge1 a:eth0', 's2:ge1 b:eth0', 's1:ge24 u:ge1', 'u:ge2 s2:ge24']);
    expect(n.ping('a', 'b').ok).toBe(true);
    expect(n.ping('a', 'b').path).toEqual(['a', 's1', 'u', 's2', 'b']);
  });
  it('reaches switch and access point management in a dedicated VLAN', () => {
    const mgmt = (n) => ({ vlan1: null, vlan99: ip(`10.0.99.${n}`) });
    const up = trunk([10], { nativeVlan: 99 });
    const n = lab({ s: ['sw-m24p', { vlans: vlans(10, 99), l3: mgmt(2), ports: { ge1: up, ge2: access(99) } }], ap: ['ap-std', { l3: mgmt(3), ports: { eth0: up } }], pc: ['pc', host('10.0.99.9')] }, ['s:ge1 ap:eth0', 's:ge2 pc:eth0']);
    expect(n.ping('pc', 's', { service: 'ssh' }).ok).toBe(true);
    expect(n.ping('pc', 'ap', { service: 'ssh' }).ok).toBe(true);
  });
});

describe('rule 8: link aggregation', () => {
  const lag = (q, both = true) => lab({ s1: ['sw-m24', { ports: { ge23: { lag: 1 }, ge24: { lag: 1 } } }], s2: ['sw-m24', { ports: { ge23: q, ge24: both ? q : {} } }], a: pc(1), b: pc(2) },
    ['s1:ge1 a:eth0', 's2:ge1 b:eth0', 's1:ge23 s2:ge23', 's1:ge24 s2:ge24']);
  it('bundles matching links, with local group numbers', () => {
    const n = lag({ lag: 2 });
    expect(n.codes()).not.toContain('stp-blocked');
    expect(n.codes()).not.toContain('lag-mismatch');
    const r = n.ping('a', 'b');
    expect(r.segments.find((s) => s.linkIds.length === 2).mbps).toBe(2000);
    expect(r.mbps).toBe(1000);
  });
  it.each([['one-sided', {}], ['mixed modes', { lag: 1, lagMode: 'static' }]])('falls back to single links when %s', (_, q) => {
    const n = lag(q);
    expect(n.codes()).toContain('lag-mismatch');
    expect(n.codes()).toContain('stp-blocked');
    expect(n.ping('a', 'b').ok).toBe(true);
  });
  it('spots a group split by different VLAN settings', () => {
    const n = lab({ s1: ['sw-m24', { ports: { ge23: { lag: 1 }, ge24: { lag: 1, ...trunk('all') } } }], s2: ['sw-m24', { ports: { ge23: { lag: 1 }, ge24: { lag: 1, ...trunk('all') } } }] }, ['s1:ge23 s2:ge23', 's1:ge24 s2:ge24']);
    expect(n.codes()).toContain('lag-mismatch');
  });
});

describe('rule 9: spanning tree', () => {
  const ring = (model, patch = {}) => lab({ s1: [model, patch], s2: [model], s3: [model], a: pc(1), b: pc(2) }, ['s1:ge1 s2:ge1', 's2:ge2 s3:ge2', 's3:ge3 s1:ge3', 's1:ge5 a:eth0', 's3:ge5 b:eth0']);
  it('blocks one link in a ring of managed switches and recovers when another fails', () => {
    const n = ring('sw-m24');
    expect(Object.values(n.analysis.links).filter((l) => l.stp === 'blocked').map((l) => l.id)).toEqual(['l2']);
    expect(n.ping('a', 'b').ok).toBe(true);
    const after = analyze(n.site, n.state, { down: { links: ['l3'], devices: [] } });
    expect(after.links.l2.stp).toBe('forwarding');
  });
  it('picks the root by priority, then by id', () => {
    expect(ring('sw-m24').analysis.links.l2.stp).toBe('blocked');
    const n = lab({ s1: ['sw-m24'], s2: ['sw-m24'], s3: ['sw-m24', { stp: { priority: 4096 } }] }, ['s1:ge1 s2:ge1', 's2:ge2 s3:ge2', 's3:ge3 s1:ge3']);
    expect(n.analysis.links.l1.stp).toBe('blocked');
  });
  it('storms when unmanaged switches loop, and takes connected switches down too', () => {
    const n = ring('sw-u8');
    expect(n.codes()).toContain('l2-storm');
    expect(n.ping('a', 'b').reason).toBe('storm');
    const joined = lab({ u: ['sw-u8'], s: ['sw-m24'], a: pc(1), b: pc(2) }, ['u:ge1 u:ge2', 'u:ge3 s:ge1', 's:ge2 a:eth0', 's:ge3 b:eth0']);
    expect(joined.ping('a', 'b').reason).toBe('storm');
  });
  it('sees a switch patched to itself through a wall jack', () => {
    const n = lab({ u: ['sw-u8'], j: ['jack-2'], a: pc(1), b: pc(2) }, ['u:ge7 j:f1', 'j:b1 j:b2', 'j:f2 u:ge8', 'u:ge1 a:eth0', 'u:ge2 b:eth0']);
    expect(n.issue('l2-storm').message).toContain('cabled to itself');
    expect(n.ping('a', 'b').reason).toBe('storm');
  });
  it('breaks a loop that includes one managed switch', () => {
    const n = lab({ u1: ['sw-u8'], u2: ['sw-u8'], s: ['sw-m24'], a: pc(1), b: pc(2) }, ['u1:ge1 u2:ge1', 'u1:ge2 s:ge1', 'u2:ge2 s:ge2', 'u1:ge3 a:eth0', 'u2:ge3 b:eth0']);
    expect(n.codes()).not.toContain('l2-storm');
    expect(n.codes()).toContain('stp-blocked');
    expect(n.ping('a', 'b').ok).toBe(true);
  });
  it('storms between managed switches with spanning tree off', () => {
    const off = { stp: { mode: 'off' } };
    const n = lab({ s1: ['sw-m24', off], s2: ['sw-m24', off] }, ['s1:ge1 s2:ge1', 's1:ge2 s2:ge2']);
    expect(n.codes()).toEqual(expect.arrayContaining(['l2-storm', 'no-stp']));
  });
  it('shuts a guarded port that hears another switch, but not one with a PC or an access point', () => {
    const guard = { ports: { ge1: { bpduGuard: true } } };
    const heard = lab({ s1: ['sw-m8p', guard], s2: ['sw-m24'] }, ['s1:ge1 s2:ge1']);
    expect(heard.analysis.links.l1.reason).toBe('bpdu-guard');
    expect(lab({ s1: ['sw-m8p', guard], a: pc(1) }, ['s1:ge1 a:eth0']).analysis.links.l1.up).toBe(true);
    expect(lab({ s1: ['sw-m8p', guard], a: ['ap-std'] }, ['s1:ge1 a:eth0']).analysis.links.l1.up).toBe(true);
    expect(lab({ s1: ['sw-m8p', guard], u: ['sw-u8'] }, ['s1:ge1 u:ge1']).analysis.links.l1.up).toBe(true);
    expect(lab({ s1: ['sw-m8p', guard], u: ['sw-u8'], s2: ['sw-m24'] }, ['s1:ge1 u:ge1', 'u:ge2 s2:ge1']).analysis.links.l1.reason).toBe('bpdu-guard');
  });
  it('cuts off a looped unmanaged switch, because the guard hears its own messages come back', () => {
    const n = lab({ s: ['sw-m8p', { ports: { ge1: { bpduGuard: true } } }], u: ['sw-u8'], a: pc(1), b: pc(2) }, ['s:ge1 u:ge1', 'u:ge2 u:ge3', 's:ge2 a:eth0', 's:ge3 b:eth0']);
    expect(n.analysis.links.l1.reason).toBe('bpdu-guard');
    expect(n.ping('a', 'b').ok).toBe(true);
  });
});
