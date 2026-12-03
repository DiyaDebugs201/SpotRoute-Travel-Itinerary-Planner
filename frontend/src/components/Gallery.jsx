// Photo gallery: horizontal carousel with prev/next, count, lightbox. Owners can upload (with progress), choose the cover,
// mark photos as cover or experience photos, attach one to a day or stop, and delete. Permissions are enforced by the server too.
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, Star, Trash2, X, Loader2 } from 'lucide-react';
import { api, uploadWithProgress } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 5 * 1024 * 1024;

export default function Gallery({ itinerary, owner, onChange }) {
  const toast = useToast();
  const images = itinerary.images || [];
  const [i, setI] = useState(0);
  const [box, setBox] = useState(false);
  const [up, setUp] = useState(null); // { name, pct }
  const [kind, setKind] = useState('experience');
  const [link, setLink] = useState({ day: '', activityId: '' });
  const track = useRef(null);
  const file = useRef(null);
  const cur = images[Math.min(i, images.length - 1)];

  useEffect(() => { if (i > images.length - 1) setI(Math.max(0, images.length - 1)); }, [images.length, i]);
  useEffect(() => {
    if (!box) return undefined;
    const k = (e) => { if (e.key === 'Escape') setBox(false); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    document.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  });
  const go = (d) => setI((x) => (images.length ? (x + d + images.length) % images.length : 0));
  useEffect(() => { track.current?.children[i]?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }, [i]);

  async function pick(e) {
    const fl = [...(e.target.files || [])];
    e.target.value = '';
    for (const f of fl) {
      if (!TYPES.includes(f.type)) { toast(`${f.name}: use a JPG, PNG or WebP image.`, 'warn'); continue; }
      if (f.size > MAX) { toast(`${f.name} is over 5 MB.`, 'warn'); continue; }
      if (images.length >= 12) { toast('An itinerary holds up to 12 photos.', 'warn'); break; }
      setUp({ name: f.name, pct: 0 });
      try {
        const fd = new FormData(); fd.set('image', f); fd.set('kind', kind); fd.set('caption', f.name.replace(/\.[^.]+$/, '').slice(0, 80));
        if (link.day) fd.set('day', link.day);
        if (link.activityId) fd.set('activityId', link.activityId);
        const r = await uploadWithProgress(`/itineraries/${itinerary.id}/photos`, fd, (pct) => setUp({ name: f.name, pct }));
        onChange(r.images); toast('Photo added.');
      } catch (er) { toast(er.message, 'warn'); } finally { setUp(null); }
    }
  }
  const patch = async (im, body) => { try { const r = await api(`/itineraries/${itinerary.id}/photos/${im.id}`, { method: 'PATCH', body }); onChange(r.images); } catch (e) { toast(e.message, 'warn'); } };
  const del = async (im) => {
    if (!window.confirm('Delete this photo?')) return;
    try { const r = await api(`/itineraries/${itinerary.id}/photos/${im.id}`, { method: 'DELETE' }); onChange(r.images); toast('Photo deleted.'); } catch (e) { toast(e.message, 'warn'); }
  };
  const dayActs = (itinerary.activities || []).filter((a) => !link.day || a.day === Number(link.day));

  return (
    <section className="gallery-sec" aria-label="Photos">
      <div className="band-head">
        <h2 className="h-small">Photos {images.length > 0 && <span className="muted">({images.length})</span>}</h2>
        {owner && (
          <div className="gal-upload">
            <select className="input input-sm" aria-label="Photo type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="experience">Experience photo</option><option value="cover">Cover candidate</option></select>
            <select className="input input-sm" aria-label="Day" value={link.day} onChange={(e) => setLink({ day: e.target.value, activityId: '' })}><option value="">Whole trip</option>{Array.from({ length: itinerary.days }, (_, k) => <option key={k} value={k + 1}>Day {k + 1}</option>)}</select>
            {link.day && <select className="input input-sm" aria-label="Stop" value={link.activityId} onChange={(e) => setLink({ ...link, activityId: e.target.value })}><option value="">Any stop</option>{dayActs.map((a) => <option key={a.id} value={a.id}>{a.activity}</option>)}</select>}
            <button type="button" className="btn btn-sm btn-outline" disabled={Boolean(up) || images.length >= 12} onClick={() => file.current?.click()}><ImagePlus size={14} aria-hidden="true" /> Add photos</button>
            <input ref={file} className="sr" type="file" accept={TYPES.join(',')} multiple onChange={pick} tabIndex={-1} aria-hidden="true" />
          </div>
        )}
      </div>
      {up && <div className="progress" role="progressbar" aria-valuenow={up.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${up.name}`}><span style={{ width: `${up.pct}%` }} /><em><Loader2 size={12} className="spin" aria-hidden="true" /> Uploading {up.name} {up.pct}%</em></div>}
      {images.length === 0 ? (
        <p className="muted gal-empty">{owner ? 'No photos yet. Add JPG, PNG or WebP images up to 5 MB each.' : 'No photos have been added to this trip yet.'}</p>
      ) : (
        <>
          <div className="carousel">
            <button type="button" className="car-btn car-prev" aria-label="Previous photo" onClick={() => go(-1)} disabled={images.length < 2}><ChevronLeft size={20} /></button>
            <ul className="car-track" ref={track}>
              {images.map((im, k) => (
                <li key={im.id || im.url} className={k === i ? 'is-cur' : ''}>
                  <button type="button" className="car-open" onClick={() => { setI(k); setBox(true); }} aria-label={`Open photo ${k + 1} of ${images.length}${im.caption ? `: ${im.caption}` : ''}`}>
                    <img src={im.url} alt={im.caption || `${itinerary.destination} photo ${k + 1}`} loading={k < 3 ? 'eager' : 'lazy'} onError={(e) => { e.currentTarget.classList.add('broken'); }} />
                    {im.isCover && <span className="tag tag-ok cov">Cover</span>}
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="car-btn car-next" aria-label="Next photo" onClick={() => go(1)} disabled={images.length < 2}><ChevronRight size={20} /></button>
          </div>
          <p className="muted small car-count" aria-live="polite">Photo {i + 1} of {images.length}{cur?.kind === 'experience' ? ' · experience' : ''}{cur?.day ? ` · day ${cur.day}` : ''}</p>
          {owner && cur && (
            <div className="gal-actions">
              {!cur.isCover && <button type="button" className="btn btn-sm btn-quiet" onClick={() => patch(cur, { isCover: true })}><Star size={14} aria-hidden="true" /> Make cover</button>}
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => patch(cur, { kind: cur.kind === 'cover' ? 'experience' : 'cover' })}>Mark as {cur.kind === 'cover' ? 'experience' : 'cover'} photo</button>
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => del(cur)}><Trash2 size={14} aria-hidden="true" /> Delete</button>
            </div>
          )}
        </>
      )}
      {box && cur && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={(e) => { if (e.target === e.currentTarget) setBox(false); }}>
          <button type="button" className="lb-close" aria-label="Close" onClick={() => setBox(false)} autoFocus><X size={22} /></button>
          <button type="button" className="car-btn car-prev" aria-label="Previous photo" onClick={() => go(-1)}><ChevronLeft size={24} /></button>
          <figure><img src={cur.url} alt={cur.caption || `${itinerary.destination} photo ${i + 1}`} /><figcaption>{cur.caption} <span className="muted">{i + 1} / {images.length}</span></figcaption></figure>
          <button type="button" className="car-btn car-next" aria-label="Next photo" onClick={() => go(1)}><ChevronRight size={24} /></button>
        </div>
      )}
    </section>
  );
}
