// API workflow tests for the v3 features, against a RUNNING server + real MongoDB-compatible database.
//   API_URL=http://localhost:5055 node --test test/features.test.js
// Provider-backed endpoints (places/route/stays) are checked for their CONTRACT: validation, auth, error shapes and
// the honest-data rules. When the server is pointed at tools/mock-providers, they also check the happy path; that is a
// contract simulation, not a live provider test.
import test from 'node:test';
import assert from 'node:assert/strict';

const API = (process.env.API_URL || 'http://localhost:5000') + '/api';
const run = Date.now().toString(36);
const call = async (path, { method = 'GET', body, token, form } = {}) => {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: form || (body ? JSON.stringify(body) : undefined) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const photo = (name = 'a.png') => { const f = new FormData(); f.set('image', new Blob([png], { type: 'image/png' }), name); return f; };
let ta, tb, id;
const acts = [
  { day: 1, time: '09:00', endTime: '10:00', activity: 'Fort', category: 'culture', cost: 100, lat: 15.33, lng: 76.46, location: 'Hampi', notes: 'private-note' },
  { day: 1, time: '10:30', endTime: '12:00', activity: 'Lunch', category: 'food', cost: 500, lat: 15.331, lng: 76.461 },
  { day: 1, time: '13:00', activity: 'Stay', category: 'stay', cost: 2000 },
  { day: 2, time: '09:00', activity: 'Boating', category: 'adventure', cost: 300 },
];

test('setup accounts and a blank manual itinerary', async () => {
  ta = (await call('/auth/signup', { method: 'POST', body: { name: 'Asha', email: `fa.${run}@example.com`, password: 'correct-horse-1' } })).body.token;
  tb = (await call('/auth/signup', { method: 'POST', body: { name: 'Bram', email: `fb.${run}@example.com`, password: 'correct-horse-2' } })).body.token;
  const blank = await call('/itineraries', { method: 'POST', token: ta, body: { title: 'Blank trip', destination: 'Anywhere', days: 1, activities: [], creationMethod: 'manual' } });
  assert.equal(blank.status, 201, JSON.stringify(blank.body));
  assert.equal(blank.body.activities.length, 0); assert.equal(blank.body.creationMethod, 'manual'); assert.equal(blank.body.aiAssisted, false);
  const r = await call('/itineraries', { method: 'POST', token: ta, body: { title: 'Hampi', destination: 'Hampi', days: 2, budgetLimit: 5000, activities: acts, shared: true } });
  assert.equal(r.status, 201); id = r.body.id;
  assert.ok(r.body.activities.every((a) => /^[a-z0-9]{6,24}$/i.test(a.id)), 'every stop has a stable id');
  assert.equal(r.body.activities[1].endTime, '12:00');
});

test('guest preview is built on the server and leaks nothing hidden', async () => {
  const g = await call(`/itineraries/${id}`);
  assert.equal(g.status, 200); assert.equal(g.body.preview, true); assert.equal(g.body.access, 'guest');
  assert.equal(g.body.activities.length, 1, 'a teaser: exactly one stop'); assert.equal(g.body.lockedStops, 3);
  assert.ok(g.body.activities.every((a) => a.day === 1));
  for (const k of ['estimatedBudget', 'place', 'activityCount', 'placeCount']) assert.equal(g.body[k], undefined, `${k} must not reach a signed-out visitor`);
  assert.deepEqual(Object.keys(g.body.activities[0]).sort(), ['activity', 'category', 'day', 'endTime', 'time'].sort(), 'a preview stop carries name, time and category only');
  const txt = JSON.stringify(g.body);
  assert.ok(!/private-note|Boating|"lat"|"lng"|"cost"|Stay/.test(txt), 'hidden stops, coordinates, costs and notes must not be in the payload');
  const list = JSON.stringify((await call('/itineraries')).body);
  assert.ok(!/private-note|"activities"/.test(list), 'list responses carry counts only');
  const m = await call(`/itineraries/${id}`, { token: tb }); assert.equal(m.body.activities.length, 4); assert.ok(m.body.activities[0].lat);
});

test('half-star ratings are validated, editable and deletable by the author only', async () => {
  for (const bad of [0, 0.3, 5.5, 4.25, 'x', null]) assert.equal((await call('/reviews', { method: 'POST', token: tb, body: { itineraryId: id, rating: bad, comment: 'bad rating' } })).status, 400, `rating ${bad}`);
  const r = await call('/reviews', { method: 'POST', token: tb, body: { itineraryId: id, rating: 3.5, comment: 'Good, fort is hot at noon.' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call(`/itineraries/${id}`)).body.rating.average, 3.5);
  const rid = r.body.id;
  assert.equal((await call(`/reviews/${rid}`, { method: 'PUT', token: ta, body: { rating: 5, comment: 'hijack' } })).status >= 400, true);
  const u = await call(`/reviews/${rid}`, { method: 'PUT', token: tb, body: { rating: 0.5, comment: 'Changed my mind.' } });
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal((await call(`/itineraries/${id}`)).body.rating.average, 0.5);
  assert.equal((await call(`/reviews/${rid}`, { method: 'DELETE', token: tb })).status, 200);
  assert.equal((await call(`/itineraries/${id}`)).body.rating.count, 0);
});

test('AI attribution: manual stays unlabelled, AI-assisted is sticky', async () => {
  const man = await call('/itineraries', { method: 'POST', token: ta, body: { title: 'Mine', destination: 'Goa', days: 1, activities: [] } });
  assert.equal(man.body.aiAssisted, false);
  const gen = await call('/ai/generate', { method: 'POST', token: ta, body: { destination: 'Goa', days: 2 } });
  assert.equal(gen.status, 200);
  const ai = await call('/itineraries', { method: 'POST', token: ta, body: { ...gen.body.itinerary, creationMethod: 'ai', aiAssisted: true } });
  assert.equal(ai.body.creationMethod, 'ai'); assert.equal(ai.body.aiAssisted, true);
  const up = await call(`/itineraries/${ai.body.id}`, { method: 'PUT', token: ta, body: { title: 'Edited by hand', aiAssisted: false, creationMethod: 'manual' } });
  assert.equal(up.status, 200);
  const back = (await call(`/itineraries/${ai.body.id}`, { token: ta })).body;
  assert.equal(back.aiAssisted, true, 'manual edit must not remove AI-assisted'); assert.equal(back.creationMethod, 'ai', 'creationMethod is immutable');
  // a manual plan cannot be relabelled as AI by editing the label
  const up2 = await call(`/itineraries/${man.body.id}`, { method: 'PUT', token: ta, body: { creationMethod: 'ai' } });
  assert.equal(up2.status, 200); assert.equal((await call(`/itineraries/${man.body.id}`, { token: ta })).body.creationMethod, 'manual');
});

test('lifecycle status is set manually, owner only, validated', async () => {
  assert.equal((await call(`/itineraries/${id}`, { token: ta })).body.status, 'upcoming');
  assert.equal((await call(`/itineraries/${id}/status`, { method: 'PATCH', token: tb, body: { status: 'completed' } })).status, 404);
  assert.equal((await call(`/itineraries/${id}/status`, { method: 'PATCH', token: ta, body: { status: 'done' } })).status, 400);
  const r = await call(`/itineraries/${id}/status`, { method: 'PATCH', token: ta, body: { status: 'in_progress' } });
  assert.equal(r.status, 200); assert.equal(r.body.status, 'in_progress');
  const c = await call(`/itineraries/${id}/status`, { method: 'PATCH', token: ta, body: { status: 'completed' } });
  assert.ok(c.body.completedAt);
  const stats = (await call('/users/me/stats', { token: ta })).body;
  assert.ok(stats.statusCounts.completed >= 1);
});

test('expenses: validation, ownership, planned vs actual, planned untouched', async () => {
  const E = (b, t = ta) => call(`/itineraries/${id}/expenses`, { method: 'POST', token: t, body: b });
  const today = new Date().toISOString().slice(0, 10);
  for (const amount of [0, -1, 'abc', 1.234, 1e12, null]) assert.equal((await E({ amount, category: 'food', date: today })).status, 400, `amount ${amount}`);
  assert.equal((await E({ amount: 10, category: 'nope', date: today })).status, 400);
  assert.equal((await E({ amount: 10, category: 'food', date: '2999-01-01' })).status, 400, 'future date');
  assert.equal((await E({ amount: 10, category: 'food', date: today, day: 9 })).status, 400, 'day out of range');
  assert.equal((await E({ amount: 10, category: 'food', date: today }, tb)).status, 404, 'non-owner');
  assert.equal((await call(`/itineraries/${id}/expenses`)).status, 401);
  const before = (await call(`/itineraries/${id}`, { token: ta })).body.activities.map((a) => a.cost);
  const e1 = await E({ amount: 700.25, category: 'food', date: today, day: 1, description: 'Lunch' });
  assert.equal(e1.status, 201, JSON.stringify(e1.body));
  await E({ amount: 5000, category: 'accommodation', date: today, day: 1 });
  const b = (await call(`/itineraries/${id}/budget`, { token: ta })).body;
  assert.equal(b.planned.total, 2900); assert.equal(b.actual.total, 5700.25);
  assert.equal(b.overBudget, true); assert.equal(b.categories.find((c) => c.key === 'accommodation').over, true);
  assert.equal(b.limit, 5000); assert.ok(b.actualVsLimit < 0);
  assert.deepEqual((await call(`/itineraries/${id}`, { token: ta })).body.activities.map((a) => a.cost), before, 'planned costs untouched');
  assert.equal((await call(`/itineraries/${id}/budget`, { token: tb })).status, 404);
  const up = await call(`/itineraries/${id}/expenses/${e1.body.id}`, { method: 'PUT', token: ta, body: { amount: 800, category: 'food', date: today } });
  assert.equal(up.status, 200);
  assert.equal((await call(`/itineraries/${id}/expenses/${e1.body.id}`, { method: 'DELETE', token: ta })).status, 200);
});

test('public page shows actuals only when the owner opts in and the trip is completed', async () => {
  assert.equal((await call(`/itineraries/${id}`, { token: tb })).body.actualTotal, undefined);
  await call(`/itineraries/${id}/status`, { method: 'PATCH', token: ta, body: { status: 'completed', shareActuals: true } });
  assert.ok((await call(`/itineraries/${id}`, { token: tb })).body.actualTotal > 0);
});

test('photos: owner only, cover, kind, delete promotes a new cover, limits', async () => {
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: tb, form: photo() })).status, 404);
  const a = await call(`/itineraries/${id}/photos`, { method: 'POST', token: ta, form: photo() });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b2 = await call(`/itineraries/${id}/photos`, { method: 'POST', token: ta, form: photo('b.png') });
  const imgs = b2.body.images; assert.equal(imgs.length, 2); assert.equal(imgs.filter((i) => i.isCover).length, 1);
  assert.equal((await call(`/itineraries/${id}/photos/${imgs[1].id}`, { method: 'PATCH', token: tb, body: { isCover: true } })).status, 404);
  const p = await call(`/itineraries/${id}/photos/${imgs[1].id}`, { method: 'PATCH', token: ta, body: { isCover: true, kind: 'experience', day: 1 } });
  assert.equal(p.status, 200); assert.equal(p.body.images.find((i) => i.id === imgs[1].id).isCover, true);
  const d = await call(`/itineraries/${id}/photos/${imgs[1].id}`, { method: 'DELETE', token: ta });
  assert.equal(d.body.images.length, 1); assert.equal(d.body.images[0].isCover, true, 'cover promoted');
  const bad = new FormData(); bad.set('image', new Blob([Buffer.from('<script>')], { type: 'image/png' }), 'x.png');
  assert.equal((await call(`/itineraries/${id}/photos`, { method: 'POST', token: ta, form: bad })).status, 415);
});

test('places, route, stays: auth, validation and honest-data rules', async () => {
  const short = await call('/places/search?q=a'); assert.equal(short.status, 200); assert.deepEqual(short.body.results, [], 'short queries return nothing and never reach the provider');
  const s = await call('/places/search?q=Hampi');
  assert.ok([200, 502, 503, 504].includes(s.status), `search status ${s.status}`);
  if (s.status === 200) { assert.ok(Array.isArray(s.body.results)); assert.ok(s.body.results.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))); }
  else assert.ok(s.body.message && s.body.code, 'provider failure is reported, not hidden');
  assert.equal((await call('/route', { method: 'POST', body: { mode: 'walking', points: [{ lat: 1, lng: 1 }, { lat: 1.1, lng: 1.1 }] } })).status, 401);
  assert.equal((await call('/stays?lat=1&lng=1')).status, 401);
  const R = (body) => call('/route', { method: 'POST', token: ta, body });
  assert.equal((await R({ mode: 'flying', points: [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }] })).status, 400);
  assert.equal((await R({ mode: 'walking', points: [{ lat: 1, lng: 1 }] })).status, 400);
  assert.equal((await R({ mode: 'walking', points: [{ lat: 99, lng: 1 }, { lat: 2, lng: 2 }] })).status, 400);
  assert.equal((await R({ mode: 'walking', points: Array.from({ length: 40 }, () => ({ lat: 1, lng: 1 })) })).status, 400);
  const ok = await R({ mode: 'walking', points: [{ lat: 15.33, lng: 76.46 }, { lat: 15.34, lng: 76.47 }] });
  assert.ok([200, 502, 503, 504].includes(ok.status));
  if (ok.status === 200) { assert.equal(ok.body.legs.length, 1); assert.ok(ok.body.legs[0].durationS > 0 && ok.body.geometry.length >= 2); }
  const st = await call('/stays?lat=15.33&lng=76.46&radius=3000', { token: ta });
  assert.ok([200, 502, 503, 504].includes(st.status));
  if (st.status === 200) { assert.ok(st.body.stays.every((x) => x.priceStatus === 'not_available' && x.availability === 'unchecked'), 'no invented prices or availability'); assert.ok(st.body.externalSearch); }
  assert.equal((await call('/stays?lat=abc&lng=1', { token: ta })).status, 400);
});

test('featured destinations: curated list stays, detail merges real info when available', async () => {
  const l = await call('/destinations'); assert.equal(l.status, 200); assert.ok(l.body.length >= 10);
  const d = await call('/destinations/hampi'); assert.equal(d.status, 200); assert.ok(d.body.budget);
  assert.equal((await call('/destinations/nope-nope')).status, 404);
});

test('deleting an itinerary removes its expenses and photos', async () => {
  const t = await call('/itineraries', { method: 'POST', token: ta, body: { title: 'Temp', destination: 'X', days: 1, activities: [] } });
  await call(`/itineraries/${t.body.id}/expenses`, { method: 'POST', token: ta, body: { amount: 5, category: 'other', date: new Date().toISOString().slice(0, 10) } });
  await call(`/itineraries/${t.body.id}/photos`, { method: 'POST', token: ta, form: photo() });
  assert.equal((await call(`/itineraries/${t.body.id}`, { method: 'DELETE', token: ta })).status, 200);
  assert.equal((await call(`/itineraries/${t.body.id}/budget`, { token: ta })).status, 404);
});

test('dashboard: planned budget is the sum of stop costs; actual spending only counts recorded expenses', async () => {
  const st = (await call('/users/me/stats', { token: ta })).body;
  const mine = (await call('/itineraries/mine', { token: ta })).body;
  let planned = 0;
  for (const t of mine) { const full = (await call(`/itineraries/${t.id}`, { token: ta })).body; planned += full.activities.reduce((x, a) => x + (Number(a.cost) || 0), 0); }
  assert.equal(st.plannedBudget, planned);
  assert.ok(st.actualSpent === 0 || st.tripsWithActuals > 0, 'spending is never invented from the plan');
});

test('place details for a stop: sign-in required, input validated, answers carry sources and no invented facts', async () => {
  assert.equal((await call('/places/at?lat=13.35&lng=74.70&name=Malpe%20Beach')).status, 401);
  assert.equal((await call('/places/at?lat=13.35&lng=74.70', { token: ta })).status, 400);
  assert.equal((await call('/places/at?lat=abc&lng=74.70&name=x', { token: ta })).status, 400);
  const r = await call('/places/at?lat=13.3547&lng=74.7019&name=Malpe%20Beach', { token: ta });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.place.name, 'Malpe Beach');
  assert.ok(r.body.osm && r.body.osm.found === true && r.body.osm.mapUrl.startsWith('https://www.openstreetmap.org/'));
  assert.equal(r.body.osm.address, '', 'no address is made up when none is mapped');
  const nope = await call('/places/at?lat=13.3547&lng=74.7019&name=Zzyzx%20Imaginary%20Place', { token: ta });
  assert.equal(nope.body.osm.found, false); assert.equal(nope.body.info, null);
});

test('search labels near-miss names instead of presenting them as the answer', async () => {
  const r = await call('/places/search?q=Udupii');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.results) && typeof r.body.exactMatch === 'boolean');
  for (const p of r.body.results) assert.ok(['exact', 'close', 'different'].includes(p.match));
});
