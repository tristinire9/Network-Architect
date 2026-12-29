import { h } from './dom.js';
import { SITES } from '../content/index.js';
import { diagnosis } from './brief.js';
import { btn, clockTime, issueList, kv, mark, money, plural, section, stamp, stars, status } from './widgets.js';

export function resultsPanel(ctx, params = {}) {
  const { game, actions } = ctx;
  const picks = {};
  const openHints = {};
  let tried = false;

  function rows(site, report, withHelp) {
    const byId = new Map(site.requirements.map((q) => [q.id, q]));
    return report.results.map((r) => {
      const q = byId.get(r.id);
      return h('li', { key: r.id, class: `req ${r.pass ? 'pass' : 'fail'}` }, mark(r.pass ? 'ok' : 'bad', r.pass ? 'Passed' : 'Failed'),
        h('div', null, h('b', null, q?.label ?? r.id, q?.required === false ? h('i', null, ' bonus') : null, r.progress?.done ? h('span.part', null, ` ${r.progress.done} of ${r.progress.total} working`) : null), r.detail ? h('p.detail', null, r.detail) : null,
          !r.pass && q?.type === 'diagnosis' && withHelp ? diagnosis(ctx, q, picks) : null,
          h('div.req-help', null,
            r.evidence?.length ? h('details.more', null, h('summary', null, 'Show the evidence'), h('ul.evidence', null, r.evidence.map((e) => h('li', null, e)))) : null,
          withHelp && !r.pass && q?.hint ? (openHints[r.id] ? h('p.hint', null, h('b', null, 'Hint: '), q.hint) : h('button', { type: 'button', class: 'link', onclick: () => { openHints[r.id] = true; ctx.render(); } }, 'Show a hint')) : null)));
    });
  }

  function finalView(site, report, payout) {
    const next = SITES.find((s) => s.unlockAfter === site.id);
    const st = game.siteState();
    const answered = site.quizIds?.length && site.quizIds.every((id) => game.store.get().career.quiz[id]);
    return h('div.sheet-body', null,
      h('div.final-top', null, stamp('Passed', 'ok', site.name), h('div', null, stars(report.stars, 'large'), h('p.quiz-score', null, h('b', null, `${report.score}`), ' out of 100')),
        kv([['Paid', h('b', null, money(payout ?? 0))], ['Spent', `${money(report.spent)} of ${money(report.budget)}`], ['Time on site', clockTime(st?.elapsed)], ['Bonus', `${report.bonusPassed} of ${report.bonusTotal}`]])),
      report.stars < 3 ? h('p.notice', null, status('info', 'Still to earn: '), [report.bonusPassed < report.bonusTotal ? 'a star for every bonus' : null, report.spent > site.targetSpend || report.issues.some((i) => i.severity !== 'info') ? `a star for spending ${money(site.targetSpend)} or less with no warnings left` : null].filter(Boolean).join(', and '), '. You can take the job again from the board.') : null,
      section('Debrief', h('p.lead', null, site.debrief?.summary), site.debrief?.realWorld?.length ? [h('h4', null, 'On a real job'), h('ul.plain', null, site.debrief.realWorld.map((t) => h('li', null, t)))] : null),
      h('details.more', null, h('summary', null, 'See every check'), h('ul.reqs', null, rows(site, report, false))),
      h('div.row.end', null, next ? h('span.dim.push', null, `New on the board: ${next.name}`) : null,
        site.quizIds?.length ? btn(answered ? 'Questions again' : `Answer ${site.quizIds.length === 3 ? 'three' : site.quizIds.length} questions ($25 each)`, () => ctx.go('quiz', { questionIds: site.quizIds, siteId: site.id }), { primary: !answered, action: 'debrief' }) : null,
        btn('Drive back to the workshop', () => { ctx.click(); actions.travel('hub'); }, { primary: !!answered || !site.quizIds?.length, action: 'travel:hub' })));
  }

  return {
    title: () => (params.final || game.siteState()?.submitted ? 'Job signed off' : 'Checks'), size: 'wide tall', where: () => params,
    view() {
      const site = game.site(); const st = game.siteState();
      if (!site || site.hub || !st) return h('div.sheet-body', null, h('p', null, 'There is nothing to check here. Take a job first.'), btn('Open the job board', () => ctx.go('jobs'), { primary: true }));
      const last = ctx.memory.complete?.siteId === site.id ? ctx.memory.complete : null;
      const report = last?.report ?? game.report();
      if ((params.final || st.submitted) && report.passed && st.submitted) return finalView(site, report, last?.payout ?? game.store.get().career.completed[site.id]?.payout);
      const worry = report.issues.filter((i) => i.severity !== 'info');
      const thirdStar = report.spent <= site.targetSpend && !worry.length;
      return [
        h('div.sheet-body.split.results', null,
          h('div', null, h('div.row.between.score-row', null, report.passed ? stamp('Ready', 'ok') : stamp('Not yet', tried ? 'bad' : 'warn'), h('div', null, h('p.quiz-score', null, h('b', null, `${report.requiredPassed} of ${report.requiredTotal}`), ' must-haves'), h('p', null, `Bonus ${report.bonusPassed} of ${report.bonusTotal}`))),
            h('ul.reqs', null, rows(site, report, true))),
          h('div', null,
            section('Stars if you hand over now', h('ul.star-list', null,
              h('li', null, mark(report.passed ? 'ok' : 'off', report.passed ? 'Earned' : 'Not yet'), 'Every requirement met'), h('li', null, mark(report.passed && report.bonusPassed === report.bonusTotal ? 'ok' : 'off', 'Bonus star'), `Every bonus met (${report.bonusPassed} of ${report.bonusTotal})`),
              h('li', null, mark(report.passed && thirdStar ? 'ok' : 'off', 'Tidy star'), `Spent ${money(site.targetSpend)} or less, no faults or warnings (now ${money(report.spent)})`))),
            section('Faults and notes', report.issues.length ? issueList(report.issues, { onDevice: (i) => ctx.go('device', { deviceId: i.deviceId, portId: i.portId }) }) : h('p', null, status('ok', 'Nothing found'))))),
        h('footer.sheet-foot', null, h('p.fine', null, report.passed ? 'Unused stock is returned for a full refund when you submit.' : `${plural(report.requiredTotal - report.requiredPassed, 'requirement')} left before you can hand over.`),
          btn('Network map', () => ctx.go('netmap')),
          btn('Submit the job', () => { tried = true; actions.submitSite(); ctx.render(); }, { primary: true, action: 'submit' })),
      ];
    },
  };
}
