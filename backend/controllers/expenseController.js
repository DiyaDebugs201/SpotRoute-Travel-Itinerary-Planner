import mongoose from 'mongoose';
import Itinerary from '../models/Itinerary.js';
import Expense, { BUDGET_CATEGORIES } from '../models/Expense.js';
import { fromMinor, parseAmount, summarize, toMinor } from '../services/budget.js';

const valid = (id) => mongoose.isValidObjectId(id);
const out = (e) => ({ id: e._id, amount: fromMinor(e.amountMinor), category: e.category, date: e.date, description: e.description, day: e.day, activityId: e.activityId, createdAt: e.createdAt });

// Expenses belong to the itinerary's owner. Nobody else can read or write them.
const own = async (req, res) => {
  if (!valid(req.params.id)) { res.status(404).json({ message: 'Itinerary not found.' }); return null; }
  const it = await Itinerary.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!it) res.status(404).json({ message: 'Itinerary not found.' });
  return it;
};

const parseBody = (b, it) => {
  const amount = parseAmount(b.amount);
  if (amount.error) return { error: amount.error };
  if (!BUDGET_CATEGORIES.includes(b.category)) return { error: `Choose a category: ${BUDGET_CATEGORIES.join(', ')}.` };
  const date = new Date(b.date);
  if (!b.date || Number.isNaN(date.getTime())) return { error: 'Enter the date of the expense.' };
  if (date.getTime() > Date.now() + 2 * 86400_000) return { error: 'The date is in the future. Record expenses once they have happened.' };
  let day = null;
  if (b.day !== undefined && b.day !== null && b.day !== '') {
    day = Number(b.day);
    if (!Number.isInteger(day) || day < 1 || day > it.days) return { error: `Day must be between 1 and ${it.days}.` };
  }
  const activityId = String(b.activityId || '').slice(0, 24);
  if (activityId && !it.activities.some((a) => a.id === activityId)) return { error: 'That activity is not part of this itinerary.' };
  return { value: { amountMinor: toMinor(amount.value), category: b.category, date, description: String(b.description || '').trim().slice(0, 200), day, activityId } };
};

export const list = async (req, res) => {
  const it = await own(req, res); if (!it) return;
  const rows = await Expense.find({ itineraryId: it._id }).sort({ date: -1, createdAt: -1 });
  res.json(rows.map(out));
};

export const create = async (req, res) => {
  const it = await own(req, res); if (!it) return;
  if ((await Expense.countDocuments({ itineraryId: it._id })) >= 500) return res.status(400).json({ message: 'This trip already has 500 expenses.' });
  const p = parseBody(req.body || {}, it);
  if (p.error) return res.status(400).json({ message: p.error });
  res.status(201).json(out(await Expense.create({ ...p.value, itineraryId: it._id, userId: req.user._id })));
};

export const update = async (req, res) => {
  if (!valid(req.params.expenseId)) return res.status(404).json({ message: 'Expense not found.' });
  const it = await own(req, res); if (!it) return;
  const e = await Expense.findOne({ _id: req.params.expenseId, itineraryId: it._id });
  if (!e) return res.status(404).json({ message: 'Expense not found.' });
  const cur = out(e);
  const p = parseBody({ ...cur, ...req.body }, it);
  if (p.error) return res.status(400).json({ message: p.error });
  e.set(p.value);
  await e.save();
  res.json(out(e));
};

export const remove = async (req, res) => {
  if (!valid(req.params.expenseId)) return res.status(404).json({ message: 'Expense not found.' });
  const it = await own(req, res); if (!it) return;
  const e = await Expense.findOneAndDelete({ _id: req.params.expenseId, itineraryId: it._id });
  if (!e) return res.status(404).json({ message: 'Expense not found.' });
  res.json({ message: 'Expense deleted.' });
};

export const budget = async (req, res) => {
  const it = await own(req, res); if (!it) return;
  const rows = await Expense.find({ itineraryId: it._id });
  res.json(summarize(it.toObject(), rows));
};
