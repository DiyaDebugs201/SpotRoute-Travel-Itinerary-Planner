import mongoose from 'mongoose';
import Itinerary from '../models/Itinerary.js';
import Review from '../models/Review.js';
import Expense from '../models/Expense.js';
import { normalizeItinerary } from '../services/shape.js';
import { deleteImage, saveImage } from '../services/storage.js';
import { publicBase, readImage } from './uploadController.js';
import { mustVerify, VERIFY_MESSAGE } from '../middleware/auth.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const valid = (id) => mongoose.isValidObjectId(id);
const same = (a, b) => String(a) === String(b);

// ---- What each kind of viewer may see ---------------------------------------------------------------
//   owner   : everything, including budget limit and photo management
//   member  : any signed-in user looking at a PUBLIC itinerary: the full plan
//   guest   : signed-out visitor looking at a PUBLIC itinerary: a preview only (enforced here, on the server)
// Lists never contain stops at all, only counts, so browsing cannot leak a plan.
const PREVIEW_STOPS = 1; // a teaser: one stop from day 1
const imageOut = (im, viewerId) => ({
  id: im._id, url: im.url, caption: im.caption, kind: im.kind, isCover: Boolean(im.isCover),
  day: im.day ?? null, activityId: im.activityId || '', createdAt: im.createdAt, mine: viewerId ? same(im.uploadedBy, viewerId) : false,
});
const coverOf = (o) => {
  const im = (o.images || []).find((i) => i.isCover) || (o.images || [])[0];
  return im ? { url: im.url, caption: im.caption } : null;
};
const creatorOf = (o) => (o.createdBy && o.createdBy.name ? { id: o.createdBy._id, name: o.createdBy.name } : { id: o.createdBy });
const ratingOf = (ratings, id) => {
  const r = ratings?.get(String(id));
  return r ? { average: Math.round(r.avg * 10) / 10, count: r.count } : { average: 0, count: 0 };
};

// Fields every viewer sees (lists, previews, full view).
const base = (o, viewerId, ratings) => ({
  id: o._id, title: o.title, destination: o.destination, destinationSlug: o.destinationSlug, place: o.place || null,
  days: o.days, startDate: o.startDate, endDate: o.endDate, currency: o.currency, estimatedBudget: o.estimatedBudget,
  travellers: o.travellers, tags: o.tags || [], budgetLevel: o.budgetLevel,
  creator: creatorOf(o), aiAssisted: Boolean(o.aiAssisted || o.aiGenerated), status: o.status || 'upcoming', completedAt: o.completedAt,
  shared: o.shared, cover: coverOf(o), createdAt: o.createdAt, updatedAt: o.updatedAt,
  likeCount: (o.likes || []).length, saveCount: (o.favouritedBy || []).length,
  liked: viewerId ? (o.likes || []).some((u) => same(u, viewerId)) : false,
  saved: viewerId ? (o.favouritedBy || []).some((u) => same(u, viewerId)) : false,
  rating: ratingOf(ratings, o._id),
  activityCount: (o.activities || []).length,
  placeCount: (o.activities || []).filter((a) => a.lat != null && a.lng != null).length,
});

export const presentSummary = (doc, viewerId, ratings) => {
  const o = doc.toObject ? doc.toObject() : doc;
  return { ...base(o, viewerId, ratings), description: (o.description || '').slice(0, 220) };
};

const presentPreview = (doc, ratings) => {
  const o = doc.toObject ? doc.toObject() : doc;
  const first = (o.activities || []).filter((a) => a.day === 1).slice(0, PREVIEW_STOPS);
  // Left out on purpose: the cost total, the destination's coordinates and the per-stop counts. A signed-out visitor
  // gets the title, the headline facts and one stop, nothing that reconstructs the plan.
  // eslint-disable-next-line no-unused-vars
  const { estimatedBudget, place, activityCount, placeCount, ...open } = base(o, null, ratings);
  return {
    ...open,
    description: (o.description || '').slice(0, 200),
    preview: true, access: 'guest',
    // Name, time and category only. No coordinates, costs, notes, tips, images or later days leave the server.
    activities: first.map((a) => ({ day: a.day, time: a.time, endTime: a.endTime, activity: a.activity, category: a.category })),
    lockedStops: Math.max(0, (o.activities || []).length - first.length),
  };
};

const presentFull = (doc, viewerId, ratings, actualTotal = null) => {
  const o = doc.toObject ? doc.toObject() : doc;
  const owner = viewerId && same(o.createdBy?._id || o.createdBy, viewerId);
  const out = {
    ...base(o, viewerId, ratings),
    description: o.description, interests: o.interests, tips: o.tips, accommodationPrefs: o.accommodationPrefs || '',
    activities: o.activities, images: (o.images || []).map((i) => imageOut(i, viewerId)),
    creationMethod: o.creationMethod || (o.aiGenerated ? 'ai' : 'manual'), aiGenerated: Boolean(o.aiGenerated),
    views: o.views, access: owner ? 'owner' : 'member', shareActuals: Boolean(o.shareActuals),
  };
  if (owner) { out.budgetLimit = o.budgetLimit || 0; if (actualTotal != null) out.actualTotal = actualTotal; }
  else if (o.shareActuals && o.status === 'completed' && actualTotal != null) out.actualTotal = actualTotal;
  return out;
};

// Averages are computed here rather than with $group/$avg, which keeps the code portable across
// MongoDB-compatible servers. Fine at this scale; revisit with an aggregation if reviews reach the millions.
const ratingsFor = async (ids) => {
  const rows = await Review.find({ itineraryId: { $in: ids } }).select('itineraryId rating').lean();
  const map = new Map();
  for (const r of rows) {
    const k = String(r.itineraryId);
    const cur = map.get(k) || { total: 0, count: 0 };
    cur.total += r.rating; cur.count += 1;
    map.set(k, cur);
  }
  for (const v of map.values()) v.avg = v.total / v.count;
  return map;
};

const presentMany = async (docs, viewerId) => {
  const ratings = await ratingsFor(docs.map((d) => d._id));
  return docs.map((d) => presentSummary(d, viewerId, ratings));
};

export const listPublic = async (req, res) => {
  const { q, destination, placeId, status, sort = 'recent', limit = 40 } = req.query;
  const filter = { shared: true };
  const dest = [];
  if (destination) dest.push({ destination: new RegExp(`^${escapeRegex(String(destination).slice(0, 80))}$`, 'i') });
  if (placeId) dest.push({ 'place.osmId': String(placeId).slice(0, 40) });
  if (dest.length) filter.$and = [{ $or: dest }];
  if (['upcoming', 'in_progress', 'completed'].includes(status)) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(String(q).slice(0, 80)), 'i');
    filter.$or = [{ title: rx }, { destination: rx }, { description: rx }, { tags: rx }];
  }
  const docs = await Itinerary.find(filter).sort({ createdAt: -1 }).limit(Math.min(Number(limit) || 40, 100)).populate('createdBy', 'name');
  const list = await presentMany(docs, req.user?.id);
  if (sort === 'top') list.sort((a, b) => b.likeCount + b.saveCount - (a.likeCount + a.saveCount));
  if (sort === 'rated') list.sort((a, b) => b.rating.average - a.rating.average || b.rating.count - a.rating.count);
  res.json(list);
};

const actualTotals = async (ids) => {
  const rows = ids.length ? await Expense.find({ itineraryId: { $in: ids } }).select('itineraryId amountMinor').lean() : [];
  const m = new Map();
  for (const r of rows) m.set(String(r.itineraryId), (m.get(String(r.itineraryId)) || 0) + r.amountMinor);
  return m;
};

export const listMine = async (req, res) => {
  const docs = await Itinerary.find({ createdBy: req.user._id }).sort({ updatedAt: -1 }).populate('createdBy', 'name');
  const [list, actuals] = await Promise.all([presentMany(docs, req.user.id), actualTotals(docs.map((d) => d._id))]);
  res.json(list.map((it) => ({ ...it, budgetLimit: docs.find((d) => same(d._id, it.id))?.budgetLimit || 0, actualTotal: actuals.has(String(it.id)) ? actuals.get(String(it.id)) / 100 : null })));
};

export const listSaved = async (req, res) => {
  const docs = await Itinerary.find({ favouritedBy: req.user._id, $or: [{ shared: true }, { createdBy: req.user._id }] }).sort({ updatedAt: -1 }).populate('createdBy', 'name');
  res.json(await presentMany(docs, req.user.id));
};

export const getOne = async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  const doc = await Itinerary.findById(req.params.id).populate('createdBy', 'name');
  const isOwner = doc && req.user && same(doc.createdBy._id, req.user._id);
  // Private itineraries look identical to missing ones for everyone but the owner.
  if (!doc || (!doc.shared && !isOwner)) return res.status(404).json({ message: 'Itinerary not found.' });
  if (!isOwner) await Itinerary.updateOne({ _id: doc._id }, { $inc: { views: 1 } });
  const ratings = await ratingsFor([doc._id]);
  // Signed-out visitors only ever receive the preview. This is decided here, not in the browser.
  if (!req.user) return res.json(presentPreview(doc, ratings));
  const actual = (isOwner || (doc.shareActuals && doc.status === 'completed')) ? (await actualTotals([doc._id])).get(String(doc._id)) : undefined;
  res.json(presentFull(doc, req.user.id, ratings, actual != null ? actual / 100 : isOwner ? 0 : null));
};

// Fields a client may set. Images, owner, likes, status and AI attribution are NOT taken from the body here.
const editable = (body) => normalizeItinerary(body, body);

const asStatus = (v) => (['upcoming', 'in_progress', 'completed'].includes(v) ? v : undefined);

export const create = async (req, res) => {
  const b = req.body || {};
  if (!b.destination || !Array.isArray(b.activities)) return res.status(400).json({ message: 'An itinerary needs a destination and a list of activities (it can be empty).' });
  const clean = editable(b);
  if (!clean.destination) return res.status(400).json({ message: 'Enter a destination.' });
  const creationMethod = b.creationMethod === 'ai' || b.aiGenerated ? 'ai' : 'manual';
  if (b.shared && mustVerify(req.user)) return res.status(403).json({ code: 'email_not_verified', message: VERIFY_MESSAGE });
  const status = asStatus(b.status) || 'upcoming';
  const doc = await Itinerary.create({
    ...clean, createdBy: req.user._id, shared: Boolean(b.shared),
    creationMethod, aiGenerated: creationMethod === 'ai', aiAssisted: creationMethod === 'ai' || Boolean(b.aiAssisted),
    status, completedAt: status === 'completed' ? new Date() : undefined,
  });
  res.status(201).json(presentFull(await doc.populate('createdBy', 'name'), req.user.id, null, 0));
};

export const update = async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  const doc = await Itinerary.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Itinerary not found.' });
  const prev = doc.toObject();
  const clean = editable({ ...prev, ...req.body });
  doc.set(clean);
  // Attribution is sticky: manual edits never remove "AI-assisted"; using the assistant or generating a day sets it.
  if (req.body?.aiAssisted === true) doc.aiAssisted = true;
  await doc.save();
  const actual = (await actualTotals([doc._id])).get(String(doc._id)) || 0;
  res.json(presentFull(await doc.populate('createdBy', 'name'), req.user.id, await ratingsFor([doc._id]), actual / 100));
};

export const remove = async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  const doc = await Itinerary.findOneAndDelete({ _id: req.params.id, createdBy: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Itinerary not found.' });
  await Promise.all([Review.deleteMany({ itineraryId: doc._id }), Expense.deleteMany({ itineraryId: doc._id })]);
  doc.images.forEach((im) => deleteImage(im.url));
  res.json({ message: 'Itinerary deleted.' });
};

// Trip lifecycle: set by the owner, never inferred from dates.
export const setStatus = async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  const status = asStatus(req.body?.status);
  if (!status) return res.status(400).json({ message: 'Status must be upcoming, in_progress or completed.' });
  const doc = await Itinerary.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Itinerary not found.' });
  doc.status = status;
  doc.completedAt = status === 'completed' ? doc.completedAt || new Date() : undefined;
  if (typeof req.body?.shareActuals === 'boolean') doc.shareActuals = req.body.shareActuals;
  await doc.save();
  res.json({ status: doc.status, completedAt: doc.completedAt, shareActuals: doc.shareActuals });
};

// ---- Photos -------------------------------------------------------------------------------------
const MAX_PHOTOS = 12;

export const addPhoto = async (req, res, next) => {
  try {
    if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
    // Check ownership BEFORE reading or storing the upload.
    const doc = await Itinerary.findOne({ _id: req.params.id, createdBy: req.user._id });
    if (!doc) return res.status(404).json({ message: 'Itinerary not found.' });
    if (doc.images.length >= MAX_PHOTOS) return res.status(400).json({ message: `An itinerary can hold ${MAX_PHOTOS} photos. Remove one first.` });
    const img = await readImage(req, res);
    if (!img) return;
    const kind = req.body?.kind === 'experience' ? 'experience' : 'cover';
    const day = Number(req.body?.day);
    const activityId = String(req.body?.activityId || '').slice(0, 24);
    const url = await saveImage(img.buffer, img.ext, publicBase(req));
    const hasCover = doc.images.some((i) => i.isCover);
    doc.images.push({
      url, kind, caption: String(req.body?.caption || '').slice(0, 160), uploadedBy: req.user._id,
      isCover: !hasCover && kind === 'cover',
      day: Number.isInteger(day) && day >= 1 && day <= doc.days ? day : null,
      activityId: doc.activities.some((a) => a.id === activityId) ? activityId : '',
    });
    await doc.save();
    res.status(201).json({ images: doc.images.map((i) => imageOut(i, req.user._id)) });
  } catch (e) { next(e); }
};

const ownDoc = async (req, res) => {
  if (!valid(req.params.id)) { res.status(404).json({ message: 'Itinerary not found.' }); return null; }
  const doc = await Itinerary.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!doc) { res.status(404).json({ message: 'Itinerary not found.' }); return null; }
  return doc;
};

export const patchPhoto = async (req, res) => {
  const doc = await ownDoc(req, res);
  if (!doc) return;
  const im = doc.images.id(req.params.photoId);
  if (!im) return res.status(404).json({ message: 'Photo not found.' });
  const b = req.body || {};
  if (typeof b.caption === 'string') im.caption = b.caption.slice(0, 160);
  if (b.kind === 'cover' || b.kind === 'experience') im.kind = b.kind;
  if ('day' in b) { const d = Number(b.day); im.day = Number.isInteger(d) && d >= 1 && d <= doc.days ? d : null; }
  if ('activityId' in b) im.activityId = doc.activities.some((a) => a.id === b.activityId) ? b.activityId : '';
  if (b.isCover === true) doc.images.forEach((i) => { i.isCover = String(i._id) === String(im._id); });
  await doc.save();
  res.json({ images: doc.images.map((i) => imageOut(i, req.user._id)) });
};

export const deletePhoto = async (req, res) => {
  const doc = await ownDoc(req, res);
  if (!doc) return;
  const im = doc.images.id(req.params.photoId);
  if (!im) return res.status(404).json({ message: 'Photo not found.' });
  const url = im.url, wasCover = im.isCover;
  im.deleteOne();
  if (wasCover && doc.images.length) (doc.images.find((i) => i.kind === 'cover') || doc.images[0]).isCover = true;
  await doc.save();
  deleteImage(url);
  res.json({ images: doc.images.map((i) => imageOut(i, req.user._id)) });
};

export const setShared = async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  if (req.body?.shared && mustVerify(req.user)) return res.status(403).json({ code: 'email_not_verified', message: VERIFY_MESSAGE });
  const doc = await Itinerary.findOneAndUpdate({ _id: req.params.id, createdBy: req.user._id }, { shared: Boolean(req.body?.shared) }, { new: true });
  if (!doc) return res.status(404).json({ message: 'Itinerary not found.' });
  res.json({ shared: doc.shared });
};

const toggle = (field) => async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({ message: 'Itinerary not found.' });
  const doc = await Itinerary.findById(req.params.id);
  if (!doc || (!doc.shared && !same(doc.createdBy, req.user._id))) return res.status(404).json({ message: 'Itinerary not found.' });
  const has = doc[field].some((u) => same(u, req.user._id));
  await Itinerary.updateOne({ _id: doc._id }, has ? { $pull: { [field]: req.user._id } } : { $addToSet: { [field]: req.user._id } });
  const fresh = await Itinerary.findById(doc._id);
  res.json({ active: !has, count: fresh[field].length });
};
export const toggleLike = toggle('likes');
export const toggleSave = toggle('favouritedBy');
