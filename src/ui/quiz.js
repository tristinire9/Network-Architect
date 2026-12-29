import { h } from './dom.js';
import { OBJECTIVES, QUIZ } from '../content/index.js';
import { DOMAINS } from './codex.js';
import { btn, plural, status } from './widgets.js';

const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** params: {questionIds, siteId?} for a debrief, {objective} or nothing for practice. */
export function quizPanel(ctx, params = {}) {
  const { game, actions } = ctx;
  let list = null; let at = 0; let choice = null; let done = false; let right = 0; let paid = 0; let count = 10;
  let order = [0, 1, 2, 3];
  const wrong = [];
  const record = (id) => game.store.get().career.quiz[id];

  const begin = (qs) => { list = qs; at = 0; right = 0; paid = 0; wrong.length = 0; next(0); };
  function next(i) { at = i; choice = null; done = false; order = shuffle([0, 1, 2, 3].slice(0, list[i]?.options.length ?? 4)); }
  /** Questions seen least, or got wrong most, come up first. */
  const choose = (pool) => shuffle(pool).sort((a, b) => score(a) - score(b)).slice(0, count);
  const score = (q) => { const r = record(q.id); return r ? 1 + 2 * (r.correct / r.seen) : 0; };
  const saved = params.resume;
  if (saved) { ({ list, at, choice, done, right, paid, order } = saved); wrong.push(...saved.wrong); } else if (params.questionIds?.length) begin(params.questionIds.map((id) => QUIZ.find((q) => q.id === id)).filter(Boolean));
  else if (params.objective) begin(choose(QUIZ.filter((q) => q.objective === params.objective)));

  function check() {
    if (choice === null || done) return;
    const q = list[at];
    done = true;
    const ok = choice === q.answer;
    if (ok) right += 1; else wrong.push(q);
    game.bus.emit('sfx', { name: ok ? 'pass' : 'fail' });
    paid += actions.recordQuiz(q.id, ok).paid ?? 0;
    ctx.render();
    focusMain();
  }
  const focusMain = () => setTimeout(() => document.querySelector('[data-panel="quiz"] .quiz-go')?.focus(), 0);

  function start() {
    const stat = (d) => { const qs = QUIZ.filter((q) => q.objective.startsWith(`${d}.`)); const ok = qs.filter((q) => record(q.id)?.correct).length; return [ok, qs.length]; };
    return h('div.sheet-body', null,
      h('p.lead', null, 'Pick a domain, or take a mix weighted like the exam.'),
      h('label.inline-num', null, 'Questions ', h('select', { value: count, onchange: (e) => { count = Number(e.target.value); } }, [5, 10, 20].map((n) => h('option', { key: n, value: n }, n)))),
      h('ul.domains', null,
        h('li', { key: 'mix' }, h('div', null, h('b', null, 'Mixed'), h('small', null, 'All five domains')), btn('Start', () => {
          const pick = Object.entries(DOMAINS).flatMap(([d, [, w]]) => shuffle(QUIZ.filter((q) => q.objective.startsWith(`${d}.`))).sort((a, b) => score(a) - score(b)).slice(0, Math.ceil((count * w) / 100)));
          begin(shuffle(pick).slice(0, count)); ctx.render();
        }, { primary: true, action: 'quiz:mixed' })),
        Object.entries(DOMAINS).map(([d, [name, w]]) => { const [ok, all] = stat(d); return h('li', { key: d }, h('div', null, h('b', null, `${d}. ${name}`), h('small', null, `${w}% of the exam. ${ok} of ${all} answered correctly so far`)), btn('Start', () => { begin(choose(QUIZ.filter((q) => q.objective.startsWith(`${d}.`)))); ctx.render(); }, { action: `quiz:${d}`, disabled: !all })); })));
  }

  function summary() {
    return h('div.sheet-body', null, h('p.quiz-score', null, h('b', null, `${right} of ${list.length}`), right === list.length ? ' All correct.' : ' correct.'),
      paid ? h('p', null, status('ok', `$${paid} added to your cash`)) : null,
      wrong.length ? [h('h3', null, 'Worth another look'), h('ul.plain', null, [...new Set(wrong.map((q) => q.objective))].map((o) => h('li', { key: o }, `${o} ${OBJECTIVES[o]?.title ?? ''} `, btn('Read', () => ctx.go('codex', { entryId: o }), { small: true }))))] : null,
      h('div.row.end', null, params.siteId ? null : btn('Another round', () => { list = null; ctx.render(); }), btn('Done', () => ctx.back(), { primary: true, action: 'done', class: 'quiz-go' })));
  }

  return {
    title: params.siteId ? 'Debrief questions' : 'Practice quiz', size: 'medium', where: () => ({ ...params, resume: list ? { list, at, choice, done, right, paid, order, wrong } : undefined }),
    onEscape: () => false,
    view() {
      if (!list) return start();
      if (at >= list.length) return summary();
      const q = list[at];
      return h('div.sheet-body', { key: `q${at}` },
        h('div.row.between', null, h('span.over-line', null, `Question ${at + 1} of ${list.length}`), h('span.dim', null, `Objective ${q.objective}`)),
        h('fieldset.question.big', { disabled: done }, h('legend', null, q.question), order.map((i) => h('label', { key: i, class: `radio${done && i === q.answer ? ' right' : ''}${done && i === choice && i !== q.answer ? ' wrong' : ''}` },
          h('input', { type: 'radio', name: 'quiz', value: i, checked: choice === i, onchange: () => { choice = i; ctx.render(); } }), h('span', null, q.options[i]), done && i === q.answer ? status('ok', 'Right answer') : done && i === choice ? status('bad', 'Your answer') : null))),
        done ? h('div.explain-box', { role: 'status' }, h('b', null, choice === q.answer ? 'Correct. ' : 'Not quite. '), q.explain) : null,
        h('div.row.end', null, done ? btn('Read more in the codex', () => ctx.go('codex', { entryId: q.objective }), { small: true, quiet: true }) : h('span.dim', null, plural(list.length - at - 1, 'question') + ' after this'),
          done ? btn(at + 1 < list.length ? 'Next question' : 'See the result', () => { ctx.page(); if (at + 1 < list.length) next(at + 1); else at += 1; ctx.render(); focusMain(); }, { primary: true, action: 'next', class: 'quiz-go' })
            : btn('Check answer', check, { primary: true, action: 'check', disabled: choice === null, class: 'quiz-go' })));
    },
  };
}
