import { E, N, S, W, door, lamp, onDesk, person, prop, rack, req, shell, sign } from '../kit.js';

const letters = ['a', 'b', 'c'];
const nic = { eth0: null, xe0: { dhcp: true } };
const server = (k, n, slot, name, storage) => ({
  id: `srv-${k}${n}`, model: 'server-rack', mount: `rack-${k}`, slot, name, tags: ['server', `rack-${k}`, storage ? 'storage' : 'compute'],
  config: { l3: nic, services: storage ? ['ssh', 'iscsi'] : ['ssh', 'https'] },
});
const flow = (a, b) => ({ from: `dev:srv-${a}`, to: `dev:srv-${b}`, mbps: 3500 });

export const datacentre = {
  id: 'datacentre', order: 9, hub: false, name: 'Northline Hall 3', client: 'Yuki Tanaka, hosting',
  contact: person('Yuki Tanaka', 4, 6.6, E, { shirt: '#3A4144', trousers: '#22282B', skin: '#E6BE9C', hair: '#141414' }),
  tagline: 'Six servers, four racks, and no acceptable reason for any of it to stop.', difficulty: 5, unlockAfter: 'branches',
  budget: 42500, targetSpend: 35200, fee: 6000,
  brief: {
    intro: 'Hall 3 is empty apart from six servers and a provider handoff. Halls 1 and 2 were built like offices and we spend our lives waiting for spanning tree. Not this time.',
    needs: [
      'Any server talks to any other at 10 Gbps, whichever racks they are in, even when they all talk at once.',
      'Each rack is its own subnet. Move a server between racks and it gets a new address. That is fine by us.',
      'Every server reaches the internet through a firewall in the network rack.',
      'The management PC on the crash cart can reach every server.',
    ],
    constraints: [
      'Any one link between a rack and the core can fail. So can any one core switch. No server may lose touch with another.',
      'Traffic never splits evenly between links. Leave headroom: links between switches should be faster than links to servers.',
      'The ready-made cables here are direct attach (DAC). They reach 7 metres at most, which is plenty for four racks in a row.',
    ],
    notes: [
      'Racks A, B and C hold two servers each, with room for a top-of-rack switch and a UPS. Rack D is for the core and the firewall. Put core switches there.',
      'The servers use their 10 Gbps port, xe0. It is set to DHCP, but you can give them fixed addresses.',
      'The provider handoff in rack D has a 10 Gbps long-range module fitted (SFP+ LR, 1310 nm). It needs the same module and single-mode fibre at your end.',
      'Storage traffic likes big frames. If you can get a 9000-byte MTU working between the storage and compute servers, do. Every device on the way has to agree, and so should anything else that shares a link with them.',
    ],
  },
  addressPlan: [
    { label: 'Your public address', value: '203.0.113.66/30' },
    { label: 'Internet gateway', value: '203.0.113.65' },
    { label: 'Inside block', value: '10.90.0.0/16, divide it as you like' },
    { label: 'Storage servers', value: 'Server A2 and server C2' },
    { label: 'Public DNS', value: '1.1.1.1 or 8.8.8.8' },
  ],
  objectives: ['1.6', '1.8', '2.1', '3.3', '5.4'],
  layout: {
    sky: '#20282B', ground: 'concrete', sun: { color: '#DDEBE6', intensity: 0.7, dir: [0.2, 1, 0.5] }, ambient: 0.75, fog: null,
    bounds: { min: [-1, -1], max: [15, 15] },
    spawn: { pos: [6.6, 12.6], yaw: 0 }, van: null, trayY: 2.6,
    zones: [{ id: 'hall', name: 'Hall 3', rect: [0, 0, 14, 11], duct: null }], zoneRuns: [],
    floors: [{ rect: [0, 0, 14, 11], mat: 'raised' }, { rect: [4, 11, 9.2, 14], mat: 'concrete' }],
    ceilings: [{ rect: [0, 0, 14, 11], y: 3.4 }, { rect: [4, 11, 9.2, 14], y: 2.9 }],
    walls: [
      ...shell(0, 0, 14, 11, 'concrete', { s: [door(6.6, 1.6)] }, 3.4),
      ...shell(4, 11, 9.2, 14, 'drywall', {}, 2.9).slice(1),
    ],
    props: [
      prop('crac', 0.7, 3, E), prop('crac', 0.7, 5, E), prop('crac', 13.3, 3, W), prop('crac', 13.3, 5, W),
      prop('cable-tray', 5.6, 4.4, S, { y: 2.7 }), prop('cable-tray', 7.6, 4.4, S, { y: 2.7 }),
      prop('tool-chest', 9.4, 5.6, W), prop('stool', 10.2, 6.3, S), prop('desk', 12.6, 10.4, N), prop('monitor', 12.6, 10.5, N, { y: 0.74 }), prop('box-stack', 1, 10.4, N), prop('box-stack', 1.9, 10.4, N), prop('crate', 0.7, 9.2, E),
      prop('filing', 4.6, 13.4, E), prop('plant', 8.7, 13.5, S), prop('whiteboard', 9.8, 10.88, N, { y: 1.6 }), prop('cabinet', 2.8, 0.4, S), prop('cabinet', 11, 0.4, S),
    ],
    lights: [lamp(3.5, 3.1, 6.4, '#E6F2EE', 1.3, 9), lamp(7, 3.1, 6.4, '#E6F2EE', 1.5, 9), lamp(10.5, 3.1, 6.4, '#E6F2EE', 1.3, 9), lamp(7, 3.1, 2, '#E6F2EE', 1, 9), lamp(9.6, 2.2, 6.4, '#FFC46B', 0.9, 5), lamp(6.6, 2.6, 12.6, '#FFC46B', 1, 6), lamp(12.4, 2.4, 9.8, '#FFC46B', 0.8, 5)],
    mounts: [
      ...letters.map((k, i) => rack(`rack-${k}`, `Rack ${k.toUpperCase()}`, 5 + i * 0.8, 4.4, S, 'hall', 20)), rack('rack-d', 'Rack D (network)', 7.4, 4.4, S, 'hall', 20),
      onDesk('cart', 'Crash cart', 9.4, 1, 5.6, W, 'hall'),
    ],
    rf: [], labels: [...letters.map((k, i) => sign(k.toUpperCase(), 5 + i * 0.8, 2.25, 4.75, S, 0.24)), sign('D', 7.4, 2.25, 4.75, S, 0.24), sign('Hall 3', 6.6, 2.4, 11.1, S, 0.3)],
  },
  devices: [
    { id: 'isp', model: 'isp-10g', mount: 'rack-d', slot: 20, name: 'Provider handoff', tags: ['isp'], locked: true, modules: { xe1: 'sfp-10g-lr' },
      config: { l3: { xe1: { ip: '203.0.113.65', prefix: 30 } }, isp: { clientIp: '203.0.113.66', dhcp: false, mbps: 10000 } } },
    server('a', 1, 12, 'Server A1', false), server('a', 2, 13, 'Server A2 (storage)', true),
    server('b', 1, 12, 'Server B1', false), server('b', 2, 13, 'Server B2', false),
    server('c', 1, 12, 'Server C1', false), server('c', 2, 13, 'Server C2 (storage)', true),
    { id: 'mgmt-pc', model: 'pc', mount: 'cart', name: 'Management PC', tags: ['mgmt'] },
  ],
  links: [], publicDns: {},
  requirements: [
    req('ten', 'throughput', { from: 'tag:server', to: 'tag:server', minMbps: 10000, service: 'ssh' }, {
      label: 'Every server reaches every other at 10 Gbps', why: 'East-west traffic is most of what a data centre does.',
      hint: 'DACs from xe0 to the rack switch, 100 Gbps from there to the core, and a route to every rack.', objectives: ['1.6', '2.1'] }),
    req('racks', 'separate', { groups: letters.map((k) => `tag:rack-${k}`) }, {
      label: 'Each rack is its own subnet', why: 'A fault in one rack stays in it, and nothing has to be blocked to prevent loops.',
      hint: 'The rack switch is the gateway for its own servers. Links to the core are routed ports.', objectives: ['1.6', '1.7'] }),
    req('links', 'resilient', { from: 'tag:server', to: 'tag:server', fail: ['link'], exclude: ['kind:firewall', 'kind:router'] }, {
      label: 'Any one switch-to-switch link can fail', why: 'Somebody will unplug the wrong one.',
      hint: 'Two links up from each rack, to two different core switches. OSPF finds the way round.', objectives: ['3.3', '2.1'] }),
    req('cores', 'resilient', { from: 'tag:server', to: 'tag:server', fail: ['device'], exclude: ['mount:rack-a', 'mount:rack-b', 'mount:rack-c', 'kind:firewall', 'kind:router'] }, {
      label: 'Any one core switch in rack D can fail', why: 'Core switches need updates, and updates mean reboots.',
      hint: 'One spine passes every other test. This is the one it fails.', objectives: ['3.3', '1.6'] }),
    req('busy', 'load', { flows: [flow('a1', 'b1'), flow('b1', 'a1'), flow('a2', 'b2'), flow('b2', 'a2'), flow('a1', 'c1'), flow('c1', 'a1'), flow('a2', 'c2'), flow('c2', 'a2'), flow('b1', 'c1'), flow('c1', 'b1'), flow('b2', 'c2'), flow('c2', 'b2')] }, {
      label: 'All racks at once, with headroom', why: 'Equal-cost paths share flows by a hash, not evenly. A core that only just adds up will not.',
      hint: 'If a link between switches is over capacity, make the links faster, not only more numerous.', objectives: ['5.4', '1.6'] }),
    req('internet', 'reach', { from: 'tag:server', to: 'internet' }, {
      label: 'Every server reaches the internet through the firewall', why: 'Updates, backups and customers.',
      hint: 'The firewall needs a default route out, NAT, routes to the racks and a rule. OSPF can pass the default route to the rest.', objectives: ['2.1', '4.3'] }),
    req('manage', 'reach', { from: 'dev:mgmt-pc', to: 'tag:server', service: 'ssh' }, {
      label: 'The management PC reaches every server over SSH', why: 'Yuki would like to sit down.',
      hint: 'The PC has a copper port. The firewall has four of those, or fit a copper module (SFP-T) in a switch.', objectives: ['3.5', '1.5'] }),
    req('jumbo', 'mtu', { from: 'tag:storage', to: 'tag:compute', min: 9000 }, {
      label: '9000-byte frames between storage and compute', why: 'Fewer headers and interrupts for each gigabyte.', bonus: true,
      hint: 'Set the MTU on both servers and on every switch between them. One small device shrinks the whole path.', objectives: ['2.2', '5.4'] }),
    req('battery', 'ups', { devices: ['tag:server', 'kind:switch', 'kind:firewall'] }, {
      label: 'All four racks are on UPS', why: 'Generators take a while to start.', bonus: true, hint: 'Add up the watts in each rack and leave the bottom two slots free.', objectives: ['2.4', '3.3'] }),
    req('hardened', 'harden', { devices: ['kind:switch', 'kind:firewall', 'kind:router'], checks: ['strong-password', 'no-cleartext', 'ssh-or-https', 'snmp-safe'] }, {
      label: 'All network kit is hardened', why: 'This is somebody\'s everything.', bonus: true, hint: 'Copy and paste the settings between switches of the same model.', objectives: ['4.3'] }),
  ],
  hints: [
    'Spine and leaf: every leaf connects to every spine, and never to another leaf. Any two servers are the same distance apart.',
    'Number the switch-to-switch links with /30 or /31 subnets. Three leaves and two spines make six.',
    'Turn on OSPF on every switch, list the routed links and the server network, and make the server network passive.',
    'show ip route on a leaf should list two next hops for each other rack. That is equal-cost multipath (ECMP).',
  ],
  quizIds: ['q-spine-leaf', 'q-ospf-metric', 'q-jumbo'],
  debrief: {
    summary: 'You built a routed spine and leaf fabric. Every path is in use, nothing is blocked, and losing a spine costs capacity instead of service.',
    realWorld: [
      'Large fabrics often use BGP instead of OSPF between switches, and VXLAN on top when servers need to share a layer 2 network across racks.',
      'Growth is simple: more ports means another leaf, more bandwidth means another spine.',
      'The rack switch is still a single point of failure for its rack. Critical servers connect to two.',
    ],
  },
};
