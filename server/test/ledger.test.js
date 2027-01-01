/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking — "Verify ledger integrity"
 * PURPOSE: The chain check proves the ledger was not rewritten; crossCheck proves the
 *          live payment rows still match the ledger. Pure functions, no DB needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENESIS, crossCheck, entryHash, verifyChain } from '../src/lib/ledger.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const PAID_AT = '2026-12-01T10:00:00.000Z';
const base = { disbursement_id: 7, installment_id: 70, application_id: 5, program_id: 2, method: 'bkash', ref: 'TX-1', paid_at: PAID_AT };




function chain(steps) {
  let prev = GENESIS;

  return steps.map(([entry_type, extra], i) => {
    const payload = { ...base, entry_type, reason: null, amount: 3000, ...extra };
    const hash = entryHash(prev, payload);
    const row = { id: i + 1, entry_type, disbursement_id: payload.disbursement_id, prev_hash: prev, hash, payload };
    prev = hash;
    return row;
  });
}




const row = (extra = {}) => ({
  id: 7, installment_id: 70, amount: '3000.00', method: 'bkash', ref: 'TX-1',
  paid_at: new Date(PAID_AT), voided: false, void_reason: null, ...extra,
});




// ============================================================================
// TESTS FOR FINDING CHANGED PAYMENTS WITH THE LEDGER
// CODE SEGMENT 453 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('cross-check: a payment that matches its ledger entry is clean', () => {
  assert.deepEqual(crossCheck(chain([['disbursement']]), [row()]), []);
});




test('cross-check: an amount changed directly in the database is flagged', () => {
  const [issue] = crossCheck(chain([['disbursement']]), [row({ amount: '30000.00' })]);
  assert.equal(issue.problem, 'record_differs_from_ledger');
  assert.deepEqual(issue.fields, ['amount']);
});




test('cross-check: an in-app edit is the new truth, so the edited row is clean', () => {
  const entries = chain([['disbursement'], ['edit', { amount: 3500, ref: 'TX-2', reason: 'Typo in amount' }]]);
  assert.equal(verifyChain(entries).ok, true);
  assert.deepEqual(crossCheck(entries, [row({ amount: '3500.00', ref: 'TX-2' })]), []);

  // …but the old values would now be a mismatch
  assert.deepEqual(crossCheck(entries, [row()])[0].fields, ['amount', 'ref']);
});




test('cross-check: un-voiding a payment in the database is flagged', () => {
  const entries = chain([['disbursement'], ['void', { reason: 'Sent to wrong number' }]]);
  assert.deepEqual(crossCheck(entries, [row({ voided: true, void_reason: 'Sent to wrong number' })]), []);
  assert.deepEqual(crossCheck(entries, [row({ voided: false })])[0].fields, ['voided']);
});




test('cross-check: a payment inserted without a ledger entry is flagged', () => {
  const [issue] = crossCheck(chain([['disbursement']]), [row(), row({ id: 8, installment_id: 71 })]);
  assert.deepEqual(issue, { disbursement_id: 8, problem: 'missing_from_ledger' });
});
