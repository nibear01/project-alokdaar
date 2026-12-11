import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitChanges } from '../src/modules/profiles/changeRequests.js';

const current = { name: 'Nusrat Jahan', phone: '+8801712345678', district: 'Kurigram', upazila: null, education_level: 'undergraduate', institution: 'BRAC University' };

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
