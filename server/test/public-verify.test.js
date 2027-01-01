import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/config/db.js';
import { GENESIS, entryHash } from '../src/lib/ledger.js';
import { publicVerify, __resetPublicVerifyCache } from '../src/modules/disbursements/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const PAID_AT = '2026-12-01T10:00:00.000Z';




function makeEntries(tamperAmount = false) {
  const payload = {
    entry_type: 'disbursement',
    disbursement_id: 7,
    installment_id: 70,
    application_id: 5,
    program_id: 2,
    amount: 3000,
    method: 'bkash',
    ref: 'TX-1',
    paid_at: PAID_AT,
    reason: null,
  };

  const hash = entryHash(GENESIS, payload);

  return [
    {
      id: 1,
      entry_type: 'disbursement',
      disbursement_id: 7,
      prev_hash: GENESIS,
      hash,
      payload: tamperAmount ? { ...payload, amount: 999999 } : payload,
    },
  ];
}




function makeRows() {
  return [
    {
      id: 7,
      installment_id: 70,
      application_id: 5,
      program_id: 2,
      provider_id: 1,
      amount: '3000.00',
      method: 'bkash',
      ref: 'TX-1',
      paid_at: new Date(PAID_AT),
      voided: false,
      void_reason: null,
    },
  ];
}




async function withMockConnect(connectFn, fn) {
  const orig = pool.connect;
  pool.connect = connectFn;
  __resetPublicVerifyCache();

  try {
    return await fn();
  } finally {
    pool.connect = orig;
    __resetPublicVerifyCache();
  }
}




function makeClient({ entries, rows, onQuery }) {
  return {
    async query(sql) {
      onQuery?.(sql);
      if (/FROM ledger_entries/i.test(sql)) return { rows: entries };
      if (/FROM disbursements/i.test(sql)) return { rows };
      return { rows: [] };
    },
    release() {},
  };
}




// ============================================================================
// TESTS FOR THE PUBLIC LEDGER CHECK
// CODE SEGMENT 457 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('publicVerify: returns only { ok, checked_at, records_checked } with no PII or internal IDs', async () => {
  await withMockConnect(
    async () => makeClient({ entries: makeEntries(false), rows: makeRows() }),
    async () => {
      const res = await publicVerify();
      assert.deepEqual(Object.keys(res).sort(), ['checked_at', 'ok', 'records_checked']);
      assert.equal(res.ok, true);
      assert.equal(res.records_checked, 1);
      assert.equal(typeof res.checked_at, 'string');
    },
  );
});




test('publicVerify: caches result for TTL and coalesces concurrent calls', async () => {
  let connects = 0;

  await withMockConnect(
    async () => {
      connects += 1;
      await new Promise((r) => setTimeout(r, 15));
      return makeClient({ entries: makeEntries(false), rows: makeRows() });
    },
    async () => {
      const [a, b] = await Promise.all([publicVerify(), publicVerify()]);
      const c = await publicVerify();
      assert.equal(connects, 1);
      assert.deepEqual(a, b);
      assert.deepEqual(b, c);
    },
  );
});




test('publicVerify: reports ok=false on tampered ledger without leaking mismatched rows', async () => {
  await withMockConnect(
    async () => makeClient({ entries: makeEntries(true), rows: makeRows() }),
    async () => {
      const res = await publicVerify({ force: true });
      assert.deepEqual(Object.keys(res).sort(), ['checked_at', 'ok', 'records_checked']);
      assert.equal(res.ok, false);
    },
  );
});
