import { MODELS } from '../sim/index.js';
import { getSite } from '../content/index.js';
import { DEFAULT_SETTINGS, newCareer } from './state.js';

export const SAVE_KEY = 'network-architect.save.v1';
export const BAD_KEY = 'network-architect.save.bad';

const siteUsable = (id, s) => {
  try {
    return !!getSite(id) && s?.siteId === id && Object.values(s.devices).every((d) => MODELS[d.model] && d.config)
      && Object.values(s.links).every((l) => s.devices[l.a.dev] && s.devices[l.b.dev]);
  } catch { return false; }
};

/** Returns the saved part of the state, or null. Damaged saves are set aside, not deleted. */
export function loadSave(storage) {
  let raw = null;
  try {
    raw = storage?.getItem(SAVE_KEY) ?? null;
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data.version !== 1 || typeof data.career?.cash !== 'number') throw new Error('unknown save');
    const sites = Object.fromEntries(Object.entries(data.sites ?? {})
      .filter(([id, s]) => siteUsable(id, s)).map(([id, s]) => [id, { bought: {}, ...s }]));
    return {
      career: { ...newCareer(), ...data.career }, settings: { ...DEFAULT_SETTINGS, ...data.settings },
      siteId: sites[data.siteId] ? data.siteId : null, sites,
    };
  } catch {
    try { if (raw) { storage.setItem(BAD_KEY, raw); storage.removeItem(SAVE_KEY); } } catch { /* storage blocked */ }
    return null;
  }
}

export function writeSave(storage, state) {
  try {
    const sites = Object.fromEntries(Object.entries(state.sites).filter(([, s]) => !s.submitted));
    storage?.setItem(SAVE_KEY, JSON.stringify({
      version: 1, savedAt: new Date().toISOString(), career: state.career, settings: state.settings,
      siteId: state.siteId, sites,
    }));
    return true;
  } catch { return false; }
}

/** Debounced autosave. Returns a flush function. */
export function attachAutosave(game, storage, delay = 500) {
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (game.store.get().mode !== 'title' || game.hasSave()) writeSave(storage, game.store.get());
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(flush, delay); };
  for (const e of ['site:changed', 'site:enter', 'inventory:changed', 'career:changed', 'settings:changed']) game.bus.on(e, soon);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  }
  return flush;
}
