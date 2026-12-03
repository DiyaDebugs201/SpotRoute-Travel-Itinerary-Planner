// The schedule checker is plain JS shared with the frontend, so it is tested here directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseSchedule, toMin, estimateSeconds } from '../../frontend/src/lib/schedule.js';

const A = (o) => ({ day: 1, activity: 'x', time: '', endTime: '', lat: null, lng: null, ...o });

test('detects the walk-versus-lunch overlap from the brief and its length', () => {
  const r = analyseSchedule([A({ activity: 'Fontainhas walk', time: '09:00', endTime: '12:00' }), A({ activity: 'Lunch at Ritz Classic', time: '11:00', endTime: '13:00' })]);
  const o = r.issues.find((i) => i.type === 'overlap');
  assert.ok(o); assert.equal(o.severity, 'error'); assert.equal(o.minutes, 60); assert.deepEqual(o.indexes, [0, 1]);
  assert.ok(r.byIndex[0] && r.byIndex[1]);
});

test('back-to-back stops are not overlaps; different days never conflict', () => {
  const r = analyseSchedule([A({ time: '09:00', endTime: '10:00' }), A({ time: '10:00', endTime: '11:00' }), A({ day: 2, time: '09:30', endTime: '10:30' })]);
  assert.equal(r.issues.filter((i) => i.type === 'overlap').length, 0);
});

test('overlap is found between non-adjacent stops too', () => {
  const r = analyseSchedule([A({ activity: 'Long', time: '09:00', endTime: '15:00' }), A({ activity: 'Mid', time: '10:00', endTime: '10:30' }), A({ activity: 'Late', time: '14:00', endTime: '14:30' })]);
  assert.equal(r.issues.filter((i) => i.type === 'overlap').length, 2);
});

test('invalid times: end before start, equal, end without start', () => {
  const r = analyseSchedule([A({ activity: 'a', time: '10:00', endTime: '09:00' }), A({ activity: 'b', time: '11:00', endTime: '11:00' }), A({ activity: 'c', endTime: '12:00' })]);
  assert.equal(r.issues.filter((i) => i.type === 'invalid_time').length, 3);
  assert.equal(r.counts.error, 3);
});

test('missing times are an info note, not an error', () => {
  const r = analyseSchedule([A({ time: '09:00', endTime: '10:00' }), A({ activity: 'no time' })]);
  assert.equal(r.issues.find((i) => i.type === 'missing_time').severity, 'info');
  assert.equal(r.counts.error, 0);
});

test('insufficient travel: real route duration gives a warning, straight-line estimate only an info', () => {
  const a = A({ activity: 'Fort', time: '09:00', endTime: '11:00', lat: 15.33, lng: 76.46 });
  const b = A({ activity: 'Lake', time: '11:10', endTime: '12:00', lat: 15.34, lng: 76.39 });
  const real = analyseSchedule([a, b], { travel: { '0->1': { durationS: 35 * 60 } } });
  const w = real.issues.find((i) => i.type === 'travel');
  assert.equal(w.severity, 'warning'); assert.equal(w.basis, 'route'); assert.equal(w.minutes, 25); assert.match(w.message, /35 min/);
  const est = analyseSchedule([a, b]);
  const i = est.issues.find((x) => x.type === 'travel');
  assert.equal(i.severity, 'info'); assert.equal(i.basis, 'estimate'); assert.match(i.message, /not a real route/);
});

test('enough travel time raises nothing', () => {
  const a = A({ time: '09:00', endTime: '10:00', lat: 15.33, lng: 76.46 });
  const b = A({ time: '12:00', endTime: '13:00', lat: 15.331, lng: 76.461 });
  assert.equal(analyseSchedule([a, b]).issues.length, 0);
});

test('stops without coordinates are skipped for travel checks; helpers behave', () => {
  assert.equal(analyseSchedule([A({ time: '09:00', endTime: '10:00' }), A({ time: '10:05', endTime: '11:00' })]).issues.length, 0);
  assert.equal(toMin('09:30'), 570); assert.equal(toMin('24:00'), null); assert.equal(toMin('9:5'), null);
  assert.ok(estimateSeconds({ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }, 'walking') > 0);
});

test('the analysis never changes its input', () => {
  const list = [A({ time: '10:00', endTime: '09:00' })];
  const copy = JSON.stringify(list);
  analyseSchedule(list);
  assert.equal(JSON.stringify(list), copy);
});
