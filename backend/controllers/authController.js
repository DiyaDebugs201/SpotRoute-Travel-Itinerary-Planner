import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { mailConfigured, outbox, provider } from '../services/mailer.js';
import { googleConfigured, verifyGoogleIdToken } from '../services/google.js';
import { newCode, newToken, safeEqual, sha256, minutes } from '../services/tokens.js';
import { failureThrottle } from '../services/throttle.js';
import * as mail from '../services/authMail.js';
import { verificationEnforced } from '../middleware/auth.js';

const sign = (user) => jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' });
const challengeFor = (user) => jwt.sign({ id: user._id, purpose: 'mfa' }, process.env.JWT_SECRET, { expiresIn: '10m', algorithm: 'HS256' });
const emailOk = (e) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const GENERIC_LOGIN = 'Email or password is incorrect.';
// Some common passwords are refused outright; the list is short on purpose (length matters more than a rule set).
const WEAK = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop', 'iloveyou1', 'letmein123', 'welcome123', 'admin1234']);
export const passwordProblem = (pw, email = '') => {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use a password of at least 8 characters.';
  if (pw.length > 128) return 'Use a password of 128 characters or fewer.';
  if (WEAK.has(pw.toLowerCase())) return 'That password is too common. Choose a less guessable one.';
  if (email && pw.toLowerCase() === email.toLowerCase()) return 'Your password cannot be your email address.';
  return '';
};

export const publicUser = (u) => ({
  id: u._id, name: u.name, email: u.email, bio: u.bio, homeCity: u.homeCity,
  emailVerified: Boolean(u.emailVerified), hasPassword: undefined, mfaEnabled: Boolean(u.mfaEnabled), googleLinked: Boolean(u.googleId),
});
// hasPassword needs the select:false field, so it is only filled where the document was loaded with it.
const withPw = (u, hasPassword) => ({ ...publicUser(u), hasPassword });

const loginFails = failureThrottle({ max: Number(process.env.LOGIN_MAX_FAILURES) || 8, windowMs: 15 * 60_000 });
export const _loginFailsForTests = loginFails;
const codeSendGap = 60_000;
// Constant-ish work for unknown emails so response time does not reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// ---- sign-in alerts ----------------------------------------------------
const ipPrefix = (ip = '') => (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') + '::' : ip.split('.').slice(0, 3).join('.') + '.x').replace('::ffff:', '');
const fingerprint = (req) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${req.get('user-agent') || ''}|${ipPrefix(req.ip)}`).digest('hex').slice(0, 32);
// First sign-in on an account only records the device; a later unseen device/network triggers an email. Failure to send never blocks sign-in.
async function noteDevice(user, req) {
  try {
    const fresh = await User.findById(user._id).select('+knownDevices');
    const h = fingerprint(req);
    const known = fresh.knownDevices || [];
    if (known.some((d) => d.h === h)) return;
    const firstEver = known.length === 0;
    fresh.knownDevices = [...known, { h, at: new Date() }].slice(-10);
    await fresh.save();
    if (!firstEver && mailConfigured()) mail.sendNewSignIn(fresh, { when: new Date().toUTCString(), where: `network ${ipPrefix(req.ip)}` }).catch(() => {});
  } catch { /* alerts are best effort */ }
}

async function issueVerification(user) {
  if (!mailConfigured()) return 'unavailable';
  const fresh = await User.findById(user._id).select('+verifySentAt');
  if (fresh.verifySentAt && Date.now() - fresh.verifySentAt.getTime() < codeSendGap) return 'wait';
  const token = newToken();
  fresh.verifyHash = sha256(token); fresh.verifyExpires = minutes(24 * 60); fresh.verifySentAt = new Date();
  await fresh.save();
  const r = await mail.sendVerification(fresh, token);
  return r.sent ? 'sent' : 'failed';
}

// ---- public config -----------------------------------------------------
export const config = (_req, res) => res.json({
  google: googleConfigured(), googleClientId: googleConfigured() ? process.env.GOOGLE_CLIENT_ID : undefined, // the client id is public by design
  email: mailConfigured(), requireVerifiedEmail: verificationEnforced(),
});

// ---- sign up / log in --------------------------------------------------
export const signup = async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!name || !emailOk(email)) return res.status(400).json({ message: 'Enter your name and a valid email address.' });
  const bad = passwordProblem(password, email);
  if (bad) return res.status(400).json({ message: bad });
  // Known trade-off (see SECURITY.md): a duplicate email is reported, because the signup form needs to say so. Rate limits slow enumeration.
  if (await User.findOne({ email })) return res.status(409).json({ message: 'An account with this email already exists.' });

  let user;
  try { user = await User.create({ name, email, password: await bcrypt.hash(password, 10) }); }
  catch (e) { if (e?.code === 11000) return res.status(409).json({ message: 'An account with this email already exists.' }); throw e; }
  await noteDevice(user, req);
  const verification = await issueVerification(user);
  res.status(201).json({ token: sign(user), user: withPw(user, true), verification });
};

export const login = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
  const password = String(req.body?.password || '').slice(0, 256);
  if (loginFails.blocked(email)) { res.set('Retry-After', String(loginFails.retryAfter(email))); return res.status(429).json({ message: 'Too many failed attempts. Wait a few minutes or reset your password.' }); }
  const user = await User.findOne({ email }).select('+password +otpSentAt');
  const okPw = await bcrypt.compare(password, user?.password || DUMMY_HASH);
  if (!user || !user.password || !okPw) { loginFails.fail(email); return res.status(401).json({ message: GENERIC_LOGIN }); }
  loginFails.clear(email);

  if (user.mfaEnabled && user.emailVerified && mailConfigured()) {
    const sent = await sendLoginCode(user);
    if (!sent) return res.status(503).json({ message: 'We could not send your sign-in code. Try again in a moment.' });
    return res.json({ mfaRequired: true, challenge: challengeFor(user) });
  }
  await noteDevice(user, req);
  res.json({ token: sign(user), user: withPw(user, true) });
};

async function sendLoginCode(user) {
  const fresh = await User.findById(user._id).select('+otpSentAt');
  if (fresh.otpSentAt && Date.now() - fresh.otpSentAt.getTime() < 30_000) return true; // a code was just sent; do not spam
  const code = newCode();
  fresh.otpHash = sha256(`${fresh._id}:${code}`); fresh.otpExpires = minutes(10); fresh.otpAttempts = 0; fresh.otpSentAt = new Date();
  await fresh.save();
  return (await mail.sendCode(fresh, code)).sent;
}
const readChallenge = (token) => { try { const d = jwt.verify(String(token || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] }); return d.purpose === 'mfa' ? d.id : null; } catch { return null; } };

export const verifyLoginCode = async (req, res) => {
  const id = readChallenge(req.body?.challenge);
  const code = String(req.body?.code || '').replace(/\s/g, '');
  const fail = () => res.status(401).json({ message: 'That code is not valid or has expired. Sign in again to get a new one.' });
  if (!id || !/^\d{6}$/.test(code)) return fail();
  const user = await User.findById(id).select('+otpHash +otpExpires +otpAttempts');
  if (!user || !user.otpHash || !user.otpExpires || user.otpExpires < new Date() || user.otpAttempts >= 5) return fail();
  if (!safeEqual(user.otpHash, sha256(`${user._id}:${code}`))) {
    user.otpAttempts += 1; if (user.otpAttempts >= 5) { user.otpHash = undefined; user.otpExpires = undefined; }
    await user.save(); return fail();
  }
  user.otpHash = undefined; user.otpExpires = undefined; user.otpAttempts = 0; await user.save(); // single use
  await noteDevice(user, req);
  res.json({ token: sign(user), user: withPw(user, true) });
};

export const resendLoginCode = async (req, res) => {
  const id = readChallenge(req.body?.challenge);
  const user = id && (await User.findById(id));
  if (user) await sendLoginCode(user).catch(() => {});
  res.json({ message: 'If the sign-in is still valid, a new code has been sent.' }); // same answer either way
};

// ---- Google ------------------------------------------------------------
export const google = async (req, res) => {
  const credential = String(req.body?.credential || '');
  if (!credential || credential.length > 4096) return res.status(400).json({ message: 'Google sign-in did not return a credential.' });
  if (!googleConfigured() && provider() !== 'dev' && process.env.NODE_ENV === 'production') return res.status(503).json({ message: 'Google sign-in is not configured on this server.' });
  let g;
  try { g = await verifyGoogleIdToken(credential); }
  catch (e) { if (e.status === 503) return res.status(503).json({ message: e.message }); return res.status(401).json({ message: 'Google could not confirm this sign-in. Please try again.' }); }
  const email = String(g.email || '').toLowerCase();
  // We only trust an email address Google itself says it verified. Never a flag sent by the browser.
  if (!g.sub || !emailOk(email) || g.emailVerified !== true) return res.status(401).json({ message: 'Your Google account email is not verified, so it cannot be used here.' });

  let user = await User.findOne({ googleId: g.sub }).select('+password');
  if (!user) {
    user = await User.findOne({ email }).select('+password');
    if (user) {
      // Linking an existing account is safe because Google proved ownership of this email. If the account's email was NEVER verified,
      // someone else may have registered it first (pre-hijack), so their password is removed and their sessions are ended.
      if (!user.emailVerified) { user.password = undefined; user.tokenVersion = (user.tokenVersion || 0) + 1; }
      user.googleId = g.sub; user.emailVerified = true; user.emailVerifiedAt ||= new Date();
      await user.save();
    } else {
      try { user = await User.create({ name: (g.name || email.split('@')[0]).slice(0, 80), email, googleId: g.sub, emailVerified: true, emailVerifiedAt: new Date() }); }
      catch (e) { if (e?.code === 11000) return res.status(409).json({ message: 'This account is already registered. Try signing in again.' }); throw e; }
    }
  }
  await noteDevice(user, req);
  res.json({ token: sign(user), user: withPw(user, Boolean(user.password)) });
};

// ---- email verification ------------------------------------------------
export const verifyEmail = async (req, res) => {
  const token = String(req.body?.token || '');
  const bad = () => res.status(400).json({ message: 'This confirmation link is invalid or has expired. Ask for a new one from your account.' });
  if (!token || token.length > 200) return bad();
  const user = await User.findOne({ verifyHash: sha256(token) }).select('+verifyHash +verifyExpires');
  if (!user || !user.verifyExpires || user.verifyExpires < new Date()) return bad();
  user.emailVerified = true; user.emailVerifiedAt = new Date(); user.verifyHash = undefined; user.verifyExpires = undefined; // single use
  await user.save();
  res.json({ message: 'Your email is confirmed.', user: publicUser(user) });
};

export const resendVerification = async (req, res) => {
  if (req.user.emailVerified) return res.json({ message: 'Your email is already confirmed.', status: 'verified' });
  const status = await issueVerification(req.user);
  if (status === 'unavailable') return res.status(503).json({ message: 'Email is not set up on this server, so confirmation links cannot be sent.' });
  if (status === 'wait') return res.status(429).json({ message: 'A link was sent a moment ago. Check your inbox, or wait a minute to ask again.' });
  if (status === 'failed') return res.status(503).json({ message: 'We could not send the email. Try again in a few minutes.' });
  res.json({ message: 'We sent a new confirmation link.', status });
};

// ---- password reset ----------------------------------------------------
export const forgotPassword = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
  const reply = { message: 'If an account exists for that email, a reset link is on its way. It expires in 30 minutes.' }; // identical for every input
  if (!emailOk(email) || !mailConfigured()) return res.json(reply);
  const user = await User.findOne({ email }).select('+resetSentAt');
  if (user && !(user.resetSentAt && Date.now() - user.resetSentAt.getTime() < codeSendGap)) {
    const token = newToken();
    user.resetHash = sha256(token); user.resetExpires = minutes(30); user.resetSentAt = new Date();
    await user.save();
    mail.sendReset(user, token).catch(() => {}); // not awaited: response time does not reveal whether the account exists
  }
  res.json(reply);
};

export const resetPassword = async (req, res) => {
  const token = String(req.body?.token || '');
  const password = String(req.body?.password || '');
  const bad = () => res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' });
  if (!token || token.length > 200) return bad();
  const user = await User.findOne({ resetHash: sha256(token) }).select('+resetHash +resetExpires');
  if (!user || !user.resetExpires || user.resetExpires < new Date()) return bad();
  const problem = passwordProblem(password, user.email);
  if (problem) return res.status(400).json({ message: problem });
  user.password = await bcrypt.hash(password, 10);
  user.resetHash = undefined; user.resetExpires = undefined; // single use
  user.tokenVersion = (user.tokenVersion || 0) + 1; // every existing session ends
  user.emailVerified = true; user.emailVerifiedAt ||= new Date(); // receiving the link proves the mailbox
  await user.save();
  loginFails.clear(user.email);
  mail.sendPasswordChanged(user).catch(() => {});
  res.json({ message: 'Your password has been changed. Please log in.' });
};

// ---- signed-in account actions -----------------------------------------
export const me = async (req, res) => {
  const u = await User.findById(req.user._id).select('+password');
  res.json({ user: withPw(u, Boolean(u.password)) });
};

export const updateMe = async (req, res) => {
  const { name, bio, homeCity } = req.body || {};
  if (typeof name === 'string' && name.trim()) req.user.name = name.trim().slice(0, 80);
  if (typeof bio === 'string') req.user.bio = bio.slice(0, 280);
  if (typeof homeCity === 'string') req.user.homeCity = homeCity.slice(0, 80);
  await req.user.save(); // email, googleId, emailVerified, mfaEnabled and tokenVersion are never taken from the request body
  res.json({ user: publicUser(req.user) });
};

export const changePassword = async (req, res) => {
  const current = String(req.body?.currentPassword || '');
  const next = String(req.body?.newPassword || '');
  const user = await User.findById(req.user._id).select('+password');
  if (!user.password) return res.status(400).json({ message: 'This account has no password yet. Use "Forgot password" on the login page to set one.' });
  if (!(await bcrypt.compare(current, user.password))) return res.status(403).json({ message: 'Your current password is not correct.' });
  const problem = passwordProblem(next, user.email);
  if (problem) return res.status(400).json({ message: problem });
  user.password = await bcrypt.hash(next, 10);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  mail.sendPasswordChanged(user).catch(() => {});
  res.json({ message: 'Password changed. Other sessions were signed out.', token: sign(user) }); // a fresh token keeps THIS session going
};

export const setMfa = async (req, res) => {
  const enable = req.body?.enable === true;
  const user = await User.findById(req.user._id).select('+password');
  if (!user.password || !(await bcrypt.compare(String(req.body?.password || ''), user.password))) return res.status(403).json({ message: 'Enter your current password to change this setting.' });
  if (enable && (!user.emailVerified || !mailConfigured())) return res.status(400).json({ message: 'Confirm your email first (and the server needs email set up) before turning on sign-in codes.' });
  user.mfaEnabled = enable; await user.save();
  res.json({ user: withPw(user, true) });
};

// Development only: read what the dev mailer would have sent. 404 unless MAIL_PROVIDER=dev and not production.
export const devOutbox = (req, res) => {
  if (provider() !== 'dev') return res.status(404).json({ message: 'Not found.' });
  const to = String(req.query.to || '').toLowerCase();
  res.json(outbox.filter((m) => !to || m.to.toLowerCase() === to));
};
