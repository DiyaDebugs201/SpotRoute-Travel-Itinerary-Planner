// Destination detail for ANY searched place (not only the featured ones). Facts come from real providers:
// the geocoder (name, location), Wikipedia (description) and Wikimedia Commons (photo + licence), OpenStreetMap (attractions).
// Budget ranges and "best time" are shown only for featured destinations where we hold curated data, and are labelled estimates.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Sparkles, PencilRuler, Loader2, RotateCw, ArrowRight } from 'lucide-react';
import Plate from '../components/Plate.jsx';
import SourceCredit from '../components/SourceCredit.jsx';
import MapView from '../components/MapView.jsx';
import StaysPanel from '../components/StaysPanel.jsx';
import { Empty, ItineraryRow } from '../components/bits.jsx';
import { api, qs } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { CATEGORIES, money } from '../lib/util.js';

export default function Place() {
  const { id } = useParams();
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [att, setAtt] = useState(null); // null = loading, array = loaded (an empty array really means none were found)
  const [attErr, setAttErr] = useState(''); // set when the map service failed: that is NOT the same as "no places"
  const [attStale, setAttStale] = useState(null);
  const [trips, setTrips] = useState(null);
  const [sel, setSel] = useState(-1);

  useEffect(() => {
    setD(null); setErr(''); setTrips(null);
    api(`/places/${id}`).then((x) => {
      setD(x);
      api(`/itineraries${qs({ placeId: x.place.id, limit: 6 })}`).then(setTrips).catch(() => setTrips([]));
    }).catch((e) => setErr(e.message));
  }, [id]);

  const loadAtt = useCallback(() => {
    setAtt(null); setAttErr(''); setAttStale(null);
    api(`/places/${id}/attractions`).then((r) => { setAtt(r.results); if (r.stale) setAttStale(r.savedMinutesAgo); }).catch((e) => { setAtt([]); setAttErr(e.message || 'The map data service is not answering.'); });
  }, [id]);
  useEffect(() => { loadAtt(); }, [loadAtt]);

  if (err) return <div className="page"><Empty title="We could not open this place" action={<Link className="btn" to="/explore">Search again</Link>}>{err}</Empty></div>;
  if (!d) return <div className="page"><p className="muted"><Loader2 size={14} className="spin" aria-hidden="true" /> Loading place…</p></div>;

  const { place, info, curated } = d;
  const photo = info?.photo;
  const acts = (att || []).map((a) => ({ ...a, day: 1, activity: a.name }));
  const q = `place=${encodeURIComponent(place.id)}`;
  const aiGuest = !user;
  return (
    <div className="page dest">
      <header className="dest-head">
        <Plate slug={place.id} name={place.name} tone={curated?.tone || '#5B6470'} ratio="16 / 9" className="dest-plate" src={photo?.url} credit={photo} />
        <div className="dest-title">
          <p className="tile-note">{[place.region, place.country].filter(Boolean).join(', ')}{place.kind ? ` · ${place.kind}` : ''}</p>
          <h1>{place.name}</h1>
          {curated?.tagline && <p className="lede">{curated.tagline}</p>}
          <div className="doc-actions">
            <Link to={`/plan/manual?${q}`} className="btn btn-place"><PencilRuler size={16} aria-hidden="true" /> Plan a trip here</Link>
            <Link to={`/plan/ai?${q}`} className="btn btn-outline"><Sparkles size={16} aria-hidden="true" /> Generate with AI</Link>
          </div>
        </div>
      </header>

      <div className="dest-grid">
        <div>
          {info?.extract ? (
            <>
              <p className="read">{info.extract}</p>
              <SourceCredit info={info} />
            </>
          ) : <p className="muted">We have no verified description or photo for this place yet. It is shown with its location and nearby attractions only; we do not make up details.</p>}
          {curated && (
            <>
              <dl className="facts">
                <div><dt>Best time</dt><dd>{curated.bestTime}</dd></div>
                <div><dt>Lean, per day <i className="est-tag">estimate</i></dt><dd>{money(curated.budget.budget)}</dd></div>
                <div><dt>Comfortable <i className="est-tag">estimate</i></dt><dd>{money(curated.budget.moderate)}</dd></div>
                <div><dt>Splurge <i className="est-tag">estimate</i></dt><dd>{money(curated.budget.luxury)}</dd></div>
              </dl>
              <p className="muted small">Best time and daily budgets are editorial estimates for this featured destination, not live prices.</p>
            </>
          )}
          <h2 className="h-small">Attractions and popular places</h2>
          {attStale != null && <p className="notice" role="status">The map service is not answering, so these are saved results from about {attStale < 60 ? `${Math.max(1, attStale)} minutes` : `${Math.round(attStale / 60)} hours`} ago. <button type="button" className="link" onClick={loadAtt}>Check again</button></p>}
          {att === null ? <p className="muted"><Loader2 size={14} className="spin" aria-hidden="true" /> Finding places on the map…</p> : attErr ? (
            <div className="notice notice-warn" role="alert"><p><b>We could not load nearby places.</b> {attErr} This does not mean there are none. The rest of this page is unaffected.</p><button type="button" className="btn btn-sm btn-outline" onClick={loadAtt}><RotateCw size={13} aria-hidden="true" /> Try again</button></div>
          ) : att.length === 0 ? <p className="muted">No mapped attractions were found within this distance.</p> : (
            <ol className="spots">
              {att.slice(0, 20).map((s, i) => (
                <li key={s.id} className={sel === i ? 'is-selected' : ''}><button type="button" onClick={() => setSel(i)}><span className="spot-name">{s.name}</span><span className="spot-cat" style={{ '--cat': CATEGORIES[s.category]?.color }}>{CATEGORIES[s.category]?.label || s.category}</span></button></li>
              ))}
            </ol>
          )}
          <p className="muted small">Attractions: OpenStreetMap contributors. No ratings or costs are available from this source.</p>
        </div>
        <div className="dest-side"><MapView activities={acts} selected={sel} onPick={setSel} height={440} fitKey={String(acts.length)} lines={false} /></div>
      </div>

      <section className="band" aria-labelledby="pstay">
        {user ? <StaysPanel itinerary={{ destination: place.name, place: { lat: place.lat, lng: place.lng }, activities: [], days: 0, travellers: 2 }} /> : <><h2 id="pstay" className="h-small">Places to stay</h2><p className="muted"><Link className="link" to={`/login?next=${encodeURIComponent(`/place/${id}`)}`}>Sign in</Link> to search places to stay near {place.name}.</p></>}
      </section>

      <section className="band" aria-labelledby="ptrips">
        <h2 id="ptrips">Community itineraries for {place.name}</h2>
        {trips === null ? <p className="muted">Loading…</p> : trips.length === 0 ? (
          <div className="empty-soft"><p><b>No one has shared a plan for {place.name} yet.</b></p><p className="muted">Be the first: plan it yourself or let AI draft a starting point, then publish it for other travellers.</p><div className="doc-actions"><Link to={`/plan/manual?${q}`} className="btn">Plan manually <ArrowRight size={14} aria-hidden="true" /></Link><Link to={`/plan/ai?${q}`} className="btn btn-outline">Generate with AI</Link></div></div>
        ) : <div className="irows">{trips.map((it) => <ItineraryRow key={it.id} it={it} />)}</div>}
      </section>
    </div>
  );
}
