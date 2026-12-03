// Real routes between stops. Providers:
//   ROUTING_PROVIDER=osrm (default)  Open Source Routing Machine. One server per travel mode (URLs below).
//   ROUTING_PROVIDER=ors             OpenRouteService (free API key, 2,000 requests/day on the free plan).
// The public OSRM servers are community demos with a fair-use policy: fine for development, not for production.
// Self-host OSRM or use ORS before real traffic. We never invent a route: on failure the caller gets an error
// and the app shows straight lines labelled as "not a route".
import { ProviderError, fetchJson, makeCache, validCoord, haversineKm } from './http.js';

export const MODES = ['walking', 'driving', 'cycling'];
const cache = makeCache(500, 6 * 3600_000);
const provider = () => (process.env.ROUTING_PROVIDER || 'osrm').toLowerCase();
export const routingInfo = () => ({ provider: provider(), configured: provider() !== 'ors' || Boolean(process.env.ORS_API_KEY), modes: MODES });

const osrmBase = (mode) => ({
  driving: process.env.OSRM_ROUTE_URL_DRIVING || 'https://router.project-osrm.org/route/v1/driving',
  walking: process.env.OSRM_ROUTE_URL_WALKING || 'https://routing.openstreetmap.de/routed-foot/route/v1/driving',
  cycling: process.env.OSRM_ROUTE_URL_CYCLING || 'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
}[mode]);

// Keep geometry light for the browser: at most ~600 points, as [lat, lng].
const thin = (coords) => {
  const step = Math.max(1, Math.ceil(coords.length / 600));
  const out = coords.filter((_, i) => i % step === 0).map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
  const last = coords[coords.length - 1];
  if (last) out.push([Math.round(last[1] * 1e5) / 1e5, Math.round(last[0] * 1e5) / 1e5]);
  return out;
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

async function viaOsrm(mode, pts) {
  const path = pts.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const d = await fetchJson(`${osrmBase(mode)}/${path}?overview=full&geometries=geojson&steps=false`, { label: 'The routing service' });
  if (d.code === 'NoRoute') throw new ProviderError('no_route', `No ${mode} route exists between these stops.`, 422);
  const r = d.routes?.[0];
  if (d.code !== 'Ok' || !r || !Array.isArray(r.legs) || !r.geometry?.coordinates) throw new ProviderError('provider_bad_response', 'The routing service sent an unreadable answer.');
  return { legs: r.legs.map((l) => ({ distanceM: Math.round(num(l.distance) ?? 0), durationS: Math.round(num(l.duration) ?? 0) })), geometry: thin(r.geometry.coordinates), provider: 'osrm' };
}

async function viaOrs(mode, pts) {
  if (!process.env.ORS_API_KEY) throw new ProviderError('provider_not_configured', 'ROUTING_PROVIDER=ors needs ORS_API_KEY in backend/.env.', 503);
  const profile = { walking: 'foot-walking', driving: 'driving-car', cycling: 'cycling-regular' }[mode];
  const d = await fetchJson(`${process.env.ORS_URL || 'https://api.openrouteservice.org'}/v2/directions/${profile}/geojson`, {
    method: 'POST', headers: { Authorization: process.env.ORS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: pts.map((p) => [p.lng, p.lat]) }), label: 'The routing service',
  });
  const f = d.features?.[0];
  if (!f?.geometry?.coordinates || !Array.isArray(f.properties?.segments)) throw new ProviderError('provider_bad_response', 'The routing service sent an unreadable answer.');
  return { legs: f.properties.segments.map((s) => ({ distanceM: Math.round(num(s.distance) ?? 0), durationS: Math.round(num(s.duration) ?? 0) })), geometry: thin(f.geometry.coordinates), provider: 'ors' };
}

export async function route({ mode = 'walking', points, volatile = false }) {
  if (!MODES.includes(mode)) throw new ProviderError('bad_request', `Travel mode must be one of ${MODES.join(', ')}.`, 400);
  if (!Array.isArray(points) || points.length < 2 || points.length > 25) throw new ProviderError('bad_request', 'Send between 2 and 25 points.', 400);
  const pts = points.map((p) => ({ lat: Number(p?.lat), lng: Number(p?.lng) }));
  if (!pts.every(validCoord)) throw new ProviderError('bad_request', 'Every point needs a valid latitude and longitude.', 400);
  const key = `${provider()}:${mode}:${pts.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|')}`;
  // A route that starts at the traveller's own position is never cached: we keep no location history.
  if (!volatile) { const hit = cache.get(key); if (hit) return { ...hit, cached: true }; }
  const out = provider() === 'ors' ? await viaOrs(mode, pts) : await viaOsrm(mode, pts);
  if (out.legs.length !== pts.length - 1) throw new ProviderError('provider_bad_response', 'The routing service returned the wrong number of legs.');
  const result = {
    ...out, mode, kind: 'route', // 'route' = computed along roads or paths, as opposed to a straight-line estimate
    totalDistanceM: out.legs.reduce((s, l) => s + l.distanceM, 0), totalDurationS: out.legs.reduce((s, l) => s + l.durationS, 0),
  };
  if (!volatile) cache.set(key, result);
  return result;
}

// Clearly-labelled fallback for the UI when no routing service answers: straight-line distance and a
// walking/driving speed assumption. Never presented as a real route.
const SPEED_KMH = { walking: 4.5, cycling: 14, driving: 30 };
export const estimateLeg = (a, b, mode = 'walking') => {
  const km = haversineKm(a, b) * 1.3; // roads are longer than the crow flies; 1.3 is a common rule of thumb
  return { distanceM: Math.round(km * 1000), durationS: Math.round((km / SPEED_KMH[mode]) * 3600), kind: 'estimate' };
};
