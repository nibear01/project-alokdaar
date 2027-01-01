/** The award letter PDF: one page, with the seal and QR images embedded. No database needed. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { awardPdf } from '../src/modules/disbursements/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const input = (title) => ({
  ctx: { student_name: 'Test Student', program_title: title, provider_name: 'Example Foundation', amount_per_student: 25000 },
  award: { code: 'a1b2c3d4e5f6a7b8c9d0', issued_at: '2026-12-25T06:00:00Z' },
  url: 'https://alokdaar.example/verify/award/a1b2c3d4e5f6a7b8c9d0',
  installments: [{ status: 'scheduled', amount: 25000 }],
});






// ============================================================================
// TESTS FOR THE AWARD LETTER PDF
// CODE SEGMENT 435 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
for (const [name, title] of [['short', 'Merit Scholarship'], ['long', 'Haor Region Undergraduate Merit and Need Scholarship '.repeat(3).trim()]]) {
  test(`award letter with a ${name} title is one page and carries the seal`, async () => {
    const raw = (await awardPdf(input(title))).toString('latin1');
    assert.ok(raw.startsWith('%PDF-'));
    assert.equal(raw.match(/\/Type \/Page\b(?!s)/g).length, 1);
    assert.ok(raw.match(/\/Subtype \/Image/g).length >= 2, 'QR code and seal');
    assert.match(raw, /\/Width 360/);
  });
}
