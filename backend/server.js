import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import { llmInfo } from './services/llm.js';
import { overpassServers } from './services/providers/places.js';
import { warmCuratedPhotos } from './controllers/placeController.js';
import { geocoderInfo } from './services/providers/geocode.js';
import { routingInfo } from './services/providers/routing.js';
import { accommodationInfo } from './services/providers/accommodation.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('JWT_SECRET is missing or too short. Copy .env.example to .env and set it (16+ characters).');
  process.exit(1);
}

mongoose
  .connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/roamio')
  .then(() => {
    console.log('MongoDB connected');
    // Fetch Wikipedia photos for the featured destinations once, in the background. Set WARM_PHOTOS=off to skip.
    if (process.env.WARM_PHOTOS !== 'off') warmCuratedPhotos().catch(() => {});
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  const ai = llmInfo();
  console.log(`SpotRoute API on :${PORT}. AI: ${ai.provider}${ai.model ? ` (${ai.model})` : ' (offline demo planner, set GEMINI_API_KEY for real AI)'}`);
  console.log(`Overpass servers, in order: ${overpassServers().map((u) => new URL(u).host).join(', ')}`);
});

setTimeout(() => {
  const g = geocoderInfo(), r = routingInfo(), a = accommodationInfo();
  console.log(`Place search: ${g.provider}${g.configured ? '' : ' (NOT configured)'} | Routing: ${r.provider}${r.configured ? '' : ' (NOT configured)'} | Stays: ${a.provider} (${a.live ? 'live prices' : 'no prices'})`);
}, 0);
