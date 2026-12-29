// Interfaces, routing, DHCP, DNS, NAT, access rules and VPN.
import { h } from './dom.js';
import { DNS_TYPES, ENCRYPTION, formatIp, getModel, getPorts, IKE_VERSIONS, isValidIp, networkOf, newId, parseIp, SERVICES, broadcastOf } from '../sim/index.js';
import { NUM, subnetText } from './device-form.js';
import { vlanName } from './device-l2.js';
import { btn, devName, empty, portLabel, reasonText, section, status } from './widgets.js';

const TUN = /^tun\d$/;
const enc = { '3des': '3DES (old, avoid)', aes128: 'AES-128', aes256: 'AES-256' };
const vlanOf = (ifId) => { const m = /^(?:vlan|.+\.)(\d+)$/.exec(ifId); return m ? Number(m[1]) : null; };

/** Interfaces that exist in the draft, in a sensible order. */
export function ifaceIds(cfg) {
  const rank = (id) => (id === 'lo0' ? 3 : TUN.test(id) ? 2 : id.startsWith('vlan') ? 1 : 0);
  return Object.keys(cfg.l3 ?? {}).filter((id) => cfg.l3[id]).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }));
}
export function ifaceLabel(cfg, id) {
  const v = vlanOf(id);
  const name = v ? vlanName(cfg, v) : null;
  const ip = cfg.l3?.[id]?.ip;
  return `${id}${name && name !== 'default' ? ` ${name}` : ''}${ip ? ` (${ip}/${cfg.l3[id].prefix})` : cfg.l3?.[id]?.dhcp ? ' (DHCP)' : ''}`;
}
const ifOptions = (cfg) => ifaceIds(cfg).map((id) => [id, ifaceLabel(cfg, id)]);
const locked = (dev, ...kids) => h('fieldset.plain-set', { disabled: dev.device.locked }, kids);
const removeBtn = (label, fn) => btn('Remove', fn, { small: true, quiet: true, label });

function liveLine(dev, ifId) {
  const live = dev.ctx.game.analysis().devices[dev.device.id]?.ifs?.[ifId];
  if (!live) return null;
  return h('p.live', null, h('span', null, 'Right now: '), live.up ? status('ok', 'up') : status('bad', 'down'), ' ',
    live.ip ? h('span.mono', null, `${live.ip}/${live.prefix}`) : 'no address', live.source === 'dhcp' ? ' from DHCP' : live.source === 'apipa' ? ' (self-assigned, no DHCP answer)' : '', live.vrrpMaster ? ', VRRP master' : '');
}

/** One interface: how it gets an address, plus relay and VRRP. */
function ifCard(dev, ifId, title, o = {}) {
  const { f } = dev;
  const c = f.draft.l3[ifId];
  const how = !c ? 'none' : c.dhcp ? 'dhcp' : 'static';
  const path = (...k) => ['l3', ifId, ...k];
  const setHow = (v) => f.edit((d) => { d.l3[ifId] = v === 'none' ? null : { ...(d.l3[ifId] ?? f.iface(ifId)), dhcp: v === 'dhcp', ip: v === 'dhcp' ? null : d.l3[ifId]?.ip ?? null }; });
  const has = (cap) => dev.model.caps.includes(cap);
  const options = [...(o.canBeNone ? [['none', o.noneText ?? 'No address']] : []), ['static', 'Set by hand (static)'], ['dhcp', 'Ask a DHCP server']];
  return h('div', { class: `card${dev.focusIf === ifId ? ' focus-card' : ''}`, key: ifId, 'data-if': ifId },
    h('div.card-head', null, h('h4', null, title), o.sub ? h('span.dim', null, o.sub) : null, o.onRemove ? removeBtn(`Remove interface ${ifId}`, o.onRemove) : null),
    h('div.form-grid.if-grid', null,
      o.noDhcp ? null : f.select(path('how'), 'Address', options.map((x) => x), { value: how, set: setHow, class: 'how', key: 'how' }),
      c && !c.dhcp ? [f.text(path('ip'), 'IP address', { nullable: true, placeholder: '10.0.0.1', key: 'ip' }), f.prefix(path('prefix'), 'Subnet mask', { key: 'pf' })] : null),
    c && !c.dhcp && c.ip && subnetText(c.ip, c.prefix) ? h('p.calc', null, subnetText(c.ip, c.prefix)) : null,
    c && !dev.model.caps.includes('host') && (has('l3')) && !TUN.test(ifId) && ifId !== 'lo0' ? h('details.more', null, h('summary', null, 'DHCP relay', has('vrrp') ? ' and gateway redundancy' : '', c.helper || c.vrrp ? ' (in use)' : ''),
      h('div.form-grid', null, f.text(path('helper'), 'DHCP relay (IP helper)', { nullable: true, placeholder: 'none', hint: 'Passes DHCP requests on to a server in another subnet.' }),
        has('vrrp') ? h('div.field.toggle', null, h('label.check', null, h('input', { type: 'checkbox', checked: !!c.vrrp, onchange: (e) => f.edit((d) => { d.l3[ifId].vrrp = e.target.checked ? { group: 1, vip: '', priority: 100 } : null; }) }), h('span', null, 'Share a gateway address (VRRP)')), h('p.hint-text', null, 'Two routers answer for one virtual IP.')) : null,
        c.vrrp ? [f.num(path('vrrp', 'group'), 'VRRP group'), f.text(path('vrrp', 'vip'), 'Virtual IP'), f.num(path('vrrp', 'priority'), 'Priority', { hint: 'Highest wins. Default 100.' })] : null)) : null,
    liveLine(dev, ifId));
}

export function interfacesTab(dev) {
  const { f, ctx, model, local } = dev;
  const cfg = f.draft;
  const has = (cap) => model.caps.includes(cap);
  const ports = getPorts(model.id).filter((p) => !p.hidden);
  const err = local.ifErr;

  if (has('host')) {
    const nics = Object.keys(cfg.l3);
    const anyStatic = nics.some((id) => cfg.l3[id] && !cfg.l3[id].dhcp);
    const second = ports.filter((p) => !nics.includes(p.id) || !cfg.l3[p.id]);
    return locked(dev,
      nics.length > 1 && cfg.l3.wlan0 ? h('p.explain', null, 'The wired port is used when it has a link. Otherwise the device uses Wi-Fi.') : null,
      h('div.cards', null, nics.filter((id) => cfg.l3[id]).map((id) => ifCard(dev, id, id === 'wlan0' ? 'Wi-Fi (wlan0)' : `Network port (${id})`, id !== nics[0] && id !== 'wlan0' ? { onRemove: () => f.edit((d) => { delete d.l3[id]; }) } : {}))),
      second.length ? h('div.row', null, second.map((p) => btn(`Use port ${p.id}`, () => f.edit((d) => { d.l3[p.id] = { ...f.iface(p.id), dhcp: true }; }), { small: true, key: p.id }))) : null,
      section('Gateway and DNS', h('p.explain', null, anyStatic ? 'The gateway is the way out of the subnet. DNS servers turn names into addresses.' : 'Leave these empty and the DHCP server fills them in.'),
        h('div.form-grid', null, f.text('gateway', 'Default gateway', { nullable: true, placeholder: anyStatic ? '10.0.0.1' : 'from DHCP', hint: 'Must be inside this device\u2019s own subnet.' }), f.ips('dnsServers', 'DNS servers', { placeholder: anyStatic ? '10.0.0.1, 1.1.1.1' : 'from DHCP', hint: 'Separate several with commas.' })),
        nowUsing(dev)));
  }

  const addSub = (portId) => {
    const text = String(local[`sub-${portId}`] ?? '').trim();
    if (!NUM.test(text) || +text < 1 || +text > 4094) { local.ifErr = 'Enter a VLAN number from 1 to 4094.'; ctx.render(); return; }
    const id = `${portId}.${+text}`;
    if (cfg.l3[id]) { local.ifErr = `${id} already exists.`; ctx.render(); return; }
    local.ifErr = null; local[`sub-${portId}`] = '';
    f.edit((d) => { d.l3[id] = f.iface(id); });
  };
  const subs = (portId) => Object.keys(cfg.l3).filter((id) => id.startsWith(`${portId}.`) && cfg.l3[id]).sort((a, b) => vlanOf(a) - vlanOf(b));
  const routed = ports.filter((p) => cfg.ports[p.id]?.mode === 'routed');
  const svis = Object.keys(cfg.l3).filter((id) => id.startsWith('vlan') && cfg.l3[id]).sort((a, b) => vlanOf(a) - vlanOf(b));
  const canSvi = has('svi') || has('l2');
  const mgmtOnly = has('l2') && !has('l3');

  return locked(dev,
    err ? h('p.err', { role: 'alert' }, '\u2715 ', err) : null,
    canSvi ? section(mgmtOnly ? 'Management address' : has('l2') ? 'VLAN interfaces (SVIs)' : 'Inside address',
      h('p.explain', null, mgmtOnly ? 'The address you use to manage this device. It needs one before syslog, SNMP or RADIUS can work.' : has('l2') ? 'An address inside a VLAN. It is the default gateway for everyone in that VLAN.' : 'The router\u2019s own address on the home network. LAN ports and Wi-Fi share it.'),
      h('div.cards', null, svis.map((id) => ifCard(dev, id, id, { sub: [vlanName(cfg, vlanOf(id)), cfg.vlans && !cfg.vlans.some((v) => v.id === vlanOf(id)) && model.kind === 'switch' ? 'VLAN is not in the VLAN list' : null].filter(Boolean).join('. '), onRemove: has('l2') ? () => f.edit((d) => { d.l3[id] = null; }) : null }))),
      has('l2') ? h('div.add-row', null, h('div.field', null, h('label', { for: 'svi-v' }, 'Add an address in VLAN'),
        h('input', { id: 'svi-v', class: 'mono short', inputmode: 'numeric', autocomplete: 'off', value: local.svi ?? '', placeholder: '20', list: 'svi-l', oninput: (e) => { local.svi = e.target.value; local.ifErr = null; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addSvi(); } } }), h('datalist', { id: 'svi-l' }, cfg.vlans.map((v) => h('option', { key: v.id, value: v.id }, v.name)))),
      btn('Add', addSvi, { action: 'add-svi' })) : null) : null,
    routed.length && has('l3') ? section('Routed ports',
      has('subif') ? h('p.explain', null, 'Give a port an address, or split it into one subinterface per VLAN when it faces a trunk (router on a stick).') : null,
      h('div.cards', null, routed.map((p) => h('div.port-group', { key: p.id }, ifCard(dev, p.id, `Port ${p.id}`, { canBeNone: true, noneText: has('subif') ? 'None (or VLANs only)' : 'None', sub: peerText(dev, p.id) }),
        has('subif') ? h('div.subs', null, subs(p.id).map((id) => ifCard(dev, id, id, { sub: `VLAN ${vlanOf(id)}, tagged`, onRemove: () => f.edit((d) => { d.l3[id] = null; }) })),
          h('div.add-row.slim', null, h('label', { for: `sub-${p.id}` }, 'Add VLAN'), h('input', { id: `sub-${p.id}`, class: 'mono short', inputmode: 'numeric', autocomplete: 'off', placeholder: '20', value: local[`sub-${p.id}`] ?? '', oninput: (e) => { local[`sub-${p.id}`] = e.target.value; local.ifErr = null; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(p.id); } } }), btn('Add subinterface', () => addSub(p.id), { small: true, action: `add-sub:${p.id}` }))) : null)))) : null,
    has('l3') && has('ospf') ? section('Loopback', cfg.l3.lo0 ? h('div.cards', null, ifCard(dev, 'lo0', 'lo0', { noDhcp: true, sub: 'Always up', onRemove: () => f.edit((d) => { d.l3.lo0 = null; }) })) : h('div.row', null, btn('Add loopback lo0', () => f.edit((d) => { d.l3.lo0 = { ...f.iface('lo0'), prefix: 32 }; }), { small: true }), h('span.dim', null, 'An address that never goes down. Handy as a router ID.'))) : null,
    'gateway' in cfg ? section('Way out', h('div.form-grid', null, f.text('gateway', 'Default gateway', { nullable: true, placeholder: 'from DHCP', hint: 'Only used for this device\u2019s own traffic.' }))) : null,
    model.caps.includes('l3') && has('l2') && !routed.length ? h('p.explain', null, 'To give a port its own address, set its mode to Routed on the Ports tab.') : null);

  function addSvi() {
    const text = String(local.svi ?? '').trim();
    if (!NUM.test(text) || +text < 1 || +text > 4094) { local.ifErr = 'Enter a VLAN number from 1 to 4094.'; ctx.render(); return; }
    const id = `vlan${+text}`;
    if (cfg.l3[id]) { local.ifErr = `${id} already exists.`; ctx.render(); return; }
    local.ifErr = null; local.svi = '';
    f.edit((d) => { d.l3[id] = f.iface(id); });
  }
}

function peerText(dev, portId) {
  const p = dev.ctx.game.analysis().ports[`${dev.device.id}:${portId}`];
  const st = dev.ctx.game.siteState();
  return p?.peer ? `to ${devName(st, p.peer.dev)} ${portLabel(st, p.peer.dev, p.peer.port)}` : p?.linkId ? '' : 'nothing plugged in';
}

function nowUsing(dev) {
  const live = dev.ctx.game.analysis().devices[dev.device.id];
  if (!live) return null;
  return h('p.live', null, 'Right now: gateway ', h('span.mono', null, live.gateway ?? 'none'), ', DNS ', h('span.mono', null, live.dns?.length ? live.dns.join(', ') : 'none'));
}

export function routingTab(dev) {
  const { f, ctx, model, device } = dev;
  const cfg = f.draft;
  const st = ctx.game.siteState();
  const a = ctx.game.analysis();
  const tunnels = (cfg.tunnels ?? []).map((t) => t.id);
  const addRoute = (r = {}) => f.edit((d) => d.routes.push({ id: newId('route', d.routes), dst: '', prefix: 24, via: '', distance: 1, ...r }));
  const PROTO = { connected: 'Connected', static: 'Static', ospf: 'OSPF', dhcp: 'From DHCP' };
  const live = a.routes[device.id] ?? [];
  return [locked(dev,
    section('Static routes',
      h('p.explain', null, 'Tell the router where to send traffic for networks it is not plugged into. 0.0.0.0/0 means everything else, usually the internet.'),
      cfg.routes.length ? h('table.grid.form-table', null, h('thead', null, h('tr', null, h('th', null, 'Destination network'), h('th', null, 'Mask'), h('th', null, 'Next hop'), h('th', null, 'Distance'), h('th', null, ''))),
        h('tbody', null, cfg.routes.map((r, i) => h('tr', { key: r.id },
          h('td', null, f.text(`routes.${i}.dst`, 'Destination network', { bare: true, placeholder: '10.30.0.0' })),
          h('td', null, f.prefix(`routes.${i}.prefix`, 'Mask', { bare: true, min: 0 })),
          h('td', null, f.text(`routes.${i}.via`, 'Next hop', { bare: true, placeholder: '10.0.0.2', list: tunnels.map((t) => [t, 'VPN tunnel']) })),
          h('td', null, f.num(`routes.${i}.distance`, 'Administrative distance', { bare: true })),
          h('td', null, removeBtn('Remove route', () => f.edit((d) => { d.routes.splice(i, 1); }))))))) : empty('No static routes.'),
      h('div.row', null, btn('Add route', () => addRoute(), { small: true, action: 'add-route' }), btn('Add default route', () => addRoute({ dst: '0.0.0.0', prefix: 0 }), { small: true, action: 'add-default-route' })),
      cfg.routes.length ? h('p.hint-text', null, 'Lowest distance wins. A second default route with a higher distance is a backup (floating static).', tunnels.length ? ` Next hop can also be a tunnel: ${tunnels.join(', ')}.` : '') : null),
    model.caps.includes('ospf') ? section('OSPF',
      f.toggle('ospf.enabled', 'Share routes with neighbouring routers using OSPF'),
      cfg.ospf.enabled ? [
        h('div.form-grid', null, f.text('ospf.routerId', 'Router ID', { placeholder: 'automatic', hint: 'Looks like an IP address. Must be different on every router.' }), f.toggle('ospf.originateDefault', 'Tell neighbours I am the way to the internet', { hint: 'Only while this router has a default route itself.' })),
        ifaceIds(cfg).length ? h('table.grid.form-table', null, h('thead', null, h('tr', null, h('th', null, 'Interface'), h('th', null, 'Take part'), h('th', null, 'Area'), h('th', null, 'Passive'), h('th', null, 'Cost'))),
          h('tbody', null, ifaceIds(cfg).map((id) => {
            const o = cfg.ospf.interfaces[id];
            return h('tr', { key: id }, h('td.mono', null, ifaceLabel(cfg, id)),
              h('td', null, h('input', { type: 'checkbox', checked: !!o, 'aria-label': `Run OSPF on ${id}`, onchange: (e) => f.edit((d) => { if (e.target.checked) d.ospf.interfaces[id] = { area: 0, passive: false, cost: null }; else delete d.ospf.interfaces[id]; }) })),
              h('td', null, o ? f.num(['ospf', 'interfaces', id, 'area'], `Area for ${id}`, { bare: true }) : null),
              h('td', null, o ? h('input', { type: 'checkbox', checked: o.passive, 'aria-label': `${id} is passive`, onchange: (e) => f.set(['ospf', 'interfaces', id, 'passive'], e.target.checked) }) : null),
              h('td', null, o ? f.num(['ospf', 'interfaces', id, 'cost'], `Cost for ${id}`, { bare: true, nullable: true, placeholder: 'auto' }) : null));
          }))) : empty('Give an interface an address first.'),
        h('p.hint-text', null, 'Passive: the subnet is advertised, but no neighbours are looked for. Use it where only end devices live.')] : null) : null),
  section('What the router knows now',
    device.config.ospf?.enabled ? h('p', null, 'OSPF neighbours: ', (a.ospfNeighbors[device.id] ?? []).length ? (a.ospfNeighbors[device.id]).map((n) => `${devName(st, n.dev)} on ${n.ifId}`).join(', ') : 'none') : null,
    live.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Network'), h('th', null, 'Learned from'), h('th', null, 'Next hop'), h('th', null, 'Out of'), h('th', null, 'Distance / metric'))),
      h('tbody', null, live.map((r, i) => h('tr', { key: i }, h('td.mono', null, `${r.dst}/${r.prefix}`), h('td', null, PROTO[r.proto]), h('td.mono', null, r.via ?? 'direct'), h('td.mono', null, r.ifId), h('td.mono', null, `${r.distance} / ${r.metric ?? 0}`))))) : empty('The routing table is empty.'))];
}

export function dhcpTab(dev) {
  const { f, ctx, device, local } = dev;
  const cfg = f.draft;
  const st = ctx.game.siteState();
  const leases = ctx.game.analysis().leases.filter((l) => l.serverId === device.id);
  const clients = Object.values(st.devices).filter((d) => ['endpoint', 'server'].includes(getModel(d.model).kind)).map((d) => [d.id, d.name]);
  const sources = ifaceIds(cfg).filter((id) => isValidIp(cfg.l3[id].ip) && cfg.l3[id].prefix <= 30 && !TUN.test(id) && id !== 'lo0');
  const poolFrom = (id) => {
    const c = cfg.l3[id];
    const net = networkOf(c.ip, c.prefix); const n = parseIp(net); const end = parseIp(broadcastOf(c.ip, c.prefix)) - 1;
    const router = !dev.model.caps.includes('host');
    // Skip the low addresses, which are usually kept for gateways and static devices.
    const skip = Math.min(10, Math.max(1, Math.floor((end - n) / 8)));
    let start = n + skip; if (start === parseIp(c.ip)) start += 1;
    return { network: net, prefix: c.prefix, start: formatIp(start), end: formatIp(end), gateway: router ? c.ip : cfg.gateway, dns: [cfg.dns?.enabled || router ? c.ip : '1.1.1.1'] };
  };
  const add = (p = {}) => f.edit((d) => { d.dhcp.enabled = true; d.dhcp.pools.push({ id: newId('pool', d.dhcp.pools), network: '', prefix: 24, start: '', end: '', gateway: null, dns: [], leaseHours: 24, reservations: [], ...p }); });
  return [locked(dev,
    h('p.explain', null, 'Hands out addresses automatically. One pool per subnet. The server needs an address in the subnet, or a DHCP relay pointing to it.'),
    f.toggle('dhcp.enabled', 'DHCP server is on'),
    h('div.cards.one', null, cfg.dhcp.pools.map((p, i) => {
      const at = `dhcp.pools.${i}`;
      return h('div.card', { key: p.id }, h('div.card-head', null, h('h4', null, `Pool ${i + 1}`), h('span.dim', null, isValidIp(p.network) ? `${p.network}/${p.prefix}` : 'not finished'), removeBtn(`Remove pool ${i + 1}`, () => f.edit((d) => { d.dhcp.pools.splice(i, 1); }))),
        h('div.form-grid.three', null,
          f.text(`${at}.network`, 'Network', { placeholder: '10.20.0.0' }), f.prefix(`${at}.prefix`, 'Subnet mask', { maxPrefix: 30 }), f.num(`${at}.leaseHours`, 'Lease time (hours)'),
          f.text(`${at}.start`, 'First address', { placeholder: '10.20.0.10' }), f.text(`${at}.end`, 'Last address', { placeholder: '10.20.0.126' }), h('div.field.count-field', null, h('span.lab', null, 'Addresses to give out'), h('b.mono', null, poolSize(p))),
          f.text(`${at}.gateway`, 'Default gateway', { nullable: true, placeholder: 'none', hint: 'The router\u2019s address in this subnet.' }), f.ips(`${at}.dns`, 'DNS servers', { placeholder: 'none' })),
        h('div.reserve', null, h('span.lab', null, 'Reservations'), p.reservations.length ? null : h('span.dim', null, ' None. A reservation always gives one device the same address.'),
          p.reservations.map((r, n) => h('div.row.tight', { key: n }, f.select(`${at}.reservations.${n}.deviceId`, 'Device', clients, { bare: true }), f.text(`${at}.reservations.${n}.ip`, 'Reserved address', { bare: true, placeholder: '10.20.0.5' }), removeBtn('Remove reservation', () => f.edit((d) => { d.dhcp.pools[i].reservations.splice(n, 1); })))),
          btn('Add reservation', () => f.edit((d) => { d.dhcp.pools[i].reservations.push({ deviceId: clients[0]?.[0] ?? '', ip: '' }); }), { small: true, quiet: true, disabled: !clients.length })));
    })),
    h('div.row', null, btn('Add empty pool', () => add(), { small: true, action: 'add-pool' }),
      sources.length ? [h('label', { for: 'pool-src', class: 'inline' }, 'or start from interface'), h('select', { id: 'pool-src', value: local.poolSrc ?? sources[0], onchange: (e) => { local.poolSrc = e.target.value; } }, sources.map((id) => h('option', { key: id, value: id }, ifaceLabel(cfg, id)))), btn('Fill in for me', () => add(poolFrom(sources.includes(local.poolSrc) ? local.poolSrc : sources[0])), { small: true, action: 'pool-from-if' })] : null)),
  section('Leases now', leases.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Device'), h('th', null, 'Address'))), h('tbody', null, leases.map((l) => h('tr', { key: l.deviceId + l.ip }, h('td', null, devName(st, l.deviceId)), h('td.mono', null, l.ip))))) : empty('Nobody has an address from this server.'))];
}
const poolSize = (p) => { const a = parseIp(p.start); const b = parseIp(p.end); return a !== null && b !== null && b >= a ? (b - a + 1).toLocaleString('en-US') : '?'; };

export function dnsTab(dev) {
  const { f } = dev;
  const cfg = f.draft;
  return locked(dev,
    h('p.explain', null, 'Turns names into addresses. Names it does not know go to the forwarder.'),
    f.toggle('dns.enabled', 'DNS server is on'),
    h('div.form-grid', null, f.text('dns.forwarder', 'Forwarder', { nullable: true, placeholder: 'none', hint: 'A public DNS server such as 1.1.1.1 or 8.8.8.8.' })),
    section('Your own names',
      cfg.dns.records.length ? h('table.grid.form-table', null, h('thead', null, h('tr', null, h('th', null, 'Name'), h('th', null, 'Type'), h('th', null, 'Value'), h('th', null, ''))),
        h('tbody', null, cfg.dns.records.map((r, i) => h('tr', { key: r.id }, h('td', null, f.text(`dns.records.${i}.name`, 'Name', { bare: true, placeholder: 'files.example.com' })),
          h('td', null, f.select(`dns.records.${i}.type`, 'Type', DNS_TYPES.map((t) => [t, t]), { bare: true })), h('td', null, f.text(`dns.records.${i}.value`, 'Value', { bare: true, placeholder: r.type === 'CNAME' ? 'server.example.com' : '10.20.0.5' })),
          h('td', null, removeBtn('Remove record', () => f.edit((d) => { d.dns.records.splice(i, 1); }))))))) : empty('No records.'),
      h('div.row', null, btn('Add record', () => f.edit((d) => { d.dns.records.push({ id: newId('rec', d.dns.records), name: '', type: 'A', value: '' }); }), { small: true, action: 'add-record' })),
      cfg.dns.records.length ? h('p.hint-text', null, 'A gives a name an IPv4 address. CNAME points a name at another name.') : null));
}

export function natTab(dev) {
  const { f } = dev;
  const cfg = f.draft;
  const ids = [...new Set([...ifaceIds(cfg), ...cfg.nat.outside])].filter((id) => id !== 'lo0');
  return locked(dev,
    h('p.explain', null, 'Private addresses cannot be used on the internet. NAT swaps them for the outside address on the way out (also called PAT or masquerading).'),
    f.toggle('nat.enabled', 'Translate addresses going out'),
    section('Outside interfaces', h('p.explain', null, 'Tick every interface that faces an internet provider.'),
      ids.length ? h('div.tick-row', null, ids.map((id) => h('label.check', { key: id }, h('input', { type: 'checkbox', checked: cfg.nat.outside.includes(id), 'data-path': `nat.outside.${id}`, onchange: (e) => f.edit((d) => { d.nat.outside = e.target.checked ? [...d.nat.outside, id] : d.nat.outside.filter((x) => x !== id); }) }), h('span.mono', null, ifaceLabel(cfg, id))))) : empty('Give an interface an address first.'),
      cfg.nat.enabled && !cfg.nat.outside.length ? h('p.notice', null, status('warn', 'NAT is on, but no outside interface is ticked, so nothing is translated.')) : null),
    section('Port forwards', h('p.explain', null, 'Lets the internet reach one service on one inside device.'),
      cfg.nat.portForwards.length ? h('table.grid.form-table', null, h('thead', null, h('tr', null, h('th', null, 'Protocol'), h('th', null, 'Outside port'), h('th', null, 'Inside address'), h('th', null, 'Inside port'), h('th', null, ''))),
        h('tbody', null, cfg.nat.portForwards.map((p, i) => h('tr', { key: p.id }, h('td', null, f.select(`nat.portForwards.${i}.proto`, 'Protocol', [['tcp', 'TCP'], ['udp', 'UDP']], { bare: true })), h('td', null, f.num(`nat.portForwards.${i}.outsidePort`, 'Outside port', { bare: true })),
          h('td', null, f.text(`nat.portForwards.${i}.insideIp`, 'Inside address', { bare: true, placeholder: '10.20.0.5' })), h('td', null, f.num(`nat.portForwards.${i}.insidePort`, 'Inside port', { bare: true })), h('td', null, removeBtn('Remove port forward', () => f.edit((d) => { d.nat.portForwards.splice(i, 1); }))))))) : empty('No port forwards.'),
      h('div.row', null, btn('Add port forward', () => f.edit((d) => { d.nat.portForwards.push({ id: newId('fwd', d.nat.portForwards), proto: 'tcp', outsidePort: 443, insideIp: '', insidePort: 443 }); }), { small: true, action: 'add-forward' })),
      cfg.nat.portForwards.length && cfg.defaultAction === 'deny' ? h('p.hint-text', null, 'This device denies by default, so a forward also needs an allow rule to the inside address.') : null));
}

export function rulesTab(dev) {
  const { f, ctx } = dev;
  const cfg = f.draft;
  const ifs = [['any', 'any'], ...ifaceIds(cfg).map((id) => [id, `${id} ${vlanName(cfg, vlanOf(id)) ?? ''}`.trim()])];
  const nets = [['any', 'anything'], ...ifaceIds(cfg).filter((id) => isValidIp(cfg.l3[id].ip)).map((id) => [`${networkOf(cfg.l3[id].ip, cfg.l3[id].prefix)}/${cfg.l3[id].prefix}`, `subnet of ${id}`]),
    ...Object.values(ctx.game.analysis().devices).flatMap((d) => Object.values(d.ifs).filter((x) => x.ip && x.source === 'static').slice(0, 1).map((x) => [`${x.ip}/32`, devName(ctx.game.siteState(), d.id)]))].filter((x, i, all) => all.findIndex((y) => y[0] === x[0]) === i);
  const services = [['any', 'any'], ...Object.entries(SERVICES).map(([k, s]) => [k, s.port ? `${k}  ${s.proto.toUpperCase()} ${s.port}` : k])];
  const move = (i, by) => f.edit((d) => { const [r] = d.rules.splice(i, 1); d.rules.splice(i + by, 0, r); });
  const add = (r = {}, top) => f.edit((d) => { const rule = { id: newId('rule', d.rules), action: 'allow', from: 'any', to: 'any', src: 'any', dst: 'any', service: 'any', log: false, ...r }; if (top) d.rules.unshift(rule); else d.rules.push(rule); });
  const wideOpen = cfg.rules.findIndex((r) => r.action === 'allow' && ['from', 'to', 'src', 'dst', 'service'].every((k) => r[k] === 'any'));
  return locked(dev,
    h('p.explain', null, 'Checked from the top for traffic passing through this device. The first rule that matches decides, and the rest are ignored. Replies to allowed traffic are always let back in.'),
    cfg.rules.length ? h('div.rules-scroll', null, h('table.grid.form-table.rules', null, h('thead', null, h('tr', null, h('th', null, 'Order'), h('th', null, 'Action'), h('th', null, 'Comes in on'), h('th', null, 'Goes out of'), h('th', null, 'Source'), h('th', null, 'Destination'), h('th', null, 'Service'), h('th', null, 'Log'), h('th', null, ''))),
      h('tbody', null, cfg.rules.map((r, i) => {
        const at = `rules.${i}`;
        return h('tr', { key: r.id, class: r.action },
          h('td.order', null, h('b', null, i + 1), btn('\u2191', () => move(i, -1), { small: true, quiet: true, disabled: i === 0, label: `Move rule ${i + 1} up` }), btn('\u2193', () => move(i, 1), { small: true, quiet: true, disabled: i === cfg.rules.length - 1, label: `Move rule ${i + 1} down` })),
          h('td', null, f.select(`${at}.action`, 'Action', [['allow', '\u2713 Allow'], ['deny', '\u2715 Deny']], { bare: true })),
          h('td', null, f.select(`${at}.from`, 'Comes in on', ifs, { bare: true })), h('td', null, f.select(`${at}.to`, 'Goes out of', ifs, { bare: true })),
          h('td', null, f.text(`${at}.src`, 'Source', { bare: true, list: nets, placeholder: 'any' })), h('td', null, f.text(`${at}.dst`, 'Destination', { bare: true, list: nets, placeholder: 'any' })),
          h('td', null, f.select(`${at}.service`, 'Service', services, { bare: true })), h('td', null, h('input', { type: 'checkbox', checked: r.log, 'aria-label': `Log rule ${i + 1}`, onchange: (e) => f.set(`${at}.log`, e.target.checked) })),
          h('td', null, removeBtn(`Remove rule ${i + 1}`, () => f.edit((d) => { d.rules.splice(i, 1); }))));
      })))) : empty('No rules. Only the default action below applies.'),
    wideOpen >= 0 && wideOpen < cfg.rules.length - 1 ? h('p.notice', null, status('warn', `Rule ${wideOpen + 1} allows everything, so the rules under it never run.`)) : null,
    h('div.row', null, btn('Add rule', () => add(), { small: true, action: 'add-rule' }), btn('Add rule at the top', () => add({}, true), { small: true, action: 'add-rule-top' })),
    h('div.form-grid.last-rule', null, f.select('defaultAction', 'If no rule matches', [['allow', '\u2713 Allow it'], ['deny', '\u2715 Deny it (implicit deny)']], { hint: 'Source and destination are a network like 10.20.0.0/24, one address like 10.20.0.5/32, or any.' })));
}

export function vpnTab(dev) {
  const { f, ctx, device } = dev;
  const cfg = f.draft;
  const live = ctx.game.analysis().tunnels;
  const free = ['tun1', 'tun2', 'tun3', 'tun4'].find((id) => !cfg.tunnels.some((t) => t.id === id));
  const outs = ifOptions(cfg).filter(([id]) => !TUN.test(id) && id !== 'lo0');
  return locked(dev,
    h('p.explain', null, 'A site-to-site tunnel joins two routers across the internet and encrypts everything inside. Key, IKE version and encryption must be the same at both ends. Then add a route through the tunnel.'),
    h('div.cards.one', null, cfg.tunnels.map((t, i) => {
      const at = `tunnels.${i}`;
      const now = live[`${device.id}:${t.id}`];
      const addr = cfg.l3[t.id];
      return h('div.card', { key: t.id }, h('div.card-head', null, h('h4', null, `Tunnel ${t.id}`), now ? (now.up ? status('ok', 'up') : status('bad', now.reason ? reasonText(now.reason) : 'down')) : h('span.dim', null, 'not applied yet'),
        removeBtn(`Remove tunnel ${t.id}`, () => f.edit((d) => { d.tunnels.splice(i, 1); d.l3[t.id] = null; }))),
      h('div.form-grid.three', null,
        f.select(`${at}.localIf`, 'Leaves from', outs, { hint: 'The interface facing the internet.' }), f.text(`${at}.remoteIp`, 'Far end public address', { placeholder: '203.0.113.6' }), f.text(`${at}.psk`, 'Pre-shared key', { keep: true, hint: t.psk ? 'Same at both ends.' : 'A tunnel with no key never comes up.' }),
        f.select(`${at}.ike`, 'Key exchange', IKE_VERSIONS.map((v) => [v, v === 'ikev1' ? 'IKEv1 (old)' : 'IKEv2'])), f.select(`${at}.encryption`, 'Encryption', ENCRYPTION.map((v) => [v, enc[v]])), h('span', null),
        addr ? [f.text(['l3', t.id, 'ip'], 'Address inside the tunnel', { nullable: true, placeholder: '172.16.0.1' }), f.prefix(['l3', t.id, 'prefix'], 'Subnet mask')] : btn('Give the tunnel an address', () => f.edit((d) => { d.l3[t.id] = { ...f.iface(t.id), prefix: 30 }; }), { small: true })),
      addr?.ip && subnetText(addr.ip, addr.prefix) ? h('p.calc', null, subnetText(addr.ip, addr.prefix), ' The far end uses another address in it.') : null);
    })),
    cfg.tunnels.length ? null : empty('No tunnels.'),
    h('div.row', null, btn('Add tunnel', () => f.edit((d) => { d.tunnels.push({ id: free, localIf: cfg.nat?.outside[0] ?? outs[0]?.[0] ?? '', remoteIp: '', psk: '', ike: 'ikev2', encryption: 'aes256' }); d.l3[free] = { ...f.iface(free), prefix: 30 }; }), { small: true, disabled: !free, action: 'add-tunnel' })));
}
