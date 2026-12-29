// Formatting helpers and small building blocks shared by every panel.
import { h } from './dom.js';
import { getItem, getPort } from '../sim/index.js';

export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
export const speed = (mbps) => (!mbps ? 'no link' : mbps >= 1000 ? `${+(mbps / 1000).toFixed(1)} Gbps` : `${Math.round(mbps)} Mbps`);
export const clockTime = (sec) => {
  const m = Math.floor((sec ?? 0) / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const itemDef = (id) => { try { return getItem(id); } catch { return null; } };
export const devName = (st, id) => st?.devices[id]?.name ?? (id === 'internet' ? 'the internet' : id);
export const portLabel = (st, dev, port) => {
  const d = st?.devices[dev];
  return (d && getPort(d.model, port)?.label) || port;
};
export const endLabel = (st, end) => `${devName(st, end.dev)} ${portLabel(st, end.dev, end.port)}`;
export const linkAt = (st, dev, port) => Object.values(st?.links ?? {})
  .find((l) => (l.a.dev === dev && l.a.port === port) || (l.b.dev === dev && l.b.port === port)) ?? null;

/** Plain words for the link and power codes in an Analysis. */
export const REASON_TEXT = {
  ok: 'Working', 'no-power': 'No power at one end', 'port-disabled': 'Port is shut down', 'unplugged-far-end': 'Nothing on the far end',
  'too-long': 'Run is too long for this cable', 'connector-mismatch': 'Plug does not match the port',
  'transceiver-mismatch': 'The two transceivers are different types', 'fiber-type-mismatch': 'Fibre type does not match the transceiver',
  'speed-mismatch': 'The two ends are set to different speeds', cut: 'Cable is cut', 'txrx-reversed': 'Transmit and receive pairs are swapped',
  'bpdu-guard': 'BPDU guard shut the port', 'bad-termination': 'Badly made plug',
  'poe-missing': 'Needs power over Ethernet and gets none', 'poe-exceeded': 'The switch has run out of PoE watts',
  'poe-standard': 'Needs a stronger PoE standard than the switch offers', down: 'Switched off',
  'no-ssid': 'No access point offers that network name', 'bad-auth': 'Wrong password or security type', 'weak-signal': 'Signal too weak',
  unsupported: 'Device cannot use that security type', 'no-radius': 'The RADIUS server did not answer', full: 'Access point is full',
};
export const reasonText = (code) => REASON_TEXT[code] ?? String(code ?? '').replace(/-/g, ' ');

const MARK = { ok: '\u2713', warn: '!', bad: '\u2715', info: 'i', off: '\u2013' };
/** Status is always a mark plus a word, never colour alone. */
export const status = (tone, text) => h('span', { class: `status ${tone}` }, h('span.mark', { 'aria-hidden': 'true' }, MARK[tone]), text);
export const mark = (tone, label) => h('span', { class: `mark solo ${tone}`, role: 'img', 'aria-label': label ?? tone }, MARK[tone]);

/** @param {{primary?, danger?, quiet?, small?, action?, disabled?, title?, key?, pressed?, class?, label?}} o */
export function btn(label, onclick, o = {}) {
  const cls = ['btn', o.primary && 'primary', o.danger && 'danger', o.quiet && 'quiet', o.small && 'small', o.class].filter(Boolean).join(' ');
  return h('button', {
    type: 'button', class: cls, onclick, disabled: !!o.disabled, title: o.title, key: o.key, 'data-action': o.action,
    'aria-pressed': o.pressed === undefined ? undefined : String(o.pressed), 'aria-label': o.label,
  }, label);
}

export const kv = (pairs, cls = '') => h('dl', { class: `kv ${cls}` }, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
export const section = (title, ...kids) => h('section.block', null, title ? h('h3', null, title) : null, kids);
export const empty = (text) => h('p.empty', null, text);
export const stamp = (word, tone, sub) => h('div', { class: `stamp ${tone}`, role: 'img', 'aria-label': `${word}${sub ? `, ${sub}` : ''}` }, h('b', null, word), sub ? h('span', null, sub) : null);
export const stars = (n, cls = '') => h('span', { class: `stars ${cls}`, role: 'img', 'aria-label': `${n} of 3 stars` },
  [0, 1, 2].map((i) => h('span', { class: i < n ? 'on' : 'off' }, i < n ? '\u2605' : '\u2606')));

/** Roving tab list. tabs: {id, label, badge?} */
export function tabBar(tabs, current, pick, label) {
  const move = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const t = tabs[(to + tabs.length) % tabs.length];
    const bar = e.currentTarget;
    pick(t.id);
    setTimeout(() => bar.querySelector('[aria-selected="true"]')?.focus(), 0);
  };
  return h('div.tabs', { role: 'tablist', 'aria-label': label, onkeydown: move }, tabs.map((t) => h('button', {
    key: t.id, type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(t.id === current), tabindex: t.id === current ? 0 : -1,
    'data-tab': t.id, onclick: () => pick(t.id),
  }, t.label, t.badge ? h('span', { class: `tab-badge ${t.tone ?? ''}` }, t.badge) : null)));
}

/** Issue list with severity words. */
export function issueList(issues, { onDevice, max = 40 } = {}) {
  const word = { error: ['bad', 'Fault'], warn: ['warn', 'Warning'], info: ['info', 'Note'] };
  return h('ul.issues', null, issues.slice(0, max).map((i) => h('li', null,
    status(...word[i.severity]), h('span.issue-text', null, i.message),
    onDevice && i.deviceId ? btn('Open', () => onDevice(i), { small: true, quiet: true }) : null)));
}
