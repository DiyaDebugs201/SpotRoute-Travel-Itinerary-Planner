import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { AnimatedNumber, BudgetBars, Empty, ItineraryRow } from '../components/bits.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { STATUS, money, timeAgo, toneFor, useDestinations } from '../lib/util.js';

const VERB = { created: 'You planned', updated: 'You edited', reviewed: 'You reviewed', 'reviewed-yours': 'New review on' };

export default function Dashboard() {
  const { user } = useAuth();
  const { list } = useDestinations();
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [mine, setMine] = useState(null);
  const [saved, setSaved] = useState(null);
  const [tab, setTab] = useState('upcoming');

  const load = useCallback(() => {
    api('/users/me/stats').then(setStats).catch((e) => toast(e.message, 'warn'));
    api('/itineraries/mine').then(setMine).catch(() => setMine([]));
    api('/itineraries/saved').then(setSaved).catch(() => setSaved([]));
  }, [toast]);
  useEffect(load, [load]);

  const tone = (it) => toneFor(list, it.destinationSlug || it.destination);
  const byStatus = (st) => (mine ? mine.filter((t) => (t.status || 'upcoming') === st) : null);
  const shown = tab === 'saved' ? saved : tab === 'all' ? mine : byStatus(tab);
  const tabs = [['in_progress', 'In progress', byStatus('in_progress')], ['upcoming', 'Upcoming', byStatus('upcoming')], ['completed', 'Completed', byStatus('completed')], ['saved', 'Saved', saved], ['all', 'All', mine]];

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <div><h1 className="h-page">Your trips</h1><p className="lede">Welcome back, {user.name.split(' ')[0]}.</p></div>
        <Link className="btn btn-go" to="/plan"><Plus size={16} aria-hidden="true" /> New trip</Link>
      </header>

      {stats && (
        <section className="dash-stats" aria-label="Travel statistics">
          <dl className="stat-row">
            <div><dt>All trips</dt><dd><AnimatedNumber value={stats.trips} /></dd></div>
            <div><dt>Saved trips</dt><dd><AnimatedNumber value={stats.saved || 0} /></dd></div>
            <div><dt>In progress</dt><dd><AnimatedNumber value={stats.statusCounts?.in_progress || 0} /></dd></div>
            <div><dt>Completed</dt><dd><AnimatedNumber value={stats.statusCounts?.completed || 0} /></dd></div>
            <div><dt>Planned budget <span className="stat-sub">all your trips, from stop costs</span></dt><dd><AnimatedNumber value={stats.plannedBudget} format={(v) => money(v)} /></dd></div>
            <div><dt>Actually spent <span className="stat-sub">only expenses you recorded</span></dt><dd>{stats.tripsWithActuals ? <><AnimatedNumber value={stats.actualSpent} format={(v) => money(v)} /><span className="stat-sub">{stats.tripsWithActuals} {stats.tripsWithActuals === 1 ? 'trip' : 'trips'} with expenses; planned {money(stats.plannedForTripsWithActuals)}</span></> : <span className="muted">No expenses yet</span>}</dd></div>
          </dl>
          <div className="dash-split">
            <div><h2 className="h-small">Where your budget goes</h2><BudgetBars byCategory={stats.byCategory} /></div>
            <div>
              <h2 className="h-small">Recent activity</h2>
              {stats.activity.length === 0 ? <p className="muted">Nothing yet.</p> : (
                <ul className="activity">{stats.activity.map((a, i) => <li key={i}><span>{VERB[a.type]} {a.id ? <Link className="link" to={`/itineraries/${a.id}`}>{a.title}</Link> : a.title}</span><span className="muted">{timeAgo(a.at)}</span></li>)}</ul>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="band" aria-label="Itineraries">
        <div className="tabs" role="tablist">
          {tabs.map(([k, label, list2]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label} {list2 ? `(${list2.length})` : ''}</button>)}
        </div>
        {shown === null ? <p className="muted">Loading…</p> : shown.length === 0 ? (
          <Empty title={tab === 'saved' ? 'Nothing saved yet' : `No ${STATUS[tab]?.toLowerCase() || ''} trips`.replace('  ', ' ')} action={<Link className="btn" to={tab === 'saved' ? '/community' : '/plan'}>{tab === 'saved' ? 'Browse community plans' : 'Plan a trip'}</Link>}>
            {tab === 'saved' ? 'Bookmark itineraries you want to come back to.' : 'Trips you set to this status appear here. Status is chosen by you on the trip page.'}
          </Empty>
        ) : <div className="irows">{shown.map((it) => <div key={it.id}><ItineraryRow it={it} tone={tone(it)} />{it.actualTotal != null && <p className="muted small pva">Planned {money(it.estimatedBudget, it.currency)} · actually spent {money(it.actualTotal, it.currency)}{it.actualTotal > it.estimatedBudget ? ' (over plan)' : ''}</p>}</div>)}</div>}
      </section>
    </div>
  );
}
