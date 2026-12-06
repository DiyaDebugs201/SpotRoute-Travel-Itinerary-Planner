// The one itinerary editor, used for manual plans, AI-generated plans and edits of saved trips.
// Both creation paths produce the same draft shape, so everything below works the same for either.
// AI actions (redo a day, replace a stop, fix conflicts) only PROPOSE changes; the traveller approves them.
import { useMemo, useState } from 'react';
import { Sparkles, Plus, Wand2, Check, X } from 'lucide-react';
import Timeline from './Timeline.jsx';
import MapPanel from './MapPanel.jsx';
import PlaceSearch from './PlaceSearch.jsx';
import { AIBadge, BudgetBars } from './bits.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { addActivity, addDay, applyChanges, blankActivity, moveActivity, patchActivity, removeActivity, removeDay, reorderTo, replaceDay, sortByTimeInDay, totalCost } from '../lib/draft.jsx';
import { analyseSchedule } from '../lib/schedule.js';
import { money } from '../lib/util.js';

function ScheduleReport({ result, onSortDay, days, onFix, fixing }) {
  const { issues, counts } = result;
  if (!issues.length) return <p className="sched-ok"><Check size={14} aria-hidden="true" /> No schedule conflicts found.</p>;
  return (
    <div className="sched" role="region" aria-label="Schedule check">
      <h3 className="h-small">Schedule check</h3>
      <p className="muted small">{counts.error} conflict{counts.error === 1 ? '' : 's'}, {counts.warning} travel warning{counts.warning === 1 ? '' : 's'}, {counts.info} note{counts.info === 1 ? '' : 's'}. Nothing is changed unless you choose to.</p>
      <ul>
        {issues.map((i) => <li key={i.id} className={`issue issue-${i.severity}`}><b>{i.severity === 'error' ? 'Schedule conflict:' : i.severity === 'warning' ? 'Travel time:' : 'Note:'}</b> {i.message}</li>)}
      </ul>
      <div className="tl-edit-row">
        {[...new Set(issues.filter((i) => i.type === 'order').map((i) => i.day))].map((d) => <button key={d} type="button" className="btn btn-sm btn-outline" onClick={() => onSortDay(d)}>Sort day {d} by start time</button>)}
        {(counts.error > 0 || counts.warning > 0) && <button type="button" className="btn btn-sm btn-outline" disabled={fixing} onClick={onFix}><Wand2 size={14} aria-hidden="true" /> {fixing ? 'Thinking…' : 'Suggest a fix (you approve)'}</button>}
      </div>
    </div>
  );
}

export default function Editor({ draft, setDraft, header = true, assistantAvailable = true }) {
  const { user } = useAuth();
  const toast = useToast();
  const [activeDay, setActiveDay] = useState(0);
  const [selected, setSelected] = useState(-1);
  const [travel, setTravel] = useState({});
  const [mode, setMode] = useState('walking');
  const [busyDay, setBusyDay] = useState(0);
  const [busyAct, setBusyAct] = useState('');
  const [proposal, setProposal] = useState(null);
  const [fixing, setFixing] = useState(false);

  const set = (patch) => setDraft((it) => ({ ...it, ...patch }));
  const sched = useMemo(() => analyseSchedule(draft.activities, { travel, mode }), [draft.activities, travel, mode]);
  const byCategory = useMemo(() => draft.activities.reduce((m, a) => ({ ...m, [a.category]: (m[a.category] || 0) + (a.cost || 0) }), {}), [draft.activities]);
  const total = totalCost(draft);
  const limit = Number(draft.budgetLimit) || 0;

  async function redoDay(day) {
    if (!user) { toast('Sign in to use AI on a day.', 'warn'); return; }
    setBusyDay(day);
    try {
      const r = await api('/ai/regenerate-day', { method: 'POST', body: { itinerary: draft, day } });
      setDraft((it) => ({ ...replaceDay(it, day, r.activities), aiAssisted: true }));
      toast(`Day ${day} redone. Check the stops, then save.`);
    } catch (e) { toast(e.message, 'warn'); } finally { setBusyDay(0); }
  }

  async function ask(message, kind) {
    const r = await api('/ai/assistant', { method: 'POST', body: { message, itinerary: draft, history: [] } });
    if (!r.changes?.length) { toast(r.reply || 'No change suggested.', 'warn'); return; }
    setProposal({ reply: r.reply, changes: r.changes, base: draft, kind });
  }
  async function replaceStop(index) {
    if (!user) { toast('Sign in to use AI on a stop.', 'warn'); return; }
    const a = draft.activities[index];
    setBusyAct(a.id);
    try { await ask(`Replace "${a.activity}" on day ${a.day} with something different that fits the same time slot`, 'replace'); } catch (e) { toast(e.message, 'warn'); } finally { setBusyAct(''); }
  }
  async function fixConflicts() {
    if (!user) { toast('Sign in to use AI.', 'warn'); return; }
    setFixing(true);
    const lines = sched.issues.filter((i) => i.severity !== 'info').map((i) => i.message).join(' ');
    try { await ask(`Fix these schedule problems by adjusting only start and end times where possible. ${lines}`, 'fix'); } catch (e) { toast(e.message, 'warn'); } finally { setFixing(false); }
  }
  const applyProposal = () => { setDraft(applyChanges(draft, proposal.changes)); setProposal(null); toast('Applied. Review and save when you are happy.'); };

  return (
    <div className="editor">
      {header && (
        <section className="ed-head" aria-label="Trip details">
          <input aria-label="Trip title" className="title-input" value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="Name your trip" maxLength={120} />
          <textarea aria-label="Description" className="input" rows={2} value={draft.description || ''} onChange={(e) => set({ description: e.target.value })} placeholder="What is this trip about? (optional)" maxLength={600} />
          <div className="ed-grid">
            <PlaceSearch label="Destination" value={draft.destination} onText={(v) => set({ destination: v, place: undefined, destinationSlug: undefined })} onPick={(p) => set({ destination: p.name, destinationSlug: p.curatedSlug, place: p.curatedSlug ? undefined : { name: p.name, displayName: p.displayName, lat: p.lat, lng: p.lng, country: p.country, region: p.region, osmId: p.id } })} placeholder="City, town or landmark (or type your own)" />
            <div className="field"><label htmlFor="sd">Start date <span className="muted">(optional)</span></label><input id="sd" className="input" type="date" value={draft.startDate || ''} onChange={(e) => set({ startDate: e.target.value })} /></div>
            <div className="field"><label htmlFor="nd">Days</label>
              <div className="stepper"><button type="button" className="icon-btn" aria-label="Fewer days" disabled={draft.days <= 1} onClick={() => setDraft((it) => removeDay(it, it.days))}>−</button><output id="nd">{draft.days}</output><button type="button" className="icon-btn" aria-label="Add a day" disabled={draft.days >= 14} onClick={() => setDraft(addDay)}>+</button></div>
            </div>
            <div className="field"><label htmlFor="tr">Travellers</label><input id="tr" className="input" type="number" min="1" max="20" value={draft.travellers} onChange={(e) => set({ travellers: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /></div>
            <div className="field"><label htmlFor="bl">Available budget ({draft.currency}) <span className="muted">(optional)</span></label><input id="bl" className="input" type="number" min="0" max="100000000" value={draft.budgetLimit || ''} onChange={(e) => set({ budgetLimit: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></div>
          </div>
          <p className="doc-facts"><span className="total">{money(total, draft.currency)} planned</span>{limit > 0 && <span className={total > limit ? 'over' : ''}>{total > limit ? `${money(total - limit, draft.currency)} over your ${money(limit, draft.currency)} budget` : `${money(limit - total, draft.currency)} left of ${money(limit, draft.currency)}`}</span>}<AIBadge it={draft} /></p>
        </section>
      )}

      {proposal && (
        <div className="proposal proposal-inline" role="region" aria-label="AI suggestion">
          <p><Sparkles size={14} aria-hidden="true" /> {proposal.reply}</p>
          <ul>
            {proposal.changes.map((c, i) => {
              const b = c.index != null ? proposal.base.activities[c.index] : null;
              return <li key={i} className={`diff diff-${c.op === 'add' ? 'add' : c.op === 'remove' ? 'remove' : 'update'}`}><b>{c.op === 'add' ? 'Add' : c.op === 'remove' ? 'Remove' : 'Change'}</b> {c.op === 'add' ? `Day ${c.activity.day} ${c.activity.time || ''} ${c.activity.activity}` : c.op === 'remove' ? <s>{b?.activity}</s> : `${b?.activity}: ${b?.time || '–'}${b?.endTime ? `–${b.endTime}` : ''} → ${c.activity.activity !== b?.activity ? `${c.activity.activity}, ` : ''}${c.activity.time || '–'}${c.activity.endTime ? `–${c.activity.endTime}` : ''}`}</li>;
            })}
          </ul>
          <div className="proposal-actions"><button type="button" className="btn btn-sm" onClick={applyProposal}><Check size={14} aria-hidden="true" /> Apply</button><button type="button" className="btn btn-sm btn-quiet" onClick={() => setProposal(null)}><X size={14} aria-hidden="true" /> Dismiss</button></div>
        </div>
      )}

      <div className="doc-grid">
        <div>
          <Timeline itinerary={draft} editable activeDay={activeDay} onDayChange={setActiveDay} selected={selected} onSelect={setSelected} byIndex={sched.byIndex}
            onPatch={(i, p) => setDraft((it) => patchActivity(it, i, p))}
            onRemove={(i) => { setDraft((it) => removeActivity(it, i)); setSelected(-1); }}
            onAdd={(day) => { setDraft((it) => addActivity(it, blankActivity(day))); }}
            onMove={(i, d) => setDraft((it) => moveActivity(it, i, d))}
            onReorder={(from, to) => setDraft((it) => reorderTo(it, from, to))}
            onRemoveDay={(d) => { if (!draft.activities.some((a) => a.day === d) || window.confirm(`Remove day ${d} and its stops?`)) setDraft((it) => removeDay(it, d)); }}
            onRegenDay={assistantAvailable ? redoDay : undefined} busyDay={busyDay}
            onReplace={assistantAvailable ? replaceStop : undefined} busyActivity={busyAct} />
          <button type="button" className="btn btn-outline add-day" onClick={() => setDraft(addDay)} disabled={draft.days >= 14}><Plus size={14} aria-hidden="true" /> Add a day</button>
        </div>
        <div className="doc-side">
          <MapPanel activities={draft.activities} activeDay={activeDay} selected={selected} onPick={setSelected} onTravel={(t, m) => { setTravel(t); setMode(m); }} />
          {draft.activities.some((a) => !String(a.activity || '').trim()) && <p className="notice" role="status">{draft.activities.filter((a) => !String(a.activity || '').trim()).length} stop(s) have no name. Stops without a name are not saved: give each one a name or delete it.</p>}
          <ScheduleReport result={sched} days={draft.days} onSortDay={(d) => setDraft((it) => sortByTimeInDay(it, d))} onFix={fixConflicts} fixing={fixing} />
          <h3 className="h-small">Where the money goes</h3>
          <BudgetBars byCategory={byCategory} currency={draft.currency} />
        </div>
      </div>
    </div>
  );
}
