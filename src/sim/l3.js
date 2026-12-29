/** Layer 3: addresses, DHCP, routing tables, OSPF, VRRP and VPN tunnels. */
import { formatIp, inSubnet, isValidIp, maskBits, networkOf, parseIp, subnetsOverlap } from './ip.js';
import { byText, makeIssue } from './physical.js';
import { isTunnelIf, nameOf, resolveArp, walk } from './trace.js';

const MAX_ROUNDS = 5;
const DISTANCE = { connected: 0, ospf: 110, dhcp: 254 };
const ISP_DNS = ['1.1.1.1', '8.8.8.8'];

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** A stable, locally administered address. */
function macOf(dev, ifId) {
  const a = hash(`${dev}/${ifId}`);
  const b = hash(`${ifId}#${dev}`);
  return [0x02, a >>> 24, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, b & 255].map((n) => n.toString(16).padStart(2, '0')).join(':');
}

const leaseKey = (dev, ifId) => `${dev}:${ifId}`;

/** Interfaces with the addresses they hold this round. */
function buildInterfaces(ctx, leases) {
  const { prep, l2, phys } = ctx;
  ctx.ifs = new Map();
  ctx.byIp = new Map();
  const apipaUsed = new Set();
  for (const d of prep.devs.values()) {
    const list = new Map();
    ctx.ifs.set(d.id, list);
    const powered = phys.power.get(d.id).powered;
    for (const [ifId, cfg] of Object.entries(d.cfg.l3 ?? {})) {
      if (!cfg) continue;
      const node = l2.nodeOf(d.id, ifId);
      const loop = ifId === 'lo0';
      const up = powered && (loop || Boolean(node));
      const ifr = {
        dev: d.id, ifId, up, ip: null, prefix: cfg.prefix, source: null, vlan: cfg.vlan ?? null, mbps: node?.info.mbps ?? (loop ? 100000 : 0),
        domain: node?.domain.id ?? (loop && up ? `lo:${d.id}` : null), domainRef: node?.domain ?? null, mac: macOf(d.id, ifId), cfg, vip: null, vrrpMaster: false,
      };
      if (cfg.dhcp) {
        const lease = leases.get(leaseKey(d.id, ifId));
        if (lease) Object.assign(ifr, { ip: lease.ip, prefix: lease.prefix, source: 'dhcp' });
        else if (up && (d.kind === 'endpoint' || d.kind === 'server')) {
          let n = hash(leaseKey(d.id, ifId)) % 65024;
          while (apipaUsed.has(n)) n = (n + 1) % 65024;
          apipaUsed.add(n);
          Object.assign(ifr, { ip: formatIp(0xa9fe0100 + n), prefix: 16, source: 'apipa' });
        }
      } else if (isValidIp(cfg.ip)) Object.assign(ifr, { ip: cfg.ip, source: 'static' });
      list.set(ifId, ifr);
      if (up && ifr.ip) indexIp(ctx, ifr);
    }
  }

  ctx.vips = new Map();
  for (const list of ctx.ifs.values()) for (const ifr of list.values()) {
    const { vrrp } = ifr.cfg;
    if (!vrrp || !ifr.up || !ifr.ip || !prep.devs.get(ifr.dev).caps.has('vrrp') || !isValidIp(vrrp.vip)) continue;
    ifr.vip = vrrp.vip;
    if (!ctx.vips.has(ifr.domain)) ctx.vips.set(ifr.domain, new Map());
    const here = ctx.vips.get(ifr.domain);
    const best = here.get(vrrp.vip);
    const wins = !best || best.cfg.vrrp.group !== vrrp.group || vrrp.priority > best.cfg.vrrp.priority
      || (vrrp.priority === best.cfg.vrrp.priority && parseIp(ifr.ip) > parseIp(best.ip));
    if (!wins) continue;
    if (best) best.vrrpMaster = false;
    ifr.vrrpMaster = true;
    here.set(vrrp.vip, ifr);
  }
}

function indexIp(ctx, ifr) {
  if (!ctx.byIp.has(ifr.domain)) ctx.byIp.set(ifr.domain, new Map());
  const table = ctx.byIp.get(ifr.domain);
  if (!table.has(ifr.ip)) table.set(ifr.ip, []);
  table.get(ifr.ip).push(ifr);
}

const makeRoute = (dst, prefix, via, ifId, proto, distance, metric) => ({ dst, prefix, via, ifId, proto, distance, metric, net: parseIp(dst), mask: maskBits(prefix) });

/** Keeps the best routes for each destination; equal ones stay side by side. */
function installRoutes(candidates) {
  const best = new Map();
  for (const r of candidates) {
    const key = `${r.net}/${r.prefix}`;
    const held = best.get(key);
    const order = held ? r.distance - held[0].distance || r.metric - held[0].metric : -1;
    if (order < 0) best.set(key, [r]);
    else if (order === 0 && !held.some((h) => h.via === r.via && h.ifId === r.ifId)) held.push(r);
  }
  return [...best.values()].flat().sort((x, y) => y.prefix - x.prefix || x.net - y.net || byText(x.ifId, y.ifId) || byText(x.via ?? '', y.via ?? ''));
}

/** Connected, static and DHCP routes of one device. Tunnel routes need the tunnel up. */
function localRoutes(ctx, d, leases) {
  const list = [];
  const ifs = [...ctx.ifs.get(d.id).values()].filter((i) => i.up && i.ip);
  for (const i of ifs) list.push(makeRoute(networkOf(i.ip, i.prefix), i.prefix, null, i.ifId, 'connected', DISTANCE.connected, 0));
  if (d.caps.has('isp')) return list;
  if (!d.caps.has('l3')) {
    const { gateway, source } = ctx.hosts.get(d.id);
    const out = gateway && ifs.find((i) => i.source !== 'apipa' && inSubnet(gateway, i.ip, i.prefix) && i.ip !== gateway);
    if (out) list.push(makeRoute('0.0.0.0', 0, gateway, out.ifId, source, source === 'dhcp' ? DISTANCE.dhcp : 1, 0));
    return list;
  }
  for (const i of ifs) {
    const lease = i.source === 'dhcp' ? leases.get(leaseKey(d.id, i.ifId)) : null;
    if (lease?.gateway && inSubnet(lease.gateway, i.ip, i.prefix)) list.push(makeRoute('0.0.0.0', 0, lease.gateway, i.ifId, 'dhcp', DISTANCE.dhcp, 0));
  }
  for (const r of d.cfg.routes) {
    if (!isValidIp(r.dst)) continue;
    const dst = networkOf(r.dst, r.prefix);
    if (isTunnelIf(r.via)) {
      if (ctx.tunnelPeers.has(`${d.id}:${r.via}`)) list.push(makeRoute(dst, r.prefix, null, r.via, 'static', r.distance, 0));
      continue;
    }
    const out = ifs.filter((i) => inSubnet(r.via, i.ip, i.prefix)).sort((x, y) => y.prefix - x.prefix)[0];
    if (!out || out.ip === r.via) continue;
    const reachable = isTunnelIf(out.ifId) ? ctx.tunnelPeers.get(`${d.id}:${out.ifId}`)?.ip === r.via : resolveArp(ctx, out, r.via).target;
    if (reachable) list.push(makeRoute(dst, r.prefix, r.via, out.ifId, 'static', r.distance, 0));
  }
  return list;
}

/** What hosts use as gateway and DNS, and what network devices use for lookups. */
function buildHosts(ctx, leases) {
  ctx.hosts = new Map();
  for (const d of ctx.prep.devs.values()) {
    const held = [...ctx.ifs.get(d.id).values()].filter((i) => i.up && i.source === 'dhcp').map((i) => leases.get(leaseKey(d.id, i.ifId))).filter(Boolean);
    const usesDhcp = [...ctx.ifs.get(d.id).values()].some((i) => i.up && i.cfg.dhcp);
    const hasStatic = [...ctx.ifs.get(d.id).values()].some((i) => i.up && i.source === 'static');
    const entry = { gateway: null, gatewayFrom: null, source: 'static', dns: [] };
    if (!d.caps.has('l3') && !d.caps.has('isp')) {
      if ((hasStatic || !usesDhcp) && d.cfg.gateway) entry.gateway = d.cfg.gateway;
      else if (held.length) {
        entry.gateway = held.find((l) => l.gateway)?.gateway ?? null;
        entry.source = 'dhcp';
        entry.gatewayFrom = held[0].serverId;
      }
    }
    if (hasStatic || !usesDhcp) entry.dns = [...(d.cfg.dnsServers ?? [])];
    if (!entry.dns.length) entry.dns = held.flatMap((l) => l.dns);
    if (d.cfg.dns?.forwarder && !d.caps.has('host')) entry.dns = [d.cfg.dns.forwarder];
    ctx.hosts.set(d.id, entry);
  }
}

/** Negotiates site-to-site tunnels over the routes that do not depend on tunnels. */
function solveTunnels(ctx) {
  ctx.tunnelState = new Map();
  const ends = [];
  for (const d of ctx.prep.devs.values()) for (const t of d.cfg.tunnels ?? []) if (isTunnelIf(t.id)) ends.push({ d, t, key: `${d.id}:${t.id}`, local: ctx.ifs.get(d.id).get(t.localIf) });
  const usable = (end) => end.local?.up && end.local.ip;
  const checkEnd = (end) => {
    const { d, t, local } = end;
    if (!ctx.phys.power.get(d.id).powered) return `${d.name} has no power.`;
    if (!local) return `${d.name} ${t.id} has no outside interface chosen.`;
    if (!usable(end)) return `The outside interface ${t.localIf} on ${d.name} is down or has no address.`;
    if (!isValidIp(t.remoteIp)) return `${d.name} ${t.id} has no remote address.`;
    const trip = walk(ctx, { dev: d.id, dst: t.remoteIp, src: local.ip, proto: 'udp', port: 500 });
    if (!trip.ok) return `${d.name} cannot reach the remote address ${t.remoteIp}. ${trip.explain()}`;
    const peerName = nameOf(ctx, trip.dev);
    const candidates = ends.filter((o) => o.d.id === trip.dev && o !== end);
    if (!candidates.length) return `${peerName} answers at ${t.remoteIp}, but has no VPN tunnel set up.`;
    const back = candidates.find((o) => o.t.remoteIp === local.ip && o.local?.ip === t.remoteIp);
    if (!back) {
      const near = candidates.find((o) => o.local?.ip === t.remoteIp) ?? candidates[0];
      return near.t.remoteIp === local.ip
        ? `${peerName} ${near.t.id} uses the outside interface ${near.t.localIf || '(none)'}, which does not hold ${t.remoteIp}.`
        : `${peerName} ${near.t.id} points at ${near.t.remoteIp || 'no address'}, but ${d.name} uses ${local.ip}.`;
    }
    const reply = walk(ctx, { dev: trip.dev, dst: local.ip, src: t.remoteIp, proto: 'udp', port: 500 });
    if (!reply.ok || reply.dev !== d.id) return `${peerName} cannot reach ${d.name} at ${local.ip}.`;
    if (!t.psk || !back.t.psk) return `${t.psk ? peerName : d.name} has no pre-shared key.`;
    if (t.psk !== back.t.psk) return `The pre-shared keys on ${d.name} and ${peerName} differ.`;
    if (t.ike !== back.t.ike) return `${d.name} uses ${t.ike} and ${peerName} uses ${back.t.ike}.`;
    if (t.encryption !== back.t.encryption) return `${d.name} encrypts with ${t.encryption} and ${peerName} with ${back.t.encryption}.`;
    const mine = ctx.prep.devs.get(d.id).cfg.l3[t.id];
    const theirs = back.d.cfg.l3[back.t.id];
    if (!isValidIp(mine?.ip) || !isValidIp(theirs?.ip)) return `${isValidIp(mine?.ip) ? `${peerName} ${back.t.id}` : `${d.name} ${t.id}`} has no tunnel IP address.`;
    if (mine.ip === theirs.ip) return `Both ends of the tunnel use ${mine.ip}.`;
    if (mine.prefix !== theirs.prefix || !inSubnet(mine.ip, theirs.ip, mine.prefix)) return `The tunnel addresses ${mine.ip}/${mine.prefix} and ${theirs.ip}/${theirs.prefix} are not in one subnet.`;
    end.peer = back;
    end.under = trip;
    return null;
  };
  for (const end of ends) end.problem = checkEnd(end);
  const peers = new Map();
  for (const end of ends) {
    const ok = !end.problem && end.peer.peer === end && !end.peer.problem;
    const reason = ok ? null : end.problem ?? end.peer.problem ?? `${end.peer.d.name} has more than one tunnel to ${end.d.name}.`;
    ctx.tunnelState.set(end.key, { up: ok, reason, dev: end.d.id, name: end.d.name, id: end.t.id });
    if (!ok) continue;
    const ifr = ctx.ifs.get(end.d.id).get(end.t.id);
    ifr.up = true;
    ifr.ip = ifr.cfg.ip;
    ifr.source = 'static';
    ifr.domain = `vpn:${[end.key, end.peer.key].sort(byText).join('+')}`;
    ifr.mbps = Math.min(end.d.def.vpnMbps ?? 100, end.peer.d.def.vpnMbps ?? 100);
    indexIp(ctx, ifr);
    peers.set(end.key, { dev: end.peer.d.id, ifId: end.peer.t.id, ip: end.peer.d.cfg.l3[end.peer.t.id].ip, under: end.under });
  }
  ctx.tunnelPeers = peers;
}

/** Interfaces taking part in OSPF, with their cost. */
function ospfInterfaces(ctx, d) {
  if (!d.cfg.ospf?.enabled || !ctx.phys.power.get(d.id).powered) return [];
  const out = [];
  for (const [ifId, o] of Object.entries(d.cfg.ospf.interfaces)) {
    const ifr = ctx.ifs.get(d.id).get(ifId);
    if (!o || !ifr?.up || !ifr.ip) continue;
    const auto = isTunnelIf(ifId) ? 1000 : Math.max(1, Math.round(100000 / Math.max(ifr.mbps, 1)));
    out.push({ ifr, area: o.area, passive: o.passive || ifId === 'lo0', cost: o.cost ?? auto });
  }
  return out;
}

function solveOspf(ctx, local) {
  const routers = new Map();
  for (const d of ctx.prep.devs.values()) {
    const list = ospfInterfaces(ctx, d);
    if (list.length) routers.set(d.id, list);
  }
  ctx.ospfNeighbors = new Map();
  const segments = new Map();
  for (const list of routers.values()) for (const o of list) if (!o.passive) {
    const { ifr } = o;
    const key = `${ifr.domain}|${networkOf(ifr.ip, ifr.prefix)}/${ifr.prefix}|${o.area}`;
    if (!segments.has(key)) segments.set(key, []);
    segments.get(key).push(o);
  }
  const adjacent = new Map([...routers.keys()].map((id) => [id, []]));
  for (const members of segments.values()) for (const x of members) for (const y of members) {
    if (x.ifr.dev === y.ifr.dev) continue;
    adjacent.get(x.ifr.dev).push({ to: y.ifr.dev, cost: x.cost, via: y.ifr.ip, ifId: x.ifr.ifId });
    if (!ctx.ospfNeighbors.has(x.ifr.dev)) ctx.ospfNeighbors.set(x.ifr.dev, []);
    ctx.ospfNeighbors.get(x.ifr.dev).push({ dev: y.ifr.dev, ifId: x.ifr.ifId, area: x.area });
  }

  const learned = new Map();
  for (const start of routers.keys()) {
    const dist = new Map([[start, 0]]);
    const firstHops = new Map([[start, []]]);
    const done = new Set();
    for (;;) {
      let at = null;
      for (const [id, cost] of dist) if (!done.has(id) && (at === null || cost < dist.get(at))) at = id;
      if (at === null) break;
      done.add(at);
      for (const link of adjacent.get(at)) {
        const cost = dist.get(at) + link.cost;
        const hops = at === start ? [{ via: link.via, ifId: link.ifId }] : firstHops.get(at);
        const known = dist.get(link.to);
        if (known === undefined || cost < known) {
          dist.set(link.to, cost);
          firstHops.set(link.to, [...hops]);
        } else if (cost === known && !done.has(link.to)) {
          for (const h of hops) if (!firstHops.get(link.to).some((o) => o.via === h.via && o.ifId === h.ifId)) firstHops.get(link.to).push(h);
        }
      }
    }
    const routes = [];
    for (const [id, cost] of dist) {
      if (id === start) continue;
      const add = (dst, prefix, metric) => { for (const h of firstHops.get(id)) routes.push(makeRoute(dst, prefix, h.via, h.ifId, 'ospf', DISTANCE.ospf, metric)); };
      for (const o of routers.get(id)) add(networkOf(o.ifr.ip, o.ifr.prefix), o.ifr.prefix, cost + o.cost);
      if (ctx.prep.devs.get(id).cfg.ospf.originateDefault && local.get(id).some((r) => r.prefix === 0)) add('0.0.0.0', 0, cost + 1);
    }
    learned.set(start, routes);
  }
  return learned;
}

/** Pools on a device that could serve the subnet holding `ip`. */
const poolFor = (d, ip) => (d.cfg.dhcp?.enabled ? d.cfg.dhcp.pools.find((p) => isValidIp(p.network) && inSubnet(ip, p.network, p.prefix)) ?? null : null);

/** DHCP servers with an interface of their own in this broadcast domain. */
function directServers(ctx, domain) {
  const out = [];
  for (const m of domain.members) {
    const d = ctx.prep.devs.get(m.dev);
    const ifr = ctx.ifs.get(m.dev).get(m.ifId);
    if (!ifr?.ip || ifr.source === 'apipa') continue;
    if (d.caps.has('isp')) {
      if (d.cfg.isp.dhcp && isValidIp(d.cfg.isp.clientIp)) out.push({ d, ifr, pool: null });
    } else {
      const pool = poolFor(d, ifr.ip);
      if (pool) out.push({ d, ifr, pool });
    }
  }
  return out;
}

/** Hands out leases for every DHCP client. */
function solveDhcp(ctx, keep) {
  const { devs } = ctx.prep;
  const leases = new Map();
  const failures = new Map();
  const inUse = new Set();
  const clients = [];
  for (const list of ctx.ifs.values()) for (const ifr of list.values()) {
    if (ifr.source === 'static') inUse.add(ifr.ip);
    if (ifr.vip) inUse.add(ifr.vip);
    if (ifr.cfg.dhcp && ifr.up && ifr.domainRef) clients.push(ifr);
  }
  const servers = new Map();
  const relays = new Map();
  const reservedIn = new Map();
  const takenIn = new Map();
  ctx.dhcpServers = servers;

  const findRelay = (domain) => {
    if (relays.has(domain.id)) return relays.get(domain.id);
    let found = null;
    for (const m of domain.members) {
      const relay = ctx.ifs.get(m.dev).get(m.ifId);
      const helper = relay?.cfg.helper;
      if (!isValidIp(helper) || !relay.ip || !devs.get(m.dev).caps.has('l3')) continue;
      const who = devs.get(m.dev).name;
      const trip = walk(ctx, { dev: m.dev, dst: helper, src: relay.ip, proto: 'udp', port: 67 });
      let problem = null;
      if (!trip.ok) problem = `${who} relays DHCP to ${helper}, but cannot reach it. ${trip.explain()}`;
      else {
        const server = devs.get(trip.dev);
        const pool = server && poolFor(server, relay.ip);
        if (!server?.cfg.dhcp?.enabled) problem = `${who} relays DHCP to ${helper}, but ${nameOf(ctx, trip.dev)} is not running a DHCP server.`;
        else if (!pool) problem = `${who} relays DHCP to ${server.name}, but ${server.name} has no pool for the ${networkOf(relay.ip, relay.prefix)}/${relay.prefix} network.`;
        else {
          const back = walk(ctx, { dev: trip.dev, dst: relay.ip, src: helper, proto: 'udp', port: 67, reply: true });
          if (!back.ok || back.dev !== m.dev) problem = `The DHCP offer from ${server.name} cannot get back to ${who}. ${back.explain()}`;
          else { found = { d: server, pool }; break; }
        }
      }
      found ??= { problem };
    }
    relays.set(domain.id, found);
    return found;
  };
  const poolState = (server, pool) => {
    const key = `${server.id}/${pool.id}`;
    if (!takenIn.has(key)) {
      takenIn.set(key, new Set());
      reservedIn.set(key, new Set(pool.reservations.map((r) => r.ip)));
    }
    return { taken: takenIn.get(key), reserved: reservedIn.get(key) };
  };

  clients.sort((x, y) => byText(x.dev, y.dev) || byText(x.ifId, y.ifId));
  const ispUsed = new Map();
  for (const ifr of clients) {
    const key = leaseKey(ifr.dev, ifr.ifId);
    const client = devs.get(ifr.dev);
    const domain = ifr.domainRef;
    if (!servers.has(domain.id)) servers.set(domain.id, directServers(ctx, domain));
    const near = servers.get(domain.id).filter((s) => s.d.id !== ifr.dev)
      .map((s) => ({ ...s, far: ctx.l2.path(ifr, s.ifr).devs.length })).sort((x, y) => x.far - y.far || byText(x.d.id, y.d.id))[0];
    const source = near ?? findRelay(domain);
    const fail = (code, message, where = {}) => {
      const old = keep?.get(key);
      if (code === 'apipa' && old && !inUse.has(old.ip)) leases.set(key, old);
      else failures.set(key, { code, message, where });
    };
    if (!source || source.problem) {
      const off = domain.members.map((m) => devs.get(m.dev)).find((d) => d.cfg.dhcp && !d.cfg.dhcp.enabled && d.cfg.dhcp.pools.length);
      const lost = domain.members.map((m) => devs.get(m.dev)).find((d) => d.cfg.dhcp?.enabled && d.cfg.dhcp.pools.length && d.id !== ifr.dev);
      fail('apipa', source?.problem ?? (off ? `${off.name} is on its network, but its DHCP server is turned off.`
        : lost ? `${lost.name} runs a DHCP server, but none of its pools match its own address on this network.`
          : 'No DHCP server answers on its network, and no router there relays requests to one.'));
      continue;
    }
    if (!source.pool) {
      const { isp } = source.d.cfg;
      if (ispUsed.has(source.d.id)) { fail('dhcp-exhausted', `${source.d.name} gives out one address only, and ${nameOf(ctx, ispUsed.get(source.d.id))} has it.`); continue; }
      ispUsed.set(source.d.id, ifr.dev);
      leases.set(key, { ip: isp.clientIp, prefix: source.ifr.prefix, gateway: source.ifr.ip, dns: ISP_DNS, serverId: source.d.id, poolId: 'isp', leaseHours: 24 });
      continue;
    }
    const { pool } = source;
    const { taken, reserved } = poolState(source.d, pool);
    const grant = (ip) => {
      taken.add(ip);
      leases.set(key, { ip, prefix: pool.prefix, gateway: pool.gateway, dns: pool.dns, serverId: source.d.id, poolId: pool.id, leaseHours: pool.leaseHours });
    };
    const booked = pool.reservations.find((r) => r.deviceId === client.id && isValidIp(r.ip) && !inUse.has(r.ip) && !taken.has(r.ip));
    if (booked) { grant(booked.ip); continue; }
    const [from, to] = [parseIp(pool.start), parseIp(pool.end)];
    let given = null;
    if (from !== null && to !== null) for (let n = from; n <= to && given === null; n += 1) {
      const ip = formatIp(n);
      if (!inUse.has(ip) && !taken.has(ip) && !reserved.has(ip)) given = ip;
    }
    if (given) grant(given);
    else fail('dhcp-exhausted', `The DHCP pool ${pool.start} to ${pool.end} on ${source.d.name} has no free addresses.`);
  }
  return { leases, failures };
}

const sameLeases = (a, b) => a.size === b.size && [...a].every(([key, x]) => {
  const y = b.get(key);
  return y && y.ip === x.ip && y.prefix === x.prefix && y.gateway === x.gateway && y.serverId === x.serverId && y.poolId === x.poolId;
});

/** Fills ctx with interfaces, leases, routes and tunnels, repeating until addresses settle. */
export function solveL3(ctx, keep = null) {
  const { devs } = ctx.prep;
  ctx.isps = [...devs.values()].filter((d) => d.caps.has('isp')).map((d) => ({ id: d.id, subnets: Object.values(d.cfg.l3).filter((i) => i && isValidIp(i.ip)) }));
  let leases = new Map();
  ctx.leaseFailures = new Map();
  for (let round = 0; round <= MAX_ROUNDS; round += 1) {
    buildInterfaces(ctx, leases);
    buildHosts(ctx, leases);
    ctx.tunnelPeers = new Map();
    ctx.tunnelState = new Map();
    const install = (extra) => { ctx.tables = new Map([...devs.values()].map((d) => [d.id, installRoutes([...ctx.localRoutes.get(d.id), ...(extra?.get(d.id) ?? [])])])); };
    const local = () => { ctx.localRoutes = new Map([...devs.values()].map((d) => [d.id, localRoutes(ctx, d, leases)])); };
    local();
    install();
    if ([...devs.values()].some((d) => d.cfg.tunnels?.length)) {
      solveTunnels(ctx);
      local();
    }
    install(solveOspf(ctx, ctx.localRoutes));
    ctx.leases = leases;
    if (round === MAX_ROUNDS) break;
    const next = solveDhcp(ctx, keep);
    ctx.leaseFailures = next.failures;
    if (sameLeases(leases, next.leases)) break;
    leases = next.leases;
  }
}

export function l3Issues(ctx, issues) {
  const { devs } = ctx.prep;
  const poolGateways = new Set();
  for (const [key, failure] of ctx.leaseFailures) {
    const [dev] = key.split(':');
    const d = devs.get(dev);
    if (failure.code === 'dhcp-exhausted') issues.push(makeIssue('dhcp-exhausted', `${d.name} got no address. ${failure.message}`, { deviceId: dev }));
    else if (d.kind === 'endpoint' || d.kind === 'server') issues.push(makeIssue('apipa', `${d.name} gave itself a 169.254 address. ${failure.message}`, { deviceId: dev }));
  }
  for (const domain of ctx.l2.domains) {
    const servers = [...new Set(directServers(ctx, domain).map((s) => s.d))];
    if (servers.length > 1) issues.push(makeIssue('rogue-dhcp', `${servers.map((d) => d.name).join(' and ')} both give out addresses on the same network. Clients take whichever answers first, so some get the wrong settings.`, { deviceId: servers[0].id }));

    const members = domain.members.filter((m) => {
      const d = devs.get(m.dev);
      return !d.caps.has('isp') && !(d.caps.has('l2') && !d.caps.has('l3'));
    });
    if (members.length) {
      const bigEnd = members.reduce((x, y) => (devs.get(y.dev).cfg.mtu > devs.get(x.dev).cfg.mtu ? y : x));
      const top = devs.get(bigEnd.dev);
      const small = members.map((m) => m.dev).concat([...domain.bridges]).map((id) => devs.get(id)).find((d) => d.cfg.mtu < top.cfg.mtu);
      if (small) issues.push(makeIssue('mtu-mismatch', `${top.name} sends frames of up to ${top.cfg.mtu} bytes, but ${small.name} on the same network only takes ${small.cfg.mtu}. Large frames are dropped.`, { deviceId: small.id }));
    }
  }
  for (const table of ctx.byIp.values()) for (const [ip, list] of table) {
    const owners = [...new Set(list.map((i) => i.dev))];
    if (owners.length > 1) issues.push(makeIssue('ip-conflict', `${owners.map((id) => devs.get(id).name).join(' and ')} both use ${ip}.`, { deviceId: owners[1] }));
  }
  for (const d of devs.values()) {
    const ifs = [...ctx.ifs.get(d.id).values()].filter((i) => i.up && i.ip && i.source !== 'apipa');
    if (d.caps.has('l3')) {
      for (let i = 0; i < ifs.length; i += 1) for (let j = i + 1; j < ifs.length; j += 1) {
        const [x, y] = [ifs[i], ifs[j]];
        if (subnetsOverlap(x.ip, x.prefix, y.ip, y.prefix)) issues.push(makeIssue('subnet-overlap', `${d.name} has ${x.ip}/${x.prefix} on ${x.ifId} and ${y.ip}/${y.prefix} on ${y.ifId}. The ranges overlap, so it cannot tell them apart.`, { deviceId: d.id }));
      }
    } else if (!d.caps.has('isp')) {
      const { gateway, gatewayFrom, source } = ctx.hosts.get(d.id);
      if (gateway && ifs.length && !ifs.some((i) => inSubnet(gateway, i.ip, i.prefix))) {
        const key = `${gatewayFrom}|${gateway}`;
        if (source === 'dhcp') {
          if (!poolGateways.has(key)) issues.push(makeIssue('gateway-outside-subnet', `The DHCP pool on ${nameOf(ctx, gatewayFrom)} hands out the gateway ${gateway}, which is not in the clients' subnet ${networkOf(ifs[0].ip, ifs[0].prefix)}/${ifs[0].prefix}.`, { deviceId: gatewayFrom }));
          poolGateways.add(key);
        } else issues.push(makeIssue('gateway-outside-subnet', `${d.name} has the address ${ifs[0].ip}/${ifs[0].prefix}, but its default gateway ${gateway} is not in that subnet.`, { deviceId: d.id }));
      }
    }
  }
  for (const t of ctx.tunnelState.values()) if (!t.up) issues.push(makeIssue('tunnel-mismatch', `VPN tunnel ${t.id} on ${t.name} is down. ${t.reason}`, { deviceId: t.dev }));
}
