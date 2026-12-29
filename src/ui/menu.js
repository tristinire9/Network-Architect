import { h } from './dom.js';
import { SITES } from '../content/index.js';
import { btn, money } from './widgets.js';

export function titlePanel(ctx) {
  const { game, actions } = ctx;
  const start = async () => {
    ctx.click();
    if (game.hasSave() && !(await ctx.confirm({ title: 'Start again from the beginning?', text: 'Your saved jobs, stars and cash will be lost.', yes: 'Start again', no: 'Keep my game', danger: true }))) return;
    actions.newGame();
  };
  return {
    title: 'Network Architect', header: false, size: 'title-sheet', className: 'perforated',
    view() {
      const saved = game.hasSave();
      const c = game.store.get().career;
      const done = Object.keys(c.completed).length;
      return [
        h('div.title-band', null, h('h1', null, 'Network Architect'), h('p', null, 'One van. Nine clients. Every cable is yours.')),
        h('div.title-body', null,
          h('p', null, 'Walk each site, buy the kit, plug it in, configure it and prove that it works. Built around the CompTIA Network+ (N10\u2011009) exam objectives.'),
          h('div.title-actions', null,
            saved ? btn(h('span', null, 'Continue ', h('small', null, `${done} of ${SITES.filter((s) => !s.hub).length} jobs done, ${money(c.cash)}`)), () => { ctx.click(); actions.continueGame(); }, { primary: true, action: 'continue' }) : null,
            btn('New game', start, { primary: !saved, action: 'new-game' }),
            btn('How to play', () => ctx.go('help'), { action: 'help' }),
            btn('Settings', () => ctx.go('pause'), { action: 'settings' })),
          h('p.fine', null, 'An unofficial study game. Not affiliated with or endorsed by CompTIA. Network+ is a trademark of CompTIA.')),
      ];
    },
  };
}

const CONTROLS = [
  ['Move', ['W', 'A', 'S', 'D'], 'Shift to hurry, C to crouch'],
  ['Look', ['Mouse'], 'Hold Z to zoom in on small ports'],
  ['Use what you are looking at', ['E'], 'Or left click'],
  ['Configure a device', ['F'], ''],
  ['Unplug, or take a device down', ['X'], ''],
  ['Cancel a cable, put an item away', ['Right click'], ''],
  ['Hands, cable, tester', ['1', '2', '3'], ''],
  ['Next cable or item', ['Q'], 'Or the mouse wheel'],
];
const SHEETS = [['J', 'Job sheet and requirements'], ['B', 'Supplier: buy kit'], ['I', 'Van stock'], ['M', 'Network map'], ['T', 'Terminal'], ['V', 'Wi-Fi analyser'], ['R', 'Run checks, hand over'], ['K', 'Codex and practice quiz'], ['H', 'This page'], ['P', 'Pause and settings']];

export function helpPanel() {
  const keys = (list) => list.map((k) => h('kbd', null, k));
  return {
    title: 'How to play', size: 'medium',
    view: () => h('div.sheet-body.two-col', null,
      h('div', null,
        h('h3', null, 'On site'),
        h('table.keys-table', null, h('tbody', null, CONTROLS.map(([what, k, note]) => h('tr', null, h('td', null, keys(k)), h('td', null, what, note ? h('small', null, note) : null))))),
        h('h3', null, 'Sheets'),
        h('table.keys-table', null, h('tbody', null, SHEETS.map(([k, what]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, what))))),
        h('p.fine', null, 'Press the same key again, or Esc, to close a sheet.')),
      h('div', null,
        h('h3', null, 'How a job goes'),
        h('ol.steps', null,
          h('li', null, h('b', null, 'Listen. '), 'Talk to the client. The job sheet lists what must work and any address facts you need.'),
          h('li', null, h('b', null, 'Look around. '), 'Find racks, wall and ceiling mounts, and wall jacks. Watch for metal shelving, machinery and long distances.'),
          h('li', null, h('b', null, 'Buy. '), 'Orders arrive in the van at once. Unused stock is refunded in full, so a wrong order costs nothing.'),
          h('li', null, h('b', null, 'Mount and plug in. '), 'Hold an item from the van stock and place it on a green outline. Click one port, then another, to run a cable between them.'),
          h('li', null, h('b', null, 'Configure. '), 'Aim at a device and press F. Nothing changes until you press Apply.'),
          h('li', null, h('b', null, 'Test. '), 'Link lights, the cable tester, ping from a terminal and the network map all tell you where a problem is.'),
          h('li', null, h('b', null, 'Hand over. '), 'Run the checks. When every requirement passes, submit the job and get paid.')),
        h('h3', null, 'Link lights'),
        h('ul.lights', null,
          [['#6FCF4B', 'Green: link up at full speed'], ['#F2A51E', 'Amber: slower than it could be, or errors'], ['#D8412F', 'Red, blinking: cabled but down'], ['#8A8F8C', 'Grey: held in reserve by spanning tree'], ['#3A4144', 'Off: nothing plugged in']].map(([c, t]) => h('li', null, h('i.led', { style: { background: c } }), t))),
        h('h3', null, 'Stars'),
        h('p', null, 'One star for meeting every requirement, one for every bonus, and one for staying under the target spend with no warnings left.'))),
  };
}

export function pausePanel(ctx) {
  const { game, actions } = ctx;
  const { store } = game;
  const range = (key, label, min, max, step, show) => {
    const v = store.get().settings[key];
    return h('label.slider', null, h('span', null, label), h('input', { type: 'range', min, max, step, value: v, oninput: (e) => actions.setSetting(key, Number(e.target.value)), 'aria-valuetext': show(v) }), h('output', null, show(v)));
  };
  const toggle = (key, label) => h('label.check', null, h('input', { type: 'checkbox', checked: store.get().settings[key], onchange: (e) => actions.setSetting(key, e.target.checked) }), label);
  return {
    get title() { return store.get().mode === 'title' ? 'Settings' : 'Paused'; },
    size: 'narrow',
    view() {
      const s = store.get();
      const playing = s.mode !== 'title';
      const site = game.site();
      const times = (v) => `${Number(v).toFixed(2).replace(/0$/, '')}\u00d7`;
      return h('div.sheet-body', null,
        playing ? h('div.menu-actions', null,
          btn('Carry on', () => ctx.close(), { primary: true, action: 'resume' }),
          btn('Controls', () => ctx.go('help'), { action: 'help' }),
          btn('Codex and practice quiz', () => ctx.go('codex'), { action: 'codex' }),
          site && !site.hub ? btn('Back to the workshop', () => { ctx.click(); actions.travel('hub'); }, { action: 'travel:hub' }) : null,
          site && !site.hub ? btn('Start this job again', async () => {
            ctx.click();
            if (!(await ctx.confirm({ title: 'Start this job again?', text: 'Everything you placed, plugged in and configured here is removed. Your own cash spent on this job comes back.', yes: 'Start again', danger: true }))) return;
            actions.closePanel(); actions.resetSite();
          }, { action: 'reset-site' }) : null) : null,
        playing && !site?.hub ? h('p.fine', null, 'Going back to the workshop keeps your work here exactly as it is.') : null,
        h('h3', null, 'Look and sound'),
        range('sensitivity', 'Mouse speed', 0.2, 3, 0.05, times),
        range('fov', 'Field of view', 55, 100, 1, (v) => `${v}\u00b0`),
        range('volume', 'Sound', 0, 1, 0.05, (v) => (v ? `${Math.round(v * 100)}%` : 'Off')),
        range('textScale', 'Text size', 0.9, 1.3, 0.05, (v) => `${Math.round(v * 100)}%`),
        h('div.checks', null,
          toggle('invertY', 'Invert up and down'), toggle('reducedMotion', 'Reduce motion'),
          h('label.check', null, h('input', { type: 'checkbox', checked: s.settings.quality === 'low', onchange: (e) => actions.setSetting('quality', e.target.checked ? 'low' : 'high') }), 'Simpler graphics (faster)')));
    },
  };
}
