// Day-wise timeline, used read-only (itinerary page) and editable (builder). Rows are keyed by stable activity id.
// Editable rows can be reordered (drag, or the up/down buttons for keyboard and touch), edited, deleted, searched on the map and
// replaced with an AI suggestion. Schedule problems from schedule.js are shown on the rows involved. Nothing is rearranged automatically.
import { useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, Check, MapPin, ChevronUp, ChevronDown, GripVertical, Shuffle, AlertOctagon, AlertTriangle, Info, X } from 'lucide-react';
import PlaceSearch from './PlaceSearch.jsx';
import PlaceDetails from './PlaceDetails.jsx';
import { CATEGORIES, money } from '../lib/util.js';

const SEV = { error: [AlertOctagon, 'Schedule conflict'], warning: [AlertTriangle, 'Not enough travel time'], info: [Info, 'Note'] };
const worst = (list = []) => (list.some((i) => i.severity === 'error') ? 'error' : list.some((i) => i.severity === 'warning') ? 'warning' : list.length ? 'info' : '');

function Issues({ list }) {
  if (!list?.length) return null;
  return (
    <ul className="tl-issues">
      {list.map((i) => { const [Icon, label] = SEV[i.severity]; return <li key={i.id} className={`issue issue-${i.severity}`}><Icon size={13} aria-hidden="true" /><span><b>{label}:</b> {i.message}</span></li>; })}
    </ul>
  );
}

function Edit({ a, currency, onPatch, onDone, onRemove, near }) {
  const [q, setQ] = useState(a.location || '');
  return (
    <li className="tl-row is-editing">
      <div className="tl-time" />
      <div className="tl-node" aria-hidden="true" />
      <div className="tl-body tl-edit">
        <input aria-label="Activity name" className="input input-sm" placeholder="What are you doing?" value={a.activity} onChange={(e) => onPatch({ activity: e.target.value })} maxLength={120} autoFocus />
        <div className="tl-edit-row">
          <label className="tl-fld"><span>Start</span><input aria-label="Start time" className="input input-sm" type="time" value={a.time || ''} onChange={(e) => onPatch({ time: e.target.value })} /></label>
          <label className="tl-fld"><span>End</span><input aria-label="End time" className="input input-sm" type="time" value={a.endTime || ''} onChange={(e) => onPatch({ endTime: e.target.value })} /></label>
          <label className="tl-fld"><span>Category</span>
            <select aria-label="Category" className="input input-sm" value={a.category} onChange={(e) => onPatch({ category: e.target.value })}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </label>
          <label className="tl-fld tl-cost-in"><span>Cost ({currency})</span><input aria-label="Cost" className="input input-sm" type="number" min="0" max="10000000" step="1" value={a.cost} onChange={(e) => onPatch({ cost: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
          <label className="tl-fld"><span>Free?</span><button type="button" className={`btn btn-sm ${Number(a.cost) === 0 ? '' : 'btn-outline'}`} aria-pressed={Number(a.cost) === 0} onClick={() => onPatch({ cost: 0 })}>{Number(a.cost) === 0 ? 'Free' : 'Mark free'}</button></label>
        </div>
        <PlaceSearch compact label="Search for the place" value={q} onText={(v) => { setQ(v); onPatch({ location: v, lat: null, lng: null }); }} onPick={(p) => { const name = p.name; setQ(p.displayName || name); onPatch({ location: p.displayName || name, lat: p.lat ?? null, lng: p.lng ?? null }); }} placeholder="Search for the place to pin it on the map" allowCustom />
        <p className="muted small">{a.lat != null ? <><MapPin size={12} aria-hidden="true" /> Pinned on the map.</> : 'Not pinned yet. Without a pinned place this stop is left off the map and route.'}</p>
        <textarea aria-label="Notes" className="input input-sm" rows={2} placeholder="Notes" value={a.notes || ''} maxLength={1000} onChange={(e) => onPatch({ notes: e.target.value })} />
        <div className="tl-edit-row">
          <button type="button" className="btn btn-sm" onClick={onDone}><Check size={14} aria-hidden="true" /> Done</button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={onRemove}><Trash2 size={14} aria-hidden="true" /> Delete stop</button>
        </div>
      </div>
      <div className="tl-cost" />
    </li>
  );
}

function Row({ a, n, currency, editable, selected, issues, onSelect, onOpen, onPatch, onRemove, onMove, first, last, onReplace, replacing, drag }) {
  const [open, setOpen] = useState(editable && !a.activity);
  const cat = CATEGORIES[a.category] || CATEGORIES.sightseeing;
  if (editable && open) return <Edit a={a} currency={currency} onPatch={onPatch} onDone={() => setOpen(false)} onRemove={onRemove} />;
  const sev = worst(issues);
  return (
    <li className={`tl-row ${selected ? 'is-selected' : ''} ${sev ? `has-${sev}` : ''}`} data-aid={a.id} {...drag}>
      <div className="tl-time">{a.time || <span className="muted">–</span>}{a.endTime && <small>{a.endTime}</small>}</div>
      <div className="tl-node" aria-hidden="true" style={{ '--cat': cat.color }}>{n}</div>
      <div className="tl-body">
        <div className="tl-title">
          <button type="button" className="tl-name" onClick={onOpen ? () => { if (!selected) onSelect(); onOpen(); } : onSelect} aria-pressed={selected} aria-haspopup={onOpen ? 'dialog' : undefined} title={onOpen ? 'Show place details' : undefined}>{a.activity || 'Untitled stop'}</button>
          {editable && (
            <span className="tl-actions">
              <span className="drag-handle" aria-hidden="true"><GripVertical size={14} /></span>
              <button type="button" className="icon-btn" aria-label={`Move ${a.activity || 'stop'} up`} disabled={first} onClick={() => onMove(-1)}><ChevronUp size={14} /></button>
              <button type="button" className="icon-btn" aria-label={`Move ${a.activity || 'stop'} down`} disabled={last} onClick={() => onMove(1)}><ChevronDown size={14} /></button>
              <button type="button" className="icon-btn" aria-label={`Edit ${a.activity || 'stop'}`} onClick={() => setOpen(true)}><Pencil size={14} /></button>
              {onReplace && <button type="button" className="icon-btn" aria-label={`Suggest a replacement for ${a.activity || 'stop'}`} disabled={replacing} onClick={onReplace} title="Replace with an AI suggestion"><Shuffle size={14} className={replacing ? 'spin' : ''} /></button>}
              <button type="button" className="icon-btn" aria-label={`Delete ${a.activity || 'stop'}`} onClick={onRemove}><Trash2 size={14} /></button>
            </span>
          )}
        </div>
        <div className="tl-meta"><span className="tl-cat" style={{ '--cat': cat.color }}>{cat.label}</span>{a.location && <span className="tl-loc"><MapPin size={12} aria-hidden="true" /> {a.location}</span>}{a.lat == null && editable && <span className="tag tag-est">not on map</span>}</div>
        {a.notes && <p className="tl-note">{a.notes}</p>}
        <Issues list={issues} />
      </div>
      <div className="tl-cost">{a.cost ? money(a.cost, currency) : <span className="muted">Free</span>}</div>
    </li>
  );
}

export default function Timeline({ itinerary, editable = false, activeDay = 0, onDayChange, selected = -1, onSelect, onPatch, onRemove, onAdd, onMove, onReorder, onRegenDay, onReplace, onRemoveDay, busyDay = 0, busyActivity = '', byIndex = {}, locked = 0, hideCosts = false, details = true }) {
  const days = Array.from({ length: itinerary.days }, (_, i) => i + 1);
  const [dragId, setDragId] = useState(null);
  const [detailId, setDetailId] = useState(null); // the stop whose details panel is open (by id, so edits and reordering do not point it at another stop)
  const cur = itinerary.currency;
  const acts = itinerary.activities;
  const detailIdx = detailId == null ? -1 : acts.findIndex((a, i) => (a.id || i) === detailId);
  const detailPrev = detailIdx > 0 ? acts.slice(0, detailIdx).reverse().find((a) => a.day === acts[detailIdx].day && a.lat != null && a.lng != null) : null;
  return (
    <div className="timeline">
      {days.map((day) => {
        const items = acts.map((a, index) => ({ a, index })).filter((x) => x.a.day === day);
        const total = items.reduce((s, x) => s + (x.a.cost || 0), 0);
        return (
          <section key={day} className={`tl-day ${activeDay === day ? 'is-active' : ''}`} aria-labelledby={`day-${day}`}>
            <header className="tl-head">
              <h3 id={`day-${day}`}><button type="button" className="tl-daybtn" onClick={() => onDayChange?.(activeDay === day ? 0 : day)} aria-pressed={activeDay === day}>Day {day}</button></h3>
              {!hideCosts && <span className="tl-total">{money(total, cur)}</span>}
              {editable && (
                <div className="tl-tools">
                  <button type="button" className="btn btn-sm btn-quiet" onClick={() => onAdd?.(day)}><Plus size={14} aria-hidden="true" /> Add stop</button>
                  {onRegenDay && <button type="button" className="btn btn-sm btn-quiet" disabled={busyDay === day} onClick={() => onRegenDay(day)}><RefreshCw size={14} className={busyDay === day ? 'spin' : ''} aria-hidden="true" /> {busyDay === day ? 'Redoing…' : 'Redo this day with AI'}</button>}
                  {onRemoveDay && itinerary.days > 1 && <button type="button" className="btn btn-sm btn-quiet" onClick={() => onRemoveDay(day)}><X size={14} aria-hidden="true" /> Remove day</button>}
                </div>
              )}
            </header>
            {items.length === 0 ? <p className="muted tl-empty">Nothing planned for this day yet.{editable ? ' Add a stop to start.' : ''}</p> : (
              <ol className="tl-list">
                {items.map(({ a, index }, k) => (
                  <Row key={a.id || index} a={a} n={k + 1} currency={cur} editable={editable} selected={selected === index} issues={byIndex[index]}
                    first={k === 0} last={k === items.length - 1}
                    onSelect={() => onSelect?.(selected === index ? -1 : index)} onOpen={details ? () => setDetailId(a.id || index) : null} onPatch={(p) => onPatch?.(index, p)} onRemove={() => onRemove?.(index)} onMove={(d) => onMove?.(index, d)}
                    onReplace={onReplace ? () => onReplace(index) : null} replacing={busyActivity === a.id}
                    drag={editable && onReorder ? {
                      draggable: true,
                      onDragStart: (e) => { setDragId(index); e.dataTransfer.effectAllowed = 'move'; },
                      onDragOver: (e) => { if (dragId != null) e.preventDefault(); },
                      onDrop: (e) => { e.preventDefault(); if (dragId != null) onReorder(dragId, index); setDragId(null); },
                      onDragEnd: () => setDragId(null),
                    } : {}} />
                ))}
              </ol>
            )}
          </section>
        );
      })}
      {detailIdx >= 0 && <PlaceDetails stop={acts[detailIdx]} prev={detailPrev} currency={cur} onClose={() => setDetailId(null)} />}
    </div>
  );
}
