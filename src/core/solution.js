import { checkConnect, getCable } from '../sim/index.js';
import { linkAt, parseEnd } from './state.js';

/** Buys what each step lacks, then performs it through the normal game actions. */
export function applySolution(game, solution) {
  const { actions } = game;
  const errors = [];
  const st = () => game.siteState();
  const need = (itemId, units, pack = 1) => {
    const short = units - (st().inventory[itemId] ?? 0);
    return short > 0 ? actions.buy(itemId, Math.ceil(short / pack)) : { ok: true };
  };
  const run = {
    place: (s) => { const r = need(s.model, 1); return r.ok ? actions.place(s.model, s.mount, s.slot ?? null, s.id) : r; },
    module: (s) => { const r = need(s.module, 1); return r.ok ? actions.insertModule(s.dev, s.port, s.module) : r; },
    connect: (s) => {
      const a = parseEnd(s.a);
      const b = parseEnd(s.b);
      const c = checkConnect(game.site(), st(), a, b, s.cable);
      if (!c.ok) return c;
      const cable = getCable(s.cable);
      const r = need(s.cable, cable.unit === 'm' ? c.lengthM : 1, cable.pack);
      return r.ok ? actions.connect(a, b, s.cable) : r;
    },
    disconnect: (s) => {
      const e = parseEnd(s.port);
      const l = linkAt(st(), e.dev, e.port);
      return l ? actions.disconnect(l.id) : { ok: false, message: 'nothing is plugged in there' };
    },
    remove: (s) => actions.pickUp(s.dev),
    config: (s) => actions.patchConfig(s.dev, s.patch),
    answer: (s) => actions.answer(s.req, s.value),
  };
  solution.steps.forEach((step, i) => {
    let r;
    try { r = run[step.op] ? run[step.op](step) : { ok: false, message: 'unknown step' }; } catch (e) { r = { ok: false, message: e.message }; }
    if (!r.ok) errors.push(`step ${i + 1} (${step.op} ${step.id ?? step.dev ?? step.a ?? step.port ?? step.req ?? ''}): ${r.message}`);
  });
  return { ok: errors.length === 0, errors };
}
