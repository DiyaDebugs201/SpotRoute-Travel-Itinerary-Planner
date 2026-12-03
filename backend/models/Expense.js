import mongoose from 'mongoose';

export const BUDGET_CATEGORIES = ['accommodation', 'food', 'transport', 'sightseeing', 'adventure', 'shopping', 'other'];

// Actual spending. Planned costs live on the itinerary's activities and are never overwritten by expenses.
// Money is stored as an integer count of minor units (paise/cents) so sums never drift; the API converts to decimals.
const expenseSchema = new mongoose.Schema(
  {
    itineraryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Itinerary', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountMinor: { type: Number, required: true, min: 1, max: 10_000_000_000, validate: Number.isInteger },
    category: { type: String, enum: BUDGET_CATEGORIES, required: true },
    date: { type: Date, required: true },
    description: { type: String, default: '', trim: true, maxlength: 200 },
    day: { type: Number, default: null, min: 1, max: 14 },
    activityId: { type: String, default: '' },
  },
  { timestamps: true }
);

export default mongoose.model('Expense', expenseSchema);
