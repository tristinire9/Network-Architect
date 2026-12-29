/** Layer 1: cables through passive kit, transceivers, link speed, duplex, PoE and UPS. Also the placing and plugging checks. */
import { CABLE_DEFS, MODELS, MODULE_DEFS, getCable, getModel, getPort, getPorts } from './catalog.js';
import { normalizeConfig } from './config.js';
import { cableRun, devicePose, getMount } from './geometry.js';
import { ISSUES } from './vocab.js';

const COPPER_MAX_M = 100;
const POE_RANK = { af: 1, at: 2, bt: 3 };
export const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const portKey = (dev, port) => `${dev}:${port}`;

export function makeIssue(code, message, where = {}) {
  return { code, severity: ISSUES[code].severity, ...where, message };
}

/** Mbps as people say it: 100 Mbps, 2.5 Gbps. */
export function speedText(mbps) {
  return mbps >= 1000 ? `${+(mbps / 1000).toFixed(1)} Gbps` : `${+mbps.toFixed(1)} Mbps`;
}

/** The other side of a passive device: 'f3' <-> 'b3', 'in' <-> 'out'. */
function passThrough(portId) {
  if (portId === 'in') return 'out';
  if (portId === 'out') return 'in';
  return (portId[0] === 'f' ? 'b' : 'f') + portId.slice(1);
}

/**
 * The parts of an analysis that do not change when something fails: completed configs, positions and cable chains.
 * Reused across the failure tests of one evaluation.
 */
export function prepare(site, siteState) {
  const devs = new Map();
  const zones = new Map((site.layout?.zones ?? []).map((z) => [z.id, z]));
  for (const id of Object.keys(siteState.devices ?? {}).sort(byText)) {
    const device = siteState.devices[id];
    if (!device || !Object.hasOwn(MODELS, device.model)) continue;
    const def = getModel(device.model);
    devs.set(id, {
      id, name: device.name || id, model: device.model, def, kind: def.kind, caps: new Set(def.caps), cfg: normalizeConfig(device.model, device.config, true),
      ports: getPorts(device.model), modules: device.modules ?? {}, locked: Boolean(device.locked), device,
      mount: device.mount, zone: zones.get(getMount(site, device.mount)?.zone) ?? null, pos: devicePose(site, device).pos,
    });
  }

  const links = new Map();
  const linkAt = new Map();
  for (const id of Object.keys(siteState.links ?? {}).sort(byText)) {
    const link = siteState.links[id];
    if (!link || !Object.hasOwn(CABLE_DEFS, link.cable)) continue;
    const ends = [link.a, link.b];
    if (ends.some((e) => !e || !devs.has(e.dev) || !getPort(devs.get(e.dev).model, e.port) || linkAt.has(portKey(e.dev, e.port)))) continue;
    if (portKey(link.a.dev, link.a.port) === portKey(link.b.dev, link.b.port)) continue;
    links.set(id, link);
    for (const e of ends) linkAt.set(portKey(e.dev, e.port), link);
  }
  return { site, siteState, devs, links, linkAt, chains: buildChains(devs, links, linkAt), rssi: new Map() };
}

/**
 * Joins cables that meet in patch panels, jacks and injectors.
 * A chain runs from active port `a` to active port `b`; an end is null when nothing active is plugged in there.
 */
function buildChains(devs, links, linkAt) {
  const chains = [];
  const seen = new Set();
  const follow = (start) => {
    const cables = [];
    const via = [];
    let end = start;
    while (devs.get(end.dev).caps.has('passive')) {
      const out = passThrough(end.port);
      via.push({ dev: end.dev, inPort: end.port, outPort: out });
      const next = linkAt.get(portKey(end.dev, out));
      if (!next || seen.has(next.id)) return { cables, via, end: null };
      seen.add(next.id);
      cables.push(next);
      end = next.a.dev === end.dev && next.a.port === out ? next.b : next.a;
    }
    return { cables, via, end };
  };
  for (const link of links.values()) {
    if (seen.has(link.id)) continue;
    seen.add(link.id);
    const left = follow(link.a);
    const right = follow(link.b);
    chains.push({
      id: link.id, a: left.end, b: right.end,
      links: [...left.cables.reverse(), link, ...right.cables],
      via: [...left.via.reverse().map((v) => ({ dev: v.dev, inPort: v.outPort, outPort: v.inPort })), ...right.via],
    });
  }
  return chains;
}

/** True when a PSE of standard `have` can run a device of standard `need`. */
export function poeStandardOk(need, have) {
  return POE_RANK[have] >= POE_RANK[need];
}

/** Who has power, and what each PoE source delivers. */
function solvePower(prep, down, issues) {
  const { devs, chains } = prep;
  const downDevices = new Set(down.devices ?? []);
  const downLinks = new Set(down.links ?? []);
  const power = new Map();
  const supply = new Map();
  for (const d of devs.values()) {
    const isPd = d.def.poe?.role === 'pd';
    const off = downDevices.has(d.id);
    power.set(d.id, { powered: !off && !isPd, reason: off ? 'down' : isPd ? 'poe-missing' : null, source: null });
    if (d.def.poe?.role === 'pse') supply.set(d.id, { budgetW: d.def.poe.budgetW, usedW: 0, ports: {} });
  }

  const asks = [];
  for (const chain of chains) {
    if (chain.links.some((l) => l.fault === 'cut' || downLinks.has(l.id))) continue;
    for (const [near, far, via] of [[chain.a, chain.b, chain.via], [chain.b, chain.a, [...chain.via].reverse().map((v) => ({ dev: v.dev, inPort: v.outPort, outPort: v.inPort }))]]) {
      const pd = near && devs.get(near.dev);
      if (!pd || pd.def.poe?.role !== 'pd' || !getPort(pd.model, near.port) || power.get(pd.id).reason === 'down') continue;
      const injector = via.find((v) => devs.get(v.dev).kind === 'injector');
      if (injector) {
        if (injector.inPort === 'out' && power.get(injector.dev).powered) asks.push({ pd, source: devs.get(injector.dev), port: 'out', index: 0 });
        continue;
      }
      const source = far && devs.get(far.dev);
      if (!source || source.def.poe?.role !== 'pse' || !power.get(source.id).powered) continue;
      const port = getPort(source.model, far.port);
      const cfg = source.cfg.ports[far.port];
      if (port.poe && cfg?.enabled && cfg.poe) asks.push({ pd, source, port: far.port, index: port.index });
    }
  }
  asks.sort((x, y) => byText(x.source.id, y.source.id) || x.index - y.index);
  const full = new Set();
  for (const { pd, source, port } of asks) {
    const state = power.get(pd.id);
    if (state.powered) continue;
    const give = supply.get(source.id);
    const need = pd.def.poe;
    if (!poeStandardOk(need.standard, source.def.poe.standard)) {
      state.reason = 'poe-standard';
      issues.push(makeIssue('poe-standard', `${pd.name} needs 802.3${need.standard} power, but ${source.name} only supplies 802.3${source.def.poe.standard}.`, { deviceId: pd.id }));
    } else if (full.has(source.id) || give.usedW + need.watts > give.budgetW) {
      full.add(source.id);
      state.reason = 'poe-exceeded';
      issues.push(makeIssue('poe-exceeded', `${pd.name} gets no power: ${source.name} can supply ${give.budgetW} W over PoE and ${give.usedW} W is already in use.`, { deviceId: pd.id, portId: port }));
    } else {
      give.usedW += need.watts;
      give.ports[port] = need.watts;
      power.set(pd.id, { powered: true, reason: null, source: source.id });
    }
  }
  return { power, supply };
}

/** Which devices a UPS would carry. */
function solveUps(prep, power, supply, issues) {
  const backed = new Set();
  const racks = new Map();
  for (const d of prep.devs.values()) {
    if (getMount(prep.site, d.mount)?.kind !== 'rack') continue;
    if (!racks.has(d.mount)) racks.set(d.mount, []);
    racks.get(d.mount).push(d);
  }
  for (const [mountId, members] of racks) {
    const units = members.filter((d) => d.kind === 'ups' && power.get(d.id).powered);
    if (units.length === 0) continue;
    const capacity = units.reduce((sum, d) => sum + d.def.upsWatts, 0);
    const load = members.reduce((sum, d) => (d.kind === 'ups' ? sum : sum + d.def.watts + (supply.get(d.id)?.usedW ?? 0)), 0);
    if (load <= capacity) for (const d of members) backed.add(d.id);
    else {
      const rack = getMount(prep.site, mountId)?.name ?? mountId;
      issues.push(makeIssue('ups-overload', `The UPS in ${rack} can carry ${capacity} W, but the kit in that rack draws ${load} W. Nothing is protected until the load fits.`, { deviceId: units[0].id }));
    }
  }
  for (const [id, state] of power) if (state.source && backed.has(state.source)) backed.add(id);
  return backed;
}

/** What one end of a chain can do with the cable in it. */
function endCapability(prep, end, cable) {
  const d = prep.devs.get(end.dev);
  const port = getPort(d.model, end.port);
  const module = MODULE_DEFS[d.modules[end.port]] ?? null;
  if (port.media === 'rj45') return { d, port, speeds: cable.connector === 'rj45' ? port.speeds : null, module: null };
  if (cable.connector === 'dac10') return { d, port, speeds: port.media === 'sfp+' ? [10000] : null, module: null };
  if (cable.connector === 'dac100') return { d, port, speeds: port.media === 'qsfp28' ? [100000] : null, module: null };
  if (!module || !module.media.includes(port.media)) return { d, port, speeds: null, module: null, missing: true };
  return { d, port, speeds: module.connector === cable.connector ? [module.mbps] : null, module };
}

/** Fastest speed a run of twisted pair or twinax carries at this length. */
function cableLimit(cable, totalM) {
  const fits = cable.speeds.filter((s) => totalM <= s.maxM).map((s) => s.mbps);
  return fits.length ? Math.max(...fits) : 0;
}

/**
 * Duplex as each end sets itself up. An end with speed and duplex both fixed does not negotiate. Its partner then cannot
 * learn the duplex: at 10 and 100 Mbps it falls back to half. Gigabit copper always negotiates.
 */
export function solveDuplex(a, b, mbps) {
  const fixed = (c) => c.speed !== 'auto' && c.duplex !== 'auto';
  const forced = (c) => (c.duplex === 'auto' ? null : c.duplex);
  let left = forced(a);
  let right = forced(b);
  if (mbps > 100 || fixed(a) === fixed(b)) {
    left ??= right ?? 'full';
    right ??= left;
  } else {
    left ??= 'half';
    right ??= 'half';
  }
  return { a: left, b: right, mismatch: left !== right };
}

function linkSetup(prep, chain) {
  const { devs } = prep;
  const cables = chain.links.map((l) => getCable(l.cable));
  const copperM = chain.links.reduce((sum, l) => sum + l.lengthM, 0);
  const fail = (reason, message, linkId) => ({ up: false, reason, message, linkId: linkId ?? chain.id, mbps: 0, duplex: 'full', totalM: copperM });
  if (!chain.a || !chain.b) return fail('unplugged-far-end', 'Nothing is plugged in at the far end.');
  const A = devs.get(chain.a.dev);
  const B = devs.get(chain.b.dev);
  const pair = `${A.name} ${chain.a.port} to ${B.name} ${chain.b.port}`;
  const cfgA = A.cfg.ports[chain.a.port];
  const cfgB = B.cfg.ports[chain.b.port];
  for (const [d, port, cfg] of [[A, chain.a.port, cfgA], [B, chain.b.port, cfgB]]) if (!cfg.enabled) return fail('port-disabled', `${d.name} port ${port} is turned off.`);

  const cut = chain.links.find((l) => l.fault === 'cut');
  if (cut) return fail('cut', `The cable from ${pair} is broken. Replace it.`, cut.id);
  const crossed = chain.links.find((l) => l.fault === 'txrx-reversed');
  if (crossed) return fail('txrx-reversed', `Transmit and receive are swapped on the cable from ${pair}, so both ends talk on the same path.`, crossed.id);

  const capA = endCapability(prep, chain.a, cables[0]);
  const capB = endCapability(prep, chain.b, cables[cables.length - 1]);
  for (const [cap, port] of [[capA, chain.a.port], [capB, chain.b.port]]) {
    if (cap.missing) return fail('transceiver-mismatch', `${cap.d.name} port ${port} has no transceiver module in it.`);
    if (!cap.speeds) return fail('connector-mismatch', `The cable does not fit ${cap.d.name} port ${port}.`);
  }
  if (new Set(cables.map((c) => c.connector)).size > 1) return fail('connector-mismatch', `The cables from ${pair} have different connectors.`);

  let limit = Infinity;
  if (cables[0].connector === 'lc') {
    const [m, n] = [capA.module, capB.module];
    if (m.mbps !== n.mbps) return fail('speed-mismatch', `${m.name} at ${A.name} and ${n.name} at ${B.name} run at different speeds. Both ends must match.`);
    if (m.wave !== n.wave) return fail('transceiver-mismatch', `${m.name} at ${A.name} and ${n.name} at ${B.name} use different wavelengths of light. Both ends must match.`);
    const wrong = chain.links.find((l) => l.cable !== m.fiber);
    if (wrong) return fail('fiber-type-mismatch', `${m.name} needs ${getCable(m.fiber).name}, but the cable is ${getCable(wrong.cable).name}.`, wrong.id);
    if (copperM > m.maxM) return fail('too-long', `The fibre from ${pair} is ${copperM} m. ${m.name} reaches ${m.maxM} m.`);
  } else {
    const max = cables[0].connector === 'rj45' ? COPPER_MAX_M : 7;
    if (copperM > max) return fail('too-long', `The copper run from ${pair} is ${copperM} m. The limit is ${max} m.`);
    limit = Math.min(...cables.map((c) => cableLimit(c, copperM)));
  }

  const forcedA = cfgA.speed === 'auto' ? null : cfgA.speed;
  const forcedB = cfgB.speed === 'auto' ? null : cfgB.speed;
  if (forcedA && forcedB && forcedA !== forcedB) return fail('speed-mismatch', `${A.name} ${chain.a.port} is fixed at ${speedText(forcedA)} and ${B.name} ${chain.b.port} at ${speedText(forcedB)}.`);
  const forced = forcedA ?? forcedB;
  let common = capA.speeds.filter((s) => capB.speeds.includes(s) && s <= limit && (!forced || s === forced));
  if (common.length === 0) {
    return fail('speed-mismatch', forced
      ? `${pair} is fixed at ${speedText(forced)}, which the other end or the cable cannot run.`
      : `${A.name} ${chain.a.port} and ${B.name} ${chain.b.port} have no speed in common.`);
  }
  if ((cfgA.duplex === 'half' || cfgB.duplex === 'half') && common.some((s) => s <= 100)) common = common.filter((s) => s <= 100);
  const agreed = Math.max(...common);
  const duplex = solveDuplex(cfgA, cfgB, agreed);
  const best = Math.min(Math.max(...capA.port.speeds), Math.max(...capB.port.speeds));

  const crimp = chain.links.find((l) => l.fault === 'bad-termination');
  const noisy = chain.links.find((l) => {
    const cable = getCable(l.cable);
    return cable.connector === 'rj45' && !cable.shielded && [l.a, l.b].some((e) => devs.get(e.dev).zone?.emi);
  });
  let rate = crimp || noisy ? Math.min(agreed, 100) : agreed;
  if (duplex.mismatch) rate *= 0.1;
  else if (duplex.a === 'half') rate *= 0.5;
  return {
    up: true, reason: 'ok', message: 'Link is up.', linkId: chain.id, mbps: rate, duplex: duplex.mismatch || duplex.a === 'half' ? 'half' : 'full', totalM: copperM,
    agreed, best, mismatch: duplex.mismatch ? duplex : null, crimp: crimp?.id ?? null, noisy: noisy?.id ?? null, pair,
  };
}

/** Runs layer 1. @returns {{power, supply, backed, states:Map<string, object>}} states are keyed by chain id */
export function solvePhysical(prep, down, issues) {
  const { power, supply } = solvePower(prep, down, issues);
  const backed = solveUps(prep, power, supply, issues);
  const downLinks = new Set(down.links ?? []);
  const states = new Map();
  for (const chain of prep.chains) {
    chain.setup ??= linkSetup(prep, chain);
    const state = { ...chain.setup, chain };
    states.set(chain.id, state);
    const off = (reason, message) => Object.assign(state, { up: false, reason, message, mbps: 0 });
    if (chain.links.some((l) => downLinks.has(l.id))) { off('cut', 'The cable is broken.'); state.failed = true; continue; }
    const dark = [chain.a, chain.b].find((e) => e && !power.get(e.dev).powered);
    if (chain.a && chain.b && dark) { off('no-power', `${prep.devs.get(dark.dev).name} has no power.`); continue; }
    if (!state.up && !['unplugged-far-end', 'port-disabled'].includes(state.reason)) issues.push(makeIssue('link-down', state.message, { linkId: state.linkId, deviceId: chain.a.dev, portId: chain.a.port }));
  }
  return { power, supply, backed, states };
}

/** Warnings about links that are up but unhealthy. Called after layer 2, since a guard may still shut a port. */
export function linkHealthIssues(prep, states, issues) {
  for (const s of states.values()) {
    if (!s.up) continue;
    const { chain } = s;
    const where = { linkId: chain.id, deviceId: chain.a.dev, portId: chain.a.port };
    if (s.mismatch) issues.push(makeIssue('duplex-mismatch', `${prep.devs.get(chain.a.dev).name} ${chain.a.port} runs ${s.mismatch.a} duplex and ${prep.devs.get(chain.b.dev).name} ${chain.b.port} runs ${s.mismatch.b} duplex. Expect collisions and very slow transfers. Set both ends to auto, or both to the same fixed values.`, where));
    if (s.crimp) issues.push(makeIssue('crc-errors', `Frames arrive damaged on the link from ${s.pair}. A plug on the cable is badly terminated.`, { ...where, linkId: s.crimp }));
    if (s.noisy) issues.push(makeIssue('emi', `The unshielded cable from ${s.pair} picks up noise from machinery. Use shielded cable or fibre.`, { ...where, linkId: s.noisy }));
    if (s.agreed < s.best && !s.crimp && !s.noisy) issues.push(makeIssue('speed-below-port', `${s.pair} runs at ${speedText(s.agreed)}. The ports could do ${speedText(s.best)}.`, where));
  }
}

const CONNECTOR_NAMES = { rj45: 'an RJ45 plug', lc: 'an LC fibre plug', dac10: 'an SFP+ plug', dac100: 'a QSFP28 plug' };

/** Why a cable cannot go into a port, or null when it fits. */
function plugProblem(device, portId, cable) {
  const port = getPort(device.model, portId);
  const spot = `${device.name || device.id} port ${portId}`;
  if (!port || port.hidden) return { reason: 'wrong-connector', message: 'That socket cannot be reached.' };
  const module = MODULE_DEFS[device.modules?.[portId]] ?? null;
  const wrong = (message) => ({ reason: 'wrong-connector', message });
  if (port.media === 'rj45') return cable.connector === 'rj45' ? null : wrong(`${spot} is an RJ45 socket. ${cable.name} has ${CONNECTOR_NAMES[cable.connector]}.`);
  if (cable.connector === 'dac10' || cable.connector === 'dac100') {
    const cage = cable.connector === 'dac10' ? 'sfp+' : 'qsfp28';
    if (port.media !== cage) return wrong(`${cable.name} fits ${cage.toUpperCase()} cages. ${spot} is ${port.media.toUpperCase()}.`);
    return module ? wrong(`Take the module out of ${spot} first. A direct attach cable has its own plug.`) : null;
  }
  if (port.media === 'qsfp28') return wrong(`${spot} takes a 100G direct attach cable.`);
  if (!module) return { reason: 'no-module', message: `${spot} is an empty cage. Fit a transceiver module first.` };
  return module.connector === cable.connector ? null : wrong(`${module.name} in ${spot} does not take ${CONNECTOR_NAMES[cable.connector]}.`);
}

/** Can this cable join these two ports? */
export function checkConnect(site, siteState, a, b, cableId) {
  const no = (reason, message, lengthM = 0) => ({ ok: false, reason, message, lengthM });
  const cable = getCable(cableId);
  const devA = siteState.devices[a?.dev];
  const devB = siteState.devices[b?.dev];
  if (!devA || !devB) return no('no-path', 'That device is no longer here.');
  if (a.dev === b.dev && a.port === b.port) return no('same-port', 'Both ends cannot go in the same port.');
  for (const [end, device] of [[a, devA], [b, devB]]) {
    const taken = Object.values(siteState.links).some((l) => [l.a, l.b].some((e) => e.dev === end.dev && e.port === end.port));
    if (taken) return no('occupied', `${device.name || end.dev} port ${end.port} already has a cable in it.`);
  }
  const problem = plugProblem(devA, a.port, cable) ?? plugProblem(devB, b.port, cable);
  if (problem) return no(problem.reason, problem.message);
  const run = cableRun(site, siteState, a, b);
  if (!run.ok) return no('no-path', 'There is no cable route between these two places.');
  return { ok: true, reason: null, message: '', lengthM: run.lengthM };
}

/** Can this model go on this mount? For racks, an omitted slot means the lowest that fits. */
export function canPlace(site, siteState, modelId, mountId, slot = null) {
  const no = (reason, message) => ({ ok: false, reason, message, slot: null });
  const model = getModel(modelId);
  const mount = getMount(site, mountId);
  if (!mount) return no('wrong-mount', 'There is nothing to fix it to here.');
  if (!model.mounts.includes(mount.kind)) return no('wrong-mount', `${model.name} cannot go here. It fits: ${model.mounts.join(', ')}.`);
  if (mount.accepts && !mount.accepts.includes(model.kind)) return no('wrong-mount', `${mount.name} is not meant for ${model.name}.`);
  const here = Object.values(siteState.devices).filter((d) => d.mount === mountId);
  if (mount.kind !== 'rack') return here.length ? no('occupied', `${here[0].name || here[0].id} is already there.`) : { ok: true, reason: null, message: '', slot: null };

  const units = mount.units ?? 12;
  const height = model.u ?? 1;
  const used = new Set();
  for (const d of here) for (let i = 0; i < (getModel(d.model).u ?? 1); i += 1) used.add((d.slot ?? 1) + i);
  const free = (from) => Array.from({ length: height }, (_, i) => from + i).every((s) => !used.has(s));
  if (slot === null || slot === undefined) {
    for (let s = 1; s + height - 1 <= units; s += 1) if (free(s)) return { ok: true, reason: null, message: '', slot: s };
    return no('no-room', `${mount.name} has no free space ${height}U high.`);
  }
  if (!Number.isInteger(slot) || slot < 1 || slot + height - 1 > units) return no('no-room', `${model.name} is ${height}U high and does not fit at that height.`);
  return free(slot) ? { ok: true, reason: null, message: '', slot } : no('occupied', 'Something is already in that slot.');
}
