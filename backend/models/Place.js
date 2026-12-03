import mongoose from 'mongoose';

// Cache of searched / opened destinations. Search results are stored so a destination page can be reopened
// by id later, and so Wikipedia text and photos are fetched once. Entries expire after 60 days and are
// re-fetched on next use. Nothing here is user data.
const placeSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true }, // geocoder id (e.g. "r12345") or "curated:<slug>"
  name: String,
  displayName: String,
  lat: Number,
  lng: Number,
  country: String,
  region: String,
  kind: String,
  source: String,
  info: { type: mongoose.Schema.Types.Mixed, default: null }, // from services/providers/destinationInfo.js
  infoCheckedAt: Date, // set even when nothing was found, so we do not ask again on every view
  expiresAt: { type: Date, default: () => new Date(Date.now() + 60 * 24 * 3600_000), index: { expires: 0 } },
});

export default mongoose.model('Place', placeSchema);
