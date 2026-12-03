// Destination discovery. Curated destinations (data/destinations.js) are featured content; anything else comes
// from a real geocoder. Descriptions and photos come from Wikipedia/Commons and are cached in the Place collection.
import mongoose from "mongoose";
import Place from "../models/Place.js";
import { destinations, bySlug, findByName } from "../data/destinations.js";
import {
  lookupPlace,
  searchPlaces,
  geocoderInfo,
} from "../services/providers/geocode.js";
import { describePlace } from "../services/providers/destinationInfo.js";
import { attractionsNear } from "../services/providers/places.js";
import { haversineKm } from "../services/providers/http.js";

const centroid = (d) => ({
  lat: d.spots.reduce((s, x) => s + x.lat, 0) / d.spots.length,
  lng: d.spots.reduce((s, x) => s + x.lng, 0) / d.spots.length,
});
const WEEK = 7 * 24 * 3600_000;

const curatedFor = (p) => {
  const d = findByName(p.name);
  if (!d) return null;
  return haversineKm(p, centroid(d)) <= 60 ? d : null; // "Goa" the place, not another town with Goa in its name
};

let wikiBlockedUntil = 0;
const ensureInfo = async (doc) => {
  if (doc.infoCheckedAt && Date.now() - doc.infoCheckedAt.getTime() < WEEK)
    return doc.info;
  if (Date.now() < wikiBlockedUntil) return doc.info;
  try {
    doc.info = await describePlace({
      name: doc.name,
      lat: doc.lat,
      lng: doc.lng,
    });
    doc.infoCheckedAt = new Date();
    doc.markModified("info");
    await doc.save();
  } catch (e) {
    if (e.code === "provider_rate_limited") {
      wikiBlockedUntil = Date.now() + 10 * 60_000;
      console.warn(
        "[destination info] Wikipedia is rate limiting this server; pausing lookups for 10 minutes. Set PROVIDER_CONTACT in backend/.env.",
      );
    } else console.error("[destination info]", doc.key, e.message);
  }
  return doc.info;
};

const placeOut = (p) => ({
  id: p.key,
  name: p.name,
  displayName: p.displayName,
  lat: p.lat,
  lng: p.lng,
  country: p.country,
  region: p.region,
  kind: p.kind,
  source: p.source,
});

export const search = async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json({ query: q, results: [], curated: [] });
  const curated = destinations
    .filter(
      (d) =>
        d.name.toLowerCase().includes(q.toLowerCase()) ||
        d.region.toLowerCase().includes(q.toLowerCase()),
    )
    .map((d) => ({
      slug: d.slug,
      name: d.name,
      region: d.region,
      country: d.country,
      tagline: d.tagline,
    }));
  const results = await searchPlaces(q);
  // Store results so a destination page can be reopened by id later.
  await Promise.all(
    results.map((r) =>
      Place.updateOne(
        { key: r.id },
        {
          $set: {
            name: r.name,
            displayName: r.displayName,
            lat: r.lat,
            lng: r.lng,
            country: r.country,
            region: r.region,
            kind: r.kind,
            source: r.source,
            expiresAt: new Date(Date.now() + 60 * 24 * 3600_000),
          },
        },
        { upsert: true },
      ).catch(() => {}),
    ),
  );
  res.json({ query: q, provider: geocoderInfo().provider, results, curated });
};

export const detail = async (req, res) => {
  const key = String(req.params.id).slice(0, 80);
  let doc = await Place.findOne({ key });
  if (!doc && /^[nwr]\d+$/.test(key)) {
    const found = await lookupPlace(key);
    if (found)
      doc = await Place.findOneAndUpdate(
        { key },
        {
          $set: {
            name: found.name,
            displayName: found.displayName,
            lat: found.lat,
            lng: found.lng,
            country: found.country,
            region: found.region,
            kind: found.kind,
            source: found.source,
          },
        },
        { upsert: true, new: true },
      );
  }
  if (!doc)
    return res
      .status(404)
      .json({ message: "We could not find that place. Search for it again." });
  const info = await ensureInfo(doc);
  const curated = curatedFor(doc);
  res.json({
    place: placeOut(doc),
    info,
    curated: curated ? curatedOut(curated) : null,
  });
};

export const attractions = async (req, res) => {
  const doc = await Place.findOne({ key: String(req.params.id).slice(0, 80) });
  if (!doc)
    return res
      .status(404)
      .json({ message: "We could not find that place. Search for it again." });
  res.json({
    source: "OpenStreetMap",
    results: await attractionsNear(
      { lat: doc.lat, lng: doc.lng },
      Number(req.query.radius) || 8000,
    ),
  });
};

// ---- curated destinations (featured content) ---------------------------------------------------
const curatedOut = ({ spots, ...d }) => ({ ...d, spots });
const summary = ({ spots, ...d }, photo) => ({
  ...d,
  spotCount: spots.length,
  photo: photo || null,
});

const photoMap = async () => {
  if (mongoose.connection.readyState !== 1) return new Map(); // list still works while the database is down; photos just fall back
  const docs = await Place.find({ key: /^curated:/ }).select("key info");
  return new Map(docs.map((d) => [d.key.slice(8), d.info?.photo || null]));
};

export const listCurated = async (req, res) => {
  const q = String(req.query.q || "")
    .toLowerCase()
    .trim();
  const tag = String(req.query.tag || "").toLowerCase();
  const photos = await photoMap();
  res.json(
    destinations
      .filter(
        (d) =>
          (!q ||
            [d.name, d.region, d.country, d.tagline, ...d.tags].some((s) =>
              s.toLowerCase().includes(q),
            )) &&
          (!tag || d.tags.includes(tag)),
      )
      .map((d) => summary(d, photos.get(d.slug))),
  );
};

export const oneCurated = async (req, res) => {
  const d = bySlug(req.params.slug);
  if (!d) return res.status(404).json({ message: "Destination not found." });
  const c = centroid(d);
  const doc = await Place.findOneAndUpdate(
    { key: `curated:${d.slug}` },
    {
      $setOnInsert: {
        name: d.name,
        displayName: `${d.name}, ${d.region}, ${d.country}`,
        lat: c.lat,
        lng: c.lng,
        country: d.country,
        region: d.region,
        kind: "Destination",
        source: "SpotRoute curated",
      },
    },
    { upsert: true, new: true },
  );
  const info = await ensureInfo(doc);
  res.json({
    ...curatedOut(d),
    place: { id: doc.key, lat: c.lat, lng: c.lng },
    info,
  });
};

// Fetch photos for curated destinations once, in the background, so Explore and the landing page can show them.
export async function warmCuratedPhotos() {
  for (const d of destinations) {
    try {
      const c = centroid(d);
      const doc = await Place.findOneAndUpdate(
        { key: `curated:${d.slug}` },
        {
          $setOnInsert: {
            name: d.name,
            displayName: `${d.name}, ${d.region}, ${d.country}`,
            lat: c.lat,
            lng: c.lng,
            country: d.country,
            region: d.region,
            kind: "Destination",
            source: "SpotRoute curated",
          },
        },
        { upsert: true, new: true },
      );
      await ensureInfo(doc);
      if (Date.now() < wikiBlockedUntil) return;
    } catch (e) {
      console.error("[warm photos]", d.slug, e.message);
    }
  }
}
