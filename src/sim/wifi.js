/** Wi-Fi: signal strength, association, rates and interference. */
import { isEnterprise, isPskSecurity } from './config.js';
import { crossingAt, distance, PROP_SIZES, propCorners } from './geometry.js';
import { makeIssue } from './physical.js';
import { BANDS, WALL_LOSS_DB } from './vocab.js';

const TX_DBM = { '2.4': { low: 14, medium: 17, high: 20 }, 5: { low: 17, medium: 20, high: 23 } };
const LOSS_1M = { '2.4': 40, 5: 47 };
const BASE_RATE = { 20: 170, 40: 340, 80: 700 };
const QUALITY = [[-55, 1], [-60, 0.8], [-67, 0.6], [-70, 0.4], [-75, 0.2]];
const JOIN_RSSI = -75;
const WEAK_RSSI = -67;
const HEARD_RSSI = -80;
const RACKING_LOSS = 6;
const BLOCK_STARTS_5 = [149, 132, 116, 100, 52, 36];

/** Loss through walls and metal racking on a straight line between two points. */
export function obstacleLoss(site, from, to) {
  const p = [from[0], from[2]];
  const q = [to[0], to[2]];
  const heightAt = (t) => from[1] + (to[1] - from[1]) * t;
  let loss = 0;
  for (const wall of site.layout?.walls ?? []) {
    const t = crossingAt(p, q, wall.a, wall.b);
    if (t !== null && heightAt(t) < wall.h) loss += WALL_LOSS_DB[wall.mat] ?? 0;
  }
  for (const item of site.layout?.props ?? []) {
    if (item.type !== 'pallet-rack') continue;
    const corners = propCorners(item);
    const top = (item.pos[1] ?? 0) + PROP_SIZES['pallet-rack'].h * (item.scale ?? 1);
    if (corners.some((c, i) => {
      const t = crossingAt(p, q, c, corners[(i + 1) % 4]);
      return t !== null && heightAt(t) < top;
    })) loss += RACKING_LOSS;
  }
  return loss;
}

const received = (site, dbm, band, from, to) => dbm - LOSS_1M[band] - 30 * Math.log10(Math.max(distance(from, to), 1)) - obstacleLoss(site, from, to);

/** First and last 20 MHz channel number of the block a 5 GHz channel belongs to. */
function block5(channel, width) {
  const start = BLOCK_STARTS_5.find((s) => channel >= s) ?? 36;
  const n = width / 20;
  const first = start + Math.floor((channel - start) / 4 / n) * n * 4;
  return [first, first + (n - 1) * 4];
}

export function channelsOverlap(band, a, b) {
  if (band === '2.4') {
    const real = (w) => (w === 20 ? 22 : w);
    return 5 * Math.abs(a.channel - b.channel) < (real(a.width) + real(b.width)) / 2;
  }
  const [a0, a1] = block5(a.channel, a.width);
  const [b0, b1] = block5(b.channel, b.width);
  return a0 <= b1 && b0 <= a1;
}

function rateOf(width, rssi, interferers) {
  const quality = QUALITY.find(([floor]) => rssi >= floor)?.[1] ?? 0;
  return Math.round((BASE_RATE[width] ?? BASE_RATE[20]) * quality * 0.5 ** Math.min(interferers, 2));
}

/** Every transmitter in the building: powered access points first, then neighbours and noise sources. */
function transmitters(prep, powered) {
  const out = [];
  for (const d of prep.devs.values()) {
    if (!d.caps.has('wifi-ap') || !powered(d.id)) continue;
    for (const band of BANDS) {
      const radio = d.cfg.radios[band];
      if (radio.enabled) out.push({ ap: d, band, channel: radio.channel, width: radio.width, dbm: TX_DBM[band][radio.power] + (d.def.wifi.gainDb ?? 0), pos: d.pos, label: d.name });
    }
  }
  for (const rf of prep.site.layout?.rf ?? []) out.push({ ap: null, band: rf.band, channel: rf.channel, width: rf.width, dbm: rf.dbm, pos: rf.pos, label: rf.label });
  return out;
}

/** Why this client cannot sign in to this network, or null when it can. */
function signInProblem(client, ap, ssid, radius) {
  const { wifi } = client.cfg;
  if (['wpa3-sae', 'wpa3-enterprise'].includes(ssid.security) && !client.def.wifi.wpa3) return { reason: 'unsupported', message: `${client.name} cannot use WPA3, which ${ssid.name} requires.` };
  if (isEnterprise(ssid.security)) {
    if (!wifi.eap) return { reason: 'bad-auth', message: `${ssid.name} needs a user sign-in (802.1X), and ${client.name} is not set up for it.` };
    const problem = radius(ap.id);
    return problem ? { reason: 'no-radius', message: `${ap.name} cannot check sign-ins: ${problem}` } : null;
  }
  if ((isPskSecurity(ssid.security) || ssid.security === 'wep') && wifi.psk !== ssid.psk) return { reason: 'bad-auth', message: `${client.name} has the wrong Wi-Fi password for ${ssid.name}.` };
  return null;
}

/**
 * Joins clients to access points.
 * @param {(apId:string)=>string|null} radius  why an access point cannot reach a RADIUS server, or null
 * @param {(devId:string)=>boolean} wired  true when the client is using its cable instead
 */
export function solveWifi(prep, powered, wired, radius) {
  const sources = transmitters(prep, powered);
  const signal = (source, index, client) => {
    const key = `${source.ap?.id ?? `rf${index - sources.length}`}|${source.band}|${client.id}`;
    let value = prep.rssi.get(key);
    if (value === undefined) prep.rssi.set(key, value = Math.round(received(prep.site, source.dbm, source.band, source.pos, client.pos)));
    return value;
  };
  const table = {};
  const load = new Map();
  const overloaded = new Map();
  for (const client of prep.devs.values()) {
    if (!client.caps.has('wifi-client')) continue;
    const none = { associated: false, reason: 'no-ssid', message: '', apId: null, ssid: null, band: null, channel: null, rssi: null, mbps: 0, interferers: 0, active: false, vlan: null, isolation: false, security: null, overlapWith: [] };
    const entry = table[client.id] = { ...none, active: !wired(client.id) };
    const wanted = client.cfg.wifi.ssid;
    if (!powered(client.id)) { entry.message = `${client.name} is off.`; continue; }
    if (!wanted) { entry.message = `${client.name} has not been told which Wi-Fi network to join.`; continue; }
    const heard = sources.map((source, i) => ({ source, rssi: signal(source, i, client) }));
    const options = [];
    let problem = { rank: 0, reason: 'no-ssid', message: `${client.name} is looking for a Wi-Fi network called ${wanted}, and no access point offers it.` };
    const note = (rank, reason, message, extra = {}) => { if (rank > problem.rank) problem = { rank, reason, message, ...extra }; };
    heard.forEach(({ source, rssi }, i) => {
      const ssid = source.ap?.cfg.ssids.find((s) => s.name === wanted && s.bands.includes(source.band));
      if (!ssid) return;
      if (!client.def.wifi.bands.includes(source.band)) { note(1, 'unsupported', `${client.name} only has a ${client.def.wifi.bands.join(' and ')} GHz radio, and ${wanted} is not offered there.`); return; }
      if (rssi < JOIN_RSSI) { note(2, 'weak-signal', `${client.name} hears ${wanted} at only ${rssi} dBm, too weak to join. Move or add an access point.`, { rssi }); return; }
      const refused = signInProblem(client, source.ap, ssid, radius);
      if (refused) { note(3, refused.reason, refused.message, { rssi, apId: source.ap.id }); return; }
      const clash = heard.filter((other, j) => j !== i && other.source.ap?.id !== source.ap.id && other.source.band === source.band && other.rssi >= HEARD_RSSI && channelsOverlap(source.band, source, other.source));
      options.push({ source, ssid, rssi, clash, mbps: rateOf(source.width, rssi, clash.length) });
    });
    options.sort((x, y) => y.mbps - x.mbps || y.rssi - x.rssi);
    const pick = options.find((o) => (load.get(o.source.ap.id) ?? 0) < (o.source.ap.def.wifi.maxClients ?? Infinity));
    for (const o of options) {
      if (o === pick) break;
      overloaded.set(o.source.ap.id, o.source.ap);
    }
    if (!pick) {
      const best = options[0];
      if (best) Object.assign(entry, { reason: 'full', message: `${best.source.ap.name} already has its limit of ${best.source.ap.def.wifi.maxClients} clients.`, rssi: best.rssi });
      else Object.assign(entry, { reason: problem.reason, message: problem.message, rssi: problem.rssi ?? null });
      continue;
    }
    const { source, ssid } = pick;
    load.set(source.ap.id, (load.get(source.ap.id) ?? 0) + 1);
    Object.assign(entry, {
      associated: true, reason: null, message: '', apId: source.ap.id, ssid: ssid.name, ssidId: ssid.id, band: source.band, channel: source.channel, rssi: pick.rssi, mbps: pick.mbps,
      interferers: pick.clash.length, vlan: ssid.vlan, isolation: ssid.isolation, security: ssid.security, overlapWith: pick.clash.map((c) => c.source.label),
    });
  }
  return { table, overloaded: [...overloaded.values()] };
}

export function wifiIssues(prep, { table, overloaded }, issues) {
  const clashes = new Map();
  for (const [id, w] of Object.entries(table)) {
    const client = prep.devs.get(id);
    if (!w.active) continue;
    if (!w.associated) {
      if (w.reason === 'weak-signal') issues.push(makeIssue('weak-signal', w.message, { deviceId: id }));
      else if (['bad-auth', 'no-radius', 'unsupported'].includes(w.reason)) issues.push(makeIssue('wifi-auth-failed', w.message, { deviceId: id }));
      continue;
    }
    if (w.rssi < WEAK_RSSI) issues.push(makeIssue('weak-signal', `${client.name} hears ${prep.devs.get(w.apId).name} at ${w.rssi} dBm. Aim for ${WEAK_RSSI} dBm or stronger.`, { deviceId: id }));
    if (w.interferers) {
      const key = `${w.apId}|${w.band}`;
      if (!clashes.has(key)) clashes.set(key, { w, labels: new Set(), clients: 0 });
      const clash = clashes.get(key);
      clash.clients += 1;
      for (const label of w.overlapWith) clash.labels.add(label);
    }
  }
  for (const { w, labels, clients } of clashes.values()) {
    issues.push(makeIssue('channel-overlap', `${prep.devs.get(w.apId).name} on ${w.band} GHz channel ${w.channel} shares airtime with ${[...labels].join(', ')}. ${clients} client${clients === 1 ? ' is' : 's are'} slowed. Pick a channel that does not overlap.`, { deviceId: w.apId }));
  }
  for (const ap of overloaded) issues.push(makeIssue('ap-overloaded', `${ap.name} has reached its limit of ${ap.def.wifi.maxClients} clients. Add another access point.`, { deviceId: ap.id }));
  for (const d of prep.devs.values()) for (const ssid of d.cfg.ssids ?? []) {
    if (ssid.security === 'wep') issues.push(makeIssue('weak-wifi-security', `${ssid.name} on ${d.name} uses WEP, which is broken in minutes. Use WPA2 or WPA3.`, { deviceId: d.id }));
    else if (ssid.security === 'open' && !(ssid.captivePortal && ssid.isolation)) issues.push(makeIssue('weak-wifi-security', `${ssid.name} on ${d.name} is open: anyone nearby can join and nothing is encrypted. Use WPA2 or WPA3, or for visitors a captive portal with client isolation.`, { deviceId: d.id }));
  }
}

/** What an analyser would show at a point, strongest first. */
export function scanWifi(prep, powered, pos) {
  const out = [];
  for (const source of transmitters(prep, powered)) {
    const rssi = Math.round(received(prep.site, source.dbm, source.band, source.pos, pos));
    if (rssi < -95) continue;
    const base = { apId: source.ap?.id ?? null, label: source.label, band: source.band, channel: source.channel, width: source.width, rssi };
    if (!source.ap) out.push({ ...base, ssid: null, security: null });
    else for (const ssid of source.ap.cfg.ssids) if (ssid.bands.includes(source.band)) out.push({ ...base, ssid: ssid.hidden ? '(hidden)' : ssid.name, security: ssid.security });
  }
  return out.sort((x, y) => y.rssi - x.rssi);
}
