import { E, N, S, W, access, addr, door, lamp, onCeiling, onDesk, onWall, person, pool, prop, rack, req, route, rule, sign, ssid, trunk, vlans, wall, win, workstation } from '../kit.js';

const D = 'ground';
const U = 'upper';
const pub1 = workstation('desk-pub-1', 'Public desk 1', 14, 0.5, S, D);
const pub2 = workstation('desk-pub-2', 'Study desk 2', 31, 0.5, S, U);
const pub3 = workstation('desk-pub-3', 'Study desk 3', 34, 0.5, S, U);
const cat = workstation('desk-catalogue', 'Catalogue desk', 17.4, 0.5, S, D);
const staff1 = workstation('desk-staff', 'Staff desk', 5.4, 0.5, S, D);
const staff2 = workstation('desk-staff-up', 'Upstairs staff desk', 27, 0.5, S, U);
const visitorWifi = { wifi: { ssid: 'Brightwater Visitors', psk: 'quiet-please-2026' } };
const names = vlans({ 10: 'staff', 20: 'public', 30: 'visitors' });
const weak = { password: 'library' };
const apConfig = { ssids: [ssid('ssid1', 'Brightwater Visitors', 30, 'quiet-please-2026')], mgmt: weak };
const pick = (question, options, answer) => ({ question, options: options.map(([id, text]) => ({ id, text })), answer });

export const library = {
  id: 'library', order: 6, hub: false, name: 'Night Shift at Brightwater Library', client: 'Joan Okafor, duty librarian',
  contact: person('Joan Okafor', 9.4, 9.2, S, { shirt: '#7D3C4A', trousers: '#2B2F36', skin: '#4E3226', hair: '#8D8A86' }),
  tagline: 'It was all working on Friday. Seven things have gone wrong since.', difficulty: 3, unlockAfter: 'warehouse',
  budget: 120, targetSpend: 40, fee: 1300,
  brief: {
    intro: 'The proper network man has retired and a volunteer has been "tidying up". We open at nine. I will put the kettle on.',
    needs: [
      'Nothing works at all in most of the building. The lights on one of the little boxes upstairs are going mad.',
      'Once that calms down: public PCs with odd addresses, a catalogue PC that cannot see anything, a staff PC upstairs that says it has no network, and staff who can get online only if they type numbers instead of names.',
      'Files from the print server crawl, and public PC 1 is slow as well.',
      'Fill in the ticket questions on the job sheet when you know what caused each problem. A wrong answer costs you marks, so test before you answer.',
    ],
    constraints: [
      'Nobody needs a new design. Find the faults and fix them. The parts budget covers a cable or two.',
      'Public PCs and visitors must stay blocked from the staff network, as they were before.',
    ],
    notes: [
      'The network notes from before the tidy-up are on this sheet. Compare what you find with what they say.',
      'Upstairs means the upper gallery, through the passage at the east end.',
      'Take the tester (3) to any device to open a terminal. Start with the lowest layer you can: lights, cable, address, gateway, name.',
    ],
  },
  addressPlan: [
    { label: 'Staff, VLAN 10', value: '10.10.10.0/24, gateway 10.10.10.1' },
    { label: 'Public, VLAN 20', value: '10.10.20.0/24, gateway 10.10.20.1' },
    { label: 'Visitors, VLAN 30', value: '10.10.30.0/24, gateway 10.10.30.1' },
    { label: 'DNS server', value: 'The router, on each gateway address' },
    { label: 'Retired in spring', value: 'Old name server 10.10.10.5' },
    { label: 'Print server', value: '10.10.10.20, static, 1 Gbps, automatic speed and duplex' },
    { label: 'Catalogue PC', value: '10.10.20.10, static, mask 255.255.255.0' },
    { label: 'Main to upstairs link', value: 'Main ge24 to upstairs ge8, trunk, VLANs 10, 20, 30' },
    { label: 'Study room box', value: 'Upstairs ge2 to small switch ge1. It feeds public PCs 2 and 3, nothing else' },
    { label: 'Visitor Wi-Fi', value: 'Brightwater Visitors / quiet-please-2026' },
  ],
  objectives: ['5.1', '5.2', '5.3', '5.4', '5.5', '4.2'],
  layout: {
    sky: '#1E2A3A', ground: 'grass', sun: { color: '#8FA6C8', intensity: 0.7, dir: [-0.4, 1, 0.5] }, ambient: 0.6, fog: null,
    bounds: { min: [-3, -3], max: [39, 20] },
    spawn: { pos: [9.4, 15.8], yaw: 0 },
    van: { pos: [14.4, 17.2], yaw: E },
    trayY: 2.6,
    zones: [
      { id: D, name: 'Ground floor', rect: [0, 0, 20, 14], duct: [19.4, 2.6, 7] },
      { id: U, name: 'Upper gallery', rect: [24, 0, 36, 12], duct: [24.6, 2.6, 7] },
    ],
    zoneRuns: [{ a: D, b: U, lengthM: 12 }],
    floors: [
      { rect: [0, 0, 7.6, 5], mat: 'carpet' }, { rect: [7.6, 0, 20, 5], mat: 'wood' }, { rect: [0, 5, 20, 14], mat: 'wood' }, { rect: [20, 5.6, 24, 8.4], mat: 'tile' },
      { rect: [24, 0, 36, 12], mat: 'carpet' }, { rect: [6, 14, 18, 20], mat: 'asphalt' },
    ],
    ceilings: [{ rect: [0, 0, 20, 14], y: 3 }, { rect: [20, 5.6, 24, 8.4], y: 2.8 }, { rect: [24, 0, 36, 12], y: 3 }],
    walls: [
      wall(0, 0, 20, 0, 'brick', [win(10, 1.8), win(15.7, 1)], 3), wall(0, 0, 0, 14, 'brick', [win(9, 2)], 3), wall(0, 14, 20, 14, 'brick', [win(4, 2.4), door(9.4, 2), win(15, 2.4)], 3), wall(20, 0, 20, 14, 'brick', [door(7, 1.8), win(11)], 3),
      wall(7.6, 0, 7.6, 5, 'drywall', [], 3), wall(0, 5, 7.6, 5, 'drywall', [door(4.6)], 3),
      wall(20, 5.6, 24, 5.6, 'glass', [win(2)], 2.8), wall(20, 8.4, 24, 8.4, 'glass', [win(2)], 2.8),
      wall(24, 0, 24, 12, 'brick', [door(7, 1.8)], 3), wall(24, 0, 36, 0, 'brick', [win(8.7, 0.8)], 3), wall(36, 0, 36, 12, 'brick', [win(8, 2)], 3), wall(24, 12, 36, 12, 'brick', [win(3), win(8)], 3),
      wall(29, 0, 29, 5, 'drywall', [], 3), wall(24, 5, 36, 5, 'drywall', [door(2.8), door(8.5, 1.4)], 3),
    ],
    props: [
      ...pub1.props, ...pub2.props, ...pub3.props, ...cat.props, ...staff1.props, ...staff2.props,
      prop('counter', 8.4, 8, S), prop('counter', 10.4, 8, S), prop('lamp', 7, 8, S), prop('plant', 11.8, 8, S),
      prop('library-stack', 2.4, 7.6, S), prop('library-stack', 2.4, 9.6, S), prop('library-stack', 2.4, 11.6, S), prop('library-stack', 14, 7.4, S), prop('library-stack', 14, 11.4, S), prop('library-stack', 17.6, 9.4, E),
      prop('table-round', 14, 9.4, S), prop('chair', 13.1, 9.4, E), prop('sofa', 6, 12.9, N), prop('table-round', 4.2, 12.8, S), prop('rug', 9.4, 11.4, S), prop('bookshelf', 9.2, 0.3, S), prop('bookshelf', 11.4, 0.3, S),
      prop('shelf-low', 0.4, 4.2, E), prop('filing', 7.2, 2.4, W), prop('plant', 0.5, 13.5, S), prop('lamp', 12.6, 13.6, S), prop('lamp', 19.6, 0.5, S),
      prop('shelf-low', 29.7, 3.6, E), prop('cabinet', 35.6, 3, W), prop('table-round', 32, 9.4, S), prop('chair', 32.9, 9.4, W), prop('library-stack', 28, 9.6, S), prop('library-stack', 28, 7.6, S), prop('lamp', 35.4, 11.4, S), prop('plant', 24.6, 11.4, S), prop('filing', 24.5, 3.4, E),
      prop('tree', 3, 17, S), prop('tree', -1.8, 4, S), prop('bush', 5.4, 15, S), prop('bush', 12.4, 15, S), prop('street-lamp', 7, 17, S), prop('street-lamp', 18.8, 16, S), prop('bollard', 8, 15.4, S), prop('bollard', 11, 15.4, S), prop('tree', 22, 2, S), prop('tree', 22, 12, S), prop('bush', 30, 14, S),
    ],
    lights: [lamp(4, 2.6, 2.6, '#FFC46B', 1.2, 8), lamp(9.4, 2.6, 7, '#FFC46B', 1.4, 10), lamp(15.6, 2.6, 2.4, '#FFC46B', 1.3, 9), lamp(4, 2.6, 10.6, '#FFC46B', 1, 9), lamp(15.6, 2.6, 10.6, '#FFC46B', 1, 9), lamp(22, 2.5, 7, '#FFC46B', 0.9, 6), lamp(26.4, 2.6, 2.6, '#FFC46B', 1.2, 7), lamp(32.6, 2.6, 2.6, '#FFC46B', 1.3, 8), lamp(30, 2.6, 8.6, '#FFC46B', 1.2, 10), lamp(9.4, 2.6, 15, '#FFC46B', 1, 7)],
    mounts: [
      rack('rack-main', 'Main rack', 1.2, 0.5, S, D, 12), rack('rack-up', 'Upstairs rack', 24.6, 0.5, S, U, 8),
      onWall('wall-ont', 'Staff room wall', 0.075, 1.5, 2.4, E, D, { accepts: ['isp'] }),
      ...pub1.mounts, ...pub2.mounts, ...pub3.mounts, ...cat.mounts, ...staff1.mounts, ...staff2.mounts,
      onDesk('shelf-print', 'Staff room shelf', 0.4, 0.8, 4.2, E, D),
      onDesk('shelf-study', 'Study room shelf, left', 29.7, 0.8, 3.75, E, U), onDesk('cabinet-study', 'Study room cabinet', 35.6, 1.1, 3, W, U),
      onWall('jack-a', 'Study room wall, jack A', 29.075, 1.15, 1.8, E, U, { accepts: ['patch'] }), onWall('jack-b', 'Study room wall, jack B', 29.075, 1.15, 2.4, E, U, { accepts: ['patch'] }),
      onDesk('table-reading', 'Reading table', 14, 0.74, 9.4, S, D), onDesk('table-gallery', 'Gallery table', 32, 0.74, 9.4, S, U),
      onCeiling('ceil-ground', 'Reading room ceiling', 10, 2.95, 5.6, S, D), onCeiling('ceil-gallery', 'Gallery ceiling', 30.4, 2.95, 8.6, S, U),
    ],
    rf: [], labels: [sign('Staff only', 4.6, 2.45, 5.1, S), sign('Upper gallery', 19.9, 2.5, 7, W, 0.24), sign('Study room', 32.5, 2.45, 5.1, S), sign('Office', 26.8, 2.45, 5.1, S), sign('Brightwater Library', 9.4, 2.75, 14.1, S, 0.34)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'Fibre ONT', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.29', prefix: 30 } }, isp: { clientIp: '203.0.113.30', dhcp: false, mbps: 500 } } },
    { id: 'router', model: 'rt-branch', mount: 'rack-main', slot: 10, name: 'Library router', tags: ['core'], config: {
      l3: { ge0: addr('203.0.113.30', 30), 'ge1.10': addr('10.10.10.1'), 'ge1.20': addr('10.10.20.1'), 'ge1.30': addr('10.10.30.1') },
      routes: [route('route1', '0.0.0.0', 0, '203.0.113.29')], nat: { enabled: true, outside: ['ge0'] },
      dhcp: { enabled: true, pools: [
        pool('pool1', '10.10.10.0', 24, '10.10.10.100', '10.10.10.199', '10.10.10.1', '10.10.10.5'),
        pool('pool2', '10.10.20.0', 24, '10.10.20.100', '10.10.20.199', '10.10.20.1', '10.10.20.1'),
        pool('pool3', '10.10.30.0', 24, '10.10.30.100', '10.10.30.199', '10.10.30.1', '10.10.30.1')] },
      rules: [rule('rule1', 'deny', 'ge1.20', 'ge1.10', 'any', 'any', 'any'), rule('rule2', 'deny', 'ge1.30', 'any', 'any', '10.10.0.0/16', 'any')],
      mgmt: weak } },
    { id: 'sw-main', model: 'sw-m24p', mount: 'rack-main', slot: 8, name: 'Main switch', tags: ['core'], config: { vlans: names, stp: { priority: 4096 }, mgmt: weak, ports: {
      ge1: trunk([10, 20, 30]), ge2: access(10), ge3: access(10, { speed: 100, duplex: 'full' }), ge4: access(20), ge5: access(20), ge6: trunk([30]), ge24: trunk([10, 20, 30]) } } },
    { id: 'sw-up', model: 'sw-m8p', mount: 'rack-up', slot: 6, name: 'Upstairs switch', tags: ['core'], config: { vlans: names, mgmt: weak, ports: {
      ge1: access(10), ge2: access(20), ge3: trunk([30]), ge8: trunk([20, 30]) } } },
    { id: 'sw-study', model: 'sw-u8', mount: 'shelf-study', name: 'Small switch in the study room', tags: [] },
    { id: 'jack-a', model: 'jack-2', mount: 'jack-a', name: 'Wall jack A', tags: ['passive'] }, { id: 'jack-b', model: 'jack-2', mount: 'jack-b', name: 'Wall jack B', tags: ['passive'] },
    { id: 'rogue', model: 'rt-home', mount: 'cabinet-study', name: 'Unlabelled Wi-Fi box', tags: ['unknown'], removable: true, config: { radios: { '2.4': { channel: 6 }, '5': { channel: 36 } } } },
    { id: 'ap-ground', model: 'ap-std', mount: 'ceil-ground', name: 'Reading room access point', tags: ['core'], config: apConfig },
    { id: 'ap-gallery', model: 'ap-std', mount: 'ceil-gallery', name: 'Gallery access point', tags: ['core'], config: apConfig },
    { id: 'staff-1', model: 'pc', mount: 'desk-staff', name: 'Staff PC', tags: ['staff'] },
    { id: 'staff-2', model: 'pc', mount: 'desk-staff-up', name: 'Upstairs staff PC', tags: ['staff'] },
    { id: 'print-server', model: 'server-tower', mount: 'shelf-print', name: 'Print server', tags: ['print'], config: { l3: { eth0: addr('10.10.10.20') }, gateway: '10.10.10.1', dnsServers: ['10.10.10.1'] } },
    { id: 'public-1', model: 'pc', mount: 'desk-pub-1', name: 'Public PC 1', tags: ['public'] },
    { id: 'public-2', model: 'pc', mount: 'desk-pub-2', name: 'Public PC 2', tags: ['public'] },
    { id: 'public-3', model: 'pc', mount: 'desk-pub-3', name: 'Public PC 3', tags: ['public'] },
    { id: 'catalogue', model: 'pc', mount: 'desk-catalogue', name: 'Catalogue PC', tags: ['public'], config: { l3: { eth0: addr('10.10.20.10', 28) }, gateway: '10.10.10.1', dnsServers: ['10.10.20.1'] } },
    { id: 'visitor-laptop', model: 'laptop', mount: 'table-reading', name: "Visitor's laptop", tags: ['visitor'], config: visitorWifi },
    { id: 'visitor-tablet', model: 'tablet', mount: 'table-gallery', name: "Visitor's tablet", tags: ['visitor'], config: visitorWifi },
  ],
  links: [
    ['c-wan', 'ont:lan1', 'router:ge0'], ['c-core', 'router:ge1', 'sw-main:ge1'], ['c-staff', 'sw-main:ge2', 'staff-1:eth0'], ['c-print', 'sw-main:ge3', 'print-server:eth0'],
    ['c-pub1', 'sw-main:ge4', 'public-1:eth0', 'bad-termination'], ['c-cat', 'sw-main:ge5', 'catalogue:eth0'], ['c-ap1', 'sw-main:ge6', 'ap-ground:eth0'], ['c-up', 'sw-main:ge24', 'sw-up:ge8'],
    ['c-staff2', 'sw-up:ge1', 'staff-2:eth0'], ['c-study', 'sw-up:ge2', 'sw-study:ge1'], ['c-ap2', 'sw-up:ge3', 'ap-gallery:eth0'],
    ['c-pub2', 'sw-study:ge2', 'public-2:eth0'], ['c-pub3', 'sw-study:ge3', 'public-3:eth0'], ['c-box', 'sw-study:ge4', 'rogue:lan1'],
    ['c-patch-a', 'sw-study:ge7', 'jack-a:f1'], ['c-patch-b', 'sw-study:ge8', 'jack-b:f1'],
  ].map(([id, a, b, fault]) => ({ id, cable: 'cat6', a, b, ...(fault ? { fault } : {}) })).concat([{ id: 'c-wall', cable: 'cat6', a: 'jack-a:b1', b: 'jack-b:b1', removable: false }]),
  publicDns: {},
  requirements: [
    req('storm', 'clean', { codes: ['l2-storm'] }, {
      label: 'The network has stopped flooding itself', why: 'Broadcasts are going round in a circle and drowning everything else.',
      hint: 'Follow the cables from the small switch in the study room. Two of them lead back to the same place.', objectives: ['5.3', '2.2'] }),
    req('staff-web', 'reach', { from: 'tag:staff', to: 'name:www.example.com', service: 'https' }, {
      label: 'Both staff PCs can open websites by name', why: 'Orders and email are all online.',
      hint: 'Two separate faults. Compare ipconfig /all on each PC with the network notes.', objectives: ['5.3', '3.4'] }),
    req('public-web', 'reach', { from: 'tag:public', to: 'name:www.example.com', service: 'https' }, {
      label: 'All public PCs and the catalogue PC are online', why: 'The doors open at nine.',
      hint: 'Which addresses do they have, and who gave them out?', objectives: ['5.3', '1.7'] }),
    req('visitors', 'reach', { from: 'tag:visitor', to: 'name:www.example.com', service: 'https' }, {
      label: 'Visitor Wi-Fi works on both floors', why: 'It worked on Friday.', hint: 'This one mends itself once the flooding stops. Do not break it.', objectives: ['5.3'] }),
    req('rogue', 'clean', { codes: ['rogue-dhcp'] }, {
      label: 'Only one device hands out addresses', why: 'A second DHCP server gives people the wrong gateway, by accident or on purpose.',
      hint: 'Something in the study room is not in the notes. Take it down (aim at it and press X) and give it to Joan.', objectives: ['4.2', '5.3'] }),
    req('print-speed', 'throughput', { from: 'dev:staff-1', to: 'dev:print-server', minMbps: 900, service: 'smb' }, {
      label: 'Print server runs at 900 Mbps', why: 'It has a gigabit port and is getting a trickle.',
      hint: 'Look at the speed and duplex on both ends of its cable.', objectives: ['5.2', '5.4'] }),
    req('links', 'clean', { codes: ['crc-errors', 'duplex-mismatch', 'link-down'] }, {
      label: 'No links with errors', why: 'A cable can light up and still be bad.',
      hint: 'Use the tester on the cables to public PC 1 and the print server. A faulty cable cannot be repaired here, so replace it.', objectives: ['5.2', '5.5'] }),
    req('wall', 'isolate', { from: ['tag:public', 'tag:visitor'], to: ['tag:staff', 'tag:print'] }, {
      label: 'Public and visitors are still blocked from staff', why: 'Fixing one thing should not open another.',
      hint: 'Leave the router rules alone.', objectives: ['4.3'] }),
    req('t-storm', 'diagnosis', pick('Ticket 1: everything went down at once. What was the root cause?', [
      ['dns', 'The name server was switched off'], ['loop', 'An unmanaged switch was patched back into itself, making a loop'],
      ['isp', 'The internet provider had an outage'], ['poe', 'The main switch ran out of PoE power']], 'loop'), {
      label: 'Ticket 1: the building-wide outage', why: 'Joan has to write it in the book.', hint: 'What does spanning tree prevent, and which switch cannot do it?', objectives: ['5.1', '5.3'] }),
    req('t-address', 'diagnosis', pick('Ticket 2: public PCs 2 and 3 had 192.168.1.x addresses. Why?', [
      ['rogue', 'A home router plugged into the public network was answering DHCP requests'], ['pool', 'The DHCP pool on the library router was full'],
      ['static', 'A volunteer typed the addresses in by hand'], ['apipa', 'No DHCP server answered, so they chose their own addresses']], 'rogue'), {
      label: 'Ticket 2: the odd addresses', why: 'The same thing can be done on purpose, as an attack.', hint: 'Ask one of the PCs who its DHCP server and gateway are.', objectives: ['4.2', '5.3'] }),
    req('t-names', 'diagnosis', pick('Ticket 3: the staff PC could ping 1.1.1.1 but could not open any website by name. What was wrong?', [
      ['nat', 'NAT was switched off on the router'], ['gateway', 'The staff network had no default gateway'],
      ['firewall', 'A router rule was blocking web traffic'], ['dns', 'DHCP was handing out the address of a name server that no longer exists']], 'dns'), {
      label: 'Ticket 3: numbers work, names do not', why: 'This is the commonest ticket there is.', hint: 'If a ping by number works, routing is fine. What is left?', objectives: ['5.3', '3.4'] }),
    req('t-upstairs', 'diagnosis', pick('Ticket 4: the upstairs staff PC had a 169.254 address while other upstairs users were fine. What was wrong?', [
      ['cable', 'The cable between the floors was broken'], ['scope', 'The staff DHCP pool had run out of addresses'],
      ['vlan', 'VLAN 10 was not allowed on the trunk between the floors'], ['nic', 'The PC had a broken network card']], 'vlan'), {
      label: 'Ticket 4: the upstairs staff PC', why: 'Same cable, different VLAN, different result.', hint: 'Compare the allowed VLANs at each end of the link between the floors.', objectives: ['2.2', '5.3'] }),
    req('t-method', 'diagnosis', pick('For the handover note: you have a theory of probable cause. What does the CompTIA method say to do next?', [
      ['plan', 'Establish a plan of action'], ['test', 'Test the theory to determine the cause'],
      ['document', 'Document findings, actions and outcomes'], ['verify', 'Verify full system functionality']], 'test'), {
      label: 'Handover: the troubleshooting method', why: 'Guessing and changing things is how the volunteer got here.', hint: 'The method has seven steps. A theory comes second.', objectives: ['5.1'] }),
    req('hardened', 'harden', { devices: ['kind:switch', 'kind:router', 'kind:ap', 'kind:wifi-router'], checks: ['strong-password', 'no-cleartext', 'ssh-or-https', 'snmp-safe', 'wifi-strong'] }, {
      label: 'Every managed device is hardened', why: 'The password on all of it is "library".', bonus: true,
      hint: 'New passwords of 12 characters or more, Telnet and HTTP off, SNMP off or v3.', objectives: ['4.3'] }),
    req('channels', 'clean', { codes: ['channel-overlap'] }, {
      label: 'The two access points use different channels', why: 'Both came out of the box on the same ones.', bonus: true,
      hint: 'Change one of them, on both bands.', objectives: ['2.3', '5.4'] }),
  ],
  hints: [
    'Deal with the flooding first. While it lasts, every other test gives a misleading answer.',
    'Change one thing, test, then move on. If a change did not help, put it back.',
    'Four of the faults are settings, two are cables in the wrong place, and one is a bad cable.',
    'show interfaces and show spanning-tree on the switches, ipconfig /all and nslookup on the PCs, and the tester on the cables will find all seven.',
  ],
  quizIds: ['q-method-first', 'q-duplex', 'q-rogue-dhcp'],
  debrief: {
    summary: 'Seven faults, one method: identify the problem, establish a theory, test it, plan, fix, verify, write it down. The faults hid each other, so the order you worked in mattered.',
    realWorld: [
      'DHCP snooping on a managed switch would have ignored the stray router, because only trusted ports may answer DHCP requests.',
      'BPDU guard and loop protection on access ports would have shut the looped port within seconds.',
      'Good notes turned a night of guessing into a comparison exercise. Leave better ones than you found.',
    ],
  },
};
