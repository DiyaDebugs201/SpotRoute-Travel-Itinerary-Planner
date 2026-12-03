import multer from 'multer';
import { saveImage, sniff } from '../services/storage.js';

const MAX = 5 * 1024 * 1024;
const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } }).single('image');

// Reads one image from the request and checks it. Resolves { buffer, ext } or has already answered with an error.
export const readImage = (req, res) => new Promise((resolve) => {
  parser(req, res, (err) => {
    if (err) {
      res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'That image is over 5 MB.' : 'Could not read the upload. Send one image in the "image" field.' });
      return resolve(null);
    }
    if (!req.file) { res.status(400).json({ message: 'Choose an image to upload.' }); return resolve(null); }
    const ext = sniff(req.file.buffer);
    if (!ext) { res.status(415).json({ message: 'Only JPG, PNG and WebP images are accepted.' }); return resolve(null); }
    resolve({ buffer: req.file.buffer, ext });
  });
});

export const publicBase = (req) => process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;

export const upload = (req, res, next) => {
  parser(req, res, async (err) => {
    try {
      if (err) {
        const message = err.code === 'LIMIT_FILE_SIZE' ? 'That image is over 5 MB.' : 'Could not read the upload. Send one image in the "image" field.';
        return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message });
      }
      if (!req.file) return res.status(400).json({ message: 'Choose an image to upload.' });
      const ext = sniff(req.file.buffer);
      if (!ext) return res.status(415).json({ message: 'Only JPG, PNG and WebP images are accepted.' });
      const base = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;
      res.status(201).json({ url: await saveImage(req.file.buffer, ext, base) });
    } catch (e) { next(e); }
  });
};
