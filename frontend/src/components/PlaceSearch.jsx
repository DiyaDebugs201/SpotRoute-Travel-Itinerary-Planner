// Search any place through the backend geocoder. Picking a result returns a normalised place { id, name, displayName, lat, lng, country, region }.
// Curated featured destinations appear first when they match. Free text is still allowed (a custom destination).
import { useEffect, useId, useRef, useState } from 'react';
import { Search, MapPin, Loader2 } from 'lucide-react';
import { api, qs } from '../lib/api.js';

export default function PlaceSearch({ value, onText, onPick, placeholder = 'Search a city, town or landmark', label = 'Destination', id, allowCustom = true, compact = false }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hi, setHi] = useState(-1);
  const box = useRef(null);
  const skip = useRef(false);

  useEffect(() => {
    if (skip.current) { skip.current = false; return undefined; }
    const q = (value || '').trim();
    if (q.length < 3) { setRes(null); setErr(''); return undefined; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setBusy(true); setErr('');
      api(`/places/search${qs({ q })}`, { signal: ctrl.signal })
        .then((r) => { setRes(r); setOpen(true); setHi(-1); })
        .catch((e) => { if (e.name !== 'AbortError') { setErr(e.message); setRes(null); setOpen(true); } })
        .finally(() => setBusy(false));
    }, 450); // the public geocoder allows ~1 request per second, so wait for the user to pause typing
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value]);

  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const items = res ? res.results : [];
  const choose = (p) => { skip.current = true; setOpen(false); onPick(p); };
  const onKey = (e) => {
    if (!open || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(items.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); choose(items[hi]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="field placesearch" ref={box}>
      {!compact && <label htmlFor={id || uid}>{label}</label>}
      <div className="search">
        {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
        <input id={id || uid} className="input" value={value} onChange={(e) => onText(e.target.value)} onKeyDown={onKey} onFocus={() => res && setOpen(true)} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={`${uid}-list`} aria-label={compact ? label : undefined} />
      </div>
      {open && (
        <ul className="ps-list" id={`${uid}-list`} role="listbox">
          {err && <li className="ps-note form-error">{err}</li>}
          {res?.curated?.map((c) => <li key={c.slug} className="ps-item ps-curated"><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { skip.current = true; setOpen(false); onPick({ curatedSlug: c.slug, name: c.name, displayName: `${c.name}, ${c.region}, ${c.country}` }); }}><MapPin size={14} aria-hidden="true" /><span><strong>{c.name}</strong> <em>featured</em><small>{c.region}, {c.country}</small></span></button></li>)}
          {items.map((p, i) => <li key={p.id} role="option" aria-selected={hi === i} className={`ps-item ${hi === i ? 'is-hi' : ''}`}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p)}><MapPin size={14} aria-hidden="true" /><span><strong>{p.name}</strong><small>{p.displayName}</small></span></button></li>)}
          {!err && res && !items.length && !res.curated?.length && <li className="ps-note muted">No places found for “{value}”.{allowCustom ? ' You can still use it as a custom destination.' : ''}</li>}
          {res?.provider && <li className="ps-note muted small">Results from {res.provider === 'geoapify' ? 'Geoapify' : 'OpenStreetMap Nominatim'}</li>}
        </ul>
      )}
    </div>
  );
}
