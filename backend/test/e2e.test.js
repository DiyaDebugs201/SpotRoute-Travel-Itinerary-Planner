// End-to-end API tests against a RUNNING server and a real MongoDB-compatible database.
//   API_URL=http://localhost:5055 npm run test:e2e
// Uses throw-away accounts, so point it at a development database.
import test from 'node:test';
import assert from 'node:assert/strict';

const API = (process.env.API_URL || 'http://localhost:5000') + '/api';
const run = Date.now().toString(36);
const call = async (path, { method = 'GET', body, token, form } = {}) => {
  const r = await fetch(API + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64');
const bigPng = Buffer.concat([png, Buffer.alloc(5.5 * 1024 * 1024)]);

const A = { name: 'Asha', email: `asha.${run}@example.com`, password: 'correct-horse-1' };
const B = { name: 'Bram', email: `bram.${run}@example.com`, password: 'correct-horse-2' };
let ta, tb, id;

test('signup, duplicate, validation, login, me', async () => {
  let r = await call('/auth/signup', { method: 'POST', body: A });
  assert.equal(r.status, 201); ta = r.body.token; assert.ok(ta); assert.equal(r.body.user.email, A.email);
  assert.equal(r.body.user.password, undefined);
  r = await call('/auth/signup', { method: 'POST', body: B }); tb = r.body.token;
  assert.equal((await call('/auth/signup', { method: 'POST', body: A })).status, 409);
  assert.equal((await call('/auth/signup', { method: 'POST', body: { ...A, email: 'nope' } })).status, 400);
  assert.equal((await call('/auth/signup', { method: 'POST', body: { ...A, email: `x${run}@e.com`, password: 'short' } })).status, 400);
  r = await call('/auth/login', { method: 'POST', body: { email: A.email, password: A.password } });
  assert.equal(r.status, 200); ta = r.body.token;
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: A.email, password: 'wrong-wrong-1' } })).status, 401);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: 'ghost@example.com', password: 'wrong-wrong-1' } })).status, 401);
  assert.equal((await call('/auth/me', { token: ta })).body.user.name, 'Asha');
});

test('unauthorised access is refused', async () => {
  assert.equal((await call('/auth/me')).status, 401);
  assert.equal((await call('/auth/me', { token: 'garbage' })).status, 401);
  assert.equal((await call('/itineraries', { method: 'POST', body: { destination: 'Goa', activities: [] } })).status, 401);
  assert.equal((await call('/itineraries/mine')).status, 401);
  assert.equal((await call('/uploads', { method: 'POST' })).status, 401);
  assert.equal((await call('/users/me/stats')).status, 401);
});

test('AI generate (demo or real), validation', async () => {
  assert.equal((await call('/ai/generate', { method: 'POST', body: { destination: 'Hampi', days: 3 } })).status, 401, 'visitors cannot generate');
  let r = await call('/ai/generate', { method: 'POST', token: ta, body: { destination: 'Hampi', days: 3, budgetLevel: 'budget', interests: ['heritage', 'adventure'], notes: 'cycling and ruins' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const it = r.body.itinerary;
  assert.ok(it.activities.length >= 6); assert.equal(it.days, 3); assert.ok(r.body.meta);
  assert.ok(it.activities.every((a) => a.day >= 1 && a.day <= 3));
  assert.equal((await call('/ai/generate', { method: 'POST', token: ta, body: {} })).status, 400);
  assert.equal((await call('/ai/generate', { method: 'POST', token: ta, body: { destination: 'x'.repeat(5000) } })).status < 500, true);
  globalThis.generated = it;
});

test('create, read, update, delete an itinerary (private by default)', async () => {
  const g = globalThis.generated;
  let r = await call('/itineraries', { method: 'POST', token: ta, body: { ...g, title: 'Asha Hampi' } });
  assert.equal(r.status, 201, JSON.stringify(r.body)); id = r.body.id;
  assert.equal(r.body.shared, false); assert.equal(r.body.activities.length, g.activities.length);
  assert.equal((await call('/itineraries', { method: 'POST', token: ta, body: { title: 'x' } })).status, 400);
  // owner can read; list mine
  assert.equal((await call(`/itineraries/${id}`, { token: ta })).status, 200);
  assert.ok((await call('/itineraries/mine', { token: ta })).body.some((i) => i.id === id));
  // update persists
  const acts = [...r.body.activities.slice(1), { day: 1, time: '19:00', activity: 'Sunset dinner', location: 'Hampi', lat: null, lng: null, cost: 600, category: 'food', notes: '' }];
  r = await call(`/itineraries/${id}`, { method: 'PUT', token: ta, body: { title: 'Asha Hampi v2', activities: acts, estimatedBudget: 999 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call(`/itineraries/${id}`, { token: ta });
  assert.equal(r.body.title, 'Asha Hampi v2'); assert.ok(r.body.activities.some((a) => a.activity === 'Sunset dinner'));
  assert.equal(r.body.activities.length, acts.length);
  assert.equal((await call(`/itineraries/not-an-id`, { token: ta })).status, 404);
});

test('private/public access and sharing permissions', async () => {
  assert.equal((await call(`/itineraries/${id}`)).status, 404, 'guest sees private');
  assert.equal((await call(`/itineraries/${id}`, { token: tb })).status, 404, 'other user sees private');
  assert.ok(!(await call('/itineraries')).body.some((i) => i.id === id));
  assert.equal((await call(`/itineraries/${id}/share`, { method: 'PATCH', token: tb, body: { shared: true } })).status, 404, 'non-owner shares');
  assert.equal((await call(`/itineraries/${id}`, { method: 'PUT', token: tb, body: { title: 'hijack' } })).status, 404, 'non-owner edits');
  assert.equal((await call(`/itineraries/${id}`, { method: 'DELETE', token: tb })).status, 404, 'non-owner deletes');
  assert.equal((await call(`/itineraries/${id}/like`, { method: 'POST', token: tb })).status, 404, 'like private');
  assert.equal((await call(`/itineraries/${id}/share`, { method: 'PATCH', token: ta, body: { shared: true } })).body.shared, true);
  const guest = await call(`/itineraries/${id}`);
  assert.equal(guest.status, 200); assert.equal(guest.body.title, 'Asha Hampi v2');
  assert.equal(guest.body.preview, true); assert.ok(guest.body.activities.length <= 1, 'guests get at most one stop');
  assert.equal(guest.body.likes, undefined); assert.equal(guest.body.favouritedBy, undefined);
  assert.ok((await call('/itineraries')).body.some((i) => i.id === id));
  assert.ok((await call('/itineraries?q=hampi')).body.some((i) => i.id === id));
  assert.equal((await call(`/itineraries/${id}`, { method: 'PUT', token: tb, body: { title: 'hijack' } })).status, 404, 'non-owner edits shared');
});

test('likes, saves, reviews and ratings', async () => {
  let r = await call(`/itineraries/${id}/like`, { method: 'POST', token: tb });
  assert.deepEqual([r.body.active, r.body.count], [true, 1]);
  r = await call(`/itineraries/${id}/like`, { method: 'POST', token: tb });
  assert.deepEqual([r.body.active, r.body.count], [false, 0]);
  await call(`/itineraries/${id}/like`, { method: 'POST', token: tb });
  r = await call(`/itineraries/${id}/save`, { method: 'POST', token: tb });
  assert.equal(r.body.active, true);
  assert.ok((await call('/itineraries/saved', { token: tb })).body.some((i) => i.id === id));
  let one = (await call(`/itineraries/${id}`, { token: tb })).body;
  assert.equal(one.liked, true); assert.equal(one.saved, true); assert.equal(one.likeCount, 1); assert.ok(!one.preview, 'signed-in users get the full plan');

  assert.equal((await call('/reviews', { method: 'POST', body: { itineraryId: id, rating: 5, comment: 'x' } })).status, 401);
  r = await call('/reviews', { method: 'POST', token: tb, body: { itineraryId: id, rating: 4, comment: 'Solid plan, day 2 was tight.' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await call('/reviews', { method: 'POST', token: tb, body: { itineraryId: id, rating: 2, comment: 'dup' } });
  assert.ok([400, 409].includes(r.status), 'duplicate review blocked, got ' + r.status);
  assert.equal((await call('/reviews', { method: 'POST', token: tb, body: { itineraryId: id, rating: 9, comment: 'bad' } })).status, 400);
  assert.equal((await call('/reviews', { method: 'POST', token: ta, body: { itineraryId: id, rating: 5, comment: 'my own' } })).status >= 400, true, 'owner reviewing own plan');
  const list = await call(`/itineraries/${id}/reviews`);
  assert.equal(list.status, 200); assert.equal(list.body.length, 1);
  one = (await call(`/itineraries/${id}`)).body;
  assert.deepEqual(one.rating, { average: 4, count: 1 });
  assert.equal((await call('/ai/review-insights', { method: 'POST', body: { itineraryId: id } })).status, 401, 'insights need an account');
  const rid = list.body[0].id || list.body[0]._id;
  assert.equal((await call(`/reviews/${rid}`, { method: 'DELETE', token: ta })).status >= 400, true, 'other user deletes review');
  assert.equal((await call(`/reviews/${rid}`, { method: 'DELETE', token: tb })).status, 200);
  assert.equal((await call(`/itineraries/${id}/reviews`)).body.length, 0);
});

test('image upload: auth, type sniffing, size, retrieval, attach to itinerary', async () => {
  const send = (buf, name = 'a.png', type = 'image/png', token = ta) => {
    const f = new FormData(); f.set('image', new Blob([buf], { type }), name);
    return call('/uploads', { method: 'POST', token, form: f });
  };
  let r = await send(png);
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.match(r.body.url, /^https?:\/\//);
  if (r.body.url.includes('/uploads/')) {
    const img = await fetch(r.body.url); assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
  }
  assert.equal((await send(Buffer.from('<html><script>alert(1)</script></html>'), 'x.png', 'image/png')).status, 415, 'html disguised as png');
  assert.equal((await send(bigPng)).status, 413);
  assert.equal((await call('/uploads', { method: 'POST', token: ta, form: new FormData() })).status, 400);
  // Photos are attached only through the photo endpoints; a PUT body cannot inject images.
  const put = await call(`/itineraries/${id}`, { method: 'PUT', token: ta, body: { images: [{ url: 'javascript:alert(1)', caption: 'bad' }] } });
  assert.equal(put.status, 200);
  assert.equal((await call(`/itineraries/${id}`, { token: ta })).body.images.length, 0);
  const f = new FormData(); f.set('image', new Blob([png], { type: 'image/png' }), 'a.png'); f.set('caption', 'Boulders');
  const ph = await call(`/itineraries/${id}/photos`, { method: 'POST', token: ta, form: f });
  assert.equal(ph.status, 201, JSON.stringify(ph.body));
  const back = (await call(`/itineraries/${id}`, { token: ta })).body;
  assert.equal(back.images.length, 1); assert.equal(back.images[0].caption, 'Boulders'); assert.equal(back.images[0].isCover, true);
});

test('assistant proposes valid changes; invalid input rejected', async () => {
  const it = (await call(`/itineraries/${id}`, { token: ta })).body;
  let r = await call('/ai/assistant', { method: 'POST', token: ta, body: { message: 'Add a good dinner spot on day 1', itinerary: it, history: [] } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(Array.isArray(r.body.changes));
  for (const c of r.body.changes) {
    assert.ok(['add', 'remove', 'update'].includes(c.op));
    if (c.op !== 'add') assert.ok(Number.isInteger(c.index) && c.index >= 0 && c.index < it.activities.length);
  }
  assert.equal((await call('/ai/assistant', { method: 'POST', token: ta, body: { message: '', itinerary: it } })).status, 400);
  assert.equal((await call('/ai/assistant', { method: 'POST', token: ta, body: { message: 'hi' } })).status, 400);
  const blank = { ...it, activities: [{ day: 1, time: '09:00', activity: '', cost: 0 }, ...it.activities] };
  assert.equal((await call('/ai/assistant', { method: 'POST', token: ta, body: { message: 'Make day 2 more relaxed', itinerary: blank } })).status, 400, 'blank stop would shift indexes');
  for (const msg of ['Make day 2 more relaxed', 'Cut the cost by about 20%', 'Swap the busiest stop for something quieter', 'Add dinner on day 1']) {
    const x = await call('/ai/assistant', { method: 'POST', token: ta, body: { message: msg, itinerary: it } });
    assert.equal(x.status, 200); assert.ok(x.body.changes.length >= 1, `"${msg}" gave no proposal: ${x.body.reply}`);
  }
  assert.equal((await call('/ai/assistant', { method: 'POST', body: { message: 'hi', itinerary: it } })).status, 401, 'assistant needs an account');
  assert.equal((await call('/ai/regenerate-day', { method: 'POST', token: ta, body: { itinerary: it, day: 99 } })).status, 400);
  r = await call('/ai/regenerate-day', { method: 'POST', token: ta, body: { itinerary: it, day: 2, instruction: 'more relaxed' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
});

test('malformed requests do not crash the server', async () => {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.ok(r.status >= 400 && r.status < 500);
  assert.equal((await call('/nope')).status, 404);
  assert.equal((await call('/users/xyz')).status < 500, true);
  assert.equal((await call('/itineraries?q=' + encodeURIComponent('(((['))).status, 200);
  assert.equal((await call('/health'.replace('/health', '/../api/health'))).status < 500, true);
});

test('delete removes the itinerary and its reviews', async () => {
  assert.equal((await call(`/itineraries/${id}`, { method: 'DELETE', token: ta })).status, 200);
  assert.equal((await call(`/itineraries/${id}`, { token: ta })).status, 404);
  assert.ok(!(await call('/itineraries/mine', { token: ta })).body.some((i) => i.id === id));
  assert.equal((await call('/users/me/stats', { token: ta })).status, 200);
  // B reviewed and saved it earlier; once it is gone/private, B's stats must not name or link it.
  const sb = (await call('/users/me/stats', { token: tb })).body;
  assert.ok(sb.activity.every((x) => x.id !== id), 'activity links to a private/deleted itinerary');
  assert.equal(sb.saved, 0);
});
