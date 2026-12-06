import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Heart, Bookmark, Link2, Globe, Lock, Pencil, MessagesSquare, Sparkles, Trash2, Lock as LockIcon, Flag } from 'lucide-react';
import MapPanel from '../components/MapPanel.jsx';
import Timeline from '../components/Timeline.jsx';
import Plate from '../components/Plate.jsx';
import Gallery from '../components/Gallery.jsx';
import BudgetPanel from '../components/BudgetPanel.jsx';
import StaysPanel from '../components/StaysPanel.jsx';
import Reviews from '../components/Reviews.jsx';
import { AIBadge, BudgetBars, Empty, Rating } from '../components/bits.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { useDraft } from '../lib/draft.jsx';
import { analyseSchedule } from '../lib/schedule.js';
import { CATEGORIES, STATUS, initials, money, placeStyle, timeAgo, toneFor, useDestinations } from '../lib/util.js';

function LockedPreview({ it, nextUrl }) {
  return (
    <div className="locked" aria-label="Locked itinerary content">
      <div className="locked-fade" aria-hidden="true">
        {Array.from({ length: Math.min(3, it.lockedStops) }, (_, i) => <div key={i} className="ghost-row"><span /><span /><span /></div>)}
      </div>
      <div className="locked-card">
        <LockIcon size={20} aria-hidden="true" />
        <h2>There’s more to this journey</h2>
        <p>Sign in to explore the complete itinerary, discover all the stops, view estimated costs and save this trip.</p>
        {it.lockedStops > 0 && <p className="muted small">{it.lockedStops} more {it.lockedStops === 1 ? 'stop' : 'stops'} across {it.days} {it.days === 1 ? 'day' : 'days'}.</p>}
        <div className="tl-edit-row"><Link className="btn btn-go" to={`/login?next=${encodeURIComponent(nextUrl)}`}>Sign in to continue</Link><Link className="btn btn-outline" to={`/signup?next=${encodeURIComponent(nextUrl)}`}>Create an account</Link></div>
      </div>
    </div>
  );
}

// What a signed-out visitor sees: one stop from day 1, then a sign-in prompt. Days and stops that are hidden are NOT drawn as empty days:
// the server never sent them, so the page only says that more exists (a count, nothing about what it is).
function GuestTeaser({ it, nextUrl }) {
  const a = it.activities[0];
  const cat = a && (CATEGORIES[a.category] || CATEGORIES.sightseeing);
  return (
    <div className="teaser">
      {a && (
        <section className="tl-day" aria-label="Preview of the first stop">
          <header className="tl-head"><h3>Day 1 <span className="muted small">preview</span></h3></header>
          <ol className="tl-list">
            <li className="tl-row">
              <div className="tl-time">{a.time || <span className="muted">–</span>}{a.endTime && <small>{a.endTime}</small>}</div>
              <div className="tl-node" aria-hidden="true" style={{ '--cat': cat.color }}>1</div>
              <div className="tl-body"><div className="tl-title"><span className="tl-name tl-static">{a.activity}</span></div><div className="tl-meta"><span className="tl-cat" style={{ '--cat': cat.color }}>{cat.label}</span></div></div>
              <div className="tl-cost" />
            </li>
          </ol>
        </section>
      )}
      <LockedPreview it={it} nextUrl={nextUrl} />
    </div>
  );
}

export default function Itinerary() {
  const { id } = useParams();
  const loc = useLocation();
  const { user } = useAuth();
  const { setDraft } = useDraft();
  const toast = useToast();
  const nav = useNavigate();
  const { list } = useDestinations();
  const [it, setIt] = useState(null);
  const [state, setState] = useState('loading');
  const [reviews, setReviews] = useState([]);
  const [day, setDay] = useState(0);
  const [sel, setSel] = useState(-1);
  const [tab, setTab] = useState('plan');
  const [insights, setInsights] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api(`/itineraries/${id}`).then((d) => { setIt(d); setState('ok'); }).catch((e) => setState(e.status === 404 ? 'missing' : 'error'));
    api(`/itineraries/${id}/reviews`).then(setReviews).catch(() => setReviews([]));
  }, [id]);
  useEffect(() => { setIt(null); setState('loading'); setInsights(null); setTab('plan'); load(); }, [load, user?.id]);
  useEffect(() => { if (state === 'ok' && loc.hash === '#reviews') setTimeout(() => document.getElementById('reviews')?.scrollIntoView(), 100); }, [state, loc.hash]);

  const owner = Boolean(it && user && String(it.creator.id) === String(user.id));
  const guest = Boolean(it?.preview);
  const sched = useMemo(() => (it && owner ? analyseSchedule(it.activities) : { byIndex: {} }), [it, owner]);

  if (state === 'missing') return <div className="page"><Empty page title="This itinerary is private or does not exist" action={<Link className="btn" to="/community">Browse community plans</Link>} /></div>;
  if (state === 'error') return <div className="page"><Empty page title="We could not load this itinerary" action={<button className="btn" onClick={load}>Try again</button>}>Check your connection and try again.</Empty></div>;
  if (!it) return <div className="page"><p className="muted">Loading…</p></div>;

  const tone = toneFor(list, it.destinationSlug || it.destination);
  const here = `${loc.pathname}`;
  const total = guest ? 0 : it.activities.reduce((s, a) => s + (a.cost || 0), 0);
  const byCategory = guest ? {} : it.activities.reduce((m, a) => ({ ...m, [a.category]: (m[a.category] || 0) + (a.cost || 0) }), {});
  const needLogin = () => { toast('Sign in to do that.', 'warn'); nav(`/login?next=${encodeURIComponent(here)}`); };

  const toggle = async (kind) => {
    if (!user) return needLogin();
    try { const r = await api(`/itineraries/${id}/${kind}`, { method: 'POST' }); setIt((x) => (kind === 'like' ? { ...x, liked: r.active, likeCount: r.count } : { ...x, saved: r.active, saveCount: r.count })); } catch (e) { toast(e.message, 'warn'); }
  };
  const share = async () => { try { const r = await api(`/itineraries/${id}/share`, { method: 'PATCH', body: { shared: !it.shared } }); setIt({ ...it, shared: r.shared }); toast(r.shared ? 'Now public.' : 'Now private.'); } catch (e) { toast(e.message, 'warn'); } };
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); toast('Link copied.'); } catch { toast('Copy the address from your browser bar.', 'warn'); } };
  const edit = (to) => { setDraft(it, { fresh: true }); nav(to); };
  const fork = () => { setDraft({ ...it, id: undefined, creator: undefined, shared: false, createdAt: undefined, status: 'upcoming', title: `${it.title} (my version)`, images: [], creationMethod: 'manual', aiAssisted: it.aiAssisted }, { fresh: true }); nav('/plan/edit'); };
  const remove = async () => { if (!window.confirm('Delete this itinerary, its reviews, photos and expenses? This cannot be undone.')) return; try { await api(`/itineraries/${id}`, { method: 'DELETE' }); toast('Deleted.'); nav('/dashboard'); } catch (e) { toast(e.message, 'warn'); } };
  const setStatus = async (status) => {
    try { const r = await api(`/itineraries/${id}/status`, { method: 'PATCH', body: { status } }); setIt((x) => ({ ...x, status: r.status, completedAt: r.completedAt })); toast(`Marked ${STATUS[status].toLowerCase()}.`); } catch (e) { toast(e.message, 'warn'); }
  };
  const shareActuals = async (v) => { try { const r = await api(`/itineraries/${id}/status`, { method: 'PATCH', body: { status: it.status, shareActuals: v } }); setIt((x) => ({ ...x, shareActuals: r.shareActuals })); load(); } catch (e) { toast(e.message, 'warn'); } };
  const askInsights = async () => { setBusy('insights'); try { setInsights((await api('/ai/review-insights', { method: 'POST', body: { itineraryId: id } })).insights); } catch (e) { toast(e.message, 'warn'); } finally { setBusy(''); } };
  const reloadReviews = () => Promise.all([api(`/itineraries/${id}/reviews`).then(setReviews), api(`/itineraries/${id}`).then(setIt)]);

  const tabs = guest ? [] : [['plan', 'Plan'], ...(owner ? [['budget', 'Budget & expenses']] : []), ['stays', 'Places to stay']];

  return (
    <div className="page itin" style={placeStyle(tone)}>
      <header className="itin-head">
        <div className="itin-title">
          <p className="tile-note">{it.destination} · {it.days} {it.days === 1 ? 'day' : 'days'} · {it.travellers} {it.travellers === 1 ? 'traveller' : 'travellers'}{!it.shared && ' · Private'}{it.status !== 'upcoming' && ` · ${STATUS[it.status]}`}</p>
          <h1>{it.title}</h1>
          {it.description && <p className="lede">{it.description}</p>}
          <p className="byline">
            <Link to={`/traveller/${it.creator.id}`} className="by"><span className="avatar" aria-hidden="true">{initials(it.creator.name)}</span>{it.creator.name}</Link>
            <span className="muted">{timeAgo(it.createdAt)}</span>
            <Rating value={it.rating.average} count={it.rating.count} />
            {!guest && <span className="total">{money(total, it.currency)} estimated</span>}
            <AIBadge it={it} />
          </p>
          {it.actualTotal != null && <p className="muted">Planned {money(total, it.currency)} · actually spent {money(it.actualTotal, it.currency)}{it.actualTotal > total ? ' (over plan)' : ''}</p>}
          <div className="doc-actions">
            <button type="button" className={`btn btn-outline ${it.liked ? 'is-on' : ''}`} aria-pressed={it.liked} onClick={() => toggle('like')}><Heart size={16} fill={it.liked ? 'currentColor' : 'none'} aria-hidden="true" /> {it.likeCount}</button>
            <button type="button" className={`btn btn-outline ${it.saved ? 'is-on' : ''}`} aria-pressed={it.saved} onClick={() => toggle('save')}><Bookmark size={16} fill={it.saved ? 'currentColor' : 'none'} aria-hidden="true" /> {it.saved ? 'Saved' : 'Save'}</button>
            <button type="button" className="btn btn-quiet" onClick={copy}><Link2 size={16} aria-hidden="true" /> Copy link</button>
            {!owner && !guest && <button type="button" className="btn btn-quiet" onClick={fork}><Sparkles size={16} aria-hidden="true" /> Use as a starting point</button>}
            {owner && (<>
              <button type="button" className="btn btn-quiet" onClick={() => edit('/plan/edit')}><Pencil size={16} aria-hidden="true" /> Edit</button>
              <button type="button" className="btn btn-quiet" onClick={() => edit('/assistant')}><MessagesSquare size={16} aria-hidden="true" /> Assistant</button>
              <button type="button" className="btn btn-quiet" onClick={share}>{it.shared ? <><Lock size={16} aria-hidden="true" /> Make private</> : <><Globe size={16} aria-hidden="true" /> Publish</>}</button>
              <button type="button" className="btn btn-quiet" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Delete</button>
            </>)}
          </div>
        </div>
      </header>

      {owner || (it.images?.length > 0 && !guest) ? <Gallery itinerary={it} owner={owner} onChange={(images) => setIt((x) => ({ ...x, images, cover: images.find((i) => i.isCover) || images[0] || null }))} /> : (
        <Plate slug={it.destinationSlug} name={it.destination} tone={tone} ratio="21 / 8" className="itin-plate" src={it.cover?.url} />
      )}

      {owner && (
        <section className="lifecycle" aria-label="Trip status">
          <div className="seg" role="radiogroup" aria-label="Trip status">
            {Object.entries(STATUS).map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={it.status === v} className={it.status === v ? 'on' : ''} onClick={() => it.status !== v && setStatus(v)}>{label}</button>)}
          </div>
          {it.status === 'completed' && (
            <div className="completion">
              <p><Flag size={14} aria-hidden="true" /> <b>Trip completed.</b> Wrap it up:</p>
              <ul>
                <li><button type="button" className="link" onClick={() => setTab('budget')}>Record what you actually spent</button></li>
                <li>Add your trip photos in the gallery above</li>
                <li><button type="button" className="link" onClick={() => document.getElementById('reviews')?.scrollIntoView()}>See reviews</button></li>
                {!it.shared && <li><button type="button" className="link" onClick={share}>Publish it to the community</button></li>}
                <li><label className="check"><input type="checkbox" checked={Boolean(it.shareActuals)} onChange={(e) => shareActuals(e.target.checked)} /> Show what I actually spent next to the plan on the public page</label></li>
              </ul>
            </div>
          )}
          <p className="muted small">Status is set by you, not guessed from dates.</p>
        </section>
      )}

      {tabs.length > 1 && (
        <div className="tabs" role="tablist">{tabs.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      )}

      {tab === 'plan' && (
        <div className="doc-grid">
          <div>
            {guest ? <GuestTeaser it={it} nextUrl={here} /> : <Timeline itinerary={it} activeDay={day} onDayChange={setDay} selected={sel} onSelect={setSel} byIndex={sched.byIndex} />}
          </div>
          {!guest && (
            <div className="doc-side">
              <MapPanel activities={it.activities} activeDay={day} selected={sel} onPick={setSel} />
              <h3 className="h-small">Where the money goes</h3>
              <BudgetBars byCategory={byCategory} currency={it.currency} />
              {it.tips?.length > 0 && (<><h3 className="h-small">Worth knowing</h3><ul className="tips">{it.tips.map((t) => <li key={t}>{t}</li>)}</ul></>)}
            </div>
          )}
        </div>
      )}
      {tab === 'budget' && owner && <BudgetPanel itinerary={it} />}
      {tab === 'stays' && !guest && <StaysPanel itinerary={it} selected={sel} />}

      {reviews.length >= 2 && !guest && user && (
        <div className="band-head"><button type="button" className="btn btn-sm btn-outline" onClick={askInsights} disabled={busy === 'insights'}><Sparkles size={14} aria-hidden="true" /> {busy === 'insights' ? 'Reading…' : 'Summarise reviews'}</button></div>
      )}
      {insights && <div className="insights"><p>{insights.summary}</p>{insights.worthKnowing?.length > 0 && <ul className="tips">{insights.worthKnowing.map((w) => <li key={w}>{w}</li>)}</ul>}{insights.bestFor && <p className="muted">Best for: {insights.bestFor}</p>}<p className="ai-note">Generated from {insights.count} reviews.</p></div>}
      <Reviews itineraryId={id} reviews={reviews} user={user} owner={owner} shared={it.shared} reload={reloadReviews} guest={guest} />
    </div>
  );
}
