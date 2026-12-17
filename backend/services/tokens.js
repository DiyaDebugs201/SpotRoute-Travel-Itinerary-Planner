// One-time secrets (email verification, password reset, login codes). Only a SHA-256 hash is ever stored, so a database leak does not
// hand out working links, and nothing here is ever logged.
import crypto from 'node:crypto';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const newToken = () => crypto.randomBytes(32).toString('base64url');
// A 6-digit code from a CSPRNG (no modulo bias for 0..999999 because randomInt is uniform).
export const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
export const minutes = (n) => new Date(Date.now() + n * 60_000);
