// The builder page. mode = 'manual' (blank start), 'ai' (generator form first), 'edit' (a saved trip). All three use the same Editor and save flow.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Save, Globe, Lock, Sparkles, MessagesSquare, RefreshCw } from 'lucide-react';
import Editor from '../components/Editor.jsx';
import PlaceSearch from '../components/PlaceSearch.jsx';
import { Generating } from '../components/bits.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { blankItinerary, totalCost, useDraft } from '../lib/draft.jsx';
import { INTERESTS, money, useDestinations } from '../lib/util.js';
import { parseTripPrompt, toFormValues } from '../lib/tripPrompt.js';

const AI_DEFAULTS = { destination: '', place: null, startDate: '', days: 3, budgetLevel: 'moderate', budgetTotal: '', pace: 'balanced', travellers: 2, travelStyle: '', interests: [], accommodation: '', food: '', constraints: '', notes: '' };

// A guest who fills the form and presses Generate is sent to log in; the form is kept here so it is waiting when they return.
const PENDING_KEY = 'spotroute.pendingAiForm';
const savePending = (f) => { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...f, savedAt: Date.now() })); } catch { /* storage blocked: the form is simply not restored */ } };
const takePending = () => {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || Date.now() - (v.savedAt || 0) > 60 * 60 * 1000) { sessionStorage.removeItem(PENDING_KEY); return null; }
    return v;
  } catch { return null; }
};
const clearPending = () => { try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ } };

function Seg({ label, value, options, onChange }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </fieldset>
  );
}

function AIForm({ onDone, initial, parsed }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ ...AI_DEFAULTS, ...initial });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [meta, setMeta] = useState(null);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  // A destination can arrive after the form mounts (destination list or ?place= lookup). Fill it only if the user has not typed one.
  useEffect(() => { if (initial?.destination) setF((x) => (x.destination ? x : { ...x, destination: initial.destination, place: initial.place || null })); }, [initial?.destination, initial?.place]);
  useEffect(() => { api('/ai/status').then(setMeta).catch(() => {}); }, []);
  const toggle = (i) => set({ interests: f.interests.includes(i) ? f.interests.filter((x) => x !== i) : [...f.interests, i] });

  async function go(e) {
    e.preventDefault();
    if (!f.destination.trim()) { setErr('Choose or type a destination.'); return; }
    // Generating needs an account (the server enforces it too). Keep what they entered and bring them back here after login.
    if (!user) { savePending(f); nav('/login?next=' + encodeURIComponent('/plan/ai')); return; }
    clearPending();
    setBusy(true); setErr('');
    try {
      const body = { ...f, place: f.place || undefined, startDate: f.startDate || undefined, notes: f.notes };
      const r = await api('/ai/generate', { method: 'POST', body });
      const budgetLimit = Math.round(Number(f.budgetTotal)) || 0;
      onDone({ ...blankItinerary(), ...r.itinerary, budgetLimit, startDate: f.startDate || undefined, shared: false, creationMethod: 'ai', aiAssisted: true }, r.meta);
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  }

  if (busy) return <Generating destination={f.destination} days={f.days} provider={meta?.provider} />;
  return (
    <form className="aiform" onSubmit={go}>
      <h1 className="h-page">Generate with AI</h1>
      <p className="lede">Answer what you can; everything is optional except where you are going. The result lands in the editor, where nothing is final.</p>
      {parsed && !parsed.empty && (
        <div className="parsed-note" role="status" data-testid="parsed-note">
          <strong>From your sentence:</strong> {parsed.found.length ? parsed.found.join(' · ') : 'nothing we could use'}.
          {parsed.missing.length > 0 && <> Not found: {parsed.missing.join(', ')}{parsed.missing.includes('days') ? ' (the form shows 3 days until you change it)' : ''}. Please fill {parsed.missing.length > 1 ? 'these' : 'this'} in.</>}
          {' '}Nothing is generated until you press the button.
        </div>
      )}
      {!user && <p className="ai-note" data-testid="guest-note">You can fill this in without an account. You will be asked to log in or sign up when you press Generate, and your answers will be kept.</p>}
      <div className="ed-grid">
        <PlaceSearch label="Destination" value={f.destination} onText={(v) => set({ destination: v, place: null })} onPick={(p) => set({ destination: p.name, place: p.curatedSlug ? null : { name: p.name, displayName: p.displayName, lat: p.lat, lng: p.lng, country: p.country, region: p.region, osmId: p.id } })} placeholder="Any city, town or landmark" />
        <div className="field"><label htmlFor="ai-sd">Start date</label><input id="ai-sd" className="input" type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} /></div>
        <div className="field"><label htmlFor="ai-d">Days</label><input id="ai-d" className="input" type="number" min="1" max="10" value={f.days} onChange={(e) => set({ days: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} /></div>
        <div className="field"><label htmlFor="ai-t">Travellers</label><input id="ai-t" className="input" type="number" min="1" max="20" value={f.travellers} onChange={(e) => set({ travellers: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /></div>
        <div className="field"><label htmlFor="ai-b">Total budget, INR <span className="muted">(optional)</span></label><input id="ai-b" className="input" type="number" min="0" max="100000000" value={f.budgetTotal} onChange={(e) => set({ budgetTotal: e.target.value })} /></div>
      </div>
      <Seg label="Spending style" value={f.budgetLevel} onChange={(v) => set({ budgetLevel: v })} options={[['budget', 'Lean'], ['moderate', 'Comfortable'], ['luxury', 'Splurge']]} />
      <Seg label="Pace" value={f.pace} onChange={(v) => set({ pace: v })} options={[['relaxed', 'Slow'], ['balanced', 'Balanced'], ['packed', 'Packed']]} />
      <Seg label="Travel style" value={f.travelStyle} onChange={(v) => set({ travelStyle: v })} options={[['', 'No preference'], ['solo', 'Solo'], ['couple', 'Couple'], ['family', 'Family'], ['friends', 'Friends'], ['backpacking', 'Backpacking']]} />
      <fieldset className="field"><legend>Interests</legend>
        <div className="chips">{INTERESTS.map((i) => <button key={i} type="button" className={`chip ${f.interests.includes(i) ? 'on' : ''}`} aria-pressed={f.interests.includes(i)} onClick={() => toggle(i)}>{i}</button>)}</div>
      </fieldset>
      <div className="ed-grid">
        <div className="field"><label htmlFor="ai-a">Accommodation preference</label><input id="ai-a" className="input" maxLength={120} value={f.accommodation} onChange={(e) => set({ accommodation: e.target.value })} placeholder="Homestay near the old town" /></div>
        <div className="field"><label htmlFor="ai-f">Food preference</label><input id="ai-f" className="input" maxLength={120} value={f.food} onChange={(e) => set({ food: e.target.value })} placeholder="Vegetarian, local street food" /></div>
        <div className="field"><label htmlFor="ai-c">Accessibility or other constraints</label><input id="ai-c" className="input" maxLength={160} value={f.constraints} onChange={(e) => set({ constraints: e.target.value })} placeholder="Step-free access, no long walks" /></div>
      </div>
      <div className="field"><label htmlFor="ai-n">Anything else?</label><textarea id="ai-n" className="input" rows={3} maxLength={600} value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="No early mornings." /></div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-go" type="submit"><Sparkles size={16} aria-hidden="true" /> Generate itinerary</button>
      {meta && <p className="ai-note">{meta.provider === 'gemini' ? `Planned by SpotRoute AI, powered by Google Gemini (${meta.model}${meta.fallback ? ', backup model' : ''}).` : 'Demo planner is active: curated destinations get hand-written plans; other places get a plan built from real nearby attractions on OpenStreetMap, with costs left at 0 (not estimated). Add GEMINI_API_KEY on the server for full AI planning.'}</p>}
    </form>
  );
}

export default function PlanBuild({ mode }) {
  const { draft, setDraft, dirty, markSaved } = useDraft();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const [sp] = useSearchParams();
  const { list } = useDestinations();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [aiMeta, setAiMeta] = useState(null);
  const [showForm, setShowForm] = useState(mode === 'ai' && !(draft && draft.creationMethod === 'ai'));
  const booted = useRef(false);

  // Manual and edit modes need a draft; manual may prefill the destination from ?destination=slug or ?place=id.
  useEffect(() => {
    if (booted.current) return;
    if (mode === 'manual' && !draft) {
      booted.current = true;
      setDraft(blankItinerary(), { fresh: true });
    }
  }, [mode, draft, setDraft]);
  useEffect(() => {
    const slug = sp.get('destination');
    if (!slug || !list.length || !draft || draft.destination) return;
    const d = list.find((x) => x.slug === slug);
    if (d) setDraft((it) => ({ ...it, destination: d.name, destinationSlug: d.slug }));
  }, [list, sp, draft, setDraft]);
  useEffect(() => { if (mode === 'edit' && !draft) nav('/dashboard', { replace: true }); }, [mode, draft, nav]);

  // ?place=<id> comes from a destination page: look it up and prefill the destination and its coordinates.
  const [pre, setPre] = useState(null);
  const placeId = sp.get('place');
  useEffect(() => {
    if (!placeId) return;
    api(`/places/${encodeURIComponent(placeId)}`).then(({ place }) => {
      const p = { name: place.name, displayName: place.displayName, lat: place.lat, lng: place.lng, country: place.country, region: place.region, osmId: place.id };
      setPre(p);
      if (mode === 'manual') setDraft((it) => (it && !it.destination ? { ...it, destination: place.name, place: p } : it));
    }).catch(() => {});
  }, [placeId, mode, setDraft]);

  const own = Boolean(user && draft?.id && String(draft.creator?.id) === String(user.id));

  async function save(shareNow) {
    setErr('');
    if (!draft.title.trim()) { setErr('Give the trip a name before saving.'); return; }
    if (!draft.destination.trim()) { setErr('Add a destination before saving.'); return; }
    if (!user) { toast('Sign in to save this trip. Your draft is kept.', 'warn'); nav(`/login?next=${encodeURIComponent(loc.pathname)}`); return; }
    setSaving(true);
    try {
      const body = { ...draft, estimatedBudget: totalCost(draft), shared: shareNow ?? draft.shared };
      const saved = own ? await api(`/itineraries/${draft.id}`, { method: 'PUT', body }) : await api('/itineraries', { method: 'POST', body });
      if (own && shareNow !== undefined && shareNow !== draft.shared) await api(`/itineraries/${draft.id}/share`, { method: 'PATCH', body: { shared: shareNow } });
      setDraft({ ...draft, ...saved, shared: shareNow ?? saved.shared }, { fresh: true });
      markSaved();
      toast(shareNow ? 'Saved and published to the community.' : 'Saved to your trips.');
      if (!own) nav(`/itineraries/${saved.id}`);
    } catch (e) { setErr(e.message); toast(e.message, 'warn'); } finally { setSaving(false); }
  }

  // Where the form's starting values come from, in order: a sentence typed on the home page, a form kept across a login, the last AI draft, then ?destination= / ?place=.
  const parsed = useMemo(() => (loc.state?.prompt ? parseTripPrompt(loc.state.prompt) : null), [loc.state?.prompt]);
  const pending = useMemo(() => (mode === 'ai' && !loc.state?.prompt ? takePending() : null), [mode, loc.state?.prompt]);
  const aiInitial = useMemo(() => {
    if (parsed && !parsed.empty) return toFormValues(parsed);
    if (pending) { const { savedAt, ...rest } = pending; return rest; }
    if (draft && draft.creationMethod === 'ai') return { destination: draft.destination, days: draft.days };
    return { destination: pre?.name || (sp.get('destination') ? (list.find((x) => x.slug === sp.get('destination'))?.name || '') : ''), place: pre || null };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, pending, pre, list.length]);

  if (mode === 'ai' && showForm) {
    return (
      <div className="page narrow">
        <AIForm initial={aiInitial} parsed={parsed}
          onDone={(it, meta) => { setDraft(it, { fresh: true }); setAiMeta(meta); setShowForm(false); }} />
      </div>
    );
  }
  if (!draft) return <div className="page"><p className="muted">Preparing the editor…</p></div>;

  return (
    <div className="page plan">
      <div className="savebar">
        <h1 className="h-small">{mode === 'edit' ? 'Edit trip' : mode === 'ai' ? 'Your AI draft' : 'Plan manually'}</h1>
        <div className="doc-actions">
          <button type="button" className="btn" disabled={saving} onClick={() => save()}><Save size={16} aria-hidden="true" /> {saving ? 'Saving…' : own ? (dirty ? 'Save changes' : 'Saved') : 'Save trip'}</button>
          <button type="button" className="btn btn-outline" disabled={saving} onClick={() => save(!draft.shared)}>{draft.shared ? <><Lock size={16} aria-hidden="true" /> Make private</> : <><Globe size={16} aria-hidden="true" /> Publish</>}</button>
          <span className="muted small">{draft.shared ? 'Public: visible in the community.' : 'Private: only you can see it.'}</span>
          {user && <Link to="/assistant" className="btn btn-quiet"><MessagesSquare size={16} aria-hidden="true" /> Assistant</Link>}
          {draft.creationMethod === 'ai' && mode !== 'edit' && <button type="button" className="btn btn-quiet" onClick={() => { if (!dirty || window.confirm('Generate again? Unsaved edits to this draft will be replaced.')) setShowForm(true); }}><RefreshCw size={16} aria-hidden="true" /> New AI draft</button>}
        </div>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      {aiMeta?.note && <p className="ai-note">{aiMeta.note}</p>}
      <Editor draft={draft} setDraft={setDraft} />
    </div>
  );
}
