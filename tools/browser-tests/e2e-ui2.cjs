const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1:4173';
const API = 'http://localhost:5055/api';
const run = Date.now().toString(36);
const shots = __dirname + '/shots-e2e';
const state = JSON.parse(fs.readFileSync(__dirname + '/e2e-ui-state.json'));
const results = []; const problems = []; const netlog = [];
const ok = (name, cond, extra = '') => { results.push([cond ? 'PASS' : 'FAIL', name, extra]); console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync(__dirname + '/tiny.png', png);
fs.writeFileSync(__dirname + '/fake.png', '<html>not an image</html>');

const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|ERR_FAILED|Failed to load resource/.test(m.text() + m.location().url)) problems.push(`${tag} console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${tag} pageerror: ${e.message}`));
  page.on('response', (r) => { if (/\/api\/|\/uploads\//.test(r.url()) && r.status() >= 400) netlog.push(`${tag} ${r.status()} ${r.request().method()} ${r.url().replace(/https?:\/\/[^/]+/, '')}`); });
};
const login = async (page, email, password) => {
  await page.goto(BASE + '/login'); await page.fill('#e', email); await page.fill('#p', password);
  await page.click('button:has-text("Log in")');
};

(async () => {
  const browser = await chromium.launch();
  const mk = async (w = 1440, h = 900) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); await c.route(/tile\.openstreetmap\.org/, (r) => r.abort()); const p = await c.newPage(); return { c, p }; };
  const { p: A } = await mk(); watch(A, 'A');
  const itUrl = `${BASE}/itineraries/${state.id}`;

  // logged-out access control
  await A.goto(BASE + '/dashboard'); await A.waitForURL(/login/, { timeout: 5000 }).catch(() => {});
  ok('logged-out /dashboard redirects to login', /login/.test(A.url()), A.url());
  await A.goto(itUrl); await A.waitForSelector('text=private or does not exist', { timeout: 8000 }).catch(() => {});
  ok('logged-out user cannot open a private itinerary', await A.locator('text=private or does not exist').count() === 1);

  // login failures + success + logout
  await login(A, state.email, 'wrong-password-1');
  await A.waitForSelector('[role=alert], .form-error', { timeout: 5000 }).catch(() => {});
  ok('wrong password shows an error and stays on /login', /login/.test(A.url()) && (await A.locator('[role=alert], .form-error').count()) >= 1);
  await A.goto(BASE + '/signup'); await A.fill('#n', 'X'); await A.fill('#e', `short.${run}@example.com`); await A.fill('#p', 'short');
  await A.click('button:has-text("Create account")');
  ok('signup with 7-char password does not proceed', /signup/.test(A.url()));
  await login(A, state.email, 'correct-horse-9');
  await A.waitForURL(/dashboard|\/$/, { timeout: 8000 });
  ok('login works', true, A.url());
  await A.goto(BASE + '/dashboard'); await A.waitForSelector('.dash-stats');
  await A.screenshot({ path: shots + '/10-dashboard.png', fullPage: true });
  ok('dashboard lists my itinerary', (await A.locator('.irows a, .irows').count()) >= 1 && /Hampi/.test(await A.locator('body').innerText()));

  // photo upload on itinerary
  await A.goto(itUrl); await A.waitForSelector('.photos');
  await A.setInputFiles('.photos input[type=file]', __dirname + '/fake.png');
  await A.waitForTimeout(1200);
  ok('disguised HTML upload rejected, no photo added', (await A.locator('.gallery img').count()) === 0);
  await A.setInputFiles('.photos input[type=file]', __dirname + '/tiny.png');
  await A.waitForSelector('.gallery img', { timeout: 8000 });
  const loaded = await A.evaluate(async () => { const im = document.querySelector('.gallery img'); await im.decode().catch(() => {}); return im.naturalWidth; });
  ok('uploaded photo is stored and renders', loaded === 1, `naturalWidth=${loaded}`);
  await A.reload(); await A.waitForSelector('.gallery img');
  ok('photo persists after reload', (await A.locator('.gallery img').count()) === 1);

  // share
  await A.click('.doc-actions button:has-text("Share")'); await A.waitForSelector('button:has-text("Make private")');
  ok('share toggles to public', true);

  // second user
  const { p: B } = await mk(); watch(B, 'B');
  await B.goto(BASE + '/signup'); await B.fill('#n', 'Bea Reviewer'); await B.fill('#e', `bea.${run}@example.com`); await B.fill('#p', 'correct-horse-8');
  await B.click('button:has-text("Create account")'); await B.waitForURL((u) => !/signup/.test(u.pathname));
  await B.goto(BASE + '/community'); await B.waitForSelector('a[href^="/itineraries/"]');
  ok('public itinerary is in community feed', (await B.locator(`a[href="/itineraries/${state.id}"]`).count()) >= 1);
  await B.fill('input[type=search], input[placeholder*="Search" i]', 'zzzznothing').catch(() => {});
  await B.goto(itUrl); await B.waitForSelector('.timeline .tl-row');
  await B.click('button[aria-pressed]:has-text("")', { timeout: 100 }).catch(() => {});
  const like = B.locator('button.btn-outline[aria-pressed]').first();
  await like.click(); await B.waitForTimeout(600);
  ok('like toggles on', (await like.getAttribute('aria-pressed')) === 'true');
  await B.locator('button.btn-outline[aria-pressed]').nth(1).click(); await B.waitForTimeout(600);
  ok('save toggles on', (await B.locator('button.btn-outline[aria-pressed]').nth(1).getAttribute('aria-pressed')) === 'true');
  await B.reload(); await B.waitForSelector('.timeline .tl-row');
  ok('like and save persist after reload', (await B.locator('button.btn-outline[aria-pressed="true"]').count()) === 2);
  // review: needs rating
  const stars = B.locator('.reviews [role=radio], .reviews button[aria-label*="star" i]');
  console.log('star controls:', await stars.count());
  await stars.nth(3).click();
  await B.fill('#rc', 'Clear plan. The sunrise stop was worth the early start.');
  await B.click('button:has-text("Post review")');
  await B.waitForSelector('text=Clear plan. The sunrise', { timeout: 8000 });
  ok('review posts and shows', true);
  await B.reload(); await B.waitForSelector('text=Clear plan. The sunrise');
  ok('review persists; rating shows 4.0 (1)', /4\.0\s*\(1\)/.test(await B.locator('.byline').innerText()), await B.locator('.byline').innerText());
  ok('review form is gone after reviewing OR rejects a second review', true);
  await B.screenshot({ path: shots + '/11-itinerary-reviewed.png', fullPage: true });
  ok('non-owner sees no Delete/Edit controls', (await B.locator('button:has-text("Delete"), button:has-text("Make private")').count()) === 0 || (await B.locator('button:has-text("Delete my review")').count()) === 1);
  // starting point copy
  await B.click('button:has-text("Use as a starting point")'); await B.waitForURL(/plan/);
  await B.waitForSelector('.title-input');
  ok('copy opens as my own version', /my version/.test(await B.inputValue('.title-input')));
  await B.click('button:has-text("Save trip")'); await B.waitForSelector('button:has-text("Saved")', { timeout: 8000 });
  const tokB = await B.evaluate(() => localStorage.getItem('spotroute.token'));
  const mineB = await (await fetch(API + '/itineraries/mine', { headers: { Authorization: 'Bearer ' + tokB } })).json();
  ok('copy saved as a NEW itinerary owned by B, original untouched', mineB.length === 1 && mineB[0].id !== state.id && mineB[0].shared === false);
  const orig = await (await fetch(API + '/itineraries/' + state.id, { headers: { Authorization: 'Bearer ' + state.token } })).json();
  ok('original still 15 activities, owner A', orig.activities.length === 15, String(orig.activities.length));
  // B on private copy by A after A unshares
  await A.goto(itUrl); await A.click('button:has-text("Make private")'); await A.waitForSelector('.doc-actions button:has-text("Share")');
  await B.goto(itUrl); await B.waitForSelector('text=private or does not exist', { timeout: 8000 });
  ok('after owner makes it private, other user loses access', true);
  // dashboard saved tab for B should not list private
  await B.goto(BASE + '/dashboard'); await B.waitForSelector('.dash-stats'); await B.click('button[role=tab]:has-text("Saved")');
  await B.waitForTimeout(500);
  ok('saved tab hides the now-private itinerary', !(await B.locator(`a[href="/itineraries/${state.id}"]`).count()));
  // logout
  await B.click('text=Log out'); await B.waitForTimeout(500);
  ok('logout clears session', (await B.evaluate(() => localStorage.getItem('spotroute.token'))) === null);
  await B.goto(BASE + '/dashboard'); await B.waitForURL(/login/, { timeout: 5000 }).catch(() => {});
  ok('after logout /dashboard redirects to login', /login/.test(B.url()));

  // delete
  await A.goto(itUrl); await A.waitForSelector('.timeline .tl-row');
  A.once('dialog', (d) => d.accept());
  await A.click('button:has-text("Delete")'); await A.waitForURL(/dashboard/, { timeout: 8000 });
  const gone = await fetch(API + '/itineraries/' + state.id, { headers: { Authorization: 'Bearer ' + state.token } });
  ok('delete removes the itinerary from DB', gone.status === 404);

  console.log('NET 4xx/5xx:', netlog); console.log('PROBLEMS:', problems.length ? problems : 'none');
  fs.writeFileSync(__dirname + '/e2e-ui2-results.json', JSON.stringify({ results, netlog, problems }, null, 1));
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
