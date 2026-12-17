// Per-key failure counter (in memory). Used to slow password guessing against ONE account regardless of the attacker's IP.
// The key is the submitted email string whether or not an account exists, so the lock gives away nothing about which emails are registered.
// Use a shared store (Redis) if you ever run more than one server instance.
export function failureThrottle({ max = 8, windowMs = 15 * 60_000 } = {}) {
  const m = new Map();
  setInterval(() => { const n = Date.now(); for (const [k, v] of m) if (v.reset < n) m.delete(k); }, windowMs).unref();
  return {
    blocked(key) { const e = m.get(key); return Boolean(e && e.reset > Date.now() && e.count >= max); },
    retryAfter(key) { const e = m.get(key); return e ? Math.max(1, Math.ceil((e.reset - Date.now()) / 1000)) : 0; },
    fail(key) { const n = Date.now(); const e = m.get(key); if (!e || e.reset < n) m.set(key, { count: 1, reset: n + windowMs }); else e.count += 1; },
    clear(key) { m.delete(key); },
    reset() { m.clear(); },
  };
}
