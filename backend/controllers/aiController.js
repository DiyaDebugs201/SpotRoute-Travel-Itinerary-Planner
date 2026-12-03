import mongoose from 'mongoose';
import Itinerary from '../models/Itinerary.js';
import Review from '../models/Review.js';
import { normalizeItinerary, parseGenerateInput } from '../services/shape.js';
import { attractionsNear } from '../services/providers/places.js';
import { findByName } from '../data/destinations.js';
import { assistantReply, generateItinerary, llmInfo, regenerateDay, reviewInsights } from '../services/llm.js';

export const status = (_req, res) => res.json(llmInfo());

export const generate = async (req, res) => {
  const parsed = parseGenerateInput(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const input = parsed.value;
  // Demo mode only knows the curated places. For any other searched place we feed it REAL nearby attractions
  // from OpenStreetMap, so the plan is built from real names and coordinates (and says so), never invented ones.
  if (llmInfo().provider === 'demo' && !findByName(input.destination) && input.place) {
    input.pois = await attractionsNear(input.place, 12000, 20);
  }
  res.json(await generateItinerary(input));
};

const clientItinerary = (body) => {
  if (!body || !Array.isArray(body.activities)) return null;
  return normalizeItinerary(body, body);
};

// The assistant answers with indexes into the stop list it was sent, and the client applies them to its own
// list. If normalising would drop or reorder stops (blank rows, bad times, too many stops), the two lists
// would disagree and an Apply could hit the wrong stop, so refuse instead of guessing.
const indexesStable = (sent, clean) =>
  sent.length === clean.length && clean.every((c, i) => c.activity === String(sent[i]?.activity ?? '').trim().slice(0, 160) && c.day === Math.round(Number(sent[i].day) || 1));

export const regenerate = async (req, res) => {
  const it = clientItinerary(req.body?.itinerary);
  const day = Math.round(Number(req.body?.day));
  if (!it || !Number.isInteger(day) || day < 1 || day > it.days) return res.status(400).json({ message: 'Send an itinerary and a valid day.' });
  res.json(await regenerateDay(it, day, req.body?.instruction));
};

export const assistant = async (req, res) => {
  const it = clientItinerary(req.body?.itinerary);
  const message = String(req.body?.message || '').trim().slice(0, 600);
  if (!it || !message) return res.status(400).json({ message: 'Send an itinerary and a message.' });
  if (!indexesStable(req.body.itinerary.activities, it.activities)) {
    return res.status(400).json({ message: 'Some stops are blank or out of order. Fill in or remove them, then ask again.' });
  }
  const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-6).map((h) => ({ role: h?.role === 'user' ? 'user' : 'assistant', text: String(h?.text || '').slice(0, 400) }));
  res.json(await assistantReply({ message, itinerary: it, history }));
};

export const insights = async (req, res) => {
  const { itineraryId } = req.body || {};
  if (!mongoose.isValidObjectId(itineraryId)) return res.status(400).json({ message: 'Unknown itinerary.' });
  const it = await Itinerary.findById(itineraryId).select('title destination shared');
  if (!it || !it.shared) return res.status(404).json({ message: 'Itinerary not found.' });
  const reviews = await Review.find({ itineraryId }).sort({ createdAt: -1 }).limit(30);
  if (reviews.length < 2) return res.status(422).json({ message: 'Insights appear once an itinerary has at least two reviews.' });
  res.json(await reviewInsights(it, reviews));
};
