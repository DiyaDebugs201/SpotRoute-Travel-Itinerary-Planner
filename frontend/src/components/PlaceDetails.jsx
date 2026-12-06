// The panel that opens when a stop's name is clicked. Facts come from named sources only: the stop itself (what the traveller entered),
// Wikipedia (only for an article whose title matches the stop's name) and the OpenStreetMap object at that spot. Anything not found is
// reported as not found. Nothing is invented, and for places to stay there are no prices, availability or facilities unless mapped.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, MapPin, RotateCw, X } from 'lucide-react';
import MapView from './MapView.jsx';
import SourceCredit from './SourceCredit.jsx';
import { api, qs } from '../lib/api.js';
import { CATEGORIES, money } from '../lib/util.js';

const rad = (d) => (d * Math.PI) / 180;
const straightKm = (a, b) => {
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const ext = { target: '_blank', rel: 'noreferrer noopener' };

export default function PlaceDetails({ stop, prev, currency, onClose }) {
  const pinned = stop.lat != null && stop.lng != null;
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const closeBtn = useRef(null);
  const opener = useRef(typeof document !== 'undefined' ? document.activeElement : null);

  const load = useCallback(() => {
    if (!pinned) return;
    setBusy(true); setErr('');
    api(`/places/at${qs({ lat: stop.lat, lng: stop.lng, name: stop.activity })}`).then(setData).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  }, [pinned, stop.lat, stop.lng, stop.activity]);
  useEffect(() => { setData(null); load(); }, [load]);

  // Keyboard: Escape closes, focus starts on the close button and returns to the stop name afterwards.
  useEffect(() => {
    closeBtn.current?.focus();
    const back = opener.current;
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); back?.focus?.(); };
  }, [onClose]);

  const cat = CATEGORIES[stop.category] || CATEGORIES.sightseeing;
  const { info, osm, osmError } = data || {};
  const photo = info?.photo;
  const gap = pinned && prev ? straightKm(prev, stop) : null;
  return (
    <div className="drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="pd-title">
        <header className="drawer-head">
          <div>
            <p className="tl-cat" style={{ '--cat': cat.color }}>{cat.label}</p>
            <h2 id="pd-title">{stop.activity || 'Untitled stop'}</h2>
            {stop.location && <p className="muted"><MapPin size={13} aria-hidden="true" /> {stop.location}</p>}
          </div>
          <button ref={closeBtn} type="button" className="icon-btn" aria-label="Close place details" onClick={onClose}><X size={18} /></button>
        </header>

        <div className="drawer-body">
          <dl className="facts facts-sm">
            {stop.time && <div><dt>Planned</dt><dd>{stop.time}{stop.endTime ? ` to ${stop.endTime}` : ''}, day {stop.day}</dd></div>}
            <div><dt>Your cost</dt><dd>{stop.cost ? money(stop.cost, currency) : 'Free'}</dd></div>
            {gap != null && <div><dt>From the previous stop</dt><dd>about {gap.toFixed(gap < 10 ? 1 : 0)} km in a straight line <i className="est-tag">not a route</i></dd></div>}
          </dl>
          {stop.notes && <p className="read small">{stop.notes}</p>}

          {pinned ? <MapView activities={[{ ...stop, day: 1 }]} selected={0} height={180} lines={false} fitKey={`${stop.lat},${stop.lng}`} /> : (
            <p className="notice">This stop is not pinned on the map, so we cannot look up more about it. Edit the stop and search for the place to pin it.</p>
          )}

          {pinned && busy && <p className="muted"><Loader2 size={14} className="spin" aria-hidden="true" /> Looking up this place…</p>}
          {pinned && err && <div className="notice notice-warn" role="alert"><p>{err}</p><button type="button" className="btn btn-sm btn-outline" onClick={load}><RotateCw size={13} aria-hidden="true" /> Try again</button></div>}

          {info?.extract && (
            <section aria-label="Description">
              {photo?.url && <figure className="drawer-photo"><img src={photo.url} alt={`${info.title}, from Wikimedia Commons`} loading="lazy" /></figure>}
              <p className="read">{info.extract}</p>
              <SourceCredit info={info} />
            </section>
          )}
          {data && !info?.extract && <p className="muted">No verified description was found for this place. We do not write one for you.</p>}

          {data && (
            <section aria-label="On the map">
              <h3 className="h-small">On OpenStreetMap</h3>
              {osm?.found ? (
                <dl className="facts facts-sm">
                  {osm.address && <div><dt>Address</dt><dd>{osm.address}</dd></div>}
                  {osm.openingHours && <div><dt>Opening hours (as mapped)</dt><dd>{osm.openingHours}</dd></div>}
                  {osm.phone && <div><dt>Phone</dt><dd>{osm.phone}</dd></div>}
                  {osm.stars && <div><dt>Stars (as mapped)</dt><dd>{osm.stars}</dd></div>}
                  {osm.website && <div><dt>Website</dt><dd><a className="link" href={osm.website} {...ext}>{osm.website.replace(/^https?:\/\//, '').slice(0, 40)} <ExternalLink size={11} aria-hidden="true" /></a></dd></div>}
                  {osm.amenities?.length > 0 && <div><dt>Facilities (as mapped)</dt><dd>{osm.amenities.join(', ')}</dd></div>}
                </dl>
              ) : <p className="muted">{osmError ? `Map details could not be loaded: ${osmError}` : 'No matching place is recorded on OpenStreetMap at this spot, so there is no address or website to show.'}</p>}
              {osm?.found && !osm.address && !osm.website && !osm.openingHours && !osm.phone && !osm.amenities?.length && <p className="muted">OpenStreetMap lists this place but with no further details.</p>}
              {osm?.stale && <p className="muted small">Saved map results are shown because the map service is not answering right now.</p>}
              {osm?.found && <p className="muted small"><a className="link" href={osm.mapUrl} {...ext}>View on OpenStreetMap <ExternalLink size={11} aria-hidden="true" /></a> · Data © OpenStreetMap contributors (ODbL)</p>}
              {stop.category === 'stay' && <p className="notice">Prices, availability and facilities are not shown unless someone has mapped them. Check dates and rooms on the property or a booking site.</p>}
            </section>
          )}
          {pinned && <p className="muted small"><a className="link" href={`https://www.openstreetmap.org/?mlat=${stop.lat}&mlon=${stop.lng}#map=17/${stop.lat}/${stop.lng}`} {...ext}>Open this position in OpenStreetMap <ExternalLink size={11} aria-hidden="true" /></a></p>}
        </div>
      </aside>
    </div>
  );
}
