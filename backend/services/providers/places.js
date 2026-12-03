// Points of interest and accommodation from OpenStreetMap through the Overpass API.
// This is real, community-maintained data: names, coordinates, tags. It has NO prices, availability or photos.
import { ProviderError, fetchJson, haversineKm, makeCache, makeThrottle } from './http.js';

const cache = makeCache(300, 30 * 60_000);
const throttle = makeThrottle(600);
const url = () => process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';

async function overpass(query) {
  const hit = cache.get(query);
  if (hit) return hit;
  const body = `data=${encodeURIComponent(query)}`;
  const data = await throttle(() => fetchJson(url(), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, timeoutMs: 25_000, label: 'The map data service' }));
  if (!Array.isArray(data.elements)) throw new ProviderError('provider_bad_response', 'The map data service sent an unreadable answer.');
  return cache.set(query, data.elements);
}

const pos = (e) => ({ lat: Number(e.lat ?? e.center?.lat), lng: Number(e.lon ?? e.center?.lon) });
const clampR = (r) => Math.round(Math.min(30_000, Math.max(300, Number(r) || 5000)));

// ---- attractions -------------------------------------------------------------------------------
const attractionCategory = (t) => {
  if (t.natural || /beach|viewpoint/.test(t.tourism || '') || t.leisure === 'park') return 'nature';
  if (t.historic || /museum|gallery/.test(t.tourism || '') || t.amenity === 'place_of_worship') return 'culture';
  if (/theme_park|zoo|aquarium/.test(t.tourism || '')) return 'adventure';
  return 'sightseeing';
};

export async function attractionsNear({ lat, lng }, radiusM = 8000, limit = 24) {
  const r = clampR(radiusM);
  const q = `[out:json][timeout:20];(
    nwr["tourism"~"^(attraction|viewpoint|museum|gallery|zoo|theme_park|aquarium)$"]["name"](around:${r},${lat},${lng});
    nwr["historic"~"^(monument|castle|fort|temple|archaeological_site|ruins|memorial|palace)$"]["name"](around:${r},${lat},${lng});
    nwr["natural"~"^(waterfall|peak|beach|cave_entrance|hot_spring)$"]["name"](around:${r},${lat},${lng});
  );out center tags 150;`;
  const els = await overpass(q);
  const seen = new Set();
  return els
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
}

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

export async function staysNear({ lat, lng }, { radiusM = 5000, types = [], limit = 40 } = {}) {
  const r = clampR(radiusM);
  const q = `[out:json][timeout:20];(
    nwr["tourism"~"^(hotel|hostel|guest_house|motel|chalet|hut|apartment)$"](around:${r},${lat},${lng});
    nwr["leisure"="resort"](around:${r},${lat},${lng});
  );out center tags 200;`;
  const els = await overpass(q);
  const want = new Set(types.filter((t) => STAY_TYPES.includes(t)));
  return els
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
}
