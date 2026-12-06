// The map plus everything about getting between stops: travel mode, real route geometry, per-leg distance and time,
// daily totals, and "use my current location". Routes come from the backend (/api/route), which holds the provider keys.
// If a route cannot be computed we show a straight-line ESTIMATE and say so. We never present an estimate as a route.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Footprints, Car, Bike, LocateFixed, Loader2, AlertTriangle } from 'lucide-react';
import MapView from './MapView.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { dur, km } from '../lib/util.js';
import { estimateSeconds } from '../lib/schedule.js';

const MODES = [['walking', 'Walk', Footprints], ['driving', 'Drive', Car], ['cycling', 'Cycle', Bike]];
const haversineM = (a, b) => {
  const r = (d) => (d * Math.PI) / 180;
  const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
};

// Estimated leg (straight line x1.3). Same maths as schedule.js so the numbers agree.
const estLeg = (a, b, mode) => ({ distanceM: Math.round(haversineM(a, b) * 1.3), durationS: estimateSeconds(a, b, mode) });

export default function MapPanel({ activities, activeDay = 0, selected = -1, onPick, onTravel, height = 400, showLegs = true }) {
  const { user } = useAuth();
  const [mode, setMode] = useState('walking');
  const [routes, setRoutes] = useState({}); // day -> { geometry, kind, legs:[{distanceM,durationS}], stops:[activityIndex], totalDistanceM, totalDurationS, error? }
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);
  const [me, setMe] = useState(null);
  const [geoErr, setGeoErr] = useState('');
  const [locating, setLocating] = useState(false);
  const [meRoute, setMeRoute] = useState(null);
  const seq = useRef(0); // day routes
  const meSeq = useRef(0); // route from the traveller's position (its own counter: one request must not cancel the other)

  useEffect(() => { api('/map/status').then(setStatus).catch(() => {}); }, []);

  // Positioned stops grouped by day, in itinerary order.
  const days = useMemo(() => {
    const m = new Map();
    activities.forEach((a, index) => { if (a.lat != null && a.lng != null) { if (!m.has(a.day)) m.set(a.day, []); m.get(a.day).push({ lat: a.lat, lng: a.lng, index }); } });
    return [...m.entries()].filter(([, l]) => l.length > 1);
  }, [activities]);
  const missing = activities.filter((a) => a.lat == null || a.lng == null).length;
  const sig = useMemo(() => `${mode}|${days.map(([d, l]) => `${d}:${l.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(';')}`).join('/')}`, [mode, days]);

  useEffect(() => {
    const my = ++seq.current;
    if (!days.length) { setRoutes({}); return undefined; }
    const t = setTimeout(async () => {
      setLoading(true);
      const out = {};
      await Promise.all(days.map(async ([day, list]) => {
        const stops = list.map((p) => p.index);
        const fallback = (why) => {
          const legs = list.slice(1).map((p, i) => estLeg(list[i], p, mode));
          out[day] = { kind: 'estimate', why, stops, legs, geometry: list.map((p) => [p.lat, p.lng]), totalDistanceM: legs.reduce((s, l) => s + l.distanceM, 0), totalDurationS: legs.reduce((s, l) => s + l.durationS, 0) };
        };
        if (!user) return fallback('Sign in to get real road and path routes.');
        try {
          const r = await api('/route', { method: 'POST', body: { mode, points: list.map((p) => ({ lat: p.lat, lng: p.lng })) } });
          out[day] = { ...r, kind: 'route', stops };
        } catch (e) { fallback(e.message); }
      }));
      if (my !== seq.current) return; // a newer request superseded this one
      setRoutes(out); setLoading(false);
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, user]);

  // Tell the schedule checker the travel time between consecutive stops (real route durations only).
  useEffect(() => {
    if (!onTravel) return;
    const travel = {};
    Object.values(routes).forEach((r) => { if (r.kind === 'route') r.legs.forEach((l, i) => { travel[`${r.stops[i]}->${r.stops[i + 1]}`] = { durationS: l.durationS }; }); });
    onTravel(travel, mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes]);

  // Current location: asked only when the button is pressed, kept in memory only, never sent for storage.
  const locate = () => {
    setGeoErr('');
    if (!('geolocation' in navigator)) { setGeoErr('This browser does not support location.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocating(false); },
      (e) => { setLocating(false); setGeoErr(e.code === 1 ? 'Location permission was denied. You can allow it in the browser’s site settings and try again.' : e.code === 3 ? 'Finding your location timed out. Try again.' : 'Your location is unavailable right now.'); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };
  // With nothing selected, "from my location" measures to the FIRST stop that has a map position.
  const picked = selected >= 0 ? activities[selected] : null;
  const target = picked || activities.find((a) => a.lat != null && a.lng != null) || null;
  const targetIsFirst = !picked && Boolean(target);
  const targetOk = target && target.lat != null && target.lng != null;
  useEffect(() => {
    setMeRoute(null);
    if (!me || !targetOk) return undefined;
    const my = ++meSeq.current;
    const a = { lat: me.lat, lng: me.lng }, b = { lat: target.lat, lng: target.lng };
    const est = (why) => { const l = estLeg(a, b, mode); setMeRoute({ kind: 'estimate', why, geometry: [[a.lat, a.lng], [b.lat, b.lng]], totalDistanceM: l.distanceM, totalDurationS: l.durationS }); };
    if (!user) { est('Sign in to get a real route.'); return undefined; }
    api('/route', { method: 'POST', body: { mode, points: [a, b], fromCurrentLocation: true } })
      .then((r) => { if (my === meSeq.current) setMeRoute({ ...r, kind: 'route' }); }) // ignore an answer for a stop or mode that is no longer chosen
      .catch((e) => { if (my === meSeq.current) est(e.message); });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, mode, user, target?.lat, target?.lng]);

  const shownDays = Object.entries(routes).filter(([d]) => !activeDay || Number(d) === activeDay);
  const anyEstimate = Object.values(routes).some((r) => r.kind === 'estimate');
  const fitKey = activities.map((a) => `${a.lat},${a.lng}`).join('|');

  return (
    <div className="mappanel">
      <div className="map-tools">
        <div className="seg seg-sm" role="radiogroup" aria-label="Travel mode">
          {MODES.map(([v, label, Icon]) => <button key={v} type="button" role="radio" aria-checked={mode === v} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}><Icon size={14} aria-hidden="true" /> {label}</button>)}
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={locate} disabled={locating}>{locating ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <LocateFixed size={14} aria-hidden="true" />} {me ? 'Update my location' : 'Use my location'}</button>
        {loading && <span className="muted map-status" role="status"><Loader2 size={14} className="spin" aria-hidden="true" /> Finding routes…</span>}
      </div>
      <MapView activities={activities} activeDay={activeDay} selected={selected} onPick={onPick} height={height} routes={routes} me={me} meRoute={meRoute} fitKey={fitKey} />
      {geoErr && <p className="form-error" role="alert">{geoErr}</p>}
      {me && <p className="muted small">Your position is used on this device only to measure the distance. It is not saved.</p>}
      {me && !targetOk && <p className="muted small">Add a stop with a map location to see the way from here.</p>}
      {me && targetOk && meRoute && (
        <p className="route-me" role="status">
          <strong>From you to {targetIsFirst ? 'the first stop, ' : ''}{target.activity}:</strong> {km(meRoute.totalDistanceM)}, about {dur(meRoute.totalDurationS)} {mode === 'walking' ? 'on foot' : mode === 'driving' ? 'by car' : 'by bike'}
          {meRoute.kind === 'estimate' && <span className="est"> · estimate (straight line, not a real route){meRoute.why ? `: ${meRoute.why}` : ''}</span>}
        </p>
      )}
      {(meRoute || shownDays.length > 0) && <p className="muted small">Distances follow roads or paths from OpenStreetMap routing. Times assume typical {mode === 'walking' ? 'walking' : mode === 'cycling' ? 'cycling' : 'driving'} speeds and are not live traffic estimates.</p>}
      {missing > 0 && <p className="muted small"><AlertTriangle size={13} aria-hidden="true" /> {missing} {missing === 1 ? 'stop has' : 'stops have'} no map location and {missing === 1 ? 'is' : 'are'} left off the map. Add a place to the stop to pin it.</p>}
      {showLegs && shownDays.length > 0 && (
        <div className="legs">
          {shownDays.map(([day, r]) => (
            <div key={day} className="leg-day">
              <h4>Day {day}: {km(r.totalDistanceM)}, about {dur(r.totalDurationS)}<span className={`tag ${r.kind === 'route' ? 'tag-ok' : 'tag-est'}`}>{r.kind === 'route' ? `${mode} route` : 'estimate'}</span></h4>
              <ol>
                {r.legs.map((l, i) => (
                  <li key={i}><span className="leg-n">{r.stops.indexOf(r.stops[i]) + 1}→{i + 2}</span> {activities[r.stops[i]]?.activity} to {activities[r.stops[i + 1]]?.activity}: {km(l.distanceM)}, {dur(l.durationS)}</li>
                ))}
              </ol>
              {r.kind === 'estimate' && <p className="muted small">Straight-line estimate (distance × 1.3 at a typical {mode} speed), not a real route.{r.why ? ` ${r.why}` : ''}</p>}
            </div>
          ))}
        </div>
      )}
      {status && status.routing && !status.routing.configured && <p className="muted small">Routing is not configured on the server, so only estimates are shown.</p>}
      {!user && days.length > 0 && anyEstimate && <p className="muted small"><Link className="link" to="/login">Sign in</Link> for real road routes.</p>}
    </div>
  );
}
