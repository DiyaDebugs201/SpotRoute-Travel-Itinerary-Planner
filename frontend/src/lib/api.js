// One tiny fetch wrapper. Calls go to /api (proxied to the backend in dev and preview).
// When the frontend and API are on different hosts, set VITE_API_URL at build time, e.g. https://spotroute-api.onrender.com
const ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'roamio.token';

// Staging only: the shared access code the tester typed in. Kept for the tab's lifetime, sent with every API call.
export const gateStore = {
  get: () => { try { return sessionStorage.getItem('spotroute.access') || ''; } catch { return ''; } },
  set: (v) => { try { v ? sessionStorage.setItem('spotroute.access', v) : sessionStorage.removeItem('spotroute.access'); } catch { /* ignore */ } },
};

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } },
};

export async function api(path, { method = 'GET', body, signal } = {}) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(`${ORIGIN}/api${path}`, {
      method,
      signal,
      headers: { ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(gateStore.get() ? { 'X-Access-Code': gateStore.get() } : {}) },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    const err = new Error('Cannot reach the SpotRoute server. Is the backend running?');
    err.status = 0;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status}).`);
    err.status = res.status;
    if (data.code) err.code = data.code;
    throw err;
  }
  return data;
}

export const qs = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => v !== undefined && v !== '' && v !== null && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Upload with real progress (fetch cannot report upload progress). Resolves the parsed JSON body.
export function uploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${ORIGIN}/api${path}`);
    const token = tokenStore.get();
    if (token) x.setRequestHeader('Authorization', `Bearer ${token}`);
    if (gateStore.get()) x.setRequestHeader('X-Access-Code', gateStore.get());
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    x.onerror = () => reject(Object.assign(new Error('The upload failed. Check your connection and try again.'), { status: 0 }));
    x.ontimeout = x.onerror;
    x.onload = () => {
      let data = {};
      try { data = JSON.parse(x.responseText); } catch { /* not json */ }
      if (x.status >= 200 && x.status < 300) resolve(data);
      else reject(Object.assign(new Error(data.message || `Upload failed (${x.status}).`), { status: x.status }));
    };
    x.send(formData);
  });
}
