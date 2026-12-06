// The itinerary currently being worked on (generated, opened for editing, or modified by the assistant).
// It lives in sessionStorage so a refresh does not lose a freshly generated plan.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const KEY = 'roamio.draft';
const DraftContext = createContext(null);

const read = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; }
};

export function DraftProvider({ children }) {
  const [draft, setDraftState] = useState(read);
  const [dirty, setDirty] = useState(false);

  const setDraft = useCallback((next, { fresh = false } = {}) => {
    setDraftState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      try { value ? sessionStorage.setItem(KEY, JSON.stringify(value)) : sessionStorage.removeItem(KEY); } catch { /* storage full or blocked */ }
      return value;
    });
    setDirty(!fresh);
  }, []);

  const markSaved = useCallback(() => setDirty(false), []);
  const value = useMemo(() => ({ draft, setDraft, dirty, markSaved }), [draft, setDraft, dirty, markSaved]);
  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export const useDraft = () => useContext(DraftContext);

// Pure helpers that edit a draft's activities. Order in the array is the order the traveller chose; nothing re-sorts it silently.
export const newId = () => Math.random().toString(36).slice(2, 12);
export const blankActivity = (day, over = {}) => ({ id: newId(), day, time: '', endTime: '', activity: '', location: '', lat: null, lng: null, cost: 0, category: 'sightseeing', notes: '', ...over });
export const patchActivity = (it, index, patch) => ({ ...it, activities: it.activities.map((a, i) => (i === index ? { ...a, ...patch } : a)) });
export const removeActivity = (it, index) => ({ ...it, activities: it.activities.filter((_, i) => i !== index) });
export const addActivity = (it, activity) => {
  const a = { ...blankActivity(activity.day), ...activity };
  // keep day groups together: insert after the last stop of that day
  let at = -1;
  it.activities.forEach((x, i) => { if (x.day <= a.day) at = i; });
  const list = [...it.activities];
  list.splice(at + 1, 0, a);
  return { ...it, activities: list };
};
// Move one stop within its day (dir -1 up, +1 down) or to a given position among that day's stops.
export const moveActivity = (it, index, dir) => {
  const day = it.activities[index].day;
  const idx = it.activities.map((a, i) => (a.day === day ? i : -1)).filter((i) => i >= 0);
  const pos = idx.indexOf(index), to = pos + dir;
  if (to < 0 || to >= idx.length) return it;
  const list = [...it.activities];
  [list[idx[pos]], list[idx[to]]] = [list[idx[to]], list[idx[pos]]];
  return { ...it, activities: list };
};
export const reorderTo = (it, from, toIndex) => {
  if (from === toIndex) return it;
  const list = [...it.activities];
  const [m] = list.splice(from, 1);
  m.day = it.activities[toIndex].day;
  list.splice(from < toIndex ? toIndex : toIndex, 0, m);
  return { ...it, activities: stableByDay(list) };
};
export const stableByDay = (list) => list.map((a, i) => [a, i]).sort((x, y) => x[0].day - y[0].day || x[1] - y[1]).map((x) => x[0]);
export const replaceDay = (it, day, list) => ({ ...it, activities: stableByDay([...it.activities.filter((a) => a.day !== day), ...list.map((a) => ({ ...blankActivity(day), ...a, day }))]) });
export const sortByTimeInDay = (it, day) => ({ ...it, activities: stableByDay([...it.activities.filter((a) => a.day !== day), ...it.activities.filter((a) => a.day === day).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))]) });
export const addDay = (it) => ({ ...it, days: Math.min(14, it.days + 1) });
export const removeDay = (it, day) => ({ ...it, days: Math.max(1, it.days - 1), activities: it.activities.filter((a) => a.day !== day).map((a) => (a.day > day ? { ...a, day: a.day - 1 } : a)) });
export const totalCost = (it) => it.activities.reduce((s, a) => s + (Number(a.cost) || 0), 0);
export const blankItinerary = (over = {}) => ({ title: '', description: '', destination: '', days: 1, travellers: 2, currency: 'INR', activities: [], tips: [], shared: false, creationMethod: 'manual', aiAssisted: false, budgetLimit: 0, ...over });

export const applyChanges = (it, changes) => {
  // Removals and updates refer to indexes in the list as the assistant saw it, so apply them first.
  let next = { ...it, activities: [...it.activities] };
  const touched = new Set(); // only these days are re-ordered by clock time; every other day is left exactly as it was
  const removals = changes.filter((c) => c.op === 'remove').map((c) => c.index);
  changes.filter((c) => c.op === 'update').forEach((c) => {
    touched.add(next.activities[c.index]?.day); touched.add(c.activity.day);
    next.activities[c.index] = { ...next.activities[c.index], ...c.activity, id: next.activities[c.index]?.id || newId() };
  });
  next.activities = next.activities.filter((_, i) => !removals.includes(i));
  changes.filter((c) => c.op === 'add').forEach((c) => { touched.add(c.activity.day); next.activities.push({ ...blankActivity(c.activity.day), ...c.activity }); });
  next.activities = stableByDay(next.activities);
  // A stop added at 13:00 belongs between the 10:00 and 18:00 stops, not after them: the timeline follows the clock.
  touched.forEach((d) => { if (d) next = sortByTimeInDay(next, d); });
  next.estimatedBudget = totalCost(next);
  next.aiAssisted = true;
  return next;
};
