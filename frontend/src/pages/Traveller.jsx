import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Empty, Rating } from '../components/bits.jsx';
import Plate from '../components/Plate.jsx';
import { api } from '../lib/api.js';
import { initials, money, placeStyle, toneFor, useDestinations } from '../lib/util.js';

export default function Traveller() {
  const { id } = useParams();
  const { list } = useDestinations();
  const [p, setP] = useState(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => { setP(null); api(`/users/${id}`).then(setP).catch(() => setMissing(true)); }, [id]);

  if (missing) return <div className="page"><Empty title="Traveller not found" action={<Link className="btn" to="/community">Community</Link>} /></div>;
  if (!p) return <div className="page"><p className="muted">Loading…</p></div>;

  return (
    <div className="page">
      <header className="profile-head">
        <span className="avatar avatar-lg" aria-hidden="true">{initials(p.name)}</span>
        <div>
          <h1 className="h-page">{p.name}</h1>
          <p className="muted">{p.homeCity ? `${p.homeCity} · ` : ''}Joined {new Date(p.joined).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
          {p.bio && <p className="read">{p.bio}</p>}
        </div>
      </header>
      <dl className="stat-row">
        <div><dt>Shared plans</dt><dd>{p.stats.itineraries}</dd></div>
        <div><dt>Destinations</dt><dd>{p.stats.destinations}</dd></div>
        <div><dt>Likes received</dt><dd>{p.stats.likesReceived}</dd></div>
        <div><dt>Average rating</dt><dd><Rating value={p.stats.averageRating} count={p.stats.reviewCount} /></dd></div>
      </dl>
      <h2 className="h-small">Shared itineraries</h2>
      {p.itineraries.length === 0 ? <p className="muted">{p.name} has not shared any itineraries yet.</p> : (
        <ul className="plain-rows">
          {p.itineraries.map((t) => {
            const tone = toneFor(list, t.destinationSlug || t.destination);
            return (
              <li key={t.id} style={placeStyle(tone)}>
                <Link to={`/itineraries/${t.id}`} className="irow irow-compact">
                  <Plate slug={t.destinationSlug} name={t.destination} tone={tone} ratio="4 / 3" className="irow-plate" />
                  <div className="irow-main"><h3>{t.title}</h3><p className="irow-meta">{t.destination} · {t.days} days · {money(t.estimatedBudget, t.currency)}</p></div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
