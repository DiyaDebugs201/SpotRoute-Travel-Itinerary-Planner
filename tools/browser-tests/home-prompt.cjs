// Browser test for the home-page "Where to? / What kind of trip?" box and the guest/login hand-off.
// Usage: BASE=http://127.0.0.1:4173 node home-prompt.cjs [desktop|mobile]. Needs the API + built frontend running (see README.md).
// Verification level: real Chromium against the running app. Provider calls (place search) hit the mock providers when offline.
const { chromium } = require('playwright');
const which = process.argv[2] || 'desktop';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const VP = which === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } };
const results = [];
const ok = (name, cond, extra = '') => { results.push(Boolean(cond)); console.log(`${cond ? 'PASS' : 'FAIL'} [${which}] ${name}${extra ? ' :: ' + extra : ''}`); };
const stamp = Date.now().toString(36);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(VP);
  const page = await ctx.newPage();
  const mutating = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url())) mutating.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.route(/tile\.openstreetmap/, (r) => r.abort());

  const submit = async (text) => {
    await page.goto(`${BASE}/`);
    if (text) await page.fill('#prompt', text);
    await page.getByRole('button', { name: /Plan my trip/ }).click();
  };
  const form = async () => ({
    dest: await page.getByLabel('Destination').first().inputValue(),
    days: await page.locator('#ai-d').inputValue(),
    on: await page.locator('.chips .chip[aria-pressed="true"]').allTextContents(),
    note: (await page.locator('[data-testid=parsed-note]').textContent().catch(() => '')) || '',
  });

  // empty input
  await submit('');
  ok('empty input: stays on home and shows a hint', new URL(page.url()).pathname === '/' && await page.locator('[data-testid=prompt-hint]').isVisible());
  await page.fill('#prompt', 'x');
  ok('hint clears when typing', !(await page.locator('[data-testid=prompt-hint]').count()));

  // the four examples from the brief
  await submit('4 days trip to Hampi with cycling');
  await page.waitForURL(/\/plan\/ai/);
  let f = await form();
  ok('Hampi sentence: destination, days, cycling prefilled', f.dest === 'Hampi' && f.days === '4' && f.on.includes('cycling'), JSON.stringify(f));
  ok('banner explains what was read and that nothing is generated yet', /From your sentence/.test(f.note) && /Nothing is generated/.test(f.note));
  ok('guest sees the sign-in note', await page.locator('[data-testid=guest-note]').isVisible());

  await submit('1 day trip to Kannur');
  f = await form();
  ok('Kannur sentence: destination Kannur, 1 day, no invented interests', f.dest === 'Kannur' && f.days === '1' && f.on.length === 0, JSON.stringify(f));
  await submit('A 3-day relaxed trip to Coorg');
  f = await form();
  ok('Coorg sentence: 3 days, slow pace selected', f.dest === 'Coorg' && f.days === '3' && (await page.locator('.seg button.on', { hasText: 'Slow' }).count()) === 1, JSON.stringify(f));
  await submit('Weekend trip to Mysuru with friends');
  f = await form();
  ok('Mysuru sentence: weekend read as 2 days, friends selected, assumption stated', f.dest === 'Mysuru' && f.days === '2' && (await page.locator('.seg button.on', { hasText: 'Friends' }).count()) === 1 && /weekend read as 2 days/.test(f.note), JSON.stringify(f));

  // unclear input: nothing invented
  await submit('something relaxing with friends');
  f = await form();
  ok('unclear sentence: destination left empty and reported as not found', f.dest === '' && /Not found: destination/.test(f.note), f.note.slice(0, 120));
  // missing days
  await submit('trip to Kannur');
  f = await form();
  ok('no days in sentence: banner says so (form shows the default only as a visible, editable value)', /Not found: days/.test(f.note) && /3 days until you change it/.test(f.note));

  // editable
  await submit('4 days trip to Hampi with cycling');
  await page.fill('#ai-d', '5');
  await page.locator('.chips .chip', { hasText: 'food' }).click();
  await page.getByLabel('Destination').first().fill('Hampi Ruins');
  f = await form();
  ok('prefilled fields stay editable', f.days === '5' && f.on.includes('food') && f.dest === 'Hampi Ruins', JSON.stringify(f));
  ok('the original sentence is kept in notes', /4 days trip to Hampi with cycling/.test(await page.locator('#ai-n').inputValue()));

  // guest presses Generate: redirected, nothing sent, form kept
  await page.getByLabel('Destination').first().fill('Hampi');
  mutating.length = 0;
  await page.getByRole('button', { name: /Generate itinerary/ }).click();
  await page.waitForURL(/\/login\?next=/);
  ok('guest Generate redirects to login with the planning page as destination', decodeURIComponent(page.url()).includes('next=/plan/ai'));
  ok('no generation or save request was sent by the guest', !mutating.some((m) => /ai\/generate|\/itineraries/.test(m)), mutating.join(','));

  // sign up via UI, come back, form restored
  await page.goto(`${BASE}/signup?next=${encodeURIComponent('/plan/ai')}`);
  await page.fill('#n', 'Prompt Tester'); await page.fill('#e', `prompt.${stamp}@example.com`); await page.fill('#p', 'correct-horse-9');
  await page.getByRole('button', { name: /Create account|Sign up/ }).click();
  await page.waitForURL(/\/plan\/ai/);
  f = await form();
  ok('after signup the guest returns to the form with their answers', f.dest === 'Hampi' && f.days === '5' && f.on.includes('food') && f.on.includes('cycling'), JSON.stringify(f));
  ok('no itinerary was generated or saved automatically', !(await page.locator('.editor, .savebar').count()));

  // duplicates: submitting the same sentence repeatedly creates no records
  const tok = await page.evaluate(() => localStorage.getItem('roamio.token'));
  const mine = await (await ctx.request.fetch(`${BASE}/api/itineraries/mine`, { headers: { Authorization: `Bearer ${tok}` } })).json();
  ok('no itinerary records exist yet for the new account', Array.isArray(mine) ? mine.length === 0 : (mine.items || []).length === 0, JSON.stringify(mine).slice(0, 80));

  await browser.close();
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} passed [${which}]`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
