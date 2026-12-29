// A draft of one device's settings, with labelled fields bound to it by path ("dhcp.pools.0.start").
import { h } from './dom.js';
import {
  broadcastOf, defaultIfConfig, formatIp, isValidIp, maskFromPrefix, networkOf, parseIp, usableHosts, validateConfig,
} from '../sim/index.js';
import { clone } from './widgets.js';

const keysOf = (path) => (Array.isArray(path) ? path : path.split('.'));
export const NUM = /^\d+$/;

/** "Network 10.0.0.0, hosts .1 to .126, broadcast .127" in words a learner can check their sums against. */
export function subnetText(ip, prefix) {
  if (!isValidIp(ip) || !(prefix >= 1 && prefix <= 32)) return null;
  const net = networkOf(ip, prefix); const last = broadcastOf(ip, prefix);
  if (prefix >= 31) return `${net}/${prefix}, ${usableHosts(prefix)} usable, no broadcast address`;
  return `Network ${net}/${prefix}. Hosts ${formatIp(parseIp(net) + 1)} to ${formatIp(parseIp(last) - 1)}. Broadcast ${last}.`;
}

export const prefixOptions = (min = 1, max = 32) => Array.from({ length: max - min + 1 }, (_, i) => {
  const p = max - i;
  const n = usableHosts(p);
  if (p === 0) return [0, '/0  0.0.0.0  (everything)'];
  return [p, `/${p}  ${maskFromPrefix(p)}  (${n.toLocaleString('en-US')} ${n === 1 ? 'host' : 'hosts'})`];
});

export function createForm({ modelId, config, onChange }) {
  const f = {
    modelId, draft: clone(config), touched: new Set(), showAll: false, raw: {}, errors: [],
  };
  let uid = 0;
  const ids = {};
  const idFor = (path) => (ids[path] ??= `f${uid += 1}-${Math.abs(hash(path))}`);
  const changed = () => { f.check(); onChange(); };

  f.check = () => { f.errors = validateConfig(modelId, f.draft); return f.errors; };
  // Prefix lengths contain dots in ids like "ge0.20", so interface paths are passed as arrays.
  f.get = (path) => keysOf(path).reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), f.draft);
  f.set = (path, value) => {
    const keys = keysOf(path);
    const last = keys[keys.length - 1];
    const parent = keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), f.draft);
    parent[last] = value;
    changed();
  };
  /** Any structural edit: adding, removing or moving rows. */
  f.edit = (fn) => { f.raw = {}; fn(f.draft); f.touched = new Set([...f.touched].filter((p) => !/\.\d+(\.|$)/.test(p))); changed(); };
  f.reset = (config2) => { f.draft = clone(config2); f.touched.clear(); f.showAll = false; f.raw = {}; changed(); };
  f.touch = (name) => { f.touched.add(name); onChange(); };
  const nameOf = (path) => keysOf(path).join('.');
  f.err = (path) => {
    const name = nameOf(path);
    if (!f.showAll && !f.touched.has(name)) return null;
    return f.errors.find((e) => e.path === name || (e.path.startsWith(`${name}.`) && /^\d+$/.test(e.path.slice(name.length + 1))))?.message ?? null;
  };

  /** Wraps a control with label, hint and error. With `bare`, the label is only read aloud (table cells). */
  function field(path, label, o, control) {
    const name = nameOf(path);
    const id = idFor(name);
    const error = f.err(path);
    const attrs = {
      id, 'data-path': name, 'aria-invalid': error ? 'true' : undefined, 'aria-label': o.bare ? label : undefined,
      'aria-describedby': error ? `${id}-e` : o.hint ? `${id}-h` : undefined, disabled: o.disabled || undefined,
    };
    return h('div', { class: `field${o.bare ? ' bare' : ''}${error ? ' bad' : ''} ${o.class ?? ''}`, key: o.key },
      o.bare ? null : h('label', { for: id }, label),
      control(attrs),
      error ? h('p.err', { id: `${id}-e` }, h('span', { 'aria-hidden': 'true' }, '\u2715 '), error) : o.hint ? h('p.hint-text', { id: `${id}-h` }, o.hint) : null);
  }

  f.text = (path, label, o = {}) => field(path, label, o, (a) => {
    const v = f.get(path);
    const listId = o.list ? `${a.id}-l` : undefined;
    const input = h('input', {
      ...a, type: o.type ?? 'text', class: o.plain ? '' : 'mono', value: v ?? '', placeholder: o.placeholder, spellcheck: 'false', autocomplete: 'off', maxlength: o.max, list: listId,
      oninput: (e) => { const t = e.target.value; f.set(path, o.nullable && !t.trim() ? null : o.keep ? t : t.trim()); o.after?.(t); },
      onblur: () => f.touch(nameOf(path)),
    });
    return listId ? h('span.with-list', null, input, h('datalist', { id: listId }, o.list.map((x) => (Array.isArray(x) ? h('option', { key: x[0], value: x[0] }, x[1]) : h('option', { key: x, value: x }))))) : input;
  });

  f.num = (path, label, o = {}) => field(path, label, o, (a) => h('input', {
    ...a, type: 'text', inputmode: 'numeric', class: 'mono short', value: f.get(path) ?? '', placeholder: o.placeholder, autocomplete: 'off',
    oninput: (e) => { const t = e.target.value.trim(); f.set(path, t === '' && o.nullable ? null : NUM.test(t) ? Number(t) : t); },
    onblur: () => f.touch(nameOf(path)),
  }));

  /** options: [value, label][]; values keep their type. */
  f.select = (path, label, options, o = {}) => field(path, label, o, (a) => choice(a, 'value' in o ? o.value : f.get(path), options, (v) => { f.touched.add(nameOf(path)); (o.set ?? ((x) => f.set(path, x)))(v); }));

  f.prefix = (path, label = 'Mask', o = {}) => f.select(path, label, prefixOptions(o.min ?? 1, o.maxPrefix ?? 32), o);

  f.toggle = (path, label, o = {}) => {
    const id = idFor(nameOf(path));
    return h('div.field.toggle', { key: o.key }, h('label.check', { for: id }, h('input', { id, type: 'checkbox', 'data-path': nameOf(path), checked: !!f.get(path), onchange: (e) => (o.set ?? ((v) => f.set(path, v)))(e.target.checked) }), h('span', null, label)),
      o.hint ? h('p.hint-text', null, o.hint) : null);
  };

  /** Comma separated addresses stored as an array. */
  f.ips = (path, label, o = {}) => field(path, label, o, (a) => {
    const name = nameOf(path);
    return h('input', {
      ...a, type: 'text', class: 'mono', value: f.raw[name] ?? (f.get(path) ?? []).join(', '), placeholder: o.placeholder, spellcheck: 'false', autocomplete: 'off',
      oninput: (e) => { f.raw[name] = e.target.value; f.set(path, e.target.value.split(/[\s,;]+/).filter(Boolean)); },
      onblur: () => { delete f.raw[name]; f.touch(name); },
    });
  });

  f.iface = (ifId, fields = {}) => ({ ...defaultIfConfig(ifId), ...fields });
  f.check();
  return f;
}

/** A select that keeps the type of its option values. */
export function choice(attrs, value, options, set) {
  const at = options.findIndex(([v]) => v === value);
  const list = at < 0 && value !== undefined ? [[value, value === null || value === '' ? 'Choose\u2026' : `${value}`], ...options] : options;
  const i = at < 0 ? (value === undefined ? -1 : 0) : at;
  return h('select', { ...attrs, value: i, onchange: (e) => { const o = list[Number(e.target.value)]; if (o) set(o[0]); } }, list.map(([v, text], n) => h('option', { key: `${v}`, value: n }, text)));
}

function hash(s) { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) | 0; return n; }
