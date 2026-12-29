import { E, N, S, W, door, gap, lamp, onDesk, onWall, person, prop, req, shell, sign, wall, win, workstation } from '../kit.js';

const pc = workstation('desk-pc', 'Desk in the spare room', 1.1, 0.5, S, 'main');

export const home = {
  id: 'home', order: 1, hub: false, name: 'The Spare Room', client: 'Priya Nair, accountant',
  contact: person('Priya Nair', 4.7, 2.4, S, { shirt: '#B5742E', trousers: '#2D3E50', skin: '#9A6A48', hair: '#241C1A' }),
  tagline: 'A spare bedroom has to become an office by Monday.', difficulty: 1, unlockAfter: null,
  budget: 175, targetSpend: 143, fee: 300,
  brief: {
    intro: 'I start working from home on Monday. The broadband was fitted yesterday, but all I have is a small box on the wall by the front door. Nothing is connected to it.',
    needs: [
      'My work PC, the printer and the backup drive in the spare room all need plugging in. Backups are huge, so the PC and the drive must talk at full speed.',
      'My laptop should work from the sofa over Wi-Fi, with a password. The neighbours are lovely, but no.',
      'It would be nice if my phone worked properly in the bedroom as well.',
    ],
    constraints: [
      'Somebody at work told me never to leave the factory password on anything.',
      'There are two places a router could live: the shelf in the living room, or the hall cupboard. The bathroom between the cupboard and the bedroom has thick concrete walls.',
    ],
    notes: [
      'The box on the wall is an ONT (optical network terminal). It turns the fibre from the street into an ordinary network port, and hands one public address to whatever you plug in.',
      'Choose your own Wi-Fi name and password. Set the same ones on the laptop and the phone: aim at them and press F.',
    ],
  },
  addressPlan: [
    { label: 'Internet', value: 'Fibre, 500 Mbps. The address arrives by DHCP.' },
    { label: 'Home network', value: 'Your choice. New routers start at 192.168.1.1/24.' },
    { label: 'Router password', value: '12 characters or more, and not the factory one.' },
  ],
  objectives: ['1.2', '1.5', '1.7', '2.3', '3.4', '4.3'],
  layout: {
    sky: '#CFE3EA', ground: 'grass', sun: { color: '#FFE9C7', intensity: 1.7, dir: [-0.6, 1, 0.5] }, ambient: 0.8, fog: null,
    bounds: { min: [-8, -1.5], max: [11.5, 9.5] },
    spawn: { pos: [-1.6, 5], yaw: W },
    van: { pos: [-5.6, 5], yaw: S },
    trayY: 2.5,
    zones: [{ id: 'main', name: 'Flat', rect: [0, 0, 10, 8], duct: null }],
    zoneRuns: [],
    floors: [
      { rect: [0, 0, 3.6, 3.6], mat: 'carpet' }, { rect: [3.6, 0, 10, 5], mat: 'wood' }, { rect: [0, 3.6, 3.6, 5.8], mat: 'wood' },
      { rect: [0, 5.8, 3.6, 8], mat: 'vinyl' }, { rect: [3.6, 5, 6.4, 8], mat: 'tile' }, { rect: [6.4, 5, 10, 8], mat: 'carpet' },
      { rect: [-3.2, 4.2, 0, 5.8], mat: 'concrete' }, { rect: [-8, -1.5, -3.2, 9.5], mat: 'asphalt' },
    ],
    ceilings: [{ rect: [0, 0, 10, 8], y: 2.7 }],
    walls: [
      ...shell(0, 0, 10, 8, 'brick', { n: [win(2.4, 1.2), win(6.8, 2.4)], e: [win(2.4), win(6.6)], w: [door(5), win(1.8)] }, 2.7),
      wall(0, 3.6, 3.6, 3.6, 'drywall', [door(2.6)], 2.7), wall(3.6, 0, 3.6, 3.6, 'drywall', [], 2.7),
      wall(0, 5.8, 1.6, 5.8, 'drywall', [door(0.8, 1.2)], 2.7), wall(1.6, 5.8, 1.6, 8, 'drywall', [], 2.7),
      wall(1.6, 5.8, 3.6, 5.8, 'drywall', [gap(1, 1.4)], 2.7),
      wall(3.6, 5, 3.6, 8, 'concrete', [], 2.7), wall(6.4, 5, 6.4, 8, 'concrete', [], 2.7), wall(3.6, 5, 6.4, 5, 'concrete', [door(1.1)], 2.7),
      wall(6.4, 5, 10, 5, 'drywall', [door(1)], 2.7),
    ],
    props: [
      ...pc.props, prop('shelf-low', 3, 0.35, S), prop('cabinet', 0.35, 2.6, E), prop('plant', 3.3, 2.4, S),
      prop('shelf-low', 6, 4.7, N), prop('sofa', 8.9, 1.4, W), prop('table-round', 7.2, 1.5, S), prop('bookshelf', 4.3, 0.3, S),
      prop('lamp', 9.7, 3, S), prop('plant', 9.6, 4.5, S), prop('rug', 7.2, 2.9, S),
      prop('shelf-low', 0.8, 7.65, N), prop('fridge', 3.1, 7.5, N),
      prop('bed', 9.1, 6.9, S), prop('cabinet', 7.7, 7.65, N), prop('cabinet', 5, 7.6, N),
      prop('tree', 10.9, -0.6, S), prop('tree', -2.2, 0.4, S), prop('bush', -1.2, 7, S), prop('bush', -1.2, 3, S), prop('bush', -2.2, 8.2, S),
      prop('street-lamp', -3.4, 2.4, E),
    ],
    lights: [lamp(1.8, 2.4, 1.8), lamp(6.6, 2.4, 2.6, '#FFE2B0', 1), lamp(8.2, 2.4, 6.5), lamp(1.6, 2.4, 4.7), lamp(0.8, 2.4, 7, '#FFE9C7', 0.6, 4), lamp(5, 2.4, 6.4, '#F2F6F4', 0.6, 5)],
    mounts: [
      ...pc.mounts,
      onWall('wall-ont', 'Hall wall', 0.075, 1.4, 4, E, 'main', { accepts: ['isp'] }),
      onDesk('shelf-nas', 'Low shelf', 2.8, 0.8, 0.36, S, 'main'),
      onDesk('cabinet-printer', 'Spare room cabinet', 0.35, 1.1, 2.6, E, 'main'),
      onDesk('shelf-router', 'Living room shelf', 6, 0.8, 4.7, N, 'main'),
      onWall('wall-spare', 'Spare room wall', 3.525, 1.2, 1.3, W, 'main'),
      onDesk('shelf-cupboard', 'Hall cupboard shelf', 0.8, 0.8, 7.65, N, 'main'),
      onDesk('sofa-table', 'Table by the sofa', 7.2, 0.74, 1.5, S, 'main'),
      onDesk('bedside', 'Bedroom cabinet', 7.7, 1.1, 7.6, N, 'main'),
    ],
    rf: [
      { pos: [-2, 4.5, 2], band: '2.4', channel: 6, width: 20, dbm: 17, label: 'Flat 4' },
      { pos: [13, 1.5, 4], band: '2.4', channel: 11, width: 20, dbm: 17, label: 'Number 12' },
    ],
    labels: [sign('Spare room', 2.6, 2.3, 3.7, S), sign('Cupboard', 0.8, 2.3, 5.7, N), sign('Bedroom', 7.4, 2.3, 4.9, N), sign('Flat 2', -0.1, 2.35, 5, W, 0.2)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'Fibre ONT', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.1', prefix: 30 } }, isp: { clientIp: '203.0.113.2', dhcp: true, mbps: 500 } } },
    { id: 'pc', model: 'pc', mount: 'desk-pc', name: 'Work PC', tags: ['wired'] },
    { id: 'nas', model: 'nas', mount: 'shelf-nas', name: 'Backup drive', tags: ['wired'] },
    { id: 'printer', model: 'printer', mount: 'cabinet-printer', name: 'Printer', tags: ['wired'] },
    { id: 'laptop', model: 'laptop', mount: 'sofa-table', name: "Priya's laptop", tags: ['wifi'] },
    { id: 'phone', model: 'mobile', mount: 'bedside', name: "Priya's phone", tags: ['wifi'] },
  ],
  links: [], publicDns: {},
  requirements: [
    req('net', 'reach', { from: ['dev:pc', 'dev:laptop'], to: 'name:www.example.com', service: 'https' }, {
      label: 'PC and laptop can open websites', why: 'Priya starts work on Monday and everything she uses is online.',
      hint: 'The ONT goes to the router port marked WAN. The PC goes to a LAN port.', objectives: ['1.2', '1.7', '3.4'] }),
    req('wifi', 'wifi', { clients: 'dev:laptop', minRssi: -67, minMbps: 100, security: ['wpa2-psk', 'wpa3-sae', 'wpa2-wpa3'] }, {
      label: 'Laptop is on encrypted Wi-Fi', why: 'Client accounts should not travel over an open network.',
      hint: 'On the router, open the Wireless tab and pick WPA2 or WPA3 with a password. Then join it from the laptop.', objectives: ['2.3', '4.3'] }),
    req('backup', 'throughput', { from: 'dev:pc', to: 'dev:nas', minMbps: 900, service: 'smb' }, {
      label: 'PC reaches the backup drive at 900 Mbps or more', why: 'A full backup at Wi-Fi speeds would take all night.',
      hint: 'Both need a cable to a gigabit port.', objectives: ['1.5'] }),
    req('print', 'reach', { from: 'dev:pc', to: 'dev:printer', service: 'http' }, {
      label: 'PC can reach the printer', why: 'Accountants still print things.', hint: 'Give the printer a cable to a spare LAN port.', objectives: ['1.5'] }),
    req('secure', 'harden', { devices: ['kind:wifi-router', 'kind:router', 'kind:firewall'], checks: ['strong-password', 'no-cleartext'] }, {
      label: 'Router has a strong password and no unencrypted management', why: 'Factory passwords are published. Telnet and HTTP send yours in the clear.',
      hint: 'Management tab: set 12 characters or more, switch off Telnet and HTTP, keep HTTPS.', objectives: ['4.3'] }),
    req('bedroom', 'wifi', { clients: 'dev:phone', minRssi: -67, minMbps: 100 }, {
      label: 'Phone gets 100 Mbps in the bedroom', why: 'Where the router sits matters more than what it cost.', bonus: true,
      hint: 'Concrete eats Wi-Fi. Count the walls between each router position and the bedroom.', objectives: ['2.3'] }),
  ],
  hints: [
    'Start at the hall wall. The ONT has one port, and only one device should be plugged into it.',
    'Press V at the bedside to open the Wi-Fi analyser. Compare the living room shelf with the cupboard.',
    'If the third star is missing, look at the warnings: SNMP v2c is also on by default.',
  ],
  tutorial: [
    { id: 'talk', text: 'Go in and find Priya in the living room. Aim at her and press E to hear about the job.', target: 'npc', until: { event: 'ui:open', where: { panel: 'brief' } } },
    { id: 'buy-router', text: 'Press B for the supplier. Buy one Hearth AX18 Wi-Fi router.', target: null, until: { event: 'inventory:changed', where: { itemId: 'rt-home' } } },
    { id: 'place-router', text: 'Press I and hold the router. Then look at the living room shelf and press E to put it there.', target: 'mount:shelf-router', until: { event: 'device:placed', where: { model: 'rt-home' } } },
    { id: 'buy-cable', text: 'Buy two packs of Cat 6 cable. Each pack is 30 metres.', target: null, until: { event: 'inventory:changed', where: { itemId: 'cat6' } } },
    { id: 'wan', text: 'Aim at the ONT port in the hall and press E to start a cable. Plug the other end into the router port marked WAN.', target: 'port:ont:lan1', until: { event: 'link:added', where: { aDev: 'ont', aPort: 'lan1', bPort: 'wan' } },
      mistakes: [{ dev: 'ont', port: 'lan1', notPort: 'wan', text: 'The ONT cable is in the wrong port, so nothing here has internet. Press X on it, then use the router port marked WAN.' }] },
    { id: 'lan', text: 'Go to the desk in the spare room and cable the Work PC to any LAN port on the router. Leave the laptop in the living room unplugged. It will use Wi-Fi.', target: 'port:pc:eth0', until: { event: 'link:added', where: { aDev: 'pc', aPort: 'eth0' } },
      mistakes: [{ dev: 'ont', port: 'lan1', notPort: 'wan', text: 'The ONT cable is in the wrong port, so nothing here has internet. Press X on it, then use the router port marked WAN.' },
        { dev: 'laptop', port: 'eth0', text: "A cable is fine for Priya's laptop, but this step is about the other computer: the Work PC, on the desk in the spare room." }] },
    { id: 'nas', text: 'Cable the Backup drive to a LAN port too. It is on the low shelf in the spare room.', target: 'port:nas:eth0', until: { req: 'backup' } },
    { id: 'printer', text: 'Now the Printer, on the spare room cabinet. Watch for green link lights.', target: 'port:printer:eth0', until: { req: 'print' } },
    { id: 'secure', text: 'Aim at the router and press F. In Management, set a password of 12 or more characters and switch off Telnet, HTTP and SNMP.', target: 'device:rt-home-1', until: { req: 'secure' } },
    { id: 'wifi', text: 'In the router Wireless tab, name the network, choose WPA2/WPA3 and set a password. Then press F on the laptop in the living room and join it.', target: 'device:laptop', until: { req: 'wifi' } },
    { id: 'phone', text: 'Join the phone in the bedroom to the same network.', target: 'device:phone', until: { req: 'bedroom' } },
    { id: 'submit', text: 'Press R to run the checks, then submit the job.', target: null, until: { event: 'site:complete' } },
  ],
  quizIds: ['q-nat-home', 'q-copper-limit', 'q-sae'],
  debrief: {
    summary: 'One box did five jobs here: router, switch, access point, DHCP server and NAT gateway. In bigger buildings those jobs are split across separate devices, but the jobs themselves do not change.',
    realWorld: [
      'Your PC got a private 192.168.1.x address by DHCP. Every website it visits sees the single public address on the WAN port, because the router translates it (NAT).',
      'Wired gigabit is steady. Wi-Fi speed falls with distance, walls and neighbours, so machines that never move are better on a cable.',
    ],
  },
};
