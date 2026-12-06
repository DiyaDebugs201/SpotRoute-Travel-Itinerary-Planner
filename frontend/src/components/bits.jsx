// Small shared pieces: rating, animated number, budget bars, generating state, empty state, itinerary row.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { animate, useReducedMotion } from 'motion/react';
import { Star, Heart, Bookmark } from 'lucide-react';
import Plate from './Plate.jsx';
import { CATEGORIES, STATUS, money, placeStyle } from '../lib/util.js';

// Half-star ratings. Display shows a full, half or empty star per position; the input is a 0.5-step slider-like row (click left half = .5).
const Star1 = ({ fill, size }) => (
  <span className="star" style={{ width: size, height: size }} aria-hidden="true">
    <Star size={size} className="star-bg" />
    <span className="star-fill" style={{ width: `${fill * 100}%` }}><Star size={size} fill="currentColor" /></span>
  </span>
);
export function Rating({ value = 0, count, onChange, size = 16, stars = false }) {
  if (onChange) {
    const pick = (n, e) => { const r = e.currentTarget.getBoundingClientRect(); onChange(e.clientX - r.left < r.width / 2 ? n - 0.5 : n); };
    return (
      <div className="rating rating-input" role="group" aria-label="Your rating, 0.5 to 5 stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="star-btn" aria-label={`${n - 0.5} or ${n} stars: click the left half for ${n - 0.5}`} onClick={(e) => pick(n, e)} onKeyDown={(e) => { if (e.key === 'ArrowRight') onChange(Math.min(5, value + 0.5)); if (e.key === 'ArrowLeft') onChange(Math.max(0.5, value - 0.5)); }}>
            <Star1 size={size + 8} fill={Math.max(0, Math.min(1, value - (n - 1)))} />
          </button>
        ))}
        <output className="rating-val">{value ? `${value} / 5` : 'Choose'}</output>
      </div>
    );
  }
  if (stars && count) {
    // Five stars, each filled by exactly its share of the rating: 3.5 is three full stars and one star filled to exactly half.
    return (
      <span className="rating rating-stars" role="img" aria-label={`${Number(value).toFixed(1)} out of 5 stars${count > 1 ? ` from ${count} reviews` : ''}`}>
        {[1, 2, 3, 4, 5].map((n) => <Star1 key={n} size={size} fill={Math.max(0, Math.min(1, value - (n - 1)))} />)}
        <strong aria-hidden="true">{Number(value).toFixed(1)}</strong>
      </span>
    );
  }
  return (
    <span className="rating" aria-label={count ? `${value} out of 5 from ${count} reviews` : 'Not rated yet'}>
      <Star size={size} fill="currentColor" aria-hidden="true" />
      {count ? <><strong>{Number(value).toFixed(1)}</strong><span className="muted"> ({count})</span></> : <span className="muted">New</span>}
    </span>
  );
}

// Attribution: manual plans carry no label. AI-generated or AI-modified plans carry a quiet "AI-assisted" mark.
export function AIBadge({ it }) {
  return it && (it.aiAssisted || it.aiGenerated) ? <span className="badge badge-ai" title="Planned or edited with AI help">AI-assisted</span> : null;
}

export function AnimatedNumber({ value, format = (v) => String(v) }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce) { setShown(value); from.current = value; return undefined; }
    const c = animate(from.current, value, { duration: 0.6, ease: [0.2, 0.7, 0.2, 1], onUpdate: (v) => setShown(v) });
    from.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return <span className="num">{format(Math.round(shown))}</span>;
}

export function BudgetBars({ byCategory, currency = 'INR' }) {
  const rows = Object.entries(byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  if (!total) return <p className="muted">No costs recorded yet.</p>;
  return (
    <div className="budget">
      <div className="budget-bar" role="img" aria-label={`Budget split: ${rows.map(([k, v]) => `${CATEGORIES[k]?.label || k} ${Math.round((v / total) * 100)}%`).join(', ')}`}>
        {rows.map(([k, v]) => <span key={k} style={{ flex: v, background: CATEGORIES[k]?.color || '#5B6470' }} />)}
      </div>
      <dl className="budget-list">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt><i style={{ background: CATEGORIES[k]?.color }} />{CATEGORIES[k]?.label || k}</dt>
            <dd>{money(v, currency)} <span className="muted">{Math.round((v / total) * 100)}%</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// Honest loading state: an indeterminate route and a real elapsed timer. No fake progress steps.
export function Generating({ destination, days, provider }) {
  const [sec, setSec] = useState(0);
  useEffect(() => { const t = setInterval(() => setSec((s) => s + 1), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="generating" role="status" aria-live="polite">
      <svg viewBox="0 0 400 140" aria-hidden="true" className="gen-art">
        <path className="gen-track" d="M20 110 C80 40 130 120 200 70 S320 20 380 40" fill="none" />
        <path className="gen-line" pathLength="1" d="M20 110 C80 40 130 120 200 70 S320 20 380 40" fill="none" />
        <circle className="gen-pin" r="7" />
      </svg>
      <p className="gen-title">Planning {days} {days === 1 ? 'day' : 'days'} in {destination}</p>
      <p className="muted">{provider === 'demo' ? 'Building from the built-in destination guide.' : 'Waiting for the AI to order the stops.'} {sec}s so far; usually under 20.</p>
    </div>
  );
}

export function Empty({ title, children, action, page = false }) {
  const H = page ? 'h1' : 'h3';
  return (
    <div className="empty">
      <svg viewBox="0 0 120 40" width="120" height="40" aria-hidden="true"><path d="M4 30 C30 6 50 36 76 16 S104 8 116 10" fill="none" stroke="var(--line)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" /><circle cx="116" cy="10" r="4" fill="var(--line)" /></svg>
      <H>{title}</H>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function ItineraryRow({ it, tone, to }) {
  return (
    <Link to={to || `/itineraries/${it.id}`} className="irow" style={placeStyle(tone)}>
      <Plate slug={it.destinationSlug} name={it.destination} tone={tone} ratio="4 / 3" className="irow-plate" src={it.cover?.url} />
      <div className="irow-main">
        <h3>{it.title}</h3>
        <p className="irow-meta">{it.destination} · {it.days} {it.days === 1 ? 'day' : 'days'} · {money(it.estimatedBudget, it.currency)}</p>
        <p className="irow-by">{it.creator?.name ? `by ${it.creator.name}` : ''}{it.shared === false ? ' · Private' : ''}{it.status && it.status !== 'upcoming' ? ` · ${STATUS[it.status]}` : ''} <AIBadge it={it} /></p>
      </div>
      <div className="irow-stats">
        <Rating value={it.rating?.average || 0} count={it.rating?.count || 0} size={14} />
        <span className="irow-count"><Heart size={14} aria-hidden="true" /> {it.likeCount || 0}</span>
        <span className="irow-count"><Bookmark size={14} aria-hidden="true" /> {it.saveCount || 0}</span>
      </div>
    </Link>
  );
}
