import { h } from './dom.js';
import { getModel, networkOf } from '../sim/index.js';
import { btn, devName, empty, itemDef, issueList, kv, portLabel, reasonText, section, speed, status } from './widgets.js';

const NW = 136; const NH = 46; const GAP = 16; const ROW = 112; const SUB = 58;
const HUES = ['#2D6A8E', '#A85C44', '#6B4E8E', '#7A8B2A', '#B07A18', '#2E7D5B', '#A33C6B', '#4C6259', '#3D7F8C', '#7C5A3A'];
const isPassive = (d) => getModel(d.model).caps.includes('passive');
/** Shortens a name but keeps a trailing number, which is often all that tells two devices apart. */
const cut = (s, n) => {
  if (s.length <= n) return s;
  const tail = / \d+$/.exec(s)?.[0] ?? '';
  return `${s.slice(0, n - 1 - tail.length).trimEnd()}\u2026${tail}`;
};

/** Follow a cable through patch panels, jacks and injectors to the next real device. */
function follow(st, byPort, dev, port) {
  const links = []; const via = [];
  let at = { dev, port };
  for (let i = 0; i < 12; i += 1) {
    const l = byPort.get(`${at.dev}:${at.port}`);
    if (!l || links.includes(l)) return null;
    links.push(l);
    const far = l.a.dev === at.dev && l.a.port === at.port ? l.b : l.a;
    const d = st.devices[far.dev];
    if (!d) return null;
    if (!isPassive(d)) return { end: far, links, via };
    via.push(d.id);
    const p = far.port;
    at = { dev: far.dev, port: p === 'in' ? 'out' : p === 'out' ? 'in' : p[0] === 'f' ? `b${p.slice(1)}` : `f${p.slice(1)}` };
  }
  return null;
}

/** Splits one tier into columns. Long tiers of end devices stack, everything else stays in a single row. */
function columns(row) {
  const depth = row[0].tier >= 4 && row.length > 7 ? Math.min(4, Math.ceil(row.length / 7)) : 1;
  const out = [];
  let open = null;
  for (const n of row) {
    if (n.kind === 'ap') { out.push([n]); continue; }
    if (!open || open.length >= depth || open[0].parent !== n.parent) { open = []; out.push(open); }
    open.push(n);
  }
  return out;
}

/** Devices, joined-up links and positions. Pure, so it can be reasoned about on its own. */
export function buildMap(st, analysis) {
  const byPort = new Map();
  for (const l of Object.values(st.links)) { byPort.set(`${l.a.dev}:${l.a.port}`, l); byPort.set(`${l.b.dev}:${l.b.port}`, l); }
  const nodes = new Map();
  for (const d of Object.values(st.devices)) if (!isPassive(d) && getModel(d.model).kind !== 'ups') nodes.set(d.id, { id: d.id, d, kind: getModel(d.model).kind, model: d.model });
  const edges = new Map();
  for (const key of byPort.keys()) {
    const [dev, port] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (!nodes.has(dev)) continue;
    const t = follow(st, byPort, dev, port);
    if (!t || t.end.dev === dev) continue;
    const mine = `${dev}:${port}`; const theirs = `${t.end.dev}:${t.end.port}`;
    if (mine > theirs) continue;
    const [a, b] = [dev, t.end.dev].sort();
    const id = `${a}|${b}`;
    if (!edges.has(id)) edges.set(id, { id, a, b, runs: [], wifi: false });
    const live = analysis.ports[mine];
    const states = t.links.map((l) => analysis.links[l.id]);
    edges.get(id).runs.push({
      from: { dev, port }, to: t.end, links: t.links, via: t.via, up: !!live?.up, mbps: live?.mbps ?? 0, reason: live?.reason ?? 'ok',
      errors: states.some((s) => s?.errors), blocked: states.some((s) => s?.stp === 'blocked'),
    });
  }
  for (const [client, w] of Object.entries(analysis.wifi)) {
    if (w.associated && nodes.has(client) && nodes.has(w.apId)) edges.set(`w|${client}`, { id: `w|${client}`, a: w.apId, b: client, runs: [], wifi: true, w });
  }
  const near = new Map([...nodes.keys()].map((id) => [id, new Set()]));
  for (const e of edges.values()) { near.get(e.a).add(e.b); near.get(e.b).add(e.a); }
  // Provider, gateways, switches (spines), leaves, then everything plugged in, then everything on Wi-Fi.
  const tier = (n) => {
    if (n.kind === 'isp') return 0;
    if (['router', 'firewall', 'wifi-router'].includes(n.kind)) return 1;
    if (n.model === 'sw-leaf') return 3;
    if (n.kind === 'switch' || n.kind === 'converter') return 2;
    return edges.has(`w|${n.id}`) ? 5 : 4;
  };
  const rows = [[], [], [], [], [], []];
  for (const n of nodes.values()) { n.tier = tier(n); rows[n.tier].push(n); }
  for (const n of nodes.values()) n.order = rows[n.tier].indexOf(n);
  // A few passes of "sit near what you are plugged into" keep the lines from crossing.
  const mean = (n) => { const v = [...near.get(n.id)].map((id) => nodes.get(id)).filter((x) => x.tier !== n.tier).map((x) => x.order / Math.max(1, rows[x.tier].length)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : n.order / Math.max(1, rows[n.tier].length); };
  for (let pass = 0; pass < 4; pass += 1) {
    for (const r of pass % 2 ? [...rows].reverse() : rows) { r.forEach((n) => { n.m = mean(n); }); r.sort((a, b) => a.m - b.m || a.id.localeCompare(b.id)); r.forEach((n, i) => { n.order = i; }); }
  }
  for (const n of nodes.values()) n.parent = [...near.get(n.id)].sort((a, b) => nodes.get(a).tier - nodes.get(b).tier)[0] ?? null;
  const used = rows.filter((r) => r.length).map(columns);
  const width = Math.max(720, Math.max(1, ...used.map((c) => c.length)) * (NW + GAP) + GAP);
  let y = 12;
  for (const cols of used) {
    const deep = Math.max(...cols.map((c) => c.length));
    cols.forEach((c, i) => c.forEach((n, k) => {
      n.x = ((i + 0.5) * width) / cols.length;
      // An access point sits at the foot of its row, so its clients hang straight below it.
      n.y = y + (n.kind === 'ap' ? deep - 1 : k) * SUB + NH / 2;
    }));
    y += (deep - 1) * SUB + ROW;
  }
  return { nodes, edges: [...edges.values()], width, height: y - ROW + NH + 14 };
}

export function subnetsOf(st, analysis) {
  const nets = new Map();
  for (const d of Object.values(analysis.devices)) {
    for (const i of Object.values(d.ifs)) {
      if (!i.ip || i.source === 'apipa') continue;
      const key = `${networkOf(i.ip, i.prefix)}/${i.prefix}`;
      if (!nets.has(key)) nets.set(key, { key, members: [], vlan: null });
      const n = nets.get(key); n.members.push(d.id); if (i.vlan) n.vlan = i.vlan;
    }
  }
  return [...nets.values()].sort((a, b) => b.members.length - a.members.length).map((n, i) => ({ ...n, color: HUES[i % HUES.length] }));
}

export function netmapPanel(ctx, params = {}) {
  const { game } = ctx;
  let sel = params.deviceId ?? null;
  let selEdge = null;
  let zoom = 1;
  let cacheKey = null; let map = null;

  const hostIp = (a, n) => { const ifs = Object.values(a.devices[n.id]?.ifs ?? {}); return ifs.find((i) => i.up && i.ip) ?? ifs.find((i) => i.ip) ?? null; };

  /** The line of one edge, and its label, which is drawn later so that no line runs over it. */
  function edgeView(e, labels) {
    const p = map.nodes.get(e.a); const q = map.nodes.get(e.b);
    const [top, low] = p.y <= q.y ? [p, q] : [q, p];
    const hot = sel === e.a || sel === e.b || selEdge === e.id;
    const flat = top.tier === low.tier;
    const y1 = top.y + NH / 2; const y2 = flat ? low.y + NH / 2 : low.y - NH / 2;
    const d = flat ? `M${top.x} ${y1}C${top.x} ${y1 + 34} ${low.x} ${y2 + 34} ${low.x} ${y2}` : `M${top.x} ${y1}L${low.x} ${y2}`;
    const mid = [(top.x + low.x) / 2, flat ? y1 + 26 : (y1 + y2) / 2];
    if (e.wifi && hot) labels.push(tag(mid, speed(e.w.mbps)));
    if (e.wifi) return h('g', { key: e.id, class: 'edge wifi' }, h('path', { d, class: `line${hot ? ' hot' : ''}` }));
    const up = e.runs.filter((r) => r.up && !r.blocked); const down = e.runs.filter((r) => !r.up); const blocked = e.runs.filter((r) => r.blocked && r.up);
    const tone = !up.length && !blocked.length ? 'down' : !up.length ? 'blocked' : e.runs.some((r) => r.errors) || down.length ? 'slow' : 'up';
    const mbps = up.reduce((s, r) => s + r.mbps, 0);
    const infra = p.tier < 4 && q.tier < 4;
    const text = tone === 'down' ? '\u2715 down' : tone === 'blocked' ? 'standby' : `${speed(mbps)}${up.length > 1 ? ` (${up.length} links)` : ''}${blocked.length ? `, ${blocked.length} standby` : ''}`;
    if (infra || hot || tone === 'down') labels.push(tag(mid, text, tone));
    return h('g', { key: e.id, class: `edge ${tone}`, onclick: () => { selEdge = e.id; sel = null; ctx.render(); } },
      h('path', { d, class: 'grab' }), h('path', { d, class: `line${hot ? ' hot' : ''}`, 'stroke-width': mbps >= 100000 ? 6 : mbps >= 10000 ? 4 : 2 }),
      h('title', null, `${devName(game.siteState(), e.a)} to ${devName(game.siteState(), e.b)}: ${text}`));
  }
  const tag = ([x, y], text, tone = '') => { const w = text.length * 6.4 + 10; return h('g', { class: `edge-tag ${tone}` }, h('rect', { x: x - w / 2, y: y - 9, width: w, height: 18 }), h('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11.5 }, text)); };

  function nodeView(n, a, nets) {
    const live = a.devices[n.id]; const i = hostIp(a, n);
    const net = i && nets.find((x) => x.members.includes(n.id));
    const bad = live && !live.powered ? 'no power' : i?.source === 'apipa' ? 'no DHCP' : a.issues.some((x) => x.deviceId === n.id && x.severity === 'error') ? 'fault' : null;
    const pick = () => { sel = n.id; selEdge = null; ctx.render(); };
    return h('g', { key: n.id, class: `node${sel === n.id ? ' sel' : ''}${bad ? ' bad' : ''} ${n.tier < 4 || n.kind === 'ap' ? 'infra' : ''}`, transform: `translate(${n.x - NW / 2} ${n.y - NH / 2})`, tabindex: 0, role: 'button', 'data-node': n.id, 'aria-label': `${n.d.name}, ${itemDef(n.model)?.def.name}${bad ? `, ${bad}` : ''}`, onclick: pick, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } },
      h('rect.box', { width: NW, height: NH }), h('rect', { width: 6, height: NH, fill: net ? net.color : '#B9C8B8' }),
      h('text', { x: 13, y: 18, 'font-size': 12.5, 'font-weight': 600 }, cut(n.d.name, 17)), h('text.sub', { x: 13, y: 35, 'font-size': 11 }, bad ? `\u2715 ${bad}` : i ? `${i.ip}/${i.prefix}` : n.kind === 'switch' ? 'switch' : 'no address'), h('title', null, n.d.name));
  }

  function details(a, st, nets) {
    if (selEdge) {
      const e = map.edges.find((x) => x.id === selEdge);
      if (e) return section(`${devName(st, e.a)} to ${devName(st, e.b)}`, e.runs.map((r, i) => h('div.card', { key: i }, kv([
        ['Ports', `${portLabel(st, r.from.dev, r.from.port)} to ${portLabel(st, r.to.dev, r.to.port)}`], ['Cable', [...new Set(r.links.map((l) => itemDef(l.cable)?.def.name))].join(', ')], ['Length', `${r.links.reduce((s, l) => s + l.lengthM, 0)} m`],
        r.via.length ? ['Through', r.via.map((v) => devName(st, v)).join(', ')] : null, ['State', r.blocked ? status('off', 'Standby (spanning tree)') : r.up ? status(r.errors ? 'warn' : 'ok', speed(r.mbps)) : status('bad', reasonText(r.reason))]]),
      btn('Test cable', () => ctx.go('tester', { linkId: r.links[0].id }), { small: true }))));
    }
    const n = sel && map.nodes.get(sel);
    if (n) {
      const ifs = Object.values(a.devices[n.id]?.ifs ?? {}).filter((i) => i.ip || i.up);
      const issues = a.issues.filter((i) => i.deviceId === n.id);
      return [section(n.d.name, h('p.dim', null, itemDef(n.model)?.def.name),
        ifs.length ? kv(ifs.map((i) => [i.ifId, [h('span.mono', null, i.ip ? `${i.ip}/${i.prefix}` : 'no address'), i.vlan ? ` VLAN ${i.vlan}` : '', i.up ? '' : ' (down)']])) : null,
        a.devices[n.id]?.gateway ? kv([['gateway', h('span.mono', null, a.devices[n.id].gateway)]]) : null,
        h('div.row.tight', null, btn('Open', () => ctx.go('device', { deviceId: n.id }), { small: true, primary: true, action: 'open-device' }), getModel(n.model).caps.includes('unmanaged') ? null : btn('Terminal', () => ctx.go('terminal', { deviceId: n.id }), { small: true }))),
      issues.length ? section('Problems', issueList(issues)) : null];
    }
    return null;
  }

  return {
    title: 'Network map', size: 'full tall', where: () => ({ deviceId: sel }),
    view() {
      const st = game.siteState();
      if (!st || !Object.keys(st.devices).length) return h('div.sheet-body', null, empty('No devices on this site yet.'));
      const a = game.analysis();
      const key = `${st.siteId}:${st.rev}`;
      if (key !== cacheKey) { map = buildMap(st, a); cacheKey = key; }
      const nets = subnetsOf(st, a);
      const labels = [];
      return h('div.sheet-body.map-body', null,
        h('div.map-scroll', { tabindex: 0, role: 'group', 'aria-label': 'Diagram' }, h('svg.netmap', { viewBox: `0 0 ${map.width} ${map.height}`, style: { width: `${Math.round(zoom * 100)}%`, 'min-width': `${Math.round(map.width * 0.62 * zoom)}px` } },
          map.edges.map((e) => edgeView(e, labels)), labels, [...map.nodes.values()].map((n) => nodeView(n, a, nets)))),
        h('aside.map-side', null,
          h('div.row.tight', { role: 'group', 'aria-label': 'Zoom' }, btn('\u2212', () => { zoom = Math.max(0.6, zoom - 0.2); ctx.render(); }, { small: true, label: 'Zoom out' }), h('span.mono', null, `${Math.round(zoom * 100)}%`), btn('+', () => { zoom = Math.min(2.4, zoom + 0.2); ctx.render(); }, { small: true, label: 'Zoom in' })),
          details(a, st, nets) ?? h('p.dim', null, 'Choose a device or a line for details.'),
          section('Subnets', nets.length ? h('ul.net-legend', null, nets.map((n) => h('li', { key: n.key }, h('i.swatch', { style: { background: n.color } }), h('span.mono', null, n.key), h('small', null, `${n.vlan ? `VLAN ${n.vlan}, ` : ''}${new Set(n.members).size} on it`)))) : h('p.dim', null, 'No addresses in use yet.')),
          section('Lines', h('ul.line-legend', null, h('li', null, h('i.up', null), 'Up'), h('li', null, h('i.slow', null), 'Up, with errors or a dead member'), h('li', null, h('i.down', null), 'Down'), h('li', null, h('i.blocked', null), 'Standby'), h('li', null, h('i.wifi', null), 'Wi-Fi')))));
    },
  };
}
