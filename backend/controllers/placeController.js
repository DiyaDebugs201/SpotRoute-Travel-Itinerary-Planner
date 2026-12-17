// Destination discovery. Curated destinations (data/destinations.js) are featured content; anything else comes
// from a real geocoder. Descriptions and photos come from Wikipedia/Commons and are cached in the Place collection.
import mongoose from 'mongoose';
import Place from '../models/Place.js';
import { destinations, bySlug, findByName } from '../data/destinations.js';
import { lookupPlace, searchPlaces, geocoderInfo } from '../services/providers/geocode.js';
import { describePlace } from '../services/providers/destinationInfo.js';
import { attractionsNearDetailed, osmDetailsAt } from '../services/providers/places.js';
import { haversineKm, validCoord } from '../services/providers/http.js';
import crypto from 'node:crypto';

const centroid = (d) => ({ lat: d.spots.reduce((s, x) => s + x.lat, 0) / d.spots.length, lng: d.spots.reduce((s, x) => s + x.lng, 0) / d.spots.length });
const WEEK = 7 * 24 * 3600_000;

const curatedFor = (p) => {
  const d = findByName(p.name);
  if (!d) return null;
  return haversineKm(p, centroid(d)) <= 60 ? d : null; // "Goa" the place, not another town with Goa in its name
};

// After Wikipedia says "slow down" we stop asking for 10 minutes (instead of failing once per destination and extending the block).
let wikiBlockedUntil = 0;
const INFO_VERSION = 2;
const ensureInfo = async (doc) => {
  if (doc.infoCheckedAt && doc.infoVersion === INFO_VERSION && Date.now() - doc.infoCheckedAt.getTime() < WEEK) return doc.info;
  if (Date.now() < wikiBlockedUntil) return doc.info;
  try {
    const cur = doc.key.startsWith('curated:') ? destinations.find((d) => d.slug === doc.key.slice(8)) : curatedFor(doc);
    doc.info = await describePlace({ name: doc.name, lat: doc.lat, lng: doc.lng, aliases: cur?.wikiTitles });
    doc.infoCheckedAt = new Date();
    doc.infoVersion = INFO_VERSION;
    doc.markModified('info');
    await doc.save();
  } catch (e) {
    if (e.code === 'provider_rate_limited') {
      wikiBlockedUntil = Date.now() + 10 * 60_000;
      console.warn('[destination info] Wikipedia is rate limiting this server; pausing lookups for 10 minutes. Set PROVIDER_CONTACT in backend/.env so Wikimedia can identify the app.');
    } else console.error('[destination info]', doc.key, e.message); // keep serving what we have; try again next view
  }
  return doc.info;
};

const placeOut = (p) => ({ id: p.key, name: p.name, displayName: p.displayName, lat: p.lat, lng: p.lng, country: p.country, region: p.region, kind: p.kind, source: p.source });

export const search = async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ query: q, results: [], curated: [] });
  const curated = destinations.filter((d) => d.name.toLowerCase().includes(q.toLowerCase()) || d.region.toLowerCase().includes(q.toLowerCase()))
    .map((d) => ({ slug: d.slug, name: d.name, region: d.region, country: d.country, tagline: d.tagline }));
  const results = await searchPlaces(q);
  // Store results so a destination page can be reopened by id later.
  await Promise.all(results.map((r) => Place.updateOne({ key: r.id }, { $set: { name: r.name, displayName: r.displayName, lat: r.lat, lng: r.lng, country: r.country, region: r.region, kind: r.kind, source: r.source, expiresAt: new Date(Date.now() + 60 * 24 * 3600_000) } }, { upsert: true }).catch(() => {})));
  // exactMatch tells the page whether anything really carries the name that was typed, so it can say "no exact match" honestly.
  res.json({ query: q, provider: geocoderInfo().provider, results, curated, exactMatch: results.some((r) => r.match === 'exact' || r.match === 'close') });
};

export const detail = async (req, res) => {
  const key = String(req.params.id).slice(0, 80);
  let doc = await Place.findOne({ key });
  if (!doc && /^[nwr]\d+$/.test(key)) {
    const found = await lookupPlace(key);
    if (found) doc = await Place.findOneAndUpdate({ key }, { $set: { name: found.name, displayName: found.displayName, lat: found.lat, lng: found.lng, country: found.country, region: found.region, kind: found.kind, source: found.source } }, { upsert: true, new: true });
  }
  if (!doc) return res.status(404).json({ message: 'We could not find that place. Search for it again.' });
  const info = await ensureInfo(doc);
  const curated = curatedFor(doc);
  res.json({ place: placeOut(doc), info, curated: curated ? curatedOut(curated) : null });
};

export const attractions = async (req, res) => {
  const doc = await Place.findOne({ key: String(req.params.id).slice(0, 80) });
  if (!doc) return res.status(404).json({ message: 'We could not find that place. Search for it again.' });
  const { results, stale, ageMs } = await attractionsNearDetailed({ lat: doc.lat, lng: doc.lng }, Number(req.query.radius) || 8000);
  res.json({ source: 'OpenStreetMap', results, stale: Boolean(stale), savedMinutesAgo: stale ? Math.round((ageMs || 0) / 60_000) : null });
};

// Details for one stop of an itinerary (the panel that opens when a stop's name is clicked). Everything returned comes from a
// named source: Wikipedia (only for a title that matches the stop's name) and the OpenStreetMap object at that spot.
// If neither knows the place, the response says so; we never fill the gaps.
export const stopDetails = async (req, res) => {
  const q = req.query;
  const point = { lat: Number(q.lat), lng: Number(q.lng) };
  const name = String(q.name || '').trim().slice(0, 120);
  if (!name || !validCoord(point)) return res.status(400).json({ message: 'Send the stop name and its map position.' });
  const key = `stop:${crypto.createHash('sha1').update(`${point.lat.toFixed(3)},${point.lng.toFixed(3)}:${name.toLowerCase()}`).digest('hex').slice(0, 20)}`;
  const doc = await Place.findOneAndUpdate({ key }, { $setOnInsert: { name, displayName: name, lat: point.lat, lng: point.lng, country: '', region: '', kind: 'Stop', source: 'stop', expiresAt: new Date(Date.now() + 30 * 24 * 3600_000) } }, { upsert: true, new: true });
  const info = await ensureInfo(doc);
  let osm = null, osmError = '';
  try { osm = await osmDetailsAt(point, name); } catch (e) { osmError = e.message; console.warn('[stop details]', e.message); }
  res.json({ place: { name, lat: point.lat, lng: point.lng }, info, osm, osmError });
};

// ---- curated destinations (featured content) ---------------------------------------------------
const curatedOut = ({ spots, ...d }) => ({ ...d, spots });
const summary = ({ spots, ...d }, photo) => ({ ...d, spotCount: spots.length, photo: photo || null });

const photoMap = async () => {
  if (mongoose.connection.readyState !== 1) return new Map(); // list still works while the database is down; photos just fall back
  const docs = await Place.find({ key: /^curated:/ }).select('key info infoVersion');
  // Photos stored by the older matcher are not shown until they have been checked again (the warm-up at startup does that).
  return new Map(docs.map((d) => [d.key.slice(8), d.infoVersion === INFO_VERSION ? d.info?.photo || null : null]));
};

export const listCurated = async (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  const tag = String(req.query.tag || '').toLowerCase();
  const photos = await photoMap();
  res.json(destinations
    .filter((d) => (!q || [d.name, d.region, d.country, d.tagline, ...d.tags].some((s) => s.toLowerCase().includes(q))) && (!tag || d.tags.includes(tag)))
    .map((d) => summary(d, photos.get(d.slug))));
};

export const oneCurated = async (req, res) => {
  const d = bySlug(req.params.slug);
  if (!d) return res.status(404).json({ message: 'Destination not found.' });
  const c = centroid(d);
  const doc = await Place.findOneAndUpdate({ key: `curated:${d.slug}` }, { $setOnInsert: { name: d.name, displayName: `${d.name}, ${d.region}, ${d.country}`, lat: c.lat, lng: c.lng, country: d.country, region: d.region, kind: 'Destination', source: 'SpotRoute curated' } }, { upsert: true, new: true });
  const info = await ensureInfo(doc);
  res.json({ ...curatedOut(d), place: { id: doc.key, lat: c.lat, lng: c.lng }, info });
};

// Fetch photos for curated destinations once, in the background, so Explore and the landing page can show them.
export async function warmCuratedPhotos() {
  for (const d of destinations) {
    try {
      const c = centroid(d);
      const doc = await Place.findOneAndUpdate({ key: `curated:${d.slug}` }, { $setOnInsert: { name: d.name, displayName: `${d.name}, ${d.region}, ${d.country}`, lat: c.lat, lng: c.lng, country: d.country, region: d.region, kind: 'Destination', source: 'SpotRoute curated' } }, { upsert: true, new: true });
      await ensureInfo(doc);
      if (Date.now() < wikiBlockedUntil) return; // rate limited: stop the warm-up, it resumes on the next start or page view
    } catch (e) { console.error('[warm photos]', d.slug, e.message); }
  }
}
