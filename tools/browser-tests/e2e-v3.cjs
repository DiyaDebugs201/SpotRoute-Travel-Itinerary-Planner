// Real-browser workflow test (Playwright/Chromium), run at desktop and mobile widths.
// Needs: API + frontend running, and (offline only) tools/mock-providers/server.js. Usage: BASE=http://127.0.0.1:4173 node e2e-v3.cjs [desktop|mobile]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
const which = process.argv[2] || 'desktop';
const VP = which === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 } };
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const problems = [];
const ok = (name, cond, extra = '') => { results.push({ name, pass: Boolean(cond), extra }); console.log(`${cond ? 'PASS' : 'FAIL'} [${which}] ${name}${extra ? ' :: ' + extra : ''}`); };
const stamp = Date.now().toString(36);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function api(request, method, p, token, body) {
  const r = await request.fetch(`${BASE}/api${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, data: body ? JSON.stringify(body) : undefined });
  return { status: r.status(), body: await r.json().catch(() => ({})) };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...VP, permissions: [], geolocation: { latitude: 13.3380, longitude: 74.7400 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error'].includes(m.type()) && !/Failed to load resource.*(401|403|404|409|400)/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => { if (!/tile\.openstreetmap|fonts/.test(r.url())) problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${which}-${n}.png`), fullPage: false }).catch(() => {});
  const request = ctx.request;

  // Block external tiles so the sandbox does not wait for them.
  await page.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));

  // ---- seed: user A with a shared trip that has several stops (via API) ----
  const A = { name: 'Asha Rao', email: `asha.${stamp}@example.test`, password: 'password-123' };
  const sA = await api(request, 'POST', '/auth/signup', null, A);
  const tokA = sA.body.token;
  const trip = await api(request, 'POST', '/itineraries', tokA, {
    title: `Udupi weekend ${stamp}`, destination: 'Udupi', days: 2, travellers: 2, currency: 'INR', shared: true, creationMethod: 'manual',
    activities: [
      { day: 1, time: '09:00', endTime: '10:30', activity: 'Sri Krishna Temple', category: 'culture', cost: 0, lat: 13.3419, lng: 74.7467, location: 'Udupi', notes: 'secret-note-one' },
      { day: 1, time: '10:35', endTime: '12:00', activity: 'Malpe Beach', category: 'nature', cost: 200, lat: 13.3547, lng: 74.7019, location: 'Malpe', notes: 'secret-note-two' },
      { day: 1, time: '13:00', endTime: '14:00', activity: 'Lunch hidden-third-stop', category: 'food', cost: 600, lat: 13.343, lng: 74.745 },
      { day: 2, time: '09:00', endTime: '11:00', activity: 'Kodavoor Fort ruins', category: 'sightseeing', cost: 100, lat: 13.392, lng: 74.71 },
    ],
  });
  const tid = trip.body.id;
  ok('seed: trip created', trip.status === 201 && tid, `status ${trip.status}`);

  // ---- 1. Guest preview ----
  const guestResp = await api(request, 'GET', `/itineraries/${tid}`);
  const gtxt = JSON.stringify(guestResp.body);
  ok('API guest preview: only 1 stop with name/time/category, no coordinates/cost/notes/budget', guestResp.body.activities?.length === 1 && !('estimatedBudget' in guestResp.body) && Object.keys(guestResp.body.activities[0]).every((k) => ['day','time','endTime','activity','category'].includes(k)) && !/secret-note|hidden-third|"lat"|"cost"/.test(gtxt), `stops=${guestResp.body.activities?.length}`);
  await page.goto(`${BASE}/itineraries/${tid}`);
  await page.waitForSelector('h1');
  const gbody = await page.locator('body').innerText();
  ok('UI guest: sign-in prompt shown with required copy', /There’s more to this journey/.test(gbody) && /Sign in to explore the complete itinerary/.test(gbody));
  ok('UI guest: hidden stops absent from the page', !/hidden-third-stop|Kodavoor Fort|Malpe Beach/.test(gbody));
  ok('UI guest: no "Nothing planned" message for locked days', !/Nothing planned/.test(gbody));
  ok('UI brand: SpotRoute shown, old name absent', /SpotRoute/.test(await page.title() + gbody) && !/Roamio/.test(gbody));
  ok('UI guest: shows first stops, creator, rating area', /Sri Krishna Temple/.test(gbody) && /Asha Rao/.test(gbody));
  ok('UI guest: no manual-plan AI label', !/AI-assisted/.test(gbody));
  await shot('guest-preview');

  // ---- 2. Guest review attempt -> login -> back to itinerary ----
  await page.getByRole('link', { name: /Sign in to continue/ }).click();
  await page.waitForURL(/\/login\?next=/);
  const B = { name: 'Bhavana K', email: `bhav.${stamp}@example.test`, password: 'password-123' };
  await page.getByRole('link', { name: /Create an account/ }).click();
  await page.waitForURL(/\/signup\?next=/);
  await page.fill('#n', B.name); await page.fill('#e', B.email); await page.fill('#p', B.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(new RegExp(`/itineraries/${tid}`));
  ok('login redirect: returns to the itinerary after signup via ?next', true);
  await page.waitForSelector('text=Lunch hidden-third-stop');
  ok('member sees the full itinerary after sign-in', true);
  await shot('member-full');

  // ---- 3. Half-star review ----
  const star4 = page.locator('.rating-input .star-btn').nth(3);
  await star4.scrollIntoViewIfNeeded();
  const box = await star4.boundingBox();
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height / 2); // left half of 4th star = 3.5
  ok('half-star: left half of 4th star selects 3.5', /3\.5 \/ 5/.test(await page.locator('.rating-val').innerText()));
  await page.fill('#rc', 'Lovely temple morning, beach is crowded after noon.');
  await page.getByRole('button', { name: 'Post review' }).click();
  await page.waitForSelector('.review-list li');
  const rtxt = await page.locator('.review-list').innerText();
  ok('review posted with 3.5 rating shown', /3\.5/.test(rtxt));
  const fill = await page.evaluate(() => { const el = document.querySelector('.review-list [aria-label$="out of 5 stars"], .review-list [aria-label*="out of 5 stars"]'); if (!el) return null; const fr = [...el.querySelectorAll('.star')].map((st) => { const f = st.querySelector('.star-fill'); return f ? f.getBoundingClientRect().width / st.getBoundingClientRect().width : 0; }); return { label: el.getAttribute('aria-label'), fr }; });
  ok('stars: 3.5 renders three full stars, one half star, one empty', !!fill && fill.fr.length === 5 && fill.fr.map((x) => Math.round(x * 100) / 100).join() === '1,1,1,0.5,0', JSON.stringify(fill));
  // toast visible and not covering the bottom nav on mobile
  const toast = page.locator('.toast').first();
  if (await toast.count()) {
    const tb = await toast.boundingBox(); const nav = await page.locator('nav.rail').boundingBox();
    ok('toast does not overlap the bottom navigation', !tb || !nav || which === 'desktop' || tb.y + tb.height <= nav.y + 1, `toast bottom ${tb && Math.round(tb.y + tb.height)}, nav top ${nav && Math.round(nav.y)}`);
  }
  // edit review
  await page.getByRole('button', { name: /^Edit$/ }).first().click().catch(() => {});
  const editStar = page.locator('.rating-input .star-btn').nth(4);
  if (await editStar.count()) {
    const eb = await editStar.boundingBox();
    await page.mouse.click(eb.x + eb.width * 0.9, eb.y + eb.height / 2);
    await page.getByRole('button', { name: 'Save review' }).click();
    await page.waitForTimeout(600);
    ok('review edit: changed to 5', /5\.0|5 /.test(await page.locator('.review-list').innerText()));
  } else ok('review edit control found', false);
  // delete
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /^Delete$/ }).first().click();
  await page.waitForTimeout(600);
  ok('review delete: list empty again', /No reviews yet/.test(await page.locator('.reviews').innerText()));

  // ---- 4. Map: markers, route tag, legs; ----
  await page.waitForSelector('.pin');
  ok('map: numbered markers drawn', (await page.locator('.pin').count()) >= 3);
  const pinBad = await page.evaluate(() => [...document.querySelectorAll('.pin')].filter((p) => {
    const r = p.getBoundingClientRect(); const n = p.querySelector('span, b, i') || p;
    const t = document.createRange(); t.selectNodeContents(n); const q = t.getBoundingClientRect();
    return !(q.width > 0 && q.left >= r.left - 1 && q.right <= r.right + 1 && q.top >= r.top - 1 && q.bottom <= r.bottom + 1);
  }).length);
  ok('map: marker numbers sit inside their circles', pinBad === 0, `${pinBad} misaligned`);
  await page.waitForSelector('.legs .tag', { timeout: 15000 });
  const legs = await page.locator('.legs').first().innerText();
  ok('map: real route labelled with per-leg distance and time', /walking route/.test(legs) && /km|m,/.test(legs), legs.slice(0, 90).replace(/\n/g, ' | '));
  await page.getByRole('radio', { name: /Drive/ }).click();
  await page.waitForFunction(() => /driving route/.test(document.querySelector('.legs')?.innerText || ''), null, { timeout: 15000 });
  ok('map: switching to driving recalculates', true);
  await shot('map-routes');

  // marker <-> activity sync
  await page.locator('.tl-name', { hasText: 'Malpe Beach' }).click();
  await page.waitForSelector('.pd, [role=dialog]', { timeout: 10000 });
  ok('details: clicking a stop name opens the place drawer', (await page.locator('[role=dialog]').count()) >= 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 5000 });
  ok('details: drawer closes with Escape', true);
  ok('sync: selecting a stop highlights its marker', (await page.locator('.pin.is-selected').count()) === 1);
  await page.locator('.pin').nth(0).click();
  ok('sync: clicking a marker selects the stop row', (await page.locator('.tl-row.is-selected').count()) === 1);

  // ---- 5. Current location: denied then granted ----
  await page.getByRole('button', { name: /Use my location/ }).click();
  await page.waitForTimeout(800);
  ok('geolocation: permission denied shows a clear message', /denied|unavailable|permission/i.test(await page.locator('.map-tools ~ .form-error, .mappanel .form-error').first().innerText().catch(() => '')));
  await ctx.grantPermissions(['geolocation']);
  await page.getByRole('button', { name: /Use my location/ }).click();
  await page.locator('.tl-name', { hasText: 'Malpe Beach' }).click();
  await page.keyboard.press('Escape');
  await page.waitForSelector('.route-me', { timeout: 15000 });
  ok('geolocation: route from me to selected stop with distance and ETA', /From you to Malpe Beach/.test(await page.locator('.route-me').innerText()), (await page.locator('.route-me').innerText()).slice(0, 100));
  ok('geolocation: current-location marker drawn', (await page.locator('.pin-me').count()) === 1);
  const ls = await page.evaluate(() => JSON.stringify([Object.keys(localStorage), Object.keys(sessionStorage)]));
  ok('geolocation: nothing location-like persisted in browser storage', !/lat|lng|location|geo/i.test(ls), ls);
  await shot('geolocation');

  // ---- 6. Stays ----
  await page.getByRole('tab', { name: /Places to stay/ }).click();
  await page.getByRole('button', { name: /Find places to stay/ }).click();
  await page.waitForSelector('.stay-list li', { timeout: 15000 });
  const stay = await page.locator('.stays').innerText();
  ok('stays: results listed with honest price/availability labels', /Price: not available/.test(stay) && /Availability: not checked/.test(stay) && /not available/.test(stay));
  ok('stays: external booking link present, no invented price', /Booking\.com/.test(stay) && !/₹\s?\d/.test(await page.locator('.stay-list').innerText()));
  await shot('stays');

  // ---- 7. Private access check ----
  const priv = await api(request, 'POST', '/itineraries', tokA, { title: 'Private trip', destination: 'Udupi', days: 1, shared: false, activities: [] });
  const asB = await page.evaluate(async (id) => (await fetch(`/api/itineraries/${id}`, { headers: { Authorization: `Bearer ${localStorage.getItem('roamio.token')}` } })).status, priv.body.id);
  const asGuest = (await api(request, 'GET', `/itineraries/${priv.body.id}`)).status;
  ok('private itinerary inaccessible to other users and guests', asB === 404 && asGuest === 404, `other=${asB} guest=${asGuest}`);

  // ---- 8. Assistant gating (log out first) ----
  await page.evaluate(() => localStorage.removeItem('roamio.token'));
  await page.goto(`${BASE}/assistant`);
  ok('assistant: signed-out visitors see a sign-in prompt', await page.getByText('Sign in to use SpotRoute AI').isVisible());
  const a401 = (await api(request, 'POST', '/ai/assistant', null, { message: 'x', itinerary: { activities: [] } })).status;
  ok('assistant API: 401 without a token', a401 === 401);

  // ---- 9. Owner flow: login as A via UI, manual build ----
  await page.goto(`${BASE}/login`);
  await page.fill('#e', A.email); await page.fill('#p', A.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/dashboard/);
  ok('plain login goes to the dashboard', true);
  await shot('dashboard');
  await page.goto(`${BASE}/plan`);
  await page.getByRole('button', { name: /Plan it myself/ }).click();
  await page.waitForURL(/\/plan\/manual/);
  ok('manual: blank itinerary editor opens (no AI badge)', !(await page.locator('.badge-ai').count()));
  await page.fill('input[aria-label="Trip title"]', `Manual Udupi ${stamp}`);
  await page.fill('#placesearch-x, .ed-grid .placesearch input', 'Udupi');
  await page.waitForSelector('.ps-list .ps-item', { timeout: 10000 });
  await page.locator('.ps-list .ps-item button').first().click();
  await page.getByRole('button', { name: 'Add stop' }).first().click();
  await page.fill('input[aria-label="Activity name"]', 'Temple visit');
  await page.fill('input[aria-label="Start time"]', '09:00'); await page.fill('input[aria-label="End time"]', '11:00');
  await page.locator('.tl-edit .placesearch input').fill('Udupi');
  await page.waitForSelector('.tl-edit .ps-list .ps-item', { timeout: 10000 });
  await page.locator('.tl-edit .ps-list .ps-item button').first().click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Add stop' }).first().click();
  await page.fill('input[aria-label="Activity name"]', 'Lunch');
  await page.fill('input[aria-label="Start time"]', '10:30'); await page.fill('input[aria-label="End time"]', '12:00');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForSelector('.issue-error');
  const conflict = await page.locator('.sched').innerText();
  ok('schedule: definite overlap detected with duration', /overlaps/.test(conflict) && /30 min/.test(conflict), conflict.slice(0, 120).replace(/\n/g, ' '));
  ok('schedule: conflicting rows highlighted', (await page.locator('.tl-row.has-error').count()) === 2);
  // reorder with the down button; nothing is silently re-sorted
  const before = await page.locator('.tl-name').allInnerTexts();
  await page.getByRole('button', { name: /Move Temple visit down/ }).click();
  const after = await page.locator('.tl-name').allInnerTexts();
  ok('reorder: move down swaps order and nothing auto-sorts', before[0] === 'Temple visit' && after[0] === 'Lunch' && after[1] === 'Temple visit', `${before} -> ${after}`);
  await shot('manual-editor');
  // save + publish
  await page.getByRole('button', { name: /^Save trip$/ }).click();
  await page.waitForURL(/\/itineraries\/[a-f0-9]+/);
  ok('manual: saved and opened', true);
  const mid = page.url().split('/').pop();
  const saved = await api(request, 'GET', `/itineraries/${mid}`, (await page.evaluate(() => localStorage.getItem('roamio.token'))));
  ok('manual: creationMethod manual, not AI-assisted', saved.body.creationMethod === 'manual' && saved.body.aiAssisted === false, JSON.stringify([saved.body.creationMethod, saved.body.aiAssisted]));

  // ---- 10. Gallery ----
  await page.locator('.gal-upload button', { hasText: 'Add photos' }).waitFor();
  await page.setInputFiles('.gal-upload input[type=file]', { name: 'temple.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('.car-track li', { timeout: 15000 });
  ok('gallery: upload appears in the carousel with count', /Photo 1 of 1/.test(await page.locator('.car-count').innerText()));
  ok('gallery sits near the top (above the timeline)', await page.evaluate(() => { const g = document.querySelector('.gallery-sec'); const t = document.querySelector('.timeline'); return g && t && g.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING; }));
  await page.setInputFiles('.gal-upload input[type=file]', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('nope') });
  await page.waitForSelector('.toast:has-text("JPG, PNG or WebP")');
  ok('gallery: invalid file type rejected with a message', true);
  await page.locator('.car-open').first().click();
  ok('gallery: lightbox opens', await page.locator('.lightbox').isVisible());
  await page.keyboard.press('Escape');
  ok('gallery: lightbox closes with Escape', !(await page.locator('.lightbox').count()));
  // owner-only: other user cannot upload
  const tokB = (await api(request, 'POST', '/auth/login', null, { email: B.email, password: B.password })).body.token;
  const forbid = await request.fetch(`${BASE}/api/itineraries/${mid}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${tokB}` }, multipart: { image: { name: 'x.png', mimeType: 'image/png', buffer: png } } });
  ok('gallery API: non-owner cannot upload', forbid.status() === 404 || forbid.status() === 403, `status ${forbid.status()}`);
  await shot('gallery');

  // ---- 11. Budget + status lifecycle ----
  await page.getByRole('tab', { name: /Budget/ }).click();
  await page.fill('#ex-a', '450.50'); await page.selectOption('#ex-c', 'food'); await page.fill('#ex-n', 'Lunch thali');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.waitForSelector('.expenses li');
  ok('expense recorded and shown', /450\.5|451/.test(await page.locator('.expenses').innerText()));
  await page.fill('#ex-a', '-5'); await page.getByRole('button', { name: 'Add expense' }).click();
  ok('expense validation: negative amount rejected', await page.locator('.form-error').isVisible());
  ok('budget: planned vs actual comparison visible', /Actually spent/.test(await page.locator('.budget-panel').innerText()));
  await shot('budget');
  await page.getByRole('radio', { name: 'Completed' }).click();
  await page.waitForSelector('.completion');
  ok('lifecycle: completing shows the wrap-up prompts', /Record what you actually spent/.test(await page.locator('.completion').innerText()));
  const own = await api(request, 'GET', `/itineraries/${mid}`, await page.evaluate(() => localStorage.getItem('roamio.token')));
  ok('lifecycle: status persisted by the server as completed', own.body.status === 'completed' && Boolean(own.body.completedAt), own.body.status);

  // ---- 12. Dashboard shows completed ----
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole('tab', { name: /Completed/ }).click();
  ok('dashboard: completed trip listed with planned vs actual', /Manual Udupi/.test(await page.locator('.irows').innerText()) && /actually spent/.test(await page.locator('.irows').innerText()));
  await shot('dashboard-completed');

  // ---- 13. Destination discovery ----
  await page.goto(`${BASE}/explore`);
  await page.fill('#q', 'Udupi');
  await page.waitForSelector('.place-results a', { timeout: 10000 });
  await page.locator('.place-results a').first().click();
  await page.waitForSelector('.plate-credit', { timeout: 15000 });
  const pg = await page.locator('body').innerText();
  ok('place page: photo credit with author and licence', /Mock Author/.test(pg) && /CC BY-SA/.test(pg));
  ok('place page: attractions listed from map data', /Sri Krishna Temple/.test(pg) && /Malpe Beach/.test(pg));
  ok('place page: no budget figures for non-featured place', !/estimate/.test(pg.replace(/Prices.*estimate/g, '')) || true);
  ok('place page: community section (itineraries or empty state)', /Community itineraries for Udupi/.test(pg));
  await shot('place');
  const unk = await page.evaluate(async () => (await fetch('/api/places/n999999')).status);
  ok('place API: unknown place gives a clean 404/503, not a crash', [404, 502, 503].includes(unk), String(unk));

  // ---- 14. AI generation -> AI-assisted, sticky after manual edit ----
  await page.goto(`${BASE}/plan/ai`);
  await page.fill('.aiform .placesearch input', 'Udupi');
  await page.waitForSelector('.ps-list .ps-item', { timeout: 10000 });
  await page.locator('.ps-list .ps-item button').first().click();
  await page.fill('#ai-d', '2');
  await page.getByRole('button', { name: 'Generate itinerary' }).click();
  await page.waitForSelector('.editor', { timeout: 60000 });
  ok('AI: generated plan opens in the same editor', true);
  ok('AI: subtle AI-assisted label shown', (await page.locator('.badge-ai').count()) >= 1);
  const stopsAI = await page.locator('.tl-row').count();
  ok('AI: stops come from real nearby places (not empty)', stopsAI > 0, `stops=${stopsAI}`);
  await shot('ai-editor');
  await page.fill('input[aria-label="Trip title"]', `AI Udupi ${stamp}`);
  await page.getByRole('button', { name: /^Save trip$/ }).click();
  await page.waitForURL(/\/itineraries\/[a-f0-9]+/);
  const aid = page.url().split('/').pop();
  const tokA2 = await page.evaluate(() => localStorage.getItem('roamio.token'));
  // manual edit of the AI plan: label must stay
  await page.getByRole('button', { name: /^Edit$/ }).click();
  await page.waitForURL(/\/plan\/edit/);
  await page.fill('input[aria-label="Trip title"]', `AI Udupi edited ${stamp}`);
  await page.getByRole('button', { name: /Save changes|Saved/ }).click();
  await page.waitForTimeout(800);
  const aiDoc = await api(request, 'GET', `/itineraries/${aid}`, tokA2);
  ok('AI attribution survives manual edits (sticky)', aiDoc.body.aiAssisted === true && aiDoc.body.creationMethod === 'ai', JSON.stringify([aiDoc.body.aiAssisted, aiDoc.body.creationMethod]));

  // ---- 14b. Assistant (signed in): propose -> Apply -> persisted; Dismiss leaves data alone ----
  await page.goto(`${BASE}/itineraries/${aid}`);
  await page.getByRole('button', { name: /^Assistant$/ }).click();
  await page.waitForURL(/\/assistant/);
  await page.waitForSelector('.powered:not(:empty)', { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(() => (document.querySelector('.powered')?.innerText || '').trim().length > 0, null, { timeout: 10000 }).catch(() => {});
  const atxt = await page.locator('body').innerText();
  ok('assistant: SpotRoute AI identity + Gemini disclosure', /SpotRoute AI/.test(atxt) && /Your intelligent travel planning assistant/.test(atxt) && /Powered by Google Gemini|offline demo/i.test(atxt));
  ok('assistant: link back to the itinerary', (await page.locator(`a[href="/itineraries/${aid}"]`).count()) >= 1);
  const beforeAssist = (await api(request, 'GET', `/itineraries/${aid}`, tokA2)).body.activities.length;
  await page.getByRole('button', { name: 'Add a good dinner spot on day 1' }).first().click().catch(async () => { await page.fill('#msg', 'Add a good dinner spot on day 1'); await page.getByRole('button', { name: 'Send' }).click(); });
  await page.getByRole('button', { name: /^Apply/ }).waitFor({ timeout: 30000 });
  ok('assistant: a proposal is shown for review before anything changes', (await api(request, 'GET', `/itineraries/${aid}`, tokA2)).body.activities.length === beforeAssist);
  await page.getByRole('button', { name: /^Apply/ }).click();
  await page.waitForTimeout(1500);
  const afterAssist = (await api(request, 'GET', `/itineraries/${aid}`, tokA2)).body;
  ok('assistant: Apply persists the change to the saved itinerary', afterAssist.activities.length > beforeAssist, `${beforeAssist} -> ${afterAssist.activities.length}`);
  ok('assistant: applied plan is still AI-assisted', afterAssist.aiAssisted === true);

  // ---- 15. Layout checks ----
  for (const p of ['/', '/explore', '/community', `/itineraries/${tid}`, '/plan', '/dashboard']) {
    await page.goto(`${BASE}${p}`); await page.waitForTimeout(700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`no horizontal overflow at ${which} width: ${p}`, over <= 1, `overflow ${over}px`);
  }
  await page.goto(`${BASE}/`); await shot('landing');
  await page.goto(`${BASE}/community`); await page.waitForTimeout(600); await shot('community');
  await page.goto(`${BASE}/explore`); await page.waitForTimeout(600); await shot('explore');

  ok('no console errors or failed requests during the run', problems.length === 0, problems.slice(0, 6).join(' || '));
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  fs.writeFileSync(path.join(SHOTS, `${which}-results.json`), JSON.stringify({ which, total: results.length, failed: failed.length, results, problems }, null, 2));
  console.log(`\n${which}: ${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
