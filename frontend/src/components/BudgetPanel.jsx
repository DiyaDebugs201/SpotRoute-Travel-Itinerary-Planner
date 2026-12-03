// Planned budget (from the stops' costs) next to actual expenses the owner records. Planned figures are never overwritten.
// All sums come from the server's /budget endpoint, so the numbers here are the same ones the tests check.
import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Pencil, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { BUDGET_COLORS, BUDGET_LABELS, money } from '../lib/util.js';

const today = () => new Date().toISOString().slice(0, 10);
const BLANK = { amount: '', category: 'food', date: today(), description: '', day: '', activityId: '' };

function Pair({ planned, actual, color, currency, label, over, unplanned }) {
  const max = Math.max(planned, actual, 1);
  return (
    <li className="pair">
      <div className="pair-top"><span><i style={{ background: color }} />{label}</span><span className={over ? 'over' : ''}>{money(actual, currency)} <span className="muted">of {money(planned, currency)}</span>{over && <b className="flag"> over</b>}{unplanned && <b className="flag"> unplanned</b>}</span></div>
      <div className="pair-bars" aria-hidden="true"><span className="bar-plan" style={{ width: `${(planned / max) * 100}%`, background: color }} /><span className={`bar-act ${over ? 'is-over' : ''}`} style={{ width: `${(actual / max) * 100}%` }} /></div>
    </li>
  );
}

export default function BudgetPanel({ itinerary, onLimit }) {
  const toast = useToast();
  const [sum, setSum] = useState(null);
  const [rows, setRows] = useState(null);
  const [f, setF] = useState(BLANK);
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = itinerary.currency;

  const load = useCallback(async () => {
    try {
      const [s, r] = await Promise.all([api(`/itineraries/${itinerary.id}/budget`), api(`/itineraries/${itinerary.id}/expenses`)]);
      setSum(s); setRows(r);
    } catch (e) { setErr(e.message); setRows([]); }
  }, [itinerary.id]);
  useEffect(() => { load(); }, [load, itinerary.updatedAt]);

  async function submit(e) {
    e.preventDefault(); setErr('');
    const amount = Number(f.amount);
    if (!f.amount || !Number.isFinite(amount) || amount <= 0) { setErr('Enter an amount greater than zero.'); return; }
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) { setErr('Use at most two decimal places.'); return; }
    setBusy(true);
    try {
      const body = { amount, category: f.category, date: f.date, description: f.description, day: f.day ? Number(f.day) : null, activityId: f.activityId || null };
      if (editing) await api(`/itineraries/${itinerary.id}/expenses/${editing}`, { method: 'PUT', body }); else await api(`/itineraries/${itinerary.id}/expenses`, { method: 'POST', body });
      setF(BLANK); setEditing(null); await load(); toast(editing ? 'Expense updated.' : 'Expense added.');
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  }
  const edit = (x) => { setEditing(x.id); setF({ amount: String(x.amount), category: x.category, date: String(x.date).slice(0, 10), description: x.description || '', day: x.day || '', activityId: x.activityId || '' }); };
  const del = async (x) => { if (!window.confirm('Delete this expense?')) return; try { await api(`/itineraries/${itinerary.id}/expenses/${x.id}`, { method: 'DELETE' }); await load(); toast('Expense deleted.'); } catch (e) { toast(e.message, 'warn'); } };

  const days = Array.from({ length: itinerary.days }, (_, i) => i + 1);
  return (
    <section className="budget-panel" aria-label="Budget and expenses">
      <h2 className="h-small">Budget: planned vs actual</h2>
      {!sum ? <p className="muted">Loading budget…</p> : (
        <>
          <dl className="stat-row stat-sm">
            <div><dt>Planned</dt><dd>{money(sum.planned.total, cur)}</dd></div>
            <div><dt>Actually spent</dt><dd className={sum.overBudget ? 'over' : ''}>{money(sum.actual.total, cur)}</dd></div>
            <div><dt>{sum.actual.count ? (sum.difference > 0 ? 'Over plan by' : 'Under plan by') : 'Difference'}</dt><dd>{sum.actual.count ? money(Math.abs(sum.difference), cur) : '–'}</dd></div>
            {sum.limit && <div><dt>Available budget</dt><dd>{money(sum.limit, cur)}</dd></div>}
          </dl>
          {sum.limit && sum.plannedVsLimit < 0 && <p className="issue issue-warning"><AlertTriangle size={13} aria-hidden="true" /> The plan costs {money(-sum.plannedVsLimit, cur)} more than your available budget.</p>}
          {sum.limit && sum.actualVsLimit < 0 && <p className="issue issue-error"><AlertTriangle size={13} aria-hidden="true" /> Actual spending is {money(-sum.actualVsLimit, cur)} over your available budget.</p>}
          <ul className="pairs">{sum.categories.filter((c) => c.planned > 0 || c.actual > 0).map((c) => <Pair key={c.key} planned={c.planned} actual={c.actual} color={BUDGET_COLORS[c.key]} label={BUDGET_LABELS[c.key]} currency={cur} over={c.over} unplanned={c.unplanned} />)}</ul>
          {sum.categories.every((c) => !c.planned && !c.actual) && <p className="muted">Add costs to stops or record expenses to see the breakdown.</p>}
          <h3 className="h-small">By day</h3>
          <table className="daytab"><thead><tr><th>Day</th><th>Planned</th><th>Actual</th></tr></thead><tbody>
            {days.map((d) => <tr key={d}><th scope="row">Day {d}</th><td>{money(sum.planned.byDay[d] || 0, cur)}</td><td>{sum.actual.byDay[d] != null ? money(sum.actual.byDay[d], cur) : <span className="muted">–</span>}</td></tr>)}
          </tbody></table>
          <p className="muted small">Expenses without a day are counted in the totals but not in this table.</p>
        </>
      )}

      <h3 className="h-small">Record an expense</h3>
      <form className="expense-form" onSubmit={submit}>
        <div className="field"><label htmlFor="ex-a">Amount ({cur})</label><input id="ex-a" className="input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></div>
        <div className="field"><label htmlFor="ex-c">Category</label><select id="ex-c" className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(BUDGET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="ex-d">Date</label><input id="ex-d" className="input" type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></div>
        <div className="field"><label htmlFor="ex-y">Day <span className="muted">(optional)</span></label><select id="ex-y" className="input" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}><option value="">None</option>{days.map((d) => <option key={d} value={d}>Day {d}</option>)}</select></div>
        <div className="field"><label htmlFor="ex-s">Stop <span className="muted">(optional)</span></label><select id="ex-s" className="input" value={f.activityId} onChange={(e) => setF({ ...f, activityId: e.target.value })}><option value="">None</option>{itinerary.activities.filter((a) => !f.day || a.day === Number(f.day)).map((a) => <option key={a.id} value={a.id}>{a.activity}</option>)}</select></div>
        <div className="field ex-wide"><label htmlFor="ex-n">Description</label><input id="ex-n" className="input" maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="ex-act"><button className="btn" type="submit" disabled={busy}><Plus size={14} aria-hidden="true" /> {editing ? 'Update expense' : 'Add expense'}</button>{editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(null); setF(BLANK); setErr(''); }}>Cancel</button>}</div>
      </form>
      {err && <p className="form-error" role="alert">{err}</p>}
      {rows === null ? null : rows.length === 0 ? <p className="muted">No expenses recorded yet.</p> : (
        <ul className="expenses">
          {rows.map((x) => (
            <li key={x.id}><span className="ex-amt">{money(x.amount, cur)}</span><span>{BUDGET_LABELS[x.category]}{x.description ? `: ${x.description}` : ''}<small className="muted"> {String(x.date).slice(0, 10)}{x.day ? ` · day ${x.day}` : ''}</small></span>
              <span><button type="button" className="icon-btn" aria-label="Edit expense" onClick={() => edit(x)}><Pencil size={14} /></button><button type="button" className="icon-btn" aria-label="Delete expense" onClick={() => del(x)}><Trash2 size={14} /></button></span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
