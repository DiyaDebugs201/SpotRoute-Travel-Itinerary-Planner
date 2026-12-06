// Schedule checking for one itinerary. Pure functions with no imports, so the browser and the backend tests use the same code.
// Three levels, so a user can tell a certain problem from a possible one:
//   error   definite overlap, or an end time that is not after the start time
//   warning not enough time to travel between two stops, based on a REAL route duration
//   info    softer notes: travel time only estimated from a straight line, stops without a time, stops out of order
// Nothing here changes the itinerary. The app shows the issues and offers (never forces) a fix.

export const toMin = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};
export const fmtTime = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
// A stop with no name must never print as empty quotes. Names are shown plainly; minutes are always spelled out.
const nm = (a) => String(a.activity || '').trim() || 'An untitled stop';
const mins = (n) => `${n} minute${n === 1 ? '' : 's'}`;
const span = (a) => `${a.time}${a.endTime ? `–${a.endTime}` : ''}`;

const rad = (d) => (d * Math.PI) / 180;
const km = (a, b) => {
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const hasPos = (a) => a.lat != null && a.lng != null;
// Straight-line estimate: distance x 1.3 (roads wind), at a typical speed for the mode. Always labelled an estimate.
const SPEED = { walking: 4.5, cycling: 14, driving: 30 };
export const estimateSeconds = (a, b, mode = 'walking') => Math.round(((km(a, b) * 1.3) / SPEED[mode]) * 3600);

/**
 * @param activities  the itinerary's activities (array order is kept; each gets its array index)
 * @param opts.travel optional real route durations: { 'i->j': { durationS } } keyed by activity array indexes
 * @param opts.mode   travel mode used for estimates when no route is known
 */
export function analyseSchedule(activities, { travel = {}, mode = 'walking' } = {}) {
  const issues = [];
  const add = (i) => issues.push(i);
  const byDay = new Map();
  activities.forEach((a, index) => {
    if (!byDay.has(a.day)) byDay.set(a.day, []);
    byDay.get(a.day).push({ ...a, index, s: toMin(a.time), e: toMin(a.endTime) });
  });

  for (const [day, list] of byDay) {
    // 1. Invalid times
    for (const a of list) {
      if (a.endTime && a.s == null) add({ type: 'invalid_time', severity: 'error', day, indexes: [a.index], message: `${nm(a)} has an end time but no start time.` });
      else if (a.e != null && a.s != null && a.e <= a.s) add({ type: 'invalid_time', severity: 'error', day, indexes: [a.index], message: `${nm(a)} ends (${a.endTime}) at or before it starts (${a.time}).` });
    }
    const timed = list.filter((a) => a.s != null && !(a.e != null && a.e <= a.s));

    // 2. Overlaps (every pair, not just neighbours)
    for (let x = 0; x < timed.length; x++) {
      for (let y = x + 1; y < timed.length; y++) {
        const A = timed[x], B = timed[y];
        const [first, second] = A.s <= B.s ? [A, B] : [B, A];
        if (first.e != null) {
          if (second.s < first.e) {
            const end = second.e != null ? Math.min(first.e, second.e) : first.e;
            const minutes = second.e != null ? end - second.s : null; // if the second stop has no end time, the overlap length is unknown
            add({ type: 'overlap', severity: 'error', day, indexes: [first.index, second.index], minutes,
              message: minutes != null ? `${nm(first)} (${span(first)}) overlaps with ${nm(second)} (${span(second)}) by ${mins(minutes)}.` : `${nm(second)} (${span(second)}) starts before ${nm(first)} (${span(first)}) ends.` });
          }
        } else if (first.s === second.s && first.index !== second.index) {
          add({ type: 'overlap', severity: 'error', day, indexes: [first.index, second.index], minutes: null, message: `${nm(first)} and ${nm(second)} both start at ${first.time}.` });
        }
      }
    }

    // 3. Travel feasibility between stops that follow each other in time
    const ordered = [...timed].sort((a, b) => a.s - b.s || a.index - b.index);
    for (let k = 0; k < ordered.length - 1; k++) {
      const A = ordered[k], B = ordered[k + 1];
      if (A.e == null || B.s < A.e) continue; // overlaps are reported above; no end time means we cannot measure the gap
      if (!hasPos(A) || !hasPos(B)) continue;
      const gap = B.s - A.e;
      const real = travel[`${A.index}->${B.index}`];
      const seconds = real?.durationS ?? estimateSeconds(A, B, mode);
      const need = Math.ceil(seconds / 60);
      if (need > gap) {
        const basis = real ? 'route' : 'estimate';
        add({ type: 'travel', severity: real ? 'warning' : 'info', basis, day, indexes: [A.index, B.index], minutes: need - gap,
          message: `${nm(A)} ends at ${A.endTime} and ${nm(B)} starts at ${B.time}: there are ${mins(gap)} between them, but the ${basis === 'route' ? `${mode} route takes about ${mins(need)}` : `straight-line estimate is about ${mins(need)} (not a real route)`}.` });
      }
    }

    // 4. Softer notes
    const untimed = list.filter((a) => a.s == null);
    if (list.length >= 2 && untimed.length) add({ type: 'missing_time', severity: 'info', day, indexes: untimed.map((a) => a.index), message: `${untimed.length} stop${untimed.length > 1 ? 's' : ''} on day ${day} ${untimed.length > 1 ? 'have' : 'has'} no start time, so conflicts cannot be checked for ${untimed.length > 1 ? 'them' : 'it'}.` });
    const sortedTimes = timed.map((a) => a.s);
    if (sortedTimes.some((v, i) => i > 0 && v < sortedTimes[i - 1])) add({ type: 'order', severity: 'info', day, indexes: timed.map((a) => a.index), message: `Stops on day ${day} are not listed in time order.` });
  }

  const byIndex = {};
  issues.forEach((iss, n) => { iss.id = `i${n}`; iss.indexes.forEach((i) => { (byIndex[i] ||= []).push(iss); }); });
  const count = (sev) => issues.filter((i) => i.severity === sev).length;
  return { issues, byIndex, counts: { error: count('error'), warning: count('warning'), info: count('info') } };
}
