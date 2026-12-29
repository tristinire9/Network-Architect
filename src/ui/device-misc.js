// Overview, wireless, services and management.
import { h } from './dom.js';
import { CHANNELS_24, CHANNELS_5, devicePose, isEnterprise, isPskSecurity, MTUS, SERVICES, SNMP_MODES, WIDTHS, wifiAt } from '../sim/index.js';
import { OBJECTIVES } from '../content/index.js';
import { vlanName } from './device-l2.js';
import { btn, devName, empty, issueList, itemDef, kv, plural, reasonText, section, speed, status } from './widgets.js';

const SEC = {
  open: 'Open, no password', wep: 'WEP (broken, never use)', 'wpa2-psk': 'WPA2 Personal', 'wpa3-sae': 'WPA3 Personal (SAE)', 'wpa2-wpa3': 'WPA2 and WPA3 mixed',
  'wpa2-enterprise': 'WPA2 Enterprise (802.1X)', 'wpa3-enterprise': 'WPA3 Enterprise (802.1X)',
};
export const securityName = (s) => SEC[s]?.replace(/ \(.*/, '') ?? s;
const lockedSet = (dev, ...kids) => h('fieldset.plain-set', { disabled: dev.device.locked }, kids);

export function overviewTab(dev) {
  const { f, ctx, device, model } = dev;
  const a = ctx.game.analysis();
  const live = a.devices[device.id];
  const st = ctx.game.siteState();
  const issues = a.issues.filter((i) => i.deviceId === device.id || (i.linkId && [st.links[i.linkId]?.a.dev, st.links[i.linkId]?.b.dev].includes(device.id)));
  const ifs = Object.values(live?.ifs ?? {});
  const poe = live?.poe;
  return h('div.split-even', null,
    h('div', null,
      h('fieldset.plain-set', { disabled: device.locked },
        h('div.form-grid', null,
          h('div.field', null, h('label', { for: 'dev-name' }, 'Name'), h('input', { id: 'dev-name', value: dev.name, maxlength: 40, autocomplete: 'off', oninput: (e) => dev.setName(e.target.value) }), dev.name.trim() ? null : h('p.err', null, '\u2715 Give the device a name.')),
          f.text('hostname', 'Hostname', { max: 63, hint: 'How it names itself on the network.' }),
          f.select('mtu', 'MTU', MTUS.map((m) => [m, m === 1500 ? '1500 bytes (standard)' : '9000 bytes (jumbo frames)']), { hint: f.draft.mtu === 9000 ? 'Every device on the path needs the same MTU.' : null }))),
      section('About', h('p', null, model.blurb),
        kv([['Model', model.name], ['Power', live?.powered === false ? status('bad', reasonText(live.powerReason) || 'Off') : status('ok', 'On')],
          model.watts ? ['Own draw', `${model.watts} W`] : null, model.poe?.role === 'pd' ? ['Needs PoE', `${model.poe.watts} W, 802.3${model.poe.standard}`] : null,
          model.throughputMbps ? ['Forwards up to', speed(model.throughputMbps)] : null, model.vpnMbps ? ['Encrypts up to', speed(model.vpnMbps)] : null,
          live?.upsBacked ? ['Battery', status('ok', 'Backed by a UPS')] : null, device.mount && device.slot ? ['Rack slot', `U${device.slot}`] : null]),
        poe ? h('div.poe', null, h('div.line', null, h('span', null, 'PoE budget'), h('b', null, `${Math.round(poe.usedW * 10) / 10} of ${poe.budgetW} W`)), h('div', { class: `meter${poe.usedW > poe.budgetW * 0.9 ? ' high' : ''}` }, h('span', { style: { width: `${Math.min(100, (100 * poe.usedW) / poe.budgetW)}%` } }))) : null),
      model.objectives?.length ? h('p.obj-tags', null, h('span.dim', null, 'Codex: '), model.objectives.map((o) => h('button', { type: 'button', class: 'tag', title: OBJECTIVES[o]?.title, 'aria-label': `Codex, objective ${o}`, onclick: () => ctx.go('codex', { entryId: o }) }, o))) : null),
    h('div', null,
      section('Addresses now', ifs.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Interface'), h('th', null, 'Address'), h('th', null, 'State'))), h('tbody', null, ifs.map((i) => h('tr', { key: i.ifId }, h('td.mono', null, i.ifId),
        h('td', null, i.ip ? h('span.mono', null, `${i.ip}/${i.prefix}`) : h('span.dim', null, 'none'), i.source ? h('span.dim', null, { static: ' static', dhcp: ' DHCP', apipa: ' self-assigned' }[i.source]) : null),
        h('td', null, i.up ? status('ok', 'Up') : status('off', 'Down')))))) : empty('No addresses. This device only passes traffic along.')),
      section('Problems here', issues.length ? issueList(issues) : h('p', null, status('ok', 'None found')))));
}

export function wirelessTab(dev) {
  const { f, ctx, device, model } = dev;
  const cfg = f.draft;
  const a = ctx.game.analysis();
  if (cfg.wifi) return clientTab(dev, a);
  const st = ctx.game.siteState();
  const joined = Object.entries(a.wifi).filter(([, w]) => w.associated && w.apId === device.id);
  const onlyOne = !model.caps.includes('l2');
  const enterprise = cfg.ssids.some((s) => isEnterprise(s.security));
  const radio = (band) => {
    const r = cfg.radios[band];
    const p = (k) => ['radios', band, k];
    return h('div.card', { key: band }, h('div.card-head', null, h('h4', null, `${band} GHz radio`), h('label.check', null, h('input', { type: 'checkbox', checked: r.enabled, onchange: (e) => f.set(p('enabled'), e.target.checked) }), h('span', null, 'On'))),
      h('div.form-grid.three', null,
        f.select(p('channel'), 'Channel', (band === '5' ? CHANNELS_5 : CHANNELS_24).map((c) => [c, band === '2.4' && [1, 6, 11].includes(c) ? `${c}  (clean set)` : `${c}`])),
        f.select(p('width'), 'Width', WIDTHS[band].map((w) => [w, `${w} MHz`])),
        f.select(p('power'), 'Power', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])),
      h('p.hint-text', null, band === '2.4' ? 'Longer range, slower. Only channels 1, 6 and 11 at 20 MHz stay clear of each other.' : 'Faster, shorter range. Wider channels are quicker but overlap more easily.'));
  };
  const newSsid = () => f.edit((d) => { const n = d.ssids.reduce((m, s) => Math.max(m, Number(/^ssid(\d+)$/.exec(s.id)?.[1] ?? 0)), 0) + 1; d.ssids.push({ id: `ssid${n}`, name: '', security: 'wpa2-wpa3', psk: '', vlan: 1, bands: ['2.4', '5'], hidden: false, isolation: false, captivePortal: false }); });
  return [lockedSet(dev,
    h('div.cards', null, radio('5'), radio('2.4')),
    section('Networks (SSIDs)',
      h('div.cards.one', null, cfg.ssids.map((s, i) => {
        const at = `ssids.${i}`;
        return h('div.card', { key: s.id }, h('div.card-head', null, h('h4', null, s.name || 'New network'), h('span.dim', null, onlyOne ? '' : `VLAN ${s.vlan}${vlanName(cfg, s.vlan) && s.vlan !== 1 ? ` ${vlanName(cfg, s.vlan)}` : ''}`), btn('Remove', () => f.edit((d) => { d.ssids.splice(i, 1); }), { small: true, quiet: true, label: `Remove network ${s.name}` })),
          h('div.form-grid.three', null,
            f.text(`${at}.name`, 'Network name', { keep: true, plain: true, max: 32, placeholder: 'Copper Kettle' }),
            f.select(`${at}.security`, 'Security', Object.entries(SEC), { hint: s.security === 'open' ? 'Anyone can join and listen in.' : s.security === 'wep' ? 'Can be cracked in minutes.' : s.security === 'wpa3-sae' ? 'Older devices cannot join.' : null }),
            isPskSecurity(s.security) || s.security === 'wep' ? f.text(`${at}.psk`, 'Wi-Fi password', { keep: true, max: 63, hint: '8 characters at least. 12 or more is better.' }) : isEnterprise(s.security) ? h('div.field', null, h('span.lab', null, 'Sign-in'), h('span', null, 'Each person signs in through RADIUS, set up below.')) : h('span', null),
            onlyOne ? null : f.num(`${at}.vlan`, 'VLAN', { hint: 'Clients land in this VLAN. The switch port must carry it.' }),
            h('div.field', { role: 'group', 'aria-label': 'Bands' }, h('span.lab', null, 'Bands'), h('div.tick-row', null, ['2.4', '5'].map((b) => h('label.check', { key: b }, h('input', { type: 'checkbox', checked: s.bands.includes(b), onchange: (e) => f.edit((d) => { d.ssids[i].bands = ['2.4', '5'].filter((x) => (x === b ? e.target.checked : s.bands.includes(x))); }) }), h('span', null, `${b} GHz`)))), f.err(`${at}.bands`) ? h('p.err', null, '\u2715 ', f.err(`${at}.bands`)) : null),
            h('div.field.stack', null, f.toggle(`${at}.isolation`, 'Keep clients apart (isolation)'), f.toggle(`${at}.captivePortal`, 'Welcome page (captive portal)'), f.toggle(`${at}.hidden`, 'Hide the name'))));
      })),
      cfg.ssids.length ? null : empty('No networks yet, so nobody can join.'),
      h('div.row', null, btn('Add network', newSsid, { small: true, action: 'add-ssid' }))),
    enterprise || cfg.radius.serverIp ? section('RADIUS server', h('p.explain', null, 'Enterprise Wi-Fi asks this server who may join. The secret must match the one on the server, and this access point needs its own address.'),
      h('div.form-grid', null, f.text('radius.serverIp', 'Server address', { nullable: true, placeholder: '10.0.0.5' }), f.text('radius.secret', 'Shared secret', { keep: true }))) : null),
  section(`Connected now (${joined.length}${model.wifi?.maxClients ? ` of ${model.wifi.maxClients}` : ''})`, joined.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Device'), h('th', null, 'Network'), h('th', null, 'Band'), h('th', null, 'Signal'), h('th', null, 'Rate'))),
    h('tbody', null, joined.map(([id, w]) => h('tr', { key: id }, h('td', null, devName(st, id)), h('td', null, w.ssid), h('td', null, `${w.band} GHz, ch ${w.channel}`), h('td', null, signal(w.rssi)), h('td', null, speed(w.mbps)))))) : empty('Nobody.'))];
}

/** Signal strength with a word, for people who do not read dBm yet. */
export function signal(rssi) {
  if (rssi === null || rssi === undefined) return status('bad', 'none');
  const [tone, word] = rssi >= -55 ? ['ok', 'excellent'] : rssi >= -67 ? ['ok', 'good'] : rssi >= -75 ? ['warn', 'weak'] : ['bad', 'too weak'];
  return status(tone, `${Math.round(rssi)} dBm, ${word}`);
}

function clientTab(dev, a) {
  const { f, ctx, device } = dev;
  const now = a.wifi[device.id];
  const eth = Object.values(a.devices[device.id]?.ifs ?? {}).find((i) => i.ifId === 'eth0' && i.up);
  const near = scan(ctx, device);
  return [lockedSet(dev,
    h('p.explain', null, 'Which wireless network this device should join. The name must match exactly, capitals included.'),
    h('div.form-grid.three', null,
      f.text('wifi.ssid', 'Network name', { keep: true, plain: true, max: 32, list: [...new Set(near.map((n) => n.ssid).filter(Boolean))] }),
      f.text('wifi.psk', 'Password', { keep: true, max: 63, hint: 'Leave empty for open or Enterprise networks.' }),
      f.toggle('wifi.eap', 'Has a staff sign-in (802.1X)', { hint: 'Needed for Enterprise networks.' }))),
  section('Right now', eth ? h('p', null, 'Using its cable, so Wi-Fi is idle.') : now?.associated ? kv([['Joined', now.ssid], ['Through', devName(ctx.game.siteState(), now.apId)], ['Band', `${now.band} GHz, channel ${now.channel}`], ['Signal', signal(now.rssi)], ['Rate', speed(now.mbps)], now.interferers ? ['Sharing the air with', plural(now.interferers, 'other radio')] : null])
    : h('p', null, status('bad', 'Not connected'), ' ', now?.reason ? `${reasonText(now.reason)}.` : '')),
  section('Networks in range of this device', near.length ? h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Name'), h('th', null, 'Band'), h('th', null, 'Signal'), h('th', null, 'Security'), h('th', null, ''))),
    h('tbody', null, near.map((n, i) => h('tr', { key: i }, h('td', null, n.ssid || h('span.dim', null, '(hidden name)')), h('td', null, `${n.band} GHz, ch ${n.channel}`), h('td', null, signal(n.rssi)), h('td', null, securityName(n.security)),
      h('td', null, n.ssid && !device.locked && n.ssid !== f.draft.wifi.ssid ? btn('Choose', () => f.set('wifi.ssid', n.ssid), { small: true, label: `Choose ${n.ssid}` }) : null))))) : empty('Nothing in range.'))];
}
function scan(ctx, device) {
  try { return wifiAt(ctx.game.analysis(), devicePose(ctx.game.site(), device).pos).filter((n) => n.apId && n.rssi >= -85); } catch { return []; }
}

export function servicesTab(dev) {
  const { f } = dev;
  const cfg = f.draft;
  const WHAT = { http: 'Web pages', https: 'Secure web', dns: 'Names', dhcp: 'Addresses', ssh: 'Secure remote login', telnet: 'Cleartext login', ftp: 'File transfer', sftp: 'Secure file transfer', tftp: 'Simple file transfer', smtp: 'Mail', smtps: 'Secure mail', snmp: 'Monitoring', syslog: 'Log collection', ntp: 'Time', ldap: 'Directory', ldaps: 'Secure directory', smb: 'Shared folders', sql: 'Database', rdp: 'Remote desktop', sip: 'Phone calls', radius: 'Sign-in checks', rtsp: 'Video stream', dicom: 'Medical images', iscsi: 'Block storage' };
  return lockedSet(dev,
    cfg.radiusServer ? section('RADIUS server', h('p.explain', null, 'Checks sign-ins for Enterprise Wi-Fi.'), f.toggle('radiusServer.enabled', 'RADIUS server is on'), cfg.radiusServer.enabled ? h('div.form-grid', null, f.text('radiusServer.secret', 'Shared secret', { keep: true, hint: 'Type the same secret on each access point.' })) : null) : null,
    cfg.services ? section('Listening for', h('p.explain', null, 'A service answers only when it is ticked. Turn off what nobody needs.'),
      h('div.service-grid', null, Object.entries(SERVICES).filter(([k]) => k !== 'icmp').map(([k, s]) => h('label.check', { key: k }, h('input', { type: 'checkbox', checked: cfg.services.includes(k), 'data-path': `services.${k}`, onchange: (e) => f.edit((d) => { d.services = e.target.checked ? [...d.services, k] : d.services.filter((x) => x !== k); }) }), h('span', null, h('b', null, k), h('small', null, `${s.proto.toUpperCase()} ${s.port}. ${WHAT[k] ?? ''}`)))))) : null);
}

export function mgmtTab(dev) {
  const { f, ctx } = dev;
  const m = f.draft.mgmt;
  const weak = m.password.length < 12 || /admin|password/i.test(m.password);
  const collectors = Object.values(ctx.game.siteState().devices).filter((d) => itemDef(d.model)?.def.kind === 'server').map((d) => [Object.values(ctx.game.analysis().devices[d.id]?.ifs ?? {}).find((i) => i.ip)?.ip, d.name]).filter(([ip]) => ip);
  return h('fieldset.plain-set.split-even', { disabled: dev.device.locked },
    h('div', null,
      section('Admin password', f.text('mgmt.password', 'Password', { keep: true, max: 64 }), h('p', null, weak ? status('warn', 'Weak. Use 12 characters or more, and avoid "admin" and "password".') : status('ok', 'Strong enough'))),
      section('Ways to manage this device',
        f.toggle('mgmt.ssh', 'SSH (TCP 22)', { hint: 'Encrypted command line.' }), f.toggle('mgmt.https', 'HTTPS (TCP 443)', { hint: 'Encrypted web page.' }),
        f.toggle('mgmt.telnet', 'Telnet (TCP 23)', { hint: 'Sends the password in the clear.' }), f.toggle('mgmt.http', 'HTTP (TCP 80)', { hint: 'Sends the password in the clear.' }),
        m.telnet || m.http ? h('p', null, status('warn', 'Cleartext management is on')) : h('p', null, status('ok', 'Encrypted only')))),
    h('div', null, section('Monitoring',
      f.select('mgmt.snmp', 'SNMP', SNMP_MODES.map((s) => [s, { off: 'Off', v2c: 'v2c (cleartext community string)', v3: 'v3 (encrypted and signed)' }[s]]), { hint: 'Lets a monitoring server read counters and health.' }),
      f.text('mgmt.syslogServer', 'Syslog server', { nullable: true, placeholder: 'none', list: collectors, hint: 'Where to send log messages (UDP 514).' }),
      f.text('mgmt.ntpServer', 'Time server (NTP)', { nullable: true, placeholder: 'none', list: collectors, hint: 'Logs are only useful when every clock agrees (UDP 123).' }))));
}
