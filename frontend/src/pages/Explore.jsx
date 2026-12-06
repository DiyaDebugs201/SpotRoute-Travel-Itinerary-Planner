import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import Plate from '../components/Plate.jsx';
import { api, qs } from '../lib/api.js';
import { money, placeStyle, useDestinations } from '../lib/util.js';

const RATIO = ['4 / 5', '1 / 1', '3 / 2', '4 / 5', '1 / 1', '4 / 3'];

export default function Explore() {
  const { list, loading } = useDestinations();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const tags = useMemo(() => [...new Set(list.flatMap((d) => d.tags))].sort(), [list]);
  const [found, setFound] = useState(null);
  const [exact, setExact] = useState(true);
  const [ferr, setFerr] = useState('');
  const [fbusy, setFbusy] = useState(false);
  // Any place in the world: a real geocoder search, kept separate from the featured list.
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) { setFound(null); setFerr(''); return undefined; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setFbusy(true); setFerr('');
      api(`/places/search${qs({ q: t })}`, { signal: ctrl.signal }).then((r) => { setFound(r.results); setExact(r.exactMatch !== false); }).catch((e) => { if (e.name !== 'AbortError') { setFerr(e.message); setFound(null); } }).finally(() => setFbusy(false));
    }, 500);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q]);
  const shown = list.filter((d) => (!tag || d.tags.includes(tag)) && (!q || [d.name, d.region, d.country, d.tagline, ...d.tags].some((s) => s.toLowerCase().includes(q.toLowerCase()))));

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-page">Explore destinations</h1>
        <p className="lede">Start from a place, see what it costs per day, then plan it.</p>
      </header>
      <div className="filters">
        <div className="search"><Search size={16} aria-hidden="true" /><label htmlFor="q" className="sr">Search destinations</label><input id="q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any place in the world, or filter featured ones" /></div>
        <div className="chips" role="group" aria-label="Filter by interest">
          <button type="button" className={`chip ${tag === '' ? 'on' : ''}`} aria-pressed={tag === ''} onClick={() => setTag('')}>All</button>
          {tags.map((t) => <button key={t} type="button" className={`chip ${tag === t ? 'on' : ''}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>{t}</button>)}
        </div>
      </div>
      {loading ? <p className="muted">Loading…</p> : shown.length === 0 ? <p className="muted">No destinations match. Try fewer filters.</p> : (
        <ul className="explore-grid">
          {shown.map((d, i) => (
            <li key={d.slug} style={placeStyle(d.tone)}>
              <Link to={`/explore/${d.slug}`} className="tile">
                <Plate slug={d.slug} name={d.name} tone={d.tone} ratio={RATIO[i % RATIO.length]} src={d.photo?.url} credit={d.photo} />
                <span className="tile-name">{d.name}</span>
                <span className="tile-note">{d.region}, {d.country}</span>
                <span className="tile-line">{d.tagline}</span>
                <span className="tile-price">From {money(d.budget.budget)} a day</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 3 && (
        <section className="band" aria-label="Places found" aria-live="polite">
          <h2 className="h-small">Places matching “{q.trim()}”</h2>
          {fbusy && <p className="muted">Searching…</p>}
          {ferr && <p className="form-error" role="alert">{ferr}</p>}
          {found && found.length === 0 && !fbusy && <p className="muted">No places found. Check the spelling or try a larger nearby town.</p>}
          {found && found.length > 0 && !exact && !fbusy && (
            <p className="dym" role="status"><strong>No place is named “{q.trim()}” in the map data.</strong> These are the closest names the search service returned, and they may be different places. Check the region before you open one, or try another spelling or a nearby larger town.</p>
          )}
          {found && found.length > 0 && <ul className="place-results">{found.map((p) => <li key={p.id}><Link to={`/place/${p.id}`}><strong>{p.name}{p.match === 'close' && <span className="match-tag close"> similar name</span>}{p.match === 'different' && <span className="match-tag"> different name</span>}</strong><span className="muted">{p.displayName}</span></Link></li>)}</ul>}
        </section>
      )}
    </div>
  );
}
