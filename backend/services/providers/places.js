// Points of interest and accommodation from OpenStreetMap through the Overpass API.
// This is real, community-maintained data: names, coordinates, tags. It has NO prices, availability or photos.
import { ProviderError, fetchJson, haversineKm, makeCache, makeCoalescer, makeThrottle } from './http.js';
import { nameScore } from './geocode.js';

// Fresh results are reused for 30 minutes. When every server is down we may fall back to an older answer (up to a week old)
// and the API says so (stale: true), so the page can show "saved results" instead of an error or a misleading empty list.
const FRESH_MS = 30 * 60_000;
const STALE_MAX_MS = 7 * 24 * 3600_000;
const cache = makeCache(300, FRESH_MS);
const coalesce = makeCoalescer();
const throttle = makeThrottle(600);
// Public Overpass servers are shared and often busy (502/504). OVERPASS_URL may list several, comma separated; they are tried in order.
const DEFAULT_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const configured = () => (process.env.OVERPASS_URL ? process.env.OVERPASS_URL.split(',').map((u) => u.trim()).filter(Boolean) : DEFAULT_URLS);
// A server that just failed goes to the back of the line for 3 minutes, so one broken server does not slow every search.
const COOLDOWN_MS = 3 * 60_000;
const failedAt = new Map();
// If .env lists only the public default servers (older .env files list one or three), the remaining public mirrors are added after them.
// A custom server (your own, or a local test server) is left exactly as configured.
const withMirrors = (list) => (list.every((u) => DEFAULT_URLS.includes(u)) ? [...list, ...DEFAULT_URLS.filter((u) => !list.includes(u))] : list);
export const overpassServers = () => withMirrors(configured());
const urls = () => {
  const all = withMirrors(configured());
  const ok = all.filter((u) => Date.now() - (failedAt.get(u) || 0) > COOLDOWN_MS);
  return [...ok, ...all.filter((u) => !ok.includes(u))];
};
// The server is told to give up after 20 s; we wait 25 s so its own answer ("runtime error: timeout") normally arrives before our abort.
const SERVER_TIMEOUT_S = 20;
const CLIENT_TIMEOUT_MS = () => Number(process.env.OVERPASS_TIMEOUT_MS) || 25_000;
const TOTAL_BUDGET_MS = () => Number(process.env.OVERPASS_BUDGET_MS) || 50_000;

// Returns { elements, stale, ageMs }. Identical simultaneous queries share one outside call.
function overpass(query) {
  const hit = cache.get(query);
  if (hit) return Promise.resolve({ elements: hit, stale: false });
  return coalesce(query, async () => {
    const body = `data=${encodeURIComponent(query)}`;
    const started = Date.now();
    let data, lastErr;
    for (const u of urls()) {
      if (Date.now() - started > TOTAL_BUDGET_MS()) break; // do not keep the visitor waiting while trying every server
      try {
        const d = await throttle(() => fetchJson(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*' }, body, timeoutMs: urls().length > 1 ? Math.min(CLIENT_TIMEOUT_MS(), 15_000) : CLIENT_TIMEOUT_MS(), label: 'The map data service' }));
        // Overpass reports a server-side timeout inside a 200 answer ("remark"); an empty list there is NOT "no places exist".
        if (d && /runtime error|timed out|out of memory/i.test(String(d.remark || '')) && !(Array.isArray(d.elements) && d.elements.length)) {
          throw new ProviderError('provider_unavailable', 'The map data service did not answer in time.', 504);
        }
        data = d;
        break;
      } catch (e) { lastErr = e; failedAt.set(u, Date.now()); console.warn(`[overpass] ${new URL(u).host}: ${e.message}`); } // busy or down: try the next server
    }
    if (!data) {
      const old = cache.getStale(query);
      if (old && old.ageMs < STALE_MAX_MS) { console.warn('[overpass] all servers failed; serving saved results'); return { elements: old.value, stale: true, ageMs: old.ageMs }; }
      throw lastErr || new ProviderError('provider_unavailable', 'The map data service did not answer in time.', 504);
    }
    if (!Array.isArray(data.elements)) throw new ProviderError('provider_bad_response', 'The map data service sent an unreadable answer.');
    cache.set(query, data.elements);
    return { elements: data.elements, stale: false };
  });
}

const pos = (e) => ({ lat: Number(e.lat ?? e.center?.lat), lng: Number(e.lon ?? e.center?.lon) });
// 15 km is plenty for "places near here"; larger circles are the main reason a public server runs out of time.
const clampR = (r) => Math.round(Math.min(15_000, Math.max(300, Number(r) || 5000)));

// ---- attractions -------------------------------------------------------------------------------
const attractionCategory = (t) => {
  if (t.natural || /beach|viewpoint/.test(t.tourism || '') || t.leisure === 'park') return 'nature';
  if (t.historic || /museum|gallery/.test(t.tourism || '') || t.amenity === 'place_of_worship') return 'culture';
  if (/theme_park|zoo|aquarium/.test(t.tourism || '')) return 'adventure';
  return 'sightseeing';
};

export async function attractionsNearDetailed({ lat, lng }, radiusM = 8000, limit = 24) {
  const r = clampR(radiusM);
  const q = `[out:json][timeout:${SERVER_TIMEOUT_S}];(
    nwr["tourism"~"^(attraction|viewpoint|museum|gallery|zoo|theme_park|aquarium)$"]["name"](around:${r},${lat},${lng});
    nwr["historic"~"^(monument|castle|fort|temple|archaeological_site|ruins|memorial|palace)$"]["name"](around:${r},${lat},${lng});
    nwr["natural"~"^(waterfall|peak|beach|cave_entrance|hot_spring)$"]["name"](around:${r},${lat},${lng});
  );out center tags 150;`;
  const { elements: els, stale, ageMs } = await overpass(q);
  const seen = new Set();
  const results = els
    .map((e) => ({ e, p: pos(e), t: e.tags || {} }))
    .filter(({ p, t }) => t.name && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    .filter(({ t }) => (seen.has(t.name.toLowerCase()) ? false : seen.add(t.name.toLowerCase())))
    .map(({ e, p, t }) => ({
      id: `${e.type[0]}${e.id}`, name: t.name.slice(0, 120), lat: p.lat, lng: p.lng, category: attractionCategory(t),
      description: (t.description || '').slice(0, 240), website: t.website || t['contact:website'] || '',
      notable: Boolean(t.wikipedia || t.wikidata), distanceKm: Math.round(haversineKm({ lat, lng }, p) * 10) / 10,
      source: 'OpenStreetMap',
    }))
    .sort((a, b) => Number(b.notable) - Number(a.notable) || a.distanceKm - b.distanceKm)
    .slice(0, limit);
  return { results, stale, ageMs };
}
export const attractionsNear = async (...args) => (await attractionsNearDetailed(...args)).results;

// ---- accommodation -----------------------------------------------------------------------------
export const STAY_TYPES = ['hotel', 'resort', 'homestay', 'hostel', 'guest_house', 'lodge', 'apartment'];
const stayType = (t) => {
  if (t.leisure === 'resort' || t.resort === 'yes') return 'resort';
  const tourism = t.tourism;
  if (tourism === 'hostel') return 'hostel';
  if (tourism === 'guest_house' && /home\s?stay/i.test(`${t.name || ''} ${t.guest_house || ''}`)) return 'homestay';
  if (tourism === 'guest_house') return 'guest_house';
  if (tourism === 'motel' || tourism === 'chalet' || tourism === 'hut') return 'lodge';
  if (tourism === 'apartment') return 'apartment';
  if (tourism === 'hotel') return 'hotel';
  return null;
};
const yes = (v) => v === 'yes' || v === 'wlan' || v === 'wired';
const amenities = (t) => [
  yes(t.internet_access) && 'Wi-Fi', yes(t.air_conditioning) && 'Air conditioning', yes(t.swimming_pool) && 'Swimming pool',
  (yes(t.parking) || t.parking) && 'Parking', t.breakfast === 'yes' && 'Breakfast', yes(t.wheelchair) && 'Wheelchair access',
].filter(Boolean);
const address = (t) => [t['addr:housenumber'], t['addr:street'], t['addr:suburb'] || t['addr:neighbourhood'], t['addr:city'] || t['addr:town'] || t['addr:village'], t['addr:postcode']].filter(Boolean).join(', ');

export async function staysNearDetailed({ lat, lng }, { radiusM = 5000, types = [], limit = 40 } = {}) {
  const r = clampR(radiusM);
  const q = `[out:json][timeout:${SERVER_TIMEOUT_S}];(
    nwr["tourism"~"^(hotel|hostel|guest_house|motel|chalet|hut|apartment)$"](around:${r},${lat},${lng});
    nwr["leisure"="resort"](around:${r},${lat},${lng});
  );out center tags 200;`;
  const { elements: els, stale, ageMs } = await overpass(q);
  const want = new Set(types.filter((t) => STAY_TYPES.includes(t)));
  const stays = els
    .map((e) => ({ e, p: pos(e), t: e.tags || {} }))
    .filter(({ p, t }) => t.name && Number.isFinite(p.lat) && Number.isFinite(p.lng) && stayType(t))
    .map(({ e, p, t }) => ({
      id: `${e.type[0]}${e.id}`, name: t.name.slice(0, 120), type: stayType(t), lat: p.lat, lng: p.lng,
      address: address(t), stars: Number(t.stars) > 0 && Number(t.stars) <= 5 ? Number(t.stars) : null,
      amenities: amenities(t), website: t.website || t['contact:website'] || '', phone: t.phone || t['contact:phone'] || '',
      distanceKm: Math.round(haversineKm({ lat, lng }, p) * 10) / 10, source: 'OpenStreetMap',
    }))
    .filter((s) => !want.size || want.has(s.type))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
  return { stays, stale, ageMs };
}
export const staysNear = async (...args) => (await staysNearDetailed(...args)).stays;

// ---- one stop: what OpenStreetMap actually records about it -----------------------------------------
// Used by the place-details panel. Only tags that are really on the map object are returned; nothing is filled in.
// A map object counts as "this stop" only when its name closely matches and it is near the pinned position.
export async function osmDetailsAt({ lat, lng }, name) {
  const q = `[out:json][timeout:${SERVER_TIMEOUT_S}];nwr["name"](around:150,${lat},${lng});out center tags 40;`;
  const { elements, stale } = await overpass(q);
  const best = elements
    .map((e) => ({ e, t: e.tags || {}, p: pos(e) }))
    .filter(({ t, p }) => t.name && Number.isFinite(p.lat))
    .map((x) => ({ ...x, score: nameScore(name, x.t.name) }))
    .filter((x) => x.score >= 0.8)
    .sort((a, b) => b.score - a.score || haversineKm({ lat, lng }, a.p) - haversineKm({ lat, lng }, b.p))[0];
  if (!best) return { found: false, stale };
  const { e, t } = best;
  return {
    found: true, stale, id: `${e.type[0]}${e.id}`, mapUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`, name: t.name,
    kind: t.tourism || t.historic || t.natural || t.amenity || t.leisure || '', description: (t.description || '').slice(0, 300),
    address: address(t), website: t.website || t['contact:website'] || '', phone: t.phone || t['contact:phone'] || '',
    openingHours: t.opening_hours || '', wikipedia: t.wikipedia || '', stars: Number(t.stars) > 0 && Number(t.stars) <= 5 ? Number(t.stars) : null,
    amenities: amenities(t), // only the facilities someone mapped; an empty list means "not recorded", not "none"
  };
}
