import { describe, expect, it } from 'vitest';
import { commandsFor, defaultConfig, MODELS, runCommand } from '../../src/sim/index.js';
import { access, host, isp, lab, trunk, vlans } from './lab.js';

const net = lab({ isp: isp(), r: ['rt-home'], s: ['sw-m24p', { vlans: vlans(10), ports: { ge2: access(1), ge3: access(10), ge4: trunk([10]) } }], a: ['pc'], phone: ['phone-voip'], off: ['camera-ip'], u: ['sw-u8'], far: ['pc', host('10.5.0.1')] },
  ['isp:lan1 r:wan', 'r:lan1 s:ge1', 's:ge2 a:eth0', 's:ge5 phone:eth0', 'u:ge1 far:eth0']);
const run = (dev, line) => runCommand(net.analysis, dev, line).lines.map((l) => l.text).join('\n');

describe('host commands', () => {
  it('ipconfig shows address, mask and gateway', () => {
    expect(run('a', 'ipconfig')).toMatch(/192\.168\.1\.10\d[\s\S]*255\.255\.255\.0[\s\S]*192\.168\.1\.1/);
    expect(run('a', 'ipconfig /all')).toMatch(/DHCP server.*192\.168\.1\.1/);
  });
  it('ping tells success, silence and bad names apart', () => {
    expect(run('a', 'ping www.example.com')).toContain('Received = 4');
    expect(run('a', 'ping 192.168.1.77')).toContain('Destination host unreachable');
    expect(run('a', 'ping 9.9.9.9')).toContain('unreachable');
    expect(run('a', 'ping no.such.name')).toContain('could not find host');
    expect(run('far', 'ping 1.1.1.1')).toContain('General failure');
    expect(run('a', 'ping')).toContain('Usage');
  });
  it('tracert lists the routers', () => expect(run('a', 'tracert 1.1.1.1')).toMatch(/192\.168\.1\.1\n.*203\.0\.113\.1\n.*1\.1\.1\.1\nTrace complete/));
  it('nslookup names its server', () => {
    expect(run('a', 'nslookup www.example.com')).toMatch(/Address: 192\.168\.1\.1[\s\S]*198\.51\.100\.80/);
    expect(run('a', 'nslookup nope.example')).toContain('Non-existent domain');
    expect(run('far', 'nslookup x')).toContain('No DNS server');
  });
  it('arp and netstat', () => {
    expect(run('a', 'arp -a')).toContain('192.168.1.1');
    expect(run('a', 'netstat')).toContain('Nothing is listening');
  });
});

describe('network device commands', () => {
  it('accepts unique abbreviations and explains the rest', () => {
    expect(run('s', 'sh ip int br')).toBe(run('s', 'show ip interface brief'));
    expect(run('s', 'sh i')).toContain('ambiguous');
    expect(run('s', 'show')).toContain('Incomplete');
    expect(run('s', 'show ip banana')).toContain('not a command');
  });
  it('shows VLANs, trunks, power and neighbours', () => {
    expect(run('s', 'show vlan')).toMatch(/10\s+v10\s+ge3/);
    expect(run('s', 'show vlan')).toMatch(/ge4\s+1\s+10/);
    expect(run('s', 'show power inline')).toMatch(/ge5\s+delivering\s+7 W\s+phone/);
    expect(run('s', 'show lldp neighbors')).toContain('Hearth');
    expect(run('s', 'show spanning-tree')).toContain('this switch');
    expect(run('s', 'show mac-address-table')).toMatch(/1\s+02:\S+\s+ge2/);
    expect(run('r', 'show ip route')).toContain('D* 0.0.0.0/0');
    expect(run('r', 'show dhcp')).toContain('192.168.1.100');
  });
  it('never prints passwords', () => expect(run('r', 'show running-config')).not.toMatch(/secret admin/));
  it('answers for kit that cannot', () => {
    expect(run('off', 'ping 1.1.1.1')).toContain('no power');
    expect(runCommand(net.analysis, 'off', 'ping').lines).toHaveLength(1);
    expect(run('u', 'show vlan')).toContain('no command line');
    expect(run('isp', 'show ip route')).toContain('internet provider');
    expect(run('ghost', 'help')).toContain('no longer here');
    expect(runCommand(net.analysis, 'a', 'clear').clear).toBe(true);
    expect(runCommand(net.analysis, 'a', '   ').lines).toEqual([]);
  });
});

describe('every command on every model', () => {
  it.each(Object.keys(MODELS))('%s', (model) => {
    const n = lab({ x: [model, defaultConfig(model)], s: ['sw-m24p'] });
    for (const c of commandsFor(n.analysis, 'x')) {
      expect(c.help).toBeTruthy();
      expect(Array.isArray(runCommand(n.analysis, 'x', c.name).lines)).toBe(true);
    }
  });
});
