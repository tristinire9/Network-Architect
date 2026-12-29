import { describe, expect, it } from 'vitest';
import { canPlace, checkConnect } from '../../src/sim/index.js';
import { poeStandardOk, solveDuplex } from '../../src/sim/physical.js';
import { host, lab } from './lab.js';

const A = host('10.0.0.1');
const B = host('10.0.0.2');
const two = (link, a = {}, b = {}, extra) => lab({ a: ['pc', { ...A, ...a }], b: ['pc', { ...B, ...b }] }, [link], extra);
const sfpPair = (modA, modB, cable, length = 20) => lab({ x: ['sw-m24', {}, { modules: modA ? { xe1: modA } : {} }], y: ['sw-m24', {}, { modules: modB ? { xe1: modB } : {} }] }, [`x:xe1 y:xe1 ${cable} ${length}`]).analysis.links.l1;

describe('rule 1: segments through passive kit', () => {
  const net = (extra = '') => lab({ sw: ['sw-m24'], pp: ['patch-24'], j: ['jack-2'], a: ['pc', A], b: ['pc', B] },
    ['sw:ge1 pp:f3 cat6 2', `pp:b3 j:b1 cat5e 60${extra}`, 'j:f1 a:eth0 cat6 3', 'sw:ge2 b:eth0']);
  it('joins front to back and adds the lengths', () => {
    const n = net();
    expect(n.analysis.ports['sw:ge1'].peer).toEqual({ dev: 'a', port: 'eth0' });
    expect(n.analysis.links.l2.totalM).toBe(65);
    expect(n.ping('a', 'b').ok).toBe(true);
  });
  it('names the broken cable and not its neighbours', () => {
    const n = net(' cut');
    expect(n.analysis.links.l2.reason).toBe('cut');
    expect(n.analysis.links.l1).toMatchObject({ up: false, reason: 'unplugged-far-end' });
    expect(n.issue('link-down').linkId).toBe('l2');
  });
  it('says nothing about spare cables that end in an empty jack', () => {
    const n = lab({ sw: ['sw-m24'], pp: ['patch-24'], j: ['jack-2'] }, ['sw:ge1 pp:f3', 'pp:b3 j:b1']);
    expect(n.analysis.links.l1.reason).toBe('unplugged-far-end');
    expect(n.codes()).not.toContain('link-down');
  });
});

describe('rule 2: power over Ethernet', () => {
  it('powers a phone from a PoE switch, not from a plain one', () => {
    expect(lab({ s: ['sw-m8p'], p: ['phone-voip'] }, ['s:ge1 p:eth0']).analysis.devices.p.powered).toBe(true);
    const n = lab({ s: ['sw-m24'], p: ['phone-voip'] }, ['s:ge1 p:eth0']);
    expect(n.analysis.devices.p).toMatchObject({ powered: false, powerReason: 'poe-missing' });
    expect(n.analysis.links.l1.reason).toBe('no-power');
    expect(n.ping('p', 's').reason).toBe('no-power');
  });
  it('serves ports in order until the budget is gone', () => {
    const cams = Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`c${i}`, ['camera-ptz']]));
    const n = lab({ s: ['sw-m8p'], ...cams }, [6, 5, 4, 3, 2, 1].map((i) => `s:ge${i} c${i}:eth0`));
    expect(n.analysis.devices.s.poe).toMatchObject({ budgetW: 120, usedW: 120 });
    expect(n.analysis.devices.c5.powered).toBe(true);
    expect(n.analysis.devices.c6.powerReason).toBe('poe-exceeded');
    expect(n.issue('poe-exceeded').message).toContain('120 W');
  });
  it('gives nothing when PoE or the port is off', () => {
    for (const off of [{ poe: false }, { enabled: false }]) expect(lab({ s: ['sw-m8p', { ports: { ge1: off } }], p: ['phone-voip'] }, ['s:ge1 p:eth0']).analysis.devices.p.powered).toBe(false);
  });
  it('uses an injector only the right way round', () => {
    expect(lab({ s: ['sw-m24'], i: ['poe-inj'], p: ['ap-pro'] }, ['s:ge1 i:in', 'i:out p:eth0']).analysis.devices.p.powered).toBe(true);
    expect(lab({ s: ['sw-m24'], i: ['poe-inj'], p: ['ap-pro'] }, ['s:ge1 i:out', 'i:in p:eth0']).analysis.devices.p.powered).toBe(false);
  });
  it('orders the standards', () => {
    expect(poeStandardOk('af', 'at')).toBe(true);
    expect(poeStandardOk('at', 'af')).toBe(false);
    expect(poeStandardOk('bt', 'at')).toBe(false);
  });
});

describe('rule 3: speed and media', () => {
  it('stops copper at 100 m', () => {
    expect(two('a:eth0 b:eth0 cat6 100').analysis.links.l1).toMatchObject({ up: true, mbps: 1000 });
    expect(two('a:eth0 b:eth0 cat6 101').analysis.links.l1).toMatchObject({ up: false, reason: 'too-long' });
  });
  it('matches transceivers and fibre', () => {
    expect(sfpPair('sfp-10g-sr', 'sfp-10g-sr', 'mmf-om4')).toMatchObject({ up: true, mbps: 10000 });
    expect(sfpPair('sfp-10g-sr', 'sfp-10g-sr', 'mmf-om4', 401).reason).toBe('too-long');
    expect(sfpPair('sfp-10g-lr', 'sfp-10g-lr', 'smf-os2', 401).up).toBe(true);
    expect(sfpPair('sfp-10g-sr', 'sfp-10g-sr', 'smf-os2').reason).toBe('fiber-type-mismatch');
    expect(sfpPair('sfp-10g-sr', 'sfp-10g-lr', 'mmf-om4').reason).toBe('transceiver-mismatch');
    expect(sfpPair('sfp-10g-sr', 'sfp-1g-sx', 'mmf-om4').reason).toBe('speed-mismatch');
    expect(sfpPair('sfp-10g-sr', null, 'mmf-om4').reason).toBe('transceiver-mismatch');
    expect(sfpPair('sfp-1g-t', 'sfp-1g-t', 'cat6')).toMatchObject({ up: true, mbps: 1000 });
  });
  it('stops direct attach cable at 7 m', () => {
    expect(sfpPair(null, null, 'dac-10g', 7)).toMatchObject({ up: true, mbps: 10000 });
    expect(sfpPair(null, null, 'dac-10g', 8).reason).toBe('too-long');
  });
  it('honours fixed speeds', () => {
    expect(two('a:eth0 b:eth0', { ports: { eth0: { speed: 100 } } }).analysis.links.l1).toMatchObject({ up: true, mbps: 100 });
    expect(two('a:eth0 b:eth0', { ports: { eth0: { speed: 100 } } }, { ports: { eth0: { speed: 1000 } } }).analysis.links.l1.reason).toBe('speed-mismatch');
  });
  it('reports a disabled port without calling it a fault', () => {
    const n = two('a:eth0 b:eth0', { ports: { eth0: { enabled: false } } });
    expect(n.analysis.links.l1.reason).toBe('port-disabled');
    expect(n.codes()).not.toContain('link-down');
  });
});

describe('rule 4: duplex', () => {
  const fixed = (speed, duplex) => ({ ports: { eth0: { speed, duplex } } });
  it('fixed full against auto is a mismatch at 100 Mbps', () => {
    const n = two('a:eth0 b:eth0', fixed(100, 'full'));
    expect(n.analysis.links.l1).toMatchObject({ up: true, mbps: 10, errors: true });
    expect(n.codes()).toContain('duplex-mismatch');
  });
  it('half against auto agrees on half, because auto falls back to half', () => {
    const n = two('a:eth0 b:eth0', fixed(100, 'half'));
    expect(n.analysis.links.l1).toMatchObject({ mbps: 50, duplex: 'half', errors: false });
    expect(n.codes()).not.toContain('duplex-mismatch');
  });
  it('covers the other pairs', () => {
    expect(two('a:eth0 b:eth0', fixed(100, 'full'), fixed(100, 'full')).analysis.links.l1).toMatchObject({ mbps: 100, duplex: 'full' });
    expect(two('a:eth0 b:eth0', fixed(100, 'full'), fixed(100, 'half')).codes()).toContain('duplex-mismatch');
    expect(two('a:eth0 b:eth0', fixed('auto', 'half')).analysis.links.l1).toMatchObject({ mbps: 50, duplex: 'half' });
    const auto = { speed: 'auto', duplex: 'auto' };
    expect(solveDuplex({ speed: 1000, duplex: 'full' }, auto, 1000).mismatch).toBe(false);
    expect(solveDuplex(auto, auto, 100)).toMatchObject({ a: 'full', b: 'full' });
  });
});

describe('rule 5: faults and interference', () => {
  it('handles each fault', () => {
    expect(two('a:eth0 b:eth0 cat6 5 cut').analysis.links.l1.reason).toBe('cut');
    expect(two('a:eth0 b:eth0 cat6 5 txrx-reversed').analysis.links.l1.reason).toBe('txrx-reversed');
    const bad = two('a:eth0 b:eth0 cat6 5 bad-termination');
    expect(bad.analysis.links.l1).toMatchObject({ up: true, mbps: 100, errors: true });
    expect(bad.codes()).toContain('crc-errors');
  });
  it('upsets unshielded copper near machinery, but not shielded cable or fibre', () => {
    const layout = { zones: [{ id: 'z', emi: true, duct: null }] };
    expect(two('a:eth0 b:eth0 cat6', {}, {}, { layout }).codes()).toContain('emi');
    expect(two('a:eth0 b:eth0 cat6a', {}, {}, { layout }).codes()).not.toContain('emi');
    const fibre = lab({ x: ['sw-m24', {}, { modules: { xe1: 'sfp-1g-sx' } }], y: ['sw-m24', {}, { modules: { xe1: 'sfp-1g-sx' } }] }, ['x:xe1 y:xe1 mmf-om4'], { layout });
    expect(fibre.codes()).not.toContain('emi');
  });
});

describe('rule 6: UPS', () => {
  const rack = (slot) => ({ rack: 'r1', slot });
  it('backs the rack and the kit it feeds, until overloaded', () => {
    const ok = lab({ u: ['ups-1500', {}, rack(1)], s: ['sw-m24p', {}, rack(3)], ap: ['ap-std'], pc: ['pc'] }, ['s:ge1 ap:eth0', 's:ge2 pc:eth0']);
    expect([ok.analysis.devices.s, ok.analysis.devices.ap, ok.analysis.devices.pc].map((d) => d.upsBacked)).toEqual([true, true, false]);
    const servers = Object.fromEntries([1, 2, 3].map((i) => [`v${i}`, ['server-rack', {}, rack(i + 5)]]));
    const over = lab({ u: ['ups-1500', {}, rack(1)], ...servers });
    expect(over.analysis.devices.v1.upsBacked).toBe(false);
    expect(over.codes()).toContain('ups-overload');
    expect(lab({ u: ['ups-1500', {}, rack(1)], w: ['ups-1500', {}, rack(3)], ...servers }).analysis.devices.v1.upsBacked).toBe(true);
  });
});

describe('placing and plugging', () => {
  const n = lab({ s: ['sw-m24', {}, { rack: 'r1', slot: 1 }], t: ['sw-m24', {}, { rack: 'r1', slot: 2, modules: { xe2: 'sfp-10g-sr' } }], pc: ['pc'], far: ['pc', {}, { zone: 'other' }] }, ['s:ge1 pc:eth0']);
  const plug = (a, b, cable) => checkConnect(n.site, n.state, { dev: a.split(':')[0], port: a.split(':')[1] }, { dev: b.split(':')[0], port: b.split(':')[1] }, cable).reason;
  it('explains what does not fit', () => {
    expect(plug('s:ge2', 't:ge2', 'cat6')).toBeNull();
    expect(plug('s:ge2', 'pc:eth0', 'cat6')).toBe('occupied');
    expect(plug('s:ge2', 's:ge2', 'cat6')).toBe('same-port');
    expect(plug('s:ge2', 't:ge2', 'mmf-om4')).toBe('wrong-connector');
    expect(plug('s:xe1', 't:xe2', 'mmf-om4')).toBe('no-module');
    expect(plug('s:xe1', 't:xe1', 'dac-10g')).toBeNull();
    expect(plug('s:xe1', 't:xe1', 'dac-100g')).toBe('wrong-connector');
    expect(plug('s:ge2', 'far:eth0', 'cat6')).toBe('no-path');
  });
  it('finds rack space', () => {
    expect(canPlace(n.site, n.state, 'ups-1500', 'r1')).toMatchObject({ ok: true, slot: 3 });
    expect(canPlace(n.site, n.state, 'ups-1500', 'r1', 24).reason).toBe('no-room');
    expect(canPlace(n.site, n.state, 'sw-m24', 'r1', 2).reason).toBe('occupied');
    expect(canPlace(n.site, n.state, 'sw-m24', 'm-pc').reason).toBe('wrong-mount');
    expect(canPlace(n.site, n.state, 'sw-u8', 'm-pc').reason).toBe('occupied');
  });
});
