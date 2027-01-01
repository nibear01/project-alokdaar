import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pool } from '../src/config/db.js';
import { GENESIS, canonical, crossCheck, entryHash, verifyChain } from '../src/lib/ledger.js';
import * as shurjopay from '../src/services/shurjopay.js';
import * as donationsService from '../src/modules/donations/service.js';
import * as donationsRepo from '../src/modules/donations/repository.js';
import * as disbService from '../src/modules/disbursements/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));




/** Helper to temporarily replace pool.query and pool.connect with stub implementations. */
async function withMockDb({ queryFn, connectFn }, fn) {
  const origQuery = pool.query;
  const origConnect = pool.connect;
  if (queryFn) pool.query = queryFn;
  if (connectFn) pool.connect = connectFn;

  // Pretend database: it gives fixed answers, so no real database is needed.
  try {
    return await fn();
  } finally {
    pool.query = origQuery;
    pool.connect = origConnect;
  }
}




/** Helper to temporarily set environment variables. */
async function withEnv(overrides, fn) {
  const saved = {};

  for (const [k, v] of Object.entries(overrides)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/* ── #2: .env.example SSLCommerz return URLs ──────────────────────────── */




// ============================================================================
// TESTS FOR DONATIONS, PAYMENTS AND THE LEDGER
// CODE SEGMENT 446 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#2: server/.env.example uses /api/donations/sslcommerz/return (not nonexistent /ipn/success)', () => {
  const envExample = fs.readFileSync(path.join(__dirname, '../.env.example'), 'utf8');
  assert.doesNotMatch(envExample, /\/api\/donations\/ipn\/(success|fail|cancel)/);
  assert.match(envExample, /\/api\/donations\/sslcommerz\/return/);
});

/* ── #13: CSV formula injection, BOM, and unpaginated CSV export ──────── */




test('#13: escapeCsvCell neutralizes spreadsheet formula triggers', () => {
  for (const trigger of ['=CMD|x', '+1+1', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) {
    // Run the real code: donationsService.escapeCsvCell().
    const out = donationsService.escapeCsvCell(trigger);
    assert.ok(out.startsWith(`"'`), `expected leading quote-apostrophe for ${JSON.stringify(trigger)}, got ${out}`);
  }

  assert.equal(donationsService.escapeCsvCell('Normal "Name"'), '"Normal ""Name"""');
  assert.equal(donationsService.escapeCsvCell(500), '"500"');
});




test('#13: providerReceived(format=csv) prepends UTF-8 BOM and omits LIMIT/OFFSET', async () => {
  const queries = [];

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async (sql, params) => {
      queries.push({ sql, params });

      return {
        rows: [{
          id: 1, confirmed_at: '2026-01-01T00:00:00Z', amount: '500.00',
          program_title: '=HYPERLINK("http://evil")', donor_name: '+Evil', donor_email: 'a@b.com',
          monthly: false, tran_id: 'T1', total_count: '1', sum_amount: '500', sum_recurring: '0', count_recurring: '0',
        }],
      };
    },
  }, async () => {
    // Run the real code: donationsService.providerReceived().
    const res = await donationsService.providerReceived({ id: 5, role: 'provider' }, { format: 'csv', page: 1, limit: 50 });
    assert.ok(res.csv.startsWith('\uFEFF'), 'CSV should start with UTF-8 BOM');
    assert.match(res.csv, /"'=HYPERLINK/);
    assert.match(res.csv, /"'\+Evil"/);
    assert.doesNotMatch(queries[0].sql, /\bLIMIT\b/i, 'CSV export must bypass LIMIT/OFFSET');
  });
});

/* ── #15: SSLCommerz IPN guards ───────────────────────────────────────── */




test('#15: handleIpn checks isConfigured(), finite amount, and BDT currency', async () => {
  const baseDonation = { id: 10, tran_id: 'T-10', amount: '1000.00', tip_amount: '50.00', status: 'pending' };
  const origFetch = globalThis.fetch;

  // Unconfigured gateway must be rejected before calling fetch
  await withEnv({ SSLCOMMERZ_STORE_ID: undefined, SSLCOMMERZ_STORE_PASSWORD: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => { fetched = true; throw new Error('should not fetch'); };

    // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
    try {
      // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
      await withMockDb({ queryFn: async () => ({ rows: [baseDonation] }) }, async () => {
        const r = await donationsService.handleIpn({ tran_id: 'T-10', val_id: 'VAL1', status: 'VALID' });
        assert.equal(r.ok, false);
        assert.equal(r.reason, 'gateway not configured');
        assert.equal(fetched, false);
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // Missing/NaN amount & non-BDT currency must be rejected
  await withEnv({ SSLCOMMERZ_STORE_ID: 'store', SSLCOMMERZ_STORE_PASSWORD: 'pass' }, async () => {
    for (const payload of [
      { status: 'VALID', tran_id: 'T-10', amount: 'not-a-number', currency_type: 'BDT' },
      { status: 'VALID', tran_id: 'T-10', currency_type: 'BDT' },
      { status: 'VALID', tran_id: 'T-10', amount: '1050.00', currency_type: 'USD' },
    ]) {
      globalThis.fetch = async () => ({ ok: true, json: async () => payload });

      // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
      try {
        // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
        await withMockDb({ queryFn: async () => ({ rows: [baseDonation] }) }, async () => {
          const r = await donationsService.handleIpn({ tran_id: 'T-10', val_id: 'VAL1', status: 'VALID' });
          assert.equal(r.ok, false);
          assert.match(r.reason, /mismatch/);
        });
      } finally {
        globalThis.fetch = origFetch;
      }
    }
  });
});

/* ── #16: Hash-chained ledger integrity & delimiter collision ─────────── */




test('#16: ledger canonical() preserves legacy format without pipes and prevents pipe collisions', () => {
  const normal = {
    entry_type: 'disbursement', disbursement_id: 7, installment_id: 70, application_id: 5,
    program_id: 2, amount: 3000, method: 'bkash', ref: 'TX-1', paid_at: '2026-12-01T10:00:00.000Z', reason: null,
  };

  assert.equal(canonical(normal), 'disbursement|7|70|5|2|3000.00|bkash|TX-1|2026-12-01T10:00:00.000Z|');

  const a = { ...normal, ref: 'TX|2026', paid_at: '10:00', reason: '' };
  const b = { ...normal, ref: 'TX', paid_at: '2026|10:00', reason: '' };

  // Check the result.
  assert.notEqual(canonical(a), canonical(b));
  assert.notEqual(entryHash(GENESIS, a), entryHash(GENESIS, b));
});




test('#16: verifyChain() and crossCheck() catch relational column vs payload mismatch', () => {
  const payload = {
    entry_type: 'disbursement', disbursement_id: 7, installment_id: 70, application_id: 5,
    program_id: 2, amount: 3000, method: 'bkash', ref: 'TX-1', paid_at: '2026-12-01T10:00:00.000Z', reason: null,
  };

  const hash = entryHash(GENESIS, payload);

  const tamperedType = [{ id: 1, entry_type: 'void', disbursement_id: 7, prev_hash: GENESIS, hash, payload }];

  // Check the result.
  assert.equal(verifyChain(tamperedType).ok, false);
  assert.match(verifyChain(tamperedType).reason, /entry_type/);

  const tamperedDisb = [{ id: 1, entry_type: 'disbursement', disbursement_id: 99, prev_hash: GENESIS, hash, payload }];

  // Check the result.
  assert.equal(verifyChain(tamperedDisb).ok, false);
  assert.match(verifyChain(tamperedDisb).reason, /disbursement_id/);

  const liveRow = {
    id: 7, installment_id: 70, amount: '3000.00', method: 'bkash', ref: 'TX-1',
    paid_at: new Date('2026-12-01T10:00:00.000Z'), voided: false, void_reason: null,
  };

  const issues = crossCheck(tamperedType, [liveRow]);

  // Check the result.
  assert.equal(issues.length, 1);
  assert.ok(issues[0].fields.includes('entry_type'));
});

/* ── #17 & #18: disburse() application_status guard & voidDisbursement() ─ */




test('#17: disburse() refuses non-approved (withdrawn) application', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  const mockClient = {
    query: async (sql) => {
      if (sql.includes('FROM installments i')) {
        return {
          rows: [{
            id: 1, application_id: 5, program_id: 2, provider_id: 9, status: 'scheduled',
            application_status: 'withdrawn', amount: '1000', total_fund: '10000', fund_disbursed: '0',
          }],
        };
      }

      return { rows: [] };
    },
    release: () => {},
  };

  await withMockDb({ connectFn: async () => mockClient }, async () => {
    // This must be refused with TRX123.
    await assert.rejects(
      () => disbService.disburse({ id: 9, role: 'provider' }, 1, { method: 'bkash', ref: 'TRX123' }),
      (e) => e.status === 409 && e.code === 'NOT_APPROVED',
    );
  });
});




test('#18: voidDisbursement() checks rowCount on AND NOT voided and sets installment void when terminated/withdrawn', async () => {
  const executed = [];


  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  const makeClient = ({ rowCount = 1, appStatus = 'approved', terminated = true } = {}) => ({
    query: async (sql, params) => {
      executed.push({ sql, params });

      if (sql.includes('FROM disbursements d')) {
        return {
          rows: [{
            id: 10, installment_id: 20, application_id: 5, seq: 1, program_id: 2, provider_id: 9,
            student_id: 3, program_title: 'P', amount: '1000', method: 'bkash', ref: 'TRX1',
            paid_at: '2026-01-01T00:00:00Z', voided: false,
            application_status: appStatus, renewal_terminated: terminated,
          }],
        };
      }

      if (sql.includes('UPDATE disbursements SET voided = TRUE')) {
        assert.match(sql, /AND NOT voided/);
        return { rowCount, rows: [] };
      }

      if (sql.includes('INSERT INTO ledger_entries')) {
        return { rows: [{ id: 1, hash: 'h1' }] };
      }
      if (sql.includes('SELECT hash FROM ledger_entries')) return { rows: [] };
      if (sql.includes('INSERT INTO notifications')) return { rows: [{ id: 1 }] };
      return { rows: [], rowCount: 1 };
    },
    release: () => {},
  });


  // Terminated award -> installment must become 'void', NOT 'scheduled'
  await withMockDb({ connectFn: async () => makeClient({ rowCount: 1, terminated: true }) }, async () => {
    await disbService.voidDisbursement({ id: 9, role: 'provider' }, 10, { reason: 'Wrong transfer' });
    const instUpdate = executed.find((q) => q.sql.includes('UPDATE installments SET status'));
    assert.equal(instUpdate.params[1], 'void');
  });

  // Concurrent double-void (rowCount === 0) -> 409 ALREADY_VOIDED
  await withMockDb({ connectFn: async () => makeClient({ rowCount: 0, terminated: false }) }, async () => {
    await assert.rejects(
      () => disbService.voidDisbursement({ id: 9, role: 'provider' }, 10, { reason: 'Wrong transfer' }),
      (e) => e.status === 409 && e.code === 'ALREADY_VOIDED',
    );
  });
});

/* ── #19: Pending recurring rows start with recurring_state = NULL ────── */




test('#19: repo.insert leaves recurring_state NULL; confirm activates it; setRecurringState requires confirmed', async () => {
  const seen = [];

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async (sql, params) => {
      seen.push({ sql, params });
      return { rows: [{ id: 1 }] };
    },
  }, async () => {
    await donationsRepo.insert({
      donor_id: 2, program_id: 1, amount: 500, tip_amount: 0, recurring: true,
      anonymous: false, donor_name: 'A', donor_email: 'a@b.c', donor_phone: null, tran_id: 'T1',
    });

    assert.equal(seen[0].params[5], null, 'pending recurring donation must have recurring_state = NULL');

    await donationsRepo.setRecurringState(2, 1, 'paused');

    // Check the result.
    assert.match(seen[1].sql, /status = 'confirmed'/);
  });

  const confirmCalls = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const fakeClient = {
    query: async (sql, params) => {
      confirmCalls.push({ sql, params });
      return { rows: [{ id: 1, recurring: true, recurring_state: 'active' }] };
    },
  };

  await donationsRepo.confirm(fakeClient, { id: 1, program_id: null, amount: 500 }, { valId: 'V1', payload: {} });

  // Check the result.
  assert.match(confirmCalls[0].sql, /recurring_state = CASE/);
});

/* ── #61 & N4: devConfirm checks anyGatewayConfigured + production ────── */




test('#61 & N4: devConfirm blocked in production and when ANY gateway is configured', async () => {
  // PAYMENT_PROVIDER points to unconfigured sslcommerz, while shurjopay IS configured
  await withEnv({
    NODE_ENV: 'development',
    PAYMENT_PROVIDER: 'sslcommerz',
    SSLCOMMERZ_STORE_ID: undefined,
    SSLCOMMERZ_STORE_PASSWORD: undefined,
    SHURJOPAY_USERNAME: 'u',
    SHURJOPAY_PASSWORD: 'p',
  }, async () => {
    assert.equal(donationsService.activeProvider(), null);
    assert.equal(donationsService.anyGatewayConfigured(), true);

    // This must be refused with FORBIDDEN.
    await assert.rejects(
      () => donationsService.devConfirm(1),
      (e) => e.status === 403 && e.code === 'FORBIDDEN',
    );
  });

  // Production blocks devConfirm even with zero gateways configured
  await withEnv({
    NODE_ENV: 'production',
    PAYMENT_PROVIDER: undefined,
    SSLCOMMERZ_STORE_ID: undefined,
    SSLCOMMERZ_STORE_PASSWORD: undefined,
    SHURJOPAY_USERNAME: undefined,
    SHURJOPAY_PASSWORD: undefined,
  }, async () => {
    // This must be refused with FORBIDDEN.
    await assert.rejects(
      () => donationsService.devConfirm(1),
      (e) => e.status === 403 && e.code === 'FORBIDDEN',
    );
  });
});

/* ── #62, #68, #111: Donor impact k-anonymity, donor_count, donor_label ─ */




test('#62 & #68: SQL invariants for donorImpact k-anonymity and donor_count namespace separation', async () => {
  const sqls = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  await withMockDb({
    queryFn: async (sql) => {
      sqls.push(sql);
      return { rows: [{}] };
    },
  }, async () => {
    await donationsRepo.donorImpact(42);
    await donationsRepo.listCampaigns({ page: 1, limit: 12 });
  });

  // Check the result.
  assert.match(sqls[0], /SELECT DISTINCT a\.student_id/);
  assert.match(sqls[0], /ar\.cgpa IS NOT NULL/);
  assert.match(sqls[0], /count\(first_cgpa\) >= 3/);
  assert.match(sqls[0], /count\(last_cgpa\) >= 3/);
  assert.match(sqls[1], /'u:' \|\| d\.donor_id/);
  assert.match(sqls[1], /'g:' \|\| d\.id/);
});




test('#111: formatDonorLabel preserves single-word names and formats multi-word names', () => {
  assert.equal(donationsRepo.formatDonorLabel('Rafiq'), 'Rafiq');
  assert.equal(donationsRepo.formatDonorLabel('  Rafiq  '), 'Rafiq');
  assert.equal(donationsRepo.formatDonorLabel('Rafiq Ahmed'), 'Rafiq A.');
  assert.equal(donationsRepo.formatDonorLabel('Md. Rafiqul Islam'), 'Md. I.');
  assert.equal(donationsRepo.formatDonorLabel(''), null);
});

/* ── #63 & N9: Real donor email lookup & gateway check before insert ──── */




test('#63: createOrder resolves signed-in user email from users table', async () => {
  const inserts = [];

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withEnv({
    NODE_ENV: 'development',
    SSLCOMMERZ_STORE_ID: undefined,
    SSLCOMMERZ_STORE_PASSWORD: undefined,
    SHURJOPAY_USERNAME: undefined,
    SHURJOPAY_PASSWORD: undefined,
  }, async () => {
    // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
    await withMockDb({
      queryFn: async (sql, params) => {
        if (sql.includes('FROM users WHERE id = $1')) {
          return { rows: [{ name: 'Nadia Karim', email: 'nadia@example.com', phone: '01711111111' }] };
        }

        if (sql.includes('INSERT INTO donations')) {
          inserts.push(params);
          return { rows: [{ id: 55, donor_name: params[7], donor_email: params[8], donor_phone: params[9] }] };
        }

        return { rows: [] };
      },
    }, async () => {
      await donationsService.createOrder(
        { id: 7, role: 'donor', name: 'Nadia Karim' },
        { program_id: null, amount: 500, tip_amount: 0, recurring: false, anonymous: false },
      );

      assert.equal(inserts.length, 1);
      assert.equal(inserts[0][8], 'nadia@example.com');
      assert.equal(inserts[0][9], '01711111111');
    });
  });
});




test('N9: createOrder rejects unavailable provider BEFORE inserting donation row', async () => {
  let inserted = false;

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withEnv({
    SSLCOMMERZ_STORE_ID: 'store',
    SSLCOMMERZ_STORE_PASSWORD: 'pass',
    SHURJOPAY_USERNAME: undefined,
    SHURJOPAY_PASSWORD: undefined,
  }, async () => {
    // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
    await withMockDb({
      queryFn: async (sql) => {
        if (sql.includes('INSERT INTO donations')) inserted = true;
        return { rows: [] };
      },
    }, async () => {
      // This must be refused with GATEWAY_NOT_AVAILABLE.
      await assert.rejects(
        () => donationsService.createOrder(
          null,
          { program_id: null, amount: 500, tip_amount: 0, recurring: false, anonymous: false, donor_name: 'Guest', donor_email: 'g@e.co', provider: 'shurjopay' },
        ),
        (e) => e.status === 409 && e.code === 'GATEWAY_NOT_AVAILABLE',
      );

      assert.equal(inserted, false, 'must not insert pending row when provider is unavailable');
    });
  });
});

/* ── #64: Award issuance & verification reject terminated scholarships ── */




test('#64: issueAward blocks terminated scholarships and verifyAward returns valid=false', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async (sql) => {
      if (sql.includes('FROM applications a')) {
        return { rows: [{ id: 5, status: 'approved', provider_id: 9, renewal_terminated: true }] };
      }

      if (sql.includes('FROM award_letters al') && sql.includes('JOIN users pu')) {
        return {
          rows: [{
            code: 'abc', issued_at: '2026-01-01', application_status: 'approved',
            renewal_terminated: true, program_title: 'Prog', amount_per_student: '1000',
            student_name: 'Ayesha Begum', provider_name: 'Org',
          }],
        };
      }

      return { rows: [{ installments: 2, paid: 1, amount_paid: '1000' }] };
    },
  }, async () => {
    // This must be refused with SCHOLARSHIP_TERMINATED.
    await assert.rejects(
      () => disbService.issueAward({ id: 9, role: 'provider' }, 5),
      (e) => e.status === 409 && e.code === 'SCHOLARSHIP_TERMINATED',
    );

    // Run the real code: disbService.verifyAward().
    const verified = await disbService.verifyAward('abc');
    assert.equal(verified.valid, false);
    assert.equal(verified.application_status, 'terminated');
  });
});

/* ── #66: Calendar date validation & month-end clamping ───────────────── */




test('#66: isValidCalendarDate rejects impossible dates and addMonthsIso clamps month-end dates', () => {
  assert.equal(disbService.isValidCalendarDate('2026-02-31'), false);
  assert.equal(disbService.isValidCalendarDate('2026-02-29'), false);
  assert.equal(disbService.isValidCalendarDate('2024-02-29'), true);
  assert.equal(disbService.isValidCalendarDate('2026-13-01'), false);
  assert.equal(disbService.isValidCalendarDate('2026-04-31'), false);
  assert.equal(disbService.isValidCalendarDate('2026-04-30'), true);

  assert.equal(disbService.addMonthsIso('2026-01-31', 0), '2026-01-31');
  assert.equal(disbService.addMonthsIso('2026-01-31', 1), '2026-02-28');
  assert.equal(disbService.addMonthsIso('2026-01-31', 2), '2026-03-31');
  assert.equal(disbService.addMonthsIso('2024-01-31', 1), '2024-02-29');
});

/* ── #67: confirmReceipt() rejects concurrently voided disbursement ───── */




test('#67: confirmReceipt() checks AND NOT voided and throws 409 if rowCount === 0', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  const mockClient = {
    query: async (sql) => {
      assert.match(sql, /AND NOT voided/);
      return { rowCount: 0 };
    },
    release: () => {},
  };

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async () => ({ rows: [{ id: 10, student_id: 3, voided: false }] }),
    connectFn: async () => mockClient,
  }, async () => {
    // This must be refused with INVALID_STATUS.
    await assert.rejects(
      () => disbService.confirmReceipt({ id: 3, role: 'student' }, 10),
      (e) => e.status === 409 && e.code === 'INVALID_STATUS',
    );
  });
});

/* ── N1: a payment the student confirmed can no longer be corrected or voided ─ */




test('N1: editDisbursement() and voidDisbursement() reject a confirmed payment; unconfirmed edit still works', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  const makeClient = (confirmedAt) => {
    const sqls = [];

    // Pretend database: it gives fixed answers, so no real database is needed.
    return {
      sqls,
      query: async (sql) => {
        sqls.push(sql);

        if (sql.includes('FROM disbursements d')) {
          return {
            rows: [{
              id: 10, installment_id: 20, application_id: 5, seq: 1, program_id: 2, provider_id: 9,
              student_id: 3, program_title: 'P', amount: '1000.00', method: 'bkash', ref: 'TRX1', note: 'old',
              paid_at: '2026-01-01T00:00:00Z', voided: false, total_fund: '10000', fund_disbursed: '1000',
              receipt_confirmed_at: confirmedAt,
            }],
          };
        }

        if (sql.includes('UPDATE disbursements')) return { rows: [{ id: 10 }], rowCount: 1 };
        if (sql.includes('FROM users u')) {
          return { rows: [{ email: 's@e.co', phone: null, name: 'Stu', email_enabled: false, sms_enabled: false }] };
        }
        if (sql.includes('INSERT INTO ledger_entries')) return { rows: [{ id: 99, hash: 'h' }] };
        return { rows: [{ id: 1 }], rowCount: 1 };
      },
      release: () => {},
    };
  };


  const provider = { id: 9, role: 'provider' };
  const confirmed = (e) => e.status === 409 && e.code === 'RECEIPT_CONFIRMED';

  for (const run of [
    () => disbService.editDisbursement(provider, 10, { amount: 1500, reason: 'Fixing typo' }),
    () => disbService.voidDisbursement(provider, 10, { reason: 'Wrong transfer' }),
  ]) {
    const client = makeClient('2026-01-02T00:00:00Z');
    await withMockDb({ connectFn: async () => client }, async () => {
      // This must be refused.
      await assert.rejects(run, confirmed);
    });
    assert.ok(!client.sqls.some((q) => q.includes('UPDATE disbursements')), 'nothing written');
  }

  const client = makeClient(null);
  await withMockDb({ connectFn: async () => client }, async () => {
    await disbService.editDisbursement(provider, 10, { amount: 1500, reason: 'Fixing typo' });
  });

  // Check the result.
  assert.match(client.sqls.find((q) => q.includes('UPDATE disbursements')), /receipt_confirmed_at IS NULL/);
});

/* ── N2: ShurjoPay token refresh on 401 ───────────────────────────────── */




test('N2: shurjopay.verify() clears cached token on HTTP 401 and retries once', async () => {
  const origFetch = globalThis.fetch;
  let tokenCalls = 0;
  let verifyCalls = 0;
  shurjopay.clearTokenCache();

  await withEnv({ SHURJOPAY_USERNAME: 'u', SHURJOPAY_PASSWORD: 'p' }, async () => {
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes('/api/get_token')) {
        tokenCalls += 1;
        return { ok: true, status: 200, json: async () => ({ token: `tok-${tokenCalls}`, store_id: 1, expires_in: 900 }) };
      }

      if (String(url).includes('/api/verification')) {
        verifyCalls += 1;
        if (verifyCalls === 1) return { ok: false, status: 401, json: async () => ({}) };
        assert.equal(opts.headers.authorization, 'Bearer tok-2');
        return { ok: true, status: 200, json: async () => ([{ sp_code: '1000', customer_order_id: 'T1', amount: 500, currency: 'BDT' }]) };
      }

      throw new Error(`unexpected url ${url}`);
    };

    try {
      const rec = await shurjopay.verify('SP-123');
      assert.equal(tokenCalls, 2);
      assert.equal(verifyCalls, 2);
      assert.equal(rec.sp_code, '1000');
    } finally {
      globalThis.fetch = origFetch;
      shurjopay.clearTokenCache();
    }
  });
});

/* ── N3: Comma-separated CLIENT_URL splitting ─────────────────────────── */




test('N3: primaryClientUrl and verifyUrl split comma-separated CLIENT_URL', async () => {
  await withEnv({ PUBLIC_APP_URL: undefined, CLIENT_URL: 'https://alokdaar.app/ , http://localhost:5173' }, async () => {
    assert.equal(donationsService.primaryClientUrl(), 'https://alokdaar.app');
    assert.equal(disbService.verifyUrl('abc123'), 'https://alokdaar.app/verify/award/abc123');
  });
});

/* ── N5: settleShurjopay() rejects NaN amount ─────────────────────────── */




test('N5: settleShurjopay() rejects missing/non-numeric record.amount', async () => {
  const origFetch = globalThis.fetch;
  shurjopay.clearTokenCache();

  await withEnv({ SHURJOPAY_USERNAME: 'u', SHURJOPAY_PASSWORD: 'p' }, async () => {
    globalThis.fetch = async (url) => {
      if (String(url).includes('/api/get_token')) {
        return { ok: true, status: 200, json: async () => ({ token: 't', store_id: 1, expires_in: 900 }) };
      }
      return { ok: true, status: 200, json: async () => ([{ sp_code: '1000', order_id: 'SP1', customer_order_id: 'T1', amount: 'NaN', currency: 'BDT' }]) };
    };

    // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
    try {
      // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
      await withMockDb({
        queryFn: async () => ({ rows: [{ id: 1, tran_id: 'T1', amount: '500', tip_amount: '0', status: 'pending' }] }),
      }, async () => {
        // Run the real code: donationsService.settleShurjopay().
        const res = await donationsService.settleShurjopay('SP1');
        assert.equal(res.status, 'pending');
      });
    } finally {
      globalThis.fetch = origFetch;
      shurjopay.clearTokenCache();
    }
  });
});

/* ── N8: Guest receipt & renewal allowed even when another user signed in */




test('N8: receipt() and renewalInfo() accept valid guest tran_id/token even when req.user is signed in', async () => {
  const guestDonation = {
    id: 10, donor_id: null, tran_id: 'GUEST-TRAN-1', status: 'confirmed',
    amount: '500', tip_amount: '0', recurring: true, recurring_state: 'active',
    donor_name: 'Guest', donor_email: 'g@e.co', program_title: 'Prog',
    receipt_no: 'RCP-2026-000010', confirmed_at: '2026-01-31T10:00:00Z',
    last_paid_at: '2026-01-31T10:00:00Z', months_paid: 1, program_status: 'open',
  };

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({ queryFn: async () => ({ rows: [guestDonation] }) }, async () => {
    const otherUser = { id: 999, role: 'student' };
    const rec = await donationsService.receipt(otherUser, 10, { format: 'json', tranId: 'GUEST-TRAN-1' });
    assert.equal(rec.receipt.receipt_no, 'RCP-2026-000010');

    // Run the real code: donationsService.renewalInfo().
    const ren = await donationsService.renewalInfo(otherUser, 10, 'GUEST-TRAN-1');
    assert.equal(ren.series.id, 10);

    // Also verify N10 month-end clamping: 2026-01-31 + 1 month -> 2026-02-28
    assert.equal(ren.series.next_due_at.toISOString(), '2026-02-28T10:00:00.000Z');
  });
});

/* ── N10: addOneMonthClamped leap year & month-end handling ───────────── */




test('N10: addOneMonthClamped matches Postgres interval 1 month', () => {
  assert.equal(donationsService.addOneMonthClamped('2026-01-31T12:00:00.000Z').toISOString(), '2026-02-28T12:00:00.000Z');
  assert.equal(donationsService.addOneMonthClamped('2024-01-31T12:00:00.000Z').toISOString(), '2024-02-29T12:00:00.000Z');
  assert.equal(donationsService.addOneMonthClamped('2026-03-31T12:00:00.000Z').toISOString(), '2026-04-30T12:00:00.000Z');
});

/* ── N11 & N12: scholarList program_id scoping & repeatable-read verify ─ */




test('N11: scholarList() scopes totals.disbursed by program_id', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async (sql) => {
      if (sql.includes('FROM programs p') && sql.includes('still_scheduled')) {
        return {
          rows: [
            { id: 2, title: 'P2', total_fund: '10000', fund_disbursed: '1000', still_scheduled: '2000', scholars: 1 },
            { id: 3, title: 'P3', total_fund: '20000', fund_disbursed: '9000', still_scheduled: '0', scholars: 2 },
          ],
        };
      }

      return { rows: [{ application_id: 1, program_id: 2, installments: 3, overdue: 0, unconfirmed: 0, amount_paid: '1000', amount_scheduled: '3000', terminated: false }] };
    },
  }, async () => {
    // Run the real code: disbService.scholarList().
    const scoped = await disbService.scholarList({ id: 9, role: 'provider' }, { program_id: 2 });
    assert.equal(scoped.totals.disbursed, 1000);
    assert.equal(scoped.funds.length, 2); // keeps full list for filter dropdown

    // Run the real code: disbService.scholarList().
    const all = await disbService.scholarList({ id: 9, role: 'provider' }, {});
    assert.equal(all.totals.disbursed, 10000);
  });
});

/* ── N7, #65, #69, #74: Additional service & repo checks ──────────────── */




test('N7: editInstallment locks FOR UPDATE + checks approved/scheduled; addInstallment blocks terminated & maps 23505', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  const editClient = {
    query: async (sql) => {
      if (sql.includes('FROM installments i')) {
        assert.match(sql, /FOR UPDATE OF i/);
        return { rows: [{ id: 1, provider_id: 9, application_status: 'withdrawn', status: 'scheduled' }] };
      }

      return { rows: [] };
    },
    release: () => {},
  };

  await withMockDb({ connectFn: async () => editClient }, async () => {
    // This must be refused with NOT_APPROVED.
    await assert.rejects(
      () => disbService.editInstallment({ id: 9, role: 'provider' }, 1, { amount: 2000 }),
      (e) => e.status === 409 && e.code === 'NOT_APPROVED',
    );
  });

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  const termClient = {
    query: async (sql) => {
      if (sql.includes('FROM applications a')) {
        assert.match(sql, /FOR UPDATE OF a/);
        return { rows: [{ id: 5, provider_id: 9, status: 'approved', renewal_terminated: true }] };
      }

      return { rows: [] };
    },
    release: () => {},
  };

  await withMockDb({ connectFn: async () => termClient }, async () => {
    // This must be refused with SCHOLARSHIP_TERMINATED.
    await assert.rejects(
      () => disbService.addInstallment({ id: 9, role: 'provider' }, 5, { amount: 1000, due_date: '2099-06-01' }),
      (e) => e.status === 409 && e.code === 'SCHOLARSHIP_TERMINATED',
    );
  });

  // Pretend database: it gives fixed answers, so no real database is needed.
  const raceClient = {
    query: async (sql) => {
      if (sql.includes('FROM applications a')) {
        return { rows: [{ id: 5, provider_id: 9, student_id: 3, program_title: 'P', status: 'approved', renewal_terminated: false }] };
      }
      if (sql.includes('COALESCE(max(seq)')) return { rows: [{ cnt: 2, max_seq: 2 }] };
      if (sql.includes('INSERT INTO installments')) throw Object.assign(new Error('dup'), { code: '23505' });
      return { rows: [] };
    },
    release: () => {},
  };

  await withMockDb({ connectFn: async () => raceClient }, async () => {
    // This must be refused with CONFLICT.
    await assert.rejects(
      () => disbService.addInstallment({ id: 9, role: 'provider' }, 5, { amount: 1000, due_date: '2099-06-01' }),
      (e) => e.status === 409 && e.code === 'CONFLICT',
    );
  });
});




test('#69 & #74: listMine fetches unpaginated recurring+summary; publicLedger honors program_id', async () => {
  const seen = [];

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  await withMockDb({
    queryFn: async (sql, params) => {
      seen.push({ sql, params });
      if (sql.includes('total_given')) return { rows: [{ total_given: '2500', confirmed_count: 5, programmes_count: 2 }] };
      if (sql.includes("recurring_state IN ('active', 'paused')")) {
        return { rows: [{ id: 99, status: 'confirmed', recurring: true, recurring_state: 'active', amount: '500' }] };
      }
      return { rows: [] };
    },
  }, async () => {
    // Run the real code: donationsService.listMine().
    const mine = await donationsService.listMine({ id: 7 }, { page: 2, limit: 20 });
    assert.equal(mine.recurring.length, 1);
    assert.equal(mine.summary.total_given, 2500);
    assert.equal(mine.summary.confirmed_count, 5);

    await disbService.publicLedger({ program_id: 42, page: 1, limit: 8 });
    const pubQ = seen.find((q) => q.sql.includes('hash_prefix'));

    // Check the result.
    assert.match(pubQ.sql, /a\.program_id = \$1/);
    assert.equal(pubQ.params[0], 42);
  });
});




test('N12: verify() reads ledger_entries and disbursements inside one REPEATABLE READ READ ONLY tx', async () => {
  const statements = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const mockClient = {
    query: async (sql) => {
      statements.push(sql.trim());
      return { rows: [] };
    },
    release: () => {},
  };

  await withMockDb({ connectFn: async () => mockClient }, async () => {
    // Run the real code: disbService.verify().
    const res = await disbService.verify({ id: 1, role: 'admin' });
    assert.equal(res.ok, true);
    assert.equal(statements[0], 'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    assert.match(statements[1], /FROM ledger_entries/);
    assert.match(statements[2], /FROM disbursements/);
    assert.equal(statements[3], 'COMMIT');
  });
});

/* ── N13: receiptPdf handles long wrapped programme titles cleanly ────── */




test('N13: receiptPdf generates valid PDF for long wrapped programme titles', async () => {
  // Run the real code: donationsService.receiptPdf().
  const buf = await donationsService.receiptPdf({
    receipt_no: 'RCP-2026-000123',
    issued_at: '2026-06-01T10:00:00Z',
    donor: 'Ayesha Rahman',
    email: 'ayesha@example.com',
    program: 'Comprehensive Undergraduate STEM & Vocational Education Support Scholarship for Rural Women in Kurigram, Rangpur, and Dinajpur Districts (2026 Cohort)',
    type: 'Monthly recurring',
    amount: 5000,
    tip_amount: 250,
    total: 5250,
    transaction_ref: 'ALOK-1700000000000-abcd1234',
    confirmed_at: '2026-06-01T10:00:00Z',
    gateway: 'shurjopay',
  });

  assert.ok(Buffer.isBuffer(buf) && buf.length > 1000);
  assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
});




test('addInstallment refuses a due date before today', async () => {
  // This must be refused with DUE_DATE_IN_PAST.
  await assert.rejects(
    () => disbService.addInstallment({ id: 9, role: 'provider' }, 5, { amount: 1000, due_date: '2020-01-01' }),
    (e) => e.status === 400 && e.code === 'DUE_DATE_IN_PAST',
  );
});
