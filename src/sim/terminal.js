/** The command line on hosts and network devices. Output follows what real systems print, shortened. */
import { getPort } from './catalog.js';
import { inSubnet, isValidIp, maskFromPrefix } from './ip.js';
import { portKey } from './physical.js';
import { contextOf, deviceProblem, INTERNET, nameOf, rawTrace, resolveName, servicesOf } from './trace.js';
import { SERVICES } from './vocab.js';

const line = (text = '', tone) => (tone ? { text, tone } : { text });
const pad = (value, width) => String(value ?? '').padEnd(width);
const row = (widths, cells) => line(widths.map((w, i) => pad(cells[i], w)).join(' ').trimEnd());
const table = (widths, head, rows) => [row(widths, head), ...rows.map((r) => row(widths, r))];
const dashMac = (mac) => mac.toUpperCase().replaceAll(':', '-');
const speedName = (mbps) => (mbps >= 1000 ? `${mbps / 1000}G` : `${mbps}M`);

const PING_USAGE = { usage: 'ping <address or name>', help: 'Send four test packets and wait for replies.' };
const TRACE_USAGE = { usage: '<address or name>', help: 'List the routers on the way to a destination.' };

const HOST_COMMANDS = [
  { name: 'ipconfig', usage: 'ipconfig [/all]', help: 'Show IP address, mask and gateway. /all adds MAC, DHCP and DNS.', run: ipconfig },
  { name: 'ping', ...PING_USAGE, run: ping },
  { name: 'tracert', usage: `tracert ${TRACE_USAGE.usage}`, help: TRACE_USAGE.help, run: traceroute },
  { name: 'traceroute', usage: `traceroute ${TRACE_USAGE.usage}`, help: 'The same as tracert.', run: traceroute },
  { name: 'nslookup', usage: 'nslookup <name>', help: 'Ask the DNS server for the address of a name.', run: nslookup },
  { name: 'arp', usage: 'arp -a', help: 'List IP to MAC address pairs learned on the local network.', run: arp },
  { name: 'netstat', usage: 'netstat', help: 'List the ports this device listens on.', run: netstat },
];
const NETWORK_COMMANDS = [
  { name: 'show ip interface brief', help: 'Every IP interface with its address and state.', run: showIpBrief },
  { name: 'show interfaces', help: 'Every port with link, speed, duplex and errors.', run: showInterfaces },
  { name: 'show vlan', help: 'VLANs and the access ports in them.', cap: ['l2'], run: showVlan },
  { name: 'show mac-address-table', help: 'Which MAC address was learned on which port.', cap: ['l2', 'svi'], run: showMac },
  { name: 'show ip route', help: 'The routing table.', run: showRoute },
  { name: 'show spanning-tree', help: 'Root bridge and the state of each port.', cap: ['stp'], run: showStp },
  { name: 'show lldp neighbors', help: 'Which devices are on the other end of each port.', run: showLldp },
  { name: 'show power inline', help: 'PoE budget and what each port delivers.', cap: ['pse'], run: showPower },
  { name: 'show wireless', help: 'Radios, networks and connected clients.', cap: ['wifi-ap'], run: showWireless },
  { name: 'show dhcp', help: 'DHCP pools and the addresses given out.', cap: ['dhcp-server'], run: showDhcp },
  { name: 'show crypto', help: 'VPN tunnels and why any are down.', cap: ['vpn'], run: showCrypto },
  { name: 'show running-config', help: 'The settings in use now.', run: showConfig },
  { name: 'ping', ...PING_USAGE, run: ping },
  { name: 'traceroute', usage: `traceroute ${TRACE_USAGE.usage}`, help: TRACE_USAGE.help, run: traceroute },
];
const COMMON = [
  { name: 'help', usage: 'help', help: 'List the commands.', run: help },
  { name: 'clear', usage: 'clear', help: 'Clear the screen.', run: () => ({ lines: [], clear: true }) },
];

function commandList(d) {
  if (d.caps.has('host')) return [...HOST_COMMANDS, ...COMMON];
  if (!d.caps.has('mgmt')) return [];
  return [...NETWORK_COMMANDS.filter((c) => !c.cap || c.cap.some((cap) => d.caps.has(cap))), ...COMMON];
}

/** Commands this device understands. Empty for kit with no command line. */
export function commandsFor(analysis, deviceId) {
  const d = contextOf(analysis).prep.devs.get(deviceId);
  return d ? commandList(d).map(({ name, usage, help: text }) => ({ name, usage: usage ?? name, help: text })) : [];
}

/** Runs one command line. @returns {{lines:{text:string, tone?:string}[], clear?:boolean}} */
export function runCommand(analysis, deviceId, input) {
  const ctx = contextOf(analysis);
  const say = (text) => ({ lines: [line(text, 'bad')] });
  const d = ctx.prep.devs.get(deviceId);
  if (!d) return say('That device is no longer here.');
  if (!ctx.phys.power.get(deviceId).powered) return say(`${d.name} has no power, so it does not respond.`);
  if (d.caps.has('isp')) return say(`${d.name} belongs to the internet provider. You cannot sign in to it.`);
  const commands = commandList(d);
  if (!commands.length) return say(`${d.name} has no command line.`);
  const words = String(input ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [] };
  const typed = words.map((w) => w.toLowerCase());

  let live = commands.map((command) => ({ command, parts: command.name.split(' ') }));
  for (let i = 0; i < typed.length; i += 1) {
    const done = live.find(({ parts }) => parts.length === i);
    const next = live.filter(({ parts }) => parts[i]?.startsWith(typed[i]));
    if (done) return finish(done.command, i);
    if (!next.length) return say(`"${words.slice(0, i + 1).join(' ')}" is not a command here. Type help to see what is.`);
    const options = [...new Set(next.map(({ parts }) => parts[i]))];
    const word = options.includes(typed[i]) ? typed[i] : options.length === 1 ? options[0] : null;
    if (!word) return say(`"${words.slice(0, i + 1).join(' ')}" is ambiguous. It could mean ${options.join(', ')}.`);
    live = next.filter(({ parts }) => parts[i] === word);
  }
  const done = live.find(({ parts }) => parts.length === typed.length);
  return done ? finish(done.command, typed.length) : say('Incomplete command. Type help to see the full list.');

  function finish(command, size) {
    const result = command.run({ analysis, ctx, d, args: words.slice(size), command, commands });
    return Array.isArray(result) ? { lines: result } : result;
  }
}

function help({ commands }) {
  const width = Math.max(...commands.map((c) => (c.usage ?? c.name).length)) + 2;
  return commands.map((c) => line(`${pad(c.usage ?? c.name, width)}${c.help}`));
}

const usage = ({ command }) => [line(`Usage: ${command.usage}`, 'bad')];

/** Turns what was typed into a trace target. */
function lookUp({ ctx, d }, host) {
  if (isValidIp(host)) return { ip: host };
  if (/^[\d.]+$/.test(host)) return { bad: true };
  return resolveName(ctx, d.id, host);
}

function ping(run) {
  const { ctx, d, args } = run;
  if (args.length !== 1) return usage(run);
  const host = args[0];
  const problem = deviceProblem(ctx, d.id);
  const answer = problem && !isValidIp(host) ? {} : lookUp(run, host);
  if (!answer.ip) return [line(`Ping request could not find host ${host}. Check the name and try again.`, 'bad')];
  const r = rawTrace(ctx, d.id, `ip:${answer.ip}`);
  const ms = Math.max(1, Math.round(r.rtt));
  const heading = [line(isValidIp(host) ? `Pinging ${host} with 32 bytes of data:` : `Pinging ${host} [${answer.ip}] with 32 bytes of data:`)];
  if (r.ok) {
    return [...heading, ...Array.from({ length: 4 }, () => line(`Reply from ${answer.ip}: bytes=32 time=${ms}ms TTL=${64 - r.forwarders.length}`, 'ok')), line('Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)')];
  }
  let text = 'Request timed out.';
  const mine = [...ctx.ifs.get(d.id).values()].find((i) => i.up && i.ip);
  if (problem && ['link-down', 'wifi-not-associated', 'no-ip'].includes(problem.reason)) text = 'PING: transmit failed. General failure.';
  else if (r.reason === 'no-gateway') text = 'PING: transmit failed. General failure.';
  else if (r.reason === 'arp-fail' && r.failAt?.deviceId === d.id && mine) text = `Reply from ${mine.ip}: Destination host unreachable.`;
  else if (r.reason === 'no-route' && r.hops.length > 1 && r.hops.at(-1).ip) text = `Reply from ${r.hops.at(-1).ip}: Destination net unreachable.`;
  else if (r.reason === 'ttl-expired') text = `Reply from ${r.hops.at(-1).ip}: TTL expired in transit.`;
  return [...heading, ...Array.from({ length: 4 }, () => line(text, 'bad')), line(`Packets: Sent = 4, Received = 0, Lost = 4 (100% loss)`)];
}

function traceroute(run) {
  const { ctx, d, args } = run;
  if (args.length !== 1) return usage(run);
  const problem = deviceProblem(ctx, d.id);
  const answer = problem && !isValidIp(args[0]) ? {} : lookUp(run, args[0]);
  if (!answer.ip) return [line(`Unable to resolve target system name ${args[0]}.`, 'bad')];
  const r = rawTrace(ctx, d.id, `ip:${answer.ip}`);
  const out = [line(`Tracing route to ${answer.ip} over a maximum of 30 hops`)];
  const hops = r.hops.slice(1, 30);
  const answered = r.ok || (r.reason !== 'no-return');
  hops.forEach((h, i) => {
    const ip = h.ip ?? (h.deviceId === INTERNET ? answer.ip : null);
    const ms = Math.max(1, Math.round((r.rtt * (i + 1)) / Math.max(hops.length, 1)));
    out.push(answered && ip ? line(`${pad(i + 1, 4)}${pad(`${ms} ms`, 8)}${i === hops.length - 1 && r.ok ? answer.ip : ip}`) : line(`${pad(i + 1, 4)}*       Request timed out.`, 'dim'));
  });
  if (r.ok) out.push(line('Trace complete.', 'ok'));
  else out.push(line(`${pad(hops.length + 1, 4)}*       Request timed out.`, 'bad'));
  return out;
}

function nslookup(run) {
  const { ctx, d, args } = run;
  if (args.length !== 1) return usage(run);
  const problem = deviceProblem(ctx, d.id);
  const answer = problem ? { reason: 'dns-fail', serverIp: ctx.hosts.get(d.id).dns[0] ?? null } : resolveName(ctx, d.id, args[0]);
  if (!answer.serverIp) return [line('No DNS server is set on this device.', 'bad')];
  const out = [line(`Server:  ${answer.serverId && answer.serverId !== INTERNET ? ctx.prep.devs.get(answer.serverId).cfg.hostname : 'unknown'}`), line(`Address: ${answer.serverIp}`), line()];
  if (answer.ip) out.push(line(`Name:    ${args[0]}`, 'ok'), line(`Address: ${answer.ip}`, 'ok'));
  else if (answer.reason === 'unknown-host') out.push(line(`*** ${answer.serverIp} can't find ${args[0]}: Non-existent domain`, 'bad'));
  else out.push(line('DNS request timed out.', 'bad'), line('*** Request to the server timed out', 'bad'));
  return out;
}

function arp(run) {
  const { ctx, d, args } = run;
  if (args.length && args[0].toLowerCase() !== '-a') return usage(run);
  const out = [];
  for (const i of ctx.ifs.get(d.id).values()) {
    if (!i.up || !i.ip || !i.domainRef) continue;
    out.push(line(`Interface: ${i.ip}`), row([22, 22], ['  Internet address', 'Physical address']));
    const seen = i.domainRef.members.filter((m) => m.dev !== d.id).map((m) => ctx.ifs.get(m.dev).get(m.ifId))
      .filter((o) => o.ip && inSubnet(o.ip, i.ip, i.prefix) && !['blocked', 'arp-fail', 'storm'].includes(rawTrace(ctx, d.id, `ip:${o.ip}`).reason));
    for (const o of seen) out.push(row([22, 22], [`  ${o.ip}`, dashMac(o.mac)]));
    if (!seen.length) out.push(line('  No entries.', 'dim'));
  }
  return out.length ? out : [line('No ARP entries found.', 'dim')];
}

function netstat({ d }) {
  const rows = [...servicesOf(d)].filter((s) => s !== 'icmp').map((s) => [SERVICES[s].proto.toUpperCase(), `0.0.0.0:${SERVICES[s].port}`, SERVICES[s].proto === 'tcp' ? 'LISTENING' : '', s]);
  return rows.length ? table([7, 18, 12, 10], ['Proto', 'Local address', 'State', 'Service'], rows) : [line('Nothing is listening on this device.', 'dim')];
}

function ipconfig({ ctx, d, args }) {
  const all = args[0]?.toLowerCase() === '/all';
  const host = ctx.hosts.get(d.id);
  const out = [];
  const field = (name, value) => out.push(line(`   ${name.padEnd(24, ' .').slice(0, 24)} : ${value}`));
  if (all) field('Host name', d.cfg.hostname);
  for (const i of ctx.ifs.get(d.id).values()) {
    if (out.length) out.push(line());
    out.push(line(`${i.ifId === 'wlan0' ? 'Wireless' : 'Ethernet'} adapter ${i.ifId}:`));
    if (!i.up) { field('Media state', 'Media disconnected'); if (all) field('Physical address', dashMac(i.mac)); continue; }
    if (all) {
      field('Physical address', dashMac(i.mac));
      field('DHCP enabled', i.cfg.dhcp ? 'Yes' : 'No');
    }
    if (i.source === 'apipa') field('Autoconfiguration IPv4', i.ip);
    else field('IPv4 address', i.ip ?? 'none');
    if (i.ip) field('Subnet mask', maskFromPrefix(i.prefix));
    field('Default gateway', i.source !== 'apipa' && host.gateway ? host.gateway : '');
    if (all) {
      const lease = ctx.leases.get(`${d.id}:${i.ifId}`);
      if (lease) field('DHCP server', serverAddress(ctx, i, lease));
      field('DNS servers', host.dns.join(', '));
    }
  }
  return out;
}

/** Address a client sees as its DHCP server. */
function serverAddress(ctx, ifr, lease) {
  const list = [...ctx.ifs.get(lease.serverId).values()].filter((i) => i.ip);
  return (list.find((i) => i.domain === ifr.domain) ?? list[0])?.ip ?? 'unknown';
}

function showIpBrief({ ctx, d }) {
  const rows = [...ctx.ifs.get(d.id).values()].map((i) => [i.ifId, i.ip ? `${i.ip}/${i.prefix}` : 'unassigned', i.ip ? (i.source === 'dhcp' ? 'DHCP' : 'manual') : 'unset', i.up ? 'up' : 'down', i.vip ? `VRRP ${i.vip} ${i.vrrpMaster ? 'master' : 'backup'}` : '']);
  return rows.length ? table([12, 20, 8, 6, 28], ['Interface', 'IP address', 'Method', 'State', ''], rows) : [line('No IP interfaces are set up.', 'dim')];
}

function showInterfaces({ analysis, d }) {
  const rows = d.ports.map((p) => {
    const port = analysis.ports[portKey(d.id, p.id)];
    const link = port.linkId && analysis.links[port.linkId];
    const state = !d.cfg.ports[p.id].enabled ? 'disabled' : port.up ? 'up' : port.linkId ? 'down' : 'notconnect';
    const far = analysis.siteState.links[port.linkId] && link;
    return [p.id, state, port.up ? speedName(port.mbps) : '-', port.up ? link.duplex : '-', d.cfg.ports[p.id].mode, far?.errors ? 'CRC/collision errors rising' : port.linkId && !port.up && state === 'down' ? port.reason : '0'];
  });
  return table([8, 11, 7, 7, 8, 28], ['Port', 'Status', 'Speed', 'Duplex', 'Mode', 'Errors'], rows);
}

const list = (vlans) => (vlans === 'all' ? 'all' : [].concat(vlans).join(',') || 'none');

function showVlan({ d }) {
  if (d.kind === 'ap') return table([6, 28], ['VLAN', 'Networks'], [...new Set(d.cfg.ssids.map((s) => s.vlan))].map((v) => [v, d.cfg.ssids.filter((s) => s.vlan === v).map((s) => s.name).join(', ')]));
  const ports = Object.entries(d.cfg.ports);
  const rows = d.cfg.vlans.map((v) => [v.id, v.name, ports.filter(([, p]) => p.mode === 'access' && p.accessVlan === v.id).map(([id]) => id).join(' ')]);
  const trunks = ports.filter(([, p]) => p.mode === 'trunk').map(([id, p]) => [id, p.nativeVlan, list(p.allowedVlans)]);
  return [...table([6, 18, 40], ['VLAN', 'Name', 'Access ports'], rows), ...(trunks.length ? [line(), ...table([8, 8, 30], ['Trunk', 'Native', 'Allowed VLANs'], trunks)] : [])];
}

function showMac({ ctx, d }) {
  const rows = ctx.l2.macTable(d.id).map((m) => [m.vlan, ctx.ifs.get(m.dev).get(m.ifId).mac, m.port]).sort((x, y) => x[0] - y[0] || (x[2] < y[2] ? -1 : 1));
  return rows.length ? table([6, 20, 10], ['VLAN', 'MAC address', 'Port'], rows) : [line('No addresses learned yet.', 'dim')];
}

function showRoute({ ctx, d }) {
  const routes = ctx.tables.get(d.id);
  if (!d.caps.has('l3')) return [line(`Default gateway is ${ctx.hosts.get(d.id).gateway ?? 'not set'}`)];
  const code = { connected: 'C', static: 'S', ospf: 'O', dhcp: 'D' };
  const rows = routes.map((r) => line(`${code[r.proto]}${r.prefix === 0 ? '*' : ' '} ${pad(`${r.dst}/${r.prefix}`, 20)}${r.proto === 'connected' ? `directly connected, ${r.ifId}` : `[${r.distance}/${r.metric}] via ${r.via ? `${r.via}, ` : ''}${r.ifId}`}`));
  return [line('C connected, S static, O OSPF, D learned by DHCP, * default', 'dim'), ...(rows.length ? rows : [line('The routing table is empty.', 'dim')])];
}

function showStp({ ctx, d }) {
  if (d.cfg.stp.mode === 'off') return [line('Spanning tree is turned off on this switch.', 'bad')];
  const root = ctx.l2.root.get(d.id) ?? d.id;
  const rows = [];
  for (const { edge, near, far } of ctx.l2.edgesAt.get(d.id) ?? []) {
    if (edge.a.dev === edge.b.dev && near === edge.b && !edge.blocked) continue;
    const onTree = edge.bridged || d.cfg.ports[near.port].mode !== 'routed';
    if (onTree) rows.push([near.port, edge.blocked ? 'blocking' : 'forwarding', d.cfg.ports[near.port].portfast ? 'edge' : 'p2p', nameOf(ctx, far.dev)]);
  }
  return [
    line(`Root bridge: ${ctx.prep.devs.get(root).cfg.hostname}${root === d.id ? ' (this switch)' : ''}, priority ${ctx.prep.devs.get(root).cfg.stp.priority}`),
    line(`This bridge: priority ${d.cfg.stp.priority}, protocol RSTP`),
    ...(rows.length ? table([8, 12, 8, 30], ['Port', 'State', 'Type', 'Leads to'], rows) : [line('No active ports.', 'dim')]),
  ];
}

function showLldp({ ctx, analysis, d }) {
  const rows = [];
  for (const p of d.ports) {
    const { peer, up } = analysis.ports[portKey(d.id, p.id)];
    const far = up && peer && ctx.prep.devs.get(peer.dev);
    if (far && (far.caps.has('mgmt') || far.def.poe?.role === 'pd')) rows.push([p.id, far.cfg.hostname, peer.port, far.def.name]);
  }
  return rows.length ? table([10, 24, 10, 34], ['Local', 'Neighbour', 'Its port', 'Model'], rows) : [line('No neighbours heard. Unmanaged kit and PCs do not announce themselves.', 'dim')];
}

function showPower({ ctx, analysis, d }) {
  const { poe } = analysis.devices[d.id];
  const rows = d.ports.filter((p) => getPort(d.model, p.id).poe).map((p) => {
    const { peer } = analysis.ports[portKey(d.id, p.id)];
    const far = peer && ctx.prep.devs.get(peer.dev);
    const wants = far?.def.poe?.role === 'pd';
    const state = !d.cfg.ports[p.id].poe || !d.cfg.ports[p.id].enabled ? 'off' : poe.ports[p.id] ? 'delivering' : wants && !analysis.devices[far.id].powered ? 'denied' : 'searching';
    return [p.id, state, poe.ports[p.id] ? `${poe.ports[p.id]} W` : '-', wants ? far.name : ''];
  });
  return [line(`Budget ${poe.budgetW} W, used ${poe.usedW} W, free ${poe.budgetW - poe.usedW} W`), ...table([8, 12, 8, 30], ['Port', 'State', 'Power', 'Device'], rows)];
}

function showWireless({ ctx, analysis, d }) {
  const clients = Object.entries(analysis.wifi).filter(([, w]) => w.apId === d.id && w.associated);
  return [
    ...table([10, 10, 9, 9, 9], ['Radio', 'State', 'Channel', 'Width', 'Power'], Object.entries(d.cfg.radios).map(([band, r]) => [`${band} GHz`, r.enabled ? 'on' : 'off', r.channel, `${r.width} MHz`, r.power])),
    line(),
    ...(d.cfg.ssids.length ? table([26, 18, 6, 12], ['Network', 'Security', 'VLAN', 'Bands'], d.cfg.ssids.map((s) => [s.name, s.security, s.vlan, s.bands.join(', ')])) : [line('No networks are set up.', 'dim')]),
    line(),
    ...(clients.length ? table([28, 20, 7, 10, 10], ['Client', 'Network', 'Band', 'Signal', 'Rate'], clients.map(([id, w]) => [nameOf(ctx, id), w.ssid, w.band, `${w.rssi} dBm`, `${w.mbps} Mbps`])) : [line('No clients are connected.', 'dim')]),
  ];
}

function showDhcp({ ctx, d }) {
  if (!d.cfg.dhcp.enabled) return [line('The DHCP server is off.', 'dim')];
  const out = d.cfg.dhcp.pools.length ? table([10, 20, 34, 16], ['Pool', 'Network', 'Range', 'Gateway'], d.cfg.dhcp.pools.map((p) => [p.id, `${p.network}/${p.prefix}`, `${p.start} - ${p.end}`, p.gateway ?? 'none'])) : [line('No pools are set up.', 'dim')];
  const leases = [...ctx.leases].filter(([, l]) => l.serverId === d.id).map(([key, l]) => [l.ip, ctx.ifs.get(key.split(':')[0]).get(key.split(':')[1]).mac, nameOf(ctx, key.split(':')[0])]);
  return [...out, line(), ...(leases.length ? table([18, 20, 30], ['Leased', 'MAC address', 'Client'], leases) : [line('No leases given out.', 'dim')])];
}

function showCrypto({ ctx, d }) {
  if (!d.cfg.tunnels.length) return [line('No tunnels are set up.', 'dim')];
  return d.cfg.tunnels.flatMap((t) => {
    const state = ctx.tunnelState.get(`${d.id}:${t.id}`);
    return [line(`${t.id}: ${state?.up ? 'up' : 'down'}, peer ${t.remoteIp || 'not set'}, ${t.ike}, ${t.encryption}`, state?.up ? 'ok' : 'bad'), ...(state?.reason ? [line(`  ${state.reason}`, 'dim')] : [])];
  });
}

function showConfig({ d }) {
  const { cfg } = d;
  const out = [`hostname ${cfg.hostname}`, `mtu ${cfg.mtu}`];
  for (const v of cfg.vlans ?? []) out.push(`vlan ${v.id}`, ` name ${v.name}`);
  if (cfg.stp) out.push(cfg.stp.mode === 'off' ? 'no spanning-tree' : `spanning-tree mode rstp priority ${cfg.stp.priority}`);
  for (const p of d.ports) {
    const c = cfg.ports[p.id];
    const at = out.push(`interface ${p.id}`);
    if (!c.enabled) out.push(' shutdown');
    if (c.speed !== 'auto') out.push(` speed ${c.speed}`);
    if (c.duplex !== 'auto') out.push(` duplex ${c.duplex}`);
    if (p.poe && !c.poe) out.push(' no power inline');
    if (d.caps.has('l2')) {
      if (c.mode === 'access') out.push(` switchport access vlan ${c.accessVlan}`);
      else if (c.mode === 'trunk') out.push(` switchport trunk native vlan ${c.nativeVlan}`, ` switchport trunk allowed vlan ${list(c.allowedVlans)}`);
      else out.push(' no switchport');
      if (c.lag !== null) out.push(` channel-group ${c.lag} mode ${c.lagMode === 'lacp' ? 'active' : 'on'}`);
      if (c.portfast) out.push(' spanning-tree portfast');
      if (c.bpduGuard) out.push(' spanning-tree bpduguard enable');
      if (c.portSecurity) out.push(' switchport port-security');
    }
    if (out.length === at) out.pop();
  }
  for (const [ifId, i] of Object.entries(cfg.l3 ?? {})) {
    if (!i) continue;
    out.push(`interface ${ifId}`);
    if (ifId.includes('.')) out.push(` encapsulation dot1q ${i.vlan}`);
    out.push(i.dhcp ? ' ip address dhcp' : i.ip ? ` ip address ${i.ip} ${maskFromPrefix(i.prefix)}` : ' no ip address');
    if (i.helper) out.push(` ip helper-address ${i.helper}`);
    if (i.vrrp) out.push(` vrrp ${i.vrrp.group} ip ${i.vrrp.vip} priority ${i.vrrp.priority}`);
  }
  if (cfg.gateway) out.push(`ip default-gateway ${cfg.gateway}`);
  for (const r of cfg.routes ?? []) out.push(`ip route ${r.dst} ${maskFromPrefix(r.prefix)} ${r.via} ${r.distance}`);
  if (cfg.ospf?.enabled) {
    out.push('router ospf 1');
    if (cfg.ospf.routerId) out.push(` router-id ${cfg.ospf.routerId}`);
    for (const [ifId, o] of Object.entries(cfg.ospf.interfaces)) if (o) out.push(` interface ${ifId} area ${o.area}${o.passive ? ' passive' : ''}${o.cost ? ` cost ${o.cost}` : ''}`);
    if (cfg.ospf.originateDefault) out.push(' default-information originate');
  }
  if (cfg.nat?.enabled) out.push(`ip nat outside ${cfg.nat.outside.join(' ') || '(no interface)'}`, ...cfg.nat.portForwards.map((f) => `ip nat forward ${f.proto} ${f.outsidePort} to ${f.insideIp}:${f.insidePort}`));
  if (cfg.dhcp?.enabled) for (const p of cfg.dhcp.pools) out.push(`ip dhcp pool ${p.id}`, ` network ${p.network} ${maskFromPrefix(p.prefix)}`, ` range ${p.start} ${p.end}`, ` default-router ${p.gateway ?? 'none'}`, ` dns-server ${p.dns.join(' ') || 'none'}`);
  if (cfg.dns?.enabled) out.push(`ip dns server forwarder ${cfg.dns.forwarder ?? 'none'}`, ...cfg.dns.records.map((r) => `ip dns record ${r.name} ${r.type} ${r.value}`));
  if (cfg.rules) out.push(...cfg.rules.map((r, i) => `rule ${i + 1} ${r.action} ${r.service} from ${r.from} ${r.src} to ${r.to} ${r.dst}`), `rule default ${cfg.defaultAction}`);
  for (const t of cfg.tunnels ?? []) out.push(`crypto tunnel ${t.id} local ${t.localIf} remote ${t.remoteIp} ${t.ike} ${t.encryption} key ********`);
  for (const s of cfg.ssids ?? []) out.push(`ssid "${s.name}" security ${s.security} vlan ${s.vlan}${s.isolation ? ' isolation' : ''}${s.captivePortal ? ' captive-portal' : ''}`);
  if (cfg.radius?.serverIp) out.push(`radius-server host ${cfg.radius.serverIp} key ********`);
  if (cfg.mgmt) {
    out.push('username admin secret ********');
    for (const k of ['ssh', 'telnet', 'http', 'https']) out.push(`${cfg.mgmt[k] ? '' : 'no '}ip ${k} server`);
    out.push(cfg.mgmt.snmp === 'off' ? 'no snmp-server' : `snmp-server version ${cfg.mgmt.snmp}`);
    if (cfg.mgmt.syslogServer) out.push(`logging host ${cfg.mgmt.syslogServer}`);
    if (cfg.mgmt.ntpServer) out.push(`ntp server ${cfg.mgmt.ntpServer}`);
  }
  return out.map((text) => line(text));
}
