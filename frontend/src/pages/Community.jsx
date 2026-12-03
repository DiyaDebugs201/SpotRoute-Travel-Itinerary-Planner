import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Empty, ItineraryRow } from '../components/bits.jsx';
import { api, qs } from '../lib/api.js';
import { toneFor, useDestinations } from '../lib/util.js';

export default function Community() {
  const { list } = useDestinations();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [destination, setDestination] = useState('');
  const [sort, setSort] = useState('recent');

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api(`/itineraries${qs({ q, destination, sort })}`, { signal: ctrl.signal }).then((d) => { setItems(d); setError(''); }).catch((e) => { if (e.name !== 'AbortError') { setError(e.message); setItems([]); } });
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, destination, sort]);

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-page">Community itineraries</h1>
        <p className="lede">Plans travellers have shared. Open one to see every stop, or use it as the starting point for your own.</p>
      </header>
      <div className="filters">
        <div className="search"><Search size={16} aria-hidden="true" /><label htmlFor="cq" className="sr">Search itineraries</label><input id="cq" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, places, tags" /></div>
        <div className="field-inline">
          <label htmlFor="cd">Destination</label>
          <select id="cd" className="input" value={destination} onChange={(e) => setDestination(e.target.value)}>
            <option value="">Anywhere</option>
            {list.map((d) => <option key={d.slug} value={d.name}>{d.name}</option>)}
          </select>
          <label htmlFor="cs">Sort</label>
          <select id="cs" className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">Newest</option><option value="top">Most loved</option><option value="rated">Best rated</option>
          </select>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {items === null ? <p className="muted">Loading…</p> : items.length === 0 && !error ? (
        <Empty title="Nothing here yet" action={<Link className="btn" to="/plan">Plan and share a trip</Link>}>{q || destination ? 'No itineraries match these filters.' : 'No one has shared an itinerary yet.'}</Empty>
      ) : (
        <div className="irows">{items.map((it) => <ItineraryRow key={it.id} it={it} tone={toneFor(list, it.destinationSlug || it.destination)} />)}</div>
      )}
    </div>
  );
}
