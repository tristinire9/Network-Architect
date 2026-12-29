import { describe, expect, it } from 'vitest';
import { evaluate, select } from '../../src/sim/index.js';
import { access, defaultVia, host, ip, isp, joins, lab, pool, rule, ssid, trunk, vlans, wan } from './lab.js';

/** Firewall with a staff and a server network, a managed switch, a phone and an access point. */
const office = (change = {}) => lab({
  isp: isp(),
  fw: ['fw-small', {
    l3: { wan1: wan(), 'ge1.10': ip('10.0.10.1'), 'ge1.20': ip('10.0.20.1') }, routes: [defaultVia('203.0.113.1')], nat: { enabled: true, outside: ['wan1'], portForwards: [{ id: 'f', proto: 'tcp', outsidePort: 443, insideIp: '10.0.20.5', insidePort: 443 }] },
    rules: [rule('a', 'allow', { from: 'ge1.10', to: 'wan1' }), rule('b', 'allow', { from: 'wan1', to: 'ge1.20', service: 'https' })],
    dhcp: { enabled: true, pools: [pool('10.0.10.0')] }, ...change.fw,
  }],
  sw: ['sw-m24p', { vlans: vlans(10, 20), l3: { vlan1: null, vlan20: ip('10.0.20.2') }, gateway: '10.0.20.1', ports: { ge1: trunk([10, 20]), ge2: access(10), ge3: access(20), ge4: access(10), ge5: trunk([10]) }, ...change.sw }],
  pc: ['pc', {}, { tags: ['staff'] }], phone: ['phone-voip', {}, { tags: ['staff'] }],
  srv: ['server-tower', host('10.0.20.5', '10.0.20.1', 24, { services: ['https', 'syslog', 'ntp', 'smb'], ...change.srv })],
  ap: ['ap-std', { ssids: [ssid('Staff', { vlan: 10 })], ...change.ap }, { pos: [0, 2, 0] }], tab: ['tablet', joins('Staff'), { pos: [3, 2, 0] }],
}, ['isp:lan1 fw:wan1', 'fw:ge1 sw:ge1', 'sw:ge2 pc:eth0', 'sw:ge3 srv:eth0', 'sw:ge4 phone:eth0', 'sw:ge5 ap:eth0'], { site: { publicDns: { 'shop.lab': '203.0.113.2', 'old.lab': '203.0.113.9' } } });

const good = office();
const ok = (type, params, more) => expect(good.check(type, params, more), JSON.stringify(good.check(type, params, more))).toMatchObject({ pass: true });
const no = (net, type, params, words, more) => {
  const r = net.check(type, params, more);
  expect(r.pass, r.detail).toBe(false);
  if (words) expect(r.detail).toContain(words);
};

describe('selectors', () => {
  it('match by id, tag, kind, model, zone and mount, without duplicates', () => {
    const s = (sel) => select(good.analysis, sel);
    expect(s('dev:pc')).toEqual(['pc']);
    expect(s(['tag:staff', 'dev:pc'])).toEqual(['pc', 'phone']);
    expect(s('kind:switch')).toEqual(['sw']);
    expect(s('model:ap-std')).toEqual(['ap']);
    expect(s('mount:m-srv')).toEqual(['srv']);
    expect(s('zone:z')).toHaveLength(8);
    expect(s('dev:ghost')).toEqual([]);
  });
  it('fail when nothing matches', () => no(good, 'reach', { from: 'kind:ups', to: 'internet' }, 'Nothing is installed here yet'));
});

describe('requirement types', () => {
  it('reach', () => {
    ok('reach', { from: 'tag:staff', to: 'internet' });
    ok('reach', { from: 'dev:pc', to: 'name:www.example.com', service: 'https' });
    no(good, 'reach', { from: 'dev:pc', to: 'dev:srv' }, 'pc cannot reach srv: fw blocks');
  });
  it('isolate', () => {
    ok('isolate', { from: 'tag:staff', to: 'dev:srv' });
    no(good, 'isolate', { from: 'dev:pc', to: 'dev:phone' }, 'pc can reach phone');
    no(good, 'isolate', { from: 'dev:pc', to: 'internet', services: ['https'] }, 'can reach');
    no(office({ fw: { dhcp: { enabled: false } } }), 'isolate', { from: 'dev:pc', to: 'dev:srv' }, 'once everything is online');
  });
  it('isolate counts a closed service as reached', () => {
    const open = office({ fw: { rules: [rule('a', 'allow', { service: 'ssh' })] } });
    no(open, 'isolate', { from: 'dev:pc', to: 'dev:srv', services: ['ssh'] }, 'can reach srv on ssh');
  });
  it('publish', () => {
    ok('publish', { server: 'dev:srv', service: 'https', names: ['shop.lab'] });
    no(good, 'publish', { server: 'dev:srv', service: 'https', names: ['old.lab'] }, 'old.lab points to 203.0.113.9');
    no(good, 'publish', { server: 'dev:srv', service: 'smb' }, 'cannot be reached');
    no(office({ fw: { rules: [] } }), 'publish', { server: 'dev:srv', service: 'https' }, 'blocks HTTPS');
  });
  it('throughput', () => {
    ok('throughput', { from: 'dev:pc', to: 'internet', minMbps: 500 });
    no(good, 'throughput', { from: 'dev:pc', to: 'internet', minMbps: 501 }, 'runs at 500 Mbps');
  });
  it('load adds up flows on shared links, both ways separately', () => {
    ok('load', { flows: [{ from: 'tag:staff', to: 'internet', mbps: 250 }] });
    no(good, 'load', { flows: [{ from: 'tag:staff', to: 'internet', mbps: 260 }] }, 'Too much traffic');
    ok('load', { flows: [{ from: 'dev:pc', to: 'dev:phone', mbps: 900 }, { from: 'dev:phone', to: 'dev:pc', mbps: 900 }] });
    no(good, 'load', { flows: [{ from: 'dev:tab', to: 'dev:pc', mbps: 450 }] }, 'GHz radio on ap');
  });
  it('wifi', () => {
    ok('wifi', { clients: 'dev:tab', ssid: 'Staff', minMbps: 100, security: ['wpa2-psk'] });
    no(good, 'wifi', { clients: 'dev:tab', security: ['wpa3-sae'] }, 'wpa2-psk');
    no(good, 'wifi', { clients: 'dev:tab', ssid: 'Guest' }, 'should be on Guest');
    no(good, 'wifi', { clients: 'dev:tab', minRssi: -10 }, 'needs -10 dBm');
    no(office({ ap: { ssids: [ssid('Staff', { psk: 'different-key' })] } }), 'wifi', { clients: 'dev:tab' }, 'wrong Wi-Fi password');
  });
  it('poe', () => {
    ok('poe', { devices: ['dev:phone', 'dev:ap'] });
    no(office({ sw: { ports: { ge4: { poe: false } } } }), 'poe', { devices: 'dev:phone' }, 'phone has no power');
  });
  it('addressing', () => {
    ok('addressing', { devices: 'tag:staff', within: '10.0.0.0/16', method: 'dhcp', minHosts: 100, sameSubnet: true });
    no(good, 'addressing', { devices: 'dev:srv', method: 'dhcp' }, 'static address');
    no(good, 'addressing', { devices: 'dev:srv', within: '10.0.10.0/24' }, 'not inside');
    no(good, 'addressing', { devices: 'dev:srv', within: '10.0.20.0/25' }, 'not inside');
    no(good, 'addressing', { devices: 'dev:srv', maxHosts: 100 }, 'holds 254 hosts');
    no(good, 'addressing', { devices: ['dev:pc', 'dev:srv'], sameSubnet: true }, 'different subnets');
  });
  it('separate', () => {
    ok('separate', { groups: ['tag:staff', 'dev:srv'] });
    no(good, 'separate', { groups: ['dev:pc', 'dev:phone'] }, 'same broadcast domain');
    const flat = lab({ s: ['sw-m24', { vlans: vlans(10), ports: { ge1: access(10) } }], a: ['pc', host('10.0.0.1')], b: ['pc', host('10.0.0.2')] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
    no(flat, 'separate', { groups: ['dev:a', 'dev:b'] }, 'overlapping subnets');
  });
  it('resilient', () => {
    const net = (links) => lab({ s1: ['sw-m24'], s2: ['sw-m24'], a: ['pc', host('10.0.0.1')], b: ['pc', host('10.0.0.2')] }, ['s1:ge1 a:eth0', 's2:ge1 b:eth0', ...links]);
    const params = { from: 'dev:a', to: 'dev:b', fail: ['link'] };
    no(net(['s1:ge23 s2:ge23']), 'resilient', params, 'If the link from s1 ge23 to s2 ge23 fails');
    const two = net(['s1:ge23 s2:ge23', 's1:ge24 s2:ge24']);
    expect(two.check('resilient', params).pass).toBe(true);
    no(two, 'resilient', { ...params, fail: ['link', 'device'] }, 'If s1 fails');
    no(two, 'resilient', { ...params, exclude: 'dev:s1' }, 'nothing to fail yet');
    no(two, 'resilient', { ...params, fail: ['dev:s2'] }, 'If s2 fails');
    no(good, 'resilient', { from: 'dev:pc', to: 'internet', fail: ['dev:isp'] }, 'If isp fails');
  });
  it('resilient lets clients keep their lease while a DHCP server is down', () => {
    const n = lab({ s: ['sw-u8'], srv: ['server-tower', host('10.0.1.5', null, 24, { dhcp: { enabled: true, pools: [pool('10.0.1.0')] } })], a: ['pc'], b: ['pc'] }, ['s:ge1 srv:eth0', 's:ge2 a:eth0', 's:ge3 b:eth0']);
    expect(n.check('resilient', { from: 'dev:a', to: 'dev:b', fail: ['dev:srv'] }).pass).toBe(true);
  });
  it('ups', () => {
    const r = (slot) => ({ rack: 'r', slot });
    const n = lab({ u: ['ups-1500', {}, r(1)], s: ['sw-m24', {}, r(3)], t: ['sw-u8'] });
    expect(n.check('ups', { devices: 'dev:s' }).pass).toBe(true);
    no(n, 'ups', { devices: 'kind:switch' }, 't has no battery');
  });
  it('dns', () => {
    const n = (value) => lab({ s: ['sw-u8'], srv: ['server-tower', host('10.0.0.5', null, 24, { dns: { enabled: true, forwarder: null, records: [{ id: 'r', name: 'files.lab', type: 'A', value }] } })], a: ['pc', host('10.0.0.1', null, 24, { dnsServers: ['10.0.0.5'] })] }, ['s:ge1 srv:eth0', 's:ge2 a:eth0']);
    expect(n('10.0.0.5').check('dns', { from: 'dev:a', name: 'files.lab', expect: 'dev:srv' }).pass).toBe(true);
    expect(n('10.0.0.5').check('dns', { from: 'dev:a', name: 'files.lab', expect: '10.0.0.5' }).pass).toBe(true);
    no(n('10.0.0.6'), 'dns', { from: 'dev:a', name: 'files.lab', expect: 'dev:srv' }, 'gets 10.0.0.6');
  });
  it('monitored', () => {
    const mgmt = { snmp: 'v3', syslogServer: '10.0.20.5', ntpServer: '10.0.20.5' };
    const params = { devices: 'dev:sw', collector: 'dev:srv', methods: ['snmp', 'syslog', 'ntp'] };
    expect(office({ sw: { mgmt } }).check('monitored', params).pass).toBe(true);
    no(good, 'monitored', params, 'SNMPv3');
    no(office({ sw: { mgmt: { ...mgmt, syslogServer: '10.0.20.9' } } }), 'monitored', params, 'not srv');
    no(office({ sw: { mgmt }, srv: { services: ['ntp'] } }), 'monitored', params, 'cannot reach its log server');
  });
  it('mtu', () => {
    ok('mtu', { from: 'dev:pc', to: 'dev:phone', min: 1500 });
    no(good, 'mtu', { from: 'dev:pc', to: 'dev:phone', min: 9000 }, 'limited to 1500 bytes');
  });
  it('tunnel', () => no(good, 'tunnel', { from: 'dev:pc', to: 'internet' }, 'not through a VPN'));
  it('clean', () => {
    ok('clean', { codes: ['l2-storm'] });
    no(good, 'clean', { codes: ['default-password'] }, 'factory password');
  });
  it('diagnosis', () => {
    const params = { question: '?', options: [], answer: 'duplex' };
    no(good, 'diagnosis', params, 'Not answered');
    no(good, 'diagnosis', params, 'not the cause', { answers: { r: { value: 'cable', attempts: 1 } } });
    ok('diagnosis', params, { answers: { r: { value: 'duplex', attempts: 2 } } });
  });
  it('removed', () => {
    ok('removed', { devices: ['gone'] });
    no(good, 'removed', { devices: ['ap'] }, 'still connected');
  });
});

describe('harden', () => {
  const sw = (patch) => lab({ s: ['sw-m8p', patch], a: ['pc', host('10.0.0.1')] }, ['s:ge1 a:eth0']);
  const check = (net, name) => net.check('harden', { devices: 'dev:s', checks: [name] }).pass;
  it('checks each point on its own', () => {
    const table = [
      ['strong-password', { mgmt: { password: 'correct-battery-7' } }, { mgmt: { password: 'MyAdmin-123456' } }],
      ['strong-password', { mgmt: { password: 'twelve-chars' } }, { mgmt: { password: 'elevenchars' } }],
      ['no-cleartext', { mgmt: { telnet: false, http: false } }, { mgmt: { telnet: false } }],
      ['ssh-or-https', { mgmt: { ssh: false } }, { mgmt: { ssh: false, https: false } }],
      ['snmp-safe', { mgmt: { snmp: 'v3' } }, {}],
      ['unused-ports-off', { ports: Object.fromEntries([2, 3, 4, 5, 6, 7, 8].map((n) => [`ge${n}`, { enabled: false }])) }, {}],
      ['edge-protected', { ports: { ge1: { portfast: true, bpduGuard: true } } }, { ports: { ge1: { portfast: true } } }],
    ];
    for (const [name, right, wrong] of table) {
      expect(check(sw(right), name), `${name} right`).toBe(true);
      expect(check(sw(wrong), name), `${name} wrong`).toBe(false);
    }
  });
  it('checks Wi-Fi, and passes kit without the feature', () => {
    const ap = (s) => lab({ s: ['ap-std', { ssids: [ssid('N', s)] }] });
    expect(check(ap({}), 'wifi-strong')).toBe(true);
    expect(check(ap({ psk: 'short-key' }), 'wifi-strong')).toBe(false);
    expect(check(ap({ security: 'open' }), 'wifi-strong')).toBe(false);
    expect(check(ap({ security: 'open', captivePortal: true, isolation: true }), 'wifi-strong')).toBe(true);
    expect(check(ap({ security: 'wpa2-enterprise', psk: '' }), 'wifi-strong')).toBe(true);
    expect(lab({ s: ['sw-u8'] }).check('harden', { devices: 'dev:s', checks: ['strong-password', 'no-cleartext', 'unused-ports-off', 'edge-protected', 'snmp-safe', 'ssh-or-https', 'wifi-strong'] }).pass).toBe(true);
  });
});

describe('grading', () => {
  const base = lab({ s: ['sw-u8'], a: ['pc', host('10.0.0.1')], b: ['pc', host('10.0.0.2')] }, ['s:ge1 a:eth0', 's:ge2 b:eth0']);
  const reach = { id: 'net', required: true, type: 'reach', params: { from: 'dev:a', to: 'dev:b' } };
  const bonus = { id: 'fast', required: false, type: 'throughput', params: { from: 'dev:a', to: 'dev:b', minMbps: 5000 } };
  const quiz = { id: 'why', required: true, type: 'diagnosis', params: { answer: 'x' } };
  const grade = (requirements, state) => evaluate({ ...base.site, requirements }, { ...base.state, ...state });
  it('gives three stars for everything within target', () => expect(grade([reach], { spent: 200 })).toMatchObject({ passed: true, stars: 3, score: 100, payout: Math.round(100 * 1.5 + 0.2 * 800) }));
  it('drops stars for a missed bonus and overspending', () => {
    expect(grade([reach, bonus], { spent: 200 })).toMatchObject({ stars: 2, score: 85, bonusPassed: 0, bonusTotal: 1 });
    expect(grade([reach], { spent: 501 })).toMatchObject({ stars: 2, score: 85 });
  });
  it('gives nothing when a required check fails', () => expect(grade([reach, quiz], {})).toMatchObject({ passed: false, stars: 0, payout: 0, requiredPassed: 1, requiredTotal: 2 }));
  it('takes points for wrong diagnoses, 15 at most', () => {
    expect(grade([quiz], { answers: { why: { value: 'x', attempts: 3 } } }).score).toBe(90);
    expect(grade([quiz], { answers: { why: { value: 'x', attempts: 9 } } }).score).toBe(85);
  });
  it('drops the tidy star for warnings but not for information', () => {
    expect(evaluate({ ...good.site, requirements: [{ id: 'n', required: true, type: 'reach', params: { from: 'dev:pc', to: 'internet' } }] }, good.state).stars).toBe(2);
  });
});
