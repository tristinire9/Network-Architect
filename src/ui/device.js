import { h } from './dom.js';
import { getModel, trace } from '../sim/index.js';
import { createForm } from './device-form.js';
import { frontPanel, portLight } from './front.js';
import { portsTab, vlansTab } from './device-l2.js';
import { dhcpTab, dnsTab, interfacesTab, natTab, routingTab, rulesTab, vpnTab } from './device-l3.js';
import { mgmtTab, overviewTab, servicesTab, wirelessTab } from './device-misc.js';
import { btn, clone, plural, reasonText, status, tabBar } from './widgets.js';

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);

/** Which tabs a model gets, and which top-level config keys each one edits (for error badges). */
function tabsFor(model, cfg) {
  const has = (c) => model.caps.includes(c);
  const host = has('host');
  const ports = Object.keys(cfg.ports).length > 0;
  return [
    ['overview', 'Overview', ['hostname', 'mtu'], true, overviewTab],
    ['ports', 'Ports', ['ports'], ports && !host, portsTab],
    ['vlans', has('stp') ? 'VLANs and STP' : 'VLANs', ['vlans', 'stp'], !!cfg.vlans, vlansTab],
    ['interfaces', host ? 'Network' : 'Interfaces', ['l3', 'gateway', 'dnsServers'], !!cfg.l3 && !has('isp'), interfacesTab],
    ['wireless', 'Wireless', ['radios', 'ssids', 'radius', 'wifi'], has('wifi-ap') || has('wifi-client'), wirelessTab],
    ['routing', 'Routing', ['routes', 'ospf'], !!cfg.routes, routingTab],
    ['dhcp', 'DHCP', ['dhcp'], !!cfg.dhcp, dhcpTab],
    ['dns', 'DNS', ['dns'], !!cfg.dns, dnsTab],
    ['nat', 'NAT', ['nat'], !!cfg.nat, natTab],
    ['rules', 'Rules', ['rules', 'defaultAction'], !!cfg.rules, rulesTab],
    ['vpn', 'VPN', ['tunnels'], !!cfg.tunnels, vpnTab],
    ['services', 'Services', ['services', 'radiusServer'], !!cfg.services || !!cfg.radiusServer, servicesTab],
    ['ports', 'Port', ['ports'], ports && host, portsTab],
    ['management', 'Management', ['mgmt'], !!cfg.mgmt, mgmtTab],
  ].filter((t) => t[3]).map(([id, label, keys, , view]) => ({ id, label, keys, view }));
}

/** Says outright whether this machine gets online now, whichever way it is connected. */
function webLine(a, d) {
  const live = a.devices[d.id];
  if (!live?.powered) return null;
  const r = trace(a, d.id, 'name:www.example.com', { service: 'https' });
  const via = live.ifs.wlan0?.up ? 'over Wi-Fi' : 'through its cable';
  return h('p.web-line', null, h('b', null, 'Internet: '), r.ok ? status('ok', `working ${via}`) : h('span', null, status('off', 'not reachable'), `. ${r.message}`));
}

export function devicePanel(ctx, params) {
  const { game, actions } = ctx;
  const device = () => game.siteState()?.devices[params.deviceId] ?? null;
  const first = device();
  if (!first) return { title: 'Device', size: 'narrow', view: () => h('div.sheet-body', null, h('p', null, 'That device is not here any more.')) };
  const model = getModel(first.model);
  const has = (c) => model.caps.includes(c);

  const dev = {
    ctx, model, selected: new Set(), local: {}, focusIf: null, name: first.name,
    get device() { return device(); },
    setName(v) {
      // Keep the hostname in step until somebody edits it by hand.
      if (dev.f.draft.hostname === (slug(dev.name) || first.id) || dev.f.draft.hostname === first.id) dev.f.draft.hostname = slug(v) || first.id;
      dev.name = v; dev.f.check(); ctx.render();
    },
  };
  let base = JSON.stringify(first.config);
  let baseName = first.name;
  let moved = false;
  dev.f = createForm({ modelId: first.model, config: first.config, onChange: () => ctx.render() });
  const dirty = () => dev.name.trim() !== baseName || JSON.stringify(dev.f.draft) !== base;

  const tabs = tabsFor(model, first.config);
  const known = (id) => tabs.some((t) => t.id === id);
  let tab = known(params.tab) ? params.tab : 'overview';
  if (params.portId && !params.tab) {
    if (has('l2') && known('ports')) { tab = 'ports'; dev.selected.add(params.portId); }
    else if (known('interfaces')) { tab = 'interfaces'; dev.focusIf = has('l3') || has('host') ? (first.config.ports[params.portId]?.mode === 'routed' || has('host') ? params.portId : 'vlan1') : null; dev.selected.add(params.portId); }
    else if (known('ports')) { tab = 'ports'; dev.selected.add(params.portId); }
  } else if (!params.tab && has('host') && !first.locked) {
    const wired = Object.values(game.siteState().links).some((l) => l.a.dev === first.id || l.b.dev === first.id);
    tab = has('wifi-client') && !wired ? 'wireless' : 'interfaces';
  }
  dev.anchor = params.portId ?? null;
  let scrollTo = dev.focusIf;

  const switchTab = (id) => { if (id === tab) return; tab = id; dev.focusIf = null; ctx.page(); ctx.render(); };
  const reload = () => {
    const d = device();
    base = JSON.stringify(d.config); baseName = d.name; dev.name = d.name; moved = false;
    dev.f.reset(d.config);
  };
  const badName = () => !dev.name.trim();

  function apply() {
    const errors = dev.f.check();
    if (errors.length || badName()) {
      dev.f.showAll = true;
      if (errors.length) goTo(errors[0]); else { tab = 'overview'; ctx.render(); }
      game.bus.emit('sfx', { name: 'error' });
      return;
    }
    const d = device();
    const draft = clone(dev.f.draft);
    if (dev.name.trim() !== d.name) {
      const r = actions.renameDevice(d.id, dev.name.trim());
      if (!r.ok) return;
    }
    const r = actions.replaceConfig(d.id, draft);
    if (!r.ok) { ctx.render(); return; }
    reload();
    game.bus.emit('toast', { text: `Settings saved on ${d.name}.`, tone: 'ok' });
    ctx.click();
  }

  /** Jump to the field an error belongs to. */
  function goTo(error) {
    const key = error.path.split('.')[0];
    const t = tabs.find((x) => x.keys.includes(key));
    if (t) tab = t.id;
    if (key === 'ports') { dev.selected.clear(); dev.selected.add(error.path.split('.')[1]); }
    dev.f.showAll = true;
    ctx.render();
    setTimeout(() => {
      const el = [...document.querySelectorAll('.na-ui [data-path]')].find((x) => error.path === x.dataset.path || error.path.startsWith(`${x.dataset.path}.`));
      el?.focus(); el?.scrollIntoView?.({ block: 'center' });
    }, 40);
  }

  const copy = () => { ctx.memory.clip = { model: first.model, name: dev.name, config: clone(dev.f.draft) }; ctx.click(); game.bus.emit('toast', { text: `Copied the settings of ${dev.name}.`, tone: 'info' }); ctx.render(); };
  const paste = () => {
    const { config } = ctx.memory.clip;
    dev.f.edit((d) => { const keep = d.hostname; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, clone(config), { hostname: keep }); });
    ctx.click();
  };

  function onPort(id, e) {
    ctx.click();
    if (!known('ports') || (has('host') && tab !== 'ports') || (!has('l2') && tab === 'interfaces')) {
      dev.selected.clear(); dev.selected.add(id); dev.focusIf = id; scrollTo = id;
      if (known('interfaces')) tab = 'interfaces';
    } else {
      tab = 'ports';
      const order = Object.keys(dev.f.draft.ports);
      if (e.shiftKey && dev.anchor) { const [a, b] = [order.indexOf(dev.anchor), order.indexOf(id)].sort((x, y) => x - y); order.slice(a, b + 1).forEach((x) => dev.selected.add(x)); }
      else if (e.ctrlKey || e.metaKey) { if (dev.selected.has(id)) dev.selected.delete(id); else dev.selected.add(id); } else { dev.selected.clear(); dev.selected.add(id); }
      dev.anchor = id;
    }
    ctx.render();
  }

  return {
    title: () => dev.name || first.id, size: 'wide tall', className: 'device-sheet',
    where: () => ({ deviceId: params.deviceId, tab }),
    unsaved: () => (device() && dirty() ? `The new settings for ${baseName} have not been applied.` : null),
    headExtra: () => {
      const d = device(); const live = d && game.analysis().devices[d.id];
      return [h('span', null, model.name === dev.name ? '' : model.name), live && !live.powered ? h('span.band-warn', null, `No power. ${reasonText(live.powerReason)}`) : null];
    },
    view() {
      const d = device();
      if (!d) return h('div.sheet-body', null, h('p', null, 'That device is not here any more.'));
      const now = JSON.stringify(d.config);
      if (now !== base || d.name !== baseName) { if (dirty()) moved = true; else { base = now; baseName = d.name; dev.name = d.name; dev.f.draft = clone(d.config); dev.f.check(); } }
      const a = game.analysis();
      const errors = dev.f.errors;
      const isDirty = dirty();
      const t = tabs.find((x) => x.id === tab) ?? tabs[0];
      const visible = errors.filter((e) => dev.f.showAll || dev.f.touched.has(e.path) || dev.f.touched.has(e.path.replace(/\.\d+$/, '')));
      const badge = (x) => { const n = visible.filter((e) => x.keys.includes(e.path.split('.')[0])).length; return n ? { badge: `${n}`, tone: 'bad' } : {}; };
      const clip = ctx.memory.clip;
      // The drawing earns its space only where a port can be picked.
      const wantsFront = t.id === 'overview' || t.id === 'ports' || (t.id === 'interfaces' && has('l3') && !has('l2'));
      const front = wantsFront && (Object.keys(d.config.ports).length || has('passive')) ? frontPanel({
        modelId: d.model, selected: dev.selected, light: (p) => portLight(a, d.id, p), onPort: Object.keys(d.config.ports).length ? onPort : undefined,
        disabled: (p) => dev.f.draft.ports[p]?.enabled === false,
      }) : null;
      const submitted = game.siteState().submitted;
      return [
        h('div.sheet-tabs', null, tabBar(tabs.map((x) => ({ id: x.id, label: x.label, ...badge(x) })), t.id, switchTab, 'Settings')),
        front ? h('div.front-wrap', null, front) : null,
        h('div.sheet-body.device-body', { key: `tab-${t.id}`, role: 'tabpanel', 'aria-label': t.label },
          d.locked ? h('p.notice', null, status('info', 'Belongs to the provider.'), ' You can read these settings but not change them.') : null,
          moved ? h('p.notice', null, status('warn', 'This device changed while you were editing.'), ' ', btn('Load the current settings', () => { reload(); ctx.render(); }, { small: true })) : null,
          has('host') ? webLine(a, d) : null,
          t.view(dev)),
        h('footer.sheet-foot', null,
          h('div.foot-status', { role: 'status' }, visible.length ? h('span', null, status('bad', plural(visible.length, 'thing') + ' to fix: '), h('button', { type: 'button', class: 'link', onclick: () => goTo(visible[0]) }, visible[0].message))
            : isDirty ? status('warn', 'Changes not applied yet') : d.locked ? null : h('span.dim', null, 'No unsaved changes')),
          btn('Copy settings', copy, { small: true, title: 'Copy to another device of the same model' }),
          clip && clip.model === d.model && !d.locked ? btn('Paste settings', paste, { small: true, title: `Paste the settings copied from ${clip.name}` }) : null,
          has('passive') || has('ups') ? null : btn('Terminal', () => ctx.go('terminal', { deviceId: d.id }), { small: true, action: 'terminal' }),
          d.locked ? null : btn('Undo changes', () => { reload(); ctx.render(); }, { disabled: !isDirty, action: 'revert' }),
          d.locked ? null : btn('Apply', apply, { primary: true, action: 'apply', disabled: !isDirty || submitted })),
      ];
    },
    after(layer) {
      if (!scrollTo) return;
      const card = layer.querySelector(`[data-if="${CSS.escape(scrollTo)}"]`);
      card?.scrollIntoView({ block: 'nearest' });
      scrollTo = null;
    },
  };
}
