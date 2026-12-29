import { addr, edge, place, plug, pool, route, rule, set, shutUnused, ssid, trunk, vlans } from '../kit.js';

const names = vlans({ 10: 'medical', 20: 'servers', 30: 'staff', 40: 'visitors', 99: 'management' });
const P = (n) => `10.30.${n}`;
const REC = '10.30.20.10/32';
const DIR = '10.30.20.11/32';
const mgmt = (password) => ({ password, telnet: false, http: false, snmp: 'v3', syslogServer: '10.30.20.11', ntpServer: '10.30.20.11' });
export const rules = [
  rule('rule1', 'allow', 'ge1.10', 'ge1.20', 'any', REC, 'https'),
  rule('rule2', 'allow', 'ge1.10', 'ge1.20', '10.30.10.50/32', REC, 'dicom'),
  rule('rule3', 'allow', 'ge1.30', 'ge1.20', 'any', REC, 'https'),
  rule('rule4', 'allow', 'ge1.30', 'wan1', 'any', 'any', 'any'),
  rule('rule5', 'allow', 'ge1.40', 'wan1', 'any', 'any', 'any'),
  rule('rule6', 'allow', 'ge1.99', 'ge1.20', 'any', DIR, 'radius'),
  rule('rule7', 'allow', 'ge1.99', 'ge1.20', 'any', DIR, 'syslog'),
  rule('rule8', 'allow', 'ge1.99', 'ge1.20', 'any', DIR, 'ntp'),
  rule('rule9', 'allow', 'ge1.20', 'ge1.99', DIR, 'any', 'snmp'),
];
const nets = [10, 20, 30, 40, 99];
const wired = [['records', 2, 20], ['directory', 3, 20], ['monitor-1', 4, 10], ['monitor-2', 5, 10], ['monitor-3', 6, 10], ['imaging', 7, 10], ['reception-pc', 8, 30], ['printer', 9, 30]];
const ap = (dev, five, two, last) => set(dev, {
  ports: { eth0: trunk([30, 40], 99) }, l3: { vlan1: null, vlan99: addr(`10.30.99.${last}`) }, gateway: '10.30.99.1',
  ssids: [ssid('ssid1', 'Fernhill Staff', 30, '', { security: 'wpa3-enterprise' }), ssid('ssid2', 'Fernhill Visitors', 40, 'waiting-room-tea-3', { isolation: true })],
  radius: { serverIp: '10.30.20.11', secret: 'fernhill-radius-key-88' }, radios: { '2.4': { channel: two }, '5': { channel: five } }, mgmt: mgmt(`fernhill-air-${last}-ward`),
});

export const clinicSolution = {
  siteId: 'clinic', design: 'Firewall core with five VLANs, least-privilege rules, RADIUS Wi-Fi and a management network',
  steps: [
    place('fw1', 'fw-small', 'rack-main', 12), place('sw1', 'sw-m24p', 'rack-main', 10), place('ups1', 'ups-1500', 'rack-main', 1),
    place('ap1', 'ap-std', 'ceil-corridor'), place('ap2', 'ap-std', 'ceil-waiting'),
    plug('ont:lan1', 'fw1:wan1'), plug('fw1:ge1', 'sw1:ge1'), ...wired.map(([d, p]) => plug(`${d}:eth0`, `sw1:ge${p}`)),
    plug('ap1:eth0', 'sw1:ge11'), plug('ap2:eth0', 'sw1:ge12'),
    set('fw1', {
      l3: { wan1: addr('203.0.113.42', 30), ...Object.fromEntries(nets.map((v) => [`ge1.${v}`, addr(`${P(v)}.1`)])) },
      routes: [route('route1', '0.0.0.0', 0, '203.0.113.41')], nat: { enabled: true, outside: ['wan1'] },
      dhcp: { enabled: true, pools: [
        pool('pool1', `${P(10)}.0`, 24, `${P(10)}.100`, `${P(10)}.199`, `${P(10)}.1`, `${P(10)}.1`, [{ deviceId: 'imaging', ip: '10.30.10.50' }]),
        pool('pool2', `${P(30)}.0`, 24, `${P(30)}.100`, `${P(30)}.199`, `${P(30)}.1`, `${P(30)}.1`),
        pool('pool3', `${P(40)}.0`, 24, `${P(40)}.100`, `${P(40)}.249`, `${P(40)}.1`, `${P(40)}.1`)] },
      rules, defaultAction: 'deny', mgmt: mgmt('fernhill-edge-301'),
    }),
    set('sw1', { vlans: names, l3: { vlan1: null, vlan99: addr('10.30.99.2') }, gateway: '10.30.99.1', mgmt: mgmt('fernhill-core-302'),
      ports: { ge1: trunk(nets), ...Object.fromEntries(wired.map(([, p, v]) => [`ge${p}`, edge(v)])), ge11: trunk([30, 40], 99), ge12: trunk([30, 40], 99),
        ...shutUnused(24, ['ge1', 'ge11', 'ge12', ...wired.map(([, p]) => `ge${p}`)]) } }),
    ap('ap1', 100, 1, 11), ap('ap2', 149, 11, 12),
  ],
};
