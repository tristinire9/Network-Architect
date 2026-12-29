import { E, N, S, W, door, lamp, onDesk, onWall, person, prop, rack, req, shell, sign, win, workstation } from '../kit.js';

const ho1 = workstation('desk-ho-1', 'Head office desk 1', 9.4, 0.5, S, 'ho');
const ho2 = workstation('desk-ho-2', 'Head office desk 2', 12.4, 0.5, S, 'ho');
const pcA = workstation('desk-a', 'Harbour Street back desk', 26.4, 0.5, S, 'shop-a');
const pcB = workstation('desk-b', 'Mill Lane back desk', 42.4, 0.5, S, 'shop-b');

const shopFit = (x, zone, k, name) => ({
  props: [
    prop('counter', x + 5.6, 5.4, S), prop('shelf-low', x + 0.45, 2.6, E), prop('desk', x + 1.6, 0.5, S),
    prop('bookshelf', x + 0.3, 5.4, E), prop('bookshelf', x + 2.8, 7.6, N), prop('bookshelf', x + 6.4, 7.6, N), prop('crate', x + 7.4, 3, S), prop('plant', x + 0.5, 7.5, S), prop('box-stack', x + 3.4, 0.5, S),
  ],
  mounts: [
    onWall(`wall-isp-${k}`, `${name} wall`, x + 0.6, 1.6, 0.075, S, zone, { accepts: ['isp'] }),
    onDesk(`table-${k}`, `${name} comms table, left`, x + 1.3, 0.74, 0.5, S, zone), onDesk(`table-${k}-2`, `${name} comms table, right`, x + 1.95, 0.74, 0.5, S, zone),
    onDesk(`shelf-${k}`, `${name} shelf`, x + 0.45, 0.8, 2.6, E, zone), onDesk(`counter-${k}`, `${name} counter`, x + 5.2, 1.05, 5.4, S, zone),
    onWall(`wall-${k}`, `${name} side wall`, x + 0.075, 1.6, 3.8, E, zone),
  ],
});
const A = shopFit(20, 'shop-a', 'a', 'Harbour Street');
const B = shopFit(36, 'shop-b', 'b', 'Mill Lane');
const isp = (id, mount, name, gw, client) => ({ id, model: 'isp-ont', mount, name, tags: ['isp'], locked: true, config: { l3: { lan1: { ip: gw, prefix: 30 } }, isp: { clientIp: client, dhcp: false, mbps: 1000 } } });

export const branches = {
  id: 'branches', order: 8, hub: false, name: 'Tally Hardware', client: 'Grace Tally',
  contact: person('Grace Tally', 6.8, 5.2, S, { shirt: '#4F6B3A', trousers: '#5B4636', skin: '#D9A37F', hair: '#B9B4AA' }),
  tagline: 'Two shops, one head office, and the public internet in between.', difficulty: 4, unlockAfter: 'clinic',
  budget: 2250, targetSpend: 1870, fee: 2600,
  brief: {
    intro: 'Dad ran this on paper. I have one stock system at head office and two shops that ring up to ask what is on the shelf. I would like them to stop ringing.',
    needs: [
      'Both shops use the stock system at head office, and it has to be private. It holds supplier prices.',
      'The shops need to reach each other too, for transfers.',
      'Everyone browses the web and the tills take cards.',
      'Our web shop runs on a server at head office. Customers must be able to open shop.tally.example over HTTPS.',
    ],
    constraints: [
      'There is no cable between the buildings, and there never will be. Each one has its own internet line with a fixed address.',
      'If somebody breaks into the web shop server, they must not be able to get from there to anything else of ours.',
      'The three sites will be joined together, so no two of them can use the same addresses inside.',
    ],
    notes: [
      'A site-to-site VPN makes an encrypted tunnel between two routers across the internet. Each end needs the other end\'s public address, and the same key and settings.',
      'Head office has two internet lines. The second is a spare from another provider. It is a bonus if browsing at head office survives when the main one dies.',
      'The web address already points at head office\'s main public address. You forward HTTPS from there to the server.',
      'Harbour Street and Mill Lane are the two smaller buildings along the road to the east.',
    ],
  },
  addressPlan: [
    { label: 'Head office, main line', value: '203.0.113.18/30, gateway 203.0.113.17' },
    { label: 'Head office, spare line', value: '198.51.100.18/30, gateway 198.51.100.17' },
    { label: 'Harbour Street', value: '203.0.113.34/30, gateway 203.0.113.33' },
    { label: 'Mill Lane', value: '203.0.113.50/30, gateway 203.0.113.49' },
    { label: 'Web shop name', value: 'shop.tally.example, points to 203.0.113.18' },
    { label: 'Inside addresses', value: 'Any private ranges, as long as they do not overlap' },
    { label: 'Public DNS', value: '1.1.1.1 or 8.8.8.8' },
  ],
  objectives: ['1.3', '2.1', '3.4', '3.5', '4.3'],
  layout: {
    sky: '#F0B58A', ground: 'grass', sun: { color: '#FF9F5A', intensity: 1.7, dir: [-0.8, 0.5, 0.6] }, ambient: 0.75, fog: [60, 140],
    bounds: { min: [-3, -3], max: [48, 20] },
    spawn: { pos: [6.6, 13], yaw: 0 }, van: { pos: [12.6, 14.6], yaw: E },
    trayY: 2.6,
    zones: [
      { id: 'ho', name: 'Head office', rect: [0, 0, 14, 10], duct: null }, { id: 'shop-a', name: 'Harbour Street shop', rect: [20, 0, 28, 8], duct: null }, { id: 'shop-b', name: 'Mill Lane shop', rect: [36, 0, 44, 8], duct: null },
    ],
    zoneRuns: [],
    floors: [{ rect: [0, 0, 14, 10], mat: 'wood' }, { rect: [20, 0, 28, 8], mat: 'wood' }, { rect: [36, 0, 44, 8], mat: 'wood' }, { rect: [-3, 10, 48, 12.6], mat: 'concrete' }, { rect: [-3, 12.6, 48, 17], mat: 'asphalt' }, { rect: [-3, 17, 48, 20], mat: 'concrete' }],
    ceilings: [{ rect: [0, 0, 14, 10], y: 2.9 }, { rect: [20, 0, 28, 8], y: 2.9 }, { rect: [36, 0, 44, 8], y: 2.9 }],
    walls: [
      ...shell(0, 0, 14, 10, 'brick', { s: [win(3, 2.4), door(6.6, 1.8), win(10.6, 2.4)], n: [win(11, 0.9)], w: [win(6, 2)] }, 2.9),
      { a: [5.4, 0], b: [5.4, 4.6], h: 2.9, mat: 'drywall', openings: [door(3.4)] }, { a: [0, 4.6], b: [5.4, 4.6], h: 2.9, mat: 'drywall', openings: [] },
      ...shell(20, 0, 28, 8, 'brick', { s: [win(1.8, 2), door(4.6, 1.6), win(6.8, 1.6)], e: [win(3)] }, 2.9),
      ...shell(36, 0, 44, 8, 'brick', { s: [win(1.8, 2), door(4.6, 1.6), win(6.8, 1.6)], e: [win(3)] }, 2.9),
    ],
    props: [
      ...ho1.props, ...ho2.props, ...pcA.props, ...pcB.props, ...A.props, ...B.props,
      prop('shelf-low', 4, 0.4, S), prop('cabinet', 0.4, 3.6, E), prop('desk-long', 3, 7.2, S), prop('chair', 2.4, 8, N), prop('chair', 3.6, 8, N), prop('filing', 6, 0.5, S), prop('plant', 13.4, 9.4, S), prop('plant', 0.6, 9.4, S), prop('sofa', 13.3, 6, W), prop('whiteboard', 5.52, 1.4, E, { y: 1.6 }),
      prop('tree', 17, 6, S), prop('tree', 32, 5, S), prop('tree', 17, 1, S), prop('tree', 32, 0, S), prop('bush', 1.6, 10.8, S), prop('bush', 4, 10.8, S), prop('street-lamp', 16, 11.4, S), prop('street-lamp', 32, 11.4, S), prop('bollard', 23, 9.4, S), prop('bollard', 26.2, 9.4, S), prop('bollard', 39, 9.4, S), prop('bollard', 42.2, 9.4, S),
      prop('fence', 30, 8.4, S), prop('fence', 34, 8.4, S), prop('dumpster', 46, 1, S),
    ],
    lights: [lamp(2.7, 2.7, 2.6, '#FFE0B0', 1, 7), lamp(9.6, 2.7, 3, '#FFE0B0', 1), lamp(5, 2.7, 7.4, '#FFE0B0', 1), lamp(23, 2.7, 2.6, '#FFE0B0', 1), lamp(25, 2.7, 6, '#FFE0B0', 1), lamp(39, 2.7, 2.6, '#FFE0B0', 1), lamp(41, 2.7, 6, '#FFE0B0', 1)],
    mounts: [
      rack('rack-ho', 'Head office rack', 1.4, 0.5, S, 'ho', 12),
      onWall('wall-isp-main', 'Server room wall, left', 2.3, 1.7, 0.075, S, 'ho', { accepts: ['isp'] }), onWall('wall-isp-backup', 'Server room wall, right', 2.9, 1.7, 0.075, S, 'ho', { accepts: ['isp'] }),
      onDesk('shelf-stock', 'Server shelf, left', 3.72, 0.8, 0.44, S, 'ho'), onDesk('shelf-web', 'Server shelf, right', 4.28, 0.8, 0.44, S, 'ho'), onDesk('cabinet-ho', 'Server room cabinet', 0.4, 1.1, 3.6, E, 'ho'),
      ...ho1.mounts, ...ho2.mounts, ...pcA.mounts, ...pcB.mounts, ...A.mounts, ...B.mounts,
      onDesk('counter-a-printer', 'Harbour Street counter, right', 26.05, 1.05, 5.4, S, 'shop-a'),
    ],
    rf: [],
    labels: [sign('Tally Hardware', 6.6, 2.65, 10.1, S, 0.4), sign('Tally: Harbour Street', 24.6, 2.65, 8.1, S, 0.3), sign('Tally: Mill Lane', 40.6, 2.65, 8.1, S, 0.3), sign('Server room', 5.5, 2.5, 3.4, E)],
  },
  devices: [
    isp('isp-main', 'wall-isp-main', 'Main internet line', '203.0.113.17', '203.0.113.18'), isp('isp-backup', 'wall-isp-backup', 'Spare internet line', '198.51.100.17', '198.51.100.18'),
    isp('isp-a', 'wall-isp-a', 'Harbour Street internet line', '203.0.113.33', '203.0.113.34'), isp('isp-b', 'wall-isp-b', 'Mill Lane internet line', '203.0.113.49', '203.0.113.50'),
    { id: 'stock', model: 'server-tower', mount: 'shelf-stock', name: 'Stock system', tags: ['inside'], config: { services: ['https', 'sql'] } },
    { id: 'web', model: 'server-tower', mount: 'shelf-web', name: 'Web shop server', tags: ['web'], config: { services: ['https'] } },
    { id: 'ho-1', model: 'pc', mount: 'desk-ho-1', name: 'Head office PC 1', tags: ['ho', 'inside', 'staff'] },
    { id: 'ho-2', model: 'pc', mount: 'desk-ho-2', name: 'Head office PC 2', tags: ['ho', 'inside', 'staff'] },
    { id: 'pc-a', model: 'pc', mount: 'desk-a', name: 'Harbour Street PC', tags: ['shop-a', 'inside', 'staff'] },
    { id: 'pos-a', model: 'pos', mount: 'counter-a', name: 'Harbour Street till', tags: ['shop-a', 'inside', 'staff'] },
    { id: 'printer-a', model: 'printer', mount: 'counter-a-printer', name: 'Harbour Street label printer', tags: ['shop-a', 'inside'] },
    { id: 'pc-b', model: 'pc', mount: 'desk-b', name: 'Mill Lane PC', tags: ['shop-b', 'inside', 'staff'] },
    { id: 'pos-b', model: 'pos', mount: 'counter-b', name: 'Mill Lane till', tags: ['shop-b', 'inside', 'staff'] },
  ],
  links: [], publicDns: { 'shop.tally.example': '203.0.113.18' },
  requirements: [
    req('web', 'reach', { from: 'tag:staff', to: 'name:www.example.com', service: 'https' }, {
      label: 'Every PC and till can browse the web', why: 'Suppliers, cards, tide times.',
      hint: 'Each building needs its public address, a default route and NAT.', objectives: ['2.1', '3.4'] }),
    req('tunnels', 'tunnel', { from: ['tag:shop-a', 'tag:shop-b'], to: 'dev:stock' }, {
      label: 'Both shops reach the stock system through an encrypted tunnel', why: 'The internet is a public road.',
      hint: 'Tunnel up on both ends first. Then a route on both sides: shop to head office, and head office back to the shop.', objectives: ['3.5', '2.1'] }),
    req('stock', 'reach', { from: ['tag:shop-a', 'tag:shop-b', 'tag:ho'], to: 'dev:stock', service: 'https' }, {
      label: 'Shops and head office open the stock system over HTTPS', why: 'So that the phone stops ringing.',
      hint: 'The head office firewall treats a tunnel as an interface, so it needs a rule from the tunnel to the inside.', objectives: ['4.3'] }),
    req('transfers', 'reach', { from: ['dev:pc-a', 'dev:pc-b'], to: ['dev:pc-a', 'dev:pc-b', 'dev:printer-a'] }, {
      label: 'The shops can reach each other', why: 'Mill Lane prints transfer labels at Harbour Street.',
      hint: 'In a hub and spoke, shop to shop traffic goes in one tunnel and out of the other. Each shop needs a route to the other.', objectives: ['1.6', '2.1'] }),
    req('overlap', 'separate', { groups: ['tag:shop-a', 'tag:shop-b', 'tag:ho', 'tag:web'] }, {
      label: 'No two sites share a subnet', why: 'A router cannot send traffic to two places with the same address.',
      hint: 'Pick a different range for each building, and another for the web server.', objectives: ['1.7'] }),
    req('shop-online', 'publish', { server: 'dev:web', service: 'https', names: ['shop.tally.example'] }, {
      label: 'shop.tally.example opens from the internet', why: 'Saturday night orders.',
      hint: 'Port forward TCP 443 on 203.0.113.18 to the web server, and a rule that lets it in.', objectives: ['3.4', '4.3'] }),
    req('dmz', 'isolate', { from: 'dev:web', to: 'tag:inside' }, {
      label: 'The web server cannot open connections to anything inside', why: 'The most exposed machine should be the least trusted.',
      hint: 'Give it its own firewall port (a screened subnet) and allow nothing from there to the inside or the tunnels.', objectives: ['4.3'] }),
    req('spare-line', 'resilient', { from: 'tag:ho', to: 'name:www.example.com', service: 'https', fail: ['dev:isp-main'] }, {
      label: 'Head office keeps browsing if the main line dies', why: 'The spare line has been paid for since 2019.', bonus: true,
      hint: 'A second default route with a higher distance waits until the first one disappears. NAT is needed on both lines.', objectives: ['2.1', '3.3'] }),
    req('strong-vpn', 'tunnel', { from: ['tag:shop-a', 'tag:shop-b'], to: 'dev:stock', encryption: 'aes256', ike: 'ikev2' }, {
      label: 'Every tunnel uses IKEv2 and AES-256', why: '3DES and IKEv1 are retired.', bonus: true, hint: 'Both ends must be set the same.', objectives: ['3.5', '4.1'] }),
  ],
  hints: [
    'Build one building at a time: public address, default route, NAT, browse. Only then start on tunnels.',
    'Give each tunnel a tiny subnet of its own, such as 172.16.0.0/30, with one address at each end.',
    'If the shop can send but gets nothing back, head office has no route to the shop\'s network.',
    'A firewall denies by default. List the pairs that need to talk: inside to outside, tunnels to inside, tunnel to tunnel, and internet to web server.',
  ],
  quizIds: ['q-ipsec', 'q-floating-static', 'q-screened-subnet'],
  debrief: {
    summary: 'You joined three private networks over a public one with a hub and spoke VPN, and put the public server in a screened subnet where it can do little harm.',
    realWorld: [
      'Overlapping addresses are the commonest reason a merger or a new branch is painful. Plan the whole organisation\'s ranges before the first site.',
      'With two shops, static routes are fine. With twenty, use a routing protocol such as OSPF over the tunnels, or SD-WAN.',
      'A floating static route only notices that the line is down if its next hop disappears. Real routers add a probe to check beyond it.',
    ],
  },
};
