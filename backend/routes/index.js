import express from 'express';
import { auth, optionalAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import * as authC from '../controllers/authController.js';
import * as itC from '../controllers/itineraryController.js';
import * as revC from '../controllers/reviewController.js';
import * as userC from '../controllers/userController.js';
import * as aiC from '../controllers/aiController.js';
import * as placeC from '../controllers/placeController.js';
import * as expC from '../controllers/expenseController.js';
import * as mapC from '../controllers/mapController.js';
import { upload } from '../controllers/uploadController.js';

const router = express.Router();
const limit = (max, message, windowMs = 60_000) => rateLimit({ windowMs, max, message });

// Auth. Every one of these is rate limited by IP; login is also throttled per account in the controller.
const authLimit = (max) => limit(max, 'Too many attempts. Try again in a few minutes.', 15 * 60_000);
router.get('/auth/config', authC.config);
router.post('/auth/signup', authLimit(30), authC.signup);
router.post('/auth/login', authLimit(30), authC.login);
router.post('/auth/login/verify-code', authLimit(30), authC.verifyLoginCode);
router.post('/auth/login/resend-code', authLimit(15), authC.resendLoginCode);
router.post('/auth/google', authLimit(30), authC.google);
router.post('/auth/verify-email', authLimit(30), authC.verifyEmail);
router.post('/auth/resend-verification', auth, authLimit(10), authC.resendVerification);
router.post('/auth/forgot-password', authLimit(10), authC.forgotPassword);
router.post('/auth/reset-password', authLimit(20), authC.resetPassword);
router.post('/auth/change-password', auth, authLimit(10), authC.changePassword);
router.post('/auth/mfa', auth, authLimit(10), authC.setMfa);
router.get('/auth/me', auth, authC.me);
router.patch('/auth/me', auth, authC.updateMe);
router.get('/dev/outbox', authC.devOutbox); // 404 unless MAIL_PROVIDER=dev outside production

// Destinations: curated (featured) and discovered (geocoder). Public: these pages carry no personal data.
router.get('/destinations', placeC.listCurated);
router.get('/destinations/:slug', placeC.oneCurated);
router.get('/places/search', limit(Number(process.env.GEO_RATE_LIMIT) || 30, 'You are searching fast. Wait a moment and try again.'), placeC.search);
// Signed-in only: it reaches outside services for a position the traveller pinned. Must come before /places/:id.
router.get('/places/at', auth, limit(30, 'Too many requests. Wait a moment.'), placeC.stopDetails);
router.get('/places/:id', limit(60, 'Too many requests. Wait a moment.'), placeC.detail);
router.get('/places/:id/attractions', limit(30, 'Too many requests. Wait a moment.'), placeC.attractions);

// Itineraries. Static paths come before /:id.
router.get('/itineraries', optionalAuth, itC.listPublic);
router.get('/itineraries/mine', auth, itC.listMine);
router.get('/itineraries/saved', auth, itC.listSaved);
router.post('/itineraries', auth, itC.create);
router.get('/itineraries/:id', optionalAuth, itC.getOne); // signed-out visitors receive a preview only
router.put('/itineraries/:id', auth, itC.update);
router.delete('/itineraries/:id', auth, itC.remove);
router.patch('/itineraries/:id/share', auth, itC.setShared);
router.patch('/itineraries/:id/status', auth, itC.setStatus);
router.post('/itineraries/:id/like', auth, itC.toggleLike);
router.post('/itineraries/:id/save', auth, itC.toggleSave);
router.get('/itineraries/:id/reviews', optionalAuth, revC.forItinerary);

// Photos (owner only)
const photoLimit = limit(30, 'Too many uploads. Wait a minute.');
router.post('/itineraries/:id/photos', auth, photoLimit, itC.addPhoto);
router.patch('/itineraries/:id/photos/:photoId', auth, itC.patchPhoto);
router.delete('/itineraries/:id/photos/:photoId', auth, itC.deletePhoto);

// Budget and actual expenses (owner only)
router.get('/itineraries/:id/budget', auth, expC.budget);
router.get('/itineraries/:id/expenses', auth, expC.list);
router.post('/itineraries/:id/expenses', auth, expC.create);
router.put('/itineraries/:id/expenses/:expenseId', auth, expC.update);
router.delete('/itineraries/:id/expenses/:expenseId', auth, expC.remove);

// Generic image upload (kept for compatibility): logged-in users only
router.post('/uploads', auth, photoLimit, upload);

// Reviews
router.post('/reviews', auth, requireVerified, limit(20, 'You are posting too fast. Wait a minute.'), revC.create);
router.get('/reviews/mine', auth, revC.mine);
router.put('/reviews/:id', auth, revC.update);
router.delete('/reviews/:id', auth, revC.remove);

// Travellers
router.get('/users/me/stats', auth, userC.myStats);
router.get('/users/:id', userC.profile);

// Maps: routes and accommodation. Signed-in only, rate limited (each call reaches an outside service).
router.get('/map/status', mapC.routeStatus);
router.post('/route', auth, limit(Number(process.env.ROUTE_RATE_LIMIT) || 60, 'Too many route requests. Wait a moment.'), mapC.getRoute);
router.get('/stays', auth, limit(20, 'Too many accommodation searches. Wait a moment.'), mapC.stays);

// AI. Rate limited because every call costs money on a real key.
const aiLimit = limit(Number(process.env.AI_RATE_LIMIT) || 8, 'You are planning fast. Wait a minute and try again.');
router.get('/ai/status', aiC.status);
// Generating costs money on a real key, so it needs an account. Enforced here, not by hiding the button. The limiter runs after auth so it counts per account.
router.post('/ai/generate', auth, requireVerified, aiLimit, aiC.generate);
// Everything that touches a user's own itinerary or reviews requires an account, enforced here on the server.
router.post('/ai/regenerate-day', auth, requireVerified, aiLimit, aiC.regenerate);
router.post('/ai/assistant', auth, requireVerified, aiLimit, aiC.assistant);
router.post('/ai/review-insights', auth, requireVerified, aiLimit, aiC.insights);

export default router;
