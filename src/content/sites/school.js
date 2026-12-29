import { E, N, S, W, door, lamp, onCeiling, onDesk, onWall, person, prop, rack, req, sign, wall, win, workstation, gap } from '../kit.js';

const staffWifi = { wifi: { ssid: 'Hollin Staff', psk: 'chalk-and-cheese-27' } };
const pupilWifi = { wifi: { ssid: 'Hollin Pupils', psk: 'playtime-bell-1030' } };
const officePc = workstation('desk-office', 'School office desk', 4.2, 0.5, S, 'main');
const rooms = [[7, 'main'], [15, 'main'], [23, 'far'], [31, 'far']];

/** One classroom: teacher's desk at the front, pupils facing it. */
const classroom = ([x, zone], i) => {
  const n = i + 1;
  const desks = [[2.2, 3.4], [5.4, 3.4], [2.2, 5.9], [5.4, 5.9]];
  return {
    props: [
      prop('desk', x + 1.6, 1.1, S), prop('chair', x + 1.9, 0.4, S), prop('whiteboard', x + 4.1, 0.12, S, { y: 1.7 }), prop('bookshelf', x + 7.2, 0.3, S),
      ...desks.flatMap(([dx, dz]) => [prop('school-desk', x + dx, dz, N), prop('chair', x + dx, dz + 0.65, N)]),
      prop('cabinet', x + 0.35, 6.2, E),
    ],
    mounts: [
      onDesk(`class${n}-teacher`, `Class ${n}, teacher's desk`, x + 1.4, 0.74, 1.1, S, zone),
      onDesk(`class${n}-left`, `Class ${n}, front left`, x + 2.2, 0.7, 3.4, N, zone), onDesk(`class${n}-right`, `Class ${n}, back right`, x + 5.4, 0.7, 5.9, N, zone),
      onCeiling(`ceil-class${n}`, `Class ${n} ceiling`, x + 4, 2.9, 4.3, S, zone),
    ],
    lights: [lamp(x + 4, 2.7, 4, '#FBF7E8', 1, 8)],
    label: sign(`Class ${n}`, x + 1.8, 2.45, 8.1, S, 0.2),
    devices: [
      { id: `teacher-${n}`, model: 'laptop', mount: `class${n}-teacher`, name: `Class ${n} teacher's laptop`, tags: ['staff', 'wifi'], config: staffWifi },
      { id: `tablet-${n}a`, model: 'tablet', mount: `class${n}-left`, name: `Class ${n} tablet A`, tags: ['pupil', 'wifi'], config: pupilWifi },
      { id: `tablet-${n}b`, model: 'tablet', mount: `class${n}-right`, name: `Class ${n} tablet B`, tags: ['pupil', 'wifi'], config: pupilWifi },
    ],
  };
};
const classes = rooms.map(classroom);

export const school = {
  id: 'school', order: 4, hub: false, name: 'Hollin Primary', client: 'Marcus Bell, site manager',
  contact: person('Marcus Bell', 14, 13.6, S, { shirt: '#3D6B8E', trousers: '#4A4236', skin: '#7A5238', hair: '#2A211D', hat: '#1F5A4C' }),
  tagline: 'Two cupboards 70 metres apart, and a caretaker who would like his weekends back.', difficulty: 3, unlockAfter: 'office',
  budget: 4750, targetSpend: 3940, fee: 1200,
  brief: {
    intro: 'Every time somebody trips over a cable, half the school goes quiet and I get a phone call. I want it so one broken cable does not matter.',
    needs: [
      'Good Wi-Fi in all four classrooms, for the teachers\' laptops and the pupils\' tablets.',
      'Six cameras that record to the box in the office, and three phones. None of them have power sockets nearby.',
      'Two network cupboards, one in the office and one past Class 4. If any one cable between them fails, nothing should stop working.',
    ],
    constraints: [
      'Pupils get the internet. They must not reach staff laptops, the office PC, the cameras or the recorder.',
      'The classroom walls are brick. Wi-Fi from next door is not good enough: -67 dBm or better at every desk.',
      'Two of the cameras are the motorised kind. They need PoE+ (802.3at), up to 30 W on the port, not ordinary PoE.',
    ],
    notes: [
      'A cable from the office rack to the far rack comes to about 70 metres. That is fine for copper, with not much to spare, and easy for fibre.',
      'Add up the watts before you choose a switch: 11 W for a fixed camera, 24 W for a motorised one, 7 W for a phone, 12 W for a standard access point.',
      'The laptops and tablets were set up by the council. They already look for the Wi-Fi names and passwords below.',
    ],
  },
  addressPlan: [
    { label: 'Internet', value: 'Fibre, 1 Gbps. The address arrives by DHCP.' },
    { label: 'Staff Wi-Fi', value: 'Hollin Staff / chalk-and-cheese-27' },
    { label: 'Pupil Wi-Fi', value: 'Hollin Pupils / playtime-bell-1030' },
    { label: 'Inside addresses', value: 'Any private range you like' },
  ],
  objectives: ['1.6', '2.2', '2.3', '2.4', '3.3', '5.4'],
  layout: {
    sky: '#A9D3E8', ground: 'grass', sun: { color: '#FFF6DD', intensity: 1.8, dir: [0.4, 1, 0.6] }, ambient: 0.85, fog: null,
    bounds: { min: [-3, -3], max: [45, 24] },
    spawn: { pos: [16, 21], yaw: 0 },
    van: { pos: [21, 21.6], yaw: E },
    trayY: 2.6,
    zones: [
      { id: 'main', name: 'Main block', rect: [0, 0, 23, 19], duct: [22.4, 2.6, 9.5] },
      { id: 'far', name: 'East wing', rect: [23, 0, 42, 11], duct: [23.6, 2.6, 9.5] },
    ],
    zoneRuns: [{ a: 'main', b: 'far', lengthM: 13 }],
    floors: [
      { rect: [0, 0, 7, 8], mat: 'carpet' }, ...rooms.map(([x]) => ({ rect: [x, 0, x + 8, 8], mat: 'vinyl' })), { rect: [39, 0, 42, 8], mat: 'concrete' },
      { rect: [0, 8, 42, 11], mat: 'vinyl' }, { rect: [0, 11, 12, 19], mat: 'wood' }, { rect: [12, 11, 18, 19], mat: 'tile' }, { rect: [12, 19, 24, 24], mat: 'asphalt' },
    ],
    ceilings: [{ rect: [0, 0, 42, 11], y: 2.95 }, { rect: [0, 11, 18, 19], y: 2.95 }],
    walls: [
      wall(0, 0, 42, 0, 'brick', [win(5.6, 1.4), ...rooms.map(([x]) => win(x + 6, 1.4))], 2.95),
      wall(0, 0, 0, 19, 'brick', [win(4), win(15, 2.4)], 2.95), wall(42, 0, 42, 11, 'brick', [door(9.5, 1.5)], 2.95),
      wall(0, 8, 42, 8, 'brick', [door(5.6), ...rooms.map(([x]) => door(x + 1.8)), door(40.4)], 2.95),
      ...[7, 15, 23, 31, 39].map((x) => wall(x, 0, x, 8, 'brick', [], 2.95)),
      wall(0, 11, 42, 11, 'brick', [door(6, 1.8), gap(15, 3), win(21, 2), win(27, 2), win(33, 2), win(38, 2)], 2.95),
      wall(12, 11, 12, 19, 'brick', [door(4)], 2.95), wall(18, 11, 18, 19, 'brick', [win(4)], 2.95), wall(0, 19, 18, 19, 'brick', [win(3, 2.4), win(8, 2.4), door(15, 2)], 2.95),
    ],
    props: [
      ...officePc.props, ...classes.flatMap((c) => c.props),
      prop('shelf-low', 6.6, 5, W), prop('counter', 2.4, 5.6, S), prop('filing', 0.45, 3.4, E), prop('plant', 6.6, 0.6, S), prop('cabinet', 6.6, 2.8, W),
      prop('lockers', 10.6, 10.65, N), prop('lockers', 25, 10.65, N), prop('lockers', 30.4, 10.65, N), prop('lockers', 36, 10.65, N), prop('cabinet', 1, 10.65, N),
      prop('sofa', 17.4, 14, W), prop('plant', 17.5, 12, S), prop('plant', 12.5, 18.4, S), prop('chair', 17.5, 16, W),
      ...[[2, 13.6], [4, 13.6], [6, 13.6], [2, 16.4], [4, 16.4], [6, 16.4]].map(([x, z]) => prop('table-round', x, z, S)),
      prop('box-stack', 41.5, 5.4, W), prop('cabinet', 41.6, 3.8, W),
      prop('tree', -1.8, 6, S), prop('tree', 27, 16, S), prop('tree', 36, 17, S), prop('tree', 31, 21, S), prop('bush', 20, 12.6, S), prop('bush', 23, 12.6, S), prop('bush', 30, 12.6, S),
      prop('fence', 26, 22.4, S), prop('fence', 28, 22.4, S), prop('fence', 30, 22.4, S), prop('bollard', 13.2, 20, S), prop('bollard', 18, 20, S), prop('street-lamp', 11, 21.6, S),
    ],
    lights: [lamp(3.5, 2.7, 4, '#FBF7E8', 1, 8), ...classes.flatMap((c) => c.lights), lamp(6, 2.7, 9.5, '#FBF7E8', 0.8), lamp(18, 2.7, 9.5, '#FBF7E8', 0.8), lamp(32, 2.7, 9.5, '#FBF7E8', 0.8), lamp(40.5, 2.7, 4, '#FBF7E8', 0.9, 6), lamp(5, 2.7, 15, '#FFE9C7', 1, 10), lamp(15, 2.7, 15, '#FBF7E8', 0.9)],
    mounts: [
      rack('rack-main', 'Main rack (MDF)', 1, 0.5, S, 'main', 14), rack('rack-far', 'Far rack (IDF)', 40, 0.5, S, 'far', 12),
      onWall('wall-main', 'Wall by the main rack, upper', 2, 1.7, 0.075, S, 'main'), onWall('wall-main-2', 'Wall by the main rack, lower', 2, 1.3, 0.075, S, 'main'),
      onWall('wall-far', 'Wall by the far rack, upper', 41, 1.7, 0.075, S, 'far'), onWall('wall-far-2', 'Wall by the far rack, lower', 41, 1.3, 0.075, S, 'far'),
      onWall('wall-ont', 'Office wall', 0.075, 1.5, 2.2, E, 'main', { accepts: ['isp'] }),
      ...officePc.mounts, onDesk('shelf-recorder', 'Office shelf', 6.6, 0.8, 5, W, 'main'), onDesk('counter-office', 'Office counter', 2.4, 1.05, 5.6, S, 'main'),
      ...classes.flatMap((c) => c.mounts),
      onDesk('cabinet-class2', 'Class 2 cabinet', 15.35, 1.1, 6.2, E, 'main'), onDesk('cabinet-class4', 'Class 4 cabinet', 31.35, 1.1, 6.2, E, 'far'),
      onWall('cam-entrance', 'Entrance wall', 12.075, 2.5, 13, E, 'main'), onWall('cam-hall', 'Hall wall', 11.925, 2.5, 18, W, 'main'), onWall('cam-gate', 'Outside, facing the car park', 35.6, 2.5, 11.075, S, 'far'),
      onWall('cam-corridor', 'Corridor wall, east wing', 33.8, 2.5, 8.075, S, 'far'), onWall('cam-stairs', 'Back door wall', 41.925, 2.5, 8.45, W, 'far'), onWall('cam-field', 'Outside, over the back door', 42.075, 2.5, 8.3, E, 'far'),
      onCeiling('ceil-corridor-west', 'Corridor ceiling, west', 15, 2.9, 9.6, S, 'main'), onCeiling('ceil-corridor-east', 'Corridor ceiling, east', 31, 2.9, 9.6, S, 'far'),
      onCeiling('ceil-hall', 'Hall ceiling', 8, 2.9, 15, S, 'main'),
    ],
    rf: [
      { pos: [20, 3, 28], band: '2.4', channel: 1, width: 20, dbm: 17, label: 'House across the road' },
      { pos: [46, 3, 4], band: '5', channel: 36, width: 80, dbm: 20, label: 'Village hall' },
    ],
    labels: [sign('Office', 5.6, 2.45, 8.1, S, 0.2), ...classes.map((c) => c.label), sign('Network cupboard', 40.4, 2.45, 8.1, S), sign('Hall', 12.1, 2.45, 15, E, 0.2), sign('Hollin Primary School', 15, 2.6, 19.1, S, 0.36)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'Fibre ONT', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.21', prefix: 30 } }, isp: { clientIp: '203.0.113.22', dhcp: true, mbps: 1000 } } },
    { id: 'recorder', model: 'server-tower', mount: 'shelf-recorder', name: 'Camera recorder', tags: ['recorder'] },
    { id: 'office-pc', model: 'pc', mount: 'desk-office', name: 'Office PC', tags: ['office'] },
    ...classes.flatMap((c) => c.devices),
    { id: 'cam-1', model: 'camera-ip', mount: 'cam-entrance', name: 'Entrance camera', tags: ['camera'] },
    { id: 'cam-2', model: 'camera-ip', mount: 'cam-hall', name: 'Hall camera', tags: ['camera'] },
    { id: 'cam-3', model: 'camera-ip', mount: 'cam-corridor', name: 'Corridor camera', tags: ['camera'] },
    { id: 'cam-4', model: 'camera-ip', mount: 'cam-stairs', name: 'Back door camera', tags: ['camera'] },
    { id: 'ptz-1', model: 'camera-ptz', mount: 'cam-gate', name: 'Car park camera (motorised)', tags: ['camera'] },
    { id: 'ptz-2', model: 'camera-ptz', mount: 'cam-field', name: 'Field camera (motorised)', tags: ['camera'] },
    { id: 'phone-1', model: 'phone-voip', mount: 'counter-office', name: 'Office phone', tags: ['phone'] },
    { id: 'phone-2', model: 'phone-voip', mount: 'cabinet-class2', name: 'Class 2 phone', tags: ['phone'] },
    { id: 'phone-3', model: 'phone-voip', mount: 'cabinet-class4', name: 'Class 4 phone', tags: ['phone'] },
  ],
  links: [], publicDns: {},
  requirements: [
    req('power', 'poe', { devices: ['tag:camera', 'tag:phone', 'kind:ap'] }, {
      label: 'Cameras, phones and access points all have power', why: 'There are no sockets on the ceiling.',
      hint: 'Check two things: the total watts on each switch, and that motorised cameras get PoE+ (802.3at).', objectives: ['2.2', '2.4'] }),
    req('signal', 'wifi', { clients: 'tag:wifi', minRssi: -67, minMbps: 50, security: ['wpa2-psk', 'wpa2-wpa3', 'wpa3-sae'] }, {
      label: 'Every classroom device has -67 dBm or better', why: 'Thirty tablets on a weak signal is thirty raised hands.',
      hint: 'Brick costs about 8 dB a wall. An access point in each classroom is the simple answer.', objectives: ['2.3'] }),
    req('online', 'reach', { from: ['tag:staff', 'tag:pupil', 'dev:office-pc', 'tag:phone'], to: 'internet' }, {
      label: 'Staff, pupils, phones and the office are online', why: 'Lessons, registers and calls all run over the internet.',
      hint: 'Test one device from each network. The one that fails tells you which VLAN is missing.', objectives: ['2.1', '3.4'] }),
    req('split', 'separate', { groups: ['tag:staff', 'tag:pupil', 'tag:camera'] }, {
      label: 'Staff, pupils and cameras are on separate networks', why: 'Three groups, three levels of trust.',
      hint: 'Three VLANs. The trunk between the two racks has to carry all of them.', objectives: ['2.2'] }),
    req('wall', 'isolate', { from: 'tag:pupil', to: ['tag:staff', 'tag:camera', 'dev:recorder', 'dev:office-pc'] }, {
      label: 'Pupils cannot reach staff, cameras or the office', why: 'Year 6 will try.',
      hint: 'Deny the pupil network from every private range before you allow it to the internet.', objectives: ['4.3'] }),
    req('recording', 'reach', { from: 'dev:recorder', to: 'tag:camera', service: 'rtsp' }, {
      label: 'The recorder reaches all six cameras', why: 'It pulls the pictures over RTSP.',
      hint: 'Easiest if the recorder is in the camera network.', objectives: ['1.4'] }),
    req('spare', 'resilient', { from: 'dev:recorder', to: 'tag:camera', service: 'rtsp', fail: ['link'], exclude: ['kind:router', 'kind:firewall', 'kind:wifi-router'] }, {
      label: 'Recording survives any one cable failing between the switches', why: 'One trip hazard should not cost a day of footage.',
      hint: 'Run a second link between the racks and leave spanning tree on.', objectives: ['1.6', '2.2', '3.3'] }),
    req('spare-lessons', 'resilient', { from: 'tag:pupil', to: 'internet', fail: ['link'], exclude: ['kind:router', 'kind:firewall', 'kind:wifi-router'] }, {
      label: 'Lessons survive any one cable failing between the switches', why: 'Or a day of lessons.',
      hint: 'The spare link has to carry the pupil VLAN too.', objectives: ['1.6', '2.2', '3.3'] }),
    req('no-loop', 'clean', { codes: ['l2-storm'] }, {
      label: 'No broadcast storm', why: 'A second cable without spanning tree is a loop.',
      hint: 'Unmanaged switches cannot block a loop. Managed ones do it with RSTP.', objectives: ['2.2', '5.3'] }),
    req('battery', 'ups', { devices: 'kind:switch' }, {
      label: 'Switches in both racks are on battery', why: 'Cameras and phones should outlive a power cut.', bonus: true,
      hint: 'A UPS protects its own rack only. Count the PoE load too, because it comes through the switch.', objectives: ['2.4', '3.3'] }),
    req('channels', 'clean', { codes: ['channel-overlap', 'ap-overloaded', 'weak-signal'] }, {
      label: 'A tidy channel plan', why: 'Neighbouring access points on one channel take turns to speak.', bonus: true,
      hint: 'With 80 MHz channels, use a different block for each access point: 36, 52, 100, 116, 132 or 149.', objectives: ['2.3', '5.4'] }),
  ],
  hints: [
    'Put a switch in each rack and cable each room to the nearer one.',
    'Two uplinks with the same settings on both ends can also be bundled (LACP), so both carry traffic.',
    'The village hall is using channel 36 on 5 GHz.',
    'A switch\'s PoE budget is shared by all of its ports. A 120 W switch runs out with two motorised cameras, two pro access points and a few small devices.',
  ],
  quizIds: ['q-rstp-why', 'q-poe-at', 'q-idf'],
  debrief: {
    summary: 'You built a small hierarchy: a main and an intermediate distribution frame, joined twice. Spanning tree keeps the spare link quiet until it is needed.',
    realWorld: [
      'Rapid spanning tree usually recovers in a second or two. Link aggregation recovers faster and uses both cables all the time.',
      'Run the two uplinks by different routes if you can. Two cables in one duct can be cut by one digger.',
    ],
  },
};
