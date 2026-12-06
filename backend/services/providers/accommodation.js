// Accommodation discovery behind a provider interface.
//
// What exists today ("osm" provider):
//   - Real properties from OpenStreetMap (name, type, location, stars, amenities, website, phone).
//   - NO prices, NO availability, NO ratings, NO photos. The API says so explicitly in every response
//     (priceStatus: 'not_available', availability: 'unchecked') and the UI shows it.
//   - Deep links that open the traveller's dates and guests on external booking sites. SpotRoute does not check or
//     show prices there; we make that clear to the user.
//
// What a live-rates provider needs (not implemented, no credentials available):
//   Amadeus Self-Service was shut down in July 2026, so it is not an option. Remaining routes need a commercial
//   agreement: Booking.com Demand API (approved affiliate partners), Expedia Group Rapid API (partner contract),
//   or a hotel aggregator such as Hotelbeds / RateHawk. To add one: create a function with the same output shape
//   as `search` below that fills `price` ({ amount, currency, nights, guests, rooms, conditions }), set
//   priceStatus 'live', and register it in PROVIDERS. Never fill price with estimates.
import { ProviderError, haversineKm } from './http.js';
import { STAY_TYPES, staysNearDetailed } from './places.js';

const ymd = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(new Date(s).getTime()) ? s : '');

export const externalLinks = ({ name, checkIn, checkOut, guests = 2, rooms = 1 }) => {
  const q = encodeURIComponent(name);
  const dates = checkIn && checkOut ? `&checkin=${checkIn}&checkout=${checkOut}` : '';
  return {
    booking: `https://www.booking.com/searchresults.html?ss=${q}${dates}&group_adults=${guests}&no_rooms=${rooms}`,
    google: `https://www.google.com/travel/search?q=${encodeURIComponent(`hotels in ${name}`)}`,
  };
};

const osm = {
  id: 'osm',
  label: 'OpenStreetMap',
  live: false,
  async search({ near, radiusM, types, destinationName, checkIn, checkOut, guests, rooms }) {
    const { stays, stale, ageMs } = await staysNearDetailed(near, { radiusM, types });
    return { stale, ageMs, stays: stays.map((s) => ({
      ...s,
      photo: null, rating: null, price: null, priceStatus: 'not_available', availability: 'unchecked',
      links: { website: s.website, ...externalLinks({ name: `${s.name} ${destinationName || ''}`.trim(), checkIn, checkOut, guests, rooms }) },
    })) };
  },
};

const PROVIDERS = { osm };
export const accommodationInfo = () => {
  const id = (process.env.ACCOMMODATION_PROVIDER || 'osm').toLowerCase();
  const p = PROVIDERS[id];
  return { provider: id, configured: Boolean(p), live: Boolean(p?.live), prices: Boolean(p?.live), note: p?.live ? '' : 'Prices and availability are not available from this source. Check them on the property or booking site.' };
};

export async function searchStays(params) {
  const id = (process.env.ACCOMMODATION_PROVIDER || 'osm').toLowerCase();
  const provider = PROVIDERS[id];
  if (!provider) throw new ProviderError('provider_not_configured', `ACCOMMODATION_PROVIDER "${id}" is not implemented. Use "osm" or add a provider.`, 503);
  const checkIn = ymd(params.checkIn), checkOut = ymd(params.checkOut);
  const types = (params.types || []).filter((t) => STAY_TYPES.includes(t));
  const guests = Math.min(20, Math.max(1, Math.round(Number(params.guests) || 2)));
  const rooms = Math.min(10, Math.max(1, Math.round(Number(params.rooms) || 1)));
  const found = await provider.search({ ...params, types, checkIn, checkOut, guests, rooms });
  let stays = found.stays;
  const ignored = [];
  if (params.budgetMin || params.budgetMax) ignored.push('budget'); // no prices, so a price filter cannot be honoured
  if (params.reference) stays = stays.map((s) => ({ ...s, distanceFromReferenceKm: Math.round(haversineKm(params.reference, s) * 10) / 10 })).sort((a, b) => a.distanceFromReferenceKm - b.distanceFromReferenceKm);
  return {
    provider: provider.id, source: provider.label, live: provider.live,
    stale: Boolean(found.stale), savedMinutesAgo: found.stale ? Math.round((found.ageMs || 0) / 60_000) : null, // true = the map service is down and these are saved results
    query: { checkIn, checkOut, guests, rooms, types },
    appliedFilters: ['location', 'radius', ...(types.length ? ['type'] : []), ...(params.reference ? ['distance from stop'] : [])],
    ignoredFilters: ignored,
    notice: provider.live ? '' : 'Prices, ratings and availability are not provided by this source. Use the links to check them on the property or booking site.',
    externalSearch: externalLinks({ name: params.destinationName || 'this area', checkIn, checkOut, guests, rooms }),
    stays,
  };
}
