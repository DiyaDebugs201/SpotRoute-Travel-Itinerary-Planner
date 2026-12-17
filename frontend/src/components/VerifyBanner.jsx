// Shown to signed-in people whose email is not confirmed yet, when the server can send email. The status always comes from the server.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

export default function VerifyBanner() {
  const { user, config, refresh } = useAuth();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user || user.emailVerified || !config.email) return null;
  const resend = async () => {
    setBusy(true); setMsg('');
    try { setMsg((await api('/auth/resend-verification', { method: 'POST' })).message); } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="verify-banner" role="status" data-testid="verify-banner">
      <span><strong>Confirm your email.</strong> We sent a link to {user.email}.{config.requireVerifiedEmail ? ' Until you do, AI planning, publishing and reviews are switched off.' : ''}</span>
      <span className="vb-actions">
        <button type="button" className="btn btn-quiet" onClick={resend} disabled={busy}>Resend link</button>
        <button type="button" className="btn btn-quiet" onClick={() => refresh().catch(() => {})}>I have confirmed</button>
      </span>
      {msg && <span className="small" aria-live="polite">{msg}</span>}
    </div>
  );
}
