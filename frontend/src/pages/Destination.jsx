import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Plate from '../components/Plate.jsx';
import MapView from '../components/MapView.jsx';
import { Empty, ItineraryRow } from '../components/bits.jsx';
import { api, qs } from '../lib/api.js';
import { CATEGORIES, money, placeStyle } from '../lib/util.js';

export default function Destination() {
  const { slug } = useParams();
  const [d, setD] = useState(null);
  const [missing, setMissing] = useState(false);
  const [trips, setTrips] = useState([]);
  const [sel, setSel] = useState(-1);

  useEffect(() => {
    setD(null); setMissing(false);
    api(`/destinations/${slug}`).then((x) => {
      setD(x);
      api(`/itineraries${qs({ destination: x.name, limit: 6 })}`).then(setTrips).catch(() => setTrips([]));
    }).catch(() => setMissing(true));
  }, [slug]);

  if (missing) return <div className="page"><Empty title="We don't have that destination" action={<Link className="btn" to="/explore">Back to Explore</Link>} /></div>;
  if (!d) return <div className="page"><p className="muted">Loading…</p></div>;

  const acts = d.spots.map((s) => ({ ...s, day: 1, activity: s.name }));
  return (
    <div className="page dest" style={placeStyle(d.tone)}>
      <header className="dest-head">
        <Plate slug={d.slug} name={d.name} tone={d.tone} ratio="16 / 9" className="dest-plate" src={d.info?.photo?.url} credit={d.info?.photo} />
        <div className="dest-title">
          <p className="tile-note">{d.region}, {d.country}</p>
          <h1>{d.name}</h1>
          <p className="lede">{d.tagline}</p>
          <div className="doc-actions"><Link to={`/plan/manual?destination=${d.slug}`} className="btn btn-place">Plan {d.name} yourself <ArrowRight size={16} aria-hidden="true" /></Link><Link to={`/plan/ai?destination=${d.slug}`} className="btn btn-outline">Generate with AI</Link></div>
        </div>
      </header>

      <div className="dest-grid">
        <div>
          <p className="read">{d.info?.extract || d.blurb}</p>{d.info?.extract && <p className="muted small">Description: <a className="link" href={d.info.pageUrl} target="_blank" rel="noreferrer noopener">Wikipedia</a> ({d.info.license}).</p>}
          <dl className="facts">
            <div><dt>Best time</dt><dd>{d.bestTime}</dd></div>
            <div><dt>Lean, per day <i className="est-tag">estimate</i></dt><dd>{money(d.budget.budget)}</dd></div>
            <div><dt>Comfortable <i className="est-tag">estimate</i></dt><dd>{money(d.budget.moderate)}</dd></div>
            <div><dt>Splurge <i className="est-tag">estimate</i></dt><dd>{money(d.budget.luxury)}</dd></div>
          </dl>
          <h2 className="h-small">Places worth the trip</h2>
          <ol className="spots">
            {d.spots.map((s, i) => (
              <li key={s.name} className={sel === i ? 'is-selected' : ''}>
                <button type="button" onClick={() => setSel(i)}>
                  <span className="spot-name">{s.name}</span>
                  <span className="spot-cat" style={{ '--cat': CATEGORIES[s.category]?.color }}>{CATEGORIES[s.category]?.label}</span>
                  <span className="spot-blurb">{s.blurb}</span>
                </button>
                <span className="spot-cost">{s.cost ? money(s.cost) : 'Free'}</span>
              </li>
            ))}
          </ol>
          <h2 className="h-small">Local advice</h2>
          <ul className="tips">{d.tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <div className="dest-side"><MapView activities={acts} selected={sel} onPick={setSel} height={440} fitKey={d.slug} lines={false} /></div>
      </div>

      <section className="band" aria-labelledby="dtrips">
        <h2 id="dtrips">Itineraries for {d.name}</h2>
        {trips.length === 0 ? <p className="muted">No one has shared a {d.name} itinerary yet. <Link className="link" to={`/plan/manual?destination=${d.slug}`}>Plan and share the first.</Link></p> : <div className="irows">{trips.map((it) => <ItineraryRow key={it.id} it={it} tone={d.tone} />)}</div>}
      </section>
    </div>
  );
}
