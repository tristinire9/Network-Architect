import { E, N, S, W, door, gap, lamp, onCeiling, onDesk, onWall, person, prop, req, shell, sign, wall, win, workstation } from '../kit.js';

const pc = workstation('desk-office', 'Office desk', 0.55, 3.2, E, 'main');
const guestWifi = { wifi: { ssid: 'Copper Kettle Guest', psk: 'flat-white-2-go' } };
const staffWifi = { wifi: { ssid: 'Copper Kettle Staff', psk: 'beans-and-ledgers-9' } };

export const cafe = {
  id: 'cafe', order: 2, hub: false, name: 'Copper Kettle', client: 'Tom Adeyemi, cafe owner',
  contact: person('Tom Adeyemi', 5.7, 13.6, S, { shirt: '#2D5D7B', trousers: '#2B2B2B', skin: '#5C3A28', hair: '#17110E' }),
  tagline: 'Free Wi-Fi for customers, card payments for Tom, and nothing in between.', difficulty: 2, unlockAfter: 'home',
  budget: 1330, targetSpend: 1100, fee: 550,
  brief: {
    intro: 'Customers keep asking for Wi-Fi. The card company says I cannot have customers anywhere near the tills. Both of those things have to be true by Saturday.',
    needs: [
      'Both tills take card payments over the internet, and so they need to reach the payment company.',
      'The office PC needs the internet and the printer. My tablet and the fridge alarm in the kitchen use the staff Wi-Fi.',
      'Customers get the internet at every table, front window to back snug, and it should not crawl.',
    ],
    constraints: [
      'Customers must not be able to reach the tills, the office PC or the printer. Not even see them.',
      'The walls between the front, the kitchen and the back rooms are solid brick.',
      'We are in a busy terrace. The shops on both sides and the flat upstairs all have Wi-Fi, and there is a microwave in the kitchen.',
    ],
    notes: [
      'The fridge alarm is a cheap thing. It only knows 2.4 GHz, and it is too old for WPA3 on its own.',
      'Tills, PC and printer all need cables. The router, switch and access points are yours to choose.',
      'The guest network can have a password, or be open with a welcome page (captive portal) and customers kept apart (client isolation).',
    ],
  },
  addressPlan: [
    { label: 'Internet', value: 'Fibre, 500 Mbps. The address arrives by DHCP.' },
    { label: 'Payment company', value: 'pay.tillpoint.example on HTTPS' },
    { label: 'Guest Wi-Fi name', value: 'Copper Kettle Guest' },
    { label: 'Guest Wi-Fi password', value: 'flat-white-2-go (if you use one)' },
    { label: 'Staff Wi-Fi name', value: 'Copper Kettle Staff' },
    { label: 'Staff Wi-Fi password', value: 'beans-and-ledgers-9' },
    { label: 'Inside addresses', value: 'Any private range you like' },
  ],
  objectives: ['1.4', '2.2', '2.3', '4.1', '4.3'],
  layout: {
    sky: '#F3D9B1', ground: 'asphalt', sun: { color: '#FFC98A', intensity: 1.8, dir: [0.7, 0.6, 0.8] }, ambient: 0.7, fog: null,
    bounds: { min: [-4, -2], max: [12, 30] },
    spawn: { pos: [4, 24], yaw: 0 },
    van: { pos: [8.8, 26.6], yaw: E },
    trayY: 2.6,
    zones: [{ id: 'main', name: 'Cafe', rect: [0, 0, 8, 22], duct: null }],
    zoneRuns: [],
    floors: [
      { rect: [0, 11, 8, 22], mat: 'wood' }, { rect: [0, 6, 5, 11], mat: 'tile' }, { rect: [5, 6, 8, 11], mat: 'wood' },
      { rect: [0, 0, 3.6, 6], mat: 'carpet' }, { rect: [3.6, 0, 8, 6], mat: 'wood' }, { rect: [-4, 22, 12, 24.6], mat: 'concrete' }, { rect: [-4, 24.6, 12, 30], mat: 'asphalt' },
    ],
    ceilings: [{ rect: [0, 0, 8, 22], y: 2.9 }],
    walls: [
      ...shell(0, 0, 8, 22, 'brick', { s: [win(1.6, 2.2), door(4, 1.6), win(6.4, 2.2)], n: [win(6)], e: [win(3)] }, 2.9),
      wall(0, 11, 8, 11, 'brick', [door(2.6), gap(6.5, 1.8)], 2.9),
      wall(0, 6, 8, 6, 'brick', [door(2.4), door(6.5, 1.5)], 2.9),
      wall(3.6, 0, 3.6, 6, 'brick', [], 2.9),
      wall(5, 6, 5, 11, 'drywall', [], 2.9),
    ],
    props: [
      prop('counter', 1.2, 14, S), prop('counter', 3.2, 14, S), prop('espresso', 2.3, 13.95, S, { y: 1.05 }), prop('fridge', 0.5, 11.55, S),
      prop('shelf-low', 4.6, 11.35, S),
      prop('table-round', 1.6, 19.6, S), prop('chair', 0.75, 19.6, E), prop('chair', 1.6, 18.7, S),
      prop('table-round', 6.4, 17.6, S), prop('chair', 7.3, 17.6, W), prop('chair', 6.4, 16.7, S),
      prop('table-round', 6.4, 20.4, S), prop('chair', 7.3, 20.4, W), prop('table-round', 1.6, 17, S), prop('chair', 0.75, 17, E),
      prop('sofa', 7.4, 2, W), prop('table-round', 6, 2, S), prop('bookshelf', 4.6, 0.3, S), prop('plant', 7.6, 5.5, S), prop('lamp', 7.6, 0.5, S), prop('rug', 5.6, 3.8, S),
      ...pc.props, prop('cabinet', 0.35, 5, E), prop('filing', 3.2, 0.5, S), prop('desk', 1.9, 0.5, S),
      prop('fridge', 4.5, 10.4, W), prop('workbench', 0.55, 8.9, E), prop('microwave', 0.45, 9.6, E, { y: 0.9 }), prop('crate', 4.5, 6.6, S), prop('shelf-low', 4.7, 8.4, W),
      prop('plant', 0.4, 21.5, S), prop('plant', 7.6, 21.5, S), prop('bollard', 1.2, 24.4, S), prop('bollard', 6.8, 24.4, S), prop('street-lamp', -2.4, 24.2, S), prop('tree', -2.6, 21, S), prop('dumpster', 10, -0.6, S),
    ],
    lights: [lamp(2, 2.6, 19), lamp(6, 2.6, 19), lamp(4, 2.6, 14.5, '#FFD9A0', 1), lamp(2.5, 2.6, 8.5, '#F4F6F2', 0.9), lamp(6.5, 2.6, 8.5), lamp(1.8, 2.6, 3), lamp(5.8, 2.6, 3)],
    mounts: [
      onWall('wall-ont', 'Office wall, north', 0.6, 1.5, 0.075, S, 'main', { accepts: ['isp'] }),
      onDesk('desk-comms', 'Comms table, left', 1.55, 0.74, 0.5, S, 'main'), onDesk('desk-comms-2', 'Comms table, right', 2.2, 0.74, 0.5, S, 'main', {}),
      onWall('wall-comms', 'Office wall, east', 3.525, 1.5, 2.2, W, 'main'), onWall('wall-comms-2', 'Office wall, east, lower', 3.525, 1.1, 2.2, W, 'main'),
      onDesk('counter-till-1', 'Counter, left', 1, 1.05, 14, S, 'main'), onDesk('counter-till-2', 'Counter, right', 3.4, 1.05, 14, S, 'main'),
      onDesk('counter-spare', 'Counter, by the coffee machine', 1.6, 1.05, 14, S, 'main'),
      onDesk('counter-tablet', 'Back shelf', 4.6, 0.8, 11.35, S, 'main'),
      ...pc.mounts, onDesk('cabinet-printer', 'Office cabinet', 0.35, 1.1, 5, E, 'main'),
      onDesk('table-window', 'Window table', 1.6, 0.74, 19.6, S, 'main'), onDesk('table-middle', 'Middle table', 6.4, 0.74, 17.6, S, 'main'),
      onDesk('table-snug', 'Snug table', 6, 0.74, 2, S, 'main'),
      onWall('wall-fridge', 'Kitchen wall by the fridge', 4.925, 1.5, 9.4, W, 'main'),
      onCeiling('ceil-front', 'Front room ceiling', 4, 2.9, 16.8, S, 'main'), onCeiling('ceil-passage', 'Passage ceiling', 6.5, 2.9, 8.5, S, 'main'),
      onCeiling('ceil-snug', 'Snug ceiling', 5.8, 2.9, 3.4, S, 'main'),
    ],
    rf: [
      { pos: [-3, 1.8, 15], band: '2.4', channel: 6, width: 20, dbm: 20, label: 'Barber next door' },
      { pos: [11, 1.8, 9], band: '2.4', channel: 11, width: 20, dbm: 20, label: 'Bakery next door' },
      { pos: [4, 5, 10], band: '5', channel: 36, width: 80, dbm: 20, label: 'Flat upstairs' },
      { pos: [0.45, 1, 9.6], band: '2.4', channel: 9, width: 20, dbm: 14, label: 'Microwave oven' },
    ],
    labels: [sign('Copper Kettle', 4, 2.65, 22.1, S, 0.4), sign('Snug', 6.5, 2.4, 6.1, S), sign('Office', 2.4, 2.4, 6.1, S), sign('Kitchen', 2.6, 2.4, 11.1, S)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'Fibre ONT', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.5', prefix: 30 } }, isp: { clientIp: '203.0.113.6', dhcp: true, mbps: 500 } } },
    { id: 'till-1', model: 'pos', mount: 'counter-till-1', name: 'Till 1', tags: ['till'] },
    { id: 'till-2', model: 'pos', mount: 'counter-till-2', name: 'Till 2', tags: ['till'] },
    { id: 'office-pc', model: 'pc', mount: 'desk-office', name: 'Office PC', tags: ['office'] },
    { id: 'printer', model: 'printer', mount: 'cabinet-printer', name: 'Printer', tags: ['office'] },
    { id: 'staff-tablet', model: 'tablet', mount: 'counter-tablet', name: "Tom's tablet", tags: ['staff', 'wifi'], config: staffWifi },
    { id: 'fridge-alarm', model: 'sensor', mount: 'wall-fridge', name: 'Fridge alarm', tags: ['staff', 'wifi'], config: staffWifi },
    { id: 'guest-tablet', model: 'tablet', mount: 'table-window', name: 'Tablet at the window table', tags: ['guest', 'wifi'], config: guestWifi },
    { id: 'guest-phone', model: 'mobile', mount: 'table-middle', name: 'Phone at the middle table', tags: ['guest', 'wifi'], config: guestWifi },
    { id: 'guest-laptop', model: 'laptop', mount: 'table-snug', name: 'Laptop in the snug', tags: ['guest', 'wifi'], config: guestWifi },
  ],
  links: [], publicDns: { 'pay.tillpoint.example': '198.51.100.90' },
  requirements: [
    req('payments', 'reach', { from: 'tag:till', to: 'name:pay.tillpoint.example', service: 'https' }, {
      label: 'Both tills reach the payment company', why: 'No payments, no cafe.',
      hint: 'Each till needs a cable, an address, a gateway and a DNS server.', objectives: ['1.4', '3.4'] }),
    req('office', 'reach', { from: 'dev:office-pc', to: ['dev:printer', 'name:www.example.com'], service: 'http' }, {
      label: 'Office PC reaches the printer and the internet', why: 'Tom does the books on Sunday nights.',
      hint: 'Keep the PC and the printer in the same network.', objectives: ['1.7'] }),
    req('staff', 'reach', { from: 'tag:staff', to: 'name:cloud.example.com', service: 'https' }, {
      label: "Tom's tablet and the fridge alarm are online", why: 'The alarm sends a message if the fridge warms up.',
      hint: 'The alarm is 2.4 GHz only and cannot do pure WPA3. Check both on the staff Wi-Fi.', objectives: ['2.3'] }),
    req('guests', 'reach', { from: 'tag:guest', to: 'name:www.example.com', service: 'https' }, {
      label: 'Guests reach the internet', why: 'They stay longer and buy cake.',
      hint: 'Guests need their own DHCP range and gateway, and NAT on the way out.', objectives: ['2.3', '3.4'] }),
    req('guest-wall', 'isolate', { from: 'tag:guest', to: ['tag:till', 'tag:office'] }, {
      label: 'Guests cannot reach the tills, office PC or printer', why: 'Card rules require payment kit to be kept apart from public networks.',
      hint: 'A separate VLAN is not enough on its own. The router joins networks together unless a rule stops it.', objectives: ['4.1', '4.3'] }),
    req('guest-subnet', 'separate', { groups: ['tag:guest', 'tag:till'] }, {
      label: 'Guests and tills are on separate networks', why: 'Different VLANs and subnets keep broadcasts and snooping apart.',
      hint: 'Put tills and guests in different VLANs, each with its own subnet.', objectives: ['2.2', '4.3'] }),
    req('signal', 'wifi', { clients: 'tag:wifi', minRssi: -67, minMbps: 50 }, {
      label: 'Strong Wi-Fi everywhere: -67 dBm and 50 Mbps', why: 'The snug is behind two brick walls.',
      hint: 'Walk to each table and press V. Two access points, or one in a very good place.', objectives: ['2.3', '5.4'] }),
    req('channels', 'clean', { codes: ['channel-overlap'] }, {
      label: 'No channel overlap', why: 'Neighbours on the same channel share the airtime with you.', bonus: true,
      hint: 'Look at the analyser on both bands. On 2.4 GHz only channels 1, 6 and 11 keep out of each other\'s way.', objectives: ['2.3', '5.4'] }),
    req('guest-safe', 'harden', { devices: ['kind:ap', 'kind:wifi-router'], checks: ['wifi-strong', 'strong-password', 'no-cleartext'] }, {
      label: 'Wi-Fi kit is locked down', why: 'Each Wi-Fi network needs a strong password, or a captive portal with client isolation. The access points need one too.', bonus: true,
      hint: 'Open guest Wi-Fi only counts if portal and isolation are both on. Change the factory password on each access point.', objectives: ['4.3'] }),
  ],
  hints: [
    'Think of it as three networks sharing the same cables: tills, staff and guests.',
    'An access point can offer two Wi-Fi names at once. Each name goes to its own VLAN, so the switch port behind it must be a trunk.',
    'On a plain router, add a rule from the guest network to the tills and office that denies everything, and keep it above any allow.',
    'Two access points on the same 2.4 GHz channel interfere with each other. You can switch a radio off.',
  ],
  quizIds: ['q-guest-vlan', 'q-24-channels', 'q-captive-portal'],
  debrief: {
    summary: 'One set of cables carried three separate networks. VLANs kept them apart on the switch, and firewall rules kept them apart at the router. You need both.',
    realWorld: [
      'Payment card rules (PCI DSS) reward this design. Systems on a properly segmented network can be left out of the audit.',
      'In the 2.4 GHz band only channels 1, 6 and 11 do not overlap. In busy streets it is often better to send everything that can use it to 5 GHz.',
    ],
  },
};
