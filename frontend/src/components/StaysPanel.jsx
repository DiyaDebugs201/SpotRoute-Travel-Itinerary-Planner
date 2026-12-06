// Places to stay near a chosen anchor: the destination, the first stop, one day's stops or a selected stop.
// Data is real OpenStreetMap listings. There are NO prices or availability from this source, and the panel says so.
import { useState } from 'react';
import { BedDouble, ExternalLink, Loader2, RotateCw } from 'lucide-react';
import { api, qs } from '../lib/api.js';
import { km } from '../lib/util.js';

const TYPES = [['hotel', 'Hotels'], ['resort', 'Resorts'], ['homestay', 'Homestays'], ['hostel', 'Hostels'], ['guest_house', 'Guest houses'], ['lodge', 'Lodges'], ['apartment', 'PG / apartments']];
const centroid = (list) => ({ lat: list.reduce((s, a) => s + a.lat, 0) / list.length, lng: list.reduce((s, a) => s + a.lng, 0) / list.length });

export default function StaysPanel({ itinerary, selected = -1 }) {
  const placed = itinerary.activities.filter((a) => a.lat != null && a.lng != null);
  const anchors = [];
  if (itinerary.place?.lat != null) anchors.push({ key: 'dest', label: `Destination: ${itinerary.destination}`, ...itinerary.place });
  if (placed.length) anchors.push({ key: 'first', label: `First stop: ${placed[0].activity}`, lat: placed[0].lat, lng: placed[0].lng });
  for (let d = 1; d <= itinerary.days; d++) { const l = placed.filter((a) => a.day === d); if (l.length) anchors.push({ key: `d${d}`, label: `Day ${d} stops`, ...centroid(l) }); }
  const sel = itinerary.activities[selected];
  if (sel && sel.lat != null) anchors.push({ key: 'sel', label: `Selected: ${sel.activity}`, lat: sel.lat, lng: sel.lng });
  const [anchor, setAnchor] = useState('');
  const [types, setTypes] = useState([]);
  const [f, setF] = useState({ checkIn: itinerary.startDate?.slice?.(0, 10) || '', checkOut: '', guests: itinerary.travellers || 2, rooms: 1, radius: 3000, budgetMax: '' });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const a = anchors.find((x) => x.key === anchor) || anchors[0];

  async function search(e) {
    e?.preventDefault?.(); setErr('');
    if (!a) return;
    if (f.checkIn && f.checkOut && f.checkOut <= f.checkIn) { setErr('Check-out must be after check-in.'); return; }
    setBusy(true);
    try { setRes(await api(`/stays${qs({ lat: a.lat, lng: a.lng, refLat: a.lat, refLng: a.lng, radius: f.radius, types: types.join(','), checkIn: f.checkIn, checkOut: f.checkOut, guests: f.guests, rooms: f.rooms, budgetMax: f.budgetMax, name: itinerary.destination })}`)); } catch (er) { setErr(er.message); setRes(null); } finally { setBusy(false); }
  }

  if (!anchors.length) return <section aria-label="Places to stay"><h2 className="h-small">Places to stay</h2><p className="muted">Pick the destination from the search results or pin a stop on the map, then you can look for places to stay nearby.</p></section>;
  return (
    <section className="stays" aria-label="Places to stay">
      <h2 className="h-small"><BedDouble size={16} aria-hidden="true" /> Places to stay</h2>
      <form onSubmit={search} className="stay-form">
        <div className="field"><label htmlFor="st-a">Near</label><select id="st-a" className="input" value={a.key} onChange={(e) => setAnchor(e.target.value)}>{anchors.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></div>
        <div className="field"><label htmlFor="st-ci">Check-in</label><input id="st-ci" type="date" className="input" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} /></div>
        <div className="field"><label htmlFor="st-co">Check-out</label><input id="st-co" type="date" className="input" value={f.checkOut} min={f.checkIn} onChange={(e) => setF({ ...f, checkOut: e.target.value })} /></div>
        <div className="field"><label htmlFor="st-g">Guests</label><input id="st-g" type="number" min="1" max="20" className="input" value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value })} /></div>
        <div className="field"><label htmlFor="st-r">Rooms</label><input id="st-r" type="number" min="1" max="10" className="input" value={f.rooms} onChange={(e) => setF({ ...f, rooms: e.target.value })} /></div>
        <div className="field"><label htmlFor="st-d">Within</label><select id="st-d" className="input" value={f.radius} onChange={(e) => setF({ ...f, radius: e.target.value })}>{[1000, 3000, 5000, 10000].map((m) => <option key={m} value={m}>{km(m)}</option>)}</select></div>
        <div className="field"><label htmlFor="st-b">Max budget per night <span className="muted">(not applied)</span></label><input id="st-b" type="number" min="0" className="input" value={f.budgetMax} onChange={(e) => setF({ ...f, budgetMax: e.target.value })} /></div>
        <fieldset className="field stay-types"><legend>Type</legend><div className="chips">{TYPES.map(([v, t]) => <button key={v} type="button" className={`chip ${types.includes(v) ? 'on' : ''}`} aria-pressed={types.includes(v)} onClick={() => setTypes(types.includes(v) ? types.filter((x) => x !== v) : [...types, v])}>{t}</button>)}</div></fieldset>
        <button className="btn" type="submit" disabled={busy}>{busy ? <><Loader2 size={14} className="spin" aria-hidden="true" /> Searching…</> : 'Find places to stay'}</button>
      </form>
      {err && <div className="notice notice-warn" role="alert"><p><b>We could not search for places to stay.</b> {err} This does not mean there are none nearby.</p><button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => search()}><RotateCw size={13} aria-hidden="true" /> Try again</button></div>}
      {res && (
        <div aria-live="polite">
          {res.stale && <p className="notice" role="status">The map service is not answering, so these are saved results from about {res.savedMinutesAgo} minutes ago.</p>}
          <p className="notice">Prices and availability are <b>not available</b> from this source ({res.source || 'OpenStreetMap'}). SpotRoute does not estimate them. Use the links to check dates, rooms and prices on the booking site.{res.ignoredFilters?.length ? ` Not applied: ${res.ignoredFilters.join(', ')}.` : ''}</p>
          {res.stays?.length === 0 ? <p className="muted">No matching places are mapped within this distance. Try a wider radius or another type.</p> : (
            <ul className="stay-list">
              {res.stays.map((s) => (
                <li key={s.id}>
                  <div><h3>{s.name}</h3><p className="muted small">{String(s.type || '').replace('_', ' ')}{s.stars ? ` · ${s.stars}★ (as mapped)` : ''}{s.distanceFromReferenceKm != null ? ` · ${s.distanceFromReferenceKm} km from ${a.label.split(':')[0].toLowerCase()}` : ''}</p>{s.address && <p className="small">{s.address}</p>}{s.amenities?.length > 0 && <p className="muted small">{s.amenities.slice(0, 6).join(', ')}</p>}</div>
                  <div className="stay-meta"><span className="tag tag-est">Price: not available</span><span className="tag tag-est">Availability: not checked</span><span className="muted small">Source: OpenStreetMap</span>
                    <span className="stay-links">{s.links?.website && <a className="link" href={s.links.website} target="_blank" rel="noreferrer noopener">Website <ExternalLink size={12} aria-hidden="true" /></a>}{s.links?.booking && <a className="link" href={s.links.booking} target="_blank" rel="noreferrer noopener">Search on Booking.com <ExternalLink size={12} aria-hidden="true" /></a>}{s.links?.google && <a className="link" href={s.links.google} target="_blank" rel="noreferrer noopener">Google Travel <ExternalLink size={12} aria-hidden="true" /></a>}</span></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
