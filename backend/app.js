import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import stagingGate from './middleware/stagingGate.js';
import routes from './routes/index.js';
import { UPLOAD_DIR } from './services/storage.js';

const app = express();
// Behind a host's proxy (Render, Railway, Fly) set TRUST_PROXY=1 so rate limits see real client IPs.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// Security headers (nosniff, frame denial, HSTS over HTTPS, no referrer leakage, ...). It is a JSON API, so a strict CSP costs nothing.
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, referrerPolicy: { policy: 'no-referrer' } }));

const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim());
app.use(cors({ origin: origins }));
// Photos go through /api/uploads, so JSON bodies stay small.
app.use(express.json({ limit: '1mb' }));

// Local uploads (used when Cloudinary is not configured). nosniff stops a wrongly typed file being run as a page.
app.use('/uploads', express.static(UPLOAD_DIR, { setHeaders: (res) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Cross-Origin-Resource-Policy', 'cross-origin'); } }));

app.get('/api/health', (_req, res) => res.json({ message: 'Server is running' }));
app.use('/api', stagingGate, routes);

app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) { if (err.code && String(err.code).startsWith('provider_')) console.warn(`[provider] ${err.code}: ${err.message}`); else console.error(err); }
  // Errors we raise on purpose carry a status and a user-safe message; anything else stays generic.
  res.status(status).json({ message: err.status || status < 500 ? err.message : 'Something went wrong on our side.', ...(err.code ? { code: err.code } : {}) });
});

export default app;
