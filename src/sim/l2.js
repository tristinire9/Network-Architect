/** Layer 2: bridges, VLAN tags, link aggregation, spanning tree and broadcast domains. */
import { byText, makeIssue, portKey } from './physical.js';

/** Internal VLAN value for a frame without a tag. */
const UNTAGGED = 0;

const isUnmanaged = (d) => d.caps.has('unmanaged');
const isBridge = (d) => d.caps.has('l2') || d.caps.has('unmanaged') || d.caps.has('svi') || d.caps.has('wifi-ap');
/** Only managed switches keep a VLAN list. Access points and home routers pass any VLAN they are set up for. */
const hasVlanList = (d) => d.caps.has('l2') && d.kind === 'switch';
const speaksStp = (d) => d.caps.has('stp') && d.cfg.stp.mode !== 'off';

export function isBridgePort(d, portId) {
  return isBridge(d) && (isUnmanaged(d) || d.cfg.ports[portId]?.mode !== 'routed');
}

export function hasVlan(d, vlan) {
  return !hasVlanList(d) || d.cfg.vlans.some((v) => v.id === vlan);
}

const allows = (port, vlan) => port.allowedVlans === 'all' || (Array.isArray(port.allowedVlans) && port.allowedVlans.includes(vlan));

/** Tag put on a frame of `vlan` leaving by a port: 0 = untagged, null = not sent. */
export function egressTag(d, portId, vlan) {
  if (isUnmanaged(d)) return vlan;
  const port = d.cfg.ports[portId];
  if (port.mode === 'access') return vlan === port.accessVlan ? UNTAGGED : null;
  if (vlan === port.nativeVlan) return UNTAGGED;
  return allows(port, vlan) ? vlan : null;
}

/** VLAN a frame joins when it arrives with `tag`, or null when dropped. */
export function ingressVlan(d, portId, tag) {
  if (isUnmanaged(d)) return tag;
  const port = d.cfg.ports[portId];
  let vlan = null;
  if (port.mode === 'access') vlan = tag === UNTAGGED ? port.accessVlan : null;
  else if (tag === UNTAGGED) vlan = port.nativeVlan;
  else if (tag !== port.nativeVlan && allows(port, tag)) vlan = tag;
  return vlan !== null && hasVlan(d, vlan) ? vlan : null;
}

const stpCost = (mbps) => Math.max(1, Math.round(20_000_000 / Math.max(mbps, 1)));

/** Shuts guarded ports that would receive spanning tree messages from another switch. */
function applyBpduGuard(devs, states, issues) {
  const atDevice = new Map();
  const live = [...states.values()].filter((s) => s.up && isBridgePort(devs.get(s.chain.a.dev), s.chain.a.port) && isBridgePort(devs.get(s.chain.b.dev), s.chain.b.port));
  for (const s of live) for (const [near, far] of [[s.chain.a, s.chain.b], [s.chain.b, s.chain.a]]) {
    if (!atDevice.has(near.dev)) atDevice.set(near.dev, []);
    atDevice.get(near.dev).push({ s, near, far });
  }
  const shut = [];
  for (const s of live) for (const [near, far] of [[s.chain.a, s.chain.b], [s.chain.b, s.chain.a]]) {
    const d = devs.get(near.dev);
    if (!speaksStp(d) || !d.cfg.ports[near.port].bpduGuard) continue;
    const seen = new Set([far.dev]);
    const queue = [far.dev];
    let heard = speaksStp(devs.get(far.dev)) ? devs.get(far.dev) : null;
    const crossed = new Set([s]);
    while (queue.length && !heard) {
      const at = queue.shift();
      for (const { s: cable, far: next } of atDevice.get(at) ?? []) {
        if (crossed.has(cable)) continue;
        crossed.add(cable);
        if (speaksStp(devs.get(next.dev))) { heard = devs.get(next.dev); break; }
        // A loop among switches without spanning tree sends this switch's own messages back to it.
        if (seen.has(next.dev)) { heard = d; break; }
        seen.add(next.dev);
        queue.push(next.dev);
      }
    }
    if (heard) shut.push({ s, d, near, heard });
  }
  for (const { s, d, near, heard } of shut) {
    Object.assign(s, { up: false, reason: 'bpdu-guard', mbps: 0, message: `BPDU guard shut ${d.name} port ${near.port} because it heard spanning tree messages from ${heard === d ? 'this same switch, which means there is a loop' : heard.name}. The guard belongs on ports for end devices only.` });
    issues.push(makeIssue('link-down', s.message, { linkId: s.chain.id, deviceId: d.id, portId: near.port }));
  }
}

const vlanSignature = (port) => JSON.stringify([port.mode, port.accessVlan, port.nativeVlan, port.allowedVlans]);

/** Turns live chains into edges, bundling matching aggregated links. */
function buildEdges(devs, states, issues) {
  const edges = [];
  const groups = new Map();
  const lagSpread = new Map();
  const single = (s) => ({ id: s.chain.id, a: s.chain.a, b: s.chain.b, states: [s], mbps: s.mbps, memberMbps: s.mbps, blocked: false, bridged: false });
  const flagged = new Set();
  const mismatch = (s, why) => {
    const key = [s.chain.a.dev, s.chain.b.dev].sort(byText).join('|');
    if (flagged.has(key)) return;
    flagged.add(key);
    issues.push(makeIssue('lag-mismatch', why, { linkId: s.chain.id, deviceId: s.chain.a.dev, portId: s.chain.a.port }));
  };
  for (const s of states.values()) {
    if (!s.up) continue;
    const [first, second] = s.chain.a.dev <= s.chain.b.dev ? [s.chain.a, s.chain.b] : [s.chain.b, s.chain.a];
    const [d, e] = [devs.get(first.dev), devs.get(second.dev)];
    const [p, q] = [d.cfg.ports[first.port], e.cfg.ports[second.port]];
    const usable = d !== e && isBridgePort(d, first.port) && isBridgePort(e, second.port);
    const lagD = usable && d.caps.has('lag') ? p.lag : null;
    const lagE = usable && e.caps.has('lag') ? q.lag : null;
    if (lagD === null && lagE === null) { edges.push(single(s)); continue; }
    if (lagD === null || lagE === null) {
      mismatch(s, `${(lagD === null ? e : d).name} puts its link to ${(lagD === null ? d : e).name} in a link group, but the other end does not. Set the group on both ends.`);
      edges.push(single(s));
      continue;
    }
    if (p.lagMode !== q.lagMode) {
      mismatch(s, `The link group between ${d.name} and ${e.name} uses ${p.lagMode} at one end and ${q.lagMode} at the other. Use LACP on both.`);
      edges.push(single(s));
      continue;
    }
    const key = [d.id, lagD, e.id, lagE, s.mbps, vlanSignature(p), vlanSignature(q)].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
    for (const [end, other] of [[`${d.id}|${lagD}`, key], [`${e.id}|${lagE}`, key]]) {
      if (!lagSpread.has(end)) lagSpread.set(end, new Set());
      lagSpread.get(end).add(other);
      if (lagSpread.get(end).size > 1) mismatch(s, `Links in one link group between ${d.name} and ${e.name} do not match. Every member needs the same speed, the same VLAN settings and the same two switches.`);
    }
  }
  for (const members of groups.values()) {
    const edge = single(members[0]);
    edge.states = members;
    edge.mbps = members.reduce((sum, s) => sum + s.mbps, 0);
    edges.push(edge);
  }
  return edges.sort((x, y) => byText(x.id, y.id));
}

/** Blocks redundant links and finds loops that nothing can block. @returns {Set<string>} devices caught in a storm */
function solveStp(devs, bridges, edges, issues) {
  const parent = new Map(bridges.map((d) => [d.id, d.id]));
  const find = (id) => { let at = id; while (parent.get(at) !== at) { parent.set(at, parent.get(parent.get(at))); at = parent.get(at); } return at; };
  const bridged = edges.filter((e) => isBridgePort(devs.get(e.a.dev), e.a.port) && isBridgePort(devs.get(e.b.dev), e.b.port));
  const looped = new Map();
  const choices = [];
  for (const edge of bridged) {
    edge.bridged = true;
    if (speaksStp(devs.get(edge.a.dev)) || speaksStp(devs.get(edge.b.dev))) { choices.push(edge); continue; }
    const [x, y] = [find(edge.a.dev), find(edge.b.dev)];
    if (x === y) looped.set(edge.a.dev, edge);
    else parent.set(x, y);
  }

  const around = new Map();
  for (const edge of choices) for (const [from, to] of [[edge.a.dev, edge.b.dev], [edge.b.dev, edge.a.dev]]) {
    const key = find(from);
    if (!around.has(key)) around.set(key, []);
    around.get(key).push({ edge, to: find(to) });
    edge.blocked = true;
  }
  const speakers = bridges.filter(speaksStp).sort((x, y) => x.cfg.stp.priority - y.cfg.stp.priority || byText(x.id, y.id));
  const done = new Set();
  const root = new Map();
  for (const start of speakers) {
    if (done.has(start.id)) continue;
    const best = new Map([[start.id, { cost: 0, edge: null }]]);
    while (best.size) {
      const [at, reach] = [...best.entries()].reduce((x, y) => (y[1].cost < x[1].cost || (y[1].cost === x[1].cost && byText(y[1].edge?.id ?? '', x[1].edge?.id ?? '') < 0) ? y : x));
      best.delete(at);
      done.add(at);
      root.set(at, start.id);
      if (reach.edge) reach.edge.blocked = false;
      for (const { edge, to } of around.get(at) ?? []) {
        if (done.has(to)) continue;
        const cost = reach.cost + (speaksStp(devs.get(to)) ? stpCost(edge.mbps) : 0);
        const known = best.get(to);
        if (!known || cost < known.cost || (cost === known.cost && byText(edge.id, known.edge.id) < 0)) best.set(to, { cost, edge });
      }
    }
  }
  for (const edge of choices) {
    if (!edge.blocked) continue;
    const [d, e] = [devs.get(edge.a.dev), devs.get(edge.b.dev)];
    const what = d === e ? `${d.name} is cabled to itself from ${edge.a.port} to ${edge.b.port}. Spanning tree` : `Spanning tree`;
    issues.push(makeIssue('stp-blocked', `${what} blocks the link from ${d.name} ${edge.a.port} to ${e.name} ${edge.b.port} to stop a loop. It takes over if the active path fails.`, { linkId: edge.id, deviceId: d.id, portId: edge.a.port }));
  }

  const storm = new Set();
  if (looped.size) {
    const next = new Map();
    for (const edge of bridged) if (!edge.blocked) for (const [from, to] of [[edge.a.dev, edge.b.dev], [edge.b.dev, edge.a.dev]]) {
      if (!next.has(from)) next.set(from, []);
      next.get(from).push(to);
    }
    for (const [start, edge] of looped) {
      const queue = [start];
      const [d, e] = [devs.get(edge.a.dev), devs.get(edge.b.dev)];
      issues.push(makeIssue('l2-storm', d === e
        ? `${d.name} is cabled to itself (${edge.a.port} to ${edge.b.port}). With no spanning tree, broadcasts circle for ever and swamp the network. Remove the cable.`
        : `There is a loop through ${d.name} and ${e.name}, and no switch in it runs spanning tree. Broadcasts circle for ever and swamp the network.`, { linkId: edge.id, deviceId: d.id, portId: edge.a.port }));
      while (queue.length) {
        const at = queue.pop();
        if (storm.has(at)) continue;
        storm.add(at);
        queue.push(...(next.get(at) ?? []));
      }
    }
  }
  return { storm, root };
}

/** Checks on VLAN lists and trunks that a learner should hear about. */
function vlanIssues(devs, bridges, edges, issues) {
  for (const d of bridges.filter(hasVlanList)) {
    for (const ifId of Object.keys(d.cfg.l3 ?? {})) {
      const iface = d.cfg.l3[ifId];
      if (iface && ifId.startsWith('vlan') && !hasVlan(d, iface.vlan)) issues.push(makeIssue('vlan-missing', `${d.name} has an interface for VLAN ${iface.vlan}, but VLAN ${iface.vlan} does not exist on it. Add the VLAN first.`, { deviceId: d.id }));
    }
  }
  for (const edge of edges) for (const s of edge.states) for (const [near, far] of [[s.chain.a, s.chain.b], [s.chain.b, s.chain.a]]) {
    const d = devs.get(near.dev);
    const e = devs.get(far.dev);
    if (!isBridgePort(d, near.port) || isUnmanaged(d)) continue;
    const port = d.cfg.ports[near.port];
    const where = { deviceId: d.id, portId: near.port, linkId: s.chain.id };
    if (port.mode === 'access' && !hasVlan(d, port.accessVlan)) {
      issues.push(makeIssue('vlan-missing', `${d.name} port ${near.port} is in VLAN ${port.accessVlan}, but VLAN ${port.accessVlan} does not exist on ${d.name}. The port is dead until you add it.`, where));
    }
    if (!isBridgePort(e, far.port) || isUnmanaged(e)) continue;
    const peer = e.cfg.ports[far.port];
    if (near === s.chain.a && port.mode === 'trunk' && peer.mode === 'trunk' && port.nativeVlan !== peer.nativeVlan) {
      issues.push(makeIssue('native-vlan-mismatch', `The trunk between ${d.name} ${near.port} (native VLAN ${port.nativeVlan}) and ${e.name} ${far.port} (native VLAN ${peer.nativeVlan}) disagrees. Untagged frames change VLAN on the way across.`, where));
    }
    if (hasVlanList(d) && port.mode === 'trunk' && e.kind === 'ap') {
      for (const ssid of e.cfg.ssids) if (ssid.vlan !== peer.nativeVlan && !hasVlan(d, ssid.vlan)) {
        issues.push(makeIssue('vlan-missing', `${e.name} puts the network ${ssid.name} in VLAN ${ssid.vlan}, but VLAN ${ssid.vlan} does not exist on ${d.name}.`, where));
      }
    }
  }
}

/**
 * @param {object} prep  @param {object} phys  @param {Record<string, object>} wifi  association table
 * @returns layer 2 state with `domainOf(dev, ifId)` nodes and `path(from, to)`
 */
export function buildL2(prep, phys, wifi, issues) {
  const { devs } = prep;
  const bridges = [...devs.values()].filter((d) => isBridge(d) && phys.power.get(d.id).powered);
  const edges = buildEdges(devs, phys.states, issues);
  const { storm, root } = solveStp(devs, bridges, edges, issues);
  for (const d of bridges) if (d.caps.has('stp') && d.cfg.stp.mode === 'off') issues.push(makeIssue('no-stp', `Spanning tree is off on ${d.name}. A loop through it could take the network down.`, { deviceId: d.id }));
  vlanIssues(devs, bridges, edges, issues);

  const edgesAt = new Map();
  const edgeOfPort = new Map();
  for (const edge of edges) {
    for (const [near, far] of [[edge.a, edge.b], [edge.b, edge.a]]) {
      if (!edgesAt.has(near.dev)) edgesAt.set(near.dev, []);
      edgesAt.get(near.dev).push({ edge, near, far });
    }
    for (const s of edge.states) for (const [near, far] of [[s.chain.a, s.chain.b], [s.chain.b, s.chain.a]]) edgeOfPort.set(portKey(near.dev, near.port), { edge, near, far });
  }

  const clientsOf = new Map();
  for (const [id, w] of Object.entries(wifi)) if (w.associated && w.active) {
    if (!clientsOf.has(w.apId)) clientsOf.set(w.apId, []);
    clientsOf.get(w.apId).push({ dev: id, vlan: w.vlan, mbps: w.mbps, band: w.band });
  }

  /** Interfaces that exist and have a working layer below, by device. */
  const live = new Map();
  for (const d of devs.values()) {
    const list = new Map();
    live.set(d.id, list);
    if (!phys.power.get(d.id).powered) continue;
    for (const [ifId, iface] of Object.entries(d.cfg.l3 ?? {})) {
      if (!iface) continue;
      const portId = ifId.includes('.') ? ifId.slice(0, ifId.lastIndexOf('.')) : ifId;
      if (ifId === 'wlan0') {
        const w = wifi[d.id];
        if (w?.associated && w.active) list.set(ifId, { kind: 'wlan', tag: null, vlan: null, ap: w.apId, apVlan: w.vlan, mbps: w.mbps });
      } else if (d.cfg.ports[portId]) {
        const at = edgeOfPort.get(portKey(d.id, portId));
        if (at && !isBridgePort(d, portId)) list.set(ifId, { kind: 'port', port: portId, tag: ifId === portId ? UNTAGGED : iface.vlan, vlan: ifId === portId ? null : iface.vlan, mbps: at.edge.mbps });
      } else if (ifId.startsWith('vlan') && isBridge(d)) {
        const member = (edgesAt.get(d.id) ?? []).filter(({ near }) => isBridgePort(d, near.port) && egressTag(d, near.port, iface.vlan) !== null);
        const onAir = (d.cfg.ssids ?? []).some((s) => s.vlan === iface.vlan && s.bands.some((b) => d.cfg.radios[b]?.enabled));
        if (hasVlan(d, iface.vlan) && (member.length || onAir)) list.set(ifId, { kind: 'svi', vlan: iface.vlan, mbps: member.length ? Math.max(...member.map((m) => m.edge.mbps)) : 1000 });
      }
    }
  }

  const nodes = new Map();
  const leaf = (dev, ifId) => ({ key: `${dev}/${ifId}`, dev, ifId, info: live.get(dev).get(ifId) });
  const bridgeNode = (dev, vlan) => ({ key: `${dev}|${vlan}`, dev, vlan });
  /** Where a frame with `tag` ends up when it arrives at a port. */
  const deliver = (end, tag) => {
    const d = devs.get(end.dev);
    if (isBridgePort(d, end.port)) {
      const vlan = ingressVlan(d, end.port, tag);
      return vlan === null ? null : bridgeNode(d.id, vlan);
    }
    for (const [ifId, info] of live.get(d.id)) if (info.kind === 'port' && info.port === end.port && info.tag === tag) return leaf(d.id, ifId);
    return null;
  };
  const neighbours = (node) => {
    const out = [];
    const push = (to, edge, radio) => { if (to) out.push({ to, edge, radio }); };
    if (node.ifId) {
      const { info } = node;
      if (info.kind === 'svi') push(bridgeNode(node.dev, info.vlan), null, null);
      else if (info.kind === 'wlan') push(bridgeNode(info.ap, info.apVlan), null, node.dev);
      else {
        const at = edgeOfPort.get(portKey(node.dev, info.port));
        push(deliver(at.far, info.tag), at.edge, null);
      }
      return out;
    }
    const d = devs.get(node.dev);
    for (const { edge, near, far } of edgesAt.get(node.dev) ?? []) {
      if (edge.blocked || !isBridgePort(d, near.port)) continue;
      const tag = egressTag(d, near.port, node.vlan);
      if (tag !== null) push(deliver(far, tag), edge, null);
    }
    for (const [ifId, info] of live.get(node.dev)) if (info.kind === 'svi' && info.vlan === node.vlan) push(leaf(node.dev, ifId), null, null);
    for (const client of clientsOf.get(node.dev) ?? []) if (client.vlan === node.vlan && live.get(client.dev).has('wlan0')) push(leaf(client.dev, 'wlan0'), null, client.dev);
    return out;
  };

  const domains = [];
  for (const d of devs.values()) for (const ifId of live.get(d.id).keys()) {
    const start = leaf(d.id, ifId);
    if (nodes.has(start.key)) continue;
    const domain = { id: `lan${domains.length + 1}`, members: [], bridges: new Set(), storm: false };
    domains.push(domain);
    Object.assign(start, { parent: null, edge: null, radio: null, depth: 0, domain });
    nodes.set(start.key, start);
    const queue = [start];
    for (let i = 0; i < queue.length; i += 1) {
      const at = queue[i];
      if (at.ifId) domain.members.push({ dev: at.dev, ifId: at.ifId });
      else {
        domain.bridges.add(at.dev);
        if (storm.has(at.dev)) domain.storm = true;
      }
      for (const { to, edge, radio } of neighbours(at)) {
        if (nodes.has(to.key)) continue;
        Object.assign(to, { parent: at, edge, radio, depth: at.depth + 1, domain });
        nodes.set(to.key, to);
        queue.push(to);
      }
    }
    domain.members.sort((x, y) => byText(x.dev, y.dev) || byText(x.ifId, y.ifId));
  }

  const between = (from, to) => {
    let [x, y] = [from, to];
    if (!x || !y || x.domain !== y.domain) return null;
    const up = [];
    const rest = [];
    const step = (a, b, link) => ({ edge: link.edge, radio: link.radio, fromDev: a.dev, toDev: b.dev });
    while (x !== y) {
      if (x.depth >= y.depth) { up.push(step(x, x.parent, x)); x = x.parent; }
      else { rest.push(step(y.parent, y, y)); y = y.parent; }
    }
    const steps = [...up, ...rest.reverse()];
    const passed = [from.dev];
    for (const s of steps) if (s.toDev !== passed[passed.length - 1]) passed.push(s.toDev);
    return { devs: passed, steps };
  };
  /** Ports of a bridge through which each member of a VLAN is reached. */
  const macTable = (dev) => {
    const out = [];
    for (const node of nodes.values()) {
      if (node.ifId || node.dev !== dev) continue;
      for (const m of node.domain.members) {
        if (m.dev === dev) continue;
        const [first] = between(node, nodeOf(m.dev, m.ifId)).steps;
        const port = first.radio ? 'Wi-Fi' : first.edge && (first.edge.a.dev === dev ? first.edge.a.port : first.edge.b.port);
        if (port) out.push({ vlan: node.vlan || 1, port, ...m });
      }
    }
    return out;
  };
  const nodeOf = (dev, ifId) => nodes.get(`${dev}/${ifId}`) ?? null;
  /**
   * Layer 2 path between two interfaces of one domain.
   * @returns {{devs:string[], steps:{edge:object|null, radio:string|null, fromDev:string, toDev:string}[]}|null}
   */
  const path = (from, to) => between(nodeOf(from.dev, from.ifId), nodeOf(to.dev, to.ifId));
  return { edges, edgesAt, edgeOfPort, domains, live, storm, root, nodeOf, path, macTable };
}

/** Shuts guarded ports. Runs before edges are built, once per analysis. */
export const guardPorts = applyBpduGuard;

/**
 * Finds the first place where traffic from one interface stops short of another device, following live cables.
 * @returns {string|null} a sentence for the learner
 */
export function explainGap(prep, l2, from, toDev) {
  const { devs } = prep;
  const start = l2.nodeOf(from.dev, from.ifId);
  if (!start) return null;
  const before = new Map([[from.dev, null]]);
  const queue = [from.dev];
  const first = start.info.kind === 'wlan' ? start.info.ap : null;
  if (first) { before.set(first, { dev: from.dev, hop: null }); queue.push(first); }
  while (queue.length && !before.has(toDev)) {
    const at = queue.shift();
    if (at !== from.dev && !isBridge(devs.get(at))) continue;
    for (const hop of l2.edgesAt.get(at) ?? []) {
      if (hop.edge.blocked || before.has(hop.far.dev)) continue;
      before.set(hop.far.dev, { dev: at, hop });
      queue.push(hop.far.dev);
    }
  }
  if (!before.has(toDev)) return 'no working cable path joins them';
  const hops = [];
  for (let at = toDev; before.get(at); at = before.get(at).dev) if (before.get(at).hop) hops.unshift(before.get(at).hop);
  let tag = start.info.kind === 'port' ? start.info.tag : null;
  let vlan = start.info.kind === 'wlan' ? start.info.apVlan : start.info.vlan ?? null;
  for (const { near, far } of hops) {
    const d = devs.get(near.dev);
    const e = devs.get(far.dev);
    if (isBridgePort(d, near.port) && vlan !== null) {
      tag = egressTag(d, near.port, vlan);
      if (tag === null) {
        const port = d.cfg.ports[near.port];
        return port.mode === 'access'
          ? `${d.name} port ${near.port} is an access port in VLAN ${port.accessVlan}, so VLAN ${vlan} does not pass through it`
          : `VLAN ${vlan} is not allowed on the trunk port ${near.port} of ${d.name}`;
      }
    }
    if (tag === null) return null;
    if (!isBridgePort(e, far.port)) {
      if (tag === UNTAGGED) return `${e.name} port ${far.port} has no address for untagged traffic`;
      return `traffic reaches ${e.name} port ${far.port} tagged for VLAN ${tag}, and it has no interface there`;
    }
    const next = ingressVlan(e, far.port, tag);
    if (next === null) {
      const port = e.cfg.ports[far.port];
      if (tag !== UNTAGGED && port.mode === 'access') return `${e.name} port ${far.port} is an access port, so it drops frames tagged for VLAN ${tag}. It should be a trunk`;
      if (tag !== UNTAGGED && port.nativeVlan === tag) return `VLAN ${tag} is the native VLAN on ${e.name} port ${far.port} but arrives tagged`;
      const wanted = tag === UNTAGGED ? (port.mode === 'access' ? port.accessVlan : port.nativeVlan) : tag;
      if (!hasVlan(e, wanted)) return `VLAN ${wanted} does not exist on ${e.name}`;
      return `VLAN ${tag} is not allowed on the trunk port ${far.port} of ${e.name}`;
    }
    vlan = next;
  }
  return vlan ? `they are in different VLANs: this traffic is in VLAN ${vlan} when it gets to ${devs.get(toDev).name}` : null;
}
