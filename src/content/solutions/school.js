import { addr, edge, place, plug, pool, rule, safeMgmt, set, shutUnused, ssid, trunk, vlans } from '../kit.js';

export const names = vlans({ 10: 'staff', 20: 'pupils', 30: 'cameras', 40: 'voice' });
const all = [10, 20, 30, 40];
const P = (n) => `10.40.${n}`;
export const router = set('fw1', {
  l3: { ge0: { dhcp: true }, ...Object.fromEntries(all.map((v) => [`ge1.${v}`, addr(`${P(v)}.1`)])) },
  nat: { enabled: true, outside: ['ge0'] },
  dhcp: { enabled: true, pools: all.map((v, i) => pool(`pool${i + 1}`, `${P(v)}.0`, 24, `${P(v)}.50`, `${P(v)}.249`, `${P(v)}.1`, `${P(v)}.1`)) },
  rules: [rule('rule1', 'deny', 'ge1.20', 'any', 'any', '10.0.0.0/8', 'any')],
  mgmt: safeMgmt('hollin-gate-2026'),
});
const ssids = [ssid('ssid1', 'Hollin Staff', 10, 'chalk-and-cheese-27'), ssid('ssid2', 'Hollin Pupils', 20, 'playtime-bell-1030')];
export const apConfig = (dev, five, two) => set(dev, { ssids, mgmt: safeMgmt('hollin-ceiling-9'),
  radios: { '2.4': two ? { channel: two } : { enabled: false }, '5': { channel: five } } });
export const mainPorts = { ge1: trunk(all), ge2: edge(10), ge3: edge(30), ge4: edge(40), ge5: edge(40), ge6: edge(30), ge7: edge(30), ge9: trunk([10, 20]), ge10: trunk([10, 20]), ge23: trunk(all), ge24: trunk(all) };
export const farPorts = { ge1: trunk([10, 20]), ge2: trunk([10, 20]), ge3: edge(30), ge4: edge(30), ge5: edge(30), ge6: edge(40), ge7: edge(30) };

export const mainCabling = [
  plug('ont:lan1', 'fw1:ge0'), plug('fw1:ge1', 'sw1:ge1'), plug('office-pc:eth0', 'sw1:ge2'), plug('recorder:eth0', 'sw1:ge3'),
  plug('phone-1:eth0', 'sw1:ge4'), plug('phone-2:eth0', 'sw1:ge5'), plug('cam-1:eth0', 'sw1:ge6'), plug('cam-2:eth0', 'sw1:ge7'),
  plug('ap1:eth0', 'sw1:ge9'), plug('ap2:eth0', 'sw1:ge10'),
];
export const farCabling = [
  plug('ap3:eth0', 'sw2:ge1'), plug('ap4:eth0', 'sw2:ge2'), plug('cam-3:eth0', 'sw2:ge3'), plug('cam-4:eth0', 'sw2:ge4'), plug('ptz-2:eth0', 'sw2:ge5'), plug('phone-3:eth0', 'sw2:ge6'), plug('ptz-1:eth0', 'sw2:ge7'),
];
export const aps = (model = 'ap-std') => [1, 2, 3, 4].map((n) => place(`ap${n}`, model, `ceil-class${n}`));

export const schoolSolution = {
  siteId: 'school', design: 'Two managed PoE switches with redundant copper uplinks and RSTP, one access point per classroom',
  steps: [
    place('fw1', 'rt-branch', 'rack-main', 12), place('sw1', 'sw-m24p', 'rack-main', 10), place('ups1', 'ups-1500', 'rack-main', 1),
    place('sw2', 'sw-m24p', 'rack-far', 10), place('ups2', 'ups-1500', 'rack-far', 1), ...aps(),
    ...mainCabling, ...farCabling, plug('sw1:ge23', 'sw2:ge23'), plug('sw1:ge24', 'sw2:ge24'),
    router,
    set('sw1', { vlans: names, stp: { priority: 4096 }, mgmt: safeMgmt('hollin-main-rack'), ports: { ...mainPorts, ...shutUnused(24, Object.keys(mainPorts)) } }),
    set('sw2', { vlans: names, mgmt: safeMgmt('hollin-far-rack-1'), ports: { ...farPorts, ge23: trunk(all), ge24: trunk(all), ...shutUnused(24, [...Object.keys(farPorts), 'ge23', 'ge24']) } }),
    apConfig('ap1', 52, 6), apConfig('ap2', 100, 11), apConfig('ap3', 116, 6), apConfig('ap4', 149, 11),
  ],
};
