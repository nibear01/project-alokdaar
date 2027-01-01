// Regression tests for the December 2026 bug hunt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreStudent } from '../src/modules/dropout/scoring.js';
import { attachmentSchema } from '../src/modules/tickets/routes.js';
import { ownFolder, registerUpload } from '../src/modules/documents/service.js';




// ============================================================================
// TESTS FOR BUGS THAT WERE FIXED AND MUST NOT COME BACK
// CODE SEGMENT 436 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('dropout: HSC GPA → first university CGPA is not a "drop"', () => {
  const r = scoreStudent([
    { term: 'HSC 2023', cgpa: 5, grade_scale: 5 },
    { term: 'Spring 2024', cgpa: 3.4, grade_scale: 4, attendance_pct: 90 },
  ], null);

  assert.equal(r.factors.some((f) => f.factor === 'cgpa_drop'), false);
  assert.equal(r.level, 'low');
});




test('dropout: a real drop on the same scale is still flagged', () => {
  const r = scoreStudent([
    { term: 'Spring 2024', cgpa: 3.6, grade_scale: 4 },
    { term: 'Fall 2024', cgpa: 3.1, grade_scale: 4 },
  ], null);

  assert.equal(r.factors.find((f) => f.factor === 'cgpa_drop')?.points, 35);
});




test('tickets: attachments must be http(s) links', () => {
  assert.equal(attachmentSchema.safeParse({ name: 'x', url: 'https://example.org/a.pdf' }).success, true);
  for (const url of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x']) {
    assert.equal(attachmentSchema.safeParse({ name: 'x', url }).success, false, url);
  }
});




test("vault: a student can't register a file from another student's folder", async () => {
  // This must be refused with FOREIGN_FILE.
  await assert.rejects(
    registerUpload({ id: 7, role: 'student' }, { kind: 'transcript', cloudinary_public_id: `${ownFolder(8)}/doc_8_transcript_1` }),
    (e) => e.code === 'FOREIGN_FILE' && e.status === 403,
  );

  // This must be refused with FOREIGN_FILE.
  await assert.rejects(
    registerUpload({ id: 7, role: 'student' }, { kind: 'transcript', cloudinary_public_id: 'alokdaar/documents/70/doc' }),
    (e) => e.code === 'FOREIGN_FILE', // "7" must not match folder "70"
  );
});

import { slotCreateSchema } from '../src/modules/interviews/schemas.js';




test('interview slots: any whole number of minutes from 5 to 480 is accepted', () => {
  const ok = (n) => slotCreateSchema.safeParse({ weekday: 1, start_time: '16:00', duration_minutes: n }).success;
  for (const n of [5, 17, 30, 50, 90, 480]) assert.equal(ok(n), true, `${n}`);
  for (const n of [4, 481, 0, -10, 22.5]) assert.equal(ok(n), false, `${n}`);
});
