// "Sign in with Google" using Google Identity Services. Only the PUBLIC client id (served by /api/auth/config) is used here.
// The browser hands us a signed ID token; the server verifies it (signature, audience, issuer, expiry). Nothing from this button is trusted on its own.
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

const SRC = 'https://accounts.google.com/gsi/client';
let loading = null;
const loadScript = () => (loading ||= new Promise((res, rej) => {
  if (window.google?.accounts?.id) return res();
  const s = document.createElement('script');
  s.src = SRC; s.async = true; s.onload = res; s.onerror = () => { loading = null; rej(new Error('blocked')); };
  document.head.appendChild(s);
}));

export default function GoogleButton({ onDone, onError, text = 'continue_with' }) {
  const { config, google } = useAuth();
  const box = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!config.google || !config.googleClientId) return undefined;
    let dead = false;
    loadScript().then(() => {
      if (dead || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async (r) => { try { await google(r.credential); onDone?.(); } catch (e) { onError?.(e.message); } },
      });
      window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text, shape: 'pill', width: Math.min(340, box.current.parentElement?.clientWidth || 320) });
    }).catch(() => !dead && setFailed(true));
    return () => { dead = true; };
  }, [config.google, config.googleClientId, google, onDone, onError, text]);
  if (!config.google) return null;
  return (
    <div className="google-wrap" data-testid="google-button">
      <div ref={box} />
      {failed && <p className="muted small">Google sign-in could not load (a blocker or network may be stopping it). You can still use email and password.</p>}
    </div>
  );
}
