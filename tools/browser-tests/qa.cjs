const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1:4173', API = 'http://localhost:5055/api';
const run = Date.now().toString(36);
const shots = __dirname + '/shots-qa'; fs.mkdirSync(shots, { recursive: true });
const j = async (p, o = {}) => { const r = await fetch(API + p, { method: o.m || 'GET', headers: { 'Content-Type': 'application/json', ...(o.t ? { Authorization: 'Bearer ' + o.t } : {}) }, body: o.b ? JSON.stringify(o.b) : undefined }); return [r.status, await r.json()]; };
(async () => {
  // seed
  const mk = async (n) => (await j('/auth/signup', { m: 'POST', b: { name: n, email: `${n.replace(/\W/g, '').toLowerCase()}.${run}@example.com`, password: 'passw0rd-qa1' } }))[1];
  const u1 = await mk('Meera Nair'), u2 = await mk('Arjun Rao');
  const ids = [];
  for (const [d, t] of [['Hampi', u1], ['Gokarna', u2], ['Jaipur', u1], ['Kyoto', u2]]) {
    const it = (await j('/ai/generate', { m: 'POST', b: { destination: d, days: 3, budgetLevel: 'moderate', interests: ['food', 'culture'] } }))[1].itinerary;
    const r = await j('/itineraries', { m: 'POST', t: t.token, b: { ...it, shared: true } });
    ids.push(r[1].id);
    const other = t === u1 ? u2 : u1;
    await j('/reviews', { m: 'POST', t: other.token, b: { itineraryId: r[1].id, rating: 4, comment: 'Good flow between stops.' } });
    await j(`/itineraries/${r[1].id}/like`, { m: 'POST', t: other.token });
  }
  const routes = ['/', '/plan', '/assistant', '/explore', '/explore/hampi', '/explore/kyoto', '/community', `/itineraries/${ids[0]}`, `/traveller/${u1.user.id}`, '/dashboard', '/login', '/signup', '/does-not-exist', '/itineraries/000000000000000000000000'];
  const browser = await chromium.launch();
  const report = [];
  for (const [label, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
    await ctx.route(/tile\.openstreetmap\.org/, (r) => r.abort());
    await ctx.addInitScript(([t, u]) => { try { localStorage.setItem('spotroute.token', t); } catch {} }, [u1.token]);
    const page = await ctx.newPage();
    const errs = [], net = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|Failed to load resource/.test(m.text() + m.location().url)) errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
    page.on('response', (r) => { if (r.status() >= 400 && !/tile\.openstreetmap/.test(r.url())) net.push(`${r.status()} ${r.url().replace(/https?:\/\/[^/]+/, '')}`); });
    page.on('requestfailed', (r) => { if (!/tile\.openstreetmap/.test(r.url())) net.push(`FAILED ${r.url()}`); });
    for (const route of routes) {
      net.length = 0; errs.length = 0;
      await page.goto(BASE + route, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      const info = await page.evaluate(() => {
        const bad = [];
        document.querySelectorAll('img').forEach((i) => { if (!i.complete || i.naturalWidth === 0) bad.push('broken img ' + i.src.slice(0, 80)); if (!i.hasAttribute('alt')) bad.push('img no alt ' + i.src.slice(-30)); });
        document.querySelectorAll('button, a[href]').forEach((b) => { const n = (b.innerText || '').trim() || b.getAttribute('aria-label') || b.getAttribute('title'); if (!n) bad.push('no accessible name: ' + b.outerHTML.slice(0, 80)); });
        document.querySelectorAll('input:not([type=hidden]), textarea, select').forEach((i) => { const has = i.getAttribute('aria-label') || (i.id && document.querySelector(`label[for="${i.id}"]`)) || i.closest('label'); if (!has) bad.push('input without label: ' + i.outerHTML.slice(0, 80)); });
        const h1 = document.querySelectorAll('h1').length;
        if (h1 !== 1) bad.push(`h1 count ${h1}`);
        const text = document.body.innerText;
        if (/lorem|todo|placeholder text|coming soon|undefined|NaN|\[object/i.test(text)) bad.push('suspicious text: ' + (text.match(/.{20}(lorem|todo|coming soon|undefined|NaN|\[object).{20}/i) || [''])[0]);
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        if (overflow) bad.push(`horizontal overflow ${document.documentElement.scrollWidth}>${window.innerWidth}`);
        const small = [...document.querySelectorAll('button, a.btn, .chip')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.height < 28); }).length;
        return { bad, small, lang: document.documentElement.lang, title: document.title };
      });
      if (!info.lang) info.bad.push('html lang missing');
      const slug = route.replace(/[^a-z0-9]+/gi, '_').slice(0, 30) || 'home';
      await page.screenshot({ path: `${shots}/${label}-${slug}.png`, fullPage: true });
      report.push({ label, route: route.replace(ids[0], ':id').replace(u1.user.id, ':uid'), title: info.title, issues: info.bad, errs: [...errs], net: [...net], tinyTargets: info.small });
    }
    // link crawl from home + community
    const hrefs = new Set();
    for (const r of ['/', '/community', '/explore', '/dashboard']) { await page.goto(BASE + r, { waitUntil: 'networkidle' }); (await page.$$eval('a[href^="/"]', (as) => as.map((a) => a.getAttribute('href')))).forEach((h) => hrefs.add(h)); }
    for (const h of hrefs) {
      net.length = 0;
      await page.goto(BASE + h, { waitUntil: 'networkidle' });
      const t = await page.locator('h1').first().innerText().catch(() => '');
      if (/not found|page doesn/i.test(t) || net.some((n) => /^5/.test(n))) report.push({ label, route: 'LINK ' + h, issues: ['dead or errored link: ' + t], net: [...net] });
    }
    report.push({ label, route: `(crawled ${hrefs.size} internal links)`, issues: [], errs: [], net: [] });
    await ctx.close();
  }
  fs.writeFileSync(__dirname + '/qa-report.json', JSON.stringify(report, null, 1));
  for (const r of report) console.log(r.label, r.route, '|', r.title || '', '| issues:', JSON.stringify(r.issues), '| errs:', JSON.stringify(r.errs), '| net:', JSON.stringify(r.net), r.tinyTargets ? `| tiny:${r.tinyTargets}` : '');
  await browser.close();
})();
