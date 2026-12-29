import { createGame } from './core/game.js';
import { getSite } from './content/index.js';
import { createEngine } from './engine/index.js';
import { createUI } from './ui/index.js';

const params = new URLSearchParams(location.search);
const boot = document.getElementById('boot');

function browserStorage() {
  if (params.has('fresh')) return null;
  try { return window.localStorage; } catch { return null; }
}

function main() {
  const game = createGame({ storage: browserStorage() });
  const { store, actions, bus } = game;
  if (params.get('quality') === 'low') store.get().settings.quality = 'low';

  let engine;
  try {
    engine = createEngine({ canvas: document.getElementById('view'), game });
  } catch (err) {
    console.error(err);
    boot.textContent = 'This game needs WebGL, and your browser would not start it. Turn on hardware acceleration or try another browser.';
    return;
  }
  const ui = createUI({ root: document.getElementById('ui'), game });
  engine.start();
  window.addEventListener('resize', () => engine.resize());

  setInterval(() => {
    const s = store.get();
    const st = game.siteState();
    if (s.mode === 'site' && st && !st.submitted && s.ui.panel !== 'pause' && document.visibilityState === 'visible') st.elapsed += 1;
  }, 1000);

  const jump = params.get('site');
  if (jump && getSite(jump)) actions.travel(jump, { force: true });
  else {
    bus.emit('state:mode', { mode: 'title' });
    actions.openPanel('title');
  }

  window.__game = {
    game, engine, ui, ready: engine.ready, version: '1.0.0',
    state: () => store.get(),
    analysis: () => game.analysis(),
    report: () => game.report(),
    travel: (id) => actions.travel(id, { force: true }),
    solve: (id) => game.solve(id),
    open: (panel, p) => actions.openPanel(panel, p),
    close: () => actions.closePanel(),
    teleport: (...a) => engine.teleport(...a),
    lookAt: (t) => engine.lookAtTarget(t),
    aim: () => engine.currentTarget(),
    press: (verb) => game.interact.perform(verb, engine.currentTarget()),
  };
  boot.remove();
}

try { main(); } catch (err) {
  console.error(err);
  if (boot.isConnected) boot.textContent = 'Something went wrong while starting. Reload the page to try again.';
}
