import { analyze, evaluate, getModule, getPort } from '../sim/index.js';
import { SOLUTIONS, getSite } from '../content/index.js';
import { createActions } from './actions.js';
import { createBus } from './bus.js';
import { createInteract } from './interact.js';
import { attachAutosave, loadSave } from './save.js';
import { applySolution } from './solution.js';
import { createGameState } from './state.js';
import { createStore } from './store.js';
import { attachTutorial } from './tutorial.js';

/** Remembers the last value while the key array is unchanged. */
function memo(fn) {
  let last = null;
  let value;
  return (...key) => {
    if (!last || key.some((k, i) => k !== last[i])) { value = fn(...key); last = key; }
    return value;
  };
}

/** @param {{storage?: Storage|null}} opts storage null or absent: nothing is saved */
export function createGame({ storage = null } = {}) {
  const state = createGameState();
  const saved = loadSave(storage);
  if (saved) Object.assign(state, saved);
  let resumable = !!saved;

  const game = {
    bus: createBus(),
    store: createStore(state),
    site: () => (state.siteId ? getSite(state.siteId) : null),
    siteState: () => (state.siteId ? state.sites[state.siteId] ?? null : null),
    /** True when there is something for "Continue" to continue. */
    hasSave: () => resumable,
    /** The cable connector a port accepts right now, or null for an empty cage that needs a module. */
    portConnector(device, portId) {
      const mod = device.modules[portId];
      if (mod) return getModule(mod).connector;
      return { rj45: 'rj45', 'sfp+': 'dac10', qsfp28: 'dac100' }[getPort(device.model, portId)?.media] ?? null;
    },
  };
  // siteState identity is part of the key, so a reset can never show stale results.
  const analysis = memo((site, st, _rev) => analyze(site, st));
  const report = memo((site, st, _rev, _spent) => evaluate(site, st));
  game.analysis = () => analysis(game.site(), game.siteState(), game.siteState()?.rev);
  game.report = () => report(game.site(), game.siteState(), game.siteState()?.rev, game.siteState()?.spent);
  game.actions = createActions(game);
  game.interact = createInteract(game);
  game.solve = async (siteId = state.siteId) => {
    if (state.siteId !== siteId) game.actions.travel(siteId, { force: true });
    game.actions.resetSite();
    const { ok, errors } = applySolution(game, SOLUTIONS[siteId]);
    if (!ok) console.warn(`solution for ${siteId}:`, errors.join('; '));
    return game.report();
  };
  attachTutorial(game);
  game.bus.on('site:enter', () => { resumable = true; });
  game.flushSave = storage ? attachAutosave(game, storage) : () => {};
  return game;
}
