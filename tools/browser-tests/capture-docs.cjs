// Captures the documentation screenshots from the RUNNING app (real browser, real pages). Nothing is drawn or mocked up here:
// every PNG is a screenshot of what SpotRoute renders. Data comes from the app's own API with throw-away users.
// Usage: BASE=http://127.0.0.1:4173 SHOTS=../../docs/screenshots node capture-docs.cjs desktop|mobile
// Offline, the place providers are the simulator in tools/mock-providers (invented data); map tiles are blocked, so the map ground is blank.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
const which = process.argv[2] || 'desktop';
const VP = which === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
fs.mkdirSync(SHOTS, { recursive: true });
const stamp = Date.now().toString(36);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const taken = [];

async function api(request, method, p, token, body) {
  const r = await request.fetch(`${BASE}/api${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, data: body ? JSON.stringify(body) : undefined });
  return { status: r.status(), body: await r.json().catch(() => ({})) };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...VP, permissions: [], geolocation: { latitude: 13.338, longitude: 74.74 } });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource.*(401|403|404|409|400)/.test(m.text())) problems.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
  const request = ctx.request;
  const reveal = async () => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200); await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 140)); } window.scrollTo(0, 0); }); await page.waitForTimeout(1000); };
  const shot = async (name, full = false) => {
    if (full) await reveal();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, `${which}-${name}.png`), fullPage: full });
    taken.push(`${which}-${name}.png`);
  };
  const authAs = async (token) => { await page.goto(`${BASE}/`); await page.evaluate((t) => localStorage.setItem('roamio.token', t), token); };

  // Throw-away data created through the API
  const A = { name: 'Asha Rao', email: `asha.${stamp}@example.test`, password: 'password-123' };
  const tokA = (await api(request, 'POST', '/auth/signup', null, A)).body.token;
  const trip = await api(request, 'POST', '/itineraries', tokA, {
    title: 'Two days around Udupi', destination: 'Udupi', days: 2, travellers: 2, currency: 'INR', shared: true, creationMethod: 'manual', description: 'Temple morning, beach afternoon, an easy second day.',
    activities: [
      { day: 1, time: '09:00', endTime: '10:30', activity: 'Sri Krishna Temple', category: 'culture', cost: 0, lat: 13.3419, lng: 74.7467, location: 'Udupi', notes: 'Go early, the queue grows after ten.' },
      { day: 1, time: '11:00', endTime: '12:30', activity: 'Malpe Beach', category: 'nature', cost: 200, lat: 13.3547, lng: 74.7019, location: 'Malpe' },
      { day: 1, time: '13:00', endTime: '14:00', activity: 'Lunch near the beach', category: 'food', cost: 600, lat: 13.343, lng: 74.745 },
      { day: 2, time: '09:00', endTime: '11:00', activity: 'Kodavoor Fort ruins', category: 'sightseeing', cost: 100, lat: 13.392, lng: 74.71 },
    ],
  });
  const tid = trip.body.id;

  // ---- Signed out ----
  await page.goto(`${BASE}/`); await page.waitForSelector('.hero'); await shot('landing');
  await page.goto(`${BASE}/`); await shot('landing-full', true);
  await page.goto(`${BASE}/explore`); await page.waitForSelector('.explore-grid li'); await shot('explore');
  await page.goto(`${BASE}/explore/hampi`); await page.waitForSelector('h1'); await shot('destination');
  await page.fill('#q', '').catch(() => {});
  await page.goto(`${BASE}/explore`); await page.fill('#q', 'Udupi'); await page.waitForSelector('.place-results a'); await shot('explore-search');
  await page.locator('.place-results a').first().click(); await page.waitForSelector('.plate-credit', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(800); await shot('place');
  await page.goto(`${BASE}/community`); await page.waitForTimeout(800); await shot('community');
  await page.goto(`${BASE}/itineraries/${tid}`); await page.waitForSelector('h1'); await shot('guest-preview');
  await page.goto(`${BASE}/login`); await shot('login');
  await page.goto(`${BASE}/signup`); await shot('signup');

  // ---- Signed in (traveller B, via the real sign-up form) ----
  await page.goto(`${BASE}/signup`);
  const B = { name: 'Bhavana K', email: `bhav.${stamp}@example.test`, password: 'password-123' };
  await page.fill('#n', B.name); await page.fill('#e', B.email); await page.fill('#p', B.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/dashboard|\/$/).catch(() => {});
  await page.goto(`${BASE}/itineraries/${tid}`); await page.waitForSelector('.tl-row'); await page.waitForSelector('.pin');
  await page.waitForSelector('.legs .tag', { timeout: 15000 }).catch(() => {});
  await shot('itinerary'); await shot('itinerary-full', true);
  await page.locator('.tl-name', { hasText: 'Malpe Beach' }).click(); await page.waitForSelector('[role=dialog]'); await page.waitForTimeout(1500); await shot('place-details');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Places to stay/ }).click();
  await page.getByRole('button', { name: /Find places to stay/ }).click(); await page.waitForSelector('.stay-list li', { timeout: 15000 }); await shot('stays');

  // ---- Owner (traveller A) ----
  await authAs(tokA);
  await page.goto(`${BASE}/itineraries/${tid}`); await page.waitForSelector('.tl-row');
  await page.getByRole('tab', { name: /Budget/ }).click();
  await page.fill('#ex-a', '450.50'); await page.selectOption('#ex-c', 'food'); await page.fill('#ex-n', 'Lunch thali');
  await page.getByRole('button', { name: 'Add expense' }).click(); await page.waitForSelector('.expenses li'); await page.waitForTimeout(2500); await page.evaluate(() => window.scrollTo(0, 0)); await shot('budget');
  await page.getByRole('tab', { name: /^Plan/ }).first().click().catch(() => {});
  await page.waitForSelector('.gallery-sec'); await page.locator('.gallery-sec').scrollIntoViewIfNeeded(); await shot('gallery');
  await page.goto(`${BASE}/dashboard`); await page.waitForTimeout(900); await shot('dashboard');
  await page.goto(`${BASE}/plan`); await shot('plan-chooser');
  await page.getByRole('button', { name: /Plan it myself/ }).click(); await page.waitForURL(/\/plan\/manual/);
  await page.fill('input[aria-label="Trip title"]', 'Udupi, my way');
  await page.getByRole('button', { name: 'Add stop' }).first().click();
  await page.fill('input[aria-label="Activity name"]', 'Temple visit'); await page.fill('input[aria-label="Start time"]', '09:00'); await page.fill('input[aria-label="End time"]', '11:00');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Add stop' }).first().click();
  await page.fill('input[aria-label="Activity name"]', 'Lunch'); await page.fill('input[aria-label="Start time"]', '10:30'); await page.fill('input[aria-label="End time"]', '12:00');
  await page.getByRole('button', { name: 'Done' }).click(); await page.waitForSelector('.issue-error'); await shot('manual-editor-conflict');
  await page.goto(`${BASE}/plan/ai`); await page.fill('.aiform .placesearch input', 'Udupi'); await page.waitForSelector('.ps-list .ps-item'); await page.locator('.ps-list .ps-item button').first().click();
  await page.fill('#ai-d', '2'); await shot('ai-form');
  await page.getByRole('button', { name: 'Generate itinerary' }).click(); await page.waitForSelector('.editor', { timeout: 60000 }); await shot('ai-editor');
  await page.fill('input[aria-label="Trip title"]', 'Udupi, drafted by SpotRoute AI');
  await page.getByRole('button', { name: /^Save trip$/ }).click(); await page.waitForURL(/\/itineraries\/[a-f0-9]+/);
  const aid = page.url().split('/').pop();
  await page.getByRole('button', { name: /^Assistant$/ }).click(); await page.waitForURL(/\/assistant/);
  await page.fill('#msg', 'Add a good dinner spot on day 1'); await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('button', { name: /^Apply/ }).waitFor({ timeout: 30000 }); await shot('assistant-proposal');
  await page.goto(`${BASE}/dashboard`); await shot('dashboard-after');

  await browser.close();
  console.log(`${which}: ${taken.length} screenshots written to ${SHOTS}`);
  if (problems.length) console.log('console problems:', problems.slice(0, 5).join(' | '));
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
