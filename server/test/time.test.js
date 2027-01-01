/**
 * Interview slot times are Bangladesh wall-clock times and must not shift when the
 * server runs in UTC (Render). Bug fixed: a 16:30 slot was booked at 22:30 Dhaka time.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMinutesToTime, formatInAppZone, weekdayOf, zonedDate, zonedToDate } from '../src/lib/time.js';




// ============================================================================
// TESTS FOR BANGLADESH TIME
// CODE SEGMENT 460 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('time: a Dhaka wall-clock time becomes the right instant (16:30 BST = 10:30 UTC)', () => {
  assert.equal(zonedToDate('2026-12-13', '16:30').toISOString(), '2026-12-13T10:30:00.000Z');
  assert.equal(zonedToDate('2026-12-13', '00:15:00').toISOString(), '2026-12-12T18:15:00.000Z');
  assert.equal(zonedToDate('2026-12-13', '10:00', 'UTC').toISOString(), '2026-12-13T10:00:00.000Z');
});




test('time: DST zones convert correctly on both sides of the change', () => {
  assert.equal(zonedToDate('2026-01-15', '09:00', 'Europe/London').toISOString(), '2026-01-15T09:00:00.000Z');
  assert.equal(zonedToDate('2026-07-15', '09:00', 'Europe/London').toISOString(), '2026-07-15T08:00:00.000Z');
});




test('time: calendar date and weekday follow Dhaka, not UTC', () => {
  // 20:00 UTC on Saturday is already Sunday 02:00 in Dhaka.
  const ms = Date.parse('2026-12-12T20:00:00Z');
  assert.equal(zonedDate(ms), '2026-12-13');
  assert.equal(weekdayOf('2026-12-13'), 0);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});




test('time: slot end = start + minutes; past midnight is refused', () => {
  assert.equal(addMinutesToTime('10:00', 30), '10:30');
  assert.equal(addMinutesToTime('16:30', 45), '17:15');
  assert.equal(addMinutesToTime('23:30', 30), null);
});




test('time: messages show Dhaka time on a 12-hour clock with AM/PM', () => {
  assert.match(formatInAppZone('2026-12-13T10:30:00Z'), /4:30 PM \(Dhaka time\)$/);
  assert.match(formatInAppZone('2026-12-13T04:00:00Z'), /10:00 AM \(Dhaka time\)$/);
  assert.match(formatInAppZone('2026-12-12T18:15:00Z'), /12:15 AM \(Dhaka time\)$/);

  // Node 20's ICU puts a narrow no-break space before am/pm; we always send a plain space.
  assert.doesNotMatch(formatInAppZone('2026-12-13T10:30:00Z'), /[  ]/);
});
