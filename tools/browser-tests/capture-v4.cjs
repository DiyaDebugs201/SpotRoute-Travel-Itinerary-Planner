// Documentation screenshots for the v4 screens, captured from the running app (mock providers, dev mailer; map tiles blocked in the sandbox).
// Usage: BASE=http://127.0.0.1:4174 OUT=../../docs/screenshots node capture-v4.cjs
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const OUT = process.env.OUT || path.join(__dirname, '../../docs/screenshots');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.route(/tile\.openstreetmap|accounts\.google\.com/, (r) => r.abort());
  const shot = async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(OUT, `v4-${n}.png`) }); console.log('captured', n); };
  await page.goto(`${BASE}/`); await page.waitForTimeout(1500);
  await page.fill('#prompt', '4 days trip to Hampi with cycling'); await page.getByRole('button', { name: /Plan my trip/ }).click();
  await page.waitForURL(/plan\/ai/); await shot('prefilled-plan-form');
  await page.goto(`${BASE}/login`); await shot('login-with-forgot-link');
  await page.goto(`${BASE}/forgot-password`); await shot('forgot-password');
  const email = `shots.${Date.now().toString(36)}@example.com`;
  await page.goto(`${BASE}/signup`); await page.fill('#n', 'Screenshot Tester'); await page.fill('#e', email); await page.fill('#p', 'screenshot-pass-1');
  await page.getByRole('button', { name: 'Create account' }).click(); await page.waitForURL(/dashboard/); await shot('verify-banner-dashboard');
  const mail = (await (await ctx.request.fetch(`${BASE}/api/dev/outbox?to=${encodeURIComponent(email)}`)).json())[0];
  await page.goto(BASE + new URL(/https?:\/\/\S+/.exec(mail.text)[0]).pathname + new URL(/https?:\/\/\S+/.exec(mail.text)[0]).search);
  await page.waitForSelector('[data-testid=verify-ok]'); await shot('email-confirmed');
  await page.goto(`${BASE}/account`); await page.waitForSelector('[data-testid=account-security]');
  await page.locator('[data-testid=account-security]').scrollIntoViewIfNeeded(); await shot('account-security');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
