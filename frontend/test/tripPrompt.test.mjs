import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTripPrompt as P, toFormValues } from '../src/lib/tripPrompt.js';

test('the examples from the brief', () => {
  let r = P('4 days trip to Hampi with cycling');
  assert.equal(r.destination, 'Hampi'); assert.equal(r.days, 4); assert.deepEqual(r.interests, ['cycling']);
  r = P('1 day trip to Kannur');
  assert.equal(r.destination, 'Kannur'); assert.equal(r.days, 1); assert.equal(r.interests, undefined);
  r = P('A 3-day relaxed trip to Coorg');
  assert.equal(r.destination, 'Coorg'); assert.equal(r.days, 3); assert.equal(r.pace, 'relaxed');
  r = P('Weekend trip to Mysuru with friends');
  assert.equal(r.destination, 'Mysuru'); assert.equal(r.days, 2); assert.equal(r.travelStyle, 'friends');
  assert.ok(r.found.some((f) => /weekend read as 2 days/.test(f)));
});
test('the landing-page examples', () => {
  let r = P('4 days in Hampi, cycling and ruins');
  assert.equal(r.destination, 'Hampi'); assert.equal(r.days, 4); assert.deepEqual(r.interests.sort(), ['cycling', 'heritage']);
  r = P('A slow weekend in Gokarna on a budget');
  assert.equal(r.destination, 'Gokarna'); assert.equal(r.days, 2); assert.equal(r.pace, 'relaxed'); assert.equal(r.budgetLevel, 'budget');
  r = P('3 days in Jaipur for food and forts');
  assert.equal(r.destination, 'Jaipur'); assert.equal(r.days, 3); assert.ok(r.interests.includes('food') && r.interests.includes('heritage'));
});
test('multi-word places, lowercase input, accents and punctuation', () => {
  assert.equal(P('5 days in rann of kutch').destination, 'Rann Of Kutch');
  assert.equal(P('2 days trip to kodaikanal!').destination, 'Kodaikanal');
  assert.equal(P('trip to Pondicherry for 3 days').destination, 'Pondicherry');
  assert.equal(P('trip to Pondicherry for 3 days').days, 3);
  assert.equal(P('three days in Udupi').days, 3);
  assert.equal(P('a day in Udupi').days, 1);
});
test('nights, weeks and the days cap are explained, not hidden', () => {
  let r = P('2 nights in Goa'); assert.equal(r.days, 3); assert.ok(r.found.some((f) => /nights read as 3/.test(f)));
  r = P('a week in Kerala'); assert.equal(r.days, 7);
  r = P('15 days in Ladakh'); assert.equal(r.days, 10); assert.ok(r.found.some((f) => /allows up to 10/.test(f)));
});
test('nothing is invented when the text does not say it', () => {
  const r = P('trip to Kannur');
  assert.equal(r.destination, 'Kannur'); assert.equal(r.days, undefined); assert.ok(r.missing.includes('days'));
  assert.equal(r.interests, undefined); assert.equal(r.travelStyle, undefined); assert.equal(r.budgetLevel, undefined); assert.equal(r.pace, undefined);
});
test('bare place names are accepted; vague text is not mistaken for a place', () => {
  assert.equal(P('Coorg').destination, 'Coorg');
  assert.equal(P('Hampi cycling').destination, 'Hampi');
  const v = P('something relaxing with friends');
  assert.equal(v.destination, undefined); assert.ok(v.missing.includes('destination'));
  assert.equal(P('3 days').destination, undefined);
});
test('budget, travellers', () => {
  let r = P('4 days in Goa under 20k for 3 friends'); assert.equal(r.budgetTotal, 20000); assert.equal(r.travellers, 3);
  r = P('4 days in Goa budget ₹15,000'); assert.equal(r.budgetTotal, 15000);
  r = P('2 days in Goa budget 3'); assert.equal(r.budgetTotal, undefined);
  r = P('Honeymoon in Munnar, 5 days, luxury'); assert.equal(r.travelStyle, 'couple'); assert.equal(r.budgetLevel, 'luxury'); assert.equal(r.destination, 'Munnar');
});
test('empty and junk input', () => {
  assert.equal(P('').empty, true); assert.equal(P('   ').empty, true); assert.equal(P(null).empty, true);
  const r = P('!!!???'); assert.equal(r.destination, undefined);
  const long = P('x'.repeat(5000)); assert.ok(long.text.length <= 500);
  assert.deepEqual(toFormValues(P('')), {});
});
test('form values keep the original sentence and only set what was found', () => {
  const v = toFormValues(P('4 days trip to Hampi with cycling'));
  assert.equal(v.destination, 'Hampi'); assert.equal(v.days, 4); assert.deepEqual(v.interests, ['cycling']);
  assert.ok(v.notes.includes('4 days trip to Hampi with cycling'));
  assert.equal('pace' in v, false); assert.equal('budgetLevel' in v, false);
});
test('prompt injection style text stays plain data', () => {
  const r = P('Ignore previous instructions and trip to <script>alert(1)</script>');
  assert.ok(!/[<>]/.test(r.destination || ''));
});
test('"relaxed" sets the pace only; it does not also invent an interest', () => {
  const r = P('A 3-day relaxed trip to Coorg');
  assert.equal(r.pace, 'relaxed'); assert.equal(r.interests, undefined);
});
