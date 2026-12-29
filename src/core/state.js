import { cableRun, defaultConfig, normalizeConfig } from '../sim/index.js';

export const DEFAULT_SETTINGS = Object.freeze({
  sensitivity: 1, fov: 72, invertY: false, volume: 0.6, quality: 'high', reducedMotion: false, textScale: 1,
});

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Deep merge: objects merge, arrays and scalars replace, null is a value. Returns a new object. */
export function deepMerge(base, patch) {
  if (!isPlain(patch)) return patch === undefined ? clone(base) : clone(patch);
  const out = isPlain(base) ? clone(base) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === '__proto__') continue;
    out[k] = isPlain(v) ? deepMerge(out[k], v) : clone(v);
  }
  return out;
}

export const newCareer = () => ({ cash: 250, completed: {}, quiz: {}, codexRead: {} });
export const newHand = () => ({ tool: 'hands', item: null, cable: 'cat6', pending: null });

export function createGameState() {
  return {
    version: 1, mode: 'title', career: newCareer(), settings: { ...DEFAULT_SETTINGS }, siteId: null, sites: {},
    hand: newHand(), ui: { panel: null, params: {} }, player: { pos: [0, 0, 0], yaw: 0, pitch: 0 },
  };
}

/** 'dev:port' -> {dev, port} */
export function parseEnd(s) {
  const i = s.indexOf(':');
  return { dev: s.slice(0, i), port: s.slice(i + 1) };
}

export function createSiteState(siteDef) {
  const st = {
    siteId: siteDef.id, rev: 0, devices: {}, links: {}, inventory: {}, bought: {}, spent: 0, fromCash: 0, elapsed: 0,
    submitted: false, answers: {}, tutorialStep: 0, briefRead: false,
  };
  for (const d of siteDef.devices ?? []) {
    st.devices[d.id] = {
      id: d.id, model: d.model, mount: d.mount, slot: d.slot ?? null, name: d.name, tags: [...(d.tags ?? [])],
      fixed: true, locked: !!d.locked, removable: !!d.removable,
      config: normalizeConfig(d.model, deepMerge(defaultConfig(d.model, d.id), d.config ?? {})),
      modules: { ...(d.modules ?? {}) },
    };
  }
  for (const l of siteDef.links ?? []) {
    const a = parseEnd(l.a);
    const b = parseEnd(l.b);
    st.links[l.id] = {
      id: l.id, cable: l.cable, a, b, lengthM: l.lengthM ?? (cableRun(siteDef, st, a, b).lengthM || 1),
      fault: l.fault ?? null, fixed: true, removable: l.removable !== false,
    };
  }
  return st;
}

/** The link plugged into a port, or null. */
export function linkAt(siteState, dev, port) {
  for (const l of Object.values(siteState.links)) {
    if ((l.a.dev === dev && l.a.port === port) || (l.b.dev === dev && l.b.port === port)) return l;
  }
  return null;
}
