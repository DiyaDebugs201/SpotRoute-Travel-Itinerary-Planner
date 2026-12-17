// Site header. One <nav> that is a top bar from 900px up and a bottom tab bar below that.
// The brand and the account chip live in the header; the same links serve both layouts.
import { NavLink, Link } from 'react-router-dom';
import { Route, Sparkles, MessagesSquare, Compass, Users, LayoutDashboard, LogIn } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { initials } from '../lib/util.js';

// The mark: a map pin that holds a route. The route's end is the only vermilion on the page.
export function Mark({ size = 30 }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="mark">
      <path d="M16 2.5c-5.8 0-10 4.4-10 10 0 6.9 10 17 10 17s10-10.1 10-17c0-5.6-4.2-10-10-10Z" fill="currentColor" />
      <path d="M12 16.2c0-4.700 8-1.700 8-6.700" fill="none" stroke="var(--paper)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="16.2" r="1.900" fill="var(--paper)" />
      <circle cx="20" cy="9.500" r="2.100" fill="var(--route)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="SpotRoute home">
      <Mark />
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
    <header className="site-head">
      <div className="site-head-in">
        <Wordmark />
        <nav className="rail" aria-label="Main">
          <ul className="rail-list">
            {items.map(({ to, label, short, icon: Icon }) => (
              <li key={to}>
                <NavLink to={to} className={({ isActive }) => `rail-link ${isActive ? 'is-current' : ''}`}>
                  <Icon size={20} aria-hidden="true" className="rail-icon" />
                  <span className="rail-label">{label}</span>
                  <span className="rail-short">{short}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        {user ? (
          <div className="rail-account">
            <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
            <div className="rail-who"><Link to="/account" className="rail-name" title="Your profile and account"><strong>{user.name}</strong></Link><button type="button" className="link-quiet" onClick={logout}>Log out</button></div>
          </div>
        ) : (
          <Link to="/signup" className="btn btn-sm head-cta">Sign up</Link>
        )}
      </div>
    </header>
  );
}
