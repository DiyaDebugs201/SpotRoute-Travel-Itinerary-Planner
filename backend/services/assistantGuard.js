// Server-side rules for what the assistant may propose. The language model is NOT trusted to produce a valid schedule:
// every proposed change passes through these checks before the traveller ever sees it, and the traveller still has to press Apply.
//   1. Scope     : "plan day 2" may only touch day 2. Changes to other days are dropped (and the reply says so).
//   2. Day       : an added stop must name a real day. A missing or invalid day is never silently turned into day 1.
//   3. Meals     : breakfast, lunch and dinner are kept inside usual time windows.
//   4. Conflicts : a change that would create a new overlap or an impossible time is dropped.
//   5. Bulk removal without a clear scope is not proposed at all; the assistant asks which days first.
import { analyseSchedule, fmtTime, toMin } from './schedule.js';

export const MAX_CHANGES = 40;
export const MAX_BULK_REMOVE = 100;

const NUM = '(?:\\d{1,2})';
// Days named in a message: "day 2", "days 1, 2 and 3", "day 1-3", "day 1 and day 3". Returns { days: [..], all: boolean }.
export function parseScope(message, totalDays) {
  const text = String(message || '');
  const days = new Set();
  const re = new RegExp(`\\bdays?\\s*(${NUM})(?:\\s*(?:-|–|to|through)\\s*(${NUM}))?((?:\\s*(?:,|and|&)\\s*(?:days?\\s*)?${NUM})*)`, 'gi');
  for (const m of text.matchAll(re)) {
    const a = Number(m[1]);
    if (m[2]) { for (let d = a; d <= Number(m[2]) && d <= 31; d++) days.add(d); } else days.add(a);
    for (const t of (m[3] || '').matchAll(/\d{1,2}/g)) days.add(Number(t[0]));
  }
  // "everything" alone is NOT a scope (it is exactly the ambiguous case we ask about); only explicit phrases like "every day" or "the whole trip" are.
  const all = /\b(all|every|each|whole|entire)\s+(the\s+)?(days?|trip|itinerary|plan)\b/i.test(text);
  return { days: [...days].filter((d) => d >= 1 && d <= totalDays).sort((x, y) => x - y), all };
}

export const wantsBulkRemove = (message) => /\b(remove|delete|clear|wipe|empty|erase|cancel)\b/i.test(message) && /\b(everything|all|whole|entire|every)\b/i.test(message);

// The days a change touches: the day of an existing stop (remove, update) and the day it is moved to or added on.
const touchedDays = (c, itinerary) => {
  const out = [];
  if (c.index != null && itinerary.activities[c.index]) out.push(itinerary.activities[c.index].day);
  if (c.activity?.day != null) out.push(c.activity.day);
  return out;
};

export function applyScope(changes, itinerary, scope) {
  if (!scope.days.length) return { changes, dropped: 0 };
  const allowed = new Set(scope.days);
  const kept = changes.filter((c) => touchedDays(c, itinerary).every((d) => allowed.has(d)));
  return { changes: kept, dropped: changes.length - kept.length };
}

// ---- meals ---------------------------------------------------------------------------------------
const MEALS = [
  { name: 'breakfast', re: /\bbreakfast\b/i, from: 7 * 60, to: 10 * 60 + 30, dflt: '08:30' },
  { name: 'lunch', re: /\blunch\b/i, from: 12 * 60, to: 15 * 60, dflt: '13:00' },
  { name: 'dinner', re: /\b(dinner|supper)\b/i, from: 18 * 60 + 30, to: 22 * 60, dflt: '19:30' },
];
export function fitMeal(a) {
  const meal = MEALS.find((m) => m.re.test(a.activity || ''));
  if (!meal) return { activity: a, moved: null };
  const t = toMin(a.time);
  let next = a;
  let moved = null;
  if (t == null || t < meal.from || t > meal.to) { next = { ...a, time: meal.dflt }; moved = `${meal.name} set to ${meal.dflt}`; }
  const s = toMin(next.time);
  const e = toMin(next.endTime);
  if (e == null || e <= s) next = { ...next, endTime: fmtTime(Math.min(23 * 60 + 59, s + (meal.name === 'breakfast' ? 45 : 60))) };
  if (next.category !== 'food') next = { ...next, category: 'food' };
  return { activity: next, moved };
}

// ---- conflicts -----------------------------------------------------------------------------------
// The list as it would look after the given changes (removals and updates use the indexes the assistant was shown).
export function simulate(itinerary, changes) {
  const removed = new Set(changes.filter((c) => c.op === 'remove').map((c) => c.index));
  const list = itinerary.activities.map((a, i) => ({ ...a, __i: i }));
  for (const c of changes) if (c.op === 'update' && list[c.index]) list[c.index] = { ...list[c.index], ...c.activity };
  const out = list.filter((a) => !removed.has(a.__i));
  for (const c of changes) if (c.op === 'add') out.push({ ...c.activity });
  return out;
}
const errorCount = (list) => analyseSchedule(list).issues.filter((i) => i.severity === 'error').length;

// Other start times inside a meal's usual window, nearest to the wanted time first, keeping the same length.
const mealSlots = (a) => {
  const meal = MEALS.find((m) => m.re.test(a.activity || ''));
  if (!meal) return [];
  const want = toMin(a.time) ?? toMin(meal.dflt);
  const len = Math.max(30, (toMin(a.endTime) ?? 0) - (toMin(a.time) ?? 0)) || 60;
  const starts = [];
  for (let t = meal.from; t <= meal.to; t += 15) starts.push(t);
  return starts.sort((x, y) => Math.abs(x - want) - Math.abs(y - want)).map((t) => ({ time: fmtTime(t), endTime: fmtTime(Math.min(23 * 60 + 59, t + len)) }));
};

// Keeps each change that does not make the schedule worse. A meal that would collide is first tried at other times in its window
// (dinner at 19:30 collides with a 20:00 "stay" stop, so it goes to 19:00); anything else that collides is dropped.
export function dropConflicts(changes, itinerary) {
  const accepted = [];
  let rejected = 0;
  const moves = [];
  const fits = (list, c) => errorCount(simulate(itinerary, [...list, c])) <= errorCount(simulate(itinerary, list));
  for (const c of changes) {
    if (fits(accepted, c)) { accepted.push(c); continue; }
    const slot = c.op === 'add' || c.op === 'update' ? mealSlots(c.activity).map((sl) => ({ ...c, activity: { ...c.activity, ...sl } })).find((t) => fits(accepted, t)) : null;
    if (slot) { accepted.push(slot); moves.push(`${slot.activity.activity} is now ${slot.activity.time}-${slot.activity.endTime} (day ${slot.activity.day})`); } else rejected += 1;
  }
  return { changes: accepted, rejected, moves };
}

// One entry per stop to remove, for the days in scope.
export function bulkRemoveChanges(itinerary, days, reason) {
  const set = new Set(days);
  return itinerary.activities.map((a, index) => ({ a, index })).filter(({ a }) => set.has(a.day)).slice(0, MAX_BULK_REMOVE).map(({ index }) => ({ op: 'remove', index, reason }));
}
