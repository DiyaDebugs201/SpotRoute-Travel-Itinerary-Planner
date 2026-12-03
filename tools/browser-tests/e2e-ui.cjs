const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1:4173';
const API = 'http://localhost:5055/api';
const run = Date.now().toString(36);
const shots = __dirname + '/shots-e2e'; fs.mkdirSync(shots, { recursive: true });
const results = []; const problems = [];
const ok = (name, cond, extra = '') => { results.push([cond ? 'PASS' : 'FAIL', name, extra]); console.log(cond ? 'PASS' : 'FAIL', name, extra); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  await ctx.route(/tile\.openstreetmap\.org/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|ERR_FAILED|Failed to load resource/.test(m.text() + m.location().url)) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const netlog = [];
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) netlog.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  const toastText = async () => (await page.locator('[role=status], .toast').allInnerTexts()).join(' | ');
  const rows = () => page.locator('.assist-side .tl-row').count();
  const email = `ui.${run}@example.com`;

  // --- signup
  await page.goto(BASE + '/signup');
  await page.fill('#n', 'Ui Tester'); await page.fill('#e', email); await page.fill('#p', 'correct-horse-9');
  await page.click('button:has-text("Create account")');
  await page.waitForURL((u) => !u.pathname.includes('signup'), { timeout: 8000 });
  ok('signup redirects away from /signup', true, page.url());
  await page.screenshot({ path: shots + '/01-after-signup.png' });

  // --- generate
  await page.goto(BASE + '/plan');
  await page.fill('#dest', 'Hampi');
  await page.click('button:has-text("Generate itinerary")');
  await page.waitForSelector('.timeline .tl-row', { timeout: 15000 });
  const genRows = await page.locator('.timeline .tl-row').count();
  ok('generate shows a timeline', genRows >= 6, `${genRows} rows`);
  await page.click('button:has-text("Save trip")');
  await page.waitForSelector('button:has-text("Saved")', { timeout: 8000 });
  ok('save trip persists (button turns to Saved)', true);
  const token = await page.evaluate(() => localStorage.getItem('spotroute.token'));
  const mine = await (await fetch(API + '/itineraries/mine', { headers: { Authorization: 'Bearer ' + token } })).json();
  const id = mine[0]?.id;
  ok('itinerary exists in DB via API', mine.length === 1 && mine[0].activities.length === genRows, `${mine[0]?.activities.length} activities`);
  global.__id = id; const dbCount = async () => (await (await fetch(`${API}/itineraries/${id}`, { headers: { Authorization: 'Bearer ' + token } })).json()).activities.length;

  // --- assistant: apply
  await page.click('a:has-text("Ask the assistant")');
  await page.waitForSelector('.chat-start');
  const before = await rows();
  await page.fill('#msg', 'Add a good dinner spot on day 1');
  await page.click('button:has-text("Send")');
  await page.waitForSelector('.proposal', { timeout: 8000 }).catch(async () => { await page.screenshot({ path: shots + '/02-FAIL.png', fullPage: true }); console.log('NET', netlog, 'PROBLEMS', problems, 'CHAT', await page.locator('.chat-log').innerText()); throw new Error('no proposal'); });
  await page.screenshot({ path: shots + '/02-proposal.png' });
  const diffText = await page.locator('.proposal').innerText();
  console.log('PROPOSAL:', diffText.replace(/\n/g, ' / '));
  await page.click('.proposal button:has-text("Apply")');
  await page.waitForSelector('.proposal-state.ok');
  const afterApply = await rows();
  ok('Apply changes the itinerary on screen', afterApply !== before, `${before} -> ${afterApply}`);
  await page.waitForFunction(() => /Applied and saved/.test(document.body.innerText), null, { timeout: 8000 });
  ok('Apply auto-saves a saved trip to the DB', (await dbCount()) === afterApply, `db=${await dbCount()}`);
  await page.screenshot({ path: shots + '/03-applied.png' });
  await page.reload();
  await page.waitForSelector('.assist-side .tl-row');
  ok('after reload the draft still shows applied change', (await rows()) === afterApply);
  await page.goto(`${BASE}/itineraries/${id}`);
  await page.waitForSelector('.timeline .tl-row');
  ok('itinerary page (fresh fetch) shows applied change', (await page.locator('.timeline .tl-row').count()) === afterApply);
  await page.screenshot({ path: shots + '/04-itinerary.png', fullPage: true });

  // --- assistant: dismiss
  await page.click('button:has-text("Assistant")');
  await page.waitForSelector('.chat-start');
  const b2 = await rows();
  await page.fill('#msg', 'Make day 2 more relaxed');
  await page.click('button:has-text("Send")');
  await page.waitForSelector('.proposal', { timeout: 15000 });
  const hasBtns = await page.locator('.proposal button:has-text("Dismiss")').count();
  if (hasBtns) {
    await page.click('.proposal button:has-text("Dismiss")');
    await page.waitForSelector('.proposal-state:has-text("Dismissed")');
    ok('Dismiss leaves itinerary untouched', (await rows()) === b2 && (await dbCount()) === afterApply);
  } else ok('second proposal had actions to dismiss', false, 'no pending proposal returned');

  // --- stale proposals
  await page.fill('#msg', 'Add lunch on day 2'); await page.click('button:has-text("Send")');
  await page.waitForFunction(() => document.querySelectorAll('.proposal-actions').length >= 1, null, { timeout: 10000 });
  await page.fill('#msg', 'Add coffee on day 1'); await page.click('button:has-text("Send")');
  await page.waitForFunction(() => document.querySelectorAll('.proposal-actions').length >= 2, null, { timeout: 10000 });
  await page.locator('.proposal button:has-text("Apply")').first().click();
  await page.waitForFunction(() => /Out of date/.test(document.body.innerText), null, { timeout: 8000 });
  ok('other pending proposals go stale after an Apply', true);
  await page.waitForTimeout(800);
  ok('second Apply also persisted', (await dbCount()) === afterApply + 1, `db=${await dbCount()}`);
  await page.screenshot({ path: shots + '/05-assistant-end.png', fullPage: true });

  console.log('NET 4xx/5xx:', netlog);
  console.log('PROBLEMS:', problems.length ? problems : 'none');
  fs.writeFileSync(__dirname + '/e2e-ui-state.json', JSON.stringify({ email, id, token }));
  fs.writeFileSync(__dirname + '/e2e-ui-results.json', JSON.stringify({ results, netlog, problems }, null, 1));
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
