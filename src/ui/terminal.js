import { h } from './dom.js';
import { commandsFor, getModel, runCommand } from '../sim/index.js';
import { btn } from './widgets.js';

const GROUP = [['endpoint', 'Client devices'], ['server', 'Servers'], ['net', 'Network equipment'], ['isp', 'Provider']];

export function terminalPanel(ctx, params = {}) {
  const { game } = ctx;
  const mem = (ctx.memory.terminal ??= { logs: {}, history: [], last: null });
  const usable = () => Object.values(game.siteState()?.devices ?? {}).filter((d) => { const m = getModel(d.model); return !m.caps.includes('passive') && m.kind !== 'ups' && !m.caps.includes('unmanaged'); });
  const kind = (d) => { const k = getModel(d.model).kind; return ['endpoint', 'server', 'isp'].includes(k) ? k : 'net'; };
  let id = params.deviceId ?? mem.last;
  if (!usable().some((d) => d.id === id)) id = (usable().find((d) => kind(d) === 'endpoint') ?? usable()[0])?.id ?? null;
  let line = '';
  let at = mem.history.length;
  let stick = true;
  const log = () => (mem.logs[id] ??= []);
  const promptText = () => { const d = game.siteState()?.devices[id]; if (!d) return '>'; return kind(d) === 'net' ? `${d.config.hostname}#` : `${d.config.hostname}>`; };

  function run(text) {
    const cmd = text.trim();
    log().push({ text: `${promptText()} ${cmd}`, tone: 'cmd' });
    line = ''; stick = true;
    if (cmd) {
      if (mem.history[mem.history.length - 1] !== cmd) mem.history.push(cmd);
      const out = runCommand(game.analysis(), id, cmd);
      if (out.clear) mem.logs[id] = []; else log().push(...out.lines);
      if (log().length > 600) mem.logs[id] = log().slice(-600);
    }
    at = mem.history.length;
    ctx.render();
  }

  /** Completes the command, then device addresses are left to the player. */
  function complete(input) {
    const names = commandsFor(game.analysis(), id).map((c) => c.name);
    const before = input.value.replace(/^\s+/, '');
    const hits = [...new Set(names.filter((n) => n.startsWith(before)))];
    if (!hits.length) return;
    if (hits.length === 1) line = `${hits[0]} `;
    else {
      let p = hits[0];
      while (!hits.every((x) => x.startsWith(p))) p = p.slice(0, -1);
      if (p.length > before.length) line = p;
      else { log().push({ text: `${promptText()} ${before}`, tone: 'cmd' }, { text: hits.join('   '), tone: 'dim' }); stick = true; }
    }
    ctx.render();
  }

  function onKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); run(e.target.value); } else if (e.key === 'Tab' && !e.shiftKey && e.target.value.trim()) { e.preventDefault(); e.stopPropagation(); complete(e.target); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      at = Math.max(0, Math.min(mem.history.length, at + (e.key === 'ArrowUp' ? -1 : 1)));
      line = mem.history[at] ?? '';
      ctx.render();
      const el = e.target;
      setTimeout(() => el.setSelectionRange(el.value.length, el.value.length), 0);
    }
  }

  return {
    title: 'Terminal', size: 'wide tall', where: () => ({ deviceId: id }),
    headExtra: () => {
      const list = usable();
      return list.length ? h('label.head-pick', null, h('span', null, 'Device'), h('select', { value: id, 'data-action': 'pick-device', onchange: (e) => { id = e.target.value; mem.last = id; stick = true; ctx.render(); } },
        GROUP.map(([k, label]) => { const g = list.filter((d) => kind(d) === k); return g.length ? h('optgroup', { key: k, label }, g.map((d) => h('option', { key: d.id, value: d.id }, d.name))) : null; }))) : null;
    },
    view() {
      const d = game.siteState()?.devices[id];
      if (!d) return h('div.sheet-body', null, h('p', null, 'There is nothing to connect to yet. Install some kit first.'));
      mem.last = id;
      const isNet = kind(d) === 'net';
      const quick = isNet ? ['show ip interface brief', 'show vlan', 'show interfaces', 'show ip route', 'help'] : ['ipconfig', 'ping www.example.com', 'tracert www.example.com', 'arp -a', 'help'];
      const allowed = commandsFor(game.analysis(), id).map((c) => c.name);
      return [
        h('div.term', { onclick: (e) => { if (!String(getSelection())) e.currentTarget.querySelector('input')?.focus(); } },
          h('div.term-out', { role: 'log', 'aria-label': 'Output', tabindex: 0, ref: (el) => { if (stick) { el.scrollTop = el.scrollHeight; } }, onscroll: (e) => { const el = e.target; stick = el.scrollHeight - el.scrollTop - el.clientHeight < 24; } },
            h('p.dim', null, `Connected to ${d.name}. Type help for the commands it knows.`),
            log().map((l) => h('p', { class: l.tone ?? '' }, l.text || '\u00a0'))),
          h('label.term-in', null, h('span', null, promptText()), h('input', { 'data-autofocus': '', 'data-action': 'terminal-input', 'aria-label': 'Command', value: line, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', oninput: (e) => { line = e.target.value; }, onkeydown: onKey }))),
        h('footer.sheet-foot', null, h('span.dim', null, 'Try:'), quick.filter((q) => allowed.some((n) => q === n || q.startsWith(`${n} `) || n.startsWith(q))).map((q) => btn(q, () => run(q), { small: true, key: q, class: 'mono' })), h('p.fine.push', null, 'Up arrow repeats, Tab completes'),
          btn('Clear', () => { mem.logs[id] = []; ctx.render(); }, { small: true, quiet: true })),
      ];
    },
  };
}
