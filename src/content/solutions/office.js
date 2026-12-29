import { addr, edge, place, plug, pool, route, rule, safeMgmt, set, shutUnused, trunk, vlans } from '../kit.js';

/** Which panel port feeds which device, and which VLAN it lands in. */
export const drops = [
  ['sales-1', 'jack1:f1', 1, 10], ['sales-2', 'jack1:f2', 2, 10], ['sales-3', 'jack2:f1', 3, 10], ['sales-printer', 'jack3:f1', 5, 10],
  ['phone-front', 'jack4:f1', 7, 40], ['finance-1', 'jack5:f1', 9, 20], ['finance-2', 'jack6:f1', 11, 20], ['phone-meeting', 'jack7:f1', 13, 40], ['finance-printer', 'jack8:f1', 15, 20],
];
export const cabling = [
  ...drops.map(([dev, j]) => plug(`${dev}:eth0`, j)),
  ...drops.map(([, , p], i) => plug(`panel:f${p}`, `sw1:ge${i + 1}`)),
  plug('files:eth0', 'sw1:ge10'),
];
export const names = vlans({ 10: 'sales', 20: 'finance', 30: 'servers', 40: 'voice' });
export const pools = [
  pool('pool1', '10.20.0.0', 25, '10.20.0.10', '10.20.0.126', '10.20.0.1', '10.20.0.1'),
  pool('pool2', '10.20.0.128', 26, '10.20.0.135', '10.20.0.190', '10.20.0.129', '10.20.0.129'),
  pool('pool3', '10.20.0.192', 27, '10.20.0.195', '10.20.0.222', '10.20.0.193', '10.20.0.193'),
];
export const switchPorts = {
  ...Object.fromEntries(drops.map(([, , , v], i) => [`ge${i + 1}`, edge(v)])), ge10: edge(30), ge24: trunk([10, 20, 30, 40]),
  ...shutUnused(24, [...drops.map((_, i) => `ge${i + 1}`), 'ge10', 'ge24']),
};
export const filesStatic = set('files', { l3: { eth0: addr('10.20.0.226', 28) }, gateway: '10.20.0.225', dnsServers: ['10.20.0.225'] });

export const officeSolution = {
  siteId: 'office', design: 'Router on a stick with one managed PoE switch, four VLANs and VLSM',
  steps: [
    place('r1', 'rt-branch', 'rack-main', 10), place('sw1', 'sw-m24p', 'rack-main', 8),
    plug('ont:lan1', 'r1:ge0'), plug('r1:ge1', 'sw1:ge24'), ...cabling,
    set('r1', {
      l3: { ge0: addr('203.0.113.10', 30), 'ge1.10': addr('10.20.0.1', 25), 'ge1.20': addr('10.20.0.129', 26), 'ge1.40': addr('10.20.0.193', 27), 'ge1.30': addr('10.20.0.225', 28) },
      routes: [route('route1', '0.0.0.0', 0, '203.0.113.9')], nat: { enabled: true, outside: ['ge0'] },
      dhcp: { enabled: true, pools }, dns: { enabled: true, forwarder: '1.1.1.1', records: [{ id: 'rec1', name: 'files.larkspur.example', type: 'A', value: '10.20.0.226' }] },
      rules: [rule('rule1', 'deny', 'ge1.10', 'ge1.20', 'any', 'any', 'any', true)],
      mgmt: safeMgmt('larkspur-gate-73'), ports: { ge2: { enabled: false }, ge3: { enabled: false } },
    }),
    set('sw1', { vlans: names, ports: switchPorts, mgmt: safeMgmt('larkspur-rack-28') }), filesStatic,
  ],
};
