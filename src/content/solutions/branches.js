import { addr, place, plug, pool, route, rule, safeMgmt, set, shutUnused } from '../kit.js';

export const tun = (id, localIf, remoteIp, psk, extra = {}) => ({ id, localIf, remoteIp, psk, ike: 'ikev2', encryption: 'aes256', ...extra });
const KEY_A = 'tally-harbour-street-5521';
const KEY_B = 'tally-mill-lane-8830';

/** A shop: LAN 10.n.0.0/24, tunnel to head office, everything private goes down the tunnel. */
export const shop = (k, { net, pub, gw, key, tunnelNet, far = '203.0.113.18' }) => set(`r-${k}`, {
  l3: { ge0: addr(pub, 30), ge1: addr(`${net}.1`), tun1: addr(`${tunnelNet}.2`, 30) },
  routes: [route('route1', '0.0.0.0', 0, gw), route('route2', '10.0.0.0', 8, 'tun1')], nat: { enabled: true, outside: ['ge0'] },
  dhcp: { enabled: true, pools: [pool('pool1', `${net}.0`, 24, `${net}.50`, `${net}.199`, `${net}.1`, `${net}.1`)] },
  tunnels: [tun('tun1', 'ge0', far, key)], mgmt: safeMgmt(`tally-shop-${k}-2210`), ports: { ge2: { enabled: false }, ge3: { enabled: false } },
});
export const shopA = { net: '10.2.0', pub: '203.0.113.34', gw: '203.0.113.33', key: KEY_A, tunnelNet: '172.16.1' };
export const shopB = { net: '10.3.0', pub: '203.0.113.50', gw: '203.0.113.49', key: KEY_B, tunnelNet: '172.16.2' };
export const hoRules = [
  rule('rule1', 'allow', 'ge1', 'any', 'any', 'any', 'any'),
  rule('rule2', 'allow', 'tun1', 'ge1', 'any', 'any', 'any'), rule('rule3', 'allow', 'tun2', 'ge1', 'any', 'any', 'any'),
  rule('rule4', 'allow', 'tun1', 'tun2', 'any', 'any', 'any'), rule('rule5', 'allow', 'tun2', 'tun1', 'any', 'any', 'any'),
  rule('rule6', 'allow', 'wan1', 'ge2', 'any', '10.1.50.10/32', 'https', true),
];
export const hoConfig = {
  l3: { wan1: addr('203.0.113.18', 30), wan2: addr('198.51.100.18', 30), ge1: addr('10.1.0.1'), ge2: addr('10.1.50.1'), tun1: addr('172.16.1.1', 30), tun2: addr('172.16.2.1', 30) },
  routes: [route('route1', '0.0.0.0', 0, '203.0.113.17'), route('route2', '0.0.0.0', 0, '198.51.100.17', 10), route('route3', '10.2.0.0', 24, 'tun1'), route('route4', '10.3.0.0', 24, 'tun2')],
  nat: { enabled: true, outside: ['wan1', 'wan2'], portForwards: [{ id: 'fwd1', proto: 'tcp', outsidePort: 443, insideIp: '10.1.50.10', insidePort: 443 }] },
  dhcp: { enabled: true, pools: [pool('pool1', '10.1.0.0', 24, '10.1.0.50', '10.1.0.199', '10.1.0.1', '10.1.0.1')] },
  tunnels: [tun('tun1', 'wan1', shopA.pub, KEY_A), tun('tun2', 'wan1', shopB.pub, KEY_B)],
  rules: hoRules, mgmt: safeMgmt('tally-head-office-1'), ports: shutUnused(4, ['ge1', 'ge2']),
};
export const kit = [
  place('fw1', 'fw-small', 'rack-ho', 10), place('sw-ho', 'sw-u8', 'cabinet-ho'),
  place('r-a', 'rt-branch', 'table-a'), place('sw-a', 'sw-u8', 'table-a-2'), place('r-b', 'rt-branch', 'table-b'), place('sw-b', 'sw-u8', 'table-b-2'),
  plug('isp-main:lan1', 'fw1:wan1'), plug('isp-backup:lan1', 'fw1:wan2'), plug('fw1:ge1', 'sw-ho:ge1'), plug('stock:eth0', 'sw-ho:ge2'), plug('ho-1:eth0', 'sw-ho:ge3'), plug('ho-2:eth0', 'sw-ho:ge4'), plug('web:eth0', 'fw1:ge2'),
  plug('isp-a:lan1', 'r-a:ge0'), plug('r-a:ge1', 'sw-a:ge1'), plug('pc-a:eth0', 'sw-a:ge2'), plug('pos-a:eth0', 'sw-a:ge3'), plug('printer-a:eth0', 'sw-a:ge4'),
  plug('isp-b:lan1', 'r-b:ge0'), plug('r-b:ge1', 'sw-b:ge1'), plug('pc-b:eth0', 'sw-b:ge2'), plug('pos-b:eth0', 'sw-b:ge3'),
];
export const servers = [
  set('stock', { l3: { eth0: addr('10.1.0.10') }, gateway: '10.1.0.1', dnsServers: ['10.1.0.1'] }),
  set('web', { l3: { eth0: addr('10.1.50.10') }, gateway: '10.1.50.1', dnsServers: ['10.1.50.1'] }),
];
export const branchesSolution = {
  siteId: 'branches', design: 'Hub and spoke IPsec VPN with static routes, a screened subnet and a floating static default route',
  steps: [...kit, set('fw1', hoConfig), shop('a', shopA), shop('b', shopB), ...servers],
};
