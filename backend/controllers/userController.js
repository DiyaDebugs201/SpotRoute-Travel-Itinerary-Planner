import mongoose from 'mongoose';
import User from '../models/User.js';
import Itinerary from '../models/Itinerary.js';
import Review from '../models/Review.js';
import Expense from '../models/Expense.js';

const unique = (list) => new Set(list.filter(Boolean).map((s) => s.toLowerCase().trim())).size;

// Public traveller profile: only shared itineraries are visible.
export const profile = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Traveller not found.' });
  const user = await User.findById(req.params.id).select('name bio homeCity createdAt');
  if (!user) return res.status(404).json({ message: 'Traveller not found.' });
  const trips = await Itinerary.find({ createdBy: user._id, shared: true }).sort({ createdAt: -1 });
  const ids = trips.map((t) => t._id);
  const reviews = ids.length ? await Review.find({ itineraryId: { $in: ids } }).select('rating').lean() : [];
  const ratingSum = reviews.reduce((s, r) => s + r.rating, 0);
  res.json({
    id: user._id, name: user.name, bio: user.bio, homeCity: user.homeCity, joined: user.createdAt,
    stats: {
      itineraries: trips.length,
      destinations: unique(trips.map((t) => t.destination)),
      likesReceived: trips.reduce((s, t) => s + t.likes.length, 0),
      averageRating: reviews.length ? Math.round((ratingSum / reviews.length) * 10) / 10 : 0,
      reviewCount: reviews.length,
    },
    itineraries: trips.map((t) => ({
      id: t._id, title: t.title, destination: t.destination, destinationSlug: t.destinationSlug, days: t.days,
      estimatedBudget: t.estimatedBudget, currency: t.currency, likeCount: t.likes.length, createdAt: t.createdAt,
      status: t.status || 'upcoming', aiAssisted: Boolean(t.aiAssisted || t.aiGenerated), cover: (t.images.find((i) => i.isCover) || t.images[0])?.url || null,
    })),
  });
};

// Dashboard numbers for the signed-in user.
export const myStats = async (req, res) => {
  const trips = await Itinerary.find({ createdBy: req.user._id }).sort({ updatedAt: -1 });
  const byCategory = {};
  let budget = 0;
  const places = [];
  // Planned = the sum of what each stop is planned to cost right now (not a stored total that can go stale after an edit).
  const plannedOf = (t) => t.activities.reduce((sum, a) => sum + (Number(a.cost) || 0), 0);
  for (const t of trips) {
    budget += plannedOf(t);
    for (const a of t.activities) {
      byCategory[a.category] = (byCategory[a.category] || 0) + (a.cost || 0);
      places.push(a.location || a.activity);
    }
  }
  const reviews = await Review.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(5).populate('itineraryId', 'title shared createdBy');
  // Never name or link a private itinerary that belongs to someone else.
  const visible = (it) => it && (it.shared || String(it.createdBy) === String(req.user._id));
  const saved = await Itinerary.countDocuments({ favouritedBy: req.user._id, $or: [{ shared: true }, { createdBy: req.user._id }] });
  // Real numbers only: spending comes from recorded expenses, reviews from other travellers.
  const ids = trips.map((t) => t._id);
  const expenses = ids.length ? await Expense.find({ itineraryId: { $in: ids } }).select('itineraryId amountMinor').lean() : [];
  const spentMinor = new Map();
  for (const e of expenses) spentMinor.set(String(e.itineraryId), (spentMinor.get(String(e.itineraryId)) || 0) + e.amountMinor);
  const withActuals = trips.filter((t) => spentMinor.has(String(t._id)));
  const received = ids.length ? await Review.find({ itineraryId: { $in: ids }, userId: { $ne: req.user._id } }).sort({ createdAt: -1 }).limit(5).populate('userId', 'name') : [];
  const titleOf = (id) => trips.find((t) => String(t._id) === String(id))?.title || 'Your itinerary';
  const activity = [
    ...received.map((r) => ({ type: 'reviewed-yours', title: titleOf(r.itineraryId), id: r.itineraryId, by: r.userId?.name, at: r.createdAt })),
    ...trips.slice(0, 6).map((t) => ({ type: t.createdAt.getTime() === t.updatedAt.getTime() ? 'created' : 'updated', title: t.title, id: t._id, at: t.updatedAt })),
    ...reviews.map((r) => ({ type: 'reviewed', title: visible(r.itineraryId) ? r.itineraryId.title : 'An itinerary', id: visible(r.itineraryId) ? r.itineraryId._id : undefined, at: r.createdAt })),
  ].sort((a, b) => b.at - a.at).slice(0, 8);
  res.json({
    trips: trips.length,
    shared: trips.filter((t) => t.shared).length,
    daysPlanned: trips.reduce((s, t) => s + t.days, 0),
    destinations: unique(trips.map((t) => t.destination)),
    places: unique(places),
    plannedBudget: budget,
    statusCounts: { upcoming: trips.filter((t) => (t.status || 'upcoming') === 'upcoming').length, in_progress: trips.filter((t) => t.status === 'in_progress').length, completed: trips.filter((t) => t.status === 'completed').length },
    actualSpent: withActuals.reduce((s, t) => s + spentMinor.get(String(t._id)), 0) / 100,
    plannedForTripsWithActuals: withActuals.reduce((s, t) => s + plannedOf(t), 0),
    tripsWithActuals: withActuals.length,
    saved,
    likesReceived: trips.reduce((s, t) => s + t.likes.length, 0),
    byCategory,
    activity,
  });
};
