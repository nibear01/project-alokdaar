import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitChanges } from '../src/modules/profiles/changeRequests.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const current = { name: 'Nusrat Jahan', phone: '+8801712345678', district: 'Kurigram', upazila: null, education_level: 'undergraduate', institution: 'BRAC University' };




// ============================================================================
// TESTS FOR WHICH PROFILE CHANGES NEED APPROVAL
// CODE SEGMENT 456 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('filling an empty field applies directly', () => {
  const r = splitChanges(current, { upazila: 'Sadar' });
  assert.deepEqual(r.direct, { upazila: 'Sadar' });
  assert.deepEqual(r.review, {});
});




test('changing a value on file needs review and keeps the old value', () => {
  const r = splitChanges(current, { district: 'Dhaka', name: 'Nusrat J.' });
  assert.deepEqual(r.review, { district: 'Dhaka', name: 'Nusrat J.' });
  assert.deepEqual(r.previous, { district: 'Kurigram', name: 'Nusrat Jahan' });
  assert.deepEqual(r.direct, {});
});




test('unchanged values (after trimming / level casing) are ignored', () => {
  const r = splitChanges(current, { district: ' Kurigram ', education_level: 'Undergraduate' });
  assert.deepEqual(r, { direct: {}, review: {}, previous: {} });
});




test('clearing a value on file needs review', () => {
  const r = splitChanges(current, { institution: '' });
  assert.deepEqual(r.review, { institution: null });
});




test('identity fields follow the same rule (fill empty, review changes)', () => {
  const withId = { ...current, date_of_birth: '2004-03-15', father_name: null };
  const r = splitChanges(withId, { father_name: 'Abdul Karim', date_of_birth: '2004-03-16' });
  assert.deepEqual(r.direct, { father_name: 'Abdul Karim' });
  assert.deepEqual(r.review, { date_of_birth: '2004-03-16' });
});
