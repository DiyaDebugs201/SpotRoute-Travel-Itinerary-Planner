// Planned vs actual budget. Pure functions, so they are easy to test.
// Planned = sum of activity costs (whole currency units). Actual = recorded expenses (decimal units).
export const BUDGET_CATEGORIES = ['accommodation', 'food', 'transport', 'sightseeing', 'adventure', 'shopping', 'other'];

// Activity categories (what a stop is) map onto budget categories (what money was spent on).
export const budgetCategoryOf = (activityCategory) => ({
  stay: 'accommodation', food: 'food', transport: 'transport', shopping: 'shopping', adventure: 'adventure',
  sightseeing: 'sightseeing', culture: 'sightseeing', nature: 'sightseeing', relaxation: 'other',
}[activityCategory] || 'other');

const r2 = (n) => Math.round(n * 100) / 100;
export const toMinor = (amount) => Math.round(Number(amount) * 100);
export const fromMinor = (m) => m / 100;

// Accepts a user-supplied amount; returns { value } or { error }. At most 2 decimals, > 0, < 100 million.
export const parseAmount = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return { error: 'Enter an amount.' };
  const n = Number(v);
  if (!Number.isFinite(n)) return { error: 'The amount must be a number.' };
  if (n <= 0) return { error: 'The amount must be greater than zero.' };
  if (n >= 100_000_000) return { error: 'That amount is too large.' };
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return { error: 'Use at most two decimal places.' };
  return { value: r2(n) };
};

export function summarize(itinerary, expenses) {
  const planned = { total: 0, byCategory: {}, byDay: {} };
  const actual = { total: 0, byCategory: {}, byDay: {}, count: expenses.length };
  for (const c of BUDGET_CATEGORIES) { planned.byCategory[c] = 0; actual.byCategory[c] = 0; }
  for (const a of itinerary.activities || []) {
    const cost = Number(a.cost) || 0;
    planned.total += cost;
    planned.byCategory[budgetCategoryOf(a.category)] += cost;
    planned.byDay[a.day] = (planned.byDay[a.day] || 0) + cost;
  }
  let actualMinor = 0;
  const catMinor = Object.fromEntries(BUDGET_CATEGORIES.map((c) => [c, 0]));
  const dayMinor = {};
  for (const e of expenses) {
    actualMinor += e.amountMinor;
    catMinor[e.category] = (catMinor[e.category] || 0) + e.amountMinor;
    if (e.day) dayMinor[e.day] = (dayMinor[e.day] || 0) + e.amountMinor;
  }
  actual.total = fromMinor(actualMinor);
  for (const c of BUDGET_CATEGORIES) actual.byCategory[c] = fromMinor(catMinor[c]);
  for (const [d, m] of Object.entries(dayMinor)) actual.byDay[d] = fromMinor(m);
  const categories = BUDGET_CATEGORIES.map((key) => {
    const p = planned.byCategory[key], a = actual.byCategory[key];
    return { key, planned: p, actual: a, difference: r2(a - p), over: a > p, unplanned: p === 0 && a > 0 };
  });
  const limit = Number(itinerary.budgetLimit) || 0;
  return {
    currency: itinerary.currency || 'INR',
    planned, actual,
    difference: r2(actual.total - planned.total), // positive = spent more than planned
    overBudget: actual.count > 0 && actual.total > planned.total,
    limit: limit || null,
    plannedVsLimit: limit ? r2(limit - planned.total) : null, // positive = room left in the available budget
    actualVsLimit: limit ? r2(limit - actual.total) : null,
    categories,
  };
}
