import { route, routingInfo } from '../services/providers/routing.js';
import { searchStays, accommodationInfo } from '../services/providers/accommodation.js';
import { validCoord } from '../services/providers/http.js';
import { ProviderError } from '../services/providers/http.js';

export const routeStatus = (_req, res) => res.json({ routing: routingInfo(), accommodation: accommodationInfo() });

// POST /api/route { mode, points:[{lat,lng}], fromCurrentLocation? }
export const getRoute = async (req, res) => {
  const { mode, points, fromCurrentLocation } = req.body || {};
  res.json(await route({ mode, points, volatile: Boolean(fromCurrentLocation) }));
};

// GET /api/stays?lat=&lng=&radius=&types=hotel,hostel&checkIn=&checkOut=&guests=&rooms=&name=&refLat=&refLng=
export const stays = async (req, res) => {
  const q = req.query;
  const near = { lat: Number(q.lat), lng: Number(q.lng) };
  if (!validCoord(near)) throw new ProviderError('bad_request', 'Send lat and lng for the area to search.', 400);
  const reference = validCoord({ lat: Number(q.refLat), lng: Number(q.refLng) }) && q.refLat !== undefined ? { lat: Number(q.refLat), lng: Number(q.refLng) } : null;
  res.json(await searchStays({
    near, radiusM: Number(q.radius) || 5000, types: String(q.types || '').split(',').filter(Boolean),
    destinationName: String(q.name || '').slice(0, 80), checkIn: q.checkIn, checkOut: q.checkOut, guests: q.guests, rooms: q.rooms,
    budgetMin: q.budgetMin, budgetMax: q.budgetMax, reference,
  }));
};
