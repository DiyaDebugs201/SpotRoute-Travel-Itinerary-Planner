import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AccountSecurity from '../components/AccountSecurity.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

// Profile: who you are, then sign-in security, then log out. Reached from your name in the side/bottom navigation.
export default function Account() {
  const { user, setUser, logout } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: user?.name || '', bio: user?.bio || '', homeCity: user?.homeCity || '' });
  const [msg, setMsg] = useState('');
  const [bad, setBad] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    try { const d = await api('/auth/me', { method: 'PATCH', body: f }); setUser((u) => ({ ...u, ...d.user })); setMsg('Profile saved.'); setBad(false); }
    catch (er) { setMsg(er.message); setBad(true); }
  };
  return (
    <div className="page narrow">
      <h1 className="h-page">Your profile</h1>
      <form onSubmit={save} className="panel" style={{ display: 'grid', gap: '.75rem', padding: '1.25rem' }}>
        <div className="field"><label htmlFor="pn">Name</label><input id="pn" className="input" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="pc">Home city</label><input id="pc" className="input" maxLength={80} value={f.homeCity} onChange={(e) => setF({ ...f, homeCity: e.target.value })} /></div>
        <div className="field"><label htmlFor="pb">About you</label><textarea id="pb" className="input" rows={3} maxLength={280} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
        {msg && <p className={bad ? 'form-error' : 'ai-note'} role={bad ? 'alert' : 'status'}>{msg}</p>}
        <div><button className="btn" type="submit">Save profile</button></div>
      </form>
      <AccountSecurity />
      <p><button type="button" className="btn btn-quiet" onClick={() => { logout(); nav('/'); }}>Log out</button></p>
    </div>
  );
}
