// Browser check. Usage: npm run build && node tests/e2e/run.mjs [screenshotDir] [baseUrl]
// Needs Playwright with Chromium available. Exits 1 on any failure or console error.
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const [shots, baseArg] = process.argv.slice(2);
const server = baseArg ? null : await preview({ preview: { port: 5190, strictPort: true } });
const base = baseArg ?? 'http://localhost:5190/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  await page.goto(base + query);
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => window.__game.ready);
  return page;
}
const snap = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

// 1. Every site renders, fails untouched and passes with its reference solution.
{
  const page = await open('?fresh=1&nolock=1&quality=low');
  await page.waitForSelector('[data-panel="title"]');
  await snap(page, '00-title');
  const ids = ['home', 'cafe', 'office', 'school', 'warehouse', 'library', 'clinic', 'branches', 'datacentre'];
  for (const [i, id] of ids.entries()) {
    const before = await page.evaluate((x) => { window.__game.travel(x); return window.__game.report().passed; }, id);
    await page.waitForTimeout(3500);
    await snap(page, `${String(i + 1).padStart(2, '0')}-${id}`);
    const r = await page.evaluate(async (x) => { const q = await window.__game.solve(x); return { passed: q.passed, stars: q.stars }; }, id);
    await page.waitForTimeout(1200);
    const { drawCalls } = await page.evaluate(() => window.__game.engine.stats());
    check(!before && r.passed && r.stars === 3, `${id}: untouched fails, solution earns ${r.stars} stars, ${drawCalls} draw calls`);
  }
  await page.close();
}

// 2. The first job done with mouse and keyboard only: aim is set for us, everything else is real input.
{
  const page = await open('?fresh=1&nolock=1&quality=low');
  await page.click('[data-action="new-game"]');
  await page.waitForTimeout(2500);
  check(await page.evaluate(() => window.__game.state().mode) === 'hub', 'New game arrives at the workshop');
  await snap(page, '20-hub');
  const aim = async (t) => {
    await page.evaluate((x) => window.__game.lookAt(x), t);
    await page.waitForFunction((x) => { const a = window.__game.aim(); return a && a.kind === x.kind && (!x.portId || a.portId === x.portId); }, t, { timeout: 8000 });
    await page.waitForTimeout(150);
  };
  await aim({ kind: 'board' });
  await page.keyboard.press('KeyE');
  await page.waitForSelector('[data-panel="jobs"]');
  await page.waitForTimeout(300);
  await snap(page, '21-jobs');
  await page.click('[data-action="travel:home"]');
  await page.waitForTimeout(3000);
  check(await page.evaluate(() => window.__game.state().siteId) === 'home', 'The job board travels to the first job');
  if (await page.$('[data-panel]')) await page.keyboard.press('Escape');

  await page.keyboard.press('KeyB');
  await page.waitForSelector('[data-panel="shop"]');
  for (const id of ['rt-home', 'cat6']) {
    if (!(await page.$(`[data-action="buy:${id}"]`))) await page.getByRole('button', { name: /cable/i }).first().click();
    await page.click(`[data-action="buy:${id}"]`);
  }
  await snap(page, '22-shop');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => window.__game.state().sites.home.inventory['rt-home']) === 1, 'Bought a router and cable from the shop');

  const mount = await page.evaluate(() => window.__game.game.site().layout.mounts.find((m) => /router/.test(m.id)).id);
  await page.evaluate(() => window.__game.game.actions.holdItem('rt-home'));
  await aim({ kind: 'mount', mountId: mount, slot: null });
  await page.keyboard.press('KeyE');
  const router = await page.evaluate(() => Object.values(window.__game.state().sites.home.devices).find((d) => !d.fixed)?.id);
  check(!!router, 'Placed the router with E');

  for (const [a, b] of [[['ont', 'lan1'], [router, 'wan']], [['pc', 'eth0'], [router, 'lan1']]]) {
    for (const [deviceId, portId] of [a, b]) {
      await aim({ kind: 'port', deviceId, portId });
      await page.mouse.click(640, 360);
      await page.waitForTimeout(150);
    }
    const linked = await page.evaluate(([d, p]) => window.__game.analysis().ports[`${d}:${p}`]?.up, b);
    check(linked, `Cable from ${a.join(' ')} to ${b.join(' ')} has link`);
  }
  await snap(page, '23-cabled');
  const online = await page.evaluate(() => Object.values(window.__game.analysis().devices.pc.ifs).some((i) => i.source === 'dhcp'));
  check(online, 'The PC got an address by DHCP');

  await aim({ kind: 'device', deviceId: router });
  await page.keyboard.press('KeyF');
  await page.waitForSelector('[data-panel="device"]');
  await page.waitForTimeout(300);
  await snap(page, '24-device');
  await page.keyboard.press('Escape');
  await aim({ kind: 'port', deviceId: router, portId: 'lan1' });
  await page.keyboard.press('KeyX');
  await page.waitForTimeout(150);
  check(!(await page.evaluate((d) => window.__game.analysis().ports[`${d}:lan1`]?.linkId, router)), 'X unplugs the cable');

  const p0 = await page.evaluate(() => [...window.__game.state().player.pos]);
  await page.keyboard.down('KeyS'); await page.waitForTimeout(900); await page.keyboard.up('KeyS');
  const p1 = await page.evaluate(() => [...window.__game.state().player.pos]);
  check(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.2, 'Walking moves the player');

  await page.evaluate(() => window.__game.solve('home'));
  await page.keyboard.press('KeyR');
  await page.waitForSelector('[data-action="submit"]');
  await page.waitForTimeout(300);
  await snap(page, '25-results');
  await page.click('[data-action="submit"]');
  await page.waitForTimeout(800);
  await snap(page, '26-final');
  check(await page.evaluate(() => window.__game.state().career.completed.home?.stars) === 3, 'Handing over records three stars');
  await page.close();
}

// 3. Real pointer lock and a save that survives a reload.
{
  const page = await open('?quality=low');
  await page.click('[data-action="new-game"]');
  await page.waitForTimeout(2500);
  if (!(await page.evaluate(() => !!document.pointerLockElement))) await page.mouse.click(640, 360);
  await page.waitForTimeout(500);
  check(await page.evaluate(() => !!document.pointerLockElement), 'Pointer locks for play');
  await page.keyboard.press('KeyM');
  await page.waitForSelector('[data-panel="netmap"]');
  check(await page.evaluate(() => !document.pointerLockElement), 'Opening a panel frees the pointer');
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector('[data-action="continue"]');
  check(await page.isEnabled('[data-action="continue"]'), 'Continue is offered after a reload');
  await page.close();
}

await browser.close();
await server?.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join('\n')}` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
