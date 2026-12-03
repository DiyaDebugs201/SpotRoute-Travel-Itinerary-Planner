import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, parseAmount, toMinor, budgetCategoryOf, BUDGET_CATEGORIES } from '../services/budget.js';

const it = { currency: 'INR', budgetLimit: 20000, activities: [
  { day: 1, category: 'stay', cost: 5000 }, { day: 1, category: 'food', cost: 800 }, { day: 2, category: 'culture', cost: 400 },
  { day: 2, category: 'nature', cost: 100 }, { day: 2, category: 'relaxation', cost: 300 }, { day: 2, category: 'transport', cost: 600 },
] };

test('planned totals by category and day; relaxation falls under other', () => {
  const s = summarize(it, []);
  assert.equal(s.planned.total, 7200);
  assert.equal(s.planned.byCategory.accommodation, 5000);
  assert.equal(s.planned.byCategory.sightseeing, 500);
  assert.equal(s.planned.byCategory.other, 300);
  assert.deepEqual(s.planned.byDay, { 1: 5800, 2: 1400 });
  assert.equal(s.plannedVsLimit, 12800);
  assert.equal(s.overBudget, false);
  assert.equal(Object.keys(s.planned.byCategory).length, BUDGET_CATEGORIES.length);
});

test('actual vs planned, over-budget flags, unplanned categories; planned is untouched', () => {
  const ex = [{ amountMinor: toMinor(5200.5), category: 'accommodation', day: 1 }, { amountMinor: toMinor(150), category: 'shopping', day: null }];
  const before = JSON.stringify(it);
  const s = summarize(it, ex);
  assert.equal(s.actual.total, 5350.5);
  assert.equal(s.difference, 5350.5 - 7200);
  assert.equal(s.overBudget, false);
  const acc = s.categories.find((c) => c.key === 'accommodation');
  assert.equal(acc.over, true); assert.equal(acc.difference, 200.5);
  assert.equal(s.categories.find((c) => c.key === 'shopping').unplanned, true);
  assert.equal(JSON.stringify(it), before);
  assert.equal(summarize(it, [{ amountMinor: toMinor(9000), category: 'food' }]).overBudget, true);
});

test('money arithmetic does not drift (0.1 + 0.2)', () => {
  const s = summarize(it, [{ amountMinor: toMinor(0.1), category: 'food' }, { amountMinor: toMinor(0.2), category: 'food' }]);
  assert.equal(s.actual.total, 0.3);
});

test('amount validation', () => {
  for (const bad of [0, -5, '', null, undefined, 'abc', NaN, Infinity, 1.234, 1e9, true]) assert.ok(parseAmount(bad).error, String(bad));
  assert.equal(parseAmount('12.50').value, 12.5);
  assert.equal(parseAmount(99).value, 99);
  assert.equal(budgetCategoryOf('mystery'), 'other');
});
