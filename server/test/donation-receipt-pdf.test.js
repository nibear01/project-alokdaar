/** The donation receipt PDF: one page, with the seal embedded. No database needed. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { receiptPdf } from '../src/modules/donations/service.js';






// ============================================================================
// TESTS FOR THE DONATION RECEIPT PDF
// CODE SEGMENT 440 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
for (const [name, program] of [['short', 'General fund'], ['long', 'Haor Region Undergraduate Merit and Need Scholarship '.repeat(4).trim()]]) {
  test(`donation receipt with a ${name} programme title is one page and carries the seal`, async () => {
    const raw = (await receiptPdf({
      receipt_no: 'ALK-2026-000001', donor: 'Test Donor', email: 'donor@example.test', program, type: 'One-time',
      amount: 1000, tip_amount: 50, total: 1050, transaction_ref: 'TEST-1', confirmed_at: '2026-12-25T06:00:00Z', gateway: 'sslcommerz',
    })).toString('latin1');

    assert.ok(raw.startsWith('%PDF-'));
    assert.equal(raw.match(/\/Type \/Page\b(?!s)/g).length, 1);
    assert.match(raw, /\/Subtype \/Image/);
  });
}
