import './styles.css';
import { h, patch, makeRenderer } from './dom.js';
import { btn } from './widgets.js';
import { createHud } from './hud.js';
import { titlePanel, helpPanel, pausePanel } from './menu.js';
import { jobsPanel } from './jobs.js';
import { briefPanel } from './brief.js';
import { shopPanel } from './shop.js';
import { inventoryPanel } from './inventory.js';
import { devicePanel } from './device.js';
import { terminalPanel } from './terminal.js';
import { testerPanel } from './tester.js';
import { wifiPanel } from './wifi.js';
import { netmapPanel } from './netmap.js';
import { codexPanel } from './codex.js';
import { quizPanel } from './quiz.js';
import { resultsPanel } from './results.js';

const PANELS = {
  title: titlePanel, jobs: jobsPanel, brief: briefPanel, shop: shopPanel, inventory: inventoryPanel, device: devicePanel,
  terminal: terminalPanel, tester: testerPanel, wifi: wifiPanel, netmap: netmapPanel, codex: codexPanel, quiz: quizPanel,
  results: resultsPanel, pause: pausePanel, help: helpPanel,
};
const HOTKEYS = {
  KeyB: 'shop', KeyI: 'inventory', KeyJ: 'brief', KeyM: 'netmap', KeyK: 'codex', KeyT: 'terminal', KeyV: 'wifi', KeyR: 'results', KeyH: 'help', KeyP: 'pause',
};
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])';
const isTextField = (el) => !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
  || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(el.type)));

/**
 * Builds the whole interface inside `root`. Reads game state, changes it only through game.actions.
 * @param {{root: HTMLElement, game: object}} opts
 */
export function createUI({ root, game }) {
  const { bus, store, actions } = game;
  root.classList.add('na-ui');
  const hudEl = document.createElement('div');
  const layer = document.createElement('div');
  layer.className = 'panel-layer';
  hudEl.className = 'hud-root';
  root.append(hudEl, layer);

  const memory = {};             // survives panel switches: terminal logs, clipboard, last result
  let current = null;            // {name, params, panel, id}
  let backStack = [];
  let dialog = null;             // {title, text, yes, no, danger, done}
  let seq = 0;
  let openEvent = null;
  let navigating = false;
  const offs = [];

  const click = () => bus.emit('sfx', { name: 'click' });

  const ctx = {
    game, memory, actions,
    render: () => render(),
    /** Open another panel, keeping a way back to this one. */
    go(name, params = {}) {
      guard(() => {
        if (current && current.name !== 'title') backStack.push({ name: current.name, params: current.panel.where?.() ?? current.params });
        openFromUi(name, params);
      });
    },
    back() { guard(() => { const p = backStack.pop(); if (p) openFromUi(p.name, p.params); else actions.closePanel(); }); },
    close() { guard(() => actions.closePanel()); },
    confirm(o) { return new Promise((resolve) => { dialog = { ...o, done: resolve, from: document.activeElement }; render(); }); },
    page: () => bus.emit('sfx', { name: 'page' }),
    click,
  };

  function openFromUi(name, params) {
    navigating = true;
    ctx.page();
    try { actions.openPanel(name, params); } finally { navigating = false; }
  }

  /** Ask before throwing away unsaved work. */
  async function guard(then) {
    const warn = current?.panel.unsaved?.();
    if (warn && !(await ctx.confirm({ title: 'Discard your changes?', text: warn, yes: 'Discard changes', no: 'Keep editing', danger: true }))) return;
    then();
  }

  function settle(answer) {
    const d = dialog;
    dialog = null;
    render.now();
    if (!answer && d.from?.isConnected) d.from.focus();
    d.done(answer);
  }

  function sheet() {
    const { panel, name, id } = current;
    const head = panel.header !== false;
    return h('div', {
      key: id, class: `sheet ${panel.size ?? ''} ${panel.className ?? ''}`, 'data-panel': name, role: 'dialog', 'aria-modal': 'true',
      'aria-label': typeof panel.title === 'function' ? panel.title() : panel.title, tabindex: -1, inert: dialog ? true : undefined,
    },
    head ? h('header.sheet-head', null,
      backStack.length ? btn('\u2190 Back', () => { click(); ctx.back(); }, { class: 'on-band', small: true, action: 'back' }) : null,
      h('h2', null, typeof panel.title === 'function' ? panel.title() : panel.title),
      h('div.head-extra', null, panel.headExtra?.() ?? null),
      h('button', { type: 'button', class: 'btn on-band small', 'data-action': 'close', onclick: () => { click(); ctx.close(); } }, 'Close ', h('kbd', null, 'Esc'))) : null,
    panel.view());
  }

  function dialogView() {
    if (!dialog) return null;
    return h('div.dialog-wrap', { key: 'dialog' }, h('div.dialog', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': dialog.title },
      h('h3', null, dialog.title), h('p', null, dialog.text),
      h('div.row.end', null,
        btn(dialog.no ?? 'Cancel', () => settle(false), { action: 'dialog-no' }),
        btn(dialog.yes, () => settle(true), { primary: !dialog.danger, danger: dialog.danger, action: 'dialog-yes' }))));
  }

  const render = makeRenderer(() => {
    layer.classList.toggle('open', !!current);
    root.classList.toggle('panel-open', !!current);
    root.classList.toggle('on-title', store.get().mode === 'title');
    let tree;
    try { tree = current ? [sheet(), dialogView()] : []; } catch (err) {
      console.error('panel failed to draw', err);
      tree = [h('div.sheet.narrow', { 'data-panel': current.name, tabindex: -1 }, h('header.sheet-head', null, h('h2', null, 'This sheet would not open')),
        h('div.sheet-body', null, h('p', null, 'Something went wrong while drawing it. Close it and try again.'), btn('Close', () => actions.closePanel(), { primary: true, action: 'close' })))];
    }
    patch(layer, tree);
    if (current) {
      const scope = layer.querySelector('.dialog') ?? layer.querySelector('.sheet');
      if (scope && !scope.contains(document.activeElement)) {
        const target = dialog ? scope.querySelector('button') : (!current.focused && scope.querySelector('[data-autofocus]')) || scope;
        // Focus after the key that opened the panel has finished, or it would be typed into the field.
        if (dialog || current.focused) target.focus({ preventScroll: true });
        else { scope.focus({ preventScroll: true }); if (target !== scope) setTimeout(() => { if (target.isConnected) target.focus({ preventScroll: true }); }, 30); }
      }
      current.focused = true;
      current.panel.after?.(layer);
    }
  });

  function mount(name, params) {
    current?.panel.destroy?.();
    const make = PANELS[name];
    if (!navigating) backStack = [];
    if (!make) { console.error(`no such panel: ${name}`); current = null; render.now(); return; }
    current = { name, params, id: `p${seq += 1}`, panel: null, focused: false };
    dialog = null;
    current.panel = make(ctx, params);
    render.now();
  }

  const on = (name, fn) => offs.push(bus.on(name, fn));
  on('ui:open', ({ panel, params }) => {
    openEvent = window.event ?? null;
    if (openEvent?.type === 'keydown') openEvent.preventDefault();
    mount(panel, params ?? {});
  });
  on('ui:close', () => {
    current?.panel.destroy?.();
    current = null; dialog = null; backStack = [];
    render.now();
    if (root.contains(document.activeElement)) document.activeElement.blur();
    // Closing a sheet on the title screen goes back to the title.
    if (store.get().mode === 'title') queueMicrotask(() => { if (!store.get().ui.panel && store.get().mode === 'title') actions.openPanel('title'); });
  });
  on('site:complete', (p) => { memory.complete = p; actions.openPanel('results', { final: true }); });
  on('site:enter', () => { memory.complete = null; memory.terminal = null; });
  on('*', (name) => { if (current && name !== 'aim:change' && name !== 'sfx' && name !== 'pointer:locked') render(); });
  offs.push(store.subscribe(() => { if (current) render(); }));

  function onKey(e) {
    if (!current || e === openEvent) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Tab') { trap(e); return; }
    if (e.key === 'Escape') {
      stop();
      if (e.repeat) return;
      if (dialog) settle(false);
      else if (current.panel.onEscape?.()) render();
      else if (current.name !== 'title') ctx.close();
      return;
    }
    if (dialog || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextField(document.activeElement)) return;
    if (current.name !== 'title' && HOTKEYS[e.code] === current.name) { stop(); ctx.close(); }
  }

  function trap(e) {
    const scope = layer.querySelector('.dialog') ?? layer.querySelector('.sheet');
    if (!scope) return;
    const list = [...scope.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length && !el.closest('fieldset[disabled]') && el.tabIndex >= 0);
    if (!list.length) { e.preventDefault(); return; }
    const at = list.indexOf(document.activeElement);
    if (at === -1 && scope.contains(document.activeElement) && document.activeElement !== scope) return;
    if (at === -1 || (e.shiftKey && at === 0) || (!e.shiftKey && at === list.length - 1)) {
      e.preventDefault();
      list[e.shiftKey ? list.length - 1 : 0].focus();
    }
  }
  window.addEventListener('keydown', onKey, true);

  const hud = createHud({ el: hudEl, game, ctx, panelName: () => current?.name ?? null });

  const applySettings = () => {
    const s = store.get().settings;
    document.documentElement.style.fontSize = `${16 * (s.textScale || 1)}px`;
    root.classList.toggle('reduced', !!s.reducedMotion);
  };
  on('settings:changed', applySettings);
  applySettings();

  if (store.get().ui.panel) mount(store.get().ui.panel, store.get().ui.params);

  return {
    destroy() {
      offs.forEach((off) => off());
      window.removeEventListener('keydown', onKey, true);
      current?.panel.destroy?.();
      render.stop();
      hud.destroy();
      hudEl.remove(); layer.remove();
      root.classList.remove('na-ui', 'panel-open', 'on-title', 'reduced');
      document.documentElement.style.fontSize = '';
    },
  };
}
