import { expect, it } from 'vitest';
import { analyze, evaluate } from '../../src/sim/index.js';
import { access, ip, lab } from './lab.js';

const LEAVES = 6;
const SERVERS = 8;

/** Twice the size of the largest site: 2 spines, 6 leaves, 48 servers. */
function fabric() {
  const area = { area: 0, passive: false, cost: null };
  const routed = { mode: 'routed' };
  const devices = {};
  const links = [];
  for (const s of [1, 2]) {
    const ports = Array.from({ length: LEAVES }, (_, i) => `qe${i + 1}`);
    devices[`spine${s}`] = ['sw-spine', { ports: Object.fromEntries(ports.map((p) => [p, routed])), l3: Object.fromEntries(ports.map((p, i) => [p, ip(`10.9.${s}.${i * 2}`, 31)])), ospf: { enabled: true, interfaces: Object.fromEntries(ports.map((p) => [p, area])) } }];
  }
  for (let l = 1; l <= LEAVES; l += 1) {
    devices[`leaf${l}`] = ['sw-leaf', { ports: { qe1: routed, qe2: routed, ...Object.fromEntries(Array.from({ length: SERVERS }, (_, i) => [`xe${i + 1}`, access(1)])) }, l3: { vlan1: ip(`10.0.${l}.1`), qe1: ip(`10.9.1.${l * 2 - 1}`, 31), qe2: ip(`10.9.2.${l * 2 - 1}`, 31) }, ospf: { enabled: true, interfaces: { vlan1: { ...area, passive: true }, qe1: area, qe2: area } } }];
    for (const s of [1, 2]) links.push(`leaf${l}:qe${s} spine${s}:qe${l} dac-100g 5`);
    for (let n = 1; n <= SERVERS; n += 1) {
      devices[`srv${l}-${n}`] = ['server-rack', { l3: { eth0: null, xe0: ip(`10.0.${l}.${n + 10}`) }, gateway: `10.0.${l}.1` }];
      links.push(`leaf${l}:xe${n} srv${l}-${n}:xe0 dac-10g 2`);
    }
  }
  return lab(devices, links);
}

const median = (times, run) => Array.from({ length: times }, () => { const t = performance.now(); run(); return performance.now() - t; }).sort((x, y) => x - y)[Math.floor(times / 2)];

it('stays quick on a network twice the size of the data centre site', () => {
  const { site, state } = fabric();
  site.requirements = [
    { id: 'a', required: true, type: 'throughput', params: { from: 'kind:server', to: 'kind:server', minMbps: 10000 } },
    { id: 'b', required: true, type: 'resilient', params: { from: 'kind:server', to: 'dev:srv1-1', fail: ['link', 'device'], exclude: Array.from({ length: LEAVES }, (_, i) => `dev:leaf${i + 1}`) } },
    { id: 'c', required: true, type: 'load', params: { flows: [{ from: 'kind:server', to: 'dev:srv2-1', mbps: 200 }] } },
  ];
  expect(evaluate(site, state).results.map((r) => [r.id, r.pass, r.detail])).toEqual([['a', true, expect.any(String)], ['b', true, expect.any(String)], ['c', true, expect.any(String)]]);
  const one = median(15, () => analyze(site, state));
  const full = median(5, () => evaluate(site, state));
  expect(one).toBeLessThan(40);
  expect(full).toBeLessThan(400);
});
