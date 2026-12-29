import { E, N, S, W, addr, door, gap, lamp, onCeiling, onDesk, onWall, person, prop, rack, req, sign, wall, win, workstation } from '../kit.js';

const z = 'main';
const reception = workstation('desk-reception', 'Reception desk', 2.4, 10.6, S, z);
const consult1 = workstation('desk-consult-1', 'Consulting room 1 desk', 13, 0.5, S, z);
const consult2 = workstation('desk-consult-2', 'Consulting room 2 desk', 18, 0.5, S, z);
const staffWifi = { wifi: { ssid: 'Fernhill Staff', psk: '', eap: true } };
const visitorWifi = { wifi: { ssid: 'Fernhill Visitors', psk: 'waiting-room-tea-3' } };

export const clinic = {
  id: 'clinic', order: 7, hub: false, name: 'Fernhill Day Clinic', client: 'Dr. Samir Haddad',
  contact: person('Dr. Samir Haddad', 9.6, 9.2, S, { shirt: '#E8EEF0', trousers: '#33444E', skin: '#B98260', hair: '#3A3A3A' }),
  tagline: 'The auditor has a list. Every line on it begins with "must not".', difficulty: 4, unlockAfter: 'library',
  budget: 2950, targetSpend: 2450, fee: 2200,
  brief: {
    intro: 'The auditor was here for one afternoon and left me four pages. The short version is that everything can talk to everything, and nothing should.',
    needs: [
      'The three patient monitors send readings to the records server over HTTPS. The imaging workstation sends pictures to it over DICOM.',
      'Staff laptops and the reception PC open records in a browser, over HTTPS. They also need the internet and the printer.',
      'Visitors in the waiting area get the internet.',
      'Staff sign in to the Wi-Fi with their own accounts, checked by the directory server. No shared password for staff.',
    ],
    constraints: [
      'Medical devices must not reach the internet, and nobody on the staff or visitor networks may reach them.',
      'The records database (SQL) must not be open to anyone but the server itself. Monitors get HTTPS and nothing else.',
      'Visitors must not reach anything inside the building.',
      'Every router, firewall, switch and access point must have a strong password and no unencrypted management.',
    ],
    notes: [
      'The records server and the directory server are run by the software supplier. Their addresses are fixed and you cannot change them, so your server network has to match.',
      'The directory server answers RADIUS, and also collects logs (syslog), gives out the time (NTP) and polls equipment by SNMP.',
      'The laptops are already enrolled for WPA2/WPA3 Enterprise. All they need is an access point offering the right name.',
      'The imaging room has concrete walls.',
    ],
  },
  addressPlan: [
    { label: 'Your public address', value: '203.0.113.42/30' },
    { label: 'Internet gateway', value: '203.0.113.41' },
    { label: 'Records server', value: '10.30.20.10/24, gateway 10.30.20.1 (HTTPS, SQL, DICOM)' },
    { label: 'Directory server', value: '10.30.20.11/24, gateway 10.30.20.1 (RADIUS, syslog, NTP, SNMP)' },
    { label: 'RADIUS secret', value: 'fernhill-radius-key-88' },
    { label: 'Staff Wi-Fi', value: 'Fernhill Staff, Enterprise sign-in' },
    { label: 'Visitor Wi-Fi', value: 'Fernhill Visitors / waiting-room-tea-3' },
    { label: 'Other networks', value: 'Anything else inside 10.30.0.0/16' },
    { label: 'Public DNS', value: '1.1.1.1 or 8.8.8.8' },
  ],
  objectives: ['3.2', '4.1', '4.2', '4.3', '1.4'],
  layout: {
    sky: '#DCEBE8', ground: 'grass', sun: { color: '#FFFFFF', intensity: 1.6, dir: [0.4, 1, 0.5] }, ambient: 0.9, fog: null,
    bounds: { min: [-3, -2], max: [24, 21] },
    spawn: { pos: [9.6, 16], yaw: 0 }, van: { pos: [15.4, 18.2], yaw: E },
    trayY: 2.6,
    zones: [{ id: z, name: 'Clinic', rect: [0, 0, 21, 14], duct: null }], zoneRuns: [],
    floors: [{ rect: [0, 0, 4, 5], mat: 'concrete' }, { rect: [4, 0, 11, 5], mat: 'vinyl' }, { rect: [11, 0, 21, 5], mat: 'vinyl' }, { rect: [0, 5, 21, 14], mat: 'tile' }, { rect: [-3, 14, 24, 21], mat: 'asphalt' }],
    ceilings: [{ rect: [0, 0, 21, 14], y: 2.9 }],
    walls: [
      wall(0, 0, 21, 0, 'brick', [win(14.8, 1), win(19.8, 1)], 2.9), wall(0, 0, 0, 14, 'brick', [win(9, 2)], 2.9), wall(21, 0, 21, 14, 'brick', [win(9.5, 2)], 2.9), wall(0, 14, 21, 14, 'brick', [win(4, 2.4), door(9.6, 2), win(16, 2.4)], 2.9),
      wall(0, 5, 4, 5, 'drywall', [door(2.6)], 2.9), wall(4, 5, 11, 5, 'concrete', [door(5.4, 1.5)], 2.9), wall(11, 5, 21, 5, 'drywall', [door(2.6), door(7.4)], 2.9),
      wall(4, 0, 4, 5, 'concrete', [], 2.9), wall(11, 0, 11, 5, 'concrete', [], 2.9), wall(16, 0, 16, 5, 'drywall', [], 2.9),
      wall(14.6, 8, 14.6, 14, 'drywall', [gap(1.4, 1.8)], 2.9), wall(14.6, 8, 21, 8, 'drywall', [], 2.9),
    ],
    props: [
      ...reception.props, ...consult1.props, ...consult2.props,
      prop('counter', 3, 12.3, S), prop('cabinet', 0.35, 11.4, E), prop('plant', 0.5, 13.5, S),
      prop('sofa', 7, 13.4, N), prop('sofa', 12.4, 13.4, N), prop('table-round', 5.4, 11.6, S), prop('table-round', 12.4, 11.4, S), prop('chair', 13.4, 9.6, W), prop('plant', 14.1, 8.6, S),
      prop('scanner-mri', 6, 1.6, S), prop('desk', 9.8, 0.5, S), prop('filing', 10.5, 3.6, W),
      prop('exam-bed', 15.3, 3.4, S), prop('cabinet', 11.4, 2.8, E), prop('exam-bed', 20.2, 3.4, S), prop('cabinet', 16.4, 2.8, E),
      prop('exam-bed', 19.6, 10, S), prop('curtain', 18.2, 10.4, E, { y: 0 }), prop('exam-bed', 16.8, 10, S), prop('cabinet', 20.6, 12.4, W), prop('chair', 16, 13.3, N),
      prop('shelf-low', 3.4, 0.4, S), prop('crac', 0.6, 3.6, E), prop('box-stack', 3.5, 4.4, S),
      prop('tree', -1.6, 3, S), prop('tree', 22.6, 5, S), prop('bush', 3, 14.8, S), prop('bush', 6, 14.8, S), prop('bush', 13, 14.8, S), prop('bush', 17, 14.8, S), prop('street-lamp', 6, 17.6, S), prop('bollard', 8, 15.4, S), prop('bollard', 11.2, 15.4, S),
    ],
    lights: [lamp(2, 2.7, 2.5, '#FFFFFF', 0.9, 6), lamp(7.5, 2.7, 2.5, '#FFFFFF', 1, 8), lamp(13.5, 2.7, 2.5, '#FFFFFF', 0.9, 7), lamp(18.5, 2.7, 2.5, '#FFFFFF', 0.9, 7), lamp(4, 2.7, 9.6, '#FFFFFF', 1, 9), lamp(10.4, 2.7, 9.6, '#FFFFFF', 1, 9), lamp(18, 2.7, 10.8, '#FFFFFF', 0.9, 8)],
    mounts: [
      rack('rack-main', 'Server room rack', 1.6, 0.5, S, z, 14), onWall('wall-spare', 'Server room wall, by the rack', 2.4, 1.6, 0.075, S, z), onWall('wall-ont', 'Server room wall', 0.075, 1.5, 2.1, E, z, { accepts: ['isp'] }),
      onDesk('shelf-server', 'Server room shelf', 3.4, 0.8, 0.42, S, z),
      ...reception.mounts, ...consult1.mounts, ...consult2.mounts,
      onDesk('cabinet-printer', 'Reception cabinet', 0.35, 1.1, 11.4, E, z), onDesk('desk-imaging', 'Imaging desk', 9.6, 0.74, 0.5, S, z), onDesk('filing-imaging', 'Imaging room cabinet', 10.5, 1.3, 3.6, W, z),
      onDesk('cabinet-1', 'Room 1 cabinet', 11.4, 1.1, 2.8, E, z), onDesk('cabinet-2', 'Room 2 cabinet', 16.4, 1.1, 2.8, E, z), onDesk('cabinet-3', 'Recovery bay cabinet', 20.6, 1.1, 12.4, W, z),
      onDesk('table-wait-1', 'Waiting area table', 5.4, 0.74, 11.6, S, z), onDesk('table-wait-2', 'Waiting area table, east', 12.4, 0.74, 11.4, S, z),
      onCeiling('ceil-corridor', 'Corridor ceiling, east', 14, 2.85, 6.5, S, z), onCeiling('ceil-imaging', 'Imaging room ceiling', 8.4, 2.85, 3.6, S, z), onCeiling('ceil-waiting', 'Waiting area ceiling', 8.4, 2.85, 9.4, S, z), onCeiling('ceil-recovery', 'Recovery bay ceiling', 17.9, 2.85, 12, S, z),
    ],
    rf: [{ pos: [11, 3, 24], band: '5', channel: 36, width: 80, dbm: 23, label: 'Pharmacy opposite' }, { pos: [-3, 2, 9], band: '2.4', channel: 6, width: 20, dbm: 17, label: 'Dentist next door' }],
    labels: [sign('Server room', 2.6, 2.45, 5.1, S), sign('Imaging', 9.4, 2.45, 5.1, S), sign('Room 1', 13.6, 2.45, 5.1, S), sign('Room 2', 18.4, 2.45, 5.1, S), sign('Recovery', 14.5, 2.6, 9.4, W), sign('Fernhill Day Clinic', 9.6, 2.65, 14.1, S, 0.32)],
  },
  devices: [
    { id: 'ont', model: 'isp-ont', mount: 'wall-ont', name: 'ISP fibre terminal', tags: ['isp'], locked: true,
      config: { l3: { lan1: { ip: '203.0.113.41', prefix: 30 } }, isp: { clientIp: '203.0.113.42', dhcp: false, mbps: 1000 } } },
    { id: 'records', model: 'server-rack', mount: 'rack-main', slot: 4, name: 'Records server', tags: ['server', 'records'], locked: true,
      config: { l3: { eth0: addr('10.30.20.10') }, gateway: '10.30.20.1', dnsServers: ['10.30.20.1'], services: ['https', 'sql', 'dicom'] } },
    { id: 'directory', model: 'server-tower', mount: 'shelf-server', name: 'Directory server', tags: ['server'], locked: true,
      config: { l3: { eth0: addr('10.30.20.11') }, gateway: '10.30.20.1', dnsServers: ['10.30.20.1'], services: ['ldaps', 'syslog', 'ntp'], radiusServer: { enabled: true, secret: 'fernhill-radius-key-88' } } },
    { id: 'monitor-1', model: 'med-monitor', mount: 'cabinet-1', name: 'Patient monitor, room 1', tags: ['medical', 'monitor'] },
    { id: 'monitor-2', model: 'med-monitor', mount: 'cabinet-2', name: 'Patient monitor, room 2', tags: ['medical', 'monitor'] },
    { id: 'monitor-3', model: 'med-monitor', mount: 'cabinet-3', name: 'Patient monitor, recovery', tags: ['medical', 'monitor'] },
    { id: 'imaging', model: 'med-imaging', mount: 'desk-imaging', name: 'Imaging workstation', tags: ['medical', 'imaging'] },
    { id: 'reception-pc', model: 'pc', mount: 'desk-reception', name: 'Reception PC', tags: ['staff'] },
    { id: 'printer', model: 'printer', mount: 'cabinet-printer', name: 'Reception printer', tags: ['printer'] },
    { id: 'laptop-1', model: 'laptop', mount: 'desk-consult-1', name: 'Room 1 laptop', tags: ['staff', 'staff-wifi'], config: staffWifi },
    { id: 'laptop-2', model: 'laptop', mount: 'desk-consult-2', name: 'Room 2 laptop', tags: ['staff', 'staff-wifi'], config: staffWifi },
    { id: 'laptop-3', model: 'laptop', mount: 'filing-imaging', name: 'Imaging room laptop', tags: ['staff', 'staff-wifi'], config: staffWifi },
    { id: 'visitor-1', model: 'mobile', mount: 'table-wait-1', name: "Visitor's phone 1", tags: ['visitor'], config: visitorWifi },
    { id: 'visitor-2', model: 'mobile', mount: 'table-wait-2', name: "Visitor's phone 2", tags: ['visitor'], config: visitorWifi },
  ],
  links: [], publicDns: {},
  requirements: [
    req('readings', 'reach', { from: 'tag:monitor', to: 'dev:records', service: 'https' }, {
      label: 'Monitors send readings to the records server over HTTPS', why: 'This is the one thing they are for.',
      hint: 'Records is at 10.30.20.10. A firewall drops anything you have not allowed.', objectives: ['1.4', '4.3'] }),
    req('least', 'isolate', { from: 'tag:monitor', to: 'dev:records', services: ['sql', 'ssh', 'smb', 'dicom', 'http'] }, {
      label: 'Monitors reach nothing else on the records server', why: 'Least privilege: allow the one service, not the whole machine.',
      hint: 'Put the service in the allow rule, not "any". Imaging needs DICOM, the monitors do not.', objectives: ['4.1', '4.3'] }),
    req('pictures', 'reach', { from: 'dev:imaging', to: 'dev:records', service: 'dicom' }, {
      label: 'Imaging sends pictures over DICOM', why: 'DICOM is the medical imaging protocol, here on TCP 104.',
      hint: 'Give the imaging workstation a known address (static or reserved) so that a rule can name it.', objectives: ['1.4'] }),
    req('med-offline', 'isolate', { from: 'tag:medical', to: 'internet' }, {
      label: 'Medical devices have no internet', why: 'Their software is too old to be out there.',
      hint: 'No rule from the medical network to the outside port, or an explicit deny.', objectives: ['4.3'] }),
    req('med-wall', 'isolate', { from: ['tag:staff', 'tag:visitor'], to: 'tag:medical' }, {
      label: 'Staff and visitors cannot reach medical devices', why: 'A laptop with a virus should not get near a patient monitor.',
      hint: 'Medical devices need a network of their own.', objectives: ['4.1', '4.3'] }),
    req('staff-records', 'reach', { from: 'tag:staff', to: ['dev:records', 'name:www.example.com'], service: 'https' }, {
      label: 'Staff open records and websites over HTTPS', why: 'Appointments on one side, guidelines on the other.',
      hint: 'Two allow rules: staff to records, and staff to the outside.', objectives: ['4.3'] }),
    req('staff-print', 'reach', { from: 'tag:staff', to: 'dev:printer', service: 'http' }, {
      label: 'Staff can print', why: 'Prescriptions.', hint: 'Put the printer in the staff network.', objectives: ['1.7'] }),
    req('no-sql', 'isolate', { from: ['tag:staff', 'tag:visitor'], to: 'dev:records', services: ['sql'] }, {
      label: 'Nobody reaches the records database directly', why: 'The web page checks who you are. The database port does not.',
      hint: 'Rules are read from the top and the first match wins. Look for a broad allow above the rest.', objectives: ['4.3'] }),
    req('enterprise', 'wifi', { clients: 'tag:staff-wifi', ssid: 'Fernhill Staff', minRssi: -67, minMbps: 50, security: ['wpa2-enterprise', 'wpa3-enterprise'] }, {
      label: 'Staff sign in to Wi-Fi with their own accounts', why: 'When somebody leaves, you close one account and change nothing else.',
      hint: 'Enterprise security, plus the RADIUS server address and secret on each access point. The access point itself needs an address and a path to the server.', objectives: ['2.3', '4.1'] }),
    req('visitors', 'reach', { from: 'tag:visitor', to: 'name:www.example.com', service: 'https' }, {
      label: 'Visitors get the internet', why: 'Waiting is dull.', hint: 'A second Wi-Fi name in its own VLAN.', objectives: ['2.3'] }),
    req('visitor-wall', 'isolate', { from: 'tag:visitor', to: ['tag:staff', 'tag:server', 'dev:printer'] }, {
      label: 'Visitors reach nothing inside', why: 'Page one of the audit.', hint: 'Allow visitors only towards the outside interface.', objectives: ['4.3'] }),
    req('hardened', 'harden', { devices: ['kind:firewall', 'kind:router', 'kind:switch', 'kind:ap'], checks: ['strong-password', 'no-cleartext', 'ssh-or-https', 'snmp-safe', 'wifi-strong'] }, {
      label: 'All network kit is hardened', why: 'Page two of the audit.', hint: 'Passwords of 12 or more, Telnet and HTTP off, SNMP off or v3.', objectives: ['4.3'] }),
    req('watched', 'monitored', { devices: ['kind:firewall', 'kind:router', 'kind:switch', 'kind:ap'], collector: 'dev:directory', methods: ['syslog', 'ntp', 'snmp'] }, {
      label: 'Network kit logs to the directory server and shares its clock', why: 'Logs are useless if every device thinks it is a different time.', bonus: true,
      hint: 'Set syslog and NTP to 10.30.20.11 and SNMP to v3 on every device. The switch and access points need addresses, and rules that let the traffic through both ways.', objectives: ['3.2', '3.4'] }),
    req('battery', 'ups', { devices: ['kind:firewall', 'kind:router', 'kind:switch', 'dev:records'] }, {
      label: 'The server room rides out a power cut', why: 'So that readings are not lost.', bonus: true, hint: 'Add up the rack: servers, switch, firewall and the PoE it supplies.', objectives: ['2.4', '3.3'] }),
    req('edges', 'harden', { devices: 'kind:switch', checks: ['edge-protected', 'unused-ports-off'] }, {
      label: 'Switch ports are protected', why: 'Page four. A spare port in a waiting room is a way in.', bonus: true, hint: 'PortFast and BPDU guard on ports with a client. Shut the rest.', objectives: ['4.3', '2.2'] }),
  ],
  hints: [
    'List who may talk to whom, and on which service, before you touch the firewall. Your allow rules are that list.',
    'The firewall denies by default, so you mostly need allows. Keep each one narrow: from, to, address, service.',
    'Access points and switches are devices too. Give them a management network with a rule for RADIUS, syslog and NTP to the directory server.',
    'If staff Wi-Fi says "no RADIUS", check in this order: does the access point have an address, can it reach 10.30.20.11, does the secret match.',
  ],
  quizIds: ['q-rule-order', 'q-radius-ports', 'q-least-privilege'],
  debrief: {
    summary: 'You turned a flat network into zones with a firewall between them, and allowed only the conversations on the list. That is segmentation with least privilege.',
    realWorld: [
      'Medical and industrial devices often cannot be patched. Isolating them is the normal way to manage that risk.',
      'Real enterprise Wi-Fi also checks a certificate, so that a laptop cannot be fooled by a fake access point with the same name.',
      'SNMPv3 adds authentication and encryption. Versions 1 and 2c send a community string in the clear.',
    ],
  },
};
