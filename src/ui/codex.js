import { h } from './dom.js';
import { CODEX, OBJECTIVES } from '../content/index.js';
import { btn, status } from './widgets.js';

export const DOMAINS = { 1: ['Networking concepts', 23], 2: ['Network implementation', 20], 3: ['Network operations', 19], 4: ['Network security', 14], 5: ['Network troubleshooting', 24] };

export function codexPanel(ctx, params = {}) {
  const { game } = ctx;
  let query = '';
  // Site data links by objective number, codex entries have their own ids.
  const find = (id) => CODEX.find((e) => e.id === id) ?? CODEX.find((e) => e.objective === id);
  let entry = find(params.entryId) ?? find(ctx.memory.codexAt) ?? CODEX[0];
  const read = (e) => { if (e) { ctx.memory.codexAt = e.id; if (game.store.get().mode !== 'title') ctx.actions.readCodex(e.id); } };
  setTimeout(() => read(entry), 0);
  const pick = (e) => { entry = e; read(e); ctx.page(); ctx.render(); };
  return {
    title: 'Codex', size: 'wide tall', where: () => ({ entryId: entry?.id }),
    headExtra: () => { const n = CODEX.filter((e) => game.store.get().career.codexRead[e.id]).length; return h('span', null, `${n} of ${CODEX.length} read`); },
    view() {
      const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (e) => { const t = `${e.objective} ${e.title} ${e.summary} ${e.body.map((b) => `${b.h} ${b.p.join(' ')}`).join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); };
      const list = CODEX.filter(hit);
      const done = game.store.get().career.codexRead;
      const at = CODEX.indexOf(entry);
      return h('div.sheet-body.split.codex', null,
        h('nav.codex-nav', { 'aria-label': 'Entries' }, h('label.search', null, h('span.sr', null, 'Search the codex'), h('input', { type: 'search', placeholder: 'Search', value: query, oninput: (e) => { query = e.target.value; ctx.render(); } })),
          h('div.nav-scroll', null, Object.entries(DOMAINS).map(([d, [name, weight]]) => {
            const mine = list.filter((e) => e.domain === Number(d));
            return mine.length ? h('div', { key: d }, h('h4', null, `${d}. ${name} `, h('small', null, `${weight}% of the exam`)), h('ul', null, mine.map((e) => h('li', { key: e.id }, h('button', { type: 'button', class: 'nav-item', 'aria-current': e === entry ? 'true' : undefined, 'data-entry': e.id, onclick: () => pick(e) }, h('b', null, e.objective), h('span', null, e.title), done[e.id] ? h('span.read-mark', { role: 'img', 'aria-label': 'read' }, '\u2713') : null))))) : null;
          }), list.length ? null : h('p.empty', null, 'Nothing matches.')),
          btn('Practice quiz', () => ctx.go('quiz', {}), { primary: true, action: 'practice' })),
        entry ? h('article.reading', { key: entry.id, tabindex: 0 },
          h('p.over-line', null, `Objective ${entry.objective}. ${OBJECTIVES[entry.objective]?.title ?? ''}`), h('h3.big', null, entry.title), h('p.lead', null, entry.summary),
          h('p', null, entry.coverage === 'played' ? status('ok', 'You practise this in the game') : status('info', 'Read and quiz only, not simulated')),
          entry.body.map((b) => h('section', null, h('h4', null, b.h), b.p.map((p) => h('p', null, p)))),
          h('div.row.between', null, at > 0 ? btn('\u2190 Previous', () => pick(CODEX[at - 1]), { small: true }) : h('span', null), btn('Quiz me on this', () => ctx.go('quiz', { objective: entry.objective }), { small: true }), at < CODEX.length - 1 ? btn('Next \u2192', () => pick(CODEX[at + 1]), { small: true }) : h('span', null))) : h('p.empty', null, 'The codex is empty.'));
    },
  };
}
