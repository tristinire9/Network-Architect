import { h, patch, makeRenderer } from './dom.js';
import { TIPS } from '../content/index.js';
import { tutorialNote } from '../core/tutorial.js';
import { btn, endLabel, itemDef, mark, money, status } from './widgets.js';

const TOOLS = [['hands', '1', 'Hands'], ['cable', '2', 'Cable'], ['tester', '3', 'Tester']];
const KEYS = [['J', 'Job sheet'], ['B', 'Supplier'], ['I', 'Van stock'], ['M', 'Map'], ['R', 'Run checks'], ['H', 'Controls']];

/** Everything drawn over the 3D view while no panel is open, plus toasts and the travel card. */
export function createHud({ el, game, ctx, panelName }) {
  const { bus, store } = game;
  let prompt = null;
  let toasts = [];
  let toastId = 0;
  let travel = null;
  let travelNo = 0;
  let veil = false;
  let veilTimer = 0;
  let ignoreSmall = false;
  let tally = { rows: [], done: 0, total: 0, bonusDone: 0, bonusTotal: 0 };
  let tallyTimer = 0;
  let locked = false;
  const nolock = new URLSearchParams(location.search).has('nolock');
  const offs = [];
  const on = (name, fn) => offs.push(bus.on(name, fn));

  const reduced = () => store.get().settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --- requirement tally. Evaluating can take a while on big sites, so it waits for a pause in the action.
  function countNow() {
    tallyTimer = 0;
    const site = game.site();
    if (!site || site.hub || !game.siteState()) { tally = { rows: [], total: 0 }; render(); return; }
    const r = game.report();
    const by = new Map(r.results.map((x) => [x.id, x]));
    tally = {
      rows: site.requirements.map((q) => ({ id: q.id, label: q.label, required: q.required, pass: !!by.get(q.id)?.pass, part: by.get(q.id)?.progress ?? null })),
      done: r.requiredPassed, total: r.requiredTotal, bonusDone: r.bonusPassed, bonusTotal: r.bonusTotal,
    };
    render();
  }
  const count = (wait = 220) => { clearTimeout(tallyTimer); tallyTimer = setTimeout(countNow, wait); };

  function tallyView() {
    const site = game.site();
    if (!site || site.hub) return null;
    const { rows, done, total, bonusDone, bonusTotal } = tally;
    // Unfinished work first, so the short list shows what is left to do.
    const sorted = [...rows].sort((a, b) => a.pass - b.pass || b.required - a.required);
    const shown = sorted.slice(0, 7);
    return h('section.docket.tally', { 'aria-label': 'Requirements', 'data-hud': 'tally' },
      h('header', null, h('b', null, site.name), h('span', null, `${done ?? 0} of ${total} done`)),
      h('ul', null, shown.map((r) => h('li', { key: r.id, class: r.pass ? 'done' : '' }, h('span.box', { role: 'img', 'aria-label': r.pass ? 'done' : 'to do' }, r.pass ? '\u2713' : ''),
        h('span', null, r.label, r.required ? null : h('i', null, ' bonus'), r.part?.done ? h('b.part', null, ` ${r.part.done} of ${r.part.total}`) : null)))),
      total && done === total ? h('p.ready', null, status('ok', 'Ready to hand over.'), ' Press R.') : null,
      rows.length > shown.length || bonusTotal ? h('footer', null, [bonusTotal ? `Bonus ${bonusDone} of ${bonusTotal}` : null, rows.length > shown.length ? `${rows.length - shown.length} more on the job sheet` : null].filter(Boolean).join('. ')) : null);
  }

  function tutorialView() {
    const steps = game.site()?.tutorial;
    const n = game.siteState()?.tutorialStep ?? 0;
    const step = steps?.[n];
    if (!step || game.siteState()?.submitted) return null;
    const note = tutorialNote(game);
    return h('section.docket.tutor', { key: `t${n}`, 'data-hud': 'tutorial', role: 'status' },
      h('header', null, h('b', null, 'What to do now'), h('span', null, `${n + 1} of ${steps.length}`)), h('p', null, step.text),
      note ? h('p.tutor-note', null, status('warn', 'Not yet.'), ` ${note}`) : null);
  }

  function budgetView() {
    const site = game.site(); const st = game.siteState(); const cash = store.get().career.cash;
    if (!site) return null;
    if (site.hub || !st) return h('section.docket.budget', { 'data-hud': 'budget' }, h('div.line', null, h('span', null, 'Your cash'), h('b', null, money(cash))));
    const left = Math.max(0, site.budget - (st.spent - st.fromCash));
    return h('section.docket.budget', { 'data-hud': 'budget' },
      h('div.line.big', null, h('span', null, 'Budget left'), h('b', null, money(left))),
      h('div.meter', { 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.min(100, (100 * (st.spent - st.fromCash)) / Math.max(1, site.budget))}%` } })),
      h('div.line', null, h('span', null, `Spent of ${money(site.budget)}`), h('span', null, money(st.spent))),
      h('div.line', null, h('span', null, 'Your cash'), h('span', null, money(cash))),
      st.fromCash > 0 ? h('div.line.over', null, status('warn', `${money(st.fromCash)} is your own`)) : null);
  }

  function promptView() {
    if (!prompt) return null;
    return h('div.prompt', { 'data-hud': 'prompt' },
      h('div.tape', null, h('b', null, prompt.title), prompt.detail ? h('span', null, prompt.detail) : null),
      h('div.keys', null, prompt.actions.map((a) => h('span', { key: a.key + a.verb, class: `keytip${a.enabled ? '' : ' off'}` }, h('kbd', null, a.key), a.label))));
  }

  function toolView() {
    const s = store.get(); const st = game.siteState(); const { hand } = s;
    if (!st || !game.site()) return null;
    const held = hand.item ? itemDef(hand.item) : null;
    const cable = itemDef(hand.cable)?.def;
    const stock = (id) => st.inventory[id] ?? 0;
    let detail = 'Look at something and press E';
    if (hand.tool === 'cable' && cable) {
      const have = stock(hand.cable);
      detail = h('span', null, h('i.swatch', { style: { background: cable.color } }), `${cable.name}, ${cable.unit === 'm' ? `${have} m` : have} left`);
    } else if (hand.tool === 'tester') detail = 'Point at a port, cable or device';
    else if (held) detail = `Holding ${held.def.name}, ${stock(hand.item)} left`;
    return h('div.tools', { 'data-hud': 'tools' },
      hand.pending ? h('div.pending', null, h('b', null, `Cable started at ${endLabel(st, hand.pending)}.`), ' Plug the other end in, or right click to cancel.') : null,
      h('div.strip', null,
        TOOLS.map(([id, key, label]) => h('div', { class: `tool${hand.tool === id ? ' on' : ''}`, 'aria-current': hand.tool === id ? 'true' : undefined }, h('kbd', null, key), label)),
        h('div.held', null, detail, (hand.tool === 'cable' || (hand.tool === 'hands' && Object.keys(st.inventory).length)) ? h('span.swap', null, h('kbd', null, 'Q'), 'next') : null)));
  }

  function travelView() {
    if (!travel) return null;
    const { site, tip } = travel;
    return h('div.travel', { role: 'status', 'data-hud': 'travel' }, h('div.travel-card', null,
      h('p.over-line', null, site.hub ? 'On the way to' : `Job ${String(site.order).padStart(2, '0')}. On the way to`),
      h('h1', null, site.name), h('p', null, site.tagline),
      h('div.road', { 'aria-hidden': 'true' }, h('span.van')),
      tip ? h('div.tip', null, h('b', null, `Exam tip, objective ${tip.objective}`), h('p', null, tip.text)) : null));
  }

  function smallView() {
    const small = innerWidth < 1024 || innerHeight < 600;
    const touchOnly = !matchMedia('(any-pointer: fine)').matches && matchMedia('(any-pointer: coarse)').matches;
    if (ignoreSmall || (!small && !touchOnly)) return null;
    return h('div.small-note', { role: 'alertdialog', 'aria-label': 'Screen notice' }, h('div.dialog', null,
      h('h3', null, 'This game needs a keyboard and mouse'),
      h('p', null, 'You walk around with the keyboard, look with the mouse, and read a lot of small labels. Use a window at least 1024 by 640 on a computer.'),
      btn('Carry on anyway', () => { ignoreSmall = true; render(); }, { action: 'ignore-size' })));
  }

  const render = makeRenderer(() => {
    const s = store.get();
    const open = !!panelName();
    // On a small window with large text the overlay shrinks as a whole, so its parts never run into each other.
    const scale = s.settings.textScale || 1;
    el.style.setProperty('--fit', Math.min(1, innerWidth / (1024 * scale), innerHeight / (640 * scale)).toFixed(3));
    const play = s.mode !== 'title' && !open && !travel;
    patch(el, [
      play ? h('div.hud', { key: 'hud' },
        h('div.cross', { class: prompt ? 'hit' : '', 'aria-hidden': 'true' }),
        h('div.hud-left', null, tallyView(), tutorialView()),
        h('div.hud-right', null, budgetView()),
        promptView(), toolView(),
        game.site() ? h('div.hotkeys', null, KEYS.map(([k, t]) => (game.site()?.hub && 'JBIMR'.includes(k) ? null : h('span', { key: k }, h('kbd', null, k), t)))) : null,
        veil ? h('div.veil', { 'data-hud': 'veil' }, h('div', null, 'Click to carry on')) : null) : null,
      h('div.toasts', { key: 'toasts', role: 'status', 'aria-live': 'polite' }, toasts.slice(open ? -1 : -3).map((t) => h('div', { key: t.id, class: `toast ${t.tone}` }, mark(t.tone, { ok: 'Done', bad: 'Problem', warn: 'Warning', info: 'Note' }[t.tone]), h('span', null, t.text, t.n > 1 ? ` (${t.n} times)` : '')))),
      travelView(), smallView(),
    ]);
  });

  function addToast({ text, tone = 'info' }) {
    const last = toasts[toasts.length - 1];
    if (last && last.text === text) { last.n += 1; clearTimeout(last.timer); expire(last); render(); return; }
    const t = { id: toastId += 1, text, tone, n: 1 };
    toasts = [...toasts.slice(-4), t];
    expire(t);
    render();
  }
  function expire(t) {
    t.timer = setTimeout(() => { toasts = toasts.filter((x) => x !== t); render(); }, 3200 + t.text.length * 45);
  }

  /** If the browser refuses to recapture the mouse, tell the player to click. */
  function checkVeil(wait) {
    clearTimeout(veilTimer);
    veilTimer = setTimeout(() => {
      const s = store.get();
      veil = !nolock && !locked && !document.pointerLockElement && s.mode !== 'title' && !s.ui.panel;
      render();
    }, wait);
  }

  on('aim:change', (p) => { prompt = p.prompt; render(); });
  on('toast', addToast);
  on('travel:start', ({ siteId }) => {
    const site = game.site()?.id === siteId ? game.site() : null;
    if (!site) return;
    const no = travelNo += 1;
    const pool = TIPS.filter((t) => site.objectives?.includes(t.objective));
    const list = pool.length ? pool : TIPS;
    travel = { site, tip: list.length ? list[(no + site.order) % list.length] : null };
    prompt = null;
    render.now();
    setTimeout(() => { if (no === travelNo) { travel = null; render(); checkVeil(350); } }, reduced() ? 200 : 1700);
  });
  on('pointer:locked', (p) => { locked = !!p.locked; if (locked) { veil = false; render(); } else checkVeil(350); });
  on('ui:open', () => { veil = false; clearTimeout(veilTimer); render(); });
  on('ui:close', () => { render(); checkVeil(450); });
  on('site:enter', () => { prompt = null; tally = { rows: [], total: 0 }; count(60); });
  on('site:changed', () => count());
  for (const n of ['inventory:changed', 'hand:changed', 'cable:pending', 'career:changed', 'state:mode', 'tutorial:target', 'settings:changed']) on(n, () => render());
  offs.push(store.subscribe(() => render()));
  const onResize = () => render();
  addEventListener('resize', onResize);
  if (game.siteState()) count(0);
  render();

  return {
    destroy() {
      offs.forEach((off) => off());
      removeEventListener('resize', onResize);
      clearTimeout(tallyTimer); clearTimeout(veilTimer);
      toasts.forEach((t) => clearTimeout(t.timer));
      travelNo += 1;
      render.stop();
    },
  };
}
