// A very small virtual DOM. Text always goes through text nodes, never innerHTML,
// and patching in place keeps focus, caret and scroll positions across re-renders.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'defs', 'pattern']);

/** Build a vnode. Children may be nested arrays, strings, numbers, or falsy
 *  (kept as an empty text node, so optional siblings do not shift positions). */
export function h(tag, props, ...children) {
  if (props === null || props === undefined || typeof props !== 'object' || Array.isArray(props) || props.vtag) {
    if (props !== null && props !== undefined) children.unshift(props);
    props = {};
  }
  let cls = null;
  if (tag.includes('.')) { const parts = tag.split('.'); tag = parts.shift() || 'div'; cls = parts.join(' '); }
  if (cls) props = { ...props, class: props.class ? `${cls} ${props.class}` : cls };
  return { vtag: tag, key: props.key, props, children: flat(children, []) };
}

function flat(list, out) {
  for (const c of list) {
    if (c === null || c === undefined || c === false || c === true) { out.push({ text: '' }); continue; }
    if (Array.isArray(c)) flat(c, out);
    else out.push(typeof c === 'object' ? c : { text: String(c) });
  }
  return out;
}

function create(v, svg) {
  if (v.text !== undefined) return document.createTextNode(v.text);
  const inSvg = svg || v.vtag === 'svg';
  const el = inSvg && SVG_TAGS.has(v.vtag) ? document.createElementNS(SVG_NS, v.vtag) : document.createElement(v.vtag);
  el.__v = { props: {}, children: [] };
  el.__svg = inSvg;
  update(el, v);
  return el;
}

function update(el, v) {
  const prev = el.__v.props;
  const next = v.props;
  // Children first so <select value> finds its options.
  patchChildren(el, v.children);
  for (const k in prev) if (!(k in next)) setProp(el, k, undefined, prev[k]);
  for (const k in next) setProp(el, k, next[k], prev[k]);
  el.__v = v;
  if (next.ref) next.ref(el);
}

function setProp(el, k, val, old) {
  if (k === 'key' || k === 'ref') return;
  if (k.startsWith('on')) {
    const type = k.slice(2).toLowerCase();
    el.__on ??= {};
    if (!(type in el.__on)) el.addEventListener(type, (e) => { const fn = el.__on[type]; if (fn) fn(e); });
    el.__on[type] = val;
    return;
  }
  if (k === 'value') {
    const s = val === undefined || val === null ? '' : String(val);
    if (el.value !== s) el.value = s;
    return;
  }
  if (k === 'checked' || k === 'indeterminate' || k === 'open') { if (el[k] !== !!val) el[k] = !!val; return; }
  if (k === 'style' && val && typeof val === 'object') {
    const o = old && typeof old === 'object' ? old : {};
    for (const p in o) if (!(p in val)) el.style.removeProperty(p);
    for (const p in val) if (o[p] !== val[p]) el.style.setProperty(p, String(val[p]));
    return;
  }
  if (val === old) return;
  if (val === undefined || val === null || val === false) el.removeAttribute(k);
  else el.setAttribute(k, val === true ? '' : String(val));
}

const same = (node, v) => (v.text !== undefined
  ? node.nodeType === 3
  : node.nodeType === 1 && node.__v && node.__v.vtag === v.vtag && node.__v.key === v.key);

/** Make the children of `parent` match a tree, reusing nodes by key or position. */
export const patch = (parent, tree) => patchChildren(parent, flat(tree, []));

function patchChildren(parent, vnodes) {
  const keyed = new Map();
  const wanted = new Set();
  for (const v of vnodes) if (v.key !== undefined) wanted.add(v.key);
  for (const n of [...parent.childNodes]) {
    if (n.__v?.key === undefined) continue;
    if (wanted.has(n.__v.key)) keyed.set(n.__v.key, n); else n.remove();
  }
  let cur = parent.firstChild;
  for (const v of vnodes) {
    let node = null;
    if (v.key !== undefined) {
      const k = keyed.get(v.key);
      if (k && same(k, v)) node = k;
    } else {
      // Skip over keyed nodes that belong to someone else.
      if (cur && same(cur, v)) node = cur;
    }
    if (node) {
      if (node === cur) cur = cur.nextSibling;
      else parent.insertBefore(node, cur);
      if (v.text !== undefined) { if (node.nodeValue !== v.text) node.nodeValue = v.text; } else update(node, v);
    } else {
      node = create(v, parent.__svg);
      parent.insertBefore(node, cur);
      // Replace an unkeyed node in place rather than letting the tail shift.
      if (cur && v.key === undefined && cur.__v?.key === undefined && !same(cur, v)) { const gone = cur; cur = cur.nextSibling; gone.remove(); }
    }
  }
  while (cur) { const n = cur.nextSibling; cur.remove(); cur = n; }
}

/** Batch re-renders into one microtask. */
export function makeRenderer(fn) {
  let queued = false; let dead = false;
  const run = () => { queued = false; if (!dead) fn(); };
  const schedule = () => { if (!queued && !dead) { queued = true; queueMicrotask(run); } };
  schedule.now = () => { if (!dead) fn(); };
  schedule.stop = () => { dead = true; };
  return schedule;
}
