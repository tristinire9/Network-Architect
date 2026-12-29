import { describe, expect, it } from 'vitest';
import { wifiAt } from '../../src/sim/index.js';
import { channelsOverlap, obstacleLoss } from '../../src/sim/wifi.js';
import { host, ip, joins, lab, ssid } from './lab.js';

const AP = (config = {}, pos = [0, 2, 0]) => ['ap-std', { l3: { vlan1: ip('10.0.0.2') }, ssids: [ssid('Net')], ...config }, { pos }];
const client = (n, pos = [3, 2, 0], more = {}) => ['tablet', { l3: { wlan0: ip(`10.0.0.${n}`) }, ...joins('Net'), ...more }, { pos }];
const net = (ap, clients, extra) => lab({ s: ['sw-m24p'], ap, ...clients }, ['s:ge1 ap:eth0'], extra);

describe('rule 11: signal', () => {
  it('follows the distance formula', () => {
    const n = net(AP(), { c: client(10, [10, 2, 0]) });
    // 5 GHz at high power: 23 - 47 - 30*log10(distance)
    expect(n.analysis.wifi.c.band).toBe('5');
    expect(Math.abs(n.analysis.wifi.c.rssi - (23 - 47 - 30))).toBeLessThanOrEqual(1);
  });
  it('adds losses for walls that are tall enough and for steel racking', () => {
    const site = { layout: { walls: [{ a: [5, -5], b: [5, 5], h: 3, mat: 'brick' }, { a: [6, -5], b: [6, 5], h: 1, mat: 'metal' }], props: [{ type: 'pallet-rack', pos: [8, 0, 0], yaw: 0 }] } };
    expect(obstacleLoss(site, [0, 2, 0], [4, 2, 0])).toBe(0);
    expect(obstacleLoss(site, [0, 2, 0], [6.5, 2, 0])).toBe(8);
    expect(obstacleLoss(site, [0, 2, 0.1], [10, 2, 0.1])).toBe(14);
  });
  it('gives high-gain access points their extra', () => {
    const far = { c: client(10, [30, 2, 0]) };
    const plain = net(AP(), far).analysis.wifi.c.rssi;
    const rugged = net(['ap-rugged', AP()[1], { pos: [0, 2, 0] }], far).analysis.wifi.c.rssi;
    expect(rugged).toBeGreaterThan(plain ?? -200);
  });
});

describe('rule 12: joining', () => {
  const reason = (apCfg, clientMore, pos) => net(AP(apCfg), { c: client(10, pos, clientMore) }).analysis.wifi.c;
  it('joins and carries traffic', () => {
    const n = net(AP(), { c: client(10), d: client(11) });
    expect(n.analysis.wifi.c).toMatchObject({ associated: true, apId: 'ap', ssid: 'Net' });
    expect(n.ping('c', 'd').ok).toBe(true);
  });
  it('explains each refusal', () => {
    expect(reason({}, joins('Other')).reason).toBe('no-ssid');
    expect(reason({}, joins('Net', 'wrong-password')).reason).toBe('bad-auth');
    expect(reason({}, {}, [90, 2, 0]).reason).toBe('weak-signal');
    const old = (cfg) => lab({ s: ['sw-m24p'], ap: AP(cfg), c: ['scanner', { l3: { wlan0: ip('10.0.0.9') }, ...joins('Net') }, { pos: [3, 2, 0] }] }, ['s:ge1 ap:eth0']);
    expect(old({ ssids: [ssid('Net', { security: 'wpa3-sae' })] }).analysis.wifi.c.reason).toBe('unsupported');
    expect(old({ ssids: [ssid('Net', { security: 'wpa2-wpa3' })] }).analysis.wifi.c.associated).toBe(true);
    const sensor = lab({ s: ['sw-m24p'], ap: AP({ ssids: [ssid('Net', { bands: ['5'] })] }), c: ['sensor', joins('Net'), { pos: [3, 2, 0] }] }, ['s:ge1 ap:eth0']);
    expect(sensor.analysis.wifi.c.reason).toBe('unsupported');
  });
  it('does nothing from an access point without power', () => {
    expect(lab({ ap: AP(), c: client(10) }).analysis.wifi.c.reason).toBe('no-ssid');
  });
  it('turns clients away from a full access point', () => {
    const many = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`c${String(i).padStart(2, '0')}`, client(10 + i)]));
    const n = net(AP(), many);
    expect(n.analysis.wifi.c39.associated).toBe(true);
    expect(n.analysis.wifi.c40.reason).toBe('full');
    expect(n.codes()).toContain('ap-overloaded');
  });
  it('prefers a cable over Wi-Fi', () => {
    const n = net(AP(), { c: ['laptop', { l3: { eth0: ip('10.0.0.20'), wlan0: ip('10.0.0.21') }, ...joins('Net') }, { pos: [3, 2, 0] }] });
    expect(n.analysis.devices.c.ifs.wlan0.up).toBe(true);
    const both = lab({ s: ['sw-m24p'], ap: AP(), c: ['laptop', { l3: { eth0: ip('10.0.0.20'), wlan0: ip('10.0.0.21') }, ...joins('Net') }, { pos: [3, 2, 0] }] }, ['s:ge1 ap:eth0', 's:ge2 c:eth0']);
    expect(both.analysis.devices.c.ifs.wlan0.up).toBe(false);
    expect(both.analysis.devices.c.ifs.eth0.up).toBe(true);
  });

  const enterprise = (server, ap = {}, eap = true) => lab({
    s: ['sw-m24p'], ap: AP({ ssids: [ssid('Net', { security: 'wpa2-enterprise', psk: '' })], radius: { serverIp: '10.0.0.5', secret: 'shared' }, ...ap }),
    srv: ['server-tower', host('10.0.0.5', null, 24, { radiusServer: { enabled: true, secret: 'shared' }, ...server })], c: client(10, undefined, joins('Net', '', { eap })),
  }, ['s:ge1 ap:eth0', 's:ge2 srv:eth0']);
  it('checks enterprise sign-in against a reachable RADIUS server with the same secret', () => {
    expect(enterprise().analysis.wifi.c.associated).toBe(true);
    expect(enterprise().ping('c', 'srv').ok).toBe(true);
    expect(enterprise({}, {}, false).analysis.wifi.c.reason).toBe('bad-auth');
    const wrong = enterprise({ radiusServer: { enabled: true, secret: 'other' } });
    expect(wrong.analysis.wifi.c.reason).toBe('no-radius');
    expect(wrong.issue('wifi-auth-failed').message).toContain('shared secret');
    expect(enterprise({ radiusServer: { enabled: false, secret: 'shared' } }).analysis.wifi.c.reason).toBe('no-radius');
    expect(enterprise({}, { l3: { vlan1: ip('10.9.0.2') } }).analysis.wifi.c.reason).toBe('no-radius');
  });
});

describe('client isolation', () => {
  it('stops clients of one network on one access point, but not their way out', () => {
    const n = net(AP({ ssids: [ssid('Net', { isolation: true })] }), { c: client(10), d: client(11), srv: ['nas', host('10.0.0.5')] });
    expect(n.ping('c', 'd').reason).toBe('blocked');
    const out = lab({ s: ['sw-m24p'], ap: AP({ ssids: [ssid('Net', { isolation: true })] }), c: client(10), srv: ['nas', host('10.0.0.5')] }, ['s:ge1 ap:eth0', 's:ge2 srv:eth0']);
    expect(out.ping('c', 'srv').ok).toBe(true);
  });
});

describe('rule 13: channels and rate', () => {
  it('knows which channels overlap', () => {
    const c = (channel, width = 20) => ({ channel, width });
    expect(channelsOverlap('2.4', c(1), c(6))).toBe(false);
    expect(channelsOverlap('2.4', c(1), c(5))).toBe(true);
    expect(channelsOverlap('2.4', c(6, 40), c(1))).toBe(true);
    expect(channelsOverlap('5', c(36), c(40))).toBe(false);
    expect(channelsOverlap('5', c(36, 80), c(48))).toBe(true);
    expect(channelsOverlap('5', c(36, 80), c(52, 80))).toBe(false);
    expect(channelsOverlap('5', c(149, 40), c(153))).toBe(true);
    expect(channelsOverlap('5', c(153, 40), c(157, 40))).toBe(false);
  });
  it('halves the rate for a co-channel neighbour', () => {
    const quiet = net(AP(), { c: client(10) });
    expect(quiet.analysis.wifi.c).toMatchObject({ mbps: 700, interferers: 0 });
    const noisy = net(AP({ radios: { '2.4': { enabled: false, channel: 6, width: 20, power: 'high' }, 5: { enabled: true, channel: 36, width: 80, power: 'high' } } }), { c: client(10) },
      { layout: { rf: [{ pos: [5, 2, 0], band: '5', channel: 40, width: 20, dbm: 20, label: 'Neighbour' }] } });
    expect(noisy.analysis.wifi.c).toMatchObject({ mbps: 350, interferers: 1 });
    expect(noisy.issue('channel-overlap').message).toContain('Neighbour');
  });
  it('lists what an analyser hears, strongest first', () => {
    const n = net(AP(), {}, { layout: { rf: [{ pos: [40, 2, 0], band: '2.4', channel: 1, width: 20, dbm: 20, label: 'Neighbour' }] } });
    const list = wifiAt(n.analysis, [1, 2, 0]);
    expect(list.map((x) => x.apId)).toEqual(['ap', 'ap', null]);
    expect(list[0].rssi).toBeGreaterThanOrEqual(list[1].rssi);
  });
  it('warns about open and WEP networks', () => {
    expect(net(AP({ ssids: [ssid('Net', { security: 'wep' })] }), {}).codes()).toContain('weak-wifi-security');
    expect(net(AP({ ssids: [ssid('Net', { security: 'open' })] }), {}).codes()).toContain('weak-wifi-security');
    expect(net(AP({ ssids: [ssid('Net', { security: 'open', captivePortal: true, isolation: true })] }), {}).codes()).not.toContain('weak-wifi-security');
  });
});
