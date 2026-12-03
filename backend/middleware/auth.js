import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const readUser = async (req) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return null;
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  return User.findById(decoded.id);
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

export default auth;
