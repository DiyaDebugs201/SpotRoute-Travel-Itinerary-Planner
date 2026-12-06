// Shared plumbing for every outside service: one fetch wrapper with a timeout and honest errors,
// a small TTL cache, and a throttle for services with strict usage policies (Nominatim: 1 request/second).

export class ProviderError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code; // machine-readable, e.g. 'provider_unavailable'
    this.status = status;
  }
}

export const contact = () => process.env.PROVIDER_CONTACT || 'set PROVIDER_CONTACT in .env';
export const userAgent = () => `SpotRoute/1.0 (${contact()})`;

export async function fetchJson(url, { method = 'GET', headers = {}, body, timeoutMs = 12_000, label = 'service' } = {}) {
  let res;
  try {
    res = await fetch(url, { method, headers: { 'User-Agent': userAgent(), Accept: 'application/json', ...headers }, body, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new ProviderError('provider_unavailable', timedOut ? `${label} did not answer in time.` : `${label} could not be reached.`, timedOut ? 504 : 502);
  }
  if (res.status === 429) {
    const err = new ProviderError('provider_rate_limited', `${label} is limiting requests right now. Try again shortly.`, 503);
    err.retryAfterS = Math.min(30, Number(res.headers.get('retry-after')) || 0); // seconds the service asked us to wait (capped)
    throw err;
  }
  if (!res.ok) throw new ProviderError('provider_error', `${label} returned an error (${res.status}).`, 502);
  const raw = await res.text().catch(() => '');
  try { return JSON.parse(raw); } catch {
    // Diagnostic for the server log only (never shown to visitors): what did the service actually send?
    const snip = raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
    console.warn(`[provider] unreadable body from ${new URL(url).host}: status ${res.status}, content-type "${res.headers.get('content-type') || ''}", text: ${snip}`);
    if (/runtime error|open64|No such file|dispatcher|too busy|rate_limited/i.test(snip)) throw new ProviderError('provider_unavailable', `${label} is having a problem on its side right now.`, 503);
    throw new ProviderError('provider_bad_response', `${label} sent an unreadable answer.`, 502);
  }
}

export const makeCache = (max = 500, ttlMs = 10 * 60_000) => {
  const m = new Map();
  return {
    get(k) { const e = m.get(k); if (!e) return undefined; if (e.exp < Date.now()) return undefined; return e.v; },
    // An expired entry is kept (until evicted) so a caller can fall back to it when the live service is down. Marked clearly by the caller.
    getStale(k) { const e = m.get(k); return e ? { value: e.v, ageMs: Date.now() - (e.exp - ttlMs) } : undefined; },
    set(k, v, ttl = ttlMs) { if (m.size >= max && !m.has(k)) m.delete(m.keys().next().value); m.set(k, { v, exp: Date.now() + ttl }); return v; },
    clear() { m.clear(); },
  };
};

// Identical requests made at the same moment share one outside call (a page that fires the same query twice sends it once).
export const makeCoalescer = () => {
  const inflight = new Map();
  return (key, task) => {
    if (inflight.has(key)) return inflight.get(key);
    const p = Promise.resolve().then(task).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };
};

// Runs tasks one at a time, at least `gapMs` apart.
export const makeThrottle = (gapMs) => {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(() => task());
    chain = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, gapMs)));
    return run;
  };
};

export const haversineKm = (a, b) => {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

export const validCoord = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
