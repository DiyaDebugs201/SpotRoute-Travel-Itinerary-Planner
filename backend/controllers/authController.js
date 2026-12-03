import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const sign = (user) => jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, bio: u.bio, homeCity: u.homeCity });
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export const signup = async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!name || !emailOk(email)) return res.status(400).json({ message: 'Enter your name and a valid email address.' });
  if (password.length < 8) return res.status(400).json({ message: 'Use a password of at least 8 characters.' });
  if (await User.findOne({ email })) return res.status(409).json({ message: 'An account with this email already exists.' });

  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), user: publicUser(user) });
};

export const login = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = await User.findOne({ email }).select('+password');
  // Same message for unknown email and wrong password, so accounts cannot be probed.
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Email or password is incorrect.' });
  }
  res.json({ token: sign(user), user: publicUser(user) });
};

export const me = (req, res) => res.json({ user: publicUser(req.user) });

export const updateMe = async (req, res) => {
  const { name, bio, homeCity } = req.body || {};
  if (typeof name === 'string' && name.trim()) req.user.name = name.trim().slice(0, 80);
  if (typeof bio === 'string') req.user.bio = bio.slice(0, 280);
  if (typeof homeCity === 'string') req.user.homeCity = homeCity.slice(0, 80);
  await req.user.save();
  res.json({ user: publicUser(req.user) });
};
