// Empties a TEST database (staging). Refuses to touch a database whose name does not contain "staging" or "test", and needs --yes.
//   MONGO_URI="mongodb+srv://.../spotroute_staging" node scripts/purge-test-data.js --yes
import 'dotenv/config';
import mongoose from 'mongoose';

const uri = process.env.MONGO_URI || '';
const name = (uri.split('?')[0].split('/').pop() || '').toLowerCase();
if (!/(staging|test)/.test(name)) { console.error(`Refusing: database "${name || '(none)'}" does not look like a test database (its name must contain "staging" or "test").`); process.exit(1); }
if (!process.argv.includes('--yes')) { console.error(`This deletes ALL data in "${name}". Run again with --yes to confirm.`); process.exit(1); }
await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
const cols = await mongoose.connection.db.listCollections().toArray();
for (const c of cols) { const r = await mongoose.connection.collection(c.name).deleteMany({}); console.log(`${c.name}: removed ${r.deletedCount}`); }
await mongoose.disconnect();
console.log('Done. Uploaded images (if you used Cloudinary) must be deleted from the Cloudinary dashboard separately.');
