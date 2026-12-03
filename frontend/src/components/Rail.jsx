// Navigation drawn as a route: one line, one node per section, the current page is the filled node.
// At 900px and above it is a labelled left rail. Below that it becomes a bottom bar with the same line.
import { NavLink, Link } from 'react-router-dom';
import { Route, Sparkles, MessagesSquare, Compass, Users, LayoutDashboard, LogIn } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { initials } from '../lib/util.js';

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="SpotRoute home">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
        <rect width="32" height="32" rx="4" fill="currentColor" />
        <path d="M6 23 C11 14 15 22 20 15 S25 10 27 9" fill="none" stroke="var(--salt)" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="6" cy="23" r="3" fill="var(--salt)" />
        <circle cx="27" cy="9" r="3.4" fill="var(--flag)" />
      </svg>
      <span>SpotRoute</span>
    </Link>
  );
}

export default function Rail() {
  const { user, logout } = useAuth();
  const items = [
    { to: '/plan', label: 'Plan a trip', short: 'Plan', icon: Sparkles },
    { to: '/assistant', label: 'Assistant', short: 'Assistant', icon: MessagesSquare },
    { to: '/explore', label: 'Explore', short: 'Explore', icon: Compass },
    { to: '/community', label: 'Community', short: 'Community', icon: Users },
    user ? { to: '/dashboard', label: 'Your trips', short: 'You', icon: LayoutDashboard } : { to: '/login', label: 'Log in', short: 'Log in', icon: LogIn },
  ];
  return (
    <>
      <header className="topstrip"><Wordmark /></header>
      <nav className="rail" aria-label="Main">
        <div className="rail-brand"><Wordmark /></div>
        <ul className="rail-list">
          {items.map(({ to, label, short, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} className={({ isActive }) => `rail-link ${isActive ? 'is-current' : ''}`}>
                <span className="rail-node" aria-hidden="true" />
                <Icon size={18} aria-hidden="true" className="rail-icon" />
                <span className="rail-label">{label}</span>
                <span className="rail-short">{short}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        {user && (
          <div className="rail-account">
            <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
            <div className="rail-who"><strong>{user.name}</strong><button type="button" className="link-quiet" onClick={logout}>Log out</button></div>
          </div>
        )}
      </nav>
    </>
  );
}
