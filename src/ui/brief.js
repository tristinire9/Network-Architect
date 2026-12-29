import { h } from './dom.js';
import { OBJECTIVES } from '../content/index.js';
import { btn, clone, kv, mark, money, plural, section, status } from './widgets.js';

/** Radio questions graded through actions.answer. Shared by the job sheet and the results sheet. */
export function diagnosis(ctx, req, picks) {
  const st = ctx.game.siteState();
  const given = st.answers[req.id];
  const right = given?.value === req.params.answer;
  const choice = picks[req.id] ?? given?.value ?? null;
  return h('fieldset.question', { key: req.id, disabled: right || st.submitted },
    h('legend', null, req.params.question),
    req.params.options.map((o) => h('label.radio', { key: o.id }, h('input', { type: 'radio', name: `dx-${req.id}`, checked: choice === o.id, onchange: () => { picks[req.id] = o.id; ctx.render(); } }), h('span', null, o.text))),
    h('div.row', null,
      right ? status('ok', 'Correct. That is the cause.') : [
        btn('Give this answer', () => { ctx.actions.answer(req.id, choice); }, { small: true, disabled: !choice || choice === given?.value, action: `answer:${req.id}` }),
        given ? status('bad', `Not that. ${plural(given.attempts, 'wrong answer')} so far, each costs 5 points.`) : h('span.fine', null, 'A wrong answer costs 5 points, so check first.')]));
}

export function briefPanel(ctx, params = {}) {
  const { game, actions } = ctx;
  const picks = {};
  const hints = (ctx.memory.hints ??= {});
  actions.readBrief();
  return {
    title: 'Job sheet', size: 'wide', className: 'perforated', where: () => clone(params),
    headExtra: () => { const s = game.site(); return s && !s.hub ? h('span.job-no', null, `Job no. ${String(s.order).padStart(2, '0')}`) : null; },
    view() {
      const site = game.site();
      if (!site || site.hub) return h('div.sheet-body', null, h('p', null, 'You have no job on. Pick one from the job board.'), btn('Open the job board', () => ctx.go('jobs'), { primary: true }));
      const report = game.report();
      const res = new Map(report.results.map((r) => [r.id, r]));
      const shown = hints[site.id] ??= { general: 0, req: {} };
      const reqRow = (q) => {
        const r = res.get(q.id);
        const open = shown.req[q.id];
        return h('li', { key: q.id, class: `req ${r?.pass ? 'pass' : ''}` },
          mark(r?.pass ? 'ok' : 'off', r?.pass ? 'Done' : 'Not done yet'),
          h('div', null, h('b', null, q.label, r?.progress?.done ? h('span.part', null, ` ${r.progress.done} of ${r.progress.total} working`) : null), h('p', null, q.why),
            q.type === 'diagnosis' ? diagnosis(ctx, q, picks) : null,
            !r?.pass && q.hint ? (open ? h('p.hint', null, h('b', null, 'Hint: '), q.hint) : h('button', { type: 'button', class: 'link', onclick: () => { shown.req[q.id] = true; ctx.render(); } }, 'Show a hint')) : null),
          h('span.obj-tags', null, q.objectives.map((o) => h('button', { type: 'button', class: 'tag', title: OBJECTIVES[o]?.title, 'aria-label': `Codex, objective ${o}`, onclick: () => ctx.go('codex', { entryId: o }) }, o))));
      };
      const need = site.requirements.filter((q) => q.required);
      const bonus = site.requirements.filter((q) => !q.required);
      return h('div.sheet-body.split.brief', null,
        h('div.brief-left', null,
          h('p.over-line', null, site.client), h('h3.big', null, site.name),
          h('p.lead', null, site.brief.intro),
          site.brief.needs.length ? section(`What ${site.contact.name.split(' ')[0]} needs`, h('ul.plain', null, site.brief.needs.map((t) => h('li', null, t)))) : null,
          site.brief.constraints.length ? section('Limits', h('ul.plain', null, site.brief.constraints.map((t) => h('li', null, t)))) : null,
          site.addressPlan.length ? section('Address facts', kv(site.addressPlan.map((a) => [a.label, h('span.data', null, a.value)]), 'facts')) : null,
          site.brief.notes.length ? section('Notes', site.brief.notes.map((t) => h('p', null, t))) : null,
          section('Money', kv([['Budget', money(site.budget)], ['Target for the third star', `${money(site.targetSpend)} or less`], ['Your fee', money(site.fee)]], 'facts'))),
        h('div.brief-right', null,
          h('div.row.between', null, h('h3', null, `Must work (${report.requiredPassed} of ${report.requiredTotal})`), btn('Run checks', () => ctx.go('results'), { small: true, action: 'results' })),
          h('ul.reqs', null, need.map(reqRow)),
          bonus.length ? [h('h3', null, `Bonus (${report.bonusPassed} of ${report.bonusTotal})`), h('ul.reqs', null, bonus.map(reqRow))] : null,
          site.hints.length ? section('If you are stuck', h('ol.plain', null, site.hints.slice(0, shown.general).map((t) => h('li', null, t))),
            shown.general < site.hints.length ? btn(shown.general ? 'Another hint' : 'Give me a hint', () => { shown.general += 1; ctx.render(); }, { small: true, action: 'hint' }) : h('p.fine', null, 'That is every hint for this job.')) : null));
    },
  };
}
