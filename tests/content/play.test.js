import { describe, expect, it } from 'vitest';
import { SITES, SOLUTIONS } from '../../src/content/index.js';
import { failed, loud, openSite, play } from './helpers.js';

const jobs = SITES.filter((s) => !s.hub);

describe.each(jobs.map((s) => [s.id, s]))('%s', (id, site) => {
  it('fails while untouched', () => {
    const r = openSite(id).report();
    expect(r.passed).toBe(false);
    expect(r.stars).toBe(0);
    expect(r.requiredPassed / r.requiredTotal).toBeLessThan(0.5);
  });
  it('is solved by the reference design: 3 stars, in budget, nothing noisy', () => {
    const { g, errors, report } = play(id, SOLUTIONS[id].steps, { cash: 0 });
    expect(errors).toEqual([]);
    expect(failed(report).map((f) => `${f}: ${report.results.find((r) => r.id === f).detail}`)).toEqual([]);
    expect(loud(report)).toEqual([]);
    expect(report.stars, `spent ${report.spent}`).toBe(3);
    expect(report.score).toBe(100);
    expect(g.siteState().fromCash).toBe(0);
    if (process.env.COSTS) process.stderr.write(`${id}: spent ${report.spent}, target ${site.targetSpend}, budget ${site.budget}, ratio ${(site.budget / report.spent).toFixed(2)} ${(site.targetSpend / report.spent).toFixed(2)}\n`);
  });
});
