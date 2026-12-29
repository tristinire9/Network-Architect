/** Checks a site's requirements against the simulation and works out the grade. */
import { analyze } from './analyze.js';
import { isEnterprise, isPskSecurity } from './config.js';
import { inSubnet, parseCidr, subnetsOverlap, usableHosts } from './ip.js';
import { portKey, prepare, speedText } from './physical.js';
import { contextOf, deviceProblem, flowRate, INTERNET, nameOf, pathMtu, rawTrace, resolveName, stepSegment } from './trace.js';

const ISOLATE_SERVICES = ['icmp', 'http', 'https', 'smb', 'ssh'];
const ISOLATED_REASONS = new Set(['blocked', 'no-route', 'arp-fail', 'no-gateway', 'no-return', 'private-source', 'unknown-host']);
const NOTHING_HERE = 'Nothing is installed here yet';
const NETWORK_KIT = new Set(['router', 'firewall', 'switch', 'wifi-router', 'ap']);
const RADIO_CODES = new Set(['channel-overlap', 'weak-signal', 'ap-overloaded']);
const RADIO_SHARE = 0.6;
const MAX_EVIDENCE = 12;

/** Device ids matching a selector: dev:, tag:, kind:, model:, zone:, mount:, or a list of them. */
export function select(analysis, sel) {
  const { siteState, site } = analysis;
  const wanted = new Set();
  for (const text of Array.isArray(sel) ? sel : [sel]) {
    const cut = String(text ?? '').indexOf(':');
    const [type, value] = [String(text).slice(0, cut), String(text).slice(cut + 1)];
    const zoneOf = (d) => site.layout?.mounts?.find((m) => m.id === d.mount)?.zone;
    for (const d of Object.values(siteState.devices)) {
      if (!analysis.devices[d.id]) continue;
      const hit = { dev: () => d.id === value, tag: () => (d.tags ?? []).includes(value), kind: () => contextOf(analysis).prep.devs.get(d.id).kind === value, model: () => d.model === value, zone: () => zoneOf(d) === value, mount: () => d.mount === value }[type]?.();
      if (hit) wanted.add(d.id);
    }
  }
  return Object.keys(siteState.devices).filter((id) => wanted.has(id));
}

const pass = (detail, evidence = []) => ({ pass: true, detail, evidence });
const fail = (detail, evidence = []) => ({ pass: false, detail, evidence });
const isPlainTarget = (to) => typeof to === 'string' && (to === INTERNET || to.startsWith('ip:') || to.startsWith('name:'));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Turns `to` into trace targets with readable names. */
function targets(env, to) {
  if (isPlainTarget(to)) return [{ target: to, label: to === INTERNET ? 'the internet' : to.slice(to.indexOf(':') + 1) }];
  return select(env.analysis, to).map((id) => ({ target: id, label: nameOf(env.ctx, id) }));
}

const sources = (env, sel) => (sel === INTERNET ? [INTERNET] : select(env.analysis, sel));

/** Every from-to pair. Self pairs are skipped. */
function pairs(env, from, to) {
  const list = [];
  for (const id of sources(env, from)) for (const t of targets(env, to)) if (t.target !== id) list.push({ from: id, ...t, who: nameOf(env.ctx, id) });
  return list;
}

/** The interface that speaks for a device: up, with a real address. */
function mainInterface(env, id) {
  return [...env.ctx.ifs.get(id).values()].find((i) => i.up && i.ip && i.source !== 'apipa' && i.ifId !== 'lo0') ?? null;
}

const online = (env, id) => deviceProblem(env.ctx, id);

const CHECKS = {
  reach(env, { from, to, service = 'icmp' }) {
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    const evidence = [];
    let first = null;
    let good = 0;
    for (const p of list) {
      const r = rawTrace(env.ctx, p.from, p.target, service);
      if (r.ok) good += 1;
      else first ??= `${p.who} cannot reach ${p.label}: ${r.explain()}`;
      if (evidence.length < MAX_EVIDENCE) evidence.push(`${p.who} to ${p.label} (${service}): ${r.ok ? 'reached' : r.reason}`);
    }
    return first ? fail(first, evidence) : pass(`${good === 1 ? 'The connection works' : `All ${good} connections work`}.`, evidence);
  },

  isolate(env, { from, to, services = ISOLATE_SERVICES }) {
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    for (const id of sources(env, from)) {
      const problem = id === INTERNET ? null : online(env, id);
      if (problem) return fail(`This can only be tested once everything is online. ${problem.message}`);
    }
    const evidence = [];
    for (const p of list) for (const service of services) {
      const r = rawTrace(env.ctx, p.from, p.target, service);
      if (r.ok || r.reason === 'service-closed') return fail(`${p.who} can reach ${p.label} on ${service}. It should be kept out.`, [`${p.who} to ${p.label} (${service}): got through`]);
      if (!ISOLATED_REASONS.has(r.reason)) return fail(`This cannot be tested yet: ${r.explain()}`);
      if (evidence.length < MAX_EVIDENCE && service === services[0]) evidence.push(`${p.who} to ${p.label}: stopped (${r.reason})`);
    }
    return pass('Nothing gets through.', evidence);
  },

  publish(env, { server, service, names = [] }) {
    const servers = select(env.analysis, server);
    if (!servers.length) return fail(NOTHING_HERE);
    const addresses = publicAddresses(env.ctx);
    if (!addresses.length) return fail('No router holds a public address yet.');
    for (const id of servers) {
      const tries = addresses.map((ip) => ({ ip, r: rawTrace(env.ctx, INTERNET, `ip:${ip}`, service) }));
      const good = tries.filter(({ r }) => r.ok && r.targetId === id).map(({ ip }) => ip);
      if (!good.length) {
        const tried = tries.find(({ r }) => r.ok || r.reason !== 'service-closed') ?? tries[0];
        return fail(`${nameOf(env.ctx, id)} cannot be reached from the internet on ${service}: ${tried.r.ok ? `${tried.ip} leads to ${nameOf(env.ctx, tried.r.targetId)} instead.` : tried.r.explain()}`, tries.map(({ ip, r }) => `Internet to ${ip} (${service}): ${r.reason}`));
      }
      for (const name of names) {
        const { ip } = resolveName(env.ctx, INTERNET, name);
        if (!good.includes(ip)) return fail(`${name} points to ${ip ?? 'nothing'}, but ${nameOf(env.ctx, id)} is published on ${good.join(', ')}.`);
      }
    }
    return pass(`Reachable from the internet on ${service}.`, addresses.map((ip) => `Public address ${ip}`));
  },

  throughput(env, { from, to, minMbps, service = 'icmp' }) {
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    const evidence = [];
    for (const p of list) {
      const r = rawTrace(env.ctx, p.from, p.target, service);
      if (!r.ok) return fail(`${p.who} cannot reach ${p.label}: ${r.explain()}`, evidence);
      const mbps = flowRate(env.ctx, r);
      if (evidence.length < MAX_EVIDENCE) evidence.push(`${p.who} to ${p.label}: ${speedText(mbps)}`);
      if (mbps < minMbps) return fail(`${p.who} to ${p.label} runs at ${speedText(mbps)}. It needs ${speedText(minMbps)}.${slowest(env.ctx, r, mbps)}`, evidence);
    }
    return pass(`At least ${speedText(minMbps)} everywhere.`, evidence);
  },

  load(env, { flows }) {
    const { ctx } = env;
    const use = new Map();
    const add = (key, amount, capacity, label) => {
      const entry = use.get(key) ?? { used: 0, capacity, label };
      entry.used += amount;
      entry.capacity = Math.min(entry.capacity, capacity);
      use.set(key, entry);
    };
    let index = 0;
    for (const flow of flows) {
      const list = pairs(env, flow.from, flow.to);
      if (!list.length) return fail(NOTHING_HERE);
      for (const p of list) {
        const r = rawTrace(ctx, p.from, p.target, 'icmp', index);
        index += 1;
        if (!r.ok) return fail(`${p.who} cannot reach ${p.label}: ${r.explain()}`);
        for (const step of r.steps) {
          const seg = stepSegment(ctx, step);
          if (!seg) continue;
          if (seg.radio) add(`radio ${seg.radio}`, flow.mbps, seg.mbps * RADIO_SHARE, `the ${seg.radio.split('|')[1]} GHz radio on ${nameOf(ctx, seg.radio.split('|')[0])}`);
          else add(`link ${seg.linkIds[0]} ${seg.fromDev}`, flow.mbps, seg.mbps, `the link from ${nameOf(ctx, seg.fromDev)} to ${nameOf(ctx, step.toDev)}`);
        }
        for (const id of r.forwarders) if (ctx.prep.devs.get(id).def.throughputMbps) add(`dev ${id}`, flow.mbps, ctx.prep.devs.get(id).def.throughputMbps, nameOf(ctx, id));
        for (const id of r.vpnEnds) add(`vpn ${id}`, flow.mbps, ctx.prep.devs.get(id).def.vpnMbps, `VPN encryption on ${nameOf(ctx, id)}`);
      }
    }
    const busy = [...use.values()].sort((x, y) => y.used / y.capacity - x.used / x.capacity);
    const evidence = busy.slice(0, 5).map((u) => `${u.label}: ${speedText(u.used)} of ${speedText(u.capacity)}`);
    const worst = busy[0];
    if (worst && worst.used > worst.capacity + 1e-6) return fail(`Too much traffic for ${worst.label}: ${speedText(worst.used)} wanted, ${speedText(worst.capacity)} available.`, evidence);
    return pass(`All ${plural(index, 'flow')} fit at once.`, evidence);
  },

  wifi(env, { clients, ssid, minRssi = -67, minMbps = 0, security }) {
    const ids = select(env.analysis, clients);
    if (!ids.length) return fail(NOTHING_HERE);
    const evidence = [];
    for (const id of ids) {
      const w = env.ctx.wifi[id];
      const who = nameOf(env.ctx, id);
      if (!w) return fail(`${who} has no Wi-Fi.`);
      if (!w.associated) {
        const wired = [...env.ctx.ifs.get(id).values()].some((i) => i.ifId !== 'wlan0' && i.up && i.ip && i.source !== 'apipa');
        return fail(wired ? `${who} is using its cable. This check is about Wi-Fi: ${w.message}` : `${who} is not on Wi-Fi. ${w.message}`, evidence);
      }
      if (evidence.length < MAX_EVIDENCE) evidence.push(`${who}: ${w.ssid} via ${nameOf(env.ctx, w.apId)}, ${w.rssi} dBm, ${w.mbps} Mbps`);
      if (ssid && w.ssid !== ssid) return fail(`${who} is on ${w.ssid}. It should be on ${ssid}.`, evidence);
      if (security && !security.includes(w.security)) return fail(`${who} is on ${w.ssid}, which uses ${w.security} security. That is not good enough here.`, evidence);
      if (w.rssi < minRssi) return fail(`${who} gets ${w.rssi} dBm. It needs ${minRssi} dBm or stronger.`, evidence);
      if (w.mbps < minMbps) return fail(`${who} gets ${w.mbps} Mbps over Wi-Fi. It needs ${minMbps}.${w.interferers ? ` ${w.overlapWith.join(', ')} on overlapping channels slow${w.overlapWith.length === 1 ? 's' : ''} it down.` : ''}`, evidence);
    }
    return pass(`${plural(ids.length, 'device')} connected with a good signal.`, evidence);
  },

  poe(env, { devices }) {
    const ids = select(env.analysis, devices);
    if (!ids.length) return fail(NOTHING_HERE);
    const dark = ids.find((id) => !env.analysis.devices[id].powered);
    return dark ? fail(deviceProblem(env.ctx, dark).message) : pass(`${plural(ids.length, 'device')} powered.`);
  },

  addressing(env, { devices, within, method = 'any', minHosts, maxHosts, sameSubnet }) {
    const ids = select(env.analysis, devices);
    if (!ids.length) return fail(NOTHING_HERE);
    const block = within ? parseCidr(within) : null;
    const evidence = [];
    let first = null;
    for (const id of ids) {
      const who = nameOf(env.ctx, id);
      const i = mainInterface(env, id);
      const problem = online(env, id);
      if (!i || problem) return fail(problem?.message ?? `${who} has no IP address.`, evidence);
      const hosts = usableHosts(i.prefix);
      if (evidence.length < MAX_EVIDENCE) evidence.push(`${who}: ${i.ip}/${i.prefix} (${i.source})`);
      if (block && !(inSubnet(i.ip, block.network, block.prefix) && i.prefix >= block.prefix)) return fail(`${who} has ${i.ip}/${i.prefix}, which is not inside ${within}.`, evidence);
      if (method !== 'any' && i.source !== method) return fail(`${who} has ${i.source === 'dhcp' ? 'an address from DHCP' : 'a static address'}. It should ${method === 'dhcp' ? 'use DHCP' : 'be static'}.`, evidence);
      if (minHosts && hosts < minHosts) return fail(`${who} is in a /${i.prefix}, which holds ${plural(hosts, 'host')}. This group needs room for ${minHosts}.`, evidence);
      if (maxHosts && hosts > maxHosts) return fail(`${who} is in a /${i.prefix}, which holds ${plural(hosts, 'host')}. Keep it to ${maxHosts} or fewer.`, evidence);
      first ??= { who, i };
      if (sameSubnet && !(i.prefix === first.i.prefix && inSubnet(i.ip, first.i.ip, i.prefix))) return fail(`${who} (${i.ip}/${i.prefix}) and ${first.who} (${first.i.ip}/${first.i.prefix}) are in different subnets.`, evidence);
    }
    return pass('Every address is right.', evidence);
  },

  separate(env, { groups }) {
    const sets = groups.map((sel) => select(env.analysis, sel));
    if (sets.some((ids) => !ids.length)) return fail(NOTHING_HERE);
    for (const id of sets.flat()) {
      const problem = online(env, id);
      if (problem) return fail(`This can only be tested once everything is online. ${problem.message}`);
    }
    const ifsOf = (id) => [...env.ctx.ifs.get(id).values()].filter((i) => i.up && i.ip);
    for (let a = 0; a < sets.length; a += 1) for (let b = a + 1; b < sets.length; b += 1) for (const x of sets[a]) for (const y of sets[b]) {
      const pair = `${nameOf(env.ctx, x)} and ${nameOf(env.ctx, y)}`;
      if (x === y) return fail(`${nameOf(env.ctx, x)} is in both groups.`);
      for (const i of ifsOf(x)) for (const j of ifsOf(y)) {
        if (i.domain === j.domain) return fail(`${pair} are in the same broadcast domain. Put them in different VLANs.`);
        if (subnetsOverlap(i.ip, i.prefix, j.ip, j.prefix)) return fail(`${pair} are in overlapping subnets (${i.ip}/${i.prefix} and ${j.ip}/${j.prefix}).`);
      }
    }
    return pass(`${groups.length} separate networks.`);
  },

  resilient(env, { from, to, service = 'icmp', fail: kinds, exclude }) {
    const { analysis, ctx } = env;
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    const broken = (at) => {
      for (const p of list) {
        const r = rawTrace(at.ctx, p.from, p.target, service);
        if (!r.ok) return `${p.who} cannot reach ${p.label}: ${r.explain()}`;
      }
      return null;
    };
    const before = broken(env);
    if (before) return fail(before);
    const skip = new Set(exclude ? select(analysis, exclude) : []);
    const cases = [];
    if (kinds.includes('link')) for (const s of ctx.phys.states.values()) {
      const ends = [s.chain.a, s.chain.b];
      if (ends.some((e) => !e || skip.has(e.dev) || ['endpoint', 'server', 'ap', 'isp'].includes(ctx.prep.devs.get(e.dev).kind)) || !s.up) continue;
      cases.push({ down: { links: s.chain.links.map((l) => l.id), devices: [] }, label: `the link from ${nameOf(ctx, s.chain.a.dev)} ${s.chain.a.port} to ${nameOf(ctx, s.chain.b.dev)} ${s.chain.b.port}` });
    }
    if (kinds.includes('device')) for (const d of ctx.prep.devs.values()) {
      if (['switch', 'router', 'firewall'].includes(d.kind) && !skip.has(d.id) && analysis.devices[d.id].powered) cases.push({ down: { links: [], devices: [d.id] }, label: d.name });
    }
    for (const kind of kinds) if (kind.startsWith('dev:')) for (const id of select(analysis, kind)) cases.push({ down: { links: [], devices: [id] }, label: nameOf(ctx, id) });
    if (!cases.length) return fail('There is nothing to fail yet: no links or devices of this kind carry this traffic.');
    for (const test of cases) {
      const problem = broken(env.failed(test.down));
      if (problem) return fail(`If ${test.label} fails, ${problem}`, [`Tested: ${test.label}`]);
    }
    return pass(`Still works after ${cases.length === 1 ? 'the failure' : `any of ${cases.length} single failures`}.`, cases.slice(0, MAX_EVIDENCE).map((c) => `Survives losing ${c.label}`));
  },

  ups(env, { devices }) {
    const ids = select(env.analysis, devices);
    if (!ids.length) return fail(NOTHING_HERE);
    const bare = ids.find((id) => !env.analysis.devices[id].upsBacked);
    if (!bare) return pass(`${plural(ids.length, 'device')} on battery backup.`);
    const over = env.analysis.issues.find((i) => i.code === 'ups-overload');
    return fail(`${nameOf(env.ctx, bare)} has no battery backup.${over ? ` ${over.message}` : ''}`);
  },

  dns(env, { from, name, expect }) {
    const ids = select(env.analysis, from);
    if (!ids.length) return fail(NOTHING_HERE);
    const evidence = [];
    for (const id of ids) {
      const who = nameOf(env.ctx, id);
      const problem = online(env, id);
      if (problem) return fail(problem.message, evidence);
      const answer = resolveName(env.ctx, id, name);
      if (!answer.ip) return fail(answer.explain(), evidence);
      const wanted = String(expect).startsWith('dev:') ? [...(env.ctx.ifs.get(expect.slice(4))?.values() ?? [])].filter((i) => i.up && i.source !== 'apipa').map((i) => i.ip) : [expect];
      if (!wanted.includes(answer.ip)) {
        const label = String(expect).startsWith('dev:') ? `${nameOf(env.ctx, expect.slice(4))}${wanted[0] ? ` (${wanted[0]})` : ', which has no address'}` : expect;
        return fail(`${who} looks up ${name} and gets ${answer.ip}. It should get ${label}.`, evidence);
      }
      if (evidence.length < MAX_EVIDENCE) evidence.push(`${who}: ${name} is ${answer.ip}`);
    }
    return pass(`${name} resolves correctly.`, evidence);
  },

  harden(env, { devices, checks }) {
    const ids = select(env.analysis, devices);
    if (!ids.length) return fail(NOTHING_HERE);
    const problems = [];
    for (const id of ids) for (const check of checks) {
      const problem = HARDEN[check]?.(env.ctx.prep.devs.get(id), env.ctx);
      if (problem) problems.push(problem);
    }
    return problems.length ? fail(problems[0], problems.slice(0, MAX_EVIDENCE)) : pass(`${plural(ids.length, 'device')} locked down.`);
  },

  monitored(env, { devices, collector, methods }) {
    const { ctx } = env;
    const ids = select(env.analysis, devices);
    const collectors = select(env.analysis, collector);
    if (!ids.length || !collectors.length) return fail(NOTHING_HERE);
    const addresses = collectors.flatMap((id) => [...ctx.ifs.get(id).values()].filter((i) => i.up).map((i) => i.ip));
    for (const id of ids) {
      const { mgmt } = ctx.prep.devs.get(id).cfg;
      const who = nameOf(ctx, id);
      if (!mgmt) return fail(`${who} cannot be managed over the network.`);
      for (const method of methods) {
        if (method === 'snmp') {
          if (mgmt.snmp !== 'v3') return fail(`${who} should have SNMPv3 on. It is set to ${mgmt.snmp}.`);
          for (const c of collectors) {
            const r = rawTrace(ctx, c, id, 'snmp');
            if (!r.ok) return fail(`${nameOf(ctx, c)} cannot poll ${who} over SNMP: ${r.explain()}`);
          }
          continue;
        }
        const ip = method === 'syslog' ? mgmt.syslogServer : mgmt.ntpServer;
        const what = method === 'syslog' ? 'log' : 'time';
        if (!ip) return fail(`${who} has no ${what} server set.`);
        if (!addresses.includes(ip)) return fail(`${who} uses the ${what} server ${ip}, which is not ${nameOf(ctx, collectors[0])}.`);
        const r = rawTrace(ctx, id, `ip:${ip}`, method);
        if (!r.ok) return fail(`${who} cannot reach its ${what} server: ${r.explain()}`);
      }
    }
    return pass(`${plural(ids.length, 'device')} monitored.`);
  },

  mtu(env, { from, to, min }) {
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    for (const p of list) {
      const r = rawTrace(env.ctx, p.from, p.target);
      if (!r.ok) return fail(`${p.who} cannot reach ${p.label}: ${r.explain()}`);
      const mtu = pathMtu(env.ctx, r);
      if (mtu < min) return fail(`Frames from ${p.who} to ${p.label} are limited to ${mtu} bytes by ${nameOf(env.ctx, r.path.find((id) => env.ctx.prep.devs.get(id)?.cfg.mtu === mtu))}. It needs ${min}.`);
    }
    return pass(`${min}-byte frames get through.`);
  },

  tunnel(env, { from, to, encryption, ike }) {
    const list = pairs(env, from, to);
    if (!list.length) return fail(NOTHING_HERE);
    for (const p of list) {
      const r = rawTrace(env.ctx, p.from, p.target);
      if (!r.ok) return fail(`${p.who} cannot reach ${p.label}: ${r.explain()}`);
      if (!r.viaTunnel) return fail(`${p.who} reaches ${p.label}, but not through a VPN tunnel.`);
      for (const key of r.tunnels) {
        const [dev, id] = key.split(':');
        const t = env.ctx.prep.devs.get(dev).cfg.tunnels.find((x) => x.id === id);
        if (encryption && t.encryption !== encryption) return fail(`${nameOf(env.ctx, dev)} ${id} encrypts with ${t.encryption}. It should use ${encryption}.`);
        if (ike && t.ike !== ike) return fail(`${nameOf(env.ctx, dev)} ${id} uses ${t.ike}. It should use ${ike}.`);
      }
    }
    return pass('Traffic goes through the encrypted tunnel.');
  },

  clean(env, { codes }) {
    // Nothing built means nothing proved, so an empty site is not "free of faults".
    const { ctx } = env;
    const built = [...ctx.phys.states.values()].some((s) => s.up && [s.chain.a, s.chain.b].some((e) => e && NETWORK_KIT.has(ctx.prep.devs.get(e.dev).kind)));
    if (!built) return fail(NOTHING_HERE);
    if (codes.some((c) => RADIO_CODES.has(c)) && !Object.values(ctx.wifi).some((w) => w.associated)) return fail('No device has joined Wi-Fi yet, so there is nothing to check.');
    const found = env.analysis.issues.filter((i) => codes.includes(i.code));
    return found.length ? fail(found[0].message, found.slice(0, MAX_EVIDENCE).map((i) => i.message)) : pass('None of these faults are present.');
  },

  diagnosis(env, { answer }, req) {
    const given = env.siteState.answers?.[req.id];
    if (!given || given.value === null || given.value === undefined) return fail('Not answered yet.');
    return given.value === answer ? pass('Correct.') : fail('That is not the cause. Look again at the evidence.');
  },

  removed(env, { devices }) {
    for (const id of devices) {
      const d = env.siteState.devices[id];
      if (d && Object.values(env.siteState.links).some((l) => l.a.dev === id || l.b.dev === id)) return fail(`${d.name || id} is still connected.`);
    }
    return pass('Gone from the network.');
  },
};

/** Addresses the internet would use to reach this site. */
function publicAddresses(ctx) {
  const out = new Set();
  for (const isp of ctx.isps) {
    const { clientIp } = ctx.prep.devs.get(isp.id).cfg.isp;
    for (const list of ctx.ifs.values()) for (const i of list.values()) {
      if (i.up && i.ip && i.dev !== isp.id && (i.ip === clientIp || isp.subnets.some((s) => inSubnet(i.ip, s.ip, s.prefix)))) out.add(i.ip);
    }
  }
  return [...out];
}

/** Names the narrowest point of a path. */
function slowest(ctx, raw, mbps) {
  for (const step of raw.steps) {
    const seg = stepSegment(ctx, step);
    if (!seg || seg.member > mbps) continue;
    if (seg.radio) return ` The slowest part is Wi-Fi at ${nameOf(ctx, seg.client)}.`;
    return ` The slowest part is the link from ${nameOf(ctx, step.fromDev)} to ${nameOf(ctx, step.toDev)}.`;
  }
  const box = raw.forwarders.find((id) => (ctx.prep.devs.get(id).def.throughputMbps ?? Infinity) <= mbps);
  if (box) return ` ${nameOf(ctx, box)} cannot forward faster.`;
  return raw.vpnEnds.length ? ' VPN encryption is the limit.' : '';
}

/** Each returns a problem sentence or null. Devices without the feature pass. */
const HARDEN = {
  'strong-password'({ cfg, name }) {
    if (!cfg.mgmt) return null;
    const { password } = cfg.mgmt;
    if (/admin|password/i.test(password)) return `The password on ${name} is based on a common word such as admin.`;
    return password.length >= 12 ? null : `The password on ${name} is shorter than 12 characters.`;
  },
  'no-cleartext'({ cfg, name }) {
    const on = cfg.mgmt ? ['telnet', 'http'].filter((k) => cfg.mgmt[k]) : [];
    return on.length ? `${name} still allows ${on.join(' and ')}, which send passwords in clear text.` : null;
  },
  'ssh-or-https'({ cfg, name }) {
    return !cfg.mgmt || cfg.mgmt.ssh || cfg.mgmt.https ? null : `${name} has no secure way to manage it. Turn on SSH or HTTPS.`;
  },
  'snmp-safe'({ cfg, name }) {
    return cfg.mgmt?.snmp === 'v2c' ? `${name} uses SNMP v2c, which has no encryption. Use v3 or turn it off.` : null;
  },
  'unused-ports-off'(d, ctx) {
    if (!d.cfg.mgmt) return null;
    const open = d.ports.filter((p) => p.media === 'rj45' && d.cfg.ports[p.id]?.enabled && !ctx.prep.linkAt.has(portKey(d.id, p.id)));
    return open.length ? `${d.name} has ${plural(open.length, 'unused port')} still on, starting with ${open[0].id}.` : null;
  },
  'edge-protected'(d, ctx) {
    if (!d.caps.has('stp')) return null;
    for (const p of d.ports) {
      const cfg = d.cfg.ports[p.id];
      if (cfg.mode !== 'access') continue;
      const s = ctx.chainAt.get(portKey(d.id, p.id));
      const far = s && (s.chain.a?.dev === d.id && s.chain.a.port === p.id ? s.chain.b : s.chain.a);
      if (!far || ctx.prep.devs.get(far.dev).kind !== 'endpoint') continue;
      if (!cfg.portfast || !cfg.bpduGuard) return `${d.name} port ${p.id} serves ${nameOf(ctx, far.dev)} and needs both PortFast and BPDU guard.`;
    }
    return null;
  },
  'wifi-strong'(d) {
    for (const s of d.cfg.ssids ?? []) {
      if (isEnterprise(s.security)) continue;
      if (isPskSecurity(s.security)) {
        if (s.psk.length < 12) return `The Wi-Fi password for ${s.name} on ${d.name} is shorter than 12 characters.`;
      } else if (!(s.security === 'open' && s.captivePortal && s.isolation)) {
        return s.security === 'open' ? `${s.name} on ${d.name} is open. Encrypt it, or for visitors use a captive portal with client isolation.` : `${s.name} on ${d.name} uses ${s.security}, which is not secure.`;
      }
    }
    return null;
  },
};

/** Which parameter lists the devices a check covers, and how to say some already pass. */
const GROUPS = {
  reach: 'from', throughput: 'from', mtu: 'from', tunnel: 'from', dns: 'from', wifi: 'clients',
  poe: 'devices', addressing: 'devices', ups: 'devices', harden: 'devices', monitored: 'devices',
};

/** For a failing check on several devices: which of them already pass on their own. Null when that says nothing. */
function progressOf(env, req) {
  const params = req.params ?? {};
  let key = GROUPS[req.type];
  if (!key) return null;
  let ids = sources(env, params[key]);
  // One source and many targets, like a recorder and its cameras: count the targets.
  if (ids.length === 1 && key === 'from' && params.to && !isPlainTarget(params.to)) {
    key = 'to';
    ids = select(env.analysis, params.to).filter((id) => id !== ids[0]);
  }
  if (ids.length < 2) return null;
  const good = ids.filter((id) => CHECKS[req.type](env, { ...params, [key]: `dev:${id}` }, req).pass);
  if (good.length === ids.length) return null; // the fault is between them, not in any one
  return { done: good.length, total: ids.length, working: good.map((id) => nameOf(env.ctx, id)) };
}

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** Grades a site. */
export function evaluate(site, siteState) {
  const prep = prepare(site, siteState);
  const analysis = analyze(site, siteState, { prep });
  const ctx = contextOf(analysis);
  const failures = new Map();
  const env = {
    site, siteState, analysis, ctx,
    /** The same network with something broken. Clients keep the leases they already hold. */
    failed(down) {
      const key = JSON.stringify(down);
      if (!failures.has(key)) {
        const after = analyze(site, siteState, { prep, down, keep: ctx.leases });
        failures.set(key, { ...env, analysis: after, ctx: contextOf(after) });
      }
      return failures.get(key);
    },
  };
  const results = site.requirements.map((req) => {
    const check = CHECKS[req.type];
    const result = { id: req.id, ...(check ? check(env, req.params ?? {}, req) : fail(`Unknown check ${req.type}.`)) };
    const progress = check && !result.pass ? progressOf(env, req) : null;
    if (progress) {
      result.progress = progress;
      const { done, total, working } = progress;
      if (done) result.detail += done <= 3 && !working.some((n) => n.includes(',')) ? ` Already fine: ${listed(working)}.` : ` ${done} of ${total} are already fine.`;
    }
    return result;
  });

  const count = (required) => {
    const list = site.requirements.map((r, i) => [r, results[i]]).filter(([r]) => Boolean(r.required) === required);
    return [list.filter(([, r]) => r.pass).length, list.length];
  };
  const [requiredPassed, requiredTotal] = count(true);
  const [bonusPassed, bonusTotal] = count(false);
  const passed = requiredTotal > 0 && requiredPassed === requiredTotal;
  const spent = siteState.spent ?? 0;
  const tidy = spent <= site.targetSpend && !analysis.issues.some((i) => i.severity !== 'info');
  const stars = passed ? 1 + (bonusPassed === bonusTotal ? 1 : 0) + (tidy ? 1 : 0) : 0;
  const wrong = site.requirements.filter((r) => r.type === 'diagnosis').reduce((sum, r) => {
    const given = siteState.answers?.[r.id];
    return sum + (given ? given.attempts - (given.value === r.params.answer ? 1 : 0) : 0);
  }, 0);
  const share = requiredTotal ? requiredPassed / requiredTotal : 0;
  const score = Math.max(0, Math.round(70 * share + (bonusTotal ? (15 * bonusPassed) / bonusTotal : 15) + (tidy ? 15 : 0) - Math.min(15, 5 * wrong)));
  const payout = passed ? Math.round(site.fee * (1 + 0.25 * (stars - 1)) + 0.2 * Math.max(0, site.budget - spent)) : 0;
  return {
    siteId: site.id, passed, results, requiredPassed, requiredTotal, bonusPassed, bonusTotal, issues: analysis.issues, spent, budget: site.budget, stars, score, payout,
  };
}
