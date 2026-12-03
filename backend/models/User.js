import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    bio: { type: String, default: '', maxlength: 280 },
    homeCity: { type: String, default: '', maxlength: 80 },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
