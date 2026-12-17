import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { mailConfigured } from '../services/mailer.js';

const readUser = async (req) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return null;
  const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (decoded.purpose) return null; // short-lived challenge tokens (e.g. the sign-in code step) are never session tokens
  const user = await User.findById(decoded.id);
  // A password change/reset bumps tokenVersion, which retires every older token. Old tokens without a version count as 0.
  if (!user || (decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) return null;
  return user;
};

// Requires a valid token.
export const auth = async (req, res, next) => {
  try {
    const user = await readUser(req);
    if (!user) return res.status(401).json({ message: 'Please log in to continue.' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }
};

// Attaches req.user when a valid token is present, otherwise continues as a guest.
export const optionalAuth = async (req, _res, next) => {
  try {
    req.user = await readUser(req);
  } catch {
    req.user = null;
  }
  next();
};

// Verified email is required for features that cost money or are visible to others. REQUIRE_VERIFIED_EMAIL=true|false overrides;
// unset means "enforce only when email can actually be delivered", so a deployment without a mail provider is never locked out.
export const verificationEnforced = () => (process.env.REQUIRE_VERIFIED_EMAIL ? process.env.REQUIRE_VERIFIED_EMAIL === 'true' : mailConfigured());
export const mustVerify = (user) => verificationEnforced() && !user?.emailVerified;
export const VERIFY_MESSAGE = 'Please confirm your email address to use this. You can resend the confirmation link from your account.';
export const requireVerified = (req, res, next) => (mustVerify(req.user) ? res.status(403).json({ code: 'email_not_verified', message: VERIFY_MESSAGE }) : next());

export default auth;
