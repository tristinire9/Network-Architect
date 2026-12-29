const matches = (where = {}, payload) => Object.entries(where).every(([k, v]) => payload?.[k] === v);

/** Things that leave a trace in the state count even if done early, or in the other cable direction. */
function alreadyDone(cond, st) {
  const { event, where } = cond;
  if (event === 'device:placed') {
    return Object.values(st.devices).some((d) => !d.fixed && matches(where, { deviceId: d.id, model: d.model, mount: d.mount }));
  }
  if (event === 'link:added') {
    return Object.values(st.links).some((l) => !l.fixed && [[l.a, l.b], [l.b, l.a]].some(([a, b]) => matches(where, {
      linkId: l.id, cable: l.cable, aDev: a.dev, aPort: a.port, bDev: b.dev, bPort: b.port,
    })));
  }
  if (event === 'inventory:changed') {
    const id = where?.itemId;
    return !!id && ((st.inventory[id] ?? 0) > 0 || Object.values(st.devices).some((d) => !d.fixed && d.model === id)
      || Object.values(st.links).some((l) => !l.fixed && l.cable === id));
  }
  return false;
}

/** Why the current step has not completed yet, in words, or null when there is nothing useful to say. */
export function tutorialNote(game) {
  const st = game.siteState();
  const step = game.site()?.tutorial?.[st?.tutorialStep];
  if (!step) return null;
  const farPort = (dev, port) => {
    for (const l of Object.values(st.links)) {
      if (l.a.dev === dev && l.a.port === port) return l.b.port;
      if (l.b.dev === dev && l.b.port === port) return l.a.port;
    }
    return null;
  };
  const wrong = step.mistakes?.find((m) => {
    const far = farPort(m.dev, m.port);
    return far !== null && far !== m.notPort;
  });
  if (wrong) return wrong.text;
  if (!step.until.req) return null;
  const result = game.report().results.find((r) => r.id === step.until.req);
  return result && !result.pass ? result.detail : null;
}

/** Advances site.tutorial as its conditions are met. Core owns this; the UI only displays the step. */
export function attachTutorial(game) {
  let busy = false;
  const check = (name, payload) => {
    const st = game.siteState();
    const steps = game.site()?.tutorial;
    if (busy || !st || !steps || st.submitted || name === 'tutorial:target') return;
    busy = true;
    try {
      let first = true;
      while (st.tutorialStep < steps.length) {
        const { until } = steps[st.tutorialStep];
        const met = until.req
          ? game.report().results.find((r) => r.id === until.req)?.pass
          : (first && name === until.event && matches(until.where, payload)) || alreadyDone(until, st);
        if (!met) break;
        first = false; // one event completes one step, then only lasting state counts
        game.actions.setTutorialStep(st.tutorialStep + 1);
      }
    } finally { busy = false; }
  };
  const skip = new Set(['sfx', 'toast', 'aim:change', 'hand:changed', 'settings:changed']);
  game.bus.on('*', (name, payload) => { if (!skip.has(name)) check(name, payload); });
  game.bus.on('site:enter', () => {
    const st = game.siteState();
    if (st) game.actions.setTutorialStep(st.tutorialStep);
  });
}
