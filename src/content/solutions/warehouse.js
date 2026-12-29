import { addr, edge, fit, place, plug, pool, safeMgmt, set, shutUnused, ssid, trunk, vlans } from '../kit.js';

export const names = vlans({ 10: 'stock', 20: 'office', 30: 'scanners', 40: 'cameras' });
const all = [10, 20, 30, 40];
const P = (n) => `10.50.${n}`;
export const routerStep = set('r1', {
  l3: { ge0: { dhcp: true }, ...Object.fromEntries(all.map((v) => [`ge1.${v}`, addr(`${P(v)}.1`)])) },
  nat: { enabled: true, outside: ['ge0'] },
  dhcp: { enabled: true, pools: all.map((v, i) => pool(`pool${i + 1}`, `${P(v)}.0`, 24, `${P(v)}.50`, `${P(v)}.249`, `${P(v)}.1`, `${P(v)}.1`)) },
  mgmt: safeMgmt('quayside-gate-44'), ports: { ge2: { enabled: false }, ge3: { enabled: false } },
});
export const apStep = (dev, five) => set(dev, { ssids: [ssid('ssid1', 'Quayside Scan', 30, 'forklift-harbour-60')], mgmt: safeMgmt('quayside-roof-7'),
  radios: { '2.4': { enabled: false }, '5': { channel: five } } });
export const gateFibre = [
  fit('sw1', 'xe2', 'sfp-1g-lx'), fit('sw3', 'sfp1', 'sfp-1g-lx'), plug('sw1:xe2', 'sw3:sfp1', 'smf-os2'),
];
export const conveyorCable = [plug('conveyor:eth0', 'sw2:ge5', 'cat6a')];
const officePorts = { ge1: trunk(all), ge2: edge(20), ge3: edge(20), xe1: trunk(all), xe2: trunk(all), xe3: edge(10) };
const hallPorts = { ge1: trunk([30]), ge2: trunk([30]), ge5: edge(10), ge6: edge(40), ge7: edge(40), ge8: edge(40), xe1: trunk(all), xe3: edge(10) };
export const core = [
  place('r1', 'rt-branch', 'rack-office', 10), place('sw1', 'sw-m24', 'rack-office', 8), place('sw2', 'sw-m24p', 'rack-hall', 8), place('sw3', 'sw-m8p', 'rack-gate', 4),
  plug('ont:lan1', 'r1:ge0'), plug('r1:ge1', 'sw1:ge1'), plug('office-1:eth0', 'sw1:ge2'), plug('office-2:eth0', 'sw1:ge3'),
  fit('sw1', 'xe1', 'sfp-10g-sr'), fit('sw2', 'xe1', 'sfp-10g-sr'), plug('sw1:xe1', 'sw2:xe1', 'mmf-om4'),
  plug('stock:xe0', 'sw1:xe3', 'dac-10g'), plug('picking:xe0', 'sw2:xe3', 'dac-10g'),
  plug('cam-dock:eth0', 'sw2:ge6'), plug('cam-west:eth0', 'sw2:ge7'), plug('cam-north:eth0', 'sw2:ge8'),
  plug('gate-pc:eth0', 'sw3:ge1'), plug('cam-gate:eth0', 'sw3:ge2'),
  routerStep,
  set('sw1', { vlans: names, stp: { priority: 4096 }, mgmt: safeMgmt('quayside-office-1'), ports: { ...officePorts, ...shutUnused(24, ['ge1', 'ge2', 'ge3']) } }),
  set('sw2', { vlans: names, mgmt: safeMgmt('quayside-hall-22'), ports: { ...hallPorts, ...shutUnused(24, ['ge1', 'ge2', 'ge5', 'ge6', 'ge7', 'ge8']) } }),
  set('sw3', { vlans: names, mgmt: safeMgmt('quayside-gatehouse'), ports: { ge1: edge(10), ge2: edge(40), sfp1: trunk(all), ...shutUnused(8, ['ge1', 'ge2']) } }),
];
export const radios = [
  place('ap1', 'ap-rugged', 'ceil-west'), place('ap2', 'ap-rugged', 'ceil-east'), plug('ap1:eth0', 'sw2:ge1'), plug('ap2:eth0', 'sw2:ge2'), apStep('ap1', 100), apStep('ap2', 149),
];
export const warehouseSolution = {
  siteId: 'warehouse', design: 'Extended star: 10 Gbps multimode to the hall, single-mode to the gatehouse, shielded copper in the conveyor bay',
  steps: [...core, ...gateFibre, ...conveyorCable, ...radios],
};
