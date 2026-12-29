import { E, N, S, W, door, lamp, onDesk, onWall, person, prop, rack, req, shell, sign, wall, win, workstation } from '../kit.js';

const z = 'main';
const sales1 = workstation('desk-sales-1', 'Sales desk 1', 2, 0.5, S, z);
const sales2 = workstation('desk-sales-2', 'Sales desk 2', 6.4, 0.5, S, z);
const sales3 = workstation('desk-sales-3', 'Sales desk 3', 0.5, 5.4, E, z);
const fin1 = workstation('desk-finance-1', 'Finance desk 1', 13, 0.5, S, z);
const fin2 = workstation('desk-finance-2', 'Finance desk 2', 16.2, 0.5, S, z);
const jack = (n, name, x, zz, yaw) => onWall(`jack-${n}`, `Jack ${n}, ${name}`, x, 1.1, zz, yaw, z, { accepts: ['patch'] });
const jackNames = ['sales north', 'sales west', 'sales printer', 'front desk', 'finance north', 'finance east', 'meeting room', 'finance printer'];

export const office = {
  id: 'office', order: 3, hub: false, name: 'Larkspur and Webb', client: 'Dana Webb, office manager',
  contact: person('Dana Webb', 7.6, 7.6, S, { shirt: '#6B4E8A', trousers: '#33383B', skin: '#E3B796', hair: '#8A3B1F' }),
  tagline: 'Four departments, one small block of addresses and a cupboard with a rack in it.', difficulty: 2, unlockAfter: 'cafe',
  budget: 2050, targetSpend: 1440, fee: 800,
  brief: {
    intro: 'We have outgrown the old network and head office wants it done properly this time. They gave me one line of numbers to give you: 10.20.0.0/24. They said you would know.',
    needs: [
      'Sales, finance, the server and the phones each get their own network. Everyone reaches the internet and the file server.',
      'We are hiring. Sales needs room for 100 devices, finance for 50, phones for 25 and servers for 10.',
      'Staff open files at files.larkspur.example, not at a number.',
      'The two desk phones have no power supplies. They are meant to get power from the network.',
    ],
    constraints: [
      'Head office uses everything outside 10.20.0.0/24 elsewhere, so stay inside it.',
      'Sales staff must not be able to open anything in finance.',
      'Computers and phones must get their addresses automatically.',
    ],
    notes: [
      'The wall jacks are already cabled back to the patch panel in the comms cupboard. Jack 1 is panel ports 1 and 2, jack 2 is ports 3 and 4, and so on up to jack 8.',
      'You supply the patch leads at both ends: panel to switch in the cupboard, and jack to device in the rooms.',
      'The server stands beside the rack, so it can be cabled straight to the switch. It can also run DHCP and DNS if you want it to.',
    ],
  },
  addressPlan: [
    { label: 'Your public address', value: '203.0.113.10/30' },
    { label: 'Internet gateway', value: '203.0.113.9' },
    { label: 'Inside block', value: '10.20.0.0/24, and nothing else' },
    { label: 'Room needed', value: 'Sales 100, finance 50, voice 25, servers 10' },
    { label: 'File server name', value: 'files.larkspur.example' },
    { label: 'Public DNS', value: '1.1.1.1 or 8.8.8.8' },
  ],
  objectives: ['1.7', '2.1', '2.2', '2.4', '3.4', '4.3'],
  layout: {
    sky: '#C9DCE6', ground: 'grass', sun: { color: '#FFFFFF', intensity: 1.7, dir: [0.3, 1, 0.5] }, ambient: 0.85, fog: null,
    bounds: { min: [-4, -2], max: [20, 20] },
    spawn: { pos: [6, 14.2], yaw: 0 },
    van: { pos: [11, 16.6], yaw: E },
    trayY: 2.6,
    zones: [{ id: z, name: 'Office', rect: [0, 0, 18, 12], duct: null }], zoneRuns: [],
    floors: [
      { rect: [0, 0, 11, 12], mat: 'carpet' }, { rect: [11, 0, 18, 5.5], mat: 'carpet' }, { rect: [11, 5.5, 14.8, 8.8], mat: 'vinyl' },
      { rect: [11, 8.8, 18, 12], mat: 'wood' }, { rect: [14.8, 5.5, 18, 8.8], mat: 'tile' }, { rect: [-4, 12, 20, 15], mat: 'concrete' }, { rect: [-4, 15, 20, 20], mat: 'asphalt' },
    ],
    ceilings: [{ rect: [0, 0, 18, 12], y: 2.9 }],
    walls: [
      ...shell(0, 0, 18, 12, 'brick', { n: [win(3.9, 1), win(8.8, 1.8), win(14.6, 1)], s: [win(2.6, 2.4), door(6, 1.8), win(9, 1.8), win(14.6, 2.6)], w: [win(2.6), win(10.3)] }, 2.9),
      wall(11, 0, 11, 12, 'drywall', [door(4.4), door(7.2), door(10.6)], 2.9),
      wall(11, 5.5, 18, 5.5, 'drywall', [], 2.9), wall(11, 8.8, 18, 8.8, 'drywall', [door(5.6)], 2.9), wall(14.8, 5.5, 14.8, 8.8, 'drywall', [], 2.9),
    ],
    props: [
      ...sales1.props, ...sales2.props, ...sales3.props, ...fin1.props, ...fin2.props,
      prop('cabinet', 0.35, 9.6, E), prop('counter', 3, 10.6, S), prop('plant', 8.2, 11.5, S), prop('plant', 9.6, 0.5, S), prop('whiteboard', 10.88, 2, W, { y: 1.7 }),
      prop('desk-long', 5, 5.6, S), prop('chair', 5.6, 6.4, N), prop('chair', 4.4, 4.8, S), prop('chair', 5.6, 4.8, S), prop('monitor', 5, 5.6, S, { y: 0.74 }),
      prop('cabinet', 17.65, 4, W), prop('filing', 11.5, 0.5, S), prop('plant', 14.6, 5, S),
      prop('shelf-low', 14.4, 7.2, W), prop('desk-long', 14, 10.6, S), prop('chair', 13.4, 11.4, N), prop('chair', 14.6, 11.4, N), prop('chair', 13.4, 9.8, S),
      prop('filing', 17.6, 6.2, W), prop('box-stack', 17.5, 7.4, W), prop('bookshelf', 15.4, 5.8, S),
      prop('tree', -2.2, 3, S), prop('tree', -2.4, 9, S), prop('bush', 1.4, 12.7, S), prop('bush', 9.4, 12.7, S), prop('bush', 14.6, 12.7, S), prop('street-lamp', -1, 14.6, S), prop('tree', 19.2, 4, S),
    ],
    lights: [lamp(3, 2.7, 3, '#F6F8F4', 0.9), lamp(8, 2.7, 3, '#F6F8F4', 0.9), lamp(3, 2.7, 9, '#F6F8F4', 0.9), lamp(8, 2.7, 9, '#F6F8F4', 0.9), lamp(14.5, 2.7, 2.8, '#F6F8F4', 0.9), lamp(12.8, 2.7, 7.2, '#F6F8F4', 0.9, 6), lamp(14.5, 2.7, 10.4, '#F6F8F4', 0.9)],
    mounts: [
      rack('rack-main', 'Comms rack', 12.9, 5.95, S, z, 12),
      onWall('wall-ont', 'Cupboard wall', 11.6, 1.6, 5.575, S, z, { accepts: ['isp'] }),
      onWall('wall-spare', 'Cupboard wall, east', 14.725, 1.5, 6.2, W, z),
      onDesk('shelf-server', 'Cupboard shelf, right', 14.4, 0.8, 7.5, W, z), onDesk('shelf-spare', 'Cupboard shelf, left', 14.4, 0.8, 6.95, W, z),
      ...sales1.mounts, ...sales2.mounts, ...sales3.mounts, ...fin1.mounts, ...fin2.mounts,
      onDesk('cabinet-sales', 'Sales cabinet', 0.35, 1.1, 9.6, E, z), onDesk('cabinet-finance', 'Finance cabinet', 17.65, 1.1, 4, W, z),
      onDesk('counter-front', 'Front desk', 3, 1.05, 10.6, S, z), onDesk('table-meeting', 'Meeting table', 14.4, 0.74, 10.6, N, z),
      jack(1, jackNames[0], 4.9, 0.075, S), jack(2, jackNames[1], 0.075, 6.9, E), jack(3, jackNames[2], 0.075, 8.6, E), jack(4, jackNames[3], 4.4, 11.925, N),
      jack(5, jackNames[4], 11.075, 1.8, E), jack(6, jackNames[5], 17.925, 1.8, W), jack(7, jackNames[6], 11.9, 8.875, S), jack(8, jackNames[7], 17.925, 3, W),
      onDesk('desk-injector', 'Shared table', 4.1, 0.74, 5.6, S, z),
    ],
    rf: [], labels: [sign('Comms', 10.9, 2.4, 7.2, W), sign('Finance', 10.9, 2.4, 4.4, W), sign('Meeting room', 10.9, 2.4, 10.6, W), sign('Larkspur and Webb', 6, 2.55, 12.1, S, 0.32)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'ISP fibre terminal', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.9', prefix: 30 } }, isp: { clientIp: '203.0.113.10', dhcp: false, mbps: 1000 } } },
    { id: 'panel', model: 'patch-24', mount: 'rack-main', slot: 12, name: 'Patch panel', tags: ['passive'] },
    ...jackNames.map((n, i) => ({ id: `jack${i + 1}`, model: 'jack-2', mount: `jack-${i + 1}`, name: `Jack ${i + 1} (panel ${2 * i + 1} and ${2 * i + 2})`, tags: ['passive'] })),
    { id: 'files', model: 'server-tower', mount: 'shelf-server', name: 'File server', tags: ['server'] },
    { id: 'sales-1', model: 'pc', mount: 'desk-sales-1', name: 'Sales PC 1', tags: ['sales', 'staff'] },
    { id: 'sales-2', model: 'pc', mount: 'desk-sales-2', name: 'Sales PC 2', tags: ['sales', 'staff'] },
    { id: 'sales-3', model: 'pc', mount: 'desk-sales-3', name: 'Sales PC 3', tags: ['sales', 'staff'] },
    { id: 'sales-printer', model: 'printer', mount: 'cabinet-sales', name: 'Sales printer', tags: ['sales'] },
    { id: 'finance-1', model: 'pc', mount: 'desk-finance-1', name: 'Finance PC 1', tags: ['finance', 'staff'] },
    { id: 'finance-2', model: 'pc', mount: 'desk-finance-2', name: 'Finance PC 2', tags: ['finance', 'staff'] },
    { id: 'finance-printer', model: 'printer', mount: 'cabinet-finance', name: 'Finance printer', tags: ['finance'] },
    { id: 'phone-front', model: 'phone-voip', mount: 'counter-front', name: 'Front desk phone', tags: ['voice'] },
    { id: 'phone-meeting', model: 'phone-voip', mount: 'table-meeting', name: 'Meeting room phone', tags: ['voice'] },
  ],
  links: jackNames.flatMap((_, i) => [1, 2].map((p) => ({
    id: `wall-${2 * i + p}`, cable: 'cat6', a: `jack${i + 1}:b${p}`, b: `panel:b${2 * i + p}`, removable: false }))),
  publicDns: {},
  requirements: [
    req('segments', 'separate', { groups: ['tag:sales', 'tag:finance', 'tag:server', 'tag:voice'] }, {
      label: 'Sales, finance, server and phones are on four separate networks', why: 'Separate networks can be given separate rules, and a fault in one stays there.',
      hint: 'One VLAN and one subnet for each group.', objectives: ['2.2'] }),
    req('size-sales', 'addressing', { devices: 'tag:sales', within: '10.20.0.0/24', minHosts: 100 }, {
      label: 'Sales network fits in the block and holds 100', why: 'Count the hosts before you choose the mask.',
      hint: 'A /26 holds 62 hosts. One size bigger holds 126.', objectives: ['1.7'] }),
    req('size-finance', 'addressing', { devices: 'tag:finance', within: '10.20.0.0/24', minHosts: 50 }, {
      label: 'Finance network fits in the block and holds 50', why: 'Equal slices of a /24 will not work here.',
      hint: 'Give out the biggest subnet first, then the next.', objectives: ['1.7'] }),
    req('size-voice', 'addressing', { devices: 'tag:voice', within: '10.20.0.0/24', minHosts: 25 }, {
      label: 'Phone network fits in the block and holds 25', why: 'Twenty-five phones today, with a few spare.',
      hint: 'Two to the power of the host bits, minus two, must be at least 25.', objectives: ['1.7'] }),
    req('size-server', 'addressing', { devices: 'tag:server', within: '10.20.0.0/24', minHosts: 10 }, {
      label: 'Server network fits in the block and holds 10', why: 'Small is fine for servers, but not too small.',
      hint: 'A /28 has 14 usable addresses.', objectives: ['1.7'] }),
    req('dhcp', 'addressing', { devices: ['tag:staff', 'tag:voice'], method: 'dhcp' }, {
      label: 'PCs and phones get addresses automatically', why: 'Nobody wants to type 100 addresses.',
      hint: 'One DHCP pool for each network, with the right gateway in each. If the server gives out addresses, routers need a relay (helper).', objectives: ['3.4'] }),
    req('internet', 'reach', { from: ['tag:staff', 'tag:voice'], to: 'internet' }, {
      label: 'PCs and phones reach the internet', why: 'The phone service is hosted online.',
      hint: 'Set the public address, a default route to 203.0.113.9 and NAT on the outside port.', objectives: ['2.1'] }),
    req('files', 'reach', { from: 'tag:staff', to: 'tag:server', service: 'smb' }, {
      label: 'Every PC reaches the file server', why: 'All the contracts live there.',
      hint: 'Different networks meet at a router or a layer 3 switch.', objectives: ['2.1'] }),
    req('name', 'dns', { from: 'tag:staff', name: 'files.larkspur.example', expect: 'dev:files' }, {
      label: 'files.larkspur.example finds the server', why: 'People remember names, not numbers.',
      hint: 'Add an A record, and make sure DHCP hands out the DNS server that holds it.', objectives: ['3.4'] }),
    req('wall', 'isolate', { from: 'tag:sales', to: 'tag:finance' }, {
      label: 'Sales cannot reach finance', why: 'Payroll is in there.',
      hint: 'Routers join networks. Add a rule that denies sales to finance.', objectives: ['4.3'] }),
    req('phones', 'poe', { devices: 'tag:voice' }, {
      label: 'Both phones are powered by the network', why: 'They came without power supplies.',
      hint: 'Use a PoE switch, or an injector on each phone line.', objectives: ['2.2', '2.4'] }),
    req('static-server', 'addressing', { devices: 'tag:server', method: 'static' }, {
      label: 'The server has a fixed address', why: 'The DNS record is useless if the server moves.', bonus: true,
      hint: 'Set it on the server: address, mask, gateway.', objectives: ['1.7', '3.4'] }),
    req('hardened', 'harden', { devices: ['kind:switch', 'kind:router', 'kind:firewall'], checks: ['strong-password', 'no-cleartext', 'ssh-or-https', 'snmp-safe', 'unused-ports-off'] }, {
      label: 'Network kit is hardened and unused ports are shut', why: 'An open port in a meeting room is an open door.', bonus: true,
      hint: 'The Ports tab has a button that shuts everything unused.', objectives: ['4.3'] }),
  ],
  hints: [
    'Work out the subnets on paper first, biggest to smallest. 128 + 64 + 32 + 16 addresses fit in a /24 with room to spare.',
    'A single router port can serve several VLANs through subinterfaces, but only if the switch port facing it is a trunk.',
    'If a PC gets an address starting 169.254, no DHCP server answered in its VLAN.',
    'A layer 3 switch can route between the networks, but it cannot do NAT, so you still need a router for the internet.',
  ],
  quizIds: ['q-vlsm-100', 'q-trunk-tag', 'q-apipa'],
  debrief: {
    summary: 'You cut one /24 into four subnets of different sizes (VLSM), gave each its own VLAN and joined them with a router that also says no.',
    realWorld: [
      'Allocating the largest subnet first keeps the block tidy and avoids overlaps: .0/25, .128/26, .192/27, .224/28.',
      'With one router link carrying every VLAN, traffic between departments crosses that link twice. Busy offices move routing to a layer 3 switch.',
    ],
  },
};
