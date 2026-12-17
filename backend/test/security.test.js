// Security tests: cross-user access (IDOR), private itineraries, malformed input, uploads, CORS, headers, rate limits, data exposure.
// Real app in-process + real (throw-away) database, dev mailer. No outside services. Run: MONGO_URI=mongodb://127.0.0.1:27017/spotroute_sectest npm run test:security
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.JWT_SECRET = 'test-secret-test-secret-test';
process.env.NODE_ENV = 'test';
process.env.TRUST_PROXY = '1';
process.env.LLM_PROVIDER = 'demo';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.AI_RATE_LIMIT = '4';
delete process.env.MAIL_PROVIDER; delete process.env.REQUIRE_VERIFIED_EMAIL;
const URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/spotroute_sectest';
if (/\/(roamio|spotroute)(\?|$)/.test(URI)) throw new Error('Refusing to run against a database that looks like real data. Use a *_sectest database.');
const { default: app } = await import('../app.js');

let server, base, n = 10;
before(async () => { await mongoose.connect(URI, { serverSelectionTimeoutMS: 5000 }); await mongoose.connection.dropDatabase(); await new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; r(); }); }); });
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
const run = Date.now().toString(36);
const call = async (path, { method = 'GET', body, token, form, headers = {}, raw } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'X-Forwarded-For': `10.5.${Math.floor(n / 250)}.${n++ % 250}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await r.text(); let json = {}; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, body: json, text, headers: r.headers };
};
const user = async (tag) => { const r = await call('/auth/signup', { method: 'POST', body: { name: tag, email: `${tag}.${run}@example.com`, password: 'correct-horse-1' } }); return { token: r.body.token, id: r.body.user.id, email: `${tag}.${run}@example.com` }; };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64');
const photoForm = (buf, name, type) => { const f = new FormData(); f.set('image', new Blob([buf], { type }), name); return f; };
let A, B, priv, pub;

test('setup: two accounts, one private and one published itinerary with an expense', async () => {
  A = await user('alice'); B = await user('bob');
  const acts = [{ day: 1, time: '09:00', activity: 'Fort', category: 'culture', cost: 100, lat: 15.3, lng: 76.4, location: 'Hampi', notes: 'PRIVATE-NOTE-ALICE' }];
  priv = (await call('/itineraries', { method: 'POST', token: A.token, body: { title: 'Alice private', destination: 'Hampi', days: 1, activities: acts, shared: false } })).body;
  pub = (await call('/itineraries', { method: 'POST', token: A.token, body: { title: 'Alice public', destination: 'Goa', days: 1, activities: acts, shared: true } })).body;
  assert.ok(priv.id && pub.id);
  const ex = await call(`/itineraries/${priv.id}/expenses`, { method: 'POST', token: A.token, body: { amount: 120, category: 'food', date: new Date().toISOString().slice(0, 10), description: 'lunch' } });
  assert.equal(ex.status, 201, ex.text);
  priv.exp = ex.body.id;
});

test('IDOR: another user cannot read, change, delete, publish or annotate a private itinerary', async () => {
  const id = priv.id; const t = B.token;
  assert.equal((await call(`/itineraries/${id}`, { token: t })).status, 404, 'private itinerary looks like it does not exist');
  assert.equal((await call(`/itineraries/${id}`)).status, 404, 'anonymous too');
  assert.equal((await call(`/itineraries/${id}`, { method: 'PUT', token: t, body: { title: 'hacked' } })).status, 404);
  assert.equal((await call(`/itineraries/${id}`, { method: 'DELETE', token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/share`, { method: 'PATCH', token: t, body: { shared: true } })).status, 404);
  assert.equal((await call(`/itineraries/${id}/status`, { method: 'PATCH', token: t, body: { status: 'completed' } })).status, 404);
  assert.equal((await call(`/itineraries/${id}/like`, { method: 'POST', token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/save`, { method: 'POST', token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/budget`, { token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/expenses`, { token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/expenses`, { method: 'POST', token: t, body: { amount: 1, category: 'food', date: '2026-01-01' } })).status, 404);
  assert.equal((await call(`/itineraries/${id}/expenses/${priv.exp}`, { method: 'PUT', token: t, body: { amount: 1, category: 'food', date: '2026-01-01' } })).status, 404);
  assert.equal((await call(`/itineraries/${id}/expenses/${priv.exp}`, { method: 'DELETE', token: t })).status, 404);
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(png, 'a.png', 'image/png') })).status, 404);
  assert.equal((await call(`/itineraries/${id}/reviews`, { token: t })).body.length, 0);
  assert.ok((await call('/reviews', { method: 'POST', token: t, body: { itineraryId: id, rating: 5, comment: 'sneaky review' } })).status === 404, 'cannot review a private itinerary');
  const mine = await call('/itineraries/mine', { token: t }); assert.equal(JSON.stringify(mine.body).includes('Alice'), false, 'not in the other user\'s list');
  const list = await call('/itineraries'); assert.equal(list.text.includes('Alice private'), false); assert.ok(list.text.includes('Alice public'));
  const still = await call(`/itineraries/${id}`, { token: A.token }); assert.equal(still.body.title, 'Alice private', 'the owner\'s data is untouched');
  assert.equal((await call(`/itineraries/${id}/expenses`, { token: A.token })).body.length, 1);
});

test('published itinerary: members see it but cannot edit it; visitors get only the preview; budget data stays private', async () => {
  const g = await call(`/itineraries/${pub.id}`, { token: B.token });
  assert.equal(g.status, 200);
  // By design a published trip is shared in full with signed-in members (stop notes included); only visitors get the one-stop preview.
  assert.equal(g.body.access, 'member');
  assert.equal(g.body.budgetLimit, undefined, 'owner-only budget limit is not shared');
  assert.equal((await call(`/itineraries/${pub.id}`, { method: 'PUT', token: B.token, body: { title: 'hacked' } })).status, 404);
  assert.equal((await call(`/itineraries/${pub.id}`, { method: 'DELETE', token: B.token })).status, 404);
  assert.equal((await call(`/itineraries/${pub.id}/expenses`, { token: B.token })).status, 404, 'budget data stays with the owner even when the trip is public');
  assert.equal((await call(`/itineraries/${pub.id}`, { token: A.token })).body.title, 'Alice public');
  const guest = await call(`/itineraries/${pub.id}`);
  assert.equal(guest.status, 200); assert.equal(guest.text.includes('PRIVATE-NOTE-ALICE'), false);
});

test('no response ever contains another person\'s email, password hash or internal token fields', async () => {
  const paths = ['/itineraries', `/itineraries/${pub.id}`, `/users/${A.id}`, `/itineraries/${pub.id}/reviews`];
  for (const p of paths) {
    const r = await call(p, { token: B.token });
    assert.equal(/alice\.[a-z0-9]+@example\.com|\$2[aby]\$|verifyHash|resetHash|otpHash|knownDevices|tokenVersion|"password"/.test(r.text), false, p);
  }
  const me = await call('/auth/me', { token: B.token }); assert.equal(me.body.user.email, B.email);
  assert.equal(/\$2[aby]\$|"password"|Hash/.test(me.text), false);
});

test('malformed input: bad ids, wrong types, operators, huge bodies, bad JSON', async () => {
  for (const id of ['not-an-id', '123', '%00', '..%2F..%2Fetc%2Fpasswd', '{"$ne":null}']) {
    const r = await call(`/itineraries/${id}`, { token: A.token });
    assert.ok([400, 404].includes(r.status), `${id} -> ${r.status}`);
  }
  assert.equal((await call('/itineraries', { method: 'POST', token: A.token, body: { destination: { $ne: '' }, activities: 'x' } })).status, 400);
  assert.ok((await call('/itineraries', { method: 'POST', token: A.token, body: { destination: 'Goa', activities: [], title: { $gt: '' }, days: 'NaN' } })).status < 500);
  assert.equal((await call('/itineraries?destination[$ne]=x&tag[$regex]=.*')).status, 200, 'query operators are inert');
  assert.equal((await call('/itineraries', { method: 'POST', token: A.token, raw: '{bad json', headers: { 'Content-Type': 'application/json' } })).status, 400);
  const big = await call('/itineraries', { method: 'POST', token: A.token, raw: JSON.stringify({ destination: 'Goa', activities: [], notes: 'x'.repeat(2_000_000) }), headers: { 'Content-Type': 'application/json' } });
  assert.equal(big.status, 413);
  const xss = await call('/itineraries', { method: 'POST', token: A.token, body: { title: '<script>alert(1)</script>', destination: 'Goa', days: 1, activities: [] } });
  assert.equal(xss.status, 201); assert.equal(xss.headers.get('content-type').includes('application/json'), true, 'stored as text; the React UI escapes it and the API only serves JSON');
  assert.equal((await call(`/reviews/${priv.id}`, { method: 'PUT', token: A.token, body: { rating: 99 } })).status >= 400, true);
});

test('uploads: only real JPG/PNG/WebP, size limited, hostile names handled, owner only', async () => {
  const id = priv.id; const t = A.token;
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(png, 'ok.png', 'image/png') })).status < 300, true, 'a real PNG is accepted');
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'x.svg', 'image/svg+xml') })).status >= 400, true, 'SVG refused');
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(Buffer.from('<?php echo 1;'), 'shell.php.png', 'image/png') })).status >= 400, true, 'a script claiming to be a PNG is refused (content sniffed)');
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(Buffer.from('GIF89a'), 'a.gif', 'image/gif') })).status >= 400, true);
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(Buffer.concat([png, Buffer.alloc(Math.floor(5.5 * 1024 * 1024))]), 'big.png', 'image/png') })).status, 413, 'over 5 MB is refused');
  const trav = await call(`/itineraries/${id}/photos`, { method: 'POST', token: t, form: photoForm(png, '../../../../etc/passwd.png', 'image/png') });
  assert.ok(trav.status < 300 || trav.status >= 400);
  if (trav.status < 300) { const url = JSON.stringify(trav.body); assert.equal(/\.\.|etc\/passwd/.test(url), false, 'the stored name never contains the client file name'); }
  assert.equal((await call('/uploads', { method: 'POST', form: photoForm(png, 'a.png', 'image/png') })).status, 401);
  const static404 = await fetch(base.replace('/api', '') + '/uploads/..%2f..%2fpackage.json');
  assert.ok([400, 403, 404].includes(static404.status), `path traversal on /uploads -> ${static404.status}`);
});

test('CORS: only the configured frontend origin is allowed; headers are hardened', async () => {
  const ok = await call('/destinations', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const evil = await call('/destinations', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null, 'an unknown website gets no CORS permission');
  const pre = await fetch(base + '/itineraries', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(pre.headers.get('access-control-allow-origin'), null);
  assert.equal(ok.headers.get('x-powered-by'), null); assert.equal(ok.headers.get('x-content-type-options'), 'nosniff'); assert.ok(ok.headers.get('x-frame-options') || /frame-ancestors/.test(ok.headers.get('content-security-policy')));
  const err = await call('/nope/nothing'); assert.equal(err.status, 404); assert.equal(/at .*\.js|node_modules|MongoServerError/.test(err.text), false, 'errors never include stack traces');
});

test('rate limits: AI per account, login per IP', async () => {
  const u = await user('ratey'); let last;
  for (let i = 0; i < 6; i++) last = await call('/ai/generate', { method: 'POST', token: u.token, body: { destination: 'Goa', days: 1 } });
  assert.equal(last.status, 429); assert.ok(last.headers.get('retry-after'));
  const other = await user('ratey2');
  assert.equal((await call('/ai/generate', { method: 'POST', token: other.token, body: { destination: 'Goa', days: 1 } })).status, 200, 'another account is not affected (limit is per account)');
  let l; for (let i = 0; i < 35; i++) l = await call('/auth/login', { method: 'POST', body: { email: `x${i}.${run}@example.com`, password: 'nope-nope-1' }, headers: { 'X-Forwarded-For': '10.99.0.1' } });
  assert.equal(l.status, 429, 'one address cannot guess forever');
});

test('deleting an itinerary removes its expenses and reviews (no orphaned private data)', async () => {
  const it = (await call('/itineraries', { method: 'POST', token: A.token, body: { title: 'Temp', destination: 'Goa', days: 1, activities: [], shared: true } })).body;
  await call('/reviews', { method: 'POST', token: B.token, body: { itineraryId: it.id, rating: 4, comment: 'nice one' } });
  await call(`/itineraries/${it.id}/expenses`, { method: 'POST', token: A.token, body: { amount: 5, category: 'food', date: new Date().toISOString().slice(0, 10) } });
  assert.equal((await call(`/itineraries/${it.id}`, { method: 'DELETE', token: A.token })).status, 200);
  assert.equal(await mongoose.connection.collection('reviews').countDocuments({ itineraryId: new mongoose.Types.ObjectId(it.id) }), 0);
  assert.equal(await mongoose.connection.collection('expenses').countDocuments({ itineraryId: new mongoose.Types.ObjectId(it.id) }), 0);
});

test('staging gate: with STAGING_ACCESS_CODE set, the API refuses calls without the code (health stays open); unset it does nothing', async () => {
  process.env.STAGING_ACCESS_CODE = 'tester-code-123';
  try {
    const no = await call('/destinations'); assert.equal(no.status, 403); assert.equal(no.body.code, 'staging_locked');
    assert.equal((await call('/destinations', { headers: { 'X-Access-Code': 'wrong' } })).status, 403);
    assert.equal((await call('/auth/login', { method: 'POST', body: { email: 'a@b.co', password: 'x' } })).status, 403, 'login is behind the gate too');
    assert.equal((await call('/destinations', { headers: { 'X-Access-Code': 'tester-code-123' } })).status, 200);
    assert.equal((await call('/health')).status, 200);
  } finally { delete process.env.STAGING_ACCESS_CODE; }
  assert.equal((await call('/destinations')).status, 200);
});
