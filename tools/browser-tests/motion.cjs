// Motion checks in real Chromium: nothing animates forever on the main pages, the header line stays still, the pointer highlight only exists for
// a mouse on primary buttons, and reduced-motion switches it off. Usage: BASE=http://127.0.0.1:4173 node motion.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const results = [];
const ok = (name, cond, extra = '') => { results.push(Boolean(cond)); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' :: ' + extra : ''}`); };
const infinite = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => `${a.animationName || a.transitionProperty || 'anim'} on ${(a.effect.target?.className?.baseVal ?? a.effect.target?.className ?? a.effect.target?.tagName)}`.slice(0, 80)));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route(/tile\.openstreetmap/, (r) => r.abort());
  for (const p of ['/', '/explore', '/community', '/login', '/plan', '/plan/ai']) {
    await page.goto(BASE + p); await page.waitForTimeout(1500);
    const inf = await infinite(page);
    ok(`no endlessly repeating animation on ${p}`, inf.length === 0, inf.join('; '));
  }
  await page.goto(BASE + '/'); await page.waitForTimeout(800);
  const pos = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector('.site-head'), '::after'); return `${c.backgroundPositionX}|${c.animationName}`; });
  const a = await pos(); await page.waitForTimeout(1200); const b = await pos();
  ok('the line under the header is static (no animation, same position over time)', a === b && /none/.test(a), `${a} -> ${b}`);
  const btn = page.locator('.btn-go').first();
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 10); await page.mouse.move(box.x + 40, box.y + 12);
  const mx = await btn.evaluate((e) => e.style.getPropertyValue('--mx'));
  ok('mouse over a primary button feeds the pointer position', /^\d+(\.\d+)?px$/.test(mx), mx);
  const nav = page.locator('.rail-link').first();
  const nb = await nav.boundingBox();
  await page.mouse.move(nb.x + 5, nb.y + 5);
  ok('ordinary links and buttons get no pointer effect', (await nav.evaluate((e) => e.style.getPropertyValue('--mx'))) === '');
  await ctx.close();

  const reduced = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const rp = await reduced.newPage(); await rp.route(/tile\.openstreetmap/, (r) => r.abort());
  await rp.goto(BASE + '/'); await rp.waitForTimeout(800);
  const rb = rp.locator('.btn-go').first(); const bx = await rb.boundingBox();
  await rp.mouse.move(bx.x + 20, bx.y + 8); await rp.mouse.move(bx.x + 30, bx.y + 9);
  ok('reduced motion: no pointer tracking at all', (await rb.evaluate((e) => e.style.getPropertyValue('--mx'))) === '');
  ok('reduced motion: no highlight layer', (await rb.evaluate((e) => getComputedStyle(e, '::after').content)) === 'none');
  await reduced.close();

  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const tp = await touch.newPage(); await tp.route(/tile\.openstreetmap/, (r) => r.abort());
  await tp.goto(BASE + '/'); await tp.waitForTimeout(800);
  ok('touch device: no highlight layer on buttons', (await tp.locator('.btn-go').first().evaluate((e) => getComputedStyle(e, '::after').content)) === 'none');
  ok('touch device: nothing repeats forever on the home page', (await infinite(tp)).length === 0);
  await browser.close();
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
