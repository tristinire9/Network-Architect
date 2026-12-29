import { h } from './dom.js';
import { OBJECTIVES, SITES } from '../content/index.js';
import { btn, clockTime, kv, money, stars, status } from './widgets.js';

const LEVEL = ['', 'Gentle', 'Straightforward', 'Moderate', 'Hard', 'Expert'];

export function jobsPanel(ctx) {
  const { game, actions } = ctx;
  const jobs = SITES.filter((s) => !s.hub);
  const career = () => game.store.get().career;
  const state = (s) => (career().completed[s.id] ? 'done' : actions.isUnlocked(s.id) ? 'open' : 'locked');
  const here = game.site();
  let pick = (here && !here.hub ? here : jobs.find((s) => state(s) === 'open') ?? jobs[jobs.length - 1])?.id;

  function sheet(s) {
    const st = state(s);
    const done = career().completed[s.id];
    const inProgress = game.store.get().sites[s.id];
    const locked = st === 'locked';
    const before = SITES.find((x) => x.id === s.unlockAfter);
    const isHere = here?.id === s.id;
    return h('article.job-sheet', { key: s.id },
      h('div.job-top', null, h('div', null, h('p.over-line', null, `Job ${String(s.order).padStart(2, '0')}. ${s.client}`), h('h3.big', null, s.name), h('p.lead', null, s.tagline)),
        done ? h('div.done-mark', null, stars(done.stars), h('span', null, `Best score ${done.score}`)) : null),
      kv([['Difficulty', `${LEVEL[s.difficulty] ?? s.difficulty} (${s.difficulty} of 5)`], ['Contact', s.contact?.name], ['Budget', money(s.budget)], ['Fee', done ? 'Paid. A better result pays the difference' : money(s.fee)],
        done ? ['Best run', `${money(done.spent)} spent, ${clockTime(done.timeSec)}`] : null], 'wide'),
      h('h4', null, 'What this job practises'),
      h('ul.obj-list', null, s.objectives.map((o) => h('li', null, h('b', null, o), ' ', OBJECTIVES[o]?.title ?? ''))),
      h('div.row.job-go', null,
        locked ? h('p', null, status('off', 'Locked'), ` Finish ${before?.name ?? 'the job before it'} first.`)
          : btn(isHere ? 'You are here' : inProgress && !inProgress.submitted ? 'Drive back and carry on' : done ? 'Take the job again' : 'Load the van and go', () => { ctx.click(); actions.travel(s.id); }, { primary: true, action: `travel:${s.id}`, disabled: isHere })));
  }

  return {
    title: 'Job board', size: 'wide',
    headExtra: () => h('span', null, `${Object.keys(career().completed).length} of ${jobs.length} jobs done. Cash ${money(career().cash)}`),
    view() {
      const s = jobs.find((x) => x.id === pick) ?? jobs[0];
      if (!s) return h('div.sheet-body', null, h('p', null, 'No jobs on the board yet.'));
      return h('div.sheet-body.split', null,
        h('nav.route', { 'aria-label': 'Jobs in order' }, h('ol', null, jobs.map((j) => {
          const st = state(j);
          const c = career().completed[j.id];
          return h('li', { key: j.id, class: `stop ${st}` }, h('button', { type: 'button', class: 'stop-btn', 'aria-current': j.id === pick ? 'true' : undefined, 'data-job': j.id, onclick: () => { pick = j.id; ctx.click(); ctx.render(); } },
            h('span.dot', { 'aria-hidden': 'true' }, st === 'done' ? '\u2713' : j.order),
            h('span.stop-text', null, h('b', null, j.name), h('small', null, st === 'done' ? stars(c.stars) : here?.id === j.id ? 'You are here' : st === 'open' ? 'Open' : 'Locked'))));
        })), here && !here.hub ? btn('Back to the workshop', () => { ctx.click(); actions.travel('hub'); }, { action: 'travel:hub' }) : null),
        sheet(s));
    },
  };
}
