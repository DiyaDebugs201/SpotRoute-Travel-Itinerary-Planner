// Chat that edits the current itinerary. The assistant only proposes changes; nothing is applied
// until the traveller reviews the list and presses Apply.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, Check, X, ArrowLeft } from 'lucide-react';
import MapPanel from '../components/MapPanel.jsx';
import Timeline from '../components/Timeline.jsx';
import { Empty } from '../components/bits.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { applyChanges, totalCost, useDraft } from '../lib/draft.jsx';
import { money } from '../lib/util.js';

const SUGGESTIONS = ['Make day 2 more relaxed', 'Add lunch on day 1', 'Plan day 3 around local food', 'Cut the cost by about 20%'];

function Diff({ change, it }) {
  const before = change.index != null ? it.activities[change.index] : null;
  if (change.op === 'add') return <li className="diff diff-add"><b>Add</b> Day {change.activity.day}, {change.activity.time} · {change.activity.activity} <span className="muted">{money(change.activity.cost, it.currency)}</span></li>;
  if (change.op === 'remove') return <li className="diff diff-remove"><b>Remove</b> <s>{before ? `Day ${before.day}, ${before.time} · ${before.activity}` : 'a stop'}</s></li>;
  if (before && before.activity === change.activity.activity) {
    return <li className="diff diff-update"><b>Change</b> {before.activity} <span className="muted">Day {before.day}: {money(before.cost, it.currency)} → {money(change.activity.cost, it.currency)}</span></li>;
  }
  return <li className="diff diff-update"><b>Change</b> {before?.activity} → {change.activity.activity} <span className="muted">Day {change.activity.day}, {change.activity.time}</span></li>;
}

export default function Assistant() {
  const { draft, setDraft, dirty, markSaved } = useDraft();
  const { user } = useAuth();
  const toast = useToast();
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState([]);
  const [ai, setAi] = useState(null);
  const end = useRef(null);
  const ownsDraft = Boolean(user && draft && String(draft.creator?.id) === String(user.id));

  useEffect(() => { api('/ai/status').then(setAi).catch(() => {}); }, []);

  // The conversation survives leaving for the trip page and coming back (kept in this browser tab only). Proposals that were still
  // waiting refer to the stop list as it was, so after a reload they are marked out of date instead of being applied to the wrong stops.
  const chatKey = draft ? `spotroute.assistant.${draft.id || 'unsaved'}` : null;
  const loadedKey = useRef(null);
  useEffect(() => {
    if (!chatKey || loadedKey.current === chatKey) return;
    loadedKey.current = chatKey;
    try {
      const saved = JSON.parse(sessionStorage.getItem(chatKey) || '[]');
      setMsgs(saved.map((m) => (m.state === 'pending' ? { ...m, state: 'stale' } : m)));
    } catch { setMsgs([]); }
  }, [chatKey]);
  useEffect(() => {
    if (!chatKey || loadedKey.current !== chatKey) return;
    try { sessionStorage.setItem(chatKey, JSON.stringify(msgs.slice(-30).map(({ base, ...m }) => ({ ...m, base: base ? { activities: base.activities, currency: base.currency } : undefined })))); } catch { /* storage unavailable: the chat just is not remembered */ }
  }, [msgs, chatKey]);

  useEffect(() => { if (user && !draft) api('/itineraries/mine').then(setMine).catch(() => {}); }, [user, draft]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);

  if (!user) {
    return (
      <div className="page narrow">
        <h1 className="h-page">SpotRoute AI</h1>
        <Empty title="Sign in to use SpotRoute AI" action={<div className="doc-actions"><Link className="btn btn-go" to="/login?next=%2Fassistant">Sign in</Link><Link className="btn btn-outline" to="/signup?next=%2Fassistant">Create an account</Link></div>}>
          The assistant works on your own saved itineraries and can change them, so it needs an account. You can still browse community plans and plan manually without one.
        </Empty>
      </div>
    );
  }
  if (!draft) {
    return (
      <div className="page narrow">
        <h1 className="h-page">SpotRoute AI</h1>
        <Empty title="Choose an itinerary to work on" action={<Link className="btn" to="/plan">Plan a new trip</Link>}>
          The assistant edits a specific plan, so open one first.
        </Empty>
        {mine.length > 0 && (
          <div className="pick-list">
            <h2 className="h-small">Or pick one of yours</h2>
            <ul>{mine.map((t) => <li key={t.id}><button type="button" className="btn btn-outline" onClick={() => setDraft(t, { fresh: true })}>{t.title}</button></li>)}</ul>
          </div>
        )}
      </div>
    );
  }

  async function send(message) {
    const m = message.trim();
    if (!m || busy) return;
    setText('');
    const history = msgs.map((x) => ({ role: x.role, text: x.text }));
    setMsgs((l) => [...l, { role: 'user', text: m }]);
    setBusy(true);
    try {
      const r = await api('/ai/assistant', { method: 'POST', body: { message: m, itinerary: draft, history } });
      setMsgs((l) => [...l, { role: 'assistant', text: r.reply, changes: r.changes, state: r.changes.length ? 'pending' : 'none', base: draft }]);
    } catch (e) {
      setMsgs((l) => [...l, { role: 'assistant', text: e.message, changes: [], state: 'error' }]);
    } finally { setBusy(false); }
  }

  async function apply(i) {
    const msg = msgs[i];
    const next = applyChanges(draft, msg.changes);
    setDraft(next);
    // Any other pending proposal referred to the old stop list, so it can no longer be applied safely.
    setMsgs((l) => l.map((x, j) => (j === i ? { ...x, state: 'applied' } : x.state === 'pending' ? { ...x, state: 'stale' } : x)));
    // A trip that is already saved to this account is saved again straight away, so an applied change cannot be lost.
    if (draft.id && ownsDraft) {
      try {
        const saved = await api(`/itineraries/${draft.id}`, { method: 'PUT', body: { ...next, estimatedBudget: totalCost(next) } });
        setDraft({ ...next, updatedAt: saved.updatedAt }, { fresh: true });
        toast('Applied and saved.');
      } catch (e) { toast(`Applied here, but saving failed: ${e.message}. Use Save changes to retry.`, 'warn'); }
    }
  }
  const dismiss = (i) => setMsgs((l) => l.map((x, j) => (j === i ? { ...x, state: 'dismissed' } : x)));

  async function save() {
    try {
      await api(`/itineraries/${draft.id}`, { method: 'PUT', body: { ...draft, estimatedBudget: totalCost(draft) } });
      markSaved(); toast('Changes saved.');
    } catch (e) { toast(e.message, 'warn'); }
  }

  return (
    <div className="page assistant">
      <section className="chat" aria-label="Conversation">
        <nav className="assist-back" aria-label="Itinerary">
          {draft.id ? <Link className="btn btn-sm btn-outline" to={`/itineraries/${draft.id}`}><ArrowLeft size={14} aria-hidden="true" /> View full itinerary</Link> : <Link className="btn btn-sm btn-outline" to="/plan/edit"><ArrowLeft size={14} aria-hidden="true" /> Back to the editor</Link>}
          <span className="muted small">{draft.id ? 'Your conversation is kept here. Use the Assistant button on the trip page to return.' : 'This trip is not saved yet. Your changes stay in the editor.'}</span>
        </nav>
        <h1 className="h-page">SpotRoute AI</h1>
        <p className="lede lede-sm">Your intelligent travel planning assistant</p>
        <p className="muted chat-ctx">Working on <strong>{draft.title}</strong>{draft.destination ? ` · ${draft.destination}` : ''} · {draft.days} {draft.days === 1 ? 'day' : 'days'}</p>
        <div className="chat-log">
          {msgs.length === 0 && (
            <div className="chat-start">
              <p>Tell me what to change. I will suggest edits and you decide which to apply.</p>
              <ul className="examples">{SUGGESTIONS.map((s) => <li key={s}><button type="button" className="chip" onClick={() => send(s)}>{s}</button></li>)}</ul>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`msg msg-${m.role}`}>
              <p>{m.text}</p>
              {m.changes?.length > 0 && (
                <div className="proposal">
                  <ul>{m.changes.map((c, j) => <Diff key={j} change={c} it={m.base} />)}</ul>
                  {m.state === 'pending' && <div className="proposal-actions"><button type="button" className="btn btn-sm" onClick={() => apply(i)}><Check size={14} aria-hidden="true" /> Apply {m.changes.length > 1 ? `all ${m.changes.length}` : ''}</button><button type="button" className="btn btn-sm btn-quiet" onClick={() => dismiss(i)}><X size={14} aria-hidden="true" /> Dismiss</button></div>}
                  {m.state === 'applied' && <p className="proposal-state ok">Applied to your itinerary.</p>}
                  {m.state === 'dismissed' && <p className="proposal-state muted">Dismissed.</p>}
                  {m.state === 'stale' && <p className="proposal-state muted">Out of date. Ask again to get a fresh suggestion.</p>}
                </div>
              )}
            </div>
          ))}
          {busy && <div className="msg msg-assistant"><p className="muted">Thinking…</p></div>}
          <div ref={end} />
        </div>
        <p className="muted small powered" title={ai?.model ? `Model: ${ai.model}` : undefined}>{ai ? (ai.provider === 'gemini' ? 'Powered by Google Gemini' : 'Offline demo assistant: no AI key is set on the server, so it understands a fixed set of requests.') : ' '}</p>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <label htmlFor="msg" className="sr">Message</label>
          <input id="msg" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Make day 2 more relaxed" maxLength={600} autoComplete="off" />
          <button className="btn btn-ai" type="submit" disabled={busy || !text.trim()}><Send size={16} aria-hidden="true" /> Send</button>
        </form>
      </section>

      <aside className="assist-side" aria-label="Current itinerary">
        <div className="assist-bar">
          <span className="muted">{draft.days} days · <strong>{money(totalCost(draft), draft.currency)}</strong></span>
          {draft.id && ownsDraft ? <button type="button" className="btn btn-sm" disabled={!dirty} onClick={save}>{dirty ? 'Save changes' : 'Saved'}</button> : <Link to="/plan/edit" className="btn btn-sm btn-outline">Save from the editor</Link>}
        </div>
        <MapPanel activities={draft.activities} height={240} showLegs={false} />
        <Timeline itinerary={{ ...draft, days: draft.days || 1 }} />
      </aside>
    </div>
  );
}
