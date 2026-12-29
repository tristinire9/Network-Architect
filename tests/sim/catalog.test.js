import { describe, expect, it } from 'vitest';
import * as sim from '../../src/sim/index.js';

const { MODELS, getPorts } = sim;

describe('catalogue', () => {
  it.each(Object.keys(MODELS))('%s has ports inside its face that do not overlap', (id) => {
    const [w, h] = MODELS[id].size;
    const shown = getPorts(id).filter((p) => !p.hidden);
    for (const p of shown) {
      expect(p.w).toBeGreaterThanOrEqual(0.012);
      expect(p.h).toBeGreaterThanOrEqual(0.012);
      expect(Math.abs(p.x) + p.w / 2, p.id).toBeLessThanOrEqual(w / 2);
      expect(Math.abs(p.y) + p.h / 2, p.id).toBeLessThanOrEqual(h / 2);
      for (const q of shown) if (q.index < p.index) expect(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 - 1e-9 || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 - 1e-9, `${p.id} ${q.id}`).toBe(true);
    }
    expect(getPorts(id).map((p) => p.index)).toEqual(getPorts(id).map((_, i) => i));
  });

  it('uses only words from the vocabularies', () => {
    for (const m of Object.values(MODELS)) {
      expect(sim.DEVICE_KINDS).toContain(m.kind);
      for (const c of m.caps) expect(sim.CAPS).toContain(c);
      for (const k of m.mounts) expect(sim.MOUNT_KINDS).toContain(k);
      expect(m.mounts.includes('rack')).toBe(m.u !== null);
    }
    expect(Object.keys(sim.CABLE_DEFS)).toEqual([...sim.CABLES]);
  });

  it('puts odd ports above even ones on a big switch', () => {
    const [one, two] = getPorts('sw-m24');
    expect(one.y).toBeGreaterThan(two.y);
    expect(one.x).toBe(two.x);
  });

  it('sells only things with a price and throws on unknown ids', () => {
    expect(sim.shopItems().length).toBe(19 + 7 + 5);
    expect(sim.shopItems().every((i) => i.def.price > 0)).toBe(true);
    expect(() => sim.getItem('toString')).toThrow();
    expect(sim.getPort('pc', 'wlan0')).toBeNull();
  });
});

describe('IPv4 arithmetic', () => {
  it('parses and rejects', () => {
    expect(sim.isValidIp('192.168.1.255')).toBe(true);
    for (const bad of ['1.2.3', '256.1.1.1', '01.2.3.4', '1.2.3.4.5', '', null, 'a.b.c.d']) expect(sim.isValidIp(bad)).toBe(false);
    expect(sim.formatIp(sim.parseIp('255.255.255.255'))).toBe('255.255.255.255');
  });
  it('works out networks, masks and host counts', () => {
    expect(sim.networkOf('10.20.0.200', 26)).toBe('10.20.0.192');
    expect(sim.broadcastOf('10.20.0.130', 26)).toBe('10.20.0.191');
    expect(sim.maskFromPrefix(27)).toBe('255.255.255.224');
    expect(sim.prefixFromMask('255.255.254.0')).toBe(23);
    expect(sim.prefixFromMask('255.0.255.0')).toBeNull();
    expect([25, 26, 27, 28, 30, 31, 32].map(sim.usableHosts)).toEqual([126, 62, 30, 14, 2, 2, 1]);
    expect(sim.inSubnet('192.168.1.1', '192.168.0.0', 23)).toBe(true);
    expect(sim.inSubnet('200.1.1.1', '10.0.0.0', 0)).toBe(true);
  });
  it('knows exactly the RFC 1918 ranges', () => {
    for (const ip of ['10.255.0.1', '172.16.0.1', '172.31.255.1', '192.168.9.9']) expect(sim.isPrivate(ip)).toBe(true);
    for (const ip of ['11.0.0.1', '172.32.0.1', '172.15.0.1', '192.169.0.1', '203.0.113.1']) expect(sim.isPrivate(ip)).toBe(false);
  });
});

describe('configuration', () => {
  it.each(Object.keys(MODELS))('%s default is valid and complete', (id) => {
    const config = sim.defaultConfig(id);
    expect(sim.validateConfig(id, config)).toEqual([]);
    expect(sim.normalizeConfig(id, config)).toEqual(config);
  });

  it('completes partial interfaces and keeps removed ones removed', () => {
    const c = sim.normalizeConfig('rt-branch', { l3: { 'ge0.20': { ip: '10.0.0.1' }, ge1: null } });
    expect(c.l3['ge0.20']).toEqual({ ip: '10.0.0.1', prefix: 24, dhcp: false, vlan: 20, helper: null, vrrp: null });
    expect(c.l3.ge1).toBeNull();
    expect(sim.normalizeConfig('sw-m24', { vlans: [{ id: 5, name: 'x' }] }).vlans.map((v) => v.id)).toEqual([1, 5]);
  });

  const errorsFor = (model, change) => {
    const c = sim.defaultConfig(model);
    change(c);
    return sim.validateConfig(model, c).map((e) => e.path);
  };
  it('rejects malformed values', () => {
    expect(errorsFor('pc', (c) => { c.l3.eth0.ip = '10.0.0.0'; })).toEqual(['l3.eth0.ip']);
    expect(errorsFor('pc', (c) => { c.l3.eth0.ip = '10.0.0.255'; })).toEqual(['l3.eth0.ip']);
    expect(errorsFor('rt-branch', (c) => { c.l3.ge0 = { ...sim.defaultIfConfig('ge0'), ip: '10.0.0.0', prefix: 31 }; })).toEqual([]);
    expect(errorsFor('sw-m24', (c) => { c.ports.ge1.accessVlan = 4095; })).toEqual(['ports.ge1.accessVlan']);
    expect(errorsFor('sw-m24', (c) => { c.ports.ge1.mode = 'routed'; })).toEqual(['ports.ge1.mode']);
    expect(errorsFor('sw-l3-24', (c) => { c.ports.ge1.mode = 'routed'; })).toEqual([]);
    expect(errorsFor('ap-std', (c) => { c.radios['5'].channel = 38; c.radios['2.4'].width = 80; })).toEqual(['radios.2.4.width', 'radios.5.channel']);
    expect(errorsFor('ap-std', (c) => { c.ssids = [{ id: 'a', name: 'x', security: 'wpa2-psk', psk: 'short', vlan: 1, bands: ['5'] }]; })).toEqual(['ssids.0.psk']);
    expect(errorsFor('rt-home', (c) => { c.dhcp.pools[0].end = '192.168.2.9'; })).toContain('dhcp.pools.0.end');
    expect(errorsFor('rt-home', (c) => { c.ssids[0].vlan = 20; })).toEqual(['ssids.0.vlan']);
    expect(errorsFor('rt-branch', (c) => { c.rules = [{ ...{ id: 'a', action: 'allow', from: 'any', to: 'any', src: '10.0.0.0/33', dst: 'any', service: 'any' } }]; })).toEqual(['rules.0.src']);
    expect(errorsFor('rt-branch', (c) => { c.l3.vlan20 = sim.defaultIfConfig('vlan20'); })).toEqual(['l3.vlan20']);
    expect(errorsFor('rt-branch', (c) => { c.routes = [{ id: 'a', dst: '10.0.0.5', prefix: 24, via: '1.1.1.1', distance: 1 }]; })).toEqual(['routes.0.dst']);
  });
  it('finds free ids', () => expect(sim.newId('rule', [{ id: 'rule1' }, { id: 'rule3' }])).toBe('rule2'));
});

describe('geometry', () => {
  const site = {
    layout: {
      trayY: 3,
      zones: [{ id: 'a', duct: [0, 1, 0] }, { id: 'b', duct: [100, 1, 0] }, { id: 'c', duct: null }], zoneRuns: [{ a: 'b', b: 'a', lengthM: 80 }],
      mounts: [{ id: 'rack', kind: 'rack', pos: [0, 0, 0], yaw: 0, zone: 'a' }, { id: 'wall', kind: 'wall', pos: [0, 1, 0], yaw: Math.PI / 2, zone: 'a' }, { id: 'ceil', kind: 'ceiling', pos: [10, 3, 5], yaw: 0, zone: 'a' },
        { id: 'far', kind: 'desk', pos: [101, 0.7, 0], yaw: 0, zone: 'b' }, { id: 'lost', kind: 'desk', pos: [5, 0.7, 0], yaw: 0, zone: 'c' }],
    },
  };
  const dev = (id, model, mount, slot) => ({ id, model, mount, slot });
  const state = { devices: { sw: dev('sw', 'sw-m24', 'rack', 2), sw2: dev('sw2', 'sw-m24', 'rack', 4), jack: dev('jack', 'jack-2', 'wall'), ap: dev('ap', 'ap-std', 'ceil'), pc: dev('pc', 'pc', 'far'), pc2: dev('pc2', 'pc', 'lost') } };
  const near = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

  it('places faces by mount kind', () => {
    near(sim.devicePose(site, state.devices.sw).pos, [0, 0.1 + 0.08 + 0.04, 0.29]);
    near(sim.devicePose(site, state.devices.jack).pos, [0.02, 1, 0]);
    const ap = sim.devicePose(site, state.devices.ap);
    near(ap.pos, [10, 3 - 0.045, 5]);
    near(sim.panelToWorld(ap, 0, 0.1, 0), [10, 2.955, 5.1]);
    near(sim.panelToWorld(ap, 0, 0, 0.1), [10, 2.855, 5]);
  });
  it('measures cables', () => {
    expect(sim.cableRun(site, state, { dev: 'sw', port: 'ge1' }, { dev: 'sw2', port: 'ge1' })).toMatchObject({ ok: true, lengthM: 1 });
    const tray = sim.cableRun(site, state, { dev: 'sw', port: 'ge1' }, { dev: 'ap', port: 'eth0' });
    expect(tray.paths[0]).toHaveLength(5);
    expect(tray.lengthM).toBeGreaterThan(17);
    const across = sim.cableRun(site, state, { dev: 'sw', port: 'ge1' }, { dev: 'pc', port: 'eth0' });
    expect(across.paths).toHaveLength(2);
    expect(across.lengthM).toBeGreaterThan(85);
    expect(sim.cableRun(site, state, { dev: 'sw', port: 'ge1' }, { dev: 'pc2', port: 'eth0' })).toMatchObject({ ok: false, reason: 'no-path' });
  });
});
