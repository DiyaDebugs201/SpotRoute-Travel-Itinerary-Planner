import mongoose from 'mongoose';
import Review from '../models/Review.js';
import Itinerary from '../models/Itinerary.js';

const present = (r) => ({
  id: r._id,
  rating: r.rating,
  comment: r.comment,
  createdAt: r.createdAt,
  user: r.userId?.name ? { id: r.userId._id, name: r.userId.name } : { id: r.userId },
  itinerary: r.itineraryId?.title ? { id: r.itineraryId._id, title: r.itineraryId.title } : { id: r.itineraryId },
});

// Half-star steps from 0.5 to 5.
export const ratingOk = (v) => typeof v !== 'boolean' && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0.5 && Number(v) <= 5 && Number.isInteger(Number(v) * 2);

const GUEST_REVIEWS = 2;

export const forItinerary = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.json([]);
  const it = await Itinerary.findById(req.params.id).select('shared createdBy');
  if (!it || (!it.shared && String(it.createdBy) !== String(req.user?._id))) return res.json([]);
  const list = await Review.find({ itineraryId: it._id }).sort({ createdAt: -1 }).populate('userId', 'name');
  // Signed-out visitors get the first few reviews, shortened. Enforced here, not in the browser.
  if (!req.user) return res.json(list.slice(0, GUEST_REVIEWS).map((r) => ({ ...present(r), comment: r.comment.length > 140 ? `${r.comment.slice(0, 140)}…` : r.comment, truncated: r.comment.length > 140 })));
  res.json(list.map(present));
};

export const create = async (req, res) => {
  const { itineraryId, comment, rating } = req.body || {};
  if (!mongoose.isValidObjectId(itineraryId)) return res.status(400).json({ message: 'Unknown itinerary.' });
  if (!ratingOk(rating)) return res.status(400).json({ message: 'Choose a rating from 0.5 to 5 stars, in half-star steps.' });
  const r = Number(rating);
  const text = String(comment || '').trim();
  if (text.length < 3) return res.status(400).json({ message: 'Write a short comment.' });

  const it = await Itinerary.findById(itineraryId).select('shared createdBy');
  if (!it || !it.shared) return res.status(404).json({ message: 'Itinerary not found.' });
  if (String(it.createdBy) === String(req.user._id)) return res.status(403).json({ message: 'You cannot review your own itinerary.' });

  try {
    const review = await Review.create({ itineraryId, userId: req.user._id, comment: text.slice(0, 1000), rating: r });
    res.status(201).json(present(await review.populate('userId', 'name')));
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: 'You have already reviewed this itinerary. You can edit your review instead.' });
    throw e;
  }
};

export const update = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Review not found.' });
  const review = await Review.findOne({ _id: req.params.id, userId: req.user._id });
  if (!review) return res.status(404).json({ message: 'Review not found.' });
  const { rating, comment } = req.body || {};
  if (rating !== undefined) {
    if (!ratingOk(rating)) return res.status(400).json({ message: 'Choose a rating from 0.5 to 5 stars, in half-star steps.' });
    review.rating = Number(rating);
  }
  if (comment !== undefined) {
    const text = String(comment).trim();
    if (text.length < 3) return res.status(400).json({ message: 'Write a short comment.' });
    review.comment = text.slice(0, 1000);
  }
  await review.save();
  res.json(present(await review.populate('userId', 'name')));
};

export const mine = async (req, res) => {
  const list = await Review.find({ userId: req.user._id }).sort({ createdAt: -1 }).populate('itineraryId', 'title').populate('userId', 'name');
  res.json(list.map(present));
};

export const remove = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Review not found.' });
  const r = await Review.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!r) return res.status(404).json({ message: 'Review not found.' });
  res.json({ message: 'Review deleted.' });
};
