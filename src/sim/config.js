/** Device configuration: defaults, completion of partial objects, and validation. */
import { getModel, getPort, getPorts } from './catalog.js';
import { inSubnet, isReservedHost, isValidIp, parseCidr, parseIp } from './ip.js';
import {
  BANDS, CHANNELS_24, CHANNELS_5, DNS_TYPES, DUPLEX, ENCRYPTION, IKE_VERSIONS, LAG_MODES, MTUS, PORT_MODES, PORT_SPEEDS, POWER_LEVELS,
  RULE_ACTIONS, SERVICES, SNMP_MODES, STP_MODES, WIDTHS, WIFI_SECURITY,
} from './vocab.js';

export const TUNNEL_IDS = Object.freeze(['tun1', 'tun2', 'tun3', 'tun4']);
const DEFAULT_SERVICES = {
  'server-tower': ['smb'], 'server-rack': ['smb'], nas: ['smb'], printer: ['http'], 'camera-ip': ['rtsp'], 'camera-ptz': ['rtsp'], 'med-imaging': ['dicom'],
};

/** VLAN carried in an interface id: 'ge0.20' and 'vlan20' give 20, anything else null. */
export function vlanOfIf(ifId) {
  const match = /^(?:vlan|.+\.)(\d+)$/.exec(ifId);
  return match ? Number(match[1]) : null;
}

/** @returns {IfConfig} */
export function defaultIfConfig(ifId) {
  return { ip: null, prefix: 24, dhcp: false, vlan: vlanOfIf(ifId), helper: null, vrrp: null };
}

/** @returns {PortConfig} */
export function defaultPortConfig(modelId, portId) {
  const mode = getPort(modelId, portId)?.defaultMode;
  return {
    enabled: true, speed: 'auto', duplex: 'auto', poe: true, mode: mode && mode !== 'passive' ? mode : 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: 'all',
    lag: null, lagMode: 'lacp', portfast: false, bpduGuard: false, portSecurity: false,
  };
}

const defaultRadio = (band) => (band === '2.4'
  ? { enabled: true, channel: 6, width: 20, power: 'high' }
  : { enabled: true, channel: 36, width: 80, power: 'high' });
const defaultSsid = () => ({ id: '', name: '', security: 'open', psk: '', vlan: 1, bands: ['2.4', '5'], hidden: false, isolation: false, captivePortal: false });
const defaultPool = () => ({ id: '', network: '', prefix: 24, start: '', end: '', gateway: null, dns: [], leaseHours: 24, reservations: [] });
const defaultRule = () => ({ id: '', action: 'allow', from: 'any', to: 'any', src: 'any', dst: 'any', service: 'any', log: false });
const defaultTunnel = () => ({ id: '', localIf: '', remoteIp: '', psk: '', ike: 'ikev2', encryption: 'aes256' });
const defaultRoute = () => ({ id: '', dst: '0.0.0.0', prefix: 0, via: '', distance: 1 });
const defaultForward = () => ({ id: '', proto: 'tcp', outsidePort: 0, insideIp: '', insidePort: 0 });
const defaultRecord = () => ({ id: '', name: '', type: 'A', value: '' });
const defaultOspfIf = () => ({ area: 0, passive: false, cost: null });

/** Factory settings of a model. */
export function defaultConfig(modelId, hostname = modelId) {
  const model = getModel(modelId);
  const has = (cap) => model.caps.includes(cap);
  const config = { hostname, mtu: 1500, ports: {} };
  for (const port of getPorts(modelId)) if (port.defaultMode !== 'passive') config.ports[port.id] = defaultPortConfig(modelId, port.id);
  if (has('l2')) config.vlans = [{ id: 1, name: 'default' }];
  if (has('stp')) config.stp = { mode: 'rstp', priority: 32768 };

  if (has('host')) {
    config.l3 = {};
    const nic = getPorts(modelId)[0];
    if (nic) config.l3[nic.id] = { ...defaultIfConfig(nic.id), dhcp: true };
    if (has('wifi-client')) config.l3.wlan0 = { ...defaultIfConfig('wlan0'), dhcp: true };
    config.gateway = null;
    config.dnsServers = [];
  } else if (has('l3') || has('isp')) {
    config.l3 = {};
  } else if (has('l2')) {
    config.l3 = { vlan1: { ...defaultIfConfig('vlan1'), dhcp: true } };
    config.gateway = null;
  }

  if (has('l3')) config.routes = [];
  if (has('ospf')) config.ospf = { enabled: false, routerId: '', originateDefault: false, interfaces: {} };
  if (has('nat')) config.nat = { enabled: false, outside: [], portForwards: [] };
  if (has('dhcp-server')) config.dhcp = { enabled: false, pools: [] };
  if (has('dns-server')) config.dns = { enabled: false, forwarder: null, records: [] };
  if (has('rules')) {
    config.rules = [];
    config.defaultAction = model.kind === 'firewall' ? 'deny' : 'allow';
  }
  if (has('vpn')) config.tunnels = [];
  if (has('wifi-ap')) {
    config.radios = { '2.4': defaultRadio('2.4'), 5: defaultRadio('5') };
    config.ssids = [];
    config.radius = { serverIp: null, secret: '' };
  }
  if (has('radius-server')) config.radiusServer = { enabled: false, secret: '' };
  if (has('wifi-client')) config.wifi = { ssid: '', psk: '', eap: false };
  if (has('services')) config.services = [...(DEFAULT_SERVICES[modelId] ?? [])];
  if (has('mgmt')) {
    config.mgmt = { password: 'admin', ssh: true, telnet: true, http: true, https: true, snmp: 'v2c', syslogServer: null, ntpServer: null };
  }
  if (has('isp')) config.isp = { clientIp: '', dhcp: true, mbps: 1000 };

  if (has('nat')) config.dns = { enabled: true, forwarder: '1.1.1.1', records: [] };
  if (modelId === 'rt-home') {
    config.l3 = { wan: { ...defaultIfConfig('wan'), dhcp: true }, vlan1: { ...defaultIfConfig('vlan1'), ip: '192.168.1.1' } };
    config.nat = { enabled: true, outside: ['wan'], portForwards: [] };
    config.dhcp = {
      enabled: true,
      pools: [{ ...defaultPool(), id: 'pool1', network: '192.168.1.0', start: '192.168.1.100', end: '192.168.1.199', gateway: '192.168.1.1', dns: ['192.168.1.1'] }],
    };
    config.ssids = [{ ...defaultSsid(), id: 'ssid1', name: 'Hearth-Setup' }];
  }
  return config;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
/** Keeps a given value when it has a usable type for its field, else the default. Odd values are kept when `strict` is off, so validation can report them. */
function usable(base, value, strict) {
  if (value === undefined) return base;
  if (Array.isArray(base)) return Array.isArray(value) ? value : base;
  if (!strict) return value;
  if (base === null) return typeof value === 'string' || Number.isFinite(value) ? value : null;
  if (typeof base === 'boolean') return typeof value === 'boolean' ? value : base;
  if (typeof base === 'number') return Number.isFinite(value) ? value : base;
  if (base === 'auto') return (Number.isFinite(value) && value > 0) || DUPLEX.includes(value) ? value : base;
  if (typeof base === 'string') return typeof value === 'string' || Number.isFinite(value) || (base === 'all' && Array.isArray(value)) ? value : base;
  return value;
}
function fill(base, value, strict) {
  if (!isObject(value)) return base;
  const out = { ...base, ...value };
  for (const key of Object.keys(base)) out[key] = usable(base[key], value[key], strict && key !== 'vrrp');
  return out;
}
const fillList = (make, list, strict) => (Array.isArray(list) ? list.filter(isObject).map((item) => fill(make(), item, strict)) : []);
const fillMap = (make, map, strict) => {
  const out = {};
  for (const [key, value] of Object.entries(isObject(map) ? map : {})) out[key] = isObject(value) ? fill(make(key), value, strict) : null;
  return out;
};

/**
 * Completes a partial config from the model's defaults. Values already given are kept. Safe to run twice.
 * `strict` also replaces values of the wrong type, which the simulation needs. */
export function normalizeConfig(modelId, config, strict = false) {
  const given = clone(isObject(config) ? config : {});
  const base = defaultConfig(modelId, given.hostname ?? modelId);
  const out = { ...base };
  for (const key of Object.keys(base)) out[key] = usable(base[key], given[key], strict);
  out.ports = {};
  for (const [id, port] of Object.entries(base.ports)) out.ports[id] = fill(port, given.ports?.[id], strict);
  if (base.l3 && isObject(given.l3)) {
    out.l3 = fillMap(defaultIfConfig, given.l3, strict);
    for (const iface of Object.values(out.l3)) if (iface?.vrrp) iface.vrrp = isObject(iface.vrrp) ? fill({ group: 1, vip: '', priority: 100 }, iface.vrrp, strict) : null;
  }
  for (const key of ['stp', 'nat', 'dhcp', 'dns', 'ospf', 'radius', 'radiusServer', 'wifi', 'mgmt', 'isp']) if (base[key]) out[key] = fill(base[key], given[key], strict);
  if (out.nat) out.nat.portForwards = fillList(defaultForward, out.nat.portForwards, strict);
  if (out.dhcp) out.dhcp.pools = fillList(defaultPool, out.dhcp.pools, strict);
  if (out.dns) out.dns.records = fillList(defaultRecord, out.dns.records, strict);
  if (out.ospf) out.ospf.interfaces = fillMap(defaultOspfIf, out.ospf.interfaces, strict);
  if (base.radios) out.radios = Object.fromEntries(BANDS.map((band) => [band, fill(base.radios[band], given.radios?.[band], strict)]));
  if (out.routes) out.routes = fillList(defaultRoute, out.routes, strict);
  if (out.rules) out.rules = fillList(defaultRule, out.rules, strict);
  if (out.tunnels) out.tunnels = fillList(defaultTunnel, out.tunnels, strict);
  if (out.ssids) out.ssids = fillList(defaultSsid, out.ssids, strict);
  if (out.vlans) {
    out.vlans = Array.isArray(out.vlans) ? out.vlans.filter(isObject) : [];
    if (!out.vlans.some((v) => v.id === 1)) out.vlans.unshift({ id: 1, name: 'default' });
  }
  return out;
}

/** Next free id with a prefix: newId('rule', [{id:'rule1'}]) -> 'rule2'. */
export function newId(prefix, list) {
  const used = new Set((list ?? []).map((item) => (typeof item === 'string' ? item : item?.id)));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isVlan = (value) => isInt(value, 1, 4094);

/**
 * Checks that values are well formed. Does not judge the design.
 * @returns {{path:string, message:string}[]} empty when valid
 */
export function validateConfig(modelId, config) {
  const errors = [];
  const add = (path, message) => errors.push({ path, message });
  if (!isObject(config)) return [{ path: '', message: 'Settings are missing.' }];
  const model = getModel(modelId);
  const has = (cap) => model.caps.includes(cap);
  const canUseVlans = has('l2') || has('subif');

  const oneOf = (path, value, list, what) => { if (!list.includes(value)) add(path, `${what} must be one of: ${list.join(', ')}.`); };
  const bool = (path, value) => { if (typeof value !== 'boolean') add(path, 'Must be on or off.'); };
  const ip = (path, value, what) => {
    if (isValidIp(value)) return true;
    add(path, `${what} is not a valid IPv4 address. Use four numbers from 0 to 255, such as 192.168.1.10.`);
    return false;
  };
  const ipOrNull = (path, value, what) => value === null || ip(path, value, what);
  const vlan = (path, value) => {
    if (!isVlan(value)) add(path, 'VLAN must be a whole number from 1 to 4094.');
    else if (!canUseVlans && value !== 1) add(path, 'This model supports VLAN 1 only.');
  };
  const list = (path, value) => {
    if (Array.isArray(value)) return value;
    add(path, 'Must be a list.');
    return [];
  };
  const uniqueIds = (path, items) => {
    const seen = new Set();
    items.forEach((item, i) => {
      if (typeof item?.id !== 'string' || !item.id) add(`${path}.${i}.id`, 'Needs an id.');
      else if (seen.has(item.id)) add(`${path}.${i}.id`, `The id ${item.id} is used twice.`);
      seen.add(item?.id);
    });
    return items.filter(isObject);
  };
  const section = (key) => {
    if (config[key] === undefined) return null;
    if (isObject(config[key])) return config[key];
    add(key, 'Settings are missing.');
    return null;
  };

  if (typeof config.hostname !== 'string' || !/^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(config.hostname)) {
    add('hostname', 'Hostname can use letters, digits and hyphens, up to 63 characters, and cannot start or end with a hyphen.');
  }
  oneOf('mtu', config.mtu, MTUS, 'MTU');

  for (const [id, port] of Object.entries(section('ports') ?? {})) {
    const path = `ports.${id}`;
    const def = getPort(modelId, id);
    if (!def || def.defaultMode === 'passive') { add(path, `This model has no configurable port called ${id}.`); continue; }
    if (!isObject(port)) { add(path, 'Settings are missing.'); continue; }
    bool(`${path}.enabled`, port.enabled);
    oneOf(`${path}.speed`, port.speed, PORT_SPEEDS, 'Speed');
    if (typeof port.speed === 'number' && PORT_SPEEDS.includes(port.speed) && !def.speeds.includes(port.speed)) {
      add(`${path}.speed`, `Port ${id} cannot run at ${port.speed} Mbps. It supports ${def.speeds.join(', ')}.`);
    }
    oneOf(`${path}.duplex`, port.duplex, DUPLEX, 'Duplex');
    if (port.duplex === 'half' && port.speed >= 1000) add(`${path}.duplex`, 'Half duplex only exists at 10 and 100 Mbps.');
    oneOf(`${path}.mode`, port.mode, PORT_MODES, 'Port mode');
    if (port.mode === 'routed' && def.defaultMode !== 'routed' && !(has('l2') && has('l3'))) add(`${path}.mode`, 'This model cannot use a switch port as a routed port.');
    if (port.mode !== 'routed' && def.defaultMode === 'routed') add(`${path}.mode`, 'This port is always a routed port.');
    if (port.mode === 'trunk' && !has('l2')) add(`${path}.mode`, 'This model has no trunk ports.');
    vlan(`${path}.accessVlan`, port.accessVlan);
    vlan(`${path}.nativeVlan`, port.nativeVlan);
    if (port.allowedVlans !== 'all') list(`${path}.allowedVlans`, port.allowedVlans).forEach((v) => { if (!isVlan(v)) add(`${path}.allowedVlans`, 'Allowed VLANs must be numbers from 1 to 4094.'); });
    if (port.lag !== null && !isInt(port.lag, 1, 64)) add(`${path}.lag`, 'Link group must be empty or a number from 1 to 64.');
    oneOf(`${path}.lagMode`, port.lagMode, LAG_MODES, 'Link group mode');
  }

  if (config.vlans !== undefined) {
    const vlans = list('vlans', config.vlans);
    const seen = new Set();
    vlans.forEach((v, i) => {
      if (!isVlan(v?.id)) add(`vlans.${i}.id`, 'VLAN must be a whole number from 1 to 4094.');
      else if (seen.has(v.id)) add(`vlans.${i}.id`, `VLAN ${v.id} is listed twice.`);
      seen.add(v?.id);
    });
    if (!seen.has(1)) add('vlans', 'VLAN 1 always exists and cannot be removed.');
  }

  const stp = section('stp');
  if (stp) {
    oneOf('stp.mode', stp.mode, STP_MODES, 'Spanning tree mode');
    if (!isInt(stp.priority, 0, 61440) || stp.priority % 4096 !== 0) add('stp.priority', 'Priority must be a multiple of 4096 from 0 to 61440.');
  }

  for (const [ifId, iface] of Object.entries(section('l3') ?? {})) {
    if (iface === null) continue;
    const path = `l3.${ifId}`;
    const problem = checkIfId(modelId, ifId);
    if (problem) { add(path, problem); continue; }
    if (!isObject(iface)) { add(path, 'Settings are missing.'); continue; }
    const prefixOk = isInt(iface.prefix, 1, 32);
    if (!prefixOk) add(`${path}.prefix`, 'Prefix length must be a number from 1 to 32.');
    bool(`${path}.dhcp`, iface.dhcp);
    if (iface.ip !== null && ip(`${path}.ip`, iface.ip, 'IP address') && prefixOk) checkHostIp(`${path}.ip`, iface.ip, iface.prefix);
    const fromName = vlanOfIf(ifId);
    if (fromName !== null) {
      if (!isVlan(iface.vlan)) add(`${path}.vlan`, 'VLAN must be a whole number from 1 to 4094.');
      else if (ifId.startsWith('vlan') && iface.vlan !== fromName) add(`${path}.vlan`, `Interface ${ifId} always belongs to VLAN ${fromName}.`);
    }
    ipOrNull(`${path}.helper`, iface.helper, 'DHCP relay address');
    if (iface.vrrp !== null) {
      if (!has('vrrp')) add(`${path}.vrrp`, 'This model does not support VRRP.');
      else if (!isObject(iface.vrrp)) add(`${path}.vrrp`, 'Settings are missing.');
      else {
        if (!isInt(iface.vrrp.group, 1, 255)) add(`${path}.vrrp.group`, 'Group must be a number from 1 to 255.');
        if (!isInt(iface.vrrp.priority, 1, 254)) add(`${path}.vrrp.priority`, 'Priority must be a number from 1 to 254.');
        ip(`${path}.vrrp.vip`, iface.vrrp.vip, 'Virtual IP');
      }
    }
  }

  if (config.gateway !== undefined) ipOrNull('gateway', config.gateway, 'Default gateway');
  if (config.dnsServers !== undefined) list('dnsServers', config.dnsServers).forEach((s, i) => ip(`dnsServers.${i}`, s, 'DNS server'));

  if (config.routes !== undefined) {
    uniqueIds('routes', list('routes', config.routes)).forEach((route, i) => {
      const path = `routes.${i}`;
      ip(`${path}.dst`, route.dst, 'Destination network');
      if (!isInt(route.prefix, 0, 32)) add(`${path}.prefix`, 'Prefix length must be a number from 0 to 32.');
      else if (isValidIp(route.dst) && parseCidr(`${route.dst}/${route.prefix}`).network !== route.dst) {
        add(`${path}.dst`, `${route.dst}/${route.prefix} is not a network address. Did you mean ${parseCidr(`${route.dst}/${route.prefix}`).network}?`);
      }
      if (!TUNNEL_IDS.includes(route.via) || !has('vpn')) ip(`${path}.via`, route.via, 'Next hop');
      if (!isInt(route.distance, 1, 255)) add(`${path}.distance`, 'Distance must be a number from 1 to 255.');
    });
  }

  const ospf = section('ospf');
  if (ospf) {
    bool('ospf.enabled', ospf.enabled);
    if (ospf.routerId) ip('ospf.routerId', ospf.routerId, 'Router ID');
    for (const [ifId, item] of Object.entries(isObject(ospf.interfaces) ? ospf.interfaces : {})) {
      if (item === null) continue;
      const path = `ospf.interfaces.${ifId}`;
      if (!isInt(item?.area, 0, 4294967295)) add(`${path}.area`, 'Area must be a whole number, 0 or above.');
      if (item?.cost !== null && !isInt(item?.cost, 1, 65535)) add(`${path}.cost`, 'Cost must be empty or a number from 1 to 65535.');
    }
  }

  const nat = section('nat');
  if (nat) {
    bool('nat.enabled', nat.enabled);
    list('nat.outside', nat.outside);
    uniqueIds('nat.portForwards', list('nat.portForwards', nat.portForwards)).forEach((forward, i) => {
      const path = `nat.portForwards.${i}`;
      oneOf(`${path}.proto`, forward.proto, ['tcp', 'udp'], 'Protocol');
      for (const key of ['outsidePort', 'insidePort']) if (!isInt(forward[key], 1, 65535)) add(`${path}.${key}`, 'Port must be a number from 1 to 65535.');
      ip(`${path}.insideIp`, forward.insideIp, 'Inside address');
    });
  }

  const dhcp = section('dhcp');
  if (dhcp) {
    bool('dhcp.enabled', dhcp.enabled);
    uniqueIds('dhcp.pools', list('dhcp.pools', dhcp.pools)).forEach((pool, i) => checkPool(`dhcp.pools.${i}`, pool));
  }

  const dns = section('dns');
  if (dns) {
    bool('dns.enabled', dns.enabled);
    ipOrNull('dns.forwarder', dns.forwarder, 'Forwarder');
    uniqueIds('dns.records', list('dns.records', dns.records)).forEach((record, i) => {
      const path = `dns.records.${i}`;
      if (typeof record.name !== 'string' || !record.name.trim()) add(`${path}.name`, 'Enter a name.');
      oneOf(`${path}.type`, record.type, DNS_TYPES, 'Record type');
      if (record.type === 'A') ip(`${path}.value`, record.value, 'An A record value');
      else if (typeof record.value !== 'string' || !record.value.trim()) add(`${path}.value`, 'Enter a value.');
    });
  }

  if (config.rules !== undefined) {
    uniqueIds('rules', list('rules', config.rules)).forEach((rule, i) => {
      const path = `rules.${i}`;
      oneOf(`${path}.action`, rule.action, RULE_ACTIONS, 'Action');
      for (const key of ['src', 'dst']) if (rule[key] !== 'any' && !parseCidr(rule[key])) add(`${path}.${key}`, 'Use "any" or a network such as 10.20.0.0/24.');
      for (const key of ['from', 'to']) if (typeof rule[key] !== 'string' || !rule[key]) add(`${path}.${key}`, 'Choose an interface or "any".');
      if (rule.service !== 'any' && !Object.hasOwn(SERVICES, rule.service)) add(`${path}.service`, 'Choose a service from the list or "any".');
    });
    oneOf('defaultAction', config.defaultAction, RULE_ACTIONS, 'Default action');
  }

  if (config.tunnels !== undefined) {
    uniqueIds('tunnels', list('tunnels', config.tunnels)).forEach((tunnel, i) => {
      const path = `tunnels.${i}`;
      oneOf(`${path}.id`, tunnel.id, TUNNEL_IDS, 'Tunnel');
      if (typeof tunnel.localIf !== 'string') add(`${path}.localIf`, 'Choose the outside interface.');
      ip(`${path}.remoteIp`, tunnel.remoteIp, 'Remote address');
      oneOf(`${path}.ike`, tunnel.ike, IKE_VERSIONS, 'IKE version');
      oneOf(`${path}.encryption`, tunnel.encryption, ENCRYPTION, 'Encryption');
    });
  }

  if (config.radios !== undefined) {
    for (const band of BANDS) {
      const radio = config.radios?.[band];
      const path = `radios.${band}`;
      if (!isObject(radio)) { add(path, 'Settings are missing.'); continue; }
      oneOf(`${path}.channel`, radio.channel, band === '5' ? CHANNELS_5 : CHANNELS_24, 'Channel');
      oneOf(`${path}.width`, radio.width, WIDTHS[band], 'Channel width');
      oneOf(`${path}.power`, radio.power, POWER_LEVELS, 'Power');
    }
  }

  if (config.ssids !== undefined) {
    uniqueIds('ssids', list('ssids', config.ssids)).forEach((ssid, i) => {
      const path = `ssids.${i}`;
      if (typeof ssid.name !== 'string' || ssid.name.length < 1 || ssid.name.length > 32) add(`${path}.name`, 'Network name must be 1 to 32 characters.');
      oneOf(`${path}.security`, ssid.security, WIFI_SECURITY, 'Security');
      if (isPskSecurity(ssid.security) && !isPassphrase(ssid.psk)) add(`${path}.psk`, 'Wi-Fi password must be 8 to 63 characters.');
      if (ssid.security === 'wep' && !ssid.psk) add(`${path}.psk`, 'Enter a key.');
      vlan(`${path}.vlan`, ssid.vlan);
      const bands = list(`${path}.bands`, ssid.bands);
      if (bands.length === 0 || bands.some((band) => !BANDS.includes(band))) add(`${path}.bands`, 'Choose 2.4 GHz, 5 GHz or both.');
    });
  }
  const radius = section('radius');
  if (radius) ipOrNull('radius.serverIp', radius.serverIp, 'RADIUS server');

  if (config.services !== undefined) list('services', config.services).forEach((s, i) => { if (!Object.hasOwn(SERVICES, s)) add(`services.${i}`, `Unknown service ${s}.`); });

  const mgmt = section('mgmt');
  if (mgmt) {
    if (typeof mgmt.password !== 'string') add('mgmt.password', 'Enter a password.');
    for (const key of ['ssh', 'telnet', 'http', 'https']) bool(`mgmt.${key}`, mgmt[key]);
    oneOf('mgmt.snmp', mgmt.snmp, SNMP_MODES, 'SNMP');
    ipOrNull('mgmt.syslogServer', mgmt.syslogServer, 'Syslog server');
    ipOrNull('mgmt.ntpServer', mgmt.ntpServer, 'Time server');
  }

  const isp = section('isp');
  if (isp) {
    if (isp.clientIp) ip('isp.clientIp', isp.clientIp, 'Customer address');
    if (!(Number.isFinite(isp.mbps) && isp.mbps > 0)) add('isp.mbps', 'Line speed must be above 0.');
  }
  return errors;

  function checkHostIp(path, value, prefix) {
    const first = parseIp(value) / 2 ** 24;
    if (isReservedHost(value, prefix)) add(path, `${value} is the network or broadcast address of its /${prefix}, so no device can use it.`);
    else if (first >= 224 || first < 1 || Math.floor(first) === 127) add(path, `${value} is not an address a device can use.`);
  }

  function checkPool(path, pool) {
    const netOk = ip(`${path}.network`, pool.network, 'Pool network');
    const prefixOk = isInt(pool.prefix, 1, 30);
    if (!prefixOk) add(`${path}.prefix`, 'Prefix length must be a number from 1 to 30.');
    if (netOk && prefixOk && parseCidr(`${pool.network}/${pool.prefix}`).network !== pool.network) {
      add(`${path}.network`, `${pool.network}/${pool.prefix} is not a network address. Did you mean ${parseCidr(`${pool.network}/${pool.prefix}`).network}?`);
    }
    for (const [key, what] of [['start', 'First address'], ['end', 'Last address']]) {
      if (!ip(`${path}.${key}`, pool[key], what) || !netOk || !prefixOk) continue;
      if (!inSubnet(pool[key], pool.network, pool.prefix)) add(`${path}.${key}`, `${what} is outside ${pool.network}/${pool.prefix}.`);
      else if (isReservedHost(pool[key], pool.prefix)) add(`${path}.${key}`, `${pool[key]} is the network or broadcast address and cannot be leased.`);
    }
    if (isValidIp(pool.start) && isValidIp(pool.end) && parseIp(pool.start) > parseIp(pool.end)) add(`${path}.end`, 'Last address is before the first address.');
    ipOrNull(`${path}.gateway`, pool.gateway, 'Gateway');
    list(`${path}.dns`, pool.dns).forEach((s, i) => ip(`${path}.dns.${i}`, s, 'DNS server'));
    if (!(Number.isFinite(pool.leaseHours) && pool.leaseHours > 0)) add(`${path}.leaseHours`, 'Lease time must be above 0 hours.');
    const taken = new Set();
    list(`${path}.reservations`, pool.reservations).forEach((r, i) => {
      const at = `${path}.reservations.${i}`;
      if (!ip(`${at}.ip`, r?.ip, 'Reserved address')) return;
      if (netOk && prefixOk && (!inSubnet(r.ip, pool.network, pool.prefix) || isReservedHost(r.ip, pool.prefix))) add(`${at}.ip`, `${r.ip} is not a host address in ${pool.network}/${pool.prefix}.`);
      if (taken.has(r.ip)) add(`${at}.ip`, `${r.ip} is reserved twice.`);
      taken.add(r.ip);
    });
  }
}

export const isPskSecurity = (security) => ['wpa2-psk', 'wpa3-sae', 'wpa2-wpa3'].includes(security);
export const isEnterprise = (security) => security === 'wpa2-enterprise' || security === 'wpa3-enterprise';
const isPassphrase = (psk) => typeof psk === 'string' && psk.length >= 8 && psk.length <= 63;

/** @returns {string|null} why this interface id cannot exist on this model */
function checkIfId(modelId, ifId) {
  const { caps } = getModel(modelId);
  const has = (cap) => caps.includes(cap);
  if (getPort(modelId, ifId)) return has('l3') || has('host') || has('isp') ? null : 'This port cannot have its own IP address.';
  if (ifId === 'wlan0') return has('wifi-client') ? null : 'This device has no Wi-Fi client.';
  if (ifId === 'lo0') return has('l3') ? null : 'This model has no loopback interface.';
  if (TUNNEL_IDS.includes(ifId)) return has('vpn') ? null : 'This model does not support VPN tunnels.';
  const svi = /^vlan([1-9]\d*)$/.exec(ifId);
  if (svi) {
    if (!has('svi') && !has('l2')) return 'This model has no VLAN interfaces. Use a subinterface such as ge0.20.';
    if (!isVlan(Number(svi[1]))) return 'VLAN must be a whole number from 1 to 4094.';
    return !has('l2') && svi[1] !== '1' ? 'This model supports VLAN 1 only.' : null;
  }
  const sub = /^(.+)\.([1-9]\d*)$/.exec(ifId);
  if (sub && getPort(modelId, sub[1])) return has('subif') ? (isVlan(Number(sub[2])) ? null : 'VLAN must be a whole number from 1 to 4094.') : 'This model has no subinterfaces.';
  return `This model has no interface called ${ifId}.`;
}
