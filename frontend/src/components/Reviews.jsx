// Reviews with half-star ratings, edit and delete of your own review. Signed-out visitors see a short, trimmed list (the server enforces it).
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { Rating } from './bits.jsx';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { initials, timeAgo } from '../lib/util.js';

export default function Reviews({ itineraryId, reviews, user, owner, shared, reload, guest }) {
  const toast = useToast();
  const loc = useLocation();
  const mine = user && reviews.find((r) => String(r.user.id) === String(user.id));
  const [f, setF] = useState({ rating: 0, comment: '' });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const next = `/login?next=${encodeURIComponent(`${loc.pathname}#reviews`)}`;

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.rating) { setErr('Choose a rating from 0.5 to 5 stars.'); return; }
    setBusy(true);
    try {
      if (editing) await api(`/reviews/${mine.id}`, { method: 'PUT', body: f }); else await api('/reviews', { method: 'POST', body: { itineraryId, ...f } });
      setF({ rating: 0, comment: '' }); setEditing(false); await reload(); toast(editing ? 'Review updated.' : 'Review posted.');
    } catch (er) { setErr(er.message); toast(er.message, 'warn'); } finally { setBusy(false); }
  };
  const del = async () => { if (!window.confirm('Delete your review?')) return; try { await api(`/reviews/${mine.id}`, { method: 'DELETE' }); await reload(); toast('Review deleted.'); } catch (e) { toast(e.message, 'warn'); } };

  return (
    <section className="band reviews" id="reviews" aria-labelledby="rv">
      <div className="band-head"><h2 id="rv">Reviews</h2></div>
      {guest && shared && <p className="muted">Showing a few reviews. <Link className="link" to={next}>Sign in</Link> to read all of them and to review this trip.</p>}
      {user && !owner && shared && (!mine || editing) && (
        <form className="review-form" onSubmit={submit}>
          <h3 className="h-small">{editing ? 'Edit your review' : 'Review this itinerary'}</h3>
          <Rating value={f.rating} onChange={(rating) => setF({ ...f, rating })} />
          <label htmlFor="rc" className="sr">Your review</label>
          <textarea id="rc" className="input" rows={3} maxLength={1000} required minLength={3} placeholder="What worked, what didn't?" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
          {err && <p className="form-error" role="alert">{err}</p>}
          <div className="tl-edit-row"><button className="btn" type="submit" disabled={busy}>{editing ? 'Save review' : 'Post review'}</button>{editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(false); setF({ rating: 0, comment: '' }); }}>Cancel</button>}</div>
        </form>
      )}
      {!user && shared && <p className="muted"><Link className="link" to={next}>Sign in</Link> to leave a review. You will come back to this itinerary.</p>}
      {reviews.length === 0 ? <p className="muted">No reviews yet.</p> : (
        <ul className="review-list">
          {reviews.map((r) => (
            <li key={r.id}>
              <div className="review-top"><span className="avatar" aria-hidden="true">{initials(r.user.name)}</span><strong>{r.user.name}</strong><Rating value={r.rating} count={1} size={16} stars /><span className="muted">{timeAgo(r.createdAt)}</span></div>
              <p>{r.comment}</p>
              {user && String(r.user.id) === String(user.id) && !editing && (
                <div className="tl-edit-row"><button type="button" className="btn btn-sm btn-quiet" onClick={() => { setEditing(true); setF({ rating: r.rating, comment: r.comment }); }}><Pencil size={13} aria-hidden="true" /> Edit</button><button type="button" className="btn btn-sm btn-quiet" onClick={del}><Trash2 size={13} aria-hidden="true" /> Delete</button></div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
