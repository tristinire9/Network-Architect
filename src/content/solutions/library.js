import { addr, answer, plug, pool, safeMgmt, set, trunk, unplug } from '../kit.js';

export const answers = [answer('t-storm', 'loop'), answer('t-address', 'rogue'), answer('t-names', 'dns'), answer('t-upstairs', 'vlan'), answer('t-method', 'test')];
export const fixes = {
  loop: [unplug('sw-study:ge7'), unplug('sw-study:ge8')],
  rogue: [{ op: 'remove', dev: 'rogue' }],
  cable: [unplug('sw-main:ge4'), plug('sw-main:ge4', 'public-1:eth0')],
  mask: [set('catalogue', { l3: { eth0: addr('10.10.20.10', 24) }, gateway: '10.10.20.1' })],
  trunk: [set('sw-up', { ports: { ge8: trunk([10, 20, 30]) } })],
  duplex: [set('sw-main', { ports: { ge3: { speed: 'auto', duplex: 'auto' } } })],
  dns: [set('router', { dhcp: { pools: [
    pool('pool1', '10.10.10.0', 24, '10.10.10.100', '10.10.10.199', '10.10.10.1', '10.10.10.1'),
    pool('pool2', '10.10.20.0', 24, '10.10.20.100', '10.10.20.199', '10.10.20.1', '10.10.20.1'),
    pool('pool3', '10.10.30.0', 24, '10.10.30.100', '10.10.30.199', '10.10.30.1', '10.10.30.1')] } })],
};
export const hardening = [
  ...['router', 'sw-main', 'sw-up', 'ap-ground', 'ap-gallery'].map((d) => set(d, { mgmt: safeMgmt(`brightwater-${d}-61`) })),
  set('ap-gallery', { radios: { '2.4': { channel: 11 }, '5': { channel: 100 } } }),
];
export const librarySolution = {
  siteId: 'library', design: 'Repair in place: break the loop, remove the stray router, replace one cable, correct four settings',
  steps: [...Object.values(fixes).flat(), ...hardening, ...answers],
};
