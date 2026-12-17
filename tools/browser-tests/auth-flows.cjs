// Browser test of the account flows in a real Chromium: login redirects, signup, verification banner and link, forgot/reset password, emailed sign-in code.
// Needs a stack started with MAIL_PROVIDER=dev (no real email is sent; the test reads the dev outbox). Google sign-in is NOT covered here (needs Google's servers).
// Usage: BASE=http://127.0.0.1:4174 node auth-flows.cjs [desktop|mobile]
const { chromium } = require('playwright');
const which = process.argv[2] || 'desktop';
const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const VP = which === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } };
const results = [];
const ok = (name, cond, extra = '') => { results.push(Boolean(cond)); console.log(`${cond ? 'PASS' : 'FAIL'} [${which}] ${name}${extra ? ' :: ' + extra : ''}`); };
const stamp = Date.now().toString(36) + which[0];
const email = `flow.${stamp}@example.com`;
const PW1 = 'first-pass-1234', PW2 = 'second-pass-5678';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(VP);
  const page = await ctx.newPage();
  await page.route(/tile\.openstreetmap|accounts\.google\.com/, (r) => r.abort());
  const outbox = async (subject) => (await (await ctx.request.fetch(`${BASE}/api/dev/outbox?to=${encodeURIComponent(email)}`)).json()).filter((m) => m.subject.includes(subject));
  const link = (m, key) => new URL(/https?:\/\/\S+/.exec(m.text)[0].replace(/^https?:\/\/[^/]+/, BASE)).pathname + new URL(/https?:\/\/\S+/.exec(m.text)[0]).search;

  // OpenStreetMap tiles are refused without a Referer, so the page must not use the no-referrer policy.
  await page.goto(`${BASE}/`);
  ok('referrer policy still lets map tile servers see the site address', (await page.locator('meta[name=referrer]').getAttribute('content')) === 'strict-origin-when-cross-origin');
  // protected page for a visitor
  await page.goto(`${BASE}/assistant`);
  await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
  await page.waitForURL(/\/login\?next=/);
  ok('visitor on /assistant gets a sign-in prompt that leads to login with the destination kept', decodeURIComponent(page.url()).includes('next=/assistant'));
  ok('login page says we will bring them back', await page.locator('[data-testid=return-note]').waitFor({ timeout: 5000 }).then(() => true, () => false), page.url());
  ok('login page has a forgot-password link', await page.getByRole('link', { name: /Forgot your password/ }).isVisible());
  ok('Google button is absent when the server has no Google client id', (await page.locator('[data-testid=google-button]').count()) === 0);

  // sign up -> back to /assistant
  await page.goto(`${BASE}/signup?next=${encodeURIComponent('/assistant')}`);
  await page.fill('#n', 'Flow Tester'); await page.fill('#e', email); await page.fill('#p', 'password123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForTimeout(600);
  ok('a common password is refused with a clear message', /too common/i.test(await page.locator('.form-error').textContent().catch(() => '')));
  await page.fill('#p', PW1); await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/assistant/);
  ok('after signup the person returns to the page they wanted', true);
  ok('unconfirmed-email banner is visible', await page.locator('[data-testid=verify-banner]').isVisible());
  ok('a confirmation email was queued (dev mailer)', (await outbox('Verify')).length === 1);

  // AI is blocked until verified (server side), with a clear message
  await page.goto(`${BASE}/plan/ai`);
  await page.getByLabel('Destination').first().fill('Goa');
  await page.getByRole('button', { name: /Generate itinerary/ }).click();
  await page.waitForSelector('.form-error');
  ok('unverified: AI generation is refused and the message says to confirm email', /confirm your email/i.test(await page.locator('.form-error').first().textContent()));

  // resend is rate limited
  await page.getByRole('button', { name: 'Resend link' }).click();
  await page.waitForTimeout(500);
  ok('resending immediately is refused politely', /moment ago|wait/i.test(await page.locator('[data-testid=verify-banner]').textContent()));

  // open the emailed link
  const vmail = (await outbox('Verify'))[0];
  const vlink = link(vmail);
  await page.goto(`${BASE}${vlink}`);
  await page.waitForSelector('[data-testid=verify-ok]');
  ok('confirmation link works', true);
  ok('the token is removed from the address bar', !/token=/.test(page.url()));
  await page.goto(`${BASE}${vlink}`);
  await page.waitForSelector('.form-error');
  ok('reusing the same link shows an error', /invalid|expired/i.test(await page.locator('.form-error').textContent()));
  await page.goto(`${BASE}/account`);
  await page.waitForSelector('[data-testid=account-security]');
  ok('banner is gone and the account shows "confirmed"', (await page.locator('[data-testid=verify-banner]').count()) === 0 && await page.locator('[data-testid=verified-badge]').isVisible());

  // AI works now
  await page.goto(`${BASE}/plan/ai`);
  await page.getByLabel('Destination').first().fill('Goa');
  await page.getByRole('button', { name: /Generate itinerary/ }).click();
  await page.waitForSelector('.savebar', { timeout: 30000 });
  ok('verified: AI generation reaches the editor', true);

  // forgot password
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/login`);
  await page.getByRole('link', { name: /Forgot your password/ }).click();
  await page.fill('#fe', `nobody.${stamp}@example.com`); await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.waitForSelector('[data-testid=forgot-done]');
  const unknownText = await page.locator('[data-testid=forgot-done]').textContent();
  await page.goto(`${BASE}/forgot-password`);
  await page.fill('#fe', email); await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.waitForSelector('[data-testid=forgot-done]');
  ok('forgot-password answer is identical for unknown and known emails', unknownText === await page.locator('[data-testid=forgot-done]').textContent());
  await page.waitForTimeout(400);
  const rmail = (await outbox('Reset'))[0];
  ok('a reset email went to the real account only', Boolean(rmail) && (await (await ctx.request.fetch(`${BASE}/api/dev/outbox?to=nobody.${stamp}@example.com`)).json()).length === 0);
  const rlink = link(rmail);
  await page.goto(`${BASE}${rlink}`);
  await page.fill('#rp', PW2); await page.fill('#rp2', 'different-pass-1');
  await page.getByRole('button', { name: 'Change password' }).click();
  ok('mismatched repeat is caught', /do not match/.test(await page.locator('.form-error').textContent()));
  await page.fill('#rp2', PW2); await page.getByRole('button', { name: 'Change password' }).click();
  await page.waitForSelector('[data-testid=reset-done]');
  ok('password reset succeeds', true);
  await page.goto(`${BASE}${rlink}`);
  await page.fill('#rp', 'third-pass-9999'); await page.fill('#rp2', 'third-pass-9999'); await page.getByRole('button', { name: 'Change password' }).click();
  await page.waitForSelector('.form-error');
  ok('the reset link cannot be used twice', /invalid|expired/i.test(await page.locator('.form-error').textContent()));

  await page.goto(`${BASE}/login`);
  await page.fill('#e', email); await page.fill('#p', PW1); await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForSelector('.form-error');
  ok('old password no longer works', /incorrect/i.test(await page.locator('.form-error').textContent()));
  await page.fill('#p', PW2); await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/dashboard/);
  ok('new password logs in', true);
  await page.goto(`${BASE}/account`);

  // optional emailed sign-in code
  await page.waitForSelector('[data-testid=account-security]');
  await page.fill('#mp', PW2); await page.getByRole('button', { name: 'Turn on codes' }).click();
  await page.waitForSelector('text=Sign-in codes are on');
  ok('sign-in codes can be turned on (needs the password)', true);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/login`);
  await page.fill('#e', email); await page.fill('#p', PW2); await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForSelector('#otp');
  ok('login asks for the emailed code and gives no session yet', (await page.evaluate(() => localStorage.getItem('roamio.token'))) === null);
  await page.fill('#otp', '000000'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('.form-error');
  ok('a wrong code is refused', /not valid|expired/i.test(await page.locator('.form-error').textContent()));
  const code = /\b(\d{6})\b/.exec((await outbox('sign-in code')).at(-1).text)[1];
  await page.fill('#otp', code); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL(/\/dashboard/);
  ok('the right code completes the login', true);
  const secret = JSON.stringify(await page.evaluate(() => ({ ...localStorage })));
  ok('only the session token is kept in browser storage (no passwords or codes)', !secret.includes(PW1) && !secret.includes(PW2) && !secret.includes(code));

  await browser.close();
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} passed [${which}]`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
