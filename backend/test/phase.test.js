// Regression tests for the reliability pass: schedule wording, destination matching, Overpass resilience, and the assistant's
// server-side validation. UNIT and MOCK tests only: the Gemini calls below are served by a stub fetch, the map-service calls by
// small local HTTP servers. They prove our logic, not that Google, Overpass or Nominatim behave this way live.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { analyseSchedule } from '../services/schedule.js';
import { nameScore, matchKind } from '../services/providers/geocode.js';
import { sameName } from '../services/providers/destinationInfo.js';
import { makeCache, makeCoalescer } from '../services/providers/http.js';
import { parseScope, wantsBulkRemove, fitMeal, dropConflicts, applyScope } from '../services/assistantGuard.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const A = (o) => ({ day: 1, activity: 'x', time: '', endTime: '', lat: null, lng: null, ...o });

// ---- schedule wording ----------------------------------------------------------------------------
test('the backend copy of schedule.js is identical to the frontend copy (one source of truth)', () => {
  assert.equal(fs.readFileSync(path.join(here, '../services/schedule.js'), 'utf8'), fs.readFileSync(path.join(here, '../../frontend/src/lib/schedule.js'), 'utf8'));
});

test('conflict messages use real names, never empty quotes, and spell out the minutes', () => {
  const r = analyseSchedule([A({ activity: 'Lunch', time: '11:30', endTime: '13:00' }), A({ activity: 'Museum visit', time: '12:20', endTime: '14:00' })]);
  assert.equal(r.issues[0].message, 'Lunch (11:30–13:00) overlaps with Museum visit (12:20–14:00) by 40 minutes.');
  const blank = analyseSchedule([A({ activity: '', time: '16:14', endTime: '18:18' }), A({ activity: '   ', time: '17:12', endTime: '17:52' })]);
  const msg = blank.issues.find((i) => i.type === 'overlap').message;
  assert.ok(!/[“”"]/.test(msg), `no quotes in: ${msg}`);
  assert.match(msg, /An untitled stop \(16:14–18:18\) overlaps with An untitled stop \(17:12–17:52\) by 40 minutes\./);
  assert.match(analyseSchedule([A({ time: '09:00', endTime: '10:01' }), A({ time: '10:00', endTime: '11:00' })]).issues[0].message, /by 1 minute\./);
});

// ---- destination matching ------------------------------------------------------------------------
test('a similar-looking but different place is labelled, not presented as the answer (Sakleshpur vs Sukleshwar)', () => {
  assert.equal(matchKind(nameScore('Sakleshpur', 'Sukleshwar')), 'different');
  assert.equal(matchKind(nameScore('Sakleshpur', 'Sakleshpura')), 'close');
  assert.equal(matchKind(nameScore('Hampi, Karnataka', 'Hampi')), 'exact');
  assert.equal(matchKind(nameScore('KYOTO', 'Kyōto')), 'exact');
});

test('Wikipedia titles match only the same name (no substring matches)', () => {
  assert.ok(sameName('Hampi', 'hampi'));
  assert.ok(sameName('Kyoto (city)', 'Kyoto'));
  assert.ok(sameName('Gokarna, Karnataka', 'Gokarna'));
  assert.ok(!sameName('Goa Velha', 'Goa'));
  assert.ok(!sameName('Sukleshwar', 'Sakleshpur'));
});

// ---- caches ----------------------------------------------------------------------------------------
test('cache keeps expired entries available as stale; coalescer shares one call', async () => {
  const c = makeCache(5, 10);
  c.set('k', 1);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(c.get('k'), undefined);
  assert.equal(c.getStale('k').value, 1);
  const co = makeCoalescer();
  let calls = 0;
  const task = async () => { calls += 1; await new Promise((r) => setTimeout(r, 20)); return 'v'; };
  assert.deepEqual(await Promise.all([co('a', task), co('a', task), co('a', task)]), ['v', 'v', 'v']);
  assert.equal(calls, 1);
});

// ---- Overpass resilience (local stand-in servers) ------------------------------------------------
const servers = [];
const serve = (handler) => new Promise((resolve) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => { servers.push(s); resolve({ url: `http://127.0.0.1:${s.address().port}/api`, server: s }); }); });
after(() => servers.forEach((s) => s.close()));
const els = [{ type: 'node', id: 1, lat: 10.001, lon: 10.001, tags: { name: 'Old Fort', historic: 'fort' } }, { type: 'node', id: 2, lat: 10.002, lon: 10.002, tags: { name: 'Lake View', tourism: 'viewpoint' } }];

test('Overpass: a busy first server fails over to the next; identical simultaneous requests make one upstream call', async () => {
  let bad = 0, good = 0;
  const first = await serve((_q, res) => { bad += 1; res.statusCode = 502; res.end('busy'); });
  const second = await serve((_q, res) => { good += 1; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ elements: els })); });
  process.env.OVERPASS_URL = `${first.url},${second.url}`;
  process.env.PROVIDER_CONTACT = 'test@example.com';
  const places = await import('../services/providers/places.js');
  const [a, b] = await Promise.all([places.attractionsNearDetailed({ lat: 10, lng: 10 }), places.attractionsNearDetailed({ lat: 10, lng: 10 })]);
  assert.equal(a.results.length, 2); assert.equal(b.results.length, 2); assert.equal(a.stale, false);
  assert.equal(bad, 1, 'the failing server is tried once'); assert.equal(good, 1, 'the identical second request shared the first one');
});

test('Overpass: a server-side timeout inside a 200 answer is an error, not an empty "no places" list', async () => {
  const slow = await serve((_q, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 2' })); });
  process.env.OVERPASS_URL = slow.url;
  const places = await import('../services/providers/places.js');
  await assert.rejects(() => places.attractionsNearDetailed({ lat: 20, lng: 20 }), (e) => e.code === 'provider_unavailable' && e.status === 504);
});

test('Overpass: when every server is down, saved results are returned and marked stale; with nothing saved it is an error', async () => {
  let up = true;
  const s = await serve((_q, res) => { if (!up) { res.statusCode = 504; res.end(); return; } res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ elements: els })); });
  process.env.OVERPASS_URL = s.url;
  const places = await import('../services/providers/places.js');
  const fresh = await places.attractionsNearDetailed({ lat: 30, lng: 30 });
  assert.equal(fresh.stale, false);
  up = false;
  const realNow = Date.now;
  Date.now = () => realNow() + 40 * 60_000; // the 30-minute freshness has passed
  try {
    const saved = await places.attractionsNearDetailed({ lat: 30, lng: 30 });
    assert.equal(saved.stale, true); assert.equal(saved.results.length, 2); assert.ok(saved.ageMs >= 39 * 60_000);
    await assert.rejects(() => places.attractionsNearDetailed({ lat: 31, lng: 31 }), (e) => e.status === 504 || e.status === 502);
  } finally { Date.now = realNow; }
});

// ---- assistant guard (pure) ----------------------------------------------------------------------
const base = (over = {}) => ({
  title: 'T', destination: 'Goa', days: 3, budgetLevel: 'moderate', travellers: 2, currency: 'INR',
  activities: [
    { id: 'a1', day: 1, time: '09:00', endTime: '11:00', activity: 'Fort', location: '', lat: null, lng: null, cost: 100, category: 'culture', notes: '' },
    { id: 'a2', day: 1, time: '17:00', endTime: '19:00', activity: 'Beach', location: '', lat: null, lng: null, cost: 0, category: 'nature', notes: '' },
    { id: 'a3', day: 2, time: '10:00', endTime: '12:00', activity: 'Boat ride', location: '', lat: null, lng: null, cost: 300, category: 'adventure', notes: '' },
  ], ...over,
});

test('scope: days are read from the message in the usual phrasings', () => {
  assert.deepEqual(parseScope('plan day 2', 3).days, [2]);
  assert.deepEqual(parseScope('Plan Day 1, Day 2 and Day 3', 3).days, [1, 2, 3]);
  assert.deepEqual(parseScope('days 1, 2 & 3', 5).days, [1, 2, 3]);
  assert.deepEqual(parseScope('day 1-3', 5).days, [1, 2, 3]);
  assert.deepEqual(parseScope('day 9', 3).days, []); // outside the trip
  assert.equal(parseScope('change every day', 3).all, true);
  assert.ok(wantsBulkRemove('remove everything')); assert.ok(!wantsBulkRemove('remove the fort'));
});

test('scope filter keeps only changes inside the named days', () => {
  const it = base();
  const r = applyScope([{ op: 'remove', index: 0 }, { op: 'remove', index: 2 }, { op: 'add', activity: { day: 3 } }], it, { days: [2], all: false });
  assert.equal(r.changes.length, 1); assert.equal(r.dropped, 2);
});

test('meals are put in sensible windows and get an end time', () => {
  const lunch = fitMeal({ activity: 'Lunch at Ritz', time: '18:00', endTime: '', category: 'sightseeing' });
  assert.equal(lunch.activity.time, '13:00'); assert.equal(lunch.activity.endTime, '14:00'); assert.equal(lunch.activity.category, 'food'); assert.ok(lunch.moved);
  const ok = fitMeal({ activity: 'Dinner by the river', time: '20:00', endTime: '21:00', category: 'food' });
  assert.equal(ok.activity.time, '20:00'); assert.equal(ok.moved, null);
  assert.equal(fitMeal({ activity: 'Fort visit', time: '03:00', endTime: '', category: 'culture' }).moved, null);
});

test('a change that would create an overlap is dropped; one that fixes none is kept', () => {
  const it = base();
  const overlap = { op: 'add', activity: { day: 1, time: '10:00', endTime: '12:00', activity: 'Spice farm', location: '', lat: null, lng: null, cost: 0, category: 'nature', notes: '' } };
  const fine = { op: 'add', activity: { day: 1, time: '13:00', endTime: '14:00', activity: 'Lunch', location: '', lat: null, lng: null, cost: 0, category: 'food', notes: '' } };
  const r = dropConflicts([overlap, fine], it);
  assert.equal(r.rejected, 1); assert.equal(r.changes.length, 1); assert.equal(r.changes[0].activity.activity, 'Lunch');
});

test('a meal that would collide is moved to a free slot in its window instead of being dropped', () => {
  const it = base();
  it.activities.push({ id: 'a9', day: 1, time: '19:45', endTime: '', activity: 'Stay and local transport', location: '', lat: null, lng: null, cost: 0, category: 'accommodation', notes: '' });
  const dinner = { op: 'add', activity: { day: 1, time: '19:30', endTime: '20:30', activity: 'Dinner', location: '', lat: null, lng: null, cost: 0, category: 'food', notes: '' } };
  const r = dropConflicts([dinner], it);
  assert.equal(r.rejected, 0); assert.equal(r.moves.length, 1);
  const { time, endTime } = r.changes[0].activity;
  assert.notEqual(time, '19:30'); assert.ok(time >= '18:30' && time <= '22:00', `dinner moved to ${time}-${endTime}`);
  assert.equal(analyseSchedule([...it.activities, r.changes[0].activity]).issues.filter((i) => i.severity === 'error').length, 0);
});

// ---- assistant end to end with a stubbed Gemini --------------------------------------------------
const realFetch = globalThis.fetch;
const gemini = (...replies) => {
  const queue = [...replies];
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (typeof next === 'number') return new Response(JSON.stringify({ error: { code: next, message: 'stub' } }), { status: next });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }] }), { status: 200 });
  };
  return { get calls() { return calls; } };
};
const live = async () => {
  Object.assign(process.env, { GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'main-model', GEMINI_FALLBACK_MODELS: 'backup-model' });
  delete process.env.LLM_PROVIDER;
  return import('../services/llm.js');
};
const act = (o) => ({ time: '', endTime: '', activity: 'x', location: 'Goa', lat: 0, lng: 0, cost: 0, category: 'sightseeing', notes: '', ...o });
after(() => { globalThis.fetch = realFetch; });

test('assistant: "plan day 2" adds land on day 2 (never day 1), meals are fixed, overlaps are skipped, and the reply says what happened', async () => {
  const { assistantReply } = await live();
  gemini({ reply: 'Here is day 2.', changes: [
    { op: 'add', reason: 'morning', activity: act({ activity: 'Old town walk', time: '09:30', endTime: '11:00' }) }, // overlaps the Boat ride on day 2
    { op: 'add', reason: 'lunch', activity: act({ activity: 'Lunch at Cafe X', time: '18:00' }) }, // wrong time for lunch
    { op: 'add', reason: 'dinner', activity: act({ activity: 'Dinner by the river', time: '19:30', endTime: '21:00', category: 'food' }) },
  ] });
  const r = await assistantReply({ message: 'Plan day 2', itinerary: base(), history: [] });
  assert.equal(r.changes.length, 2);
  assert.ok(r.changes.every((c) => c.op === 'add' && c.activity.day === 2), 'every stop is on day 2');
  const lunch = r.changes.find((c) => /Lunch/.test(c.activity.activity));
  assert.equal(lunch.activity.time, '13:00'); assert.equal(lunch.activity.category, 'food');
  assert.match(r.reply, /overlapped/); assert.match(r.reply, /Meal times adjusted/);
});

test('assistant: changes outside the requested day are dropped, not applied', async () => {
  const { assistantReply } = await live();
  gemini({ reply: 'Done.', changes: [
    { op: 'add', reason: 'x', activity: act({ day: 1, activity: 'Spice farm', time: '13:00', endTime: '14:00' }) },
    { op: 'add', reason: 'x', activity: act({ day: 3, activity: 'Waterfall', time: '10:00', endTime: '12:00' }) },
    { op: 'remove', reason: 'x', index: 0 },
  ] });
  const r = await assistantReply({ message: 'Plan day 2', itinerary: base(), history: [] });
  assert.deepEqual(r.changes, []); assert.match(r.reply, /outside day 2/); assert.match(r.reply, /No valid change/);
});

test('assistant: an added stop with no day is dropped when the day is unclear (it is NOT moved to day 1)', async () => {
  const { assistantReply } = await live();
  gemini({ reply: 'Added.', changes: [{ op: 'add', reason: 'x', activity: { ...act({ activity: 'Museum', time: '13:00', endTime: '14:00' }), day: undefined } }] });
  const r = await assistantReply({ message: 'add a museum', itinerary: base(), history: [] });
  assert.deepEqual(r.changes, []); assert.match(r.reply, /without a usable day/);
});

test('assistant: "remove everything" asks for the scope and does not call the model; a named day removes only that day', async () => {
  const { assistantReply } = await live();
  const g = gemini({ reply: 'unused', changes: [] });
  const ask = await assistantReply({ message: 'remove everything', itinerary: base(), history: [] });
  assert.deepEqual(ask.changes, []); assert.equal(ask.needsScope, true); assert.match(ask.reply, /every day, or only some days/); assert.equal(g.calls, 0);
  const d2 = await assistantReply({ message: 'remove everything on day 2', itinerary: base(), history: [] });
  assert.deepEqual(d2.changes.map((c) => c.index), [2]);
  const all = await assistantReply({ message: 'remove all stops from every day', itinerary: base(), history: [] });
  assert.deepEqual(all.changes.map((c) => c.index), [0, 1, 2]);
  assert.equal(g.calls, 0, 'removals are built on the server, no model involved');
});

test('assistant: the label names the model that actually answered when a backup model was used', async () => {
  const { assistantReply } = await live();
  gemini(404, { reply: 'ok', changes: [] }); // main model not available, backup answers
  const r = await assistantReply({ message: 'hello', itinerary: base(), history: [] });
  assert.equal(r.meta.model, 'backup-model'); assert.equal(r.meta.fallback, true);
  gemini({ reply: 'ok', changes: [] });
  const r2 = await assistantReply({ message: 'hello', itinerary: base(), history: [] });
  assert.equal(r2.meta.model, 'main-model'); assert.equal(r2.meta.fallback, false);
});

test('demo assistant asks which day instead of silently choosing day 1', async () => {
  globalThis.fetch = realFetch;
  process.env.LLM_PROVIDER = 'demo';
  const { assistantReply } = await import('../services/llm.js');
  const r = await assistantReply({ message: 'add lunch', itinerary: base(), history: [] });
  assert.deepEqual(r.changes, []); assert.match(r.reply, /Which day/);
  const ok = await assistantReply({ message: 'add lunch on day 2', itinerary: base(), history: [] });
  assert.equal(ok.changes[0].activity.day, 2); assert.equal(ok.changes[0].activity.time, '13:00');
  delete process.env.LLM_PROVIDER;
});
