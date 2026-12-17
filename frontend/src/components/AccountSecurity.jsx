// Account security panel: email status, change password, optional email sign-in codes.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

export default function AccountSecurity() {
  const { user, config, refresh, replaceSession } = useAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');
  const [bad, setBad] = useState(false);
  const [mfaPw, setMfaPw] = useState('');
  if (!user) return null;
  const say = (m, isBad = false) => { setMsg(m); setBad(isBad); };
  const change = async (e) => {
    e.preventDefault();
    try { const d = await api('/auth/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: next } }); replaceSession(d.token); setCur(''); setNext(''); say(d.message); }
    catch (er) { say(er.message, true); }
  };
  const mfa = async (enable) => {
    try { await api('/auth/mfa', { method: 'POST', body: { enable, password: mfaPw } }); setMfaPw(''); await refresh(); say(enable ? 'Sign-in codes are on.' : 'Sign-in codes are off.'); }
    catch (er) { say(er.message, true); }
  };
  return (
    <section className="panel account-security" aria-labelledby="sec-h" data-testid="account-security">
      <h2 id="sec-h" className="h-small">Account security</h2>
      <p>Email: <strong>{user.email}</strong> · {user.emailVerified ? <span data-testid="verified-badge">confirmed</span> : <span data-testid="unverified-badge">not confirmed yet</span>}{user.googleLinked ? ' · Google linked' : ''}</p>
      {user.hasPassword ? (
        <form onSubmit={change} className="ed-grid">
          <div className="field"><label htmlFor="cp">Current password</label><input id="cp" className="input" type="password" required value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></div>
          <div className="field"><label htmlFor="np">New password</label><input id="np" className="input" type="password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></div>
          <div className="field"><button className="btn" type="submit">Change password</button></div>
        </form>
      ) : <p className="muted">You sign in with Google. To also use a password, use “Forgot your password?” on the login page.</p>}
      {user.hasPassword && config.email && (
        <div className="field">
          <label htmlFor="mp">Emailed sign-in codes <span className="muted">(optional extra step at login)</span></label>
          <input id="mp" className="input" type="password" placeholder="Your password, to confirm" value={mfaPw} onChange={(e) => setMfaPw(e.target.value)} autoComplete="current-password" />
          <button type="button" className="btn btn-quiet" onClick={() => mfa(!user.mfaEnabled)} disabled={!mfaPw}>{user.mfaEnabled ? 'Turn off codes' : 'Turn on codes'}</button>
          {!user.emailVerified && !user.mfaEnabled && <span className="muted small">Confirm your email first.</span>}
        </div>
      )}
      {msg && <p className={bad ? 'form-error' : 'ai-note'} role={bad ? 'alert' : 'status'}>{msg}</p>}
    </section>
  );
}
