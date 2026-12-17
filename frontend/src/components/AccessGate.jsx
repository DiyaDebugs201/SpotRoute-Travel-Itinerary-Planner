// Shown instead of the app when a staging server asks for its access code. Only ever appears if the server answers "staging_locked".
import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

export default function AccessGate() {
  const { unlock } = useAuth();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e) => { e.preventDefault(); setErr(''); if (!(await unlock(code.trim()))) setErr('That code was not accepted.'); };
  return (
    <main className="page narrow" data-testid="access-gate">
      <form className="auth-form" style={{ margin: '4rem auto' }} onSubmit={submit}>
        <h1 className="h-page">Private test site</h1>
        <p className="muted">SpotRoute is being tested. Enter the access code you were sent.</p>
        <div className="field"><label htmlFor="ac">Access code</label><input id="ac" className="input" type="password" required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-block" type="submit">Continue</button>
      </form>
    </main>
  );
}
