import { access, addr, place, plug, pool, rule, safeMgmt, set, shutUnused, ssid, trunk, vlans } from '../kit.js';

const names = vlans({ 10: 'tills', 20: 'staff', 30: 'guests' });
const ap = (dev, ch5, radio24) => set(dev, {
  ssids: [ssid('ssid1', 'Copper Kettle Staff', 20, 'beans-and-ledgers-9'),
    ssid('ssid2', 'Copper Kettle Guest', 30, '', { security: 'open', captivePortal: true, isolation: true })],
  radios: { '2.4': radio24, '5': { enabled: true, channel: ch5, width: 80, power: 'high' } }, mgmt: safeMgmt('kettle-ceiling-88'),
});
export const routerConfig = {
  l3: { ge0: { dhcp: true }, 'ge1.10': addr('10.0.10.1'), 'ge1.20': addr('10.0.20.1'), 'ge1.30': addr('10.0.30.1') },
  nat: { enabled: true, outside: ['ge0'] },
  dhcp: { enabled: true, pools: [
    pool('pool1', '10.0.10.0', 24, '10.0.10.50', '10.0.10.99', '10.0.10.1', '10.0.10.1'),
    pool('pool2', '10.0.20.0', 24, '10.0.20.50', '10.0.20.99', '10.0.20.1', '10.0.20.1'),
    pool('pool3', '10.0.30.0', 24, '10.0.30.50', '10.0.30.249', '10.0.30.1', '10.0.30.1')] },
  rules: [rule('rule1', 'deny', 'ge1.30', 'any', 'any', '10.0.0.0/8', 'any'), rule('rule2', 'deny', 'ge1.20', 'any', 'any', '10.0.10.0/24', 'any')],
  mgmt: safeMgmt('kettle-office-41'),
};
export const cafeSolution = {
  siteId: 'cafe', design: 'Router on a stick, managed PoE switch, three VLANs and two access points',
  steps: [
    place('r1', 'rt-branch', 'desk-comms'), place('sw1', 'sw-m8p', 'wall-comms'),
    place('ap1', 'ap-std', 'ceil-front'), place('ap2', 'ap-std', 'ceil-snug'),
    plug('ont:lan1', 'r1:ge0'), plug('r1:ge1', 'sw1:ge1'),
    plug('sw1:ge2', 'till-1:eth0'), plug('sw1:ge3', 'till-2:eth0'), plug('sw1:ge4', 'office-pc:eth0'), plug('sw1:ge5', 'printer:eth0'),
    plug('sw1:ge7', 'ap1:eth0'), plug('sw1:ge8', 'ap2:eth0'),
    set('r1', routerConfig),
    set('sw1', { vlans: names, mgmt: safeMgmt('kettle-switch-52'), ports: {
      ge1: trunk([10, 20, 30]), ge2: access(10), ge3: access(10), ge4: access(20), ge5: access(20), ge7: trunk([20, 30]), ge8: trunk([20, 30]),
      ...shutUnused(8, ['ge1', 'ge2', 'ge3', 'ge4', 'ge5', 'ge7', 'ge8']) } }),
    ap('ap1', 100, { enabled: false }), ap('ap2', 149, { enabled: true, channel: 1, width: 20, power: 'high' }),
  ],
};
