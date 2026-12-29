import { E, N, S, W, door, gap, lamp, onCeiling, onDesk, onWall, person, prop, rack, req, shell, sign, wall, win, workstation } from '../kit.js';

const pc1 = workstation('desk-office-1', 'Office desk 1', 4, 0.5, S, 'office');
const pc2 = workstation('desk-office-2', 'Office desk 2', 6.8, 0.5, S, 'office');
const gate = workstation('desk-gate', 'Gatehouse desk', 59, 6.5, W, 'gate');
const scanWifi = { wifi: { ssid: 'Quayside Scan', psk: 'forklift-harbour-60' } };
const racking = [3.6, 7.6, 14.2, 18.2].flatMap((z) => [15, 17.7, 20.4, 23.1, 25.8].map((x) => prop('pallet-rack', x, z, S)));

export const warehouse = {
  id: 'warehouse', order: 5, hub: false, name: 'Quayside Freight', client: 'Ines Duarte, operations',
  contact: person('Ines Duarte', 5.4, 7.4, S, { shirt: '#D98C1F', trousers: '#2F3A40', skin: '#C08A64', hair: '#1D1613', hat: '#F4C21B' }),
  tagline: 'Steel shelves, a very noisy conveyor and a gatehouse 180 metres away.', difficulty: 3, unlockAfter: 'school',
  budget: 4400, targetSpend: 3640, fee: 1600,
  brief: {
    intro: 'Somebody ran a cable to the gatehouse last year. It never worked. They also ran one past the conveyor, and that one works when the conveyor does not.',
    needs: [
      'The gatehouse is 180 metres away through the duct. It needs a proper gigabit connection to the stock system.',
      'Handheld scanners need solid Wi-Fi everywhere in the hall, in among the steel racking.',
      'Three cameras in the hall and one at the gate. No power sockets near any of them.',
      'The conveyor controller must reach the stock system at full speed with no errors, while the machinery is running.',
      'It all has to cope at once: every camera, every scanner and the stock copy to the picking server.',
    ],
    constraints: [
      'Copper Ethernet is only good for 100 metres. The duct to the gatehouse is already full of other people\'s mistakes.',
      'The conveyor bay throws out a lot of electrical noise. Ordinary unshielded cable that ends in there picks it up.',
      'The scanners must be on their own network, away from the office PCs.',
    ],
    notes: [
      'There are three racks\' worth of places to put things: one in the office, one in the hall and one in the gatehouse. The cable routes between buildings are already there.',
      'Both servers have a copper port (1 Gbps) and an SFP+ cage (10 Gbps). A direct attach cable (DAC) fits SFP+ cages up to 7 metres apart.',
      'Fibre needs a matching module at both ends: short range (SR, SX) goes with multimode, long range (LR, LX) with single-mode.',
      'The scanners are older and cannot use WPA3 on its own. They already know the Wi-Fi name and password below.',
    ],
  },
  addressPlan: [
    { label: 'Internet', value: 'Fibre, 1 Gbps. The address arrives by DHCP.' },
    { label: 'Scanner Wi-Fi', value: 'Quayside Scan / forklift-harbour-60' },
    { label: 'Inside addresses', value: 'Any private range you like' },
    { label: 'Office to hall', value: 'About 40 m of cable' },
    { label: 'Office to gatehouse', value: 'More than 180 m of cable' },
    { label: 'Camera traffic', value: '25 Mbps each' },
    { label: 'Stock copy', value: '400 Mbps, all day' },
  ],
  objectives: ['1.5', '2.3', '2.4', '5.2', '5.4'],
  layout: {
    sky: '#B9C2C4', ground: 'asphalt', sun: { color: '#E8EEF0', intensity: 1.3, dir: [0.3, 1, 0.4] }, ambient: 0.9, fog: [45, 110],
    bounds: { min: [-4, -3], max: [66, 28] },
    spawn: { pos: [5, 14.6], yaw: 0 },
    van: { pos: [0.6, 14.4], yaw: S },
    trayY: 2.6,
    zones: [
      { id: 'office', name: 'Office', rect: [0, 0, 10, 10], duct: [9.6, 2.6, 5] },
      { id: 'hall', name: 'Racking hall', rect: [10, 0, 30, 22], duct: [10.4, 2.6, 5] },
      { id: 'plant', name: 'Conveyor bay', rect: [30, 0, 40, 22], duct: [30.4, 2.6, 11], emi: true },
      { id: 'gate', name: 'Gatehouse', rect: [55, 3, 60, 10], duct: [55.4, 2.2, 8.6] },
    ],
    zoneRuns: [
      { a: 'office', b: 'hall', lengthM: 18 }, { a: 'office', b: 'gate', lengthM: 180 }, { a: 'hall', b: 'gate', lengthM: 190 },
      { a: 'hall', b: 'plant', lengthM: 3 }, { a: 'office', b: 'plant', lengthM: 40 }, { a: 'plant', b: 'gate', lengthM: 200 },
    ],
    floors: [{ rect: [0, 0, 10, 10], mat: 'carpet' }, { rect: [10, 0, 40, 22], mat: 'concrete' }, { rect: [55, 3, 60, 10], mat: 'vinyl' }],
    ceilings: [{ rect: [0, 0, 10, 10], y: 2.9 }, { rect: [10, 0, 40, 22], y: 6 }, { rect: [55, 3, 60, 10], y: 2.6 }],
    walls: [
      wall(0, 0, 10, 0, 'brick', [win(4), win(7)], 2.9), wall(0, 0, 0, 10, 'brick', [win(6)], 2.9), wall(0, 10, 10, 10, 'brick', [door(5, 1.6), win(8)], 2.9),
      wall(10, 0, 40, 0, 'metal', [], 6), wall(10, 22, 40, 22, 'metal', [{ at: 10, w: 4, h: 4, sill: 0, type: 'gap' }], 6), wall(40, 0, 40, 22, 'metal', [door(11, 1.6)], 6),
      wall(10, 0, 10, 22, 'metal', [door(7.4, 1.5)], 6),
      wall(30, 0, 30, 22, 'glass', [gap(11, 4)], 3),
      ...shell(55, 3, 60, 10, 'brick', { w: [door(2.4), win(5)], s: [win(2.5)], n: [win(2.5)] }, 2.7),
    ],
    props: [
      ...pc1.props, ...pc2.props, ...gate.props, ...racking,
      prop('filing', 9.5, 0.5, S), prop('desk-long', 7.6, 7.2, S), prop('plant', 0.5, 9.4, S), prop('cabinet', 0.4, 4, E), prop('shelf-low', 9.7, 3.2, W),
      prop('crate', 12.4, 2.2, S), prop('crate', 28.6, 2.2, S), prop('crate', 12.4, 20.4, S), prop('crate', 28.6, 20.4, S), prop('crate', 20.4, 9.6, S),
      prop('pallet', 13, 11.4, S), prop('forklift', 27.8, 13, S), prop('box-stack', 11.2, 13, S), prop('box-stack', 11.2, 14, S), prop('cabinet', 10.35, 12, E),
      prop('conveyor', 34, 4, S), prop('conveyor', 34, 6.4, S), prop('conveyor', 34, 16, S), prop('conveyor', 34, 18.4, S), prop('workbench', 39.4, 7.6, W),
      prop('pallet', 38.6, 2, S), prop('pallet', 38.8, 19.4, S), prop('bollard', 31.2, 8.4, S), prop('bollard', 31.2, 13.6, S),
      prop('filing', 59.5, 9.4, W), prop('shelf-low', 57, 9.7, N),
      prop('tree', 62.6, 1, S), prop('tree', 63.4, 13, S), prop('fence', 57, 0.6, S), prop('fence', 59, 0.6, S), prop('fence', 52, 0.6, S), prop('street-lamp', 50, 13, S), prop('street-lamp', 44, 2, S), prop('bollard', 53.6, 4.2, S), prop('dumpster', 45, 18.6, S),
      prop('pallet', 47, 6, E), prop('box-stack', 48.6, 6.2, S),
    ],
    lights: [lamp(3, 2.7, 5, '#F2F4EE', 1), lamp(7, 2.7, 5, '#F2F4EE', 1), lamp(13, 5.6, 11, '#F2F4EE', 1.3, 16), lamp(20, 5.6, 5.6, '#F2F4EE', 1.3, 16), lamp(20, 5.6, 16.2, '#F2F4EE', 1.3, 16), lamp(27, 5.6, 11, '#F2F4EE', 1.3, 16), lamp(35, 5.6, 5, '#FFE0A8', 1.2, 14), lamp(35, 5.6, 17, '#FFE0A8', 1.2, 14), lamp(57.5, 2.4, 6.5, '#F2F4EE', 1)],
    mounts: [
      rack('rack-office', 'Office rack', 1.2, 0.5, S, 'office', 14), rack('rack-hall', 'Hall rack', 10.5, 9.4, E, 'hall', 12), rack('rack-gate', 'Gatehouse rack', 55.5, 9.4, N, 'gate', 8),
      onWall('wall-ont', 'Office wall', 0.075, 1.5, 1.8, E, 'office', { accepts: ['isp'] }),
      ...pc1.mounts, ...pc2.mounts, ...gate.mounts,
      onDesk('bench-conveyor', 'Conveyor bay bench', 39.4, 0.9, 7.6, W, 'plant'),
      onDesk('scan-nw', 'Crate, north west', 12.4, 0.8, 2.2, S, 'hall'), onDesk('scan-ne', 'Crate, north east', 28.6, 0.8, 2.2, S, 'hall'), onDesk('scan-sw', 'Crate, south west', 12.4, 0.8, 20.4, N, 'hall'), onDesk('scan-se', 'Crate, south east', 28.6, 0.8, 20.4, N, 'hall'), onDesk('scan-mid', 'Crate, middle aisle', 20.4, 0.8, 9.6, S, 'hall'),
      onWall('cam-dock', 'Wall by the loading door', 17, 2.8, 21.925, N, 'hall'), onWall('cam-west', 'Hall wall, west', 10.075, 2.8, 18, E, 'hall'), onWall('cam-north', 'Hall wall, north', 28.4, 2.8, 0.075, S, 'hall'),
      onWall('cam-gate', 'Outside the gatehouse', 54.925, 2.4, 9, W, 'gate'),
      onCeiling('ceil-middle', 'Bracket over the middle aisle', 20.4, 4.2, 11.2, S, 'hall'), onCeiling('ceil-north', 'Bracket over the north aisle', 20.4, 4.2, 5.6, S, 'hall'), onCeiling('ceil-south', 'Bracket over the south aisle', 20.4, 4.2, 16.2, S, 'hall'),
      onCeiling('ceil-west', 'Bracket by the office door', 12.6, 4.2, 11, S, 'hall'), onCeiling('ceil-east', 'Bracket by the conveyor bay', 28.6, 4.2, 11, S, 'hall'),
      onWall('wall-hall', 'Hall wall by the rack', 10.075, 1.4, 10.6, E, 'hall'), onDesk('shelf-gate', 'Gatehouse shelf', 57, 0.8, 9.7, N, 'gate'), onWall('wall-gate', 'Gatehouse wall', 56.4, 1.5, 9.925, N, 'gate'),
    ],
    rf: [
      { pos: [35, 1, 11], band: '2.4', channel: 6, width: 40, dbm: 20, label: 'Conveyor drives (noise)' },
      { pos: [30, 3, 34], band: '5', channel: 36, width: 80, dbm: 23, label: 'Boatyard next door' },
    ],
    labels: [sign('Office', 5, 2.55, 10.1, S, 0.26), sign('Racking hall', 9.9, 2.4, 7.4, W, 0.2), sign('Conveyor bay: electrical noise', 29.9, 3.3, 11, W, 0.3), sign('Gatehouse', 54.9, 2.35, 5.4, W, 0.24), sign('Quayside Freight', 20, 5, 22.1, S, 0.7)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'Fibre ONT', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.25', prefix: 30 } }, isp: { clientIp: '203.0.113.26', dhcp: true, mbps: 1000 } } },
    { id: 'stock', model: 'server-rack', mount: 'rack-office', slot: 4, name: 'Stock system', tags: ['server'], config: { services: ['smb', 'https', 'sql'], l3: { eth0: { dhcp: true }, xe0: { dhcp: true } } } },
    { id: 'picking', model: 'server-rack', mount: 'rack-hall', slot: 4, name: 'Picking server', tags: ['server'], config: { services: ['smb', 'https', 'sql'], l3: { eth0: { dhcp: true }, xe0: { dhcp: true } } } },
    { id: 'office-1', model: 'pc', mount: 'desk-office-1', name: 'Office PC 1', tags: ['office'] },
    { id: 'office-2', model: 'pc', mount: 'desk-office-2', name: 'Office PC 2', tags: ['office'] },
    { id: 'gate-pc', model: 'pc', mount: 'desk-gate', name: 'Gatehouse PC', tags: ['gate'] },
    { id: 'conveyor', model: 'pc', mount: 'bench-conveyor', name: 'Conveyor controller', tags: ['plant'] },
    ...[['nw', 'north west'], ['ne', 'north east'], ['sw', 'south west'], ['se', 'south east'], ['mid', 'middle aisle']].map(([k, n], i) => (
      { id: `scanner-${i + 1}`, model: 'scanner', mount: `scan-${k}`, name: `Scanner, ${n}`, tags: ['scanner', 'wifi'], config: scanWifi })),
    { id: 'cam-dock', model: 'camera-ptz', mount: 'cam-dock', name: 'Loading door camera', tags: ['camera'] },
    { id: 'cam-west', model: 'camera-ptz', mount: 'cam-west', name: 'West wall camera', tags: ['camera'] },
    { id: 'cam-north', model: 'camera-ptz', mount: 'cam-north', name: 'North wall camera', tags: ['camera'] },
    { id: 'cam-gate', model: 'camera-ptz', mount: 'cam-gate', name: 'Gate camera', tags: ['camera'] },
  ],
  links: [], publicDns: {},
  requirements: [
    req('gatehouse', 'throughput', { from: 'dev:gate-pc', to: 'dev:stock', minMbps: 900, service: 'https' }, {
      label: 'Gatehouse reaches the stock system at 900 Mbps', why: 'Lorries queue while the gate PC thinks.',
      hint: 'At 180 m only fibre will do. The module, the wavelength and the glass must all match.', objectives: ['1.5', '5.2'] }),
    req('conveyor', 'throughput', { from: 'dev:conveyor', to: 'dev:stock', minMbps: 900, service: 'https' }, {
      label: 'Conveyor controller runs at 900 Mbps next to the machinery', why: 'Retries slow the line down.',
      hint: 'Shielded copper shrugs off electrical noise. So does fibre.', objectives: ['1.5', '5.2'] }),
    req('scan-signal', 'wifi', { clients: 'tag:scanner', minRssi: -67, minMbps: 50, security: ['wpa2-psk', 'wpa2-wpa3'] }, {
      label: 'Scanners hold -67 dBm in every corner of the hall', why: 'A dropped scan is a lost pallet.',
      hint: 'Steel racking costs about 6 dB each time the signal crosses it. Try several access points, or a high-gain one.', objectives: ['2.3'] }),
    req('scan-net', 'separate', { groups: ['tag:scanner', 'tag:office'] }, {
      label: 'Scanners are on their own network', why: 'Old handhelds should not share a network with payroll.',
      hint: 'A VLAN for the scanner Wi-Fi, carried on every trunk between the access points and the router.', objectives: ['2.2'] }),
    req('scan-stock', 'reach', { from: 'tag:scanner', to: 'dev:stock', service: 'https' }, {
      label: 'Scanners reach the stock system', why: 'Separate, but not cut off.',
      hint: 'Two networks need a router between them.', objectives: ['2.1'] }),
    req('cam-power', 'poe', { devices: ['tag:camera', 'kind:ap'] }, {
      label: 'All cameras and access points have power', why: 'Motorised cameras need PoE+.',
      hint: 'The gatehouse needs its own source of PoE. Power does not travel down fibre.', objectives: ['2.4'] }),
    req('online', 'reach', { from: ['tag:office', 'dev:gate-pc'], to: 'name:www.example.com', service: 'https' }, {
      label: 'Office and gatehouse PCs are online', why: 'Customs paperwork is all on the web now.',
      hint: 'DHCP outside, NAT, and DNS for the PCs.', objectives: ['3.4'] }),
    req('busy', 'load', { flows: [{ from: 'tag:camera', to: 'dev:stock', mbps: 25 }, { from: 'tag:scanner', to: 'dev:stock', mbps: 5 }, { from: 'dev:stock', to: 'dev:picking', mbps: 400 }, { from: 'dev:gate-pc', to: 'dev:stock', mbps: 100 }] }, {
      label: 'Everything at once: cameras, scanners, gate and stock copy', why: 'Monday mornings are like this.',
      hint: 'Find the slowest link on the busiest path.', objectives: ['5.4'] }),
    req('ten-gig', 'throughput', { from: 'dev:stock', to: 'dev:picking', minMbps: 10000, service: 'smb' }, {
      label: '10 Gbps between the stock system and the picking server', why: 'The nightly copy finishes before the morning shift.', bonus: true,
      hint: 'Every hop must be 10 Gbps: server, switch, fibre, switch, server. Keep both servers in one network so the copy does not go through the router.', objectives: ['1.5', '5.4'] }),
    req('tidy', 'clean', { codes: ['crc-errors', 'emi', 'duplex-mismatch', 'channel-overlap', 'weak-signal'] }, {
      label: 'No physical errors and no radio overlap left behind', why: 'Small errors become big phone calls.', bonus: true,
      hint: 'Check the issues list on the results sheet. The boatyard next door uses channel 36.', objectives: ['5.2', '5.4'] }),
  ],
  hints: [
    'Three buildings, three switches: this is an extended star with the office in the middle.',
    'Single-mode with LX modules and multimode with SX modules both reach the gatehouse at 1 Gbps. Mixing them does not.',
    'Only the ends of a cable decide whether it picks up noise in the conveyor bay. Use Cat 6A for anything that ends there.',
    'If the 10 Gbps link comes up at 1 Gbps, check for a 1 Gbps module in an SFP+ cage.',
  ],
  quizIds: ['q-om4-lx', 'q-emi', 'q-copper-100'],
  debrief: {
    summary: 'You matched each run to its medium: copper for short and clean, shielded copper for noise, fibre for distance, and a DAC inside the rack.',
    realWorld: [
      'Fibre carries light, not electricity, so it ignores electrical noise and does not join the earths of two buildings together.',
      'The most common fibre fault is a dirty connector. The second is one end with the wrong module.',
    ],
  },
};
