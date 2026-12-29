import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/core/game.js';
import { applySolution } from '../../src/core/solution.js';
import { SITES, SOLUTIONS } from '../../src/content/index.js';
import { select, trace } from '../../src/sim/index.js';

const jobs = SITES.filter((s) => !s.hub);

describe('the laptop on the first job', () => {
  const setup = () => {
    const g = createGame();
    g.actions.travel('home', { force: true });
    g.actions.buy('rt-home');
    g.actions.place('rt-home', 'shelf-router', null, 'r1');
    g.actions.buy('cat6', 3);
    const plug = (dev, port, to) => g.actions.connect({ dev, port }, { dev: 'r1', port: to }, 'cat6');
    plug('ont', 'lan1', 'wan');
    return { g, plug, result: (id) => g.report().results.find((r) => r.id === id) };
  };
  it('is not told to find a cable when it has Wi-Fi', () => {
    const { g } = setup();
    const { message } = trace(g.analysis(), 'laptop', 'internet');
    expect(message).toMatch(/not joined a Wi-Fi network/);
    expect(message).not.toMatch(/eth0/);
  });
  it('is reported as working once cabled', () => {
    const { g, plug, result } = setup();
    plug('laptop', 'eth0', 'lan1');
    expect(trace(g.analysis(), 'laptop', 'name:www.example.com', { service: 'https' }).ok).toBe(true);
    expect(result('net').pass).toBe(false);
    expect(result('net').progress).toEqual({ done: 1, total: 2, working: ["Priya's laptop"] });
    expect(result('net').detail).toMatch(/Work PC has no cable.*Already fine: Priya's laptop\./);
    expect(result('wifi').detail).toMatch(/is using its cable/);
    plug('pc', 'eth0', 'lan2');
    expect(result('net').pass).toBe(true);
  });
});

describe.each(jobs.map((s) => [s.id, s]))('%s tells the truth at every step', (id, site) => {
  it('nothing counts as done before any work', () => {
    const g = createGame();
    g.actions.travel(id, { force: true });
    expect(g.report().results.filter((r) => r.pass).map((r) => r.id)).toEqual([]);
  });
  it('internet and server checks credit exactly the devices that get through', () => {
    const g = createGame();
    g.actions.travel(id, { force: true });
    for (const step of SOLUTIONS[id].steps) {
      applySolution(g, { steps: [step] });
      const a = g.analysis();
      const report = g.report();
      for (const q of site.requirements.filter((x) => x.type === 'reach')) {
        const r = report.results.find((x) => x.id === q.id);
        const plain = /^(internet$|ip:|name:)/.test(String(q.params.to));
        const from = select(a, q.params.from);
        if (!plain || from.length < 2) continue;
        const works = from.filter((d) => trace(a, d, q.params.to, { service: q.params.service ?? 'icmp' }).ok);
        expect(r.pass).toBe(works.length === from.length);
        if (!r.pass) expect(r.progress).toEqual({ done: works.length, total: from.length, working: works.map((d) => g.siteState().devices[d].name) });
      }
    }
  });
});
