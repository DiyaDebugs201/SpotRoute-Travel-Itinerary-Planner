import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { saveImage, sniff, storageInfo } from '../services/storage.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64');

test('sniff accepts real images and rejects disguised text', () => {
  assert.equal(sniff(PNG), 'png');
  assert.equal(sniff(Buffer.from('<html>hello world</html>')), null);
  assert.equal(sniff(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])), 'jpg');
});

test('Cloudinary path sends a correctly signed upload (stubbed network, not a live call)', async () => {
  const saved = { ...process.env }; const realFetch = globalThis.fetch;
  process.env.CLOUDINARY_URL = 'cloudinary://KEY123:SECRET456@democloud';
  let seen;
  globalThis.fetch = async (url, init) => { seen = { url, form: init.body }; return new Response(JSON.stringify({ secure_url: 'https://res.cloudinary.com/democloud/image/upload/x.png' }), { status: 200 }); };
  try {
    assert.equal(storageInfo().provider, 'cloudinary');
    assert.equal(await saveImage(PNG, 'png', 'http://x'), 'https://res.cloudinary.com/democloud/image/upload/x.png');
    assert.equal(seen.url, 'https://api.cloudinary.com/v1_1/democloud/image/upload');
    const ts = seen.form.get('timestamp');
    const expected = crypto.createHash('sha1').update(`folder=spotroute&timestamp=${ts}SECRET456`).digest('hex');
    assert.equal(seen.form.get('signature'), expected);
    assert.equal(seen.form.get('api_key'), 'KEY123');
    // A rejection from Cloudinary becomes a clean 502, not a crash.
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Invalid Signature' } }), { status: 401 });
    await assert.rejects(saveImage(PNG, 'png', 'http://x'), (e) => e.status === 502);
  } finally { globalThis.fetch = realFetch; process.env = saved; delete process.env.CLOUDINARY_URL; }
});

test('local storage fallback writes a file and returns a URL', async () => {
  delete process.env.CLOUDINARY_URL; delete process.env.CLOUDINARY_CLOUD_NAME;
  assert.equal(storageInfo().provider, 'local');
  const url = await saveImage(PNG, 'png', 'http://localhost:5000');
  assert.match(url, /^http:\/\/localhost:5000\/uploads\/[0-9a-f-]+\.png$/);
});
