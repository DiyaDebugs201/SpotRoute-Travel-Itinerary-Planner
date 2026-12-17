// Runs without MongoDB or an API key: exercises the demo planner, validation and the AI routes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-secret-test-secret';
process.env.LLM_PROVIDER = 'demo';
const { default: app } = await import('../app.js');
const { default: jwt } = await import('jsonwebtoken');
const { default: User } = await import('../models/User.js');
// /ai/generate now needs an account. This file runs without MongoDB, so the user lookup is stubbed (a MOCKED auth, not a live one);
// the real signup/login/token path is covered by e2e.test.js and auth.test.js against a database.
User.findById = async (id) => (id === 'u-test' ? { id: 'u-test', _id: 'u-test', name: 'Tester', email: 't@example.com' } : null);
const TOKEN = jwt.sign({ id: 'u-test' }, process.env.JWT_SECRET);

let server, base;
before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; r(); }); }));
after(() => server.close());
const post = (path, body, token = TOKEN) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

test('generate returns a valid itinerary for a curated destination', async () => {
  const res = await post('/ai/generate', { destination: 'Hampi', days: 3, budgetLevel: 'budget', pace: 'balanced', interests: ['culture'], travellers: 2 });
  assert.equal(res.status, 200);
  const { itinerary, meta } = await res.json();
  assert.equal(meta.provider, 'demo');
  assert.equal(itinerary.days, 3);
  assert.ok(itinerary.activities.length >= 9);
  for (const a of itinerary.activities) {
    assert.ok(a.day >= 1 && a.day <= 3);
    assert.ok(a.lat === null || Math.abs(a.lat) <= 90);
  }
  assert.ok(itinerary.estimatedBudget > 0);
});

test('generate is closed to visitors, bad tokens and deleted accounts (server-side)', async () => {
  const body = { destination: 'Hampi', days: 3 };
  assert.equal((await post('/ai/generate', body, null)).status, 401, 'no token');
  assert.equal((await post('/ai/generate', body, 'garbage')).status, 401, 'malformed token');
  assert.equal((await post('/ai/generate', body, jwt.sign({ id: 'u-test' }, 'some-other-secret-key'))).status, 401, 'token signed with another secret');
  assert.equal((await post('/ai/generate', body, jwt.sign({ id: 'u-test' }, process.env.JWT_SECRET, { expiresIn: -10 }))).status, 401, 'expired token');
  assert.equal((await post('/ai/generate', body, jwt.sign({ id: 'someone-deleted' }, process.env.JWT_SECRET))).status, 401, 'valid token for a user that no longer exists');
  assert.equal((await post('/ai/generate', body)).status, 200, 'a signed-in user still works');
});

test('generate rejects an empty destination and unknown demo places', async () => {
  assert.equal((await post('/ai/generate', { destination: '' })).status, 400);
  assert.equal((await post('/ai/generate', { destination: 'Atlantis', days: 2 })).status, 422);
});

test('assistant proposes a validated removal (service level)', async () => {
  const { itinerary } = await (await post('/ai/generate', { destination: 'Jaipur', days: 2 })).json();
  const { assistantReply } = await import('../services/llm.js');
  const { normalizeItinerary } = await import('../services/shape.js');
  const body = await assistantReply({ message: 'remove the Amber Fort', itinerary: normalizeItinerary(itinerary, itinerary) });
  assert.equal(body.changes[0].op, 'remove');
  assert.ok(body.changes[0].index >= 0);
});

test('regenerate-day only returns stops for the requested day (service level)', async () => {
  const { itinerary } = await (await post('/ai/generate', { destination: 'Goa', days: 3 })).json();
  const { regenerateDay } = await import('../services/llm.js');
  const { activities } = await regenerateDay(itinerary, 2);
  assert.ok(activities.length > 0);
  assert.ok(activities.every((a) => a.day === 2));
});

test('assistant, regenerate-day and review insights require an account', async () => {
  for (const path of ['/ai/assistant', '/ai/regenerate-day', '/ai/review-insights']) {
    assert.equal((await post(path, { message: 'hi', itinerary: { destination: 'Goa', days: 1, activities: [] } }, null)).status, 401, path);
  }
});

test('destinations endpoint filters by tag', async () => {
  const list = await (await fetch(`${base}/destinations?tag=beach`)).json();
  assert.ok(list.length >= 2 && list.every((d) => d.tags.includes('beach')));
});

test('protected routes require a token', async () => {
  assert.equal((await fetch(`${base}/itineraries/mine`)).status, 401);
});
