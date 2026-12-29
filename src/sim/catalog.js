/** Equipment catalogue: devices, cables and transceivers. The only source of port ids and panel positions. */

const RJ45_1G = [10, 100, 1000];
const RJ45_100M = [10, 100];
const RJ45_2G5 = [100, 1000, 2500];
const SFP = [1000];
const SFP_PLUS = [1000, 10000];
const QSFP28 = [100000];

const RACK_WIDTH = 0.5;
const RACK_DEPTH = 0.36;
const rackSize = (u) => [RACK_WIDTH, +(u * 0.08 - 0.006).toFixed(3), RACK_DEPTH];

/** Caps shared by routers and firewalls. */
const ROUTER_CAPS = ['l3', 'subif', 'ospf', 'nat', 'dhcp-server', 'dns-server', 'rules', 'vpn', 'vrrp', 'mgmt'];
const L2_CAPS = ['l2', 'stp', 'lag', 'mgmt'];
const L3_SWITCH_CAPS = [...L2_CAPS, 'l3', 'svi', 'ospf', 'dhcp-server', 'rules', 'vrrp'];
const SERVER_CAPS = ['host', 'services', 'dhcp-server', 'dns-server', 'radius-server'];

/**
 * One block of like ports.
 * @param {{ids:string[], labels:string[], media:string, speeds:number[], mode:string, x:number, pitch:number, w:number, h:number,
 *   y?:number, rows?:number, rowGap?:number, poe?:boolean, hidden?:boolean}} o  x = centre of the first column
 */
function block(o) {
  const rows = o.rows ?? 1;
  const rowGap = o.rowGap ?? 0;
  const y = o.y ?? 0;
  return o.ids.map((id, i) => ({
    id, label: o.labels[i], media: o.media, speeds: o.speeds, poe: Boolean(o.poe),
    x: o.x + Math.floor(i / rows) * o.pitch,
    y: rows === 1 ? y : y + (i % 2 === 0 ? rowGap / 2 : -rowGap / 2),
    w: o.w, h: o.h, hidden: Boolean(o.hidden), defaultMode: o.mode,
  }));
}

const range = (prefix, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);
const upper = (ids) => ids.map((id) => id.toUpperCase());

/** Single row of RJ45 ports on a small or 1U face. */
function rjRow(ids, o = {}) {
  return block({ ids, labels: upper(ids), media: 'rj45', speeds: RJ45_1G, mode: 'access', x: 0, pitch: 0.034, w: 0.022, h: 0.02, ...o });
}

const singleNic = (o = {}) => rjRow(['eth0'], { mode: 'routed', ...o });

/** Two rows of RJ45, odd numbers on top. */
function rjDouble(count, o = {}) {
  const dense = count > 24;
  return block({
    ids: range('ge', 1, count), labels: range('', 1, count), media: 'rj45', speeds: RJ45_1G, mode: 'access', rows: 2, rowGap: 0.034,
    x: dense ? -0.226 : -0.165, pitch: dense ? 0.0165 : 0.028, w: dense ? 0.013 : 0.02, h: 0.02, ...o,
  });
}

/** Four SFP+ uplink cages in a 2x2 block at the right. */
const uplinks = (mode = 'access') => block({
  ids: range('xe', 1, 4), labels: range('X', 1, 4), media: 'sfp+', speeds: SFP_PLUS, mode, rows: 2, rowGap: 0.034, x: 0.196, pitch: 0.027, w: 0.022, h: 0.016,
});

const patchPorts = (count, x, pitch, rows, dims) => [
  ...block({ ids: range('f', 1, count), labels: range('', 1, count), media: 'rj45', speeds: RJ45_1G, mode: 'passive', x, pitch, rows, rowGap: 0.034, ...dims }),
  ...block({ ids: range('b', 1, count), labels: range('B', 1, count), media: 'rj45', speeds: RJ45_1G, mode: 'passive', x, pitch, rows, rowGap: 0.034, ...dims, hidden: true }),
];

const pd = (standard, watts) => ({ role: 'pd', standard, watts });
const pse = (budgetW) => ({ role: 'pse', standard: 'at', budgetW });
const BOTH = ['2.4', '5'];

/** @type {Record<string, object>} raw rows; ports are filled in below */
const ROWS = {
  'rt-home': {
    name: 'Hearth AX18 Wi-Fi router', kind: 'wifi-router', category: 'gateway', price: 95, u: null, mounts: ['desk', 'wall'], size: [0.26, 0.06, 0.16], watts: 12,
    blurb: 'Router, switch and Wi-Fi in one small box for a home or tiny office. One network only: no VLANs and no traffic rules.',
    objectives: ['1.2', '2.3'], caps: ['l3', 'svi', 'nat', 'dhcp-server', 'dns-server', 'wifi-ap', 'mgmt'],
    wifi: { bands: BOTH, wpa3: true, maxClients: 25 },
    ports: [
      ...rjRow(['wan'], { mode: 'routed', x: -0.085, y: -0.006 }),
      ...rjRow(range('lan', 1, 4), { x: -0.03, y: -0.006, pitch: 0.036 }),
    ],
  },
  'rt-branch': {
    name: 'Fieldgate R210 router', kind: 'router', category: 'gateway', price: 420, u: 1, mounts: ['rack', 'desk', 'wall'], size: rackSize(1), watts: 30,
    blurb: 'Business router with VLAN subinterfaces, OSPF, NAT, rules and site-to-site VPN. Allows all traffic until you add rules.',
    objectives: ['1.2', '2.1', '3.5'], caps: ROUTER_CAPS, throughputMbps: 1000, vpnMbps: 400,
    ports: rjRow(range('ge', 0, 3), { mode: 'routed', x: 0.07, pitch: 0.042 }),
  },
  'fw-small': {
    name: 'Palisade F60 firewall', kind: 'firewall', category: 'gateway', price: 650, u: 1, mounts: ['rack', 'desk', 'wall'], size: rackSize(1), watts: 35,
    blurb: 'Small firewall. Blocks traffic between its interfaces unless a rule allows it. Also routes, translates addresses and runs VPNs.',
    objectives: ['1.2', '4.3', '3.5'], caps: ROUTER_CAPS, throughputMbps: 1000, vpnMbps: 600,
    ports: [
      ...rjRow(range('wan', 1, 2), { mode: 'routed', x: -0.03, pitch: 0.042 }),
      ...rjRow(range('ge', 1, 4), { mode: 'routed', x: 0.07, pitch: 0.042 }),
    ],
  },
  'fw-large': {
    name: 'Palisade F400 firewall', kind: 'firewall', category: 'gateway', price: 3400, u: 1, mounts: ['rack'], size: rackSize(1), watts: 90,
    blurb: 'Data centre firewall with four 10 Gbps cages. Blocks traffic between its interfaces unless a rule allows it.',
    objectives: ['1.2', '4.3'], caps: ROUTER_CAPS, throughputMbps: 10000, vpnMbps: 3000,
    ports: [
      ...rjRow(range('ge', 1, 4), { mode: 'routed', x: -0.1, pitch: 0.036 }),
      ...block({ ids: range('xe', 1, 4), labels: range('X', 1, 4), media: 'sfp+', speeds: SFP_PLUS, mode: 'routed', x: 0.08, pitch: 0.04, w: 0.024, h: 0.018 }),
    ],
  },
  'sw-u8': {
    name: 'Plainway 8 unmanaged switch', kind: 'switch', category: 'switch', price: 35, u: null, mounts: ['desk', 'wall'], size: [0.32, 0.05, 0.12], watts: 6,
    blurb: 'Eight ports, no settings. Every port is one network. No spanning tree, so a loop will bring it down.',
    objectives: ['1.2', '2.2'], caps: ['unmanaged'], ports: rjRow(range('ge', 1, 8), { labels: range('', 1, 8), x: -0.119 }),
  },
  'sw-m8p': {
    name: 'Ledger 8P managed PoE switch', kind: 'switch', category: 'switch', price: 240, u: 1, mounts: ['rack', 'desk', 'wall'], size: rackSize(1), watts: 15,
    blurb: 'Eight gigabit PoE+ ports sharing 120 W, plus two fibre cages. VLANs, trunks, spanning tree and link aggregation.',
    objectives: ['1.2', '2.2', '2.4'], caps: [...L2_CAPS, 'pse'], poe: pse(120),
    ports: [
      ...rjRow(range('ge', 1, 8), { labels: range('', 1, 8), poe: true, x: -0.13 }),
      ...block({ ids: ['sfp1', 'sfp2'], labels: ['S1', 'S2'], media: 'sfp', speeds: SFP, mode: 'access', x: 0.17, pitch: 0.034, w: 0.024, h: 0.018 }),
    ],
  },
  'sw-m24': {
    name: 'Ledger 24 managed switch', kind: 'switch', category: 'switch', price: 430, u: 1, mounts: ['rack'], size: rackSize(1), watts: 28,
    blurb: 'Twenty-four gigabit ports and four 10 Gbps cages. VLANs, trunks, spanning tree and link aggregation. No PoE.',
    objectives: ['1.2', '2.2'], caps: L2_CAPS, ports: [...rjDouble(24), ...uplinks()],
  },
  'sw-m24p': {
    name: 'Ledger 24P managed PoE switch', kind: 'switch', category: 'switch', price: 820, u: 1, mounts: ['rack'], size: rackSize(1), watts: 40,
    blurb: 'The Ledger 24 with PoE+ on every copper port, sharing 370 W between phones, cameras and access points.',
    objectives: ['1.2', '2.2', '2.4'], caps: [...L2_CAPS, 'pse'], poe: pse(370), ports: [...rjDouble(24, { poe: true }), ...uplinks()],
  },
  'sw-m48p': {
    name: 'Ledger 48P managed PoE switch', kind: 'switch', category: 'switch', price: 1550, u: 1, mounts: ['rack'], size: rackSize(1), watts: 60,
    blurb: 'Forty-eight gigabit PoE+ ports sharing 740 W, and four 10 Gbps cages.',
    objectives: ['1.2', '2.2', '2.4'], caps: [...L2_CAPS, 'pse'], poe: pse(740), ports: [...rjDouble(48, { poe: true }), ...uplinks()],
  },
  'sw-l3-24': {
    name: 'Ledger Core 24 layer 3 switch', kind: 'switch', category: 'switch', price: 1350, u: 1, mounts: ['rack'], size: rackSize(1), watts: 55,
    blurb: 'A managed switch that also routes between VLANs at full speed. DHCP, OSPF and rules, but no NAT and no VPN.',
    objectives: ['1.2', '2.1', '2.2'], caps: L3_SWITCH_CAPS, ports: [...rjDouble(24), ...uplinks()],
  },
  'sw-leaf': {
    name: 'Meridian Leaf 24X', kind: 'switch', category: 'switch', price: 4200, u: 1, mounts: ['rack'], size: rackSize(1), watts: 180,
    blurb: 'Top-of-rack data centre switch: twenty-four 10 Gbps cages for servers and four 100 Gbps cages for spines.',
    objectives: ['1.2', '1.6', '2.1'], caps: L3_SWITCH_CAPS,
    ports: [
      ...block({ ids: range('xe', 1, 24), labels: range('', 1, 24), media: 'sfp+', speeds: SFP_PLUS, mode: 'access', rows: 2, rowGap: 0.034, x: -0.165, pitch: 0.028, w: 0.022, h: 0.016 }),
      ...block({ ids: range('qe', 1, 4), labels: range('Q', 1, 4), media: 'qsfp28', speeds: QSFP28, mode: 'access', rows: 2, rowGap: 0.034, x: 0.19, pitch: 0.032, w: 0.026, h: 0.017 }),
    ],
  },
  'sw-spine': {
    name: 'Meridian Spine 16C', kind: 'switch', category: 'switch', price: 6500, u: 1, mounts: ['rack'], size: rackSize(1), watts: 260,
    blurb: 'Sixteen 100 Gbps cages. A spine connects to every leaf, never to servers or to another spine.',
    objectives: ['1.2', '1.6', '2.1'], caps: L3_SWITCH_CAPS,
    ports: block({ ids: range('qe', 1, 16), labels: range('Q', 1, 16), media: 'qsfp28', speeds: QSFP28, mode: 'access', rows: 2, rowGap: 0.034, x: -0.12, pitch: 0.046, w: 0.03, h: 0.018 }),
  },
  'ap-std': {
    name: 'Halo 6 access point', kind: 'ap', category: 'wireless', price: 140, u: null, mounts: ['ceiling', 'wall', 'desk'], size: [0.2, 0.2, 0.045], watts: 0,
    blurb: 'Everyday ceiling access point. Powered over its network cable (802.3af). Several network names, each in its own VLAN.',
    objectives: ['1.2', '2.3'], caps: ['l2', 'wifi-ap', 'mgmt'], poe: pd('af', 12), wifi: { bands: BOTH, wpa3: true, maxClients: 40, gainDb: 0 },
    ports: singleNic({ mode: 'trunk', y: -0.07 }),
  },
  'ap-pro': {
    name: 'Halo 6 Pro access point', kind: 'ap', category: 'wireless', price: 320, u: null, mounts: ['ceiling', 'wall', 'desk'], size: [0.23, 0.23, 0.05], watts: 0,
    blurb: 'For busy rooms: up to 120 clients and a 2.5 Gbps port. Needs PoE+ (802.3at).',
    objectives: ['1.2', '2.3', '2.4'], caps: ['l2', 'wifi-ap', 'mgmt'], poe: pd('at', 24), wifi: { bands: BOTH, wpa3: true, maxClients: 120, gainDb: 2 },
    ports: singleNic({ mode: 'trunk', speeds: RJ45_2G5, y: -0.085 }),
  },
  'ap-rugged': {
    name: 'Halo Rugged high-gain AP', kind: 'ap', category: 'wireless', price: 360, u: null, mounts: ['ceiling', 'wall'], size: [0.24, 0.24, 0.07], watts: 0,
    blurb: 'Sealed case and high-gain antennas for yards and steel racking. Needs PoE+ (802.3at).',
    objectives: ['1.2', '2.3', '2.4'], caps: ['l2', 'wifi-ap', 'mgmt'], poe: pd('at', 22), wifi: { bands: BOTH, wpa3: true, maxClients: 60, gainDb: 6 },
    ports: singleNic({ mode: 'trunk', y: -0.09 }),
  },
  'poe-inj': {
    name: 'Single-port PoE injector', kind: 'injector', category: 'power', price: 32, u: null, mounts: ['desk', 'wall'], size: [0.14, 0.05, 0.07], watts: 2,
    blurb: 'Adds PoE+ power (30 W) to one cable when the switch has none. Data passes straight through.',
    objectives: ['2.4'], caps: ['passive', 'pse'], poe: pse(30),
    ports: [...rjRow(['in'], { mode: 'passive', x: -0.03 }), ...rjRow(['out'], { mode: 'passive', x: 0.03, poe: true })],
  },
  'mc-sx': {
    name: 'Fibre media converter', kind: 'converter', category: 'passive', price: 75, u: null, mounts: ['desk', 'wall'], size: [0.12, 0.05, 0.09], watts: 5,
    blurb: 'Joins one copper cable to one fibre at gigabit speed. Takes an SFP module. Needs a socket at each end.',
    objectives: ['1.5'], caps: ['unmanaged'],
    ports: [
      ...rjRow(['cu'], { x: -0.03 }),
      ...block({ ids: ['sfp'], labels: ['SFP'], media: 'sfp', speeds: SFP, mode: 'access', x: 0.028, pitch: 0, w: 0.024, h: 0.018 }),
    ],
  },
  'ups-1500': {
    name: 'Ballast 1500 UPS', kind: 'ups', category: 'power', price: 340, u: 2, mounts: ['rack', 'desk'], size: rackSize(2), watts: 0,
    blurb: 'Battery backup for one rack, up to 900 W. Carries kit through a short power cut and lets servers shut down cleanly.',
    objectives: ['2.4', '3.3'], caps: ['ups'], upsWatts: 900, ports: [],
  },
  'ups-3000': {
    name: 'Ballast 3000 UPS', kind: 'ups', category: 'power', price: 890, u: 2, mounts: ['rack'], size: rackSize(2), watts: 0,
    blurb: 'Battery backup for one rack, up to 2700 W.', objectives: ['2.4', '3.3'], caps: ['ups'], upsWatts: 2700, ports: [],
  },

  pc: {
    name: 'Desktop PC', kind: 'endpoint', category: 'client', size: [0.2, 0.4, 0.4], mounts: ['desk'], watts: 120, blurb: 'A wired desktop computer.',
    caps: ['host', 'services'], ports: singleNic({ y: -0.14 }),
  },
  laptop: {
    name: 'Laptop', kind: 'endpoint', category: 'client', size: [0.34, 0.24, 0.24], mounts: ['desk'], watts: 45,
    blurb: 'Joins by Wi-Fi, or by cable when one is plugged in.', caps: ['host', 'wifi-client'], wifi: { bands: BOTH, wpa3: true }, ports: singleNic({ x: 0.14, y: -0.105 }),
  },
  printer: {
    name: 'Network printer', kind: 'endpoint', category: 'client', size: [0.42, 0.32, 0.38], mounts: ['desk'], watts: 60, blurb: 'A shared printer.',
    caps: ['host', 'services'], ports: singleNic({ x: 0.17, y: -0.13 }),
  },
  pos: {
    name: 'Card payment till', kind: 'endpoint', category: 'client', size: [0.32, 0.34, 0.26], mounts: ['desk'], watts: 40, blurb: 'Point of sale terminal that takes card payments.',
    caps: ['host'], ports: singleNic({ y: -0.145 }),
  },
  tv: {
    name: 'Smart TV', kind: 'endpoint', category: 'client', size: [1.1, 0.64, 0.07], mounts: ['wall', 'desk'], watts: 90, blurb: 'A television that streams over the network.',
    caps: ['host', 'wifi-client'], wifi: { bands: BOTH, wpa3: false }, ports: singleNic({ x: 0.5, y: -0.3 }),
  },
  'phone-voip': {
    name: 'Desk phone (VoIP)', kind: 'endpoint', category: 'client', size: [0.2, 0.18, 0.18], mounts: ['desk'], watts: 0, blurb: 'A phone powered by its network cable (802.3af).',
    caps: ['host'], poe: pd('af', 7), ports: singleNic({ y: -0.07 }),
  },
  'camera-ip': {
    name: 'Fixed IP camera', kind: 'endpoint', category: 'client', size: [0.12, 0.12, 0.16], mounts: ['wall', 'ceiling'], watts: 0, blurb: 'A camera powered by its network cable (802.3af).',
    caps: ['host', 'services'], poe: pd('af', 11), ports: singleNic({ speeds: RJ45_100M, y: -0.045 }),
  },
  'camera-ptz': {
    name: 'Pan-tilt-zoom camera', kind: 'endpoint', category: 'client', size: [0.18, 0.18, 0.2], mounts: ['wall', 'ceiling'], watts: 0, blurb: 'A motorised camera. The motors need PoE+ (802.3at).',
    caps: ['host', 'services'], poe: pd('at', 24), ports: singleNic({ speeds: RJ45_100M, y: -0.07 }),
  },
  tablet: {
    name: 'Tablet', kind: 'endpoint', category: 'client', size: [0.24, 0.17, 0.012], mounts: ['desk', 'wall'], watts: 0, blurb: 'Wi-Fi only.',
    caps: ['host', 'wifi-client'], wifi: { bands: BOTH, wpa3: true }, ports: [],
  },
  mobile: {
    name: 'Mobile phone', kind: 'endpoint', category: 'client', size: [0.075, 0.15, 0.01], mounts: ['desk'], watts: 0, blurb: 'Wi-Fi only.',
    caps: ['host', 'wifi-client'], wifi: { bands: BOTH, wpa3: true }, ports: [],
  },
  scanner: {
    name: 'Handheld barcode scanner', kind: 'endpoint', category: 'client', size: [0.09, 0.2, 0.12], mounts: ['desk', 'wall'], watts: 0, blurb: 'Wi-Fi only. Too old for WPA3.',
    caps: ['host', 'wifi-client'], wifi: { bands: BOTH, wpa3: false }, ports: [],
  },
  sensor: {
    name: 'Wireless sensor', kind: 'endpoint', category: 'client', size: [0.08, 0.08, 0.03], mounts: ['desk', 'wall', 'ceiling'], watts: 0, blurb: 'Uses 2.4 GHz Wi-Fi only. Too old for WPA3.',
    caps: ['host', 'wifi-client'], wifi: { bands: ['2.4'], wpa3: false }, ports: [],
  },
  'med-monitor': {
    name: 'Patient monitor', kind: 'endpoint', category: 'client', size: [0.32, 0.3, 0.16], mounts: ['desk', 'wall'], watts: 50, blurb: 'Sends vital signs to the records server.',
    caps: ['host', 'services'], ports: singleNic({ x: 0.12, y: -0.13 }),
  },
  'med-imaging': {
    name: 'Imaging workstation', kind: 'endpoint', category: 'client', size: [0.55, 0.6, 0.45], mounts: ['desk'], watts: 800, blurb: 'Runs the scanner and sends pictures using DICOM.',
    caps: ['host', 'services'], ports: singleNic({ x: 0.2, y: -0.26 }),
  },
  nas: {
    name: 'Network storage (NAS)', kind: 'server', category: 'client', size: [0.18, 0.2, 0.22], mounts: ['desk'], watts: 40, blurb: 'A box of disks shared over the network.',
    caps: ['host', 'services'], ports: singleNic({ y: -0.075 }),
  },
  'server-tower': {
    name: 'Tower server', kind: 'server', category: 'client', size: [0.22, 0.46, 0.5], mounts: ['desk'], watts: 180, blurb: 'A small server. Can also run DHCP, DNS and RADIUS.',
    caps: SERVER_CAPS, ports: rjRow(['eth0', 'eth1'], { mode: 'routed', x: -0.03, pitch: 0.06, y: -0.18 }),
  },
  'server-rack': {
    name: 'Rack server', kind: 'server', category: 'client', u: 1, size: rackSize(1), mounts: ['rack'], watts: 350, blurb: 'A 1U server with a 10 Gbps cage. Can also run DHCP, DNS and RADIUS.',
    caps: SERVER_CAPS,
    ports: [
      ...singleNic({ x: 0.14 }),
      ...block({ ids: ['xe0'], labels: ['XE0'], media: 'sfp+', speeds: SFP_PLUS, mode: 'routed', x: 0.195, pitch: 0, w: 0.024, h: 0.018 }),
    ],
  },
  'patch-24': {
    name: '24-port patch panel', kind: 'patch', category: 'passive', u: 1, size: rackSize(1), mounts: ['rack'], watts: 0,
    blurb: 'Ends the in-wall cables neatly. Socket 1 on the front joins cable 1 at the back.', caps: ['passive'],
    ports: patchPorts(24, -0.187, 0.034, 2, { w: 0.02, h: 0.02 }),
  },
  'jack-2': {
    name: 'Double wall jack', kind: 'patch', category: 'passive', size: [0.1, 0.08, 0.02], mounts: ['wall'], watts: 0,
    blurb: 'Two sockets joined to cables in the wall.', caps: ['passive'], ports: patchPorts(2, -0.022, 0.044, 1, { w: 0.022, h: 0.02 }),
  },
  'isp-ont': {
    name: 'ISP fibre terminal', kind: 'isp', category: 'isp', u: 1, size: [0.24, 0.074, 0.14], mounts: ['wall', 'desk', 'rack'], watts: 15,
    blurb: 'The internet provider\'s box. Belongs to them, so you cannot change its settings.', caps: ['isp'], ports: rjRow(['lan1'], { mode: 'routed', x: 0.07 }),
  },
  'isp-10g': {
    name: 'ISP 10 Gbps handoff', kind: 'isp', category: 'isp', u: 1, size: rackSize(1), mounts: ['rack'], watts: 40,
    blurb: 'The internet provider\'s 10 Gbps box. Belongs to them, so you cannot change its settings.', caps: ['isp'],
    ports: block({ ids: ['xe1'], labels: ['X1'], media: 'sfp+', speeds: SFP_PLUS, mode: 'routed', x: 0.17, pitch: 0, w: 0.024, h: 0.018 }),
  },
};

function deepFreeze(value) {
  for (const inner of Object.values(value)) if (inner && typeof inner === 'object' && !Object.isFrozen(inner)) deepFreeze(inner);
  return Object.freeze(value);
}

const round = (n) => Math.round(n * 1e5) / 1e5;
const PORTS = {};
export const MODELS = {};
for (const [id, { ports, ...row }] of Object.entries(ROWS)) {
  PORTS[id] = deepFreeze(ports.map((port, index) => ({ ...port, index, x: round(port.x), y: round(port.y) })));
  MODELS[id] = { id, price: null, u: null, objectives: ['1.2'], ...row };
}
deepFreeze(MODELS);

const PORT_INDEX = Object.fromEntries(Object.entries(PORTS).map(([id, ports]) => [id, new Map(ports.map((p) => [p.id, p]))]));

export const CABLE_DEFS = deepFreeze({
  cat5e: {
    id: 'cat5e', name: 'Cat 5e patch cable', price: 10, pack: 30, unit: 'm', connector: 'rj45', color: '#9AA3A0', speeds: [{ mbps: 2500, maxM: 100 }], shielded: false,
    blurb: 'Twisted pair copper for gigabit, up to 2.5 Gbps. Good for 100 m. Unshielded.', objectives: ['1.5'],
  },
  cat6: {
    id: 'cat6', name: 'Cat 6 patch cable', price: 16, pack: 30, unit: 'm', connector: 'rj45', color: '#2F6DB5', speeds: [{ mbps: 10000, maxM: 55 }, { mbps: 2500, maxM: 100 }], shielded: false,
    blurb: 'Copper that carries 10 Gbps up to 55 m, or slower speeds up to 100 m. Unshielded.', objectives: ['1.5'],
  },
  cat6a: {
    id: 'cat6a', name: 'Cat 6A shielded cable', price: 30, pack: 30, unit: 'm', connector: 'rj45', color: '#7A4E9E', speeds: [{ mbps: 10000, maxM: 100 }], shielded: true,
    blurb: 'Copper that carries 10 Gbps for the full 100 m. This one is shielded against electrical noise.', objectives: ['1.5', '5.2'],
  },
  'mmf-om4': {
    id: 'mmf-om4', name: 'OM4 multimode fibre', price: 55, pack: 50, unit: 'm', connector: 'lc', color: '#35B6B1', speeds: [], shielded: false,
    blurb: 'Fibre for runs inside a building, up to a few hundred metres. Use with SX and SR modules. Immune to electrical noise.', objectives: ['1.5'],
  },
  'smf-os2': {
    id: 'smf-os2', name: 'OS2 single-mode fibre', price: 85, pack: 100, unit: 'm', connector: 'lc', color: '#F0C419', speeds: [], shielded: false,
    blurb: 'Fibre for long runs, up to kilometres. Use with LX and LR modules. Immune to electrical noise.', objectives: ['1.5'],
  },
  'dac-10g': {
    id: 'dac-10g', name: '10G direct attach cable', price: 40, pack: 1, unit: 'each', connector: 'dac10', color: '#2B2B2B', speeds: [{ mbps: 10000, maxM: 7 }], shielded: true,
    blurb: 'Twinax copper with a plug moulded on each end. Fits SFP+ cages with no module. 7 m at most.', objectives: ['1.5'],
  },
  'dac-100g': {
    id: 'dac-100g', name: '100G direct attach cable', price: 110, pack: 1, unit: 'each', connector: 'dac100', color: '#2B2B2B', speeds: [{ mbps: 100000, maxM: 7 }], shielded: true,
    blurb: 'Twinax copper for QSFP28 cages, with no module needed. 7 m at most.', objectives: ['1.5'],
  },
});

const ANY_SFP = ['sfp', 'sfp+'];
export const MODULE_DEFS = deepFreeze({
  'sfp-1g-sx': {
    id: 'sfp-1g-sx', name: '1G SX multimode module', price: 25, media: ANY_SFP, connector: 'lc', mbps: 1000, wave: '850', fiber: 'mmf-om4', maxM: 550,
    blurb: '1 Gbps over multimode fibre, 850 nm. Both ends must match.', objectives: ['1.5'],
  },
  'sfp-1g-lx': {
    id: 'sfp-1g-lx', name: '1G LX single-mode module', price: 40, media: ANY_SFP, connector: 'lc', mbps: 1000, wave: '1310', fiber: 'smf-os2', maxM: 10000,
    blurb: '1 Gbps over single-mode fibre, 1310 nm, up to 10 km. Both ends must match.', objectives: ['1.5'],
  },
  'sfp-1g-t': {
    id: 'sfp-1g-t', name: '1G copper RJ45 module', price: 35, media: ANY_SFP, connector: 'rj45', mbps: 1000, wave: null, fiber: null, maxM: 100,
    blurb: 'Turns a fibre cage into a gigabit RJ45 port.', objectives: ['1.5'],
  },
  'sfp-10g-sr': {
    id: 'sfp-10g-sr', name: '10G SR multimode module', price: 60, media: ['sfp+'], connector: 'lc', mbps: 10000, wave: '850', fiber: 'mmf-om4', maxM: 400,
    blurb: '10 Gbps over OM4 multimode fibre, 850 nm, up to 400 m. Needs an SFP+ cage.', objectives: ['1.5'],
  },
  'sfp-10g-lr': {
    id: 'sfp-10g-lr', name: '10G LR single-mode module', price: 120, media: ['sfp+'], connector: 'lc', mbps: 10000, wave: '1310', fiber: 'smf-os2', maxM: 10000,
    blurb: '10 Gbps over single-mode fibre, 1310 nm, up to 10 km. Needs an SFP+ cage.', objectives: ['1.5'],
  },
});

const own = (table, id) => (Object.hasOwn(table, id) ? table[id] : null);

function lookup(table, id, what) {
  const def = own(table, id);
  if (!def) throw new Error(`Unknown ${what}: ${id}`);
  return def;
}

export const getModel = (id) => lookup(MODELS, id, 'device model');
export const getCable = (id) => lookup(CABLE_DEFS, id, 'cable');
export const getModule = (id) => lookup(MODULE_DEFS, id, 'module');

/** @returns {{type:'device'|'cable'|'module', def:object}} throws on unknown id */
export function getItem(id) {
  if (own(MODELS, id)) return { type: 'device', def: MODELS[id] };
  if (own(CABLE_DEFS, id)) return { type: 'cable', def: CABLE_DEFS[id] };
  return { type: 'module', def: getModule(id) };
}

/** Port definitions of a model, hidden ones included, in index order. */
export const getPorts = (modelId) => lookup(PORTS, modelId, 'device model');

export function getPort(modelId, portId) {
  return own(PORT_INDEX, modelId)?.get(portId) ?? null;
}

/** Everything that can be bought, in shop order. */
export function shopItems() {
  const list = (type, table) => Object.values(table).filter((def) => def.price !== null).map((def) => ({ id: def.id, type, def }));
  return [...list('device', MODELS), ...list('cable', CABLE_DEFS), ...list('module', MODULE_DEFS)];
}

/** True when the model has the capability. */
export const hasCap = (modelId, cap) => getModel(modelId).caps.includes(cap);
