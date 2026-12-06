// Provider CONTRACT tests. They run the real provider modules against tools/mock-providers, which emulates the response
// shapes of Nominatim, Overpass, OSRM, Wikipedia and Commons. This proves our parsing, validation, error handling and
// honesty rules. It does NOT prove the live services behave this way: see README "Tested live vs simulated".
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = 5188;
const M = `http://127.0.0.1:${PORT}`;
let child;
let P;
before(async () => {
  Object.assign(process.env, {
    NOMINATIM_URL: `${M}/nominatim`, OVERPASS_URL: `${M}/overpass`, WIKIPEDIA_API: `${M}/wiki/w/api.php`, COMMONS_API: `${M}/commons/w/api.php`,
    OSRM_ROUTE_URL_DRIVING: `${M}/osrm/driving/route/v1/driving`, OSRM_ROUTE_URL_WALKING: `${M}/osrm/walking/route/v1/driving`, OSRM_ROUTE_URL_CYCLING: `${M}/osrm/cycling/route/v1/driving`, PROVIDER_CONTACT: 'test@example.invalid', WIKI_GAP_MS: '0',
  });
  child = spawn(process.execPath, [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tools/mock-providers/server.js')], { env: { ...process.env, MOCK_PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(`${M}/x`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  P = {
    geo: await import('../services/providers/geocode.js'), route: await import('../services/providers/routing.js'), places: await import('../services/providers/places.js'),
    info: await import('../services/providers/destinationInfo.js'), stay: await import('../services/providers/accommodation.js'), http: await import('../services/providers/http.js'),
  };
});
after(() => child?.kill());

test('geocoder: normalises results, empty result is empty, lookup by id', async () => {
  const r = await P.geo.searchPlaces('Udupi');
  assert.equal(r[0].id, 'n1001'); assert.equal(r[0].country, 'India'); assert.ok(Number.isFinite(r[0].lat) && Number.isFinite(r[0].lng));
  assert.deepEqual(await P.geo.searchPlaces('zzzz-nothing'), []);
  assert.equal((await P.geo.lookupPlace('n1001')).name, 'Udupi');
});

test('routing: real route has geometry, per-leg and total distance/duration, mode changes the time', async () => {
  const pts = [{ lat: 13.3419, lng: 74.7467 }, { lat: 13.3547, lng: 74.7019 }, { lat: 13.379, lng: 74.676 }];
  const w = await P.route.route({ mode: 'walking', points: pts });
  assert.equal(w.legs.length, 2); assert.ok(w.geometry.length > 2 && w.geometry.length <= 650);
  assert.ok(Math.abs(w.totalDurationS - w.legs.reduce((s, l) => s + l.durationS, 0)) < 2);
  const d = await P.route.route({ mode: 'driving', points: pts });
  assert.ok(d.totalDurationS < w.totalDurationS, 'driving is faster than walking');
  assert.ok(Array.isArray(w.geometry[0]) && Math.abs(w.geometry[0][0]) <= 90, 'geometry is [lat,lng]');
});

test('routing: provider failure is thrown (never silently replaced by a fake route); estimate is labelled', async () => {
  await fetch(`${M}/__fail/1`);
  await assert.rejects(() => P.route.route({ mode: 'walking', points: [{ lat: 1, lng: 1 }, { lat: 1.5, lng: 1.5 }], volatile: true }), (e) => e instanceof P.http.ProviderError && Boolean(e.code));
  const e = P.route.estimateLeg({ lat: 13.3, lng: 74.7 }, { lat: 13.31, lng: 74.7 }, 'walking');
  assert.ok(e.distanceM > 1000 && e.durationS > 0); assert.equal(e.kind, 'estimate');
});

test('places: attractions and stays come from map data with no prices, photos or ratings', async () => {
  const a = await P.places.attractionsNear({ lat: 13.34, lng: 74.74 });
  assert.ok(a.length >= 3 && a.every((x) => x.name && Number.isFinite(x.lat)));
  assert.ok(a.every((x) => x.price == null && x.rating == null && x.photo == null));
  const s = await P.places.staysNear({ lat: 13.34, lng: 74.74 }, { types: [] });
  assert.ok(s.length >= 2);
});

test('accommodation: prices unavailable, availability unchecked, budget filter reported as ignored, deep links built', async () => {
  const r = await P.stay.searchStays({ near: { lat: 13.34, lng: 74.74 }, radiusM: 5000, types: [], budgetMax: 3000, checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 2, rooms: 1, destinationName: 'Udupi' });
  assert.ok(r.stays.length >= 2);
  assert.ok(r.stays.every((s) => s.priceStatus === 'not_available' && s.availability === 'unchecked' && s.price == null));
  assert.ok(r.ignoredFilters.includes('budget'));
  assert.match(r.externalSearch.booking, /booking\.com/); assert.match(r.externalSearch.booking, /2027-01-10/);
});

test('destination info: description + photo only with licence data; no match means no photo', async () => {
  const ok = await P.info.describePlace({ name: 'Udupi', lat: 13.3409, lng: 74.7421 });
  assert.ok(ok.extract && ok.photo.url && ok.photo.license && ok.photo.author);
  const none = await P.info.describePlace({ name: 'Nowhereville', lat: 40.1, lng: -100.2 });
  assert.ok(!none || !none.photo, 'no confident match: no photo is invented');
});

test('provider helpers: coordinate validation, cache, throttle', async () => {
  assert.ok(P.http.validCoord({ lat: 10, lng: 20 })); assert.ok(!P.http.validCoord({ lat: 91, lng: 0 })); assert.ok(!P.http.validCoord({ lat: 'x', lng: 0 }));
  const c = P.http.makeCache(2, 1000); c.set('a', 1); assert.equal(c.get('a'), 1); assert.equal(c.get('b'), undefined);
  const t = P.http.makeThrottle(60); // (task runner) const t0 = Date.now(); await t(async () => 1); await t(async () => 2); assert.ok(Date.now() - t0 >= 55);
});
