import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Plate from '../components/Plate.jsx';
import RouteDraw from '../components/RouteDraw.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';

export default function Auth({ mode }) {
  const signup = mode === 'signup';
  const { user, login, verifyCode, signup: doSignup, config } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [sp] = useSearchParams();
  // ?next= is where to go after signing in. Only same-site paths are accepted (no open redirect). Plain login goes to the dashboard.
  const rawNext = sp.get('next') || loc.state?.from || '';
  const from = /^\/(?!\/)[\w\-./?=&%#]*$/.test(rawNext) && !rawNext.startsWith('/login') && !rawNext.startsWith('/signup') ? rawNext : '/dashboard';
  const nextQs = sp.get('next') ? `?next=${encodeURIComponent(sp.get('next'))}` : '';

  if (user) return <Navigate to={from} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (signup) { await doSignup(f.name, f.email, f.password); nav(from, { replace: true }); }
      else {
        const r = await login(f.email, f.password);
        if (r?.mfaRequired) setChallenge(r.challenge); else nav(from, { replace: true });
      }
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  };
  const submitCode = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await verifyCode(challenge, code); nav(from, { replace: true }); }
    catch (er) { setErr(er.message); } finally { setBusy(false); }
  };
  const resend = async () => { setErr(''); try { await api('/auth/login/resend-code', { method: 'POST', body: { challenge } }); setErr('If the sign-in is still valid, a new code is on its way.'); } catch (er) { setErr(er.message); } };

  return (
    <div className="page auth">
      <div className="auth-art" aria-hidden="true">
        <Plate slug="leh" name="" tone="#7F93A8" ratio="3 / 4" photo={false} className="auth-plate"><RouteDraw labels={false} className="hero-route" /></Plate>
      </div>
      {challenge ? (
        <form className="auth-form" onSubmit={submitCode}>
          <h1 className="h-page">Check your email</h1>
          <p className="muted">We sent a 6-digit code to {f.email}. It expires in 10 minutes.</p>
          <div className="field"><label htmlFor="otp">Sign-in code</label><input id="otp" className="input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-block" type="submit" disabled={busy || code.length !== 6}>{busy ? 'One moment…' : 'Continue'}</button>
          <p className="muted"><button type="button" className="link linklike" onClick={resend}>Send a new code</button> · <button type="button" className="link linklike" onClick={() => { setChallenge(null); setCode(''); setErr(''); }}>Start again</button></p>
        </form>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <h1 className="h-page">{signup ? 'Create your account' : 'Log in'}</h1>
          <p className="muted">{signup ? 'Save trips, share them, and review other travellers’ plans.' : 'Pick up where you left off.'}</p>
          {from !== '/dashboard' && <p className="ai-note" data-testid="return-note">Log in or sign up to continue. We will bring you back to what you were doing.</p>}
          <GoogleButton text={signup ? 'signup_with' : 'signin_with'} onDone={() => nav(from, { replace: true })} onError={setErr} />
          {config.google && <p className="or-rule muted" aria-hidden="true"><span>or use email</span></p>}
          {signup && <div className="field"><label htmlFor="n">Name</label><input id="n" className="input" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>}
          <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
          <div className="field"><label htmlFor="p">Password</label><input id="p" className="input" type="password" required minLength={signup ? 8 : 1} maxLength={128} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={signup ? 'new-password' : 'current-password'} />
            {signup && <span className="muted small">At least 8 characters. A short phrase works well.</span>}</div>
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-block" type="submit" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Log in'}</button>
          {!signup && <p className="muted"><Link className="link" to="/forgot-password">Forgot your password?</Link></p>}
          <p className="muted">{signup ? 'Already have an account?' : 'New to SpotRoute?'} <Link className="link" to={`${signup ? '/login' : '/signup'}${nextQs}`} state={loc.state}>{signup ? 'Log in' : 'Create an account'}</Link></p>
        </form>
      )}
    </div>
  );
}
