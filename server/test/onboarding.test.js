import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onboardingSchema } from '../src/modules/profiles/onboarding.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const ok = (body) => onboardingSchema.safeParse(body);




// ============================================================================
// TESTS FOR THE FIRST-LOGIN SETUP FORM
// CODE SEGMENT 455 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('setup accepts the wizard payload and lower-cases the level', () => {
  const r = ok({ name: 'Nusrat Jahan', date_of_birth: '2004-03-15', id_kind: 'nid', id_number: '1234567890',
    district: 'Kurigram', education_level: 'Undergraduate', institution: 'BRAC University' });
  assert.equal(r.success, true);
  assert.equal(r.data.education_level, 'undergraduate');
});




test('setup rejects a missing name, a future birth date, a bad ID number and an unknown level', () => {
  assert.equal(ok({}).success, false);
  const r = ok({ name: 'N J', date_of_birth: '2999-01-01', id_number: '12ab', education_level: 'phd-ish' });
  assert.equal(r.success, false);
  const errs = r.error.flatten().fieldErrors;
  assert.ok(errs.date_of_birth && errs.id_number && errs.education_level);
});




test('optional fields may be left empty', () => {
  assert.equal(ok({ name: 'Nusrat Jahan', date_of_birth: '', id_number: '' }).success, true);
});
