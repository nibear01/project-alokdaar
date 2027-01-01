/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: FR-DV-02 OCR mismatch confirmation
 * PURPOSE: A student resolves only the fields that mismatched. Under zod 4 a
 *          z.record(enum, …) silently required ALL four keys, so "Confirm & send for
 *          verification" failed with "Validation failed" — keep this from coming back.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmSchema } from '../src/modules/documents/schemas.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const ok = (body) => confirmSchema.safeParse(body).success;




// ============================================================================
// TESTS FOR THE RULES FOR CONFIRMING A DOCUMENT
// CODE SEGMENT 439 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('confirm: resolving only the mismatched field is accepted', () => {
  assert.equal(ok({ resolutions: { full_name: 'profile' } }), true);
  assert.equal(ok({ resolutions: { full_name: 'document', monthly_income: 'profile' } }), true);
});




test('confirm: empty, unknown or invalid resolutions are rejected', () => {
  assert.equal(ok({ resolutions: {} }), false);
  assert.equal(ok({ resolutions: { district: 'profile' } }), false);
  assert.equal(ok({ resolutions: { full_name: 'maybe' } }), false);
});
