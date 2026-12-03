// Run:  npm run ai:check   (from backend/)
// Lists the models your key can use and times a tiny JSON request on each candidate,
// so you can pick GEMINI_MODEL from facts instead of guessing names.
import 'dotenv/config';

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('GEMINI_API_KEY is not set in backend/.env'); process.exit(1); }
const base = 'https://generativelanguage.googleapis.com/v1beta';

const list = await fetch(`${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20_000) }).catch((e) => { console.error('Cannot reach Google:', e.message); process.exit(1); });
if (!list.ok) { console.error('Listing models failed:', list.status, (await list.text()).slice(0, 300)); process.exit(1); }
const models = (await list.json()).models
  .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini/.test(m.name))
  .map((m) => m.name.replace('models/', ''));
console.log('Models your key can call:\n  ' + models.join('\n  '));

const candidates = [process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
  .filter((m, i, a) => m && models.includes(m) && a.indexOf(m) === i);
console.log('\nTiming a small JSON request on each:');
for (const model of candidates) {
  const t = Date.now();
  try {
    const r = await fetch(`${base}/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with JSON {"ok":true}' }] }], generationConfig: { responseMimeType: 'application/json' } }),
      signal: AbortSignal.timeout(60_000),
    });
    console.log(`  ${model}: HTTP ${r.status} in ${((Date.now() - t) / 1000).toFixed(1)}s${r.ok ? '' : ' ' + (await r.text()).slice(0, 160)}`);
  } catch (e) { console.log(`  ${model}: ${e.name} after ${((Date.now() - t) / 1000).toFixed(0)}s`); }
}
console.log('\nPut the fastest working one in backend/.env as GEMINI_MODEL=...');
