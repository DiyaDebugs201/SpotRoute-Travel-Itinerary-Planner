// Optional access gate for a STAGING deployment. When STAGING_ACCESS_CODE is set, every /api call except /api/health must carry the code in
// the X-Access-Code header, otherwise it gets 403 "staging_locked". Unset (the default, and always in production) it does nothing.
// This keeps a test site from being usable by anyone who stumbles on the URL. It is a shared passphrase, not per-user security.
import crypto from 'node:crypto';

const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(); const y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };

export default function stagingGate(req, res, next) {
  const code = process.env.STAGING_ACCESS_CODE;
  if (!code || req.method === 'OPTIONS' || req.path === '/health') return next();
  if (same(req.get('x-access-code') || '', code)) return next();
  res.set('X-Robots-Tag', 'noindex');
  res.status(403).json({ code: 'staging_locked', message: 'This is a private test site. Enter the access code you were given.' });
}
