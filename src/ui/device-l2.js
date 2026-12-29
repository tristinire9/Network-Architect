// Ports, VLANs and spanning tree.
import { h } from './dom.js';
import { getPort, getPorts } from '../sim/index.js';
import { choice, NUM } from './device-form.js';
import { portLight } from './front.js';
import { btn, endLabel, itemDef, kv, linkAt, reasonText, section, speed, status } from './widgets.js';

const LAMP = { up: 'ok', slow: 'warn', down: 'bad', blocked: 'off', off: 'off' };
const LAMP_WORD = { up: 'Up', slow: 'Slow', down: 'Down', blocked: 'Standby', off: 'Empty' };
const MODE_TEXT = {
  access: 'One VLAN, untagged. For PCs, tills, phones, printers and other end devices.',
  trunk: 'Several VLANs, each frame tagged (802.1Q). For links to other switches, routers and access points.',
  routed: 'Not switched. The port has its own IP address, set on the Interfaces tab.',
};
const MIXED = Symbol('mixed');

export const vlanName = (cfg, id) => cfg.vlans?.find((v) => v.id === id)?.name;
export const vlanOptions = (cfg, extra = []) => {
  const list = (cfg.vlans ?? []).map((v) => [v.id, `${v.id}  ${v.name || 'unnamed'}`]);
  for (const id of extra) if (typeof id === 'number' && !list.some(([v]) => v === id)) list.push([id, `${id}  (not in this switch's VLAN list)`]);
  return list;
};
const summary = (p) => {
  if (p.mode === 'routed') return 'Routed';
  if (p.mode === 'trunk') return `Trunk, ${p.allowedVlans === 'all' ? 'all VLANs' : p.allowedVlans.length ? `VLAN ${p.allowedVlans.join(', ')}` : 'no VLANs'}`;
  return `Access, VLAN ${p.accessVlan}`;
};

export function portsTab(dev) {
  const { f, ctx, device, model, selected } = dev;
  const st = ctx.game.siteState();
  const analysis = ctx.game.analysis();
  const caps = new Set(model.caps);
  const ports = getPorts(model.id).filter((p) => !p.hidden && f.draft.ports[p.id]);
  const live = analysis.devices[device.id];
  const ids = [...selected].filter((id) => f.draft.ports[id]);
  const unplugged = ports.filter((p) => !linkAt(st, device.id, p.id));
  const pick = (list) => { selected.clear(); list.forEach((p) => selected.add(p.id)); ctx.render(); };

  const row = (p) => {
    const c = f.draft.ports[p.id];
    const link = linkAt(st, device.id, p.id);
    const light = portLight(analysis, device.id, p.id);
    const info = analysis.ports[`${device.id}:${p.id}`];
    const far = link && (link.a.dev === device.id && link.a.port === p.id ? link.b : link.a);
    const watts = live?.poe?.ports?.[p.id];
    return h('tr', { key: p.id, class: selected.has(p.id) ? 'on' : '' },
      h('td', null, h('input', { type: 'checkbox', checked: selected.has(p.id), 'aria-label': `Select ${p.label}`, onchange: (e) => { if (e.target.checked) selected.add(p.id); else selected.delete(p.id); ctx.render(); } })),
      h('td', null, h('button', { type: 'button', class: 'link mono', onclick: () => pick([p]), title: 'Edit only this port' }, p.id)),
      h('td', null, c.enabled ? status(LAMP[light], light === 'up' || light === 'slow' ? speed(info?.mbps) : LAMP_WORD[light]) : status('off', 'Shut down')),
      h('td.peer', null, far ? endLabel(st, info?.peer ?? far) : h('span.dim', null, 'nothing')),
      caps.has('l2') ? h('td', null, summary(c), c.lag ? `, group ${c.lag}` : '') : null,
      caps.has('pse') ? h('td.num', null, p.poe ? (c.poe ? (watts ? `${watts} W` : 'on') : 'off') : '') : null);
  };

  return h('div.ports-tab', null,
    h('div.ports-list', null,
      h('div.row.tight.tools-row', null, btn('All', () => pick(ports), { small: true, title: 'Select every port' }), btn('None', () => pick([]), { small: true }), btn('Unplugged', () => pick(unplugged), { small: true, title: 'Select every port with nothing plugged in' }),
        !device.locked ? btn('Shut unused ports', () => { f.edit((d) => unplugged.forEach((p) => { d.ports[p.id].enabled = false; })); }, { small: true, action: 'shut-unused', disabled: !unplugged.some((p) => f.draft.ports[p.id].enabled), title: 'Turn off every port with nothing plugged in' }) : null),
      h('div.table-scroll', { tabindex: 0, role: 'group', 'aria-label': 'Port list' }, h('table.grid', null, h('thead', null, h('tr', null, h('th', null, h('span.sr', null, 'Select')), h('th', null, 'Port'), h('th', null, 'Link'), h('th', null, 'Connected to'), caps.has('l2') ? h('th', null, 'VLANs') : null, caps.has('pse') ? h('th', null, 'PoE') : null)), h('tbody', null, ports.map(row))))),
    h('div.ports-edit', null, ids.length ? editor(dev, ids, ports) : h('div.pick-hint', null, h('h3', null, 'Choose a port'), h('p', null, 'Click a port on the drawing above or in the list. Tick several to change them together.'))));
}

function editor(dev, ids, ports) {
  const { f, ctx, device, model } = dev;
  const st = ctx.game.siteState();
  const caps = new Set(model.caps);
  const defs = ids.map((id) => getPort(model.id, id));
  const common = (k) => { const vals = ids.map((id) => f.draft.ports[id][k]); return vals.every((v) => JSON.stringify(v) === JSON.stringify(vals[0])) ? vals[0] : MIXED; };
  const setAll = (k, v) => f.edit((d) => ids.forEach((id) => { d.ports[id][k] = v; }));
  const label = ids.length === 1 ? `Port ${ids[0]}` : ids.length === ports.length ? `All ${ids.length} ports` : `${ids.length} ports: ${ids.slice(0, 4).join(', ')}${ids.length > 4 ? '\u2026' : ''}`;
  const errorFor = (k) => ids.map((id) => f.errors.find((e) => e.path === `ports.${id}.${k}`)?.message).find(Boolean);

  const wrap = (k, text, control, hint) => {
    const err = errorFor(k);
    const id = `pe-${k}`;
    return h('div', { class: `field${err ? ' bad' : ''}`, key: k }, h('label', { for: id }, text), control({ id, 'data-path': `ports.*.${k}` }), err ? h('p.err', null, '\u2715 ', err) : hint ? h('p.hint-text', null, hint) : null);
  };
  const pickOne = (k, text, options, hint) => {
    const v = common(k);
    const opts = v === MIXED ? [[MIXED, '(different values)'], ...options] : options;
    return wrap(k, text, (a) => choice(a, v, opts, (x) => { if (x !== MIXED) setAll(k, x); }), hint);
  };
  const flag = (k, text, hint) => {
    const v = common(k);
    return h('div.field.toggle', { key: k }, h('label.check', null, h('input', { type: 'checkbox', checked: v === true, indeterminate: v === MIXED, 'data-path': `ports.*.${k}`, onchange: (e) => setAll(k, e.target.checked) }), h('span', null, text, v === MIXED ? ' (different values)' : '')), h('p.hint-text', null, hint));
  };

  const mode = common('mode');
  const alwaysRouted = defs.every((d) => d.defaultMode === 'routed') || !(caps.has('l2'));
  const speeds = defs[0].speeds.filter((s) => defs.every((d) => d.speeds.includes(s)));
  const allowed = common('allowedVlans');
  const vlanIds = [...new Set([...(f.draft.vlans ?? []).map((v) => v.id), ...(Array.isArray(allowed) ? allowed : [])])];

  return [
    h('h3', null, label),
    ids.length === 1 ? plugged(dev, ids[0]) : null,
    h('fieldset.plain-set', { disabled: device.locked },
      h('div.form-grid', null,
        pickOne('enabled', 'Port is', [[true, 'On'], [false, 'Shut down']], common('enabled') === false ? 'Nobody can plug in here and get on the network.' : null),
        alwaysRouted ? null : pickOne('mode', 'Port mode', [['access', 'Access'], ['trunk', 'Trunk'], ...(caps.has('l3') ? [['routed', 'Routed']] : [])], MODE_TEXT[mode] ?? 'These ports have different modes.'),
        !alwaysRouted && mode === 'access' ? pickOne('accessVlan', 'VLAN', vlanOptions(f.draft, [common('accessVlan')]), 'Add VLANs on the VLANs tab first.') : null,
        !alwaysRouted && mode === 'trunk' ? pickOne('nativeVlan', 'Native VLAN', vlanOptions(f.draft, [common('nativeVlan')]), 'The one VLAN sent without a tag. Must match at both ends.') : null,
        !alwaysRouted && mode === 'trunk' ? wrap('allowedVlans', 'Tagged VLANs allowed', (a) => choice(a, allowed === MIXED ? MIXED : allowed === 'all' ? 'all' : 'some',
          [...(allowed === MIXED ? [[MIXED, '(different values)']] : []), ['all', 'All VLANs'], ['some', 'Only the ones ticked']], (x) => { if (x === 'all') setAll('allowedVlans', 'all'); else if (x === 'some') setAll('allowedVlans', vlanIds.filter((v) => v !== common('nativeVlan'))); })) : null,
        !alwaysRouted && mode === 'trunk' && Array.isArray(allowed) ? h('div.field.wide.vlan-ticks', { role: 'group', 'aria-label': 'Allowed VLANs' }, vlanIds.map((v) => h('label.check', { key: v }, h('input', { type: 'checkbox', checked: allowed.includes(v), onchange: (e) => setAll('allowedVlans', e.target.checked ? [...allowed, v].sort((a, b) => a - b) : allowed.filter((x) => x !== v)) }), h('span', null, `${v} ${vlanName(f.draft, v) ?? ''}`)))) : null,
        pickOne('speed', 'Speed', [['auto', 'Auto (recommended)'], ...speeds.map((s) => [s, speed(s)])]),
        pickOne('duplex', 'Duplex', [['auto', 'Auto (recommended)'], ['full', 'Full'], ['half', 'Half']], common('duplex') !== 'auto' || common('speed') !== 'auto' ? 'If you set this by hand, set the other end the same.' : null),
        caps.has('pse') && defs.some((d) => d.poe) ? pickOne('poe', 'Power over Ethernet', [[true, 'On'], [false, 'Off']]) : null,
        caps.has('lag') ? wrap('lag', 'Link group (LAG)', (a) => h('input', { ...a, type: 'text', inputmode: 'numeric', class: 'mono short', placeholder: common('lag') === MIXED ? 'different' : 'none', value: common('lag') === MIXED ? '' : common('lag') ?? '', oninput: (e) => { const t = e.target.value.trim(); ids.forEach((id) => { f.draft.ports[id].lag = t === '' ? null : NUM.test(t) ? Number(t) : t; }); f.check(); ctx.render(); } }), 'Give two or more links to the same switch one number to join them.') : null,
        caps.has('lag') && common('lag') !== null ? pickOne('lagMode', 'Group mode', [['lacp', 'LACP (802.3ad)'], ['static', 'Static']], 'Must match at both ends.') : null),
      !alwaysRouted && mode !== 'routed' ? h('div.flag-list', null,
        caps.has('stp') ? flag('portfast', 'PortFast', 'Skips the spanning tree wait. For end devices only.') : null,
        caps.has('stp') ? flag('bpduGuard', 'BPDU guard', 'Shuts the port if somebody plugs a switch into it.') : null,
        caps.has('l2') ? flag('portSecurity', 'Port security', 'Limits which MAC addresses may use the port.') : null) : null),
  ];
}

/** What is physically in one port. */
function plugged(dev, portId) {
  const { ctx, device } = dev;
  const st = ctx.game.siteState();
  const analysis = ctx.game.analysis();
  const link = linkAt(st, device.id, portId);
  const mod = device.modules[portId];
  const def = getPort(device.model, portId);
  const info = analysis.ports[`${device.id}:${portId}`];
  if (!link && !mod) return h('p.dim', null, def.media === 'rj45' ? 'Nothing plugged in.' : `Empty ${def.media.toUpperCase()} cage. Fit a transceiver or a DAC lead in the 3D view.`);
  const al = link && analysis.links[link.id];
  const far = link && (link.a.dev === device.id && link.a.port === portId ? link.b : link.a);
  return h('div.plugged', null,
    kv([
      mod ? ['Module', itemDef(mod)?.def.name ?? mod] : null,
      link ? ['Cable', `${itemDef(link.cable)?.def.name ?? link.cable}, ${link.lengthM} m`] : null,
      link ? ['Goes to', info?.peer && (info.peer.dev !== far.dev || info.peer.port !== far.port) ? `${endLabel(st, info.peer)}, through ${endLabel(st, far)}` : endLabel(st, far)] : null,
      link ? ['State', info?.up ? status(al?.errors ? 'warn' : 'ok', `${speed(info.mbps)}, ${al?.duplex ?? 'full'} duplex${al?.errors ? ', errors' : ''}`) : status('bad', reasonText(info?.reason ?? al?.reason))] : null,
    ]),
    h('div.row.tight', null, link ? btn('Test cable', () => ctx.go('tester', { deviceId: device.id, portId }), { small: true }) : null,
      link ? btn('Unplug', () => ctx.actions.disconnect(link.id), { small: true, disabled: !link.removable, action: 'unplug' }) : null,
      mod && !link && !device.locked ? btn('Pull module', () => ctx.actions.removeModule(device.id, portId), { small: true }) : null));
}

export function vlansTab(dev) {
  const { f, ctx, device, model, local } = dev;
  const caps = new Set(model.caps);
  const cfg = f.draft;
  const users = (id) => {
    const p = Object.entries(cfg.ports);
    const access = p.filter(([, c]) => c.mode === 'access' && c.accessVlan === id).map(([k]) => k);
    const trunk = p.filter(([, c]) => c.mode === 'trunk' && (c.nativeVlan === id || c.allowedVlans === 'all' || c.allowedVlans.includes(id))).map(([k]) => k);
    return [access.length ? `Access: ${short(access)}` : null, trunk.length ? `Trunk: ${short(trunk)}` : null].filter(Boolean).join('. ');
  };
  const known = new Set((cfg.vlans ?? []).map((v) => v.id));
  const missing = [...new Set(Object.entries(cfg.ports).filter(([, c]) => c.mode === 'access' && !known.has(c.accessVlan)).map(([, c]) => c.accessVlan))];
  const add = () => {
    const id = Number(local.vlanId);
    if (!NUM.test(String(local.vlanId ?? '').trim()) || id < 1 || id > 4094) { local.vlanErr = 'Enter a number from 1 to 4094.'; ctx.render(); return; }
    if (known.has(id)) { local.vlanErr = `VLAN ${id} is already in the list.`; ctx.render(); return; }
    f.edit((d) => { d.vlans.push({ id, name: (local.vlanName ?? '').trim() || `VLAN${id}` }); d.vlans.sort((a, b) => a.id - b.id); });
    local.vlanId = ''; local.vlanName = ''; local.vlanErr = null;
    ctx.render();
  };
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  return h('fieldset.plain-set.split-even', { disabled: device.locked },
    section('VLANs on this device',
      h('p.explain', null, model.kind === 'ap' ? 'An access point can use any VLAN on its networks. This list is only for your own reference.' : 'Each VLAN is a separate network on the same switch. A VLAN must be in this list before a port can use it.'),
      missing.length ? h('p.notice', null, status('warn', 'Not in the list'), ` Ports are set to VLAN ${missing.join(', ')}, so those ports are dead. `, btn('Add it', () => f.edit((d) => { missing.forEach((id) => d.vlans.push({ id, name: `VLAN${id}` })); d.vlans.sort((a, b) => a.id - b.id); }), { small: true })) : null,
      h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'VLAN'), h('th', null, 'Name'), h('th', null, 'Used by'), h('th', null, ''))),
        h('tbody', null, cfg.vlans.map((v, i) => h('tr', { key: `v${v.id}` }, h('td.mono', null, v.id), h('td', null, f.text(`vlans.${i}.name`, `Name of VLAN ${v.id}`, { bare: true, plain: true, keep: true, max: 32 })), h('td.small-text', null, users(v.id) || h('span.dim', null, 'No ports')),
          h('td', null, v.id === 1 ? null : btn('Remove', () => f.edit((d) => { d.vlans.splice(i, 1); }), { small: true, quiet: true, label: `Remove VLAN ${v.id}` })))))),
      h('div.add-row', null,
        h('div.field', null, h('label', { for: 'nv-id' }, 'New VLAN number'), h('input', { id: 'nv-id', class: 'mono short', inputmode: 'numeric', value: local.vlanId ?? '', placeholder: '20', autocomplete: 'off', onkeydown: enter, oninput: (e) => { local.vlanId = e.target.value; local.vlanErr = null; } })),
        h('div.field', null, h('label', { for: 'nv-name' }, 'Name'), h('input', { id: 'nv-name', value: local.vlanName ?? '', placeholder: 'guests', maxlength: 32, autocomplete: 'off', onkeydown: enter, oninput: (e) => { local.vlanName = e.target.value; } })),
        btn('Add VLAN', add, { action: 'add-vlan' })),
      local.vlanErr ? h('p.err', { role: 'alert' }, '\u2715 ', local.vlanErr) : null),
    caps.has('stp') ? section('Spanning tree',
      h('p.explain', null, 'Stops loops by holding spare links in reserve. Leave it on unless you have a very good reason.'),
      f.select('stp.mode', 'Mode', [['rstp', 'RSTP (802.1w)'], ['off', 'Off']], { hint: cfg.stp.mode === 'off' ? 'With this off, one stray cable can take the whole network down.' : null }),
      f.select('stp.priority', 'Bridge priority', Array.from({ length: 16 }, (_, i) => [i * 4096, `${i * 4096}${i === 8 ? '  (default)' : i === 0 ? '  (always the root)' : ''}`]), { hint: 'The switch with the lowest number becomes the root bridge.' })) : null);
}

const short = (ids) => (ids.length > 6 ? `${ids.slice(0, 5).join(', ')} and ${ids.length - 5} more` : ids.join(', '));
