import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../../src/core/game.js';
import { BAD_KEY, SAVE_KEY } from '../../src/core/save.js';
import { tutorialNote } from '../../src/core/tutorial.js';
import { deepMerge } from '../../src/core/state.js';
import { SITES, SOLUTIONS } from '../../src/content/index.js';

const memoryStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const atHome = (opts) => { const g = createGame(opts); g.actions.travel('home', { force: true }); return g; };
const homeStep = (op, pred = () => true) => SOLUTIONS.home.steps.find((s) => s.op === op && pred(s));

let g;
beforeEach(() => { g = atHome(); });

describe('deepMerge', () => {
  it('merges objects, replaces arrays, keeps nulls, does not alias', () => {
    const base = { a: { x: 1, y: [1, 2] }, b: 2 };
    const out = deepMerge(base, { a: { y: [3], z: null } });
    expect(out).toEqual({ a: { x: 1, y: [3], z: null }, b: 2 });
    out.a.y.push(9);
    expect(base.a.y).toEqual([1, 2]);
  });
});

describe('money', () => {
  it('uses the budget, then own cash, and refunds cash first', () => {
    const { budget } = g.site();
    const price = 95;
    const n = Math.floor(budget / price) + 1;
    expect(g.actions.buy('rt-home', n).ok).toBe(true);
    const own = n * price - budget;
    expect(g.siteState().fromCash).toBe(own);
    expect(g.store.get().career.cash).toBe(250 - own);
    g.actions.sell('rt-home', n);
    expect(g.siteState()).toMatchObject({ spent: 0, fromCash: 0, inventory: {} });
    expect(g.store.get().career.cash).toBe(250);
  });
  it('refuses what cannot be paid for, and unsold items', () => {
    expect(g.actions.buy('sw-spine')).toMatchObject({ ok: false, reason: 'no-funds' });
    expect(g.actions.buy('pc')).toMatchObject({ ok: false, reason: 'not-sold' });
    expect(g.siteState().spent).toBe(0);
  });
  it('only returns whole unused packs', () => {
    g.actions.buy('cat6', 2);
    g.siteState().inventory.cat6 -= 5;
    expect(g.actions.sellable('cat6')).toBe(1);
    expect(g.actions.sell('cat6', 2).ok).toBe(false);
    expect(g.actions.sell('cat6', 1).ok).toBe(true);
    expect(g.siteState().inventory.cat6).toBe(25);
  });
  it('refuses fractional and negative quantities', () => {
    expect(g.actions.buy('cat6', -1).ok).toBe(false);
    expect(g.actions.buy('cat6', 0.5).ok).toBe(false);
  });
});

describe('building', () => {
  const placeRouter = () => {
    const s = homeStep('place');
    g.actions.buy(s.model);
    return g.actions.place(s.model, s.mount, s.slot ?? null, s.id);
  };
  it('places, plugs, unplugs and picks up with stock kept exact', () => {
    expect(placeRouter().ok).toBe(true);
    g.actions.buy('cat6', 2);
    const link = homeStep('connect');
    const [a, b] = [link.a, link.b].map((e) => { const [dev, port] = e.split(':'); return { dev, port }; });
    const r = g.actions.connect(a, b, 'cat6');
    expect(r.ok).toBe(true);
    expect(g.siteState().inventory.cat6).toBe(60 - r.lengthM);
    expect(g.actions.connect(a, b, 'cat6').reason).toBe('occupied');
    const id = homeStep('place').id;
    expect(g.actions.pickUp(id).ok).toBe(true);
    expect(g.siteState().inventory).toEqual({ cat6: 60, 'rt-home': 1 });
    expect(Object.values(g.siteState().links).filter((l) => !l.fixed)).toHaveLength(0);
  });
  it('will not take client kit or edit provider kit', () => {
    expect(g.actions.pickUp('pc').reason).toBe('fixed');
    expect(g.actions.patchConfig('ont', { hostname: 'mine' }).reason).toBe('locked');
  });
  it('starts a cable, picks a type that fits, and cancels on the same port', () => {
    expect(g.actions.startCable('pc', 'eth0').reason).toBe('no-stock');
    g.actions.buy('cat5e');
    expect(g.actions.startCable('pc', 'eth0').ok).toBe(true);
    expect(g.store.get().hand).toMatchObject({ tool: 'cable', cable: 'cat5e', pending: { dev: 'pc', port: 'eth0' } });
    g.actions.startCable('pc', 'eth0');
    expect(g.store.get().hand.pending).toBeNull();
  });
  it('rejects invalid config without changing anything', () => {
    const before = JSON.stringify(g.siteState().devices.pc.config);
    const r = g.actions.patchConfig('pc', { l3: { eth0: { ip: '10.0.0.999', dhcp: false } } });
    expect(r.reason).toBe('invalid-config');
    expect(r.errors.length).toBeGreaterThan(0);
    expect(JSON.stringify(g.siteState().devices.pc.config)).toBe(before);
  });
  it('prompts match what the action will do', () => {
    placeRouter();
    const p = g.interact.prompt({ kind: 'port', deviceId: 'pc', portId: 'eth0' });
    expect(p.actions.map((a) => a.key)).toEqual(['E', 'F']);
    g.interact.perform('configure', { kind: 'device', deviceId: 'pc' });
    expect(g.store.get().ui).toEqual({ panel: 'device', params: { deviceId: 'pc' } });
  });
});

describe('results cache', () => {
  it('does not survive a reset', async () => {
    expect((await g.solve('home')).passed).toBe(true);
    g.actions.resetSite();
    expect(g.report().passed).toBe(false);
  });
});

describe('career', () => {
  it('failing to hand over changes nothing', () => {
    const r = g.actions.submitSite();
    expect(r).toMatchObject({ ok: true, payout: 0 });
    expect(r.report.passed).toBe(false);
    expect(g.siteState().submitted).toBe(false);
  });
  it('pays, unlocks, locks the finished site, and does not pay twice for the same result', async () => {
    const next = SITES.find((s) => s.unlockAfter === 'home');
    expect(g.actions.isUnlocked(next.id)).toBe(false);
    await g.solve('home');
    const cash = g.store.get().career.cash;
    const { payout } = g.actions.submitSite();
    expect(payout).toBeGreaterThan(0);
    expect(g.store.get().career.cash).toBe(cash + payout);
    expect(g.actions.isUnlocked(next.id)).toBe(true);
    expect(g.actions.buy('cat6').reason).toBe('submitted');
    expect(g.actions.submitSite().reason).toBe('submitted');
    g.actions.travel('hub');
    g.actions.travel('home');
    expect(g.siteState().submitted).toBe(false);
    await g.solve('home');
    expect(g.actions.submitSite().payout).toBe(0);
  });
  it('counts attempts only when the answer changes', () => {
    const lib = SITES.find((s) => s.id === 'library');
    g.actions.travel('library', { force: true });
    const q = lib.requirements.find((r) => r.type === 'diagnosis');
    const wrong = q.params.options.find((o) => o.id !== q.params.answer).id;
    g.actions.answer(q.id, wrong);
    g.actions.answer(q.id, wrong);
    expect(g.siteState().answers[q.id].attempts).toBe(1);
    expect(g.actions.answer(q.id, q.params.answer).correct).toBe(true);
  });
});

describe('save', () => {
  it('round-trips work in progress', () => {
    const storage = memoryStorage();
    const a = atHome({ storage });
    a.actions.buy('cat6');
    a.flushSave();
    const b = createGame({ storage });
    expect(b.hasSave()).toBe(true);
    b.actions.continueGame();
    expect(b.siteState()).toEqual(a.siteState());
  });
  it('sets a damaged save aside', () => {
    const storage = memoryStorage({ [SAVE_KEY]: '{nope' });
    expect(createGame({ storage }).hasSave()).toBe(false);
    expect(storage.getItem(BAD_KEY)).toBe('{nope');
  });
  it('survives storage that throws', () => {
    const bad = () => { throw new Error('denied'); };
    const x = atHome({ storage: { getItem: bad, setItem: bad, removeItem: bad } });
    expect(() => x.flushSave()).not.toThrow();
  });
});

describe('tutorial', () => {
  it('the home solution walks through every step it can cause', async () => {
    const targets = vi.fn();
    g.bus.on('tutorial:target', targets);
    await g.solve('home');
    expect(targets).toHaveBeenCalled();
    expect(g.siteState().tutorialStep).toBeGreaterThanOrEqual(0);
  });
});

describe('home guide when the player plugs in the wrong thing', () => {
  const R = 'rt-home-1';
  const plug = (dev, port, rPort) => g.actions.connect({ dev, port }, { dev: R, port: rPort }, 'cat6').linkId;
  const stepId = () => g.site().tutorial[g.siteState().tutorialStep].id;
  beforeEach(() => {
    g.actions.openPanel('brief');
    g.actions.buy('rt-home');
    g.actions.place('rt-home', 'shelf-router');
    g.actions.buy('cat6', 3);
  });
  it('explains an ONT cable in a LAN port, then moves on once it is right', () => {
    const l = plug('ont', 'lan1', 'lan1');
    expect(stepId()).toBe('wan');
    expect(tutorialNote(g)).toMatch(/WAN/);
    g.actions.disconnect(l);
    plug('ont', 'lan1', 'wan');
    expect(stepId()).toBe('lan');
    expect(tutorialNote(g)).toBeNull();
  });
  it('explains that the laptop is not the Work PC, and continues with either cabling order', () => {
    plug('ont', 'lan1', 'wan');
    plug('laptop', 'eth0', 'lan1');
    expect(stepId()).toBe('lan');
    expect(tutorialNote(g)).toMatch(/Work PC/);
    plug('pc', 'eth0', 'lan2');
    expect(stepId()).toBe('nas');
    expect(tutorialNote(g)).toMatch(/Backup drive/);
    plug('nas', 'eth0', 'lan3');
    expect(stepId()).toBe('printer');
    plug('printer', 'eth0', 'lan4');
    expect(stepId()).toBe('secure');
  });
});

describe('every site through the real actions', () => {
  it.each(Object.keys(SOLUTIONS))('%s: fails untouched, passes with its solution, pays out', async (id) => {
    g.actions.travel(id, { force: true });
    expect(g.report().passed).toBe(false);
    const report = await g.solve(id);
    expect(report.results.filter((r) => !r.pass).map((r) => `${r.id}: ${r.detail}`)).toEqual([]);
    expect(report.stars).toBe(3);
    expect(g.siteState().fromCash).toBe(0);
    expect(g.actions.submitSite().payout).toBeGreaterThan(0);
  });
});
