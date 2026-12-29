/** Runs every layer over a site and collects the result. */
import { l3Issues, solveL3 } from './l3.js';
import { buildL2, guardPorts } from './l2.js';
import { byText, linkHealthIssues, makeIssue, portKey, prepare, solvePhysical } from './physical.js';
import { bindContext, contextOf, nameOf, rawTrace } from './trace.js';
import { scanWifi, solveWifi, wifiIssues } from './wifi.js';
import { isEnterprise } from './config.js';

const SEVERITY = { error: 0, warn: 1, info: 2 };
const NO_DOWN = Object.freeze({ links: [], devices: [] });

/** Reasons an access point cannot use its RADIUS server, by AP id. Null = working. */
function checkRadius(ctx) {
  const out = new Map();
  for (const ap of ctx.prep.devs.values()) {
    if (!ap.cfg.ssids?.some((s) => isEnterprise(s.security)) || !ctx.phys.power.get(ap.id).powered) continue;
    const { serverIp, secret } = ap.cfg.radius;
    if (!serverIp) { out.set(ap.id, 'no RADIUS server is set on it.'); continue; }
    const trip = rawTrace(ctx, ap.id, `ip:${serverIp}`, 'radius');
    if (!trip.ok) { out.set(ap.id, `it cannot use the RADIUS server at ${serverIp}. ${trip.explain()}`); continue; }
    const server = ctx.prep.devs.get(trip.targetId);
    out.set(ap.id, server && secret && server.cfg.radiusServer.secret === secret ? null : `the shared secret does not match the one on ${nameOf(ctx, trip.targetId ?? 'internet')}.`);
  }
  return out;
}

function managementIssues(prep, issues) {
  for (const d of prep.devs.values()) {
    if (!d.cfg.mgmt || d.locked || d.kind === 'isp') continue;
    const { password, telnet, http, snmp } = d.cfg.mgmt;
    if (password === 'admin' || !password) issues.push(makeIssue('default-password', `${d.name} still has its factory password.`, { deviceId: d.id }));
    const clear = [telnet && 'Telnet', http && 'HTTP', snmp === 'v2c' && 'SNMP v2c'].filter(Boolean);
    if (clear.length) issues.push(makeIssue('insecure-mgmt', `${d.name} allows ${clear.join(', ')}, which send passwords in clear text. Use SSH, HTTPS and SNMPv3.`, { deviceId: d.id }));
  }
}

/** `opts.prep` and `opts.keep` are internal: shared preparation, and leases that clients still hold when a server is lost. */
export function analyze(site, siteState, opts = {}) {
  const down = { ...NO_DOWN, ...opts.down };
  const prep = opts.prep ?? prepare(site, siteState);
  const early = [];
  const phys = solvePhysical(prep, down, early);
  guardPorts(prep.devs, phys.states, early);

  const chainAt = new Map();
  for (const s of phys.states.values()) for (const end of [s.chain.a, s.chain.b]) if (end) chainAt.set(portKey(end.dev, end.port), s);
  const powered = (id) => phys.power.get(id).powered;
  const wired = (id) => prep.devs.get(id).ports.some((p) => chainAt.get(portKey(id, p.id))?.up);

  const run = (radius) => {
    const issues = [...early];
    const air = solveWifi(prep, powered, wired, radius);
    const l2 = buildL2(prep, phys, air.table, issues);
    const ctx = { site, siteState, prep, phys, chainAt, wifi: air.table, l2, rules: new Map(), issues, air };
    solveL3(ctx, opts.keep);
    return ctx;
  };
  let ctx = run(() => 'it is still being checked.');
  if (Object.values(ctx.wifi).some((w) => w.reason === 'no-radius')) {
    const verdicts = checkRadius(ctx);
    ctx = run((apId) => verdicts.get(apId) ?? null);
  }

  const { issues } = ctx;
  linkHealthIssues(prep, phys.states, issues);
  wifiIssues(prep, ctx.air, issues);
  l3Issues(ctx, issues);
  managementIssues(prep, issues);
  issues.sort((x, y) => SEVERITY[x.severity] - SEVERITY[y.severity]);

  const analysis = publish(ctx);
  bindContext(analysis, ctx);
  return analysis;
}

/** The plain data other modules read. */
function publish(ctx) {
  const { prep, phys, l2 } = ctx;
  const devices = {};
  const routes = {};
  for (const d of prep.devs.values()) {
    const power = phys.power.get(d.id);
    const ifs = {};
    for (const i of ctx.ifs.get(d.id).values()) {
      ifs[i.ifId] = { ifId: i.ifId, ip: i.ip, prefix: i.prefix, up: i.up, source: i.source, mac: i.mac, vlan: i.vlan, mbps: i.mbps, domain: i.domain };
      if (i.vip) ifs[i.ifId].vrrpMaster = i.vrrpMaster;
    }
    const host = ctx.hosts.get(d.id);
    const supply = phys.supply.get(d.id);
    devices[d.id] = {
      id: d.id, powered: power.powered, powerReason: power.reason, upsBacked: power.powered && phys.backed.has(d.id), ifs, gateway: host.gateway, dns: host.dns,
      poe: supply ? { budgetW: supply.budgetW, usedW: supply.usedW, ports: { ...supply.ports } } : null,
    };
    routes[d.id] = ctx.tables.get(d.id).map(({ dst, prefix, via, ifId, proto, distance, metric }) => ({ dst, prefix, via, ifId, proto, distance, metric }));
  }

  const links = {};
  const ports = {};
  for (const d of prep.devs.values()) for (const p of d.ports) ports[portKey(d.id, p.id)] = { linkId: null, up: false, mbps: 0, peer: null, reason: phys.power.get(d.id).powered ? 'unplugged-far-end' : 'no-power' };
  const edgeOf = new Map();
  for (const edge of l2.edges) for (const s of edge.states) edgeOf.set(s.chain.id, edge);
  for (const s of phys.states.values()) {
    const { chain } = s;
    const edge = edgeOf.get(chain.id);
    const stp = edge?.bridged && (prep.devs.get(edge.a.dev).caps.has('stp') || prep.devs.get(edge.b.dev).caps.has('stp')) ? (edge.blocked ? 'blocked' : 'forwarding') : null;
    const single = ['cut', 'txrx-reversed'].includes(s.reason) && !s.failed;
    for (const link of chain.links) {
      const reason = single && link.id !== s.linkId ? 'unplugged-far-end' : s.reason;
      const hurt = s.up && (Boolean(s.mismatch) || link.id === s.crimp || link.id === s.noisy);
      links[link.id] = { id: link.id, up: s.up, reason, mbps: s.up ? s.mbps : 0, duplex: s.duplex, lengthM: link.lengthM, totalM: s.totalM, errors: hurt, stp };
      for (const end of [link.a, link.b]) ports[portKey(end.dev, end.port)] = { linkId: link.id, up: s.up, mbps: s.up ? s.mbps : 0, peer: null, reason };
    }
    if (chain.a && chain.b) {
      ports[portKey(chain.a.dev, chain.a.port)].peer = { ...chain.b };
      ports[portKey(chain.b.dev, chain.b.port)].peer = { ...chain.a };
    }
  }

  const wifi = {};
  for (const [id, w] of Object.entries(ctx.wifi)) {
    const { associated, reason, apId, ssid, band, channel, rssi, mbps, interferers } = w;
    wifi[id] = { associated, reason, apId, ssid, band, channel, rssi, mbps, interferers };
  }
  const leases = [];
  for (const [key, lease] of ctx.leases) leases.push({ deviceId: key.slice(0, key.lastIndexOf(':')), ip: lease.ip, serverId: lease.serverId, poolId: lease.poolId });
  return {
    site: ctx.site, siteState: ctx.siteState, devices, links, ports, wifi,
    domains: Object.fromEntries(l2.domains.map((d) => [d.id, { id: d.id, members: d.members.map((m) => ({ ...m })) }])),
    routes, leases: leases.sort((x, y) => byText(x.deviceId, y.deviceId)),
    ospfNeighbors: Object.fromEntries(ctx.ospfNeighbors), tunnels: Object.fromEntries([...ctx.tunnelState].map(([key, t]) => [key, { up: t.up, reason: t.reason }])),
    issues: ctx.issues,
  };
}

/** Networks a Wi-Fi analyser would show at a point, strongest first. */
export function wifiAt(analysis, pos) {
  const { prep, phys } = contextOf(analysis);
  return scanWifi(prep, (id) => phys.power.get(id).powered, pos);
}
