// Place search (geocoding). Default: OpenStreetMap Nominatim. Alternative: Geoapify (free API key, higher limits).
//   GEOCODER=nominatim | geoapify
// Nominatim's public server has a usage policy: identify your app (PROVIDER_CONTACT), at most 1 request/second,
// and no search-as-you-type. This module throttles and caches to stay inside it; for real traffic use Geoapify
// or host your own Nominatim.
import { ProviderError, fetchJson, makeCache, makeThrottle } from './http.js';

const cache = makeCache(1000, 24 * 3600_000);
const throttle = makeThrottle(1100);
const provider = () => (process.env.GEOCODER || 'nominatim').toLowerCase();
export const geocoderInfo = () => ({ provider: provider(), configured: provider() === 'geoapify' ? Boolean(process.env.GEOAPIFY_API_KEY) : true });

const KIND = { city: 'City', town: 'Town', village: 'Village', hamlet: 'Village', suburb: 'Area', state: 'State', country: 'Country', island: 'Island', beach: 'Beach', attraction: 'Attraction', peak: 'Peak', locality: 'Area', county: 'District', district: 'District' };

const fromNominatim = (r) => {
  const a = r.address || {};
  const name = r.name || a[r.addresstype] || String(r.display_name || '').split(',')[0];
  const kind = KIND[r.addresstype] || KIND[r.type] || r.addresstype || r.type || 'Place';
  return {
    id: `${String(r.osm_type || 'n')[0]}${r.osm_id}`,
    name: String(name).slice(0, 80),
    displayName: String(r.display_name || name).slice(0, 200),
    lat: Number(r.lat), lng: Number(r.lon),
    country: a.country || '', region: a.state || a.state_district || a.county || '',
    kind, source: 'OpenStreetMap Nominatim', importance: Number(r.importance) || 0,
  };
};

const fromGeoapify = (r) => ({
  id: `g${r.place_id}`.slice(0, 80),
  name: String(r.name || r.city || r.formatted || '').slice(0, 80),
  displayName: String(r.formatted || r.name || '').slice(0, 200),
  lat: Number(r.lat), lng: Number(r.lon),
  country: r.country || '', region: r.state || r.county || '',
  kind: KIND[r.result_type] || r.result_type || 'Place', source: 'Geoapify', importance: Number(r.rank?.importance) || 0,
});

// How closely a result's name matches what the traveller typed. Geocoders return their best FUZZY guess, which can be a different
// place with a similar name (typing "Sakleshpur" can return "Sukleshwar"). We never hide such a result, but we label it.
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const editDistance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const tmp = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = tmp; }
  }
  return row[b.length];
};
export const nameScore = (query, name) => {
  const q = plain(String(query).split(',')[0]), n = plain(name);
  if (!q || !n) return 0;
  if (q === n) return 1;
  return Math.max(0, 1 - editDistance(q, n) / Math.max(q.length, n.length));
};
export const matchKind = (score) => (score >= 0.999 ? 'exact' : score >= 0.8 ? 'close' : 'different');

export async function searchPlaces(query, { limit = 8 } = {}) {
  const q = String(query || '').trim().slice(0, 100);
  if (q.length < 2) return [];
  const key = `${provider()}:${q.toLowerCase()}:${limit}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let list;
  if (provider() === 'geoapify') {
    if (!process.env.GEOAPIFY_API_KEY) throw new ProviderError('provider_not_configured', 'GEOCODER=geoapify needs GEOAPIFY_API_KEY in backend/.env.', 503);
    const url = `${process.env.GEOAPIFY_URL || 'https://api.geoapify.com'}/v1/geocode/search?text=${encodeURIComponent(q)}&format=json&limit=${limit}&lang=en&apiKey=${process.env.GEOAPIFY_API_KEY}`;
    list = ((await fetchJson(url, { label: 'The place search service' })).results || []).map(fromGeoapify);
  } else {
    const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
    const url = `${base}/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=${limit}&accept-language=en`;
    list = (await throttle(() => fetchJson(url, { label: 'The place search service' }))).map(fromNominatim);
  }
  list = list.filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => ({ ...p, match: matchKind(nameScore(q, p.name)) }));
  // Better name matches first; within the same level the provider's own ranking is kept (Array.sort is stable).
  const rank = { exact: 0, close: 1, different: 2 };
  list.sort((a, b) => rank[a.match] - rank[b.match]);
  return cache.set(key, list);
}

export async function lookupPlace(id) {
  if (provider() !== 'nominatim' || !/^[nwr]\d+$/.test(id)) return null;
  const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
  const url = `${base}/lookup?osm_ids=${id[0].toUpperCase()}${id.slice(1)}&format=jsonv2&addressdetails=1&accept-language=en`;
  const rows = await throttle(() => fetchJson(url, { label: 'The place search service' }));
  return rows[0] ? fromNominatim(rows[0]) : null;
}
