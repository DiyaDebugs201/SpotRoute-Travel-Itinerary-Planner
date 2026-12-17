// Forgot password, reset password and email confirmation. The reset and confirm tokens come from the emailed link; the page only forwards them.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

const Shell = ({ title, children }) => (
  <div className="page narrow"><div className="auth-form" style={{ margin: '0 auto' }}><h1 className="h-page">{title}</h1>{children}</div></div>
);

export function ForgotPassword() {
  const { config } = useAuth();
  const [email, setEmail] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { setDone((await api('/auth/forgot-password', { method: 'POST', body: { email } })).message); } catch (er) { setErr(er.message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Reset your password">
      {done ? <p role="status" data-testid="forgot-done">{done} Check your spam folder if it does not arrive.</p> : (
        <form onSubmit={submit}>
          <p className="muted">Enter your account email and we will send a link to choose a new password.</p>
          {!config.email && <p className="ai-note">Email is not set up on this server, so reset links cannot be sent yet.</p>}
          <div className="field"><label htmlFor="fe">Email</label><input id="fe" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-block" disabled={busy}>{busy ? 'One moment…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="muted"><Link className="link" to="/login">Back to log in</Link></p>
    </Shell>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const token = sp.get('token') || '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  // Take the token out of the address bar and history right away, so it is not left in screenshots, shared URLs or browser history.
  useEffect(() => { if (token) window.history.replaceState(null, '', window.location.pathname); }, [token]);
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (pw !== pw2) { setErr('The two passwords do not match.'); return; }
    setBusy(true);
    try { await api('/auth/reset-password', { method: 'POST', body: { token, password: pw } }); setOk(true); setTimeout(() => nav('/login', { replace: true }), 2500); }
    catch (er) { setErr(er.message); } finally { setBusy(false); }
  };
  if (!token && !ok) return <Shell title="Reset your password"><p>This page needs the link from your email. <Link className="link" to="/forgot-password">Request a new link</Link>.</p></Shell>;
  return (
    <Shell title="Choose a new password">
      {ok ? <p role="status" data-testid="reset-done">Your password has been changed. Taking you to log in…</p> : (
        <form onSubmit={submit}>
          <div className="field"><label htmlFor="rp">New password</label><input id="rp" className="input" type="password" required minLength={8} maxLength={128} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></div>
          <div className="field"><label htmlFor="rp2">Repeat it</label><input id="rp2" className="input" type="password" required minLength={8} maxLength={128} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></div>
          {err && <p className="form-error" role="alert">{err} {/invalid|expired/.test(err) && <Link className="link" to="/forgot-password">Request a new link</Link>}</p>}
          <button className="btn btn-block" disabled={busy}>{busy ? 'One moment…' : 'Change password'}</button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmail() {
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const { user, refresh } = useAuth();
  const [state, setState] = useState(token ? 'working' : 'missing');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!token) return;
    window.history.replaceState(null, '', window.location.pathname);
    api('/auth/verify-email', { method: 'POST', body: { token } })
      .then((d) => { setState('ok'); setMsg(d.message); if (user) refresh().catch(() => {}); })
      .catch((e) => { setState('bad'); setMsg(e.message); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  return (
    <Shell title="Confirm your email">
      {state === 'working' && <p>Confirming…</p>}
      {state === 'ok' && <p role="status" data-testid="verify-ok">{msg} You can now generate trips, publish them and write reviews.</p>}
      {state === 'bad' && <p className="form-error" role="alert">{msg}</p>}
      {state === 'missing' && <p>This page needs the link from your confirmation email.</p>}
      <p className="muted">{user ? <Link className="link" to="/dashboard">Go to your trips</Link> : <Link className="link" to="/login">Log in</Link>}</p>
    </Shell>
  );
}
