import mongoose from 'mongoose';
import { CATEGORIES } from '../data/destinations.js';

// Each stop. `id` is stable across reordering so photos, expenses and routes can refer to it.
const activitySchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    day: { type: Number, required: true, min: 1 },
    time: { type: String, default: '' }, // start, "09:30"
    endTime: { type: String, default: '' }, // end, "11:00" (optional)
    activity: { type: String, required: true, maxlength: 160 },
    location: { type: String, default: '', maxlength: 160 },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    cost: { type: Number, default: 0, min: 0 }, // planned, per group, whole units of `currency`
    category: { type: String, enum: CATEGORIES, default: 'sightseeing' },
    notes: { type: String, default: '', maxlength: 400 },
  },
  { _id: false }
);

// Photos are only ever added through /itineraries/:id/photos, so url and uploadedBy are server-controlled.
const imageSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 500 },
  caption: { type: String, default: '', maxlength: 160 },
  kind: { type: String, enum: ['cover', 'experience'], default: 'cover' }, // cover = introduces the plan; experience = taken on the trip
  isCover: { type: Boolean, default: false },
  day: { type: Number, default: null },
  activityId: { type: String, default: '' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
});

const placeRef = new mongoose.Schema(
  { name: String, displayName: String, lat: Number, lng: Number, country: String, region: String, osmId: String },
  { _id: false }
);

const itinerarySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', maxlength: 1200 },
    destination: { type: String, required: true, trim: true, maxlength: 80 },
    destinationSlug: { type: String, default: '' },
    place: { type: placeRef, default: null }, // the searched place (geocoder result) when the destination was picked from search
    days: { type: Number, required: true, min: 1, max: 14 },
    startDate: { type: Date },
    endDate: { type: Date },
    budgetLevel: { type: String, enum: ['budget', 'moderate', 'luxury'], default: 'moderate' },
    currency: { type: String, default: 'INR' },
    estimatedBudget: { type: Number, default: 0 },
    budgetLimit: { type: Number, default: 0, min: 0 }, // the traveller's available budget; 0 = not set
    travellers: { type: Number, default: 1, min: 1, max: 20 },
    interests: [{ type: String, maxlength: 30 }],
    tags: [{ type: String, maxlength: 30 }],
    tips: [{ type: String, maxlength: 300 }],
    accommodationPrefs: { type: String, default: '', maxlength: 200 },
    activities: [activitySchema],
    images: [imageSchema],

    // How the plan began, and whether AI has ever touched it. aiAssisted is sticky: once true it stays true,
    // even after manual edits (see itineraryController.update). aiGenerated is the v1 field, kept in sync.
    creationMethod: { type: String, enum: ['manual', 'ai'], default: 'manual' },
    aiAssisted: { type: Boolean, default: false },
    aiGenerated: { type: Boolean, default: false },

    // Trip lifecycle. Always set by the owner, never inferred from dates.
    status: { type: String, enum: ['upcoming', 'in_progress', 'completed'], default: 'upcoming', index: true },
    completedAt: { type: Date },
    shareActuals: { type: Boolean, default: false }, // owner chooses to publish the real spending total

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    shared: { type: Boolean, default: false, index: true },
    favouritedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    views: { type: Number, default: 0 },
  },
  { timestamps: true }
);

itinerarySchema.index({ destination: 1, shared: 1 });

export default mongoose.model('Itinerary', itinerarySchema);
