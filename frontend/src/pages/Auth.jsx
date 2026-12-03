import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Plate from '../components/Plate.jsx';
import RouteDraw from '../components/RouteDraw.jsx';
import { useAuth } from '../lib/auth.jsx';

export default function Auth({ mode }) {
  const signup = mode === 'signup';
  const { user, login, signup: doSignup } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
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
      if (signup) await doSignup(f.name, f.email, f.password); else await login(f.email, f.password);
      nav(from, { replace: true });
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  };

  return (
    <div className="page auth">
      <div className="auth-art" aria-hidden="true">
        <Plate slug="leh" name="" tone="#8A9FB4" ratio="3 / 4" photo={false} className="auth-plate"><RouteDraw labels={false} className="hero-route" /></Plate>
      </div>
      <form className="auth-form" onSubmit={submit}>
        <h1 className="h-page">{signup ? 'Create your account' : 'Log in'}</h1>
        <p className="muted">{signup ? 'Save trips, share them, and review other travellers’ plans.' : 'Pick up where you left off.'}</p>
        {signup && <div className="field"><label htmlFor="n">Name</label><input id="n" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>}
        <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
        <div className="field"><label htmlFor="p">Password</label><input id="p" className="input" type="password" required minLength={signup ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={signup ? 'new-password' : 'current-password'} />{signup && <small className="muted">At least 8 characters.</small>}</div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-block" type="submit" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Log in'}</button>
        <p className="muted">{signup ? 'Already have an account?' : 'New to SpotRoute?'} <Link className="link" to={`${signup ? '/login' : '/signup'}${nextQs}`} state={loc.state}>{signup ? 'Log in' : 'Create an account'}</Link></p>
      </form>
    </div>
  );
}
