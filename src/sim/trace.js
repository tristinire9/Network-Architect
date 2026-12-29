/** Packet walking: follows one packet hop by hop, then its reply. */
import { isPrivate, isValidIp, inSubnet, maskBits, parseCidr, parseIp } from './ip.js';
import { explainGap } from './l2.js';
import { INTERNET_HOSTS, INTERNET_NAMES, SERVICES } from './vocab.js';

/** Pseudo device for the public internet. Not a key of analysis.devices. */
export const INTERNET = 'internet';
const INTERNET_CLIENT_IP = '198.51.100.80';
const TTL = 32;
const contexts = new WeakMap();

/** Ties the solver's internal state to the plain analysis object handed out. */
export const bindContext = (analysis, ctx) => contexts.set(analysis, ctx);
export function contextOf(analysis) {
  const ctx = contexts.get(analysis);
  if (!ctx) throw new Error('This analysis was not made by analyze().');
  return ctx;
}

export const nameOf = (ctx, id) => (id === INTERNET ? 'the internet' : ctx.prep.devs.get(id)?.name ?? id);
const isLinkLocal = (ip) => inSubnet(ip, '169.254.0.0', 16);
export const isTunnelIf = (ifId) => /^tun\d$/.test(ifId);

/** Services a device answers, as SERVICES names. ICMP is always answered. */
export function servicesOf(d) {
  const { cfg } = d;
  const out = new Set(['icmp', ...(cfg.services ?? []).filter((s) => Object.hasOwn(SERVICES, s))]);
  if (cfg.dhcp?.enabled) out.add('dhcp');
  if (cfg.dns?.enabled) out.add('dns');
  if (cfg.radiusServer?.enabled) out.add('radius');
  if (cfg.mgmt) {
    for (const name of ['ssh', 'telnet', 'http', 'https']) if (cfg.mgmt[name]) out.add(name);
    if (cfg.mgmt.snmp !== 'off') out.add('snmp');
  }
  return out;
}

function answers(ctx, dev, dstIp, proto, port) {
  if (proto === 'icmp') return true;
  const names = dev === INTERNET ? internetServices(ctx, dstIp) : servicesOf(ctx.prep.devs.get(dev));
  for (const name of names) if (SERVICES[name]?.proto === proto && SERVICES[name].port === port) return true;
  return false;
}

/** Services of a public address, or null when nobody has it. Sites may add names with addresses of their own. */
function internetServices(ctx, ip) {
  if (Object.hasOwn(INTERNET_HOSTS, ip)) return INTERNET_HOSTS[ip];
  return Object.values(ctx.site.publicDns ?? {}).includes(ip) ? ['icmp', 'http', 'https'] : null;
}

/** Longest prefix match. The table is sorted by prefix length; equal routes share load by flow number. */
export function lookupRoute(table, ip, flow = 0) {
  const value = parseIp(ip);
  const first = table.findIndex((r) => ((value & r.mask) >>> 0) === r.net);
  if (first < 0) return null;
  let end = first + 1;
  while (end < table.length && table[end].net === table[first].net && table[end].prefix === table[first].prefix) end += 1;
  return table[first + (flow % (end - first))];
}

function compiledRules(ctx, d) {
  if (!ctx.rules.has(d.id)) {
    const side = (text) => {
      const cidr = text === 'any' ? null : parseCidr(text);
      return cidr && { net: parseIp(cidr.network), mask: maskBits(cidr.prefix) };
    };
    ctx.rules.set(d.id, d.cfg.rules.map((rule, i) => ({
      rule, index: i + 1, src: side(rule.src), dst: side(rule.dst), svc: rule.service === 'any' ? null : SERVICES[rule.service],
      broken: [rule.src, rule.dst].some((t) => t !== 'any' && !parseCidr(t)) || (rule.service !== 'any' && !SERVICES[rule.service]),
    })));
  }
  return ctx.rules.get(d.id);
}

/** First matching rule decides. @returns {{allow:boolean, index:number|null}} index null = default action */
function checkRules(ctx, d, packet) {
  const src = parseIp(packet.src);
  const dst = parseIp(packet.dst);
  const inside = (side, value) => !side || ((value & side.mask) >>> 0) === side.net;
  for (const r of compiledRules(ctx, d)) {
    if (r.broken) continue;
    if (r.rule.from !== 'any' && r.rule.from !== packet.from) continue;
    if (r.rule.to !== 'any' && r.rule.to !== packet.to) continue;
    if (!inside(r.src, src) || !inside(r.dst, dst)) continue;
    if (r.svc && (r.svc.proto !== packet.proto || r.svc.port !== packet.port)) continue;
    return { allow: r.rule.action === 'allow', index: r.index };
  }
  return { allow: d.cfg.defaultAction === 'allow', index: null };
}

const serviceLabel = (proto, port) => {
  if (proto === 'icmp') return 'ping (ICMP)';
  const name = Object.keys(SERVICES).find((k) => SERVICES[k].proto === proto && SERVICES[k].port === port);
  return name ? `${name.toUpperCase()} (${proto.toUpperCase()} ${port})` : `${proto.toUpperCase()} port ${port}`;
};

/** The interface of a device that owns an address, counting a virtual IP it is currently answering for. */
function ownInterface(ctx, dev, ip) {
  for (const ifr of ctx.ifs.get(dev)?.values() ?? []) if (ifr.up && (ifr.ip === ip || (ifr.vrrpMaster && ifr.vip === ip))) return ifr;
  return null;
}

/** Who answers ARP for `ip` on the network of `ifr`. */
export function resolveArp(ctx, ifr, ip) {
  const vip = ctx.vips.get(ifr.domain)?.get(ip);
  if (vip) return vip.dev === ifr.dev ? { target: null, conflict: false } : { target: vip, conflict: false };
  const owners = (ctx.byIp.get(ifr.domain)?.get(ip) ?? []).filter((o) => o.dev !== ifr.dev);
  return { target: owners[0] ?? null, conflict: owners.length > 1, owners };
}

function explainNoArp(ctx, ifr, ip) {
  let owner = null;
  for (const list of ctx.ifs.values()) for (const other of list.values()) if (other.ip === ip && other.dev !== ifr.dev && (!owner || (other.up && !owner.up))) owner = other;
  if (!owner) return `no device on this network has the address ${ip}`;
  const name = nameOf(ctx, owner.dev);
  if (!owner.up) return `${name} has the address ${ip}, but its interface ${owner.ifId} is down`;
  const gap = explainGap(ctx.prep, ctx.l2, ifr, owner.dev);
  return gap ? `${name} has the address ${ip}, but ${gap}` : `${name} has the address ${ip}, but on a different network segment`;
}

/** Why a device cannot send anything at all, or null. */
export function deviceProblem(ctx, id) {
  const d = ctx.prep.devs.get(id);
  const no = (reason, message, portId) => ({ reason, message, failAt: portId ? { deviceId: id, portId } : { deviceId: id } });
  const power = ctx.phys.power.get(id);
  if (!power.powered) {
    const why = { 'poe-missing': 'It needs power over its network cable (PoE), and nothing supplies it', 'poe-exceeded': 'The switch has no PoE power left for it', 'poe-standard': 'The PoE standard on its cable is too low' }[power.reason];
    return no('no-power', `${d.name} has no power.${why ? ` ${why}.` : ''}`);
  }
  const all = [...ctx.ifs.get(id).values()].filter((i) => i.ifId !== 'lo0' && !isTunnelIf(i.ifId));
  const up = all.filter((i) => i.up);
  if (up.length === 0) {
    const w = ctx.wifi[id];
    if (w?.active && w.associated) return no('no-ip', `${d.name} has joined Wi-Fi, but wlan0 has no IP settings.`);
    if (w && w.active && (w.reason !== 'no-ssid' || d.cfg.wifi.ssid || d.ports.length === 0)) return no('wifi-not-associated', w.message);
    // Kit with both a port and a radio: do not suggest that a cable is the only way.
    if (w?.active && !d.ports.some((p) => ctx.chainAt.has(`${id}:${p.id}`))) return no('wifi-not-associated', `${d.name} is not connected. It has not joined a Wi-Fi network, and no cable is plugged in.`);
    for (const port of d.ports) {
      const s = ctx.chainAt.get(`${id}:${port.id}`);
      if (s && !s.up) return no('link-down', `${d.name} has no link. ${s.message}`, port.id);
      if (!s && d.ports.length === 1) return no('link-down', `${d.name} has no cable in port ${port.id}.`, port.id);
    }
    if (all.length === 0) return no('no-ip', `${d.name} has no IP interface set up.`);
    const lit = d.ports.find((p) => ctx.chainAt.get(`${id}:${p.id}`)?.up && d.cfg.ports[p.id]?.mode === 'routed');
    if (lit && d.caps.has('host')) return no('no-ip', `${d.name} is cabled on port ${lit.id}, but that port has no IP settings.`, lit.id);
    if (d.caps.has('host')) return no('link-down', `${d.name} has no network cable plugged in.`, d.ports[0]?.id);
    return no('link-down', `${d.name} has no working network connection.`, d.ports[0]?.id);
  }
  if (up.every((i) => i.domainRef?.storm)) return no('storm', `${d.name} is on a network flooded by a switching loop.`);
  const addressed = up.filter((i) => i.ip && i.source !== 'apipa');
  if (addressed.length === 0) {
    const failed = up.map((i) => ctx.leaseFailures.get(`${id}:${i.ifId}`)).find(Boolean);
    if (failed) return no('no-ip', `${d.name} has no usable IP address. ${failed.message}`);
    return no('no-ip', `${d.name} has no IP address.`);
  }
  for (const i of addressed) {
    const twins = (ctx.byIp.get(i.domain)?.get(i.ip) ?? []).filter((o) => o.dev !== id);
    if (twins.length && addressed.length === 1) return no('ip-conflict', `${d.name} and ${nameOf(ctx, twins[0].dev)} both use ${i.ip}.`);
  }
  return null;
}

/**
 * Sends one packet and follows it until it is delivered or lost.
 * `session` remembers address translation and the devices passed, so the reply can be matched to it.
 */
export function walk(ctx, { dev, dst, src = null, proto = 'icmp', port = null, flow = 0, reply = false, session = { snat: [], dnat: [], devs: new Set() } }) {
  const { devs } = ctx.prep;
  const out = {
    ok: false, reason: 'ok', explain: () => '', failAt: null, dev, src, dst, port, session, hops: [], path: dev === INTERNET ? [] : [dev], steps: [], forwarders: [], tunnels: [], vpnEnds: [],
    natted: false, viaTunnel: false, rtt: 0,
  };
  let at = dev;
  let inIf = null;
  let ttl = TTL;
  let hop = null;
  const fail = (reason, explain, portId) => {
    if (hop) out.hops.push(hop);
    return Object.assign(out, { ok: false, reason, explain, failAt: at === INTERNET ? null : portId ? { deviceId: at, portId } : { deviceId: at }, dev: at });
  };
  const deliver = () => {
    if (hop) out.hops.push(hop);
    return Object.assign(out, { ok: true, dev: at, inIf });
  };

  for (;;) {
    const origin = inIf === null;
    if (at === INTERNET) {
      hop = { deviceId: INTERNET, ifIn: null, ifOut: null, ip: origin ? out.src : out.dst };
      const target = out.dst;
      if (isPrivate(target) || isLinkLocal(target)) return privateLost();
      const isp = ctx.isps.find((i) => i.subnets.some((s) => inSubnet(target, s.ip, s.prefix)));
      if (isp) {
        if (!ctx.phys.power.get(isp.id).powered) return fail('no-route', () => `${nameOf(ctx, isp.id)} is down.`);
        out.hops.push(hop);
        hop = null;
        out.rtt += 10;
        at = isp.id;
        out.path.push(at);
        inIf = INTERNET;
        continue;
      }
      if (internetServices(ctx, target)) return deliver();
      return fail('no-route', () => `Nothing on the internet answers at ${target}.`);
    }

    const d = devs.get(at);
    hop = { deviceId: at, ifIn: origin || inIf === INTERNET ? null : inIf, ifOut: null, ip: ctx.ifs.get(at).get(inIf)?.ip ?? null };
    if (d.caps.has('isp') && !origin && inIf !== INTERNET && (isPrivate(out.src) || isLinkLocal(out.src))) {
      const srcIp = out.src;
      return fail('private-source', () => {
        const edge = [...out.hops].reverse().map((h) => devs.get(h.deviceId)).find((r) => r?.caps.has('nat'));
        const fix = edge ? ` Turn on NAT on ${edge.name} and list its internet port as an outside interface.` : ' A router with NAT has to translate it.';
        return `The private address ${srcIp} reached the internet provider untranslated and was dropped.${fix}`;
      });
    }

    const own = ownInterface(ctx, at, out.dst);
    if (own) {
      if (reply) {
        const entry = session.snat.find((s) => s.dev === at && s.outsideIp === out.dst);
        if (!entry) return deliver();
        out.dst = entry.insideIp;
      } else {
        const nat = d.cfg.nat;
        const forward = !origin && nat?.enabled && nat.outside.includes(inIf) && own.ip === out.dst && proto !== 'icmp'
          ? nat.portForwards.find((f) => f.proto === proto && f.outsidePort === out.port && isValidIp(f.insideIp)) : null;
        if (!forward) return deliver();
        session.dnat.push({ dev: at, publicIp: out.dst, insideIp: forward.insideIp });
        out.dst = forward.insideIp;
        out.port = forward.insidePort;
        out.natted = true;
      }
      if (ownInterface(ctx, at, out.dst)) return deliver();
    }

    if (!origin) {
      if (!d.caps.has('l3') && !d.caps.has('isp')) return fail('no-route', () => `${d.name} received traffic for ${out.dst}, but it is not a router and does not pass it on.`);
      ttl -= 1;
      if (ttl <= 0) return fail('ttl-expired', () => `Traffic for ${out.dst} goes round in circles between ${[...new Set(out.hops.slice(-4).map((h) => nameOf(ctx, h.deviceId)))].join(' and ')} until it is dropped. Their routes point at each other.`);
      out.forwarders.push(at);
      if (!reply) session.devs.add(at);
    }

    const route = lookupRoute(ctx.tables.get(at) ?? [], out.dst, flow);
    if (!route && d.caps.has('isp')) {
      if (isPrivate(out.dst) || isLinkLocal(out.dst)) return privateLost();
      out.hops.push(hop);
      hop = null;
      out.rtt += 10;
      at = INTERNET;
      inIf = INTERNET;
      continue;
    }
    if (!route) return noRoute(d);
    const outIf = ctx.ifs.get(at).get(route.ifId);
    hop.ifOut = route.ifId;
    const tunnel = isTunnelIf(route.ifId);
    if (origin) {
      out.src ??= outIf.ip;
      hop.ip = outIf.ip;
    }

    if (!origin && !reply && d.caps.has('rules')) {
      const verdict = checkRules(ctx, d, { from: inIf, to: route.ifId, src: out.src, dst: out.dst, proto, port: out.port });
      if (!verdict.allow) {
        const [enter, leave] = [inIf, route.ifId];
        return fail('blocked', () => `${d.name} blocks ${serviceLabel(proto, out.port)} going from ${enter} to ${leave}: ${verdict.index ? `rule ${verdict.index} denies it` : 'no rule allows it, and the default action is deny'}.`);
      }
    }

    const nat = d.cfg.nat;
    if (reply) {
      const entry = session.dnat.find((s) => s.dev === at && s.insideIp === out.src);
      if (entry) out.src = entry.publicIp;
      else if (!origin && !tunnel && !session.devs.has(at) && nat?.enabled && nat.outside.includes(route.ifId) && !nat.outside.includes(inIf)) {
        return fail('no-return', () => `the reply leaves through ${d.name}, which never saw the request and changes its address`);
      }
    } else if (!origin && !tunnel && nat?.enabled && nat.outside.includes(route.ifId) && !nat.outside.includes(inIf)) {
      session.snat.push({ dev: at, outsideIp: outIf.ip, insideIp: out.src });
      out.src = outIf.ip;
      out.natted = true;
    }

    if (tunnel) {
      const peer = ctx.tunnelPeers.get(`${at}:${route.ifId}`);
      if (!peer) return fail('tunnel-down', () => `The VPN tunnel ${route.ifId} on ${d.name} is down.`);
      out.hops.push(hop);
      hop = null;
      out.viaTunnel = true;
      out.tunnels.push(`${at}:${route.ifId}`, `${peer.dev}:${peer.ifId}`);
      out.vpnEnds.push(at, peer.dev);
      out.steps.push(...peer.under.steps);
      out.path.push(...peer.under.path.slice(1));
      out.rtt += peer.under.rtt + 1;
      at = peer.dev;
      inIf = peer.ifId;
      continue;
    }

    const next = route.via ?? out.dst;
    const port1 = ctx.l2.nodeOf(at, route.ifId)?.info.port;
    if (outIf.domainRef?.storm) return fail('storm', () => `The network on ${d.name} ${route.ifId} is flooded by a switching loop, so nothing gets through.`, port1);
    const { target, conflict, owners } = resolveArp(ctx, outIf, next);
    if (!target) {
      const direct = next === out.dst;
      const gateway = origin && !direct && !d.caps.has('l3');
      return fail('arp-fail', () => `${d.name} gets no answer from ${gateway ? `its default gateway ${next}` : direct ? next : `the next hop ${next}`}: ${explainNoArp(ctx, outIf, next)}.`, port1);
    }
    if (conflict) return fail('ip-conflict', () => `${owners.map((o) => nameOf(ctx, o.dev)).join(' and ')} both use ${next}, so replies come from the wrong one.`, port1);
    const lane = ctx.l2.path(outIf, target);
    const radios = lane.steps.filter((s) => s.radio);
    if (radios.length === 2) {
      const [x, y] = radios.map((s) => ctx.wifi[s.radio]);
      if (x.apId === y.apId && x.ssidId === y.ssidId && x.isolation) return fail('blocked', () => `Client isolation on ${x.ssid} stops Wi-Fi clients talking to each other.`);
    }
    out.steps.push(...lane.steps);
    out.path.push(...lane.devs.slice(1));
    out.rtt += lane.steps.length * 0.2 + radios.length * 2;
    out.hops.push(hop);
    hop = null;
    at = target.dev;
    inIf = target.ifId;
  }

  /** A failed result when this device would have used a VPN tunnel that is down, else null. */
  function deadTunnel(d) {
    const ip = out.dst;
    const lost = (d.cfg.routes ?? []).find((r) => isTunnelIf(r.via) && inSubnet(ip, r.dst, r.prefix) && r.prefix > 0 && !ctx.tunnelPeers.has(`${d.id}:${r.via}`));
    return lost ? fail('tunnel-down', () => `The route to ${ip} uses VPN tunnel ${lost.via} on ${d.name}, which is down. ${ctx.tunnelState.get(`${d.id}:${lost.via}`)?.reason ?? ''}`.trim()) : null;
  }

  /** A private address that got as far as the internet: often a tunnel that should have carried it is down. */
  function privateLost() {
    const ip = out.dst;
    for (const h of out.hops) {
      const passed = devs.get(h.deviceId);
      const dead = passed && deadTunnel(passed);
      if (dead) return dead;
    }
    return fail('no-route', () => `${ip} is a private address, so the internet has no route to it.`);
  }

  function noRoute(d) {
    const ip = out.dst;
    const dead = deadTunnel(d);
    if (dead) return dead;
    if (d.caps.has('l3') || d.caps.has('isp')) return fail('no-route', () => `${d.name} has no route to ${ip}.`);
    const { gateway, gatewayFrom } = ctx.hosts.get(d.id);
    if (!gateway) return fail('no-gateway', () => `${d.name} has no default gateway, so it can only talk to its own subnet.${gatewayFrom ? ` The DHCP pool on ${nameOf(ctx, gatewayFrom)} does not give one out.` : ''}`);
    return fail('no-gateway', () => {
      const mine = [...ctx.ifs.get(d.id).values()].find((i) => i.up && i.ip);
      return `${d.name} has the default gateway ${gateway}, which is outside its own subnet${mine ? ` (${mine.ip}/${mine.prefix})` : ''}, so it cannot use it.`;
    });
  }
}

/** Line rate of one layer 2 step, and which shared medium it uses. */
export function stepSegment(ctx, step) {
  if (step.radio) {
    const w = ctx.wifi[step.radio];
    return { linkIds: [], fromDev: step.fromDev, mbps: w.mbps, member: w.mbps, radio: `${w.apId}|${w.band}`, client: step.radio };
  }
  if (!step.edge) return null;
  const { edge } = step;
  let cap = Infinity;
  for (const end of [edge.a.dev, edge.b.dev]) cap = Math.min(cap, ctx.prep.devs.get(end).cfg.isp?.mbps ?? Infinity);
  return { linkIds: edge.linkIds ??= edge.states.flatMap((s) => s.chain.links.map((l) => l.id)), fromDev: step.fromDev, mbps: Math.min(edge.mbps, cap), member: Math.min(edge.memberMbps, cap) };
}

/** One request and its reply. */
function roundTrip(ctx, fromId, ip, targetId, svc, flow, src = null) {
  const session = { snat: [], dnat: [], devs: new Set() };
  const request = walk(ctx, { dev: fromId, dst: ip, src: fromId === INTERNET ? INTERNET_CLIENT_IP : src, proto: svc.proto, port: svc.port, flow, session });
  if (!request.ok) return request;
  request.src ??= request.dst; // sent to itself
  const lost = (reason, explain) => Object.assign(request, { ok: false, reason, explain, failAt: request.dev === INTERNET ? null : { deviceId: request.dev } });
  if (targetId && request.dev !== targetId) return lost('no-route', () => `Traffic for ${nameOf(ctx, targetId)} (${ip}) ends up at ${nameOf(ctx, request.dev)} instead, because ${ip} is used in two places.`);
  if (!answers(ctx, request.dev, request.dst, svc.proto, request.port)) {
    return lost('service-closed', () => `${request.dev === INTERNET ? ip : nameOf(ctx, request.dev)} can be reached, but nothing there answers ${serviceLabel(svc.proto, request.port)}.`);
  }
  const back = walk(ctx, { dev: request.dev, dst: request.src, src: request.dst, proto: svc.proto, port: svc.port, flow, reply: true, session });
  const home = back.ok && back.dev === fromId;
  if (!home) {
    const why = back.ok ? `it goes to ${nameOf(ctx, back.dev)} instead` : null;
    Object.assign(request, { ok: false, reason: 'no-return', explain: () => `The request arrives at ${nameOf(ctx, request.dev)}, but the reply is lost: ${why ?? (back.explain() || 'there is no way back.')}`, failAt: back.failAt ?? request.failAt });
  }
  request.rtt += back.rtt;
  return request;
}

/** Addresses of a device worth trying, best first: same subnet as the sender, then the rest. */
function addressesOf(ctx, targetId, fromId) {
  const list = [...ctx.ifs.get(targetId).values()].filter((i) => i.up && i.ip && i.source !== 'apipa');
  const near = new Set([...(ctx.ifs.get(fromId)?.values() ?? [])].filter((i) => i.up).map((i) => i.domain));
  return list.sort((x, y) => near.has(y.domain) - near.has(x.domain)).map((i) => i.ip);
}

/** DNS lookup as the client would do it. @returns {{ip:string|null, serverIp:string|null, serverId:string|null, reason:string, explain:()=>string}} */
export function resolveName(ctx, fromId, rawName) {
  const name = String(rawName).trim().toLowerCase().replace(/\.$/, '');
  const found = (ip, extra = {}) => ({ ip, reason: 'ok', explain: () => '', serverIp: null, serverId: null, ...extra });
  const publicIp = publicName(ctx, name);
  const unknown = (extra = {}) => ({ ip: null, reason: 'unknown-host', explain: () => `No DNS server knows the name ${name}.`, serverIp: null, serverId: null, ...extra });
  if (fromId === INTERNET) return publicIp ? found(publicIp) : unknown();
  const servers = ctx.hosts.get(fromId)?.dns ?? [];
  const who = nameOf(ctx, fromId);
  if (servers.length === 0) return { ip: null, reason: 'dns-fail', explain: () => `${who} has no DNS server set, so it cannot look up ${name}.`, serverIp: null, serverId: null };
  let last = null;
  for (const serverIp of servers) {
    const trip = roundTrip(ctx, fromId, serverIp, null, SERVICES.dns, 0);
    if (!trip.ok) { last ??= { serverIp, trip }; continue; }
    const answer = askServer(ctx, trip.dev, name, 0);
    const extra = { serverIp, serverId: trip.dev };
    if (answer.broken) { last ??= { serverIp, broken: answer.broken }; continue; }
    if (answer.ip) return found(answer.ip, extra);
    return unknown({ ...extra, explain: () => `${nameOf(ctx, trip.dev) === 'the internet' ? serverIp : nameOf(ctx, trip.dev)} answers DNS, but has no address for ${name}.` });
  }
  return { ip: null, reason: 'dns-fail', serverIp: servers[0], serverId: null, explain: () => (last.broken ? `${who} cannot look up ${name}: ${last.broken()}` : `${who} cannot reach its DNS server ${last.serverIp}: ${last.trip.explain()}`) };
}

const publicName = (ctx, name) => {
  const table = { ...INTERNET_NAMES };
  for (const [key, ip] of Object.entries(ctx.site.publicDns ?? {})) table[key.toLowerCase()] = ip;
  return Object.hasOwn(table, name) ? table[name] : null;
};

function askServer(ctx, server, name, depth) {
  if (server === INTERNET) return { ip: publicName(ctx, name) };
  const { dns } = ctx.prep.devs.get(server).cfg;
  let wanted = name;
  for (let i = 0; i <= 5; i += 1) {
    const same = dns.records.filter((r) => String(r.name).trim().toLowerCase().replace(/\.$/, '') === wanted);
    const a = same.find((r) => r.type === 'A' && isValidIp(r.value));
    if (a) return { ip: a.value };
    const alias = same.find((r) => r.type === 'CNAME');
    if (!alias) break;
    if (i === 5) return { ip: null };
    wanted = String(alias.value).trim().toLowerCase().replace(/\.$/, '');
  }
  if (!dns.forwarder) return { ip: null };
  if (depth >= 5) return { ip: null, broken: () => 'its DNS servers forward to each other in a loop.' };
  const trip = roundTrip(ctx, server, dns.forwarder, null, SERVICES.dns, 0);
  if (!trip.ok) return { ip: null, broken: () => `${nameOf(ctx, server)} cannot reach its forwarder ${dns.forwarder}. ${trip.explain()}` };
  return trip.dev === server ? { ip: null } : askServer(ctx, trip.dev, wanted, depth + 1);
}

/** Trace without building the public object. Fields: ok, reason, explain, targetId, targetIp and the walk's own. */
export function rawTrace(ctx, fromId, target, service = 'icmp', flowIndex = 0) {
  const { devs } = ctx.prep;
  const none = (reason, message, failAt = null, targetId = null, targetIp = null) => ({
    ok: false, reason, explain: () => message, failAt, targetId, targetIp, hops: [], path: fromId === INTERNET || !devs.has(fromId) ? [] : [fromId], steps: [], forwarders: [], tunnels: [], vpnEnds: [], natted: false, viaTunnel: false, rtt: 0,
  });
  const svc = SERVICES[service];
  if (!svc) return none('service-closed', `There is no service called ${service}.`);
  if (fromId !== INTERNET) {
    if (!devs.has(fromId)) return none('unknown-host', 'The sender is not installed.');
    const problem = deviceProblem(ctx, fromId);
    if (problem) return none(problem.reason, problem.message, problem.failAt);
  }
  if (target.startsWith('name:')) {
    const answer = resolveName(ctx, fromId, target.slice(5));
    if (!answer.ip) return none(answer.reason, answer.explain());
    return rawTrace(ctx, fromId, `ip:${answer.ip}`, service, flowIndex);
  }
  if (target === INTERNET) return rawTrace(ctx, fromId, service === 'icmp' || service === 'dns' ? 'ip:1.1.1.1' : `ip:${INTERNET_CLIENT_IP}`, service, flowIndex);
  if (target.startsWith('ip:')) {
    const ip = target.slice(3);
    if (!isValidIp(ip)) return none('unknown-host', `${ip} is not a valid address.`);
    const trip = roundTrip(ctx, fromId, ip, null, svc, flowIndex);
    return Object.assign(trip, { targetId: trip.reason === 'ok' || trip.reason === 'service-closed' || trip.reason === 'no-return' ? (trip.dev === INTERNET ? null : trip.dev) : null, targetIp: ip });
  }
  if (!devs.has(target)) return none('unknown-host', `${target} is not installed.`);
  const problem = deviceProblem(ctx, target);
  if (problem) return none(problem.reason, problem.message, problem.failAt, target);
  let worst = null;
  for (const ip of addressesOf(ctx, target, fromId)) {
    const trip = Object.assign(roundTrip(ctx, fromId, ip, target, svc, flowIndex), { targetId: target, targetIp: ip });
    if (trip.ok) return trip;
    if (!worst || (trip.reason === 'service-closed' && worst.reason !== 'service-closed')) worst = trip;
  }
  return worst ?? none('no-ip', `${devs.get(target).name} has no IP address.`, { deviceId: target }, target);
}

/** Best rate one flow can get on a traced path: a single flow uses one member of a link group. */
export function flowRate(ctx, raw) {
  let mbps = Infinity;
  for (const step of raw.steps) mbps = Math.min(mbps, stepSegment(ctx, step)?.member ?? Infinity);
  for (const id of raw.forwarders) mbps = Math.min(mbps, ctx.prep.devs.get(id).def.throughputMbps ?? Infinity);
  for (const id of raw.vpnEnds) mbps = Math.min(mbps, ctx.prep.devs.get(id).def.vpnMbps ?? Infinity);
  return Number.isFinite(mbps) ? mbps : 0;
}

export function pathMtu(ctx, raw) {
  const values = raw.path.map((id) => ctx.prep.devs.get(id)?.cfg.mtu ?? 1500);
  return values.length ? Math.min(...values) : 1500;
}

/** Follows traffic from a device (or 'internet') to a target and back. */
export function trace(analysis, fromId, target, { service = 'icmp', flowIndex = 0 } = {}) {
  const ctx = contextOf(analysis);
  const raw = rawTrace(ctx, fromId, String(target), service, flowIndex);
  return {
    ok: raw.ok, reason: raw.ok ? 'ok' : raw.reason, message: raw.ok ? 'Traffic gets there and back.' : raw.explain(), targetId: raw.targetId, targetIp: raw.targetIp,
    hops: raw.hops, path: raw.path, segments: raw.steps.map((s) => stepSegment(ctx, s)).filter(Boolean).map(({ linkIds, fromDev, mbps }) => ({ linkIds, fromDev, mbps })),
    failAt: raw.ok ? null : raw.failAt, mbps: raw.ok ? flowRate(ctx, raw) : 0, rttMs: Math.round(raw.rtt * 10) / 10, mtu: pathMtu(ctx, raw), natted: raw.natted, viaTunnel: raw.viaTunnel,
  };
}

