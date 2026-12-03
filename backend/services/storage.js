// Image storage. Cloudinary when configured, otherwise the local uploads/ folder (fine for development,
// not for hosts with ephemeral disks).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');

// Decide from the first bytes, never from the client's claimed type.
export const sniff = (buf) => {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
};
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const cloudConfig = () => {
  if (process.env.CLOUDINARY_URL) {
    try {
      const u = new URL(process.env.CLOUDINARY_URL); // cloudinary://key:secret@cloud
      return { key: decodeURIComponent(u.username), secret: decodeURIComponent(u.password), cloud: u.hostname };
    } catch { return null; }
  }
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  return cloud && key && secret ? { cloud, key, secret } : null;
};

export const storageInfo = () => ({ provider: cloudConfig() ? 'cloudinary' : 'local' });

export async function saveImage(buf, ext, publicBase) {
  const cfg = cloudConfig();
  if (cfg) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'spotroute';
    const signature = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${cfg.secret}`).digest('hex');
    const form = new FormData();
    form.set('file', new Blob([buf], { type: MIME[ext] }), `upload.${ext}`);
    form.set('api_key', cfg.key);
    form.set('timestamp', String(timestamp));
    form.set('folder', folder);
    form.set('signature', signature);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/image/upload`, { method: 'POST', body: form });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.secure_url) {
      const err = new Error('The image host rejected the upload. Check your Cloudinary settings.');
      err.status = 502;
      console.error('Cloudinary error:', data?.error?.message || r.status);
      throw err;
    }
    return data.secure_url;
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), buf);
  return `${publicBase}/uploads/${name}`;
}

// Best-effort removal when a photo or itinerary is deleted. Never throws: a leftover file is a smaller
// problem than a failed delete, and the database record is already gone.
export async function deleteImage(url) {
  try {
    const cfg = cloudConfig();
    const local = url.match(/\/uploads\/([0-9a-f-]+\.(?:jpg|png|webp))$/);
    if (local) { await fs.unlink(path.join(UPLOAD_DIR, local[1])); return true; }
    if (cfg && url.startsWith(`https://res.cloudinary.com/${cfg.cloud}/`)) {
      const m = url.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i);
      if (!m) return false;
      const timestamp = Math.floor(Date.now() / 1000);
      const publicId = decodeURIComponent(m[1]);
      const signature = crypto.createHash('sha1').update(`public_id=${publicId}&timestamp=${timestamp}${cfg.secret}`).digest('hex');
      const form = new FormData();
      form.set('public_id', publicId); form.set('api_key', cfg.key); form.set('timestamp', String(timestamp)); form.set('signature', signature);
      const r = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/image/destroy`, { method: 'POST', body: form });
      return r.ok;
    }
  } catch { /* ignore */ }
  return false;
}
