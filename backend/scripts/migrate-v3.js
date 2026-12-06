// One-off, safe-to-repeat migration from SpotRoute (formerly Roamio AI) v2 to v3. Run:  npm run migrate
// It only ADDS missing fields; it never removes or rewrites existing content.
//   - activities get a stable `id`
//   - aiAssisted / creationMethod are derived from the old aiGenerated flag
//   - status defaults to "upcoming"
//   - photos get kind "cover", and the first photo becomes the cover
//   - reviews keep their whole-star ratings (they are valid half-star values)
import 'dotenv/config';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/roamio');
const col = mongoose.connection.collection('itineraries');
let touched = 0;
for await (const doc of col.find({})) {
  const set = {};
  const acts = (doc.activities || []).map((a) => (a.id ? a : { ...a, id: crypto.randomBytes(5).toString('hex'), endTime: a.endTime || '' }));
  if (acts.some((a, i) => a !== doc.activities[i])) set.activities = acts;
  if (doc.creationMethod === undefined) set.creationMethod = doc.aiGenerated ? 'ai' : 'manual';
  if (doc.aiAssisted === undefined) set.aiAssisted = Boolean(doc.aiGenerated);
  if (doc.status === undefined) set.status = 'upcoming';
  if (doc.budgetLimit === undefined) set.budgetLimit = 0;
  const imgs = (doc.images || []).map((im, i) => ({ _id: im._id || new mongoose.Types.ObjectId(), url: im.url, caption: im.caption || '', kind: im.kind || 'cover', isCover: im.isCover ?? i === 0, day: im.day ?? null, activityId: im.activityId || '', createdAt: im.createdAt || doc.createdAt || new Date() }));
  if (imgs.length && imgs.some((im, i) => !doc.images[i]._id || doc.images[i].kind === undefined)) set.images = imgs;
  if (Object.keys(set).length) { await col.updateOne({ _id: doc._id }, { $set: set }); touched += 1; }
}
console.log(`Checked ${await col.countDocuments()} itineraries, updated ${touched}.`);
await mongoose.disconnect();
