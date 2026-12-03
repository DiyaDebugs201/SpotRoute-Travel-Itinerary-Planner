import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    itineraryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Itinerary', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
    // Half-star steps: 0.5, 1, 1.5 ... 5 (validated in the controller too).
    rating: { type: Number, required: true, min: 0.5, max: 5, validate: { validator: (v) => Number.isInteger(v * 2), message: 'Rating must be in steps of 0.5.' } },
  },
  { timestamps: true }
);

// One review per traveller per itinerary.
reviewSchema.index({ itineraryId: 1, userId: 1 }, { unique: true });

export default mongoose.model('Review', reviewSchema);
