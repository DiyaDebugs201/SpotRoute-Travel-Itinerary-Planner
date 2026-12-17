// Authentication, verification, reset, Google (mocked verifier), MFA codes and anonymous-access tests.
// Runs the REAL app in-process against a REAL MongoDB-compatible database (a throw-away one), with the DEV mailer (no email is sent) and a
// STUBBED Google verifier. So: server logic and database behaviour are exercised for real; Google's servers and an SMTP provider are not.
//   MONGO_URI=mongodb://127.0.0.1:27017/spotroute_authtest npm run test:auth
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret-test-secret-test';
process.env.MAIL_PROVIDER = 'dev';
process.env.NODE_ENV = 'test';
process.env.TRUST_PROXY = '1';
process.env.LOGIN_MAX_FAILURES = '4';
process.env.LLM_PROVIDER = 'demo';
delete process.env.REQUIRE_VERIFIED_EMAIL;
delete process.env.GOOGLE_CLIENT_ID;
const URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/spotroute_authtest';
if (/\/(roamio|spotroute)(\?|$)/.test(URI)) throw new Error('Refusing to run auth tests against a database that looks like real data. Use a *_authtest database.');

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { outbox } = await import('../services/mailer.js');
const { setGoogleVerifierForTests } = await import('../services/google.js');
const { _loginFailsForTests } = await import('../controllers/authController.js');

let server, base, ipn = 10;
before(async () => {
  await mongoose.connect(URI, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; r(); }); });
});
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const run = Date.now().toString(36);
// Every call gets its own pretend client IP (TRUST_PROXY=1) so IP rate limits do not couple unrelated tests.
const call = async (path, { method = 'GET', body, token, ip, ua } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'X-Forwarded-For': ip || `10.1.${Math.floor(ipn / 250)}.${ipn++ % 250}`, ...(ua ? { 'User-Agent': ua } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
};
const mails = (to, subject) => outbox.filter((m) => m.to === to && (!subject || m.subject.includes(subject)));
const linkToken = (m) => decodeURIComponent(/token=([^\s"&]+)/.exec(m.text)[1]);
const mk = async (tag, pw = 'correct-horse-1') => {
  const email = `${tag}.${run}@example.com`;
  const r = await call('/auth/signup', { method: 'POST', body: { name: tag, email, password: pw } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { email, pw, token: r.body.token, id: r.body.user.id };
};
const verify = async (u) => { const t = linkToken(mails(u.email, 'Verify').at(-1)); return call('/auth/verify-email', { method: 'POST', body: { token: t } }); };

test('config reports what is available without leaking secrets', async () => {
  const r = await call('/auth/config');
  assert.equal(r.status, 200); assert.equal(r.body.google, false); assert.equal(r.body.email, true); assert.equal(r.body.requireVerifiedEmail, true);
  assert.equal(JSON.stringify(r.body).includes('SECRET'), false);
});

test('signup: validation, success, no password in responses, duplicates (any case)', async () => {
  const u = await mk('asha');
  const me = await call('/auth/me', { token: u.token });
  assert.equal(me.body.user.email, u.email); assert.equal(me.body.user.emailVerified, false);
  assert.equal(JSON.stringify(me.body).includes('password"'), false); assert.equal(JSON.stringify(me.body).includes('$2'), false);
  assert.equal(mails(u.email, 'Verify').length, 1);
  assert.equal((await call('/auth/signup', { method: 'POST', body: { name: 'x', email: u.email.toUpperCase(), password: 'correct-horse-1' } })).status, 409);
  for (const bad of [{ name: '', email: 'a@b.co', password: 'correct-horse-1' }, { name: 'x', email: 'nope', password: 'correct-horse-1' }, { name: 'x', email: 'b@b.co', password: 'short' }, { name: 'x', email: 'b@b.co', password: 'password123' }, { name: 'x', email: 'b@b.co', password: 'a'.repeat(200) }, { name: 'x', email: { $gt: '' }, password: 'correct-horse-1' }]) {
    assert.equal((await call('/auth/signup', { method: 'POST', body: bad })).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  const raw = await User.findOne({ email: u.email }).select('+password');
  assert.ok(raw.password.startsWith('$2'), 'stored as a bcrypt hash');
});

test('login: success, wrong password and unknown email look identical, NoSQL operators are inert', async () => {
  const u = await mk('login1');
  const ok = await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } });
  assert.equal(ok.status, 200); assert.ok(ok.body.token);
  const wrong = await call('/auth/login', { method: 'POST', body: { email: u.email, password: 'nope-nope-1' } });
  const ghost = await call('/auth/login', { method: 'POST', body: { email: `ghost.${run}@example.com`, password: 'nope-nope-1' } });
  assert.equal(wrong.status, 401); assert.equal(ghost.status, 401); assert.deepEqual(wrong.body, ghost.body);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: { $ne: null }, password: { $ne: null } } })).status, 401);
});

test('login: per-account lockout after repeated failures, even from different IPs, and success clears it', async () => {
  const u = await mk('lock1');
  _loginFailsForTests.reset();
  for (let i = 0; i < 4; i++) assert.equal((await call('/auth/login', { method: 'POST', body: { email: u.email, password: 'bad-bad-bad1' } })).status, 401);
  const blocked = await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } });
  assert.equal(blocked.status, 429); assert.ok(blocked.headers.get('retry-after'));
  const ghost = `nobody.${run}@example.com`;
  for (let i = 0; i < 4; i++) await call('/auth/login', { method: 'POST', body: { email: ghost, password: 'bad-bad-bad1' } });
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: ghost, password: 'bad-bad-bad1' } })).status, 429, 'unknown emails lock the same way (no enumeration)');
  _loginFailsForTests.reset();
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } })).status, 200);
});

test('invalid, tampered, wrong-secret and expired tokens are rejected; challenge tokens are not sessions', async () => {
  const u = await mk('tok1');
  assert.equal((await call('/auth/me', { token: 'garbage' })).status, 401);
  assert.equal((await call('/auth/me', { token: jwt.sign({ id: u.id, tv: 0 }, 'another-secret-another-secret') })).status, 401);
  assert.equal((await call('/auth/me', { token: jwt.sign({ id: u.id, tv: 0 }, process.env.JWT_SECRET, { expiresIn: -5 }) })).status, 401);
  assert.equal((await call('/auth/me', { token: jwt.sign({ id: u.id, purpose: 'mfa' }, process.env.JWT_SECRET) })).status, 401);
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ id: u.id })).toString('base64url') + '.';
  assert.equal((await call('/auth/me', { token: none })).status, 401, 'alg=none');
  assert.equal((await call('/auth/me', { token: u.token })).status, 200, 'access still works with a valid token (survives a page refresh)');
});

test('email verification: required for AI, publish and reviews; single-use, expiring links', async () => {
  const u = await mk('ver1');
  const gen = await call('/ai/generate', { method: 'POST', token: u.token, body: { destination: 'Goa', days: 2 } });
  assert.equal(gen.status, 403); assert.equal(gen.body.code, 'email_not_verified');
  for (const [p, b] of [['/ai/assistant', { message: 'x', itinerary: { destination: 'Goa', days: 1, activities: [] } }], ['/ai/regenerate-day', { itinerary: { destination: 'Goa', days: 1, activities: [] }, day: 1 }], ['/ai/review-insights', { reviews: [] }], ['/reviews', { itineraryId: '64b000000000000000000000', rating: 5 }]]) {
    assert.equal((await call(p, { method: 'POST', token: u.token, body: b })).status, 403, p);
  }
  // Manual trips still work unverified; publishing does not.
  const own = await call('/itineraries', { method: 'POST', token: u.token, body: { title: 'T', destination: 'Goa', days: 1, activities: [] } });
  assert.equal(own.status, 201);
  assert.equal((await call('/itineraries', { method: 'POST', token: u.token, body: { title: 'P', destination: 'Goa', days: 1, activities: [], shared: true } })).status, 403);
  assert.equal((await call(`/itineraries/${own.body.id}/share`, { method: 'PATCH', token: u.token, body: { shared: true } })).status, 403);
  assert.equal((await call(`/itineraries/${own.body.id}/share`, { method: 'PATCH', token: u.token, body: { shared: false } })).status, 200, 'unpublishing is always allowed');

  assert.equal((await call('/auth/verify-email', { method: 'POST', body: { token: 'not-a-token' } })).status, 400);
  assert.equal((await call('/auth/verify-email', { method: 'POST', body: {} })).status, 400);
  const t = linkToken(mails(u.email, 'Verify').at(-1));
  const raw = await User.findOne({ email: u.email }).select('+verifyHash');
  assert.notEqual(raw.verifyHash, t, 'only a hash is stored');
  const ok = await call('/auth/verify-email', { method: 'POST', body: { token: t } });
  assert.equal(ok.status, 200); assert.equal(ok.body.user.emailVerified, true);
  assert.equal((await call('/auth/verify-email', { method: 'POST', body: { token: t } })).status, 400, 'a link cannot be reused');
  assert.equal((await call('/ai/generate', { method: 'POST', token: u.token, body: { destination: 'Goa', days: 2 } })).status, 200);
  assert.equal((await call(`/itineraries/${own.body.id}/share`, { method: 'PATCH', token: u.token, body: { shared: true } })).status, 200);
  assert.equal((await call('/auth/me', { token: u.token })).body.user.emailVerified, true, 'verified status is visible to the account');

  const u2 = await mk('ver2');
  const t2 = linkToken(mails(u2.email, 'Verify').at(-1));
  await User.updateOne({ email: u2.email }, { verifyExpires: new Date(Date.now() - 1000) });
  assert.equal((await call('/auth/verify-email', { method: 'POST', body: { token: t2 } })).status, 400, 'an expired link is refused');
});

test('resend verification: rate limited, and nothing to resend once verified', async () => {
  const u = await mk('rsd1');
  assert.equal((await call('/auth/resend-verification', { method: 'POST', token: u.token })).status, 429, 'just sent at signup');
  await User.updateOne({ email: u.email }, { verifySentAt: new Date(Date.now() - 120_000) });
  const again = await call('/auth/resend-verification', { method: 'POST', token: u.token });
  assert.equal(again.status, 200); assert.equal(mails(u.email, 'Verify').length, 2);
  assert.notEqual(linkToken(mails(u.email, 'Verify')[0]), linkToken(mails(u.email, 'Verify')[1]));
  assert.equal((await call('/auth/verify-email', { method: 'POST', body: { token: linkToken(mails(u.email, 'Verify')[0]) } })).status, 400, 'the older link stops working');
  assert.equal((await call('/auth/resend-verification', { method: 'POST' })).status, 401);
});

test('forgot password: identical answer for any email, one-time expiring link, old sessions end', async () => {
  const u = await mk('fgt1'); await verify(u);
  const known = await call('/auth/forgot-password', { method: 'POST', body: { email: u.email } });
  const unknown = await call('/auth/forgot-password', { method: 'POST', body: { email: `who.${run}@example.com` } });
  const junk = await call('/auth/forgot-password', { method: 'POST', body: { email: 'not an email' } });
  assert.equal(known.status, 200); assert.deepEqual(known.body, unknown.body); assert.deepEqual(known.body, junk.body);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(mails(u.email, 'Reset').length, 1); assert.equal(mails(`who.${run}@example.com`).length, 0);
  const t = linkToken(mails(u.email, 'Reset')[0]);
  assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: t, password: 'short' } })).status, 400, 'weak password refused and the link is NOT used up');
  assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: 'bogus', password: 'brand-new-pass-1' } })).status, 400);
  const ok = await call('/auth/reset-password', { method: 'POST', body: { token: t, password: 'brand-new-pass-1' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: t, password: 'another-pass-22' } })).status, 400, 'reset link is single use');
  assert.equal((await call('/auth/me', { token: u.token })).status, 401, 'sessions from before the reset are signed out');
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } })).status, 401);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: u.email, password: 'brand-new-pass-1' } })).status, 200);
  assert.equal(mails(u.email, 'password was changed').length, 1, 'the owner is told');
  // expiry
  await call('/auth/forgot-password', { method: 'POST', body: { email: u.email } });
  await User.updateOne({ email: u.email }, { resetSentAt: new Date(Date.now() - 120_000) });
  await call('/auth/forgot-password', { method: 'POST', body: { email: u.email } }); await new Promise((r) => setTimeout(r, 100));
  const t2 = linkToken(mails(u.email, 'Reset').at(-1));
  await User.updateOne({ email: u.email }, { resetExpires: new Date(Date.now() - 1000) });
  assert.equal((await call('/auth/reset-password', { method: 'POST', body: { token: t2, password: 'brand-new-pass-3' } })).status, 400, 'expired');
});

test('forgot password is rate limited per client', async () => {
  const ip = '10.9.9.9'; let last;
  for (let i = 0; i < 12; i++) last = await call('/auth/forgot-password', { method: 'POST', body: { email: `rl${i}.${run}@example.com` }, ip });
  assert.equal(last.status, 429);
});

test('change password needs the current password, signs out other sessions', async () => {
  const u = await mk('chg1');
  assert.equal((await call('/auth/change-password', { method: 'POST', token: u.token, body: { currentPassword: 'wrong-wrong-1', newPassword: 'fresh-pass-1234' } })).status, 403);
  assert.equal((await call('/auth/change-password', { method: 'POST', token: u.token, body: { currentPassword: u.pw, newPassword: 'short' } })).status, 400);
  assert.equal((await call('/auth/change-password', { method: 'POST' })).status, 401);
  const ok = await call('/auth/change-password', { method: 'POST', token: u.token, body: { currentPassword: u.pw, newPassword: 'fresh-pass-1234' } });
  assert.equal(ok.status, 200);
  assert.equal((await call('/auth/me', { token: u.token })).status, 401, 'old token retired');
  assert.equal((await call('/auth/me', { token: ok.body.token })).status, 200, 'the new token for this session works');
});

const G = (over = {}) => ({ sub: `g-${run}-1`, email: `gus.${run}@example.com`, emailVerified: true, name: 'Gus', ...over });
test('Google: new account, repeat sign-in, rejected tokens, unverified Google email', async () => {
  setGoogleVerifierForTests(async (cred) => { if (cred === 'good') return G(); if (cred === 'unverified') return G({ sub: 'g-x', email: `un.${run}@example.com`, emailVerified: false }); throw new Error('bad token'); });
  assert.equal((await call('/auth/google', { method: 'POST', body: {} })).status, 400);
  assert.equal((await call('/auth/google', { method: 'POST', body: { credential: 'forged' } })).status, 401);
  assert.equal((await call('/auth/google', { method: 'POST', body: { credential: 'unverified' } })).status, 401);
  assert.equal(await User.countDocuments({ email: `un.${run}@example.com` }), 0);
  const a = await call('/auth/google', { method: 'POST', body: { credential: 'good', emailVerified: true, email: 'attacker@example.com' } });
  assert.equal(a.status, 200); assert.equal(a.body.user.email, G().email, 'identity comes from the verified token, not the request body');
  assert.equal(a.body.user.emailVerified, true); assert.equal(a.body.user.hasPassword, false);
  assert.equal((await call('/ai/generate', { method: 'POST', token: a.body.token, body: { destination: 'Goa', days: 2 } })).status, 200, 'Google accounts count as verified');
  const b = await call('/auth/google', { method: 'POST', body: { credential: 'good' } });
  assert.equal(b.body.user.id, a.body.user.id); assert.equal(await User.countDocuments({ email: G().email }), 1, 'no duplicate account');
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: G().email, password: 'anything-at-all1' } })).status, 401, 'a Google-only account has no password to guess');
  assert.equal(mails(G().email, 'Verify').length, 0, 'no verification email for Google accounts');
});

test('Google linking: an existing verified password account is linked, not duplicated', async () => {
  const u = await mk('lnk1'); await verify(u);
  setGoogleVerifierForTests(async () => G({ sub: `g-${run}-link`, email: u.email }));
  const r = await call('/auth/google', { method: 'POST', body: { credential: 'x' } });
  assert.equal(r.status, 200); assert.equal(r.body.user.id, u.id); assert.equal(r.body.user.googleLinked, true); assert.equal(r.body.user.hasPassword, true);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } })).status, 200, 'the password still works');
});

test('Google linking: pre-registered UNVERIFIED account loses its password and sessions (pre-hijack defence)', async () => {
  const squat = await mk('squat1', 'squatter-pass-1'); // someone registered this address first, never proved they own it
  setGoogleVerifierForTests(async () => G({ sub: `g-${run}-real`, email: squat.email }));
  const r = await call('/auth/google', { method: 'POST', body: { credential: 'x' } });
  assert.equal(r.status, 200); assert.equal(r.body.user.hasPassword, false);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: squat.email, password: squat.pw } })).status, 401, 'the squatter password is gone');
  assert.equal((await call('/auth/me', { token: squat.token })).status, 401, 'the squatter session is gone');
});

test('Google is refused with 503 when the server has no client id and no verifier', async () => {
  setGoogleVerifierForTests(null);
  const r = await call('/auth/google', { method: 'POST', body: { credential: 'anything' } });
  assert.equal(r.status, 503);
});

test('email sign-in codes (optional MFA): enable, challenge, wrong codes lock, single use, expiry', async () => {
  const u = await mk('mfa1'); await verify(u);
  assert.equal((await call('/auth/mfa', { method: 'POST', token: u.token, body: { enable: true, password: 'wrong-wrong-1' } })).status, 403);
  assert.equal((await call('/auth/mfa', { method: 'POST', token: u.token, body: { enable: true, password: u.pw } })).body.user.mfaEnabled, true);
  const step1 = await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } });
  assert.equal(step1.status, 200); assert.equal(step1.body.mfaRequired, true); assert.equal(step1.body.token, undefined, 'no session before the code');
  assert.equal((await call('/auth/me', { token: step1.body.challenge })).status, 401);
  const code = /\b(\d{6})\b/.exec(mails(u.email, 'sign-in code').at(-1).text)[1];
  const wrong = code === '000000' ? '000001' : '000000';
  assert.equal((await call('/auth/login/verify-code', { method: 'POST', body: { challenge: step1.body.challenge, code: wrong } })).status, 401);
  const ok = await call('/auth/login/verify-code', { method: 'POST', body: { challenge: step1.body.challenge, code } });
  assert.equal(ok.status, 200); assert.ok(ok.body.token);
  assert.equal((await call('/auth/login/verify-code', { method: 'POST', body: { challenge: step1.body.challenge, code } })).status, 401, 'a code works once');
  assert.equal((await call('/auth/login/verify-code', { method: 'POST', body: { challenge: 'forged', code } })).status, 401);
  // attempt limit: 5 wrong guesses burn the code, even the right one then fails
  await User.updateOne({ email: u.email }, { otpSentAt: new Date(Date.now() - 60_000) });
  const s2 = await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } });
  const code2 = /\b(\d{6})\b/.exec(mails(u.email, 'sign-in code').at(-1).text)[1];
  const bad = code2 === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) await call('/auth/login/verify-code', { method: 'POST', body: { challenge: s2.body.challenge, code: bad } });
  assert.equal((await call('/auth/login/verify-code', { method: 'POST', body: { challenge: s2.body.challenge, code: code2 } })).status, 401, 'locked after 5 wrong tries');
  // expiry
  await User.updateOne({ email: u.email }, { otpSentAt: new Date(Date.now() - 60_000) });
  const s3 = await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw } });
  const code3 = /\b(\d{6})\b/.exec(mails(u.email, 'sign-in code').at(-1).text)[1];
  await User.updateOne({ email: u.email }, { otpExpires: new Date(Date.now() - 1000) });
  assert.equal((await call('/auth/login/verify-code', { method: 'POST', body: { challenge: s3.body.challenge, code: code3 } })).status, 401, 'expired code');
  assert.equal((await call('/auth/login/resend-code', { method: 'POST', body: { challenge: 'junk' } })).status, 200, 'resend answers the same for junk');
});

test('a sign-in from a new device sends an alert; the first one and repeats do not', async () => {
  const u = await mk('dev1', 'device-pass-12'); await verify(u);
  // The device used at signup is recorded silently. Browser-A is a different device, so it alerts once; repeating it must not alert again.
  await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw }, ip: '10.2.2.2', ua: 'Browser-A' });
  await new Promise((r) => setTimeout(r, 50));
  const before = mails(u.email, 'New sign-in').length;
  assert.equal(before, 1, 'a device different from the signup one alerts once');
  await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw }, ip: '10.2.2.2', ua: 'Browser-A' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(mails(u.email, 'New sign-in').length, before, 'same device again: no alert');
  await call('/auth/login', { method: 'POST', body: { email: u.email, password: u.pw }, ip: '10.7.7.7', ua: 'Browser-B' });
  await new Promise((r) => setTimeout(r, 100));
  const alerts = mails(u.email, 'New sign-in');
  assert.equal(alerts.length, before + 1, 'new device: one alert');
  assert.equal(/10\.7\.7\.7/.test(alerts.at(-1).text), false, 'the alert shows a masked network, not the full address');
  const rec = await User.findOne({ email: u.email }).select('+knownDevices');
  assert.ok(rec.knownDevices.every((d) => /^[0-9a-f]{32}$/.test(d.h)), 'only keyed hashes are stored, never raw IP or user agent');
});

test('profile update cannot set verified, email, Google id, MFA or token version (mass assignment)', async () => {
  const u = await mk('mass1');
  const r = await call('/auth/me', { method: 'PATCH', token: u.token, body: { name: 'New Name', emailVerified: true, email: 'evil@example.com', googleId: 'x', mfaEnabled: true, tokenVersion: 99, password: 'x' } });
  assert.equal(r.status, 200); assert.equal(r.body.user.name, 'New Name');
  const rec = await User.findOne({ _id: u.id }).select('+password');
  assert.equal(rec.emailVerified, false); assert.equal(rec.email, u.email); assert.equal(rec.googleId, undefined); assert.equal(rec.mfaEnabled, false); assert.equal(rec.tokenVersion, 0);
  assert.ok(rec.password.startsWith('$2'));
});

test('anonymous requests cannot reach any protected endpoint (direct API calls, no UI)', async () => {
  const oid = '64b000000000000000000001';
  const routes = [
    ['POST', '/ai/generate', { destination: 'Goa', days: 2 }], ['POST', '/ai/regenerate-day', {}], ['POST', '/ai/assistant', {}], ['POST', '/ai/review-insights', {}],
    ['POST', '/itineraries', { destination: 'Goa', activities: [] }], ['GET', '/itineraries/mine'], ['GET', '/itineraries/saved'],
    ['PUT', `/itineraries/${oid}`, {}], ['DELETE', `/itineraries/${oid}`], ['PATCH', `/itineraries/${oid}/share`, { shared: true }], ['PATCH', `/itineraries/${oid}/status`, { status: 'completed' }],
    ['POST', `/itineraries/${oid}/like`], ['POST', `/itineraries/${oid}/save`], ['POST', `/itineraries/${oid}/photos`], ['PATCH', `/itineraries/${oid}/photos/${oid}`, {}], ['DELETE', `/itineraries/${oid}/photos/${oid}`],
    ['GET', `/itineraries/${oid}/budget`], ['GET', `/itineraries/${oid}/expenses`], ['POST', `/itineraries/${oid}/expenses`, {}], ['PUT', `/itineraries/${oid}/expenses/${oid}`, {}], ['DELETE', `/itineraries/${oid}/expenses/${oid}`],
    ['POST', '/uploads'], ['POST', '/reviews', {}], ['GET', '/reviews/mine'], ['PUT', `/reviews/${oid}`, {}], ['DELETE', `/reviews/${oid}`],
    ['GET', '/users/me/stats'], ['POST', '/route', {}], ['GET', '/stays?lat=1&lng=1'], ['GET', '/places/at?lat=1&lng=1'],
    ['GET', '/auth/me'], ['PATCH', '/auth/me', {}], ['POST', '/auth/resend-verification'], ['POST', '/auth/change-password', {}], ['POST', '/auth/mfa', {}],
  ];
  for (const [method, path, body] of routes) {
    const r = await call(path, { method, body });
    assert.equal(r.status, 401, `${method} ${path} should need an account, got ${r.status}`);
  }
});

test('public pages stay public and expose no private data', async () => {
  for (const p of ['/destinations', '/destinations/hampi', '/itineraries', '/ai/status', '/map/status', '/auth/config', '/health'.replace('/health', '/destinations?tag=beach')]) assert.equal((await call(p)).status, 200, p);
  const list = await call('/itineraries');
  const text = JSON.stringify(list.body);
  assert.equal(/"email"|"password"|verifyHash|resetHash|otpHash|knownDevices|tokenVersion|googleId/.test(text), false, 'no account fields in the public list');
});

test('dev outbox exists only for the dev mailer outside production; security headers present', async () => {
  assert.equal((await call('/dev/outbox')).status, 200);
  const h = await call('/auth/config');
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff'); assert.equal(h.headers.get('x-powered-by'), null); assert.ok(h.headers.get('content-security-policy')); assert.equal(h.headers.get('referrer-policy'), 'no-referrer');
  process.env.NODE_ENV = 'production';
  assert.equal((await call('/dev/outbox')).status, 404, 'never in production');
  const cfg = await call('/auth/config'); assert.equal(cfg.body.email, false, 'dev mail provider is refused in production');
  process.env.NODE_ENV = 'test';
});
