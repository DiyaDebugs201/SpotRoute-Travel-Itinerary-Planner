import mongoose from 'mongoose';

// Secrets below (verification, reset, login code) are stored only as SHA-256 hashes. See services/tokens.js.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Not required: accounts created with Google have no password until the person sets one (via "Forgot password").
    password: { type: String, select: false },
    bio: { type: String, default: '', maxlength: 280 },
    homeCity: { type: String, default: '', maxlength: 80 },

    // Existing accounts have none of the fields below. Missing means "not verified", "no Google", "no MFA", "token version 0": nothing to migrate.
    emailVerified: { type: Boolean, default: false },
    emailVerifiedAt: Date,
    googleId: { type: String, index: { unique: true, sparse: true } },
    tokenVersion: { type: Number, default: 0 }, // bumped on password change/reset to sign out every other session

    verifyHash: { type: String, select: false },
    verifyExpires: { type: Date, select: false },
    verifySentAt: { type: Date, select: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    resetSentAt: { type: Date, select: false },

    mfaEnabled: { type: Boolean, default: false }, // optional email-code step at password sign-in
    otpHash: { type: String, select: false },
    otpExpires: { type: Date, select: false },
    otpAttempts: { type: Number, default: 0, select: false },
    otpSentAt: { type: Date, select: false },

    knownDevices: { type: [{ h: String, at: Date, _id: false }], default: [], select: false }, // keyed hashes, never raw IPs or user agents
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
