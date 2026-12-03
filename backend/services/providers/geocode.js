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
  list = list.filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  return cache.set(key, list);
}

export async function lookupPlace(id) {
  if (provider() !== 'nominatim' || !/^[nwr]\d+$/.test(id)) return null;
  const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
  const url = `${base}/lookup?osm_ids=${id[0].toUpperCase()}${id.slice(1)}&format=jsonv2&addressdetails=1&accept-language=en`;
  const rows = await throttle(() => fetchJson(url, { label: 'The place search service' }));
  return rows[0] ? fromNominatim(rows[0]) : null;
}
