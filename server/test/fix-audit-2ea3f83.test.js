import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/config/db.js';
import * as cloudinary from '../src/services/cloudinary.js';
import * as ocr from '../src/services/ocr.js';
import * as shurjopay from '../src/services/shurjopay.js';
import * as donationService from '../src/modules/donations/service.js';
import * as donationRepo from '../src/modules/donations/repository.js';
import * as authService from '../src/modules/auth/service.js';
import { verifyOtpSchema } from '../src/modules/auth/schemas.js';
import { hashOtp, hashPassword } from '../src/utils/crypto.js';
import { sweepStuckProcessing } from '../src/modules/documents/service.js';
import * as discoveryRepo from '../src/modules/discovery/repository.js';
import * as ticketRepo from '../src/modules/tickets/repository.js';
import * as ticketService from '../src/modules/tickets/service.js';
import { attachmentSchema } from '../src/modules/tickets/routes.js';
import { restoreSession } from '../../client/src/common/auth/restoreSession.js';
import * as gemini from '../src/services/gemini.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const origQuery = pool.query.bind(pool);
const origConnect = pool.connect.bind(pool);
const origFetch = globalThis.fetch;




const ENV_KEYS = [
  'NODE_ENV', 'OCR_PROVIDER', 'GOOGLE_VISION_API_KEY',
  'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
  'SHURJOPAY_USERNAME', 'SHURJOPAY_PASSWORD', 'SHURJOPAY_PREFIX', 'SHURJOPAY_SANDBOX',
  'GEMINI_API_KEY', 'GEMINI_MODEL',
];




let savedEnv;




beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
});




afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }

  pool.query = origQuery;
  pool.connect = origConnect;
  globalThis.fetch = origFetch;
});




function makeFakeClient(handler) {
  const queries = [];

  return {
    queries,
    async query(sql, params) {
      queries.push({ sql: String(sql), params });
      return handler ? handler(String(sql), params, queries) : { rows: [], rowCount: 0 };
    },
    release() {},
  };
}

/* ── #1: Anonymous donors cannot be identified by the provider ──────── */




// ============================================================================
// TESTS FOR PROBLEMS FOUND IN THE CODE AUDIT
// CODE SEGMENT 443 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#1: providerReceived omits tran_id from JSON and CSV (uses receipt_no)', async () => {
  const seenSql = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    seenSql.push(String(sql));

    return {
      rows: [{
        id: 10,
        confirmed_at: '2026-12-18T10:00:00Z',
        amount: 5000,
        recurring: false,
        monthly: false,
        receipt_no: 'RCP-2026-000010',
        program_id: 2,
        program_title: 'STEM Grant',
        donor_name: null,
        donor_email: null,
        total_count: '1',
        sum_amount: '5000',
        sum_recurring: '0',
        count_recurring: '0',
      }],
    };
  };

  // Run the real code: donationService.providerReceived().
  const jsonOut = await donationService.providerReceived({ id: 5, role: 'provider' }, { page: 1, limit: 20, format: 'json' });
  assert.ok(!seenSql[0].includes('d.tran_id'), 'SQL must not select d.tran_id for providers');
  assert.equal('tran_id' in jsonOut.items[0], false);
  assert.equal(jsonOut.items[0].receipt_no, 'RCP-2026-000010');

  // Run the real code: donationService.providerReceived().
  const csvOut = await donationService.providerReceived({ id: 5, role: 'provider' }, { page: 1, limit: 20, format: 'csv' });
  assert.match(csvOut.csv, /RCP-2026-000010/);
  assert.doesNotMatch(csvOut.csv, /ALOK-/);
});




test('#1: receipt hides anonymous donor email when caller holds only tran_id', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async () => ({
    rows: [{
      id: 10,
      donor_id: 99,
      anonymous: true,
      status: 'confirmed',
      tran_id: 'ALOK-SECRET-123',
      receipt_no: 'RCP-2026-000010',
      receipt_issued_at: '2026-12-18T10:00:00Z',
      account_name: 'Secret Donor',
      account_email: 'secret@example.com',
      donor_name: 'Secret Donor',
      donor_email: 'secret@example.com',
      amount: 1000,
      tip_amount: 50,
      program_title: 'STEM Grant',
      recurring: false,
      renewal_of: null,
      confirmed_at: '2026-12-18T10:00:00Z',
      gateway_payload: { provider: 'shurjopay' },
    }],
  });

  // Caller with only tran_id (e.g. not the owner/admin)
  const guestView = await donationService.receipt(null, 10, { tranId: 'ALOK-SECRET-123' });
  assert.equal(guestView.receipt.donor, 'Anonymous donor');
  assert.equal(guestView.receipt.email, null);

  // Actual owner still receives their own email
  const ownerView = await donationService.receipt({ id: 99, role: 'donor' }, 10);
  assert.equal(ownerView.receipt.email, 'secret@example.com');

  // Admin still receives the email
  const adminView = await donationService.receipt({ id: 1, role: 'admin' }, 10);
  assert.equal(adminView.receipt.email, 'secret@example.com');
});

/* ── #2: ShurjoPay pending reconciliation job ───────────────────────── */




test('#2: reconcilePendingShurjopay settles paid orders idempotently and never fails on transient error', async () => {
  process.env.SHURJOPAY_USERNAME = 'u';
  process.env.SHURJOPAY_PASSWORD = 'p';
  process.env.SHURJOPAY_PREFIX = 'NOK';
  process.env.SHURJOPAY_SANDBOX = 'true';

  let fundAdds = 0;
  let markedFailed = 0;
  let confirmed = false;

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    const s = String(sql);
    if (s.includes("gateway_payload->>'sp_order_id' IS NOT NULL")) {
      return { rows: [{ id: 21, tran_id: 'ALOK-21', sp_order_id: 'SP-21' }, { id: 22, tran_id: 'ALOK-22', sp_order_id: 'SP-22' }] };
    }

    if (s.includes('WHERE tran_id = $1')) {
      return {
        rows: [{
          id: 21, program_id: 5, donor_id: null, amount: 500, tip_amount: 0,
          tran_id: 'ALOK-21', status: confirmed ? 'confirmed' : 'pending',
          recurring: false, anonymous: false,
        }],
      };
    }

    if (s.includes("SET status = 'failed'")) {
      markedFailed += 1;
      return { rows: [] };
    }

    return { rows: [], rowCount: 0 };
  };

  pool.connect = async () => makeFakeClient((sql) => {
    if (sql.includes("SET status = 'confirmed'")) {
      if (confirmed) return { rows: [] };
      confirmed = true;
      return { rows: [{ id: 21, status: 'confirmed' }] };
    }

    if (sql.includes('fund_raised = fund_raised +')) {
      fundAdds += 1;
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  });

  // Mock ShurjoPay auth + verify: SP-21 paid, SP-22 throws network error
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/get_token')) {
      return new Response(JSON.stringify({ token: 'tok', store_id: '1' }), { status: 200 });
    }

    if (u.includes('/verification')) {
      const body = JSON.parse(init.body || '{}');
      if (body.order_id === 'SP-22') throw new Error('network timeout');
      return new Response(JSON.stringify([{
        order_id: 'SP-21', customer_order_id: 'ALOK-21', sp_code: '1000', amount: '500', currency: 'BDT',
      }]), { status: 200 });
    }

    return new Response('{}', { status: 200 });
  };

  // Check the result.
  assert.equal(shurjopay.isConfigured(), true);
  const run1 = await donationService.reconcilePendingShurjopay();
  assert.deepEqual(run1, { checked: 2, confirmed: 1, failed: 0, errors: 1 });
  assert.equal(fundAdds, 1);
  assert.equal(markedFailed, 0);

  // Running twice never adds the money a second time
  const run2 = await donationService.reconcilePendingShurjopay();
  assert.equal(run2.confirmed, 1);
  assert.equal(fundAdds, 1);
});

/* ── #3 & #4: Cloudinary private uploads, overwrite=false, signed URLs ─ */




test('#3 & #4: signUpload sets overwrite=false and type=private; signedDownloadUrl expires_at is signed', () => {
  process.env.CLOUDINARY_CLOUD_NAME = 'demo';
  process.env.CLOUDINARY_API_KEY = 'key';
  process.env.CLOUDINARY_API_SECRET = 'secret';

  const signed = cloudinary.signUpload({ folder: 'alokdaar/documents/7', publicId: 'doc_7_transcript_1' });

  // Check the result.
  assert.equal(signed.fields.overwrite, 'false');
  assert.equal(signed.fields.type, 'private');
  assert.ok(signed.fields.signature);

  const dl = new URL(cloudinary.signedDownloadUrl('alokdaar/documents/7/doc_7_transcript_1', {
    format: 'pdf', expiresInSeconds: 300, attachment: false,
  }));

  // Check the result.
  assert.equal(dl.pathname, '/v1_1/demo/image/download');
  assert.equal(dl.searchParams.get('type'), 'private');
  assert.equal(dl.searchParams.get('attachment'), 'false');
  assert.ok(Number(dl.searchParams.get('expires_at')) > Math.floor(Date.now() / 1000));
  assert.ok(dl.searchParams.get('signature'));

  const ocrPriv = cloudinary.ocrUrlFor('alokdaar/documents/7/doc_7_transcript_1', 1, { privateAsset: true });

  // Check the result.
  assert.match(ocrPriv, /\/image\/private\/s--[A-Za-z0-9_-]{8}--\/pg_1,w_2000,c_limit\//);
});




test('#4: verifyUploadedAsset rejects missing, oversized, and disallowed formats', async () => {
  process.env.CLOUDINARY_CLOUD_NAME = 'demo';
  process.env.CLOUDINARY_API_KEY = 'key';
  process.env.CLOUDINARY_API_SECRET = 'secret';

  globalThis.fetch = async () => new Response('{}', { status: 404 });

  // Check the result.
  await assert.rejects(
    cloudinary.verifyUploadedAsset('alokdaar/documents/7/missing'),
    (e) => e.code === 'FILE_NOT_FOUND' && e.status === 400,
  );

  globalThis.fetch = async () => new Response(JSON.stringify({ bytes: 9 * 1024 * 1024, format: 'pdf' }), { status: 200 });

  // Check the result.
  await assert.rejects(
    cloudinary.verifyUploadedAsset('alokdaar/documents/7/big'),
    (e) => e.code === 'FILE_TOO_LARGE' && e.status === 400,
  );

  globalThis.fetch = async () => new Response(JSON.stringify({ bytes: 1000, format: 'svg' }), { status: 200 });

  // Check the result.
  await assert.rejects(
    cloudinary.verifyUploadedAsset('alokdaar/documents/7/bad'),
    (e) => e.code === 'INVALID_FILE_TYPE' && e.status === 400,
  );
});

/* ── #5: verifyOtp requires password matching the signup ────────────── */




test('#5: verifyOtpSchema requires password and verifyOtp rejects mismatched password', async () => {
  assert.equal(verifyOtpSchema.safeParse({ email: 'a@b.com', otp: '123456' }).success, false);
  assert.equal(verifyOtpSchema.safeParse({ email: 'a@b.com', otp: '123456', password: 'Password123!' }).success, true);

  const attackerHash = await hashPassword('attacker-pass-1');

  const fakeUser = {
    id: 5,
    email: 'victim@example.com',
    email_verified: false,
    password_hash: attackerHash,
    otp_hash: hashOtp('654321'),
    otp_expires_at: new Date(Date.now() + 60_000).toISOString(),
    otp_attempts: 0,
  };

  let verifiedCalled = false;

  const repo = {
    withTransaction: (fn) => fn({}),
    findUserByEmailForUpdate: async () => fakeUser,
    incrementOtpAttempts: async () => 1,
    clearOtp: async () => {},
    clearOtpAndMarkVerified: async () => { verifiedCalled = true; },
    findUserById: async () => fakeUser,
  };

  // Check the result.
  await assert.rejects(
    authService.verifyOtp({ email: 'victim@example.com', otp: '654321', password: 'victim-password' }, repo),
    (e) => e.code === 'OTP_INVALID' && e.status === 400,
  );

  assert.equal(verifiedCalled, false);

  // Run the real code: authService.verifyOtp().
  const ok = await authService.verifyOtp({ email: 'victim@example.com', otp: '654321', password: 'attacker-pass-1' }, repo);
  assert.equal(verifiedCalled, true);
  assert.equal(ok.user.email, 'victim@example.com');
});

/* ── #6: Demo dev OCR disabled in production ────────────────────────── */




test('#6: OCR never falls back to dev in production (returns provider=none and empty fields)', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.OCR_PROVIDER;
  delete process.env.GOOGLE_VISION_API_KEY;

  // Check the result.
  assert.equal(ocr.provider(), 'none');
  assert.equal(ocr.isConfigured(), false);

  const res = await ocr.extract({
    kind: 'transcript',
    fileUrl: 'https://dev.alokdaar.local/x.pdf',
    profile: { name: 'Real Student', cgpa: 3.9 },
  });

  // Check the result.
  assert.deepEqual(res, { provider: 'none', fields: {} });

  // Even explicit OCR_PROVIDER=dev is blocked in production
  process.env.OCR_PROVIDER = 'dev';
  assert.equal(ocr.provider(), 'none');
});

/* ── #7: Stuck processing document sweep ────────────────────────────── */




test('#7: sweepStuckProcessing moves long-stuck docs to pending for manual review', async () => {
  const events = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql, params) => {
    const s = String(sql);
    if (s.includes("status = 'processing' AND superseded_at IS NULL")) {
      return { rows: [{ id: 88, student_id: 7, kind: 'transcript', updated_at: new Date(Date.now() - 120 * 60_000).toISOString() }] };
    }
    if (s.includes('SET ocr_provider =')) {
      return { rows: [{ id: 88, status: 'pending' }] };
    }

    if (s.includes('INSERT INTO document_events')) {
      events.push(params);
      return { rows: [] };
    }

    return { rows: [] };
  };

  const out = await sweepStuckProcessing();

  // Check the result.
  assert.deepEqual(out, { checked: 1, recovered: 1 });
  assert.equal(events[0][4], 'ocr_timeout_manual_review');
});

/* ── #9: Editing statement clears cached ai_summary ─────────────────── */




test('#9: saveStatement clears ai_summary when statement changes', async () => {
  let capturedSql = '';

  const fake = makeFakeClient((sql) => {
    capturedSql = sql;
    return { rows: [{ id: 1, statement: 'new', status: 'submitted', summary_cleared: true }] };
  });

  await discoveryRepo.saveStatement(1, 'new', fake);
  assert.match(capturedSql, /ai_summary = CASE WHEN statement IS DISTINCT FROM \$2 THEN NULL ELSE ai_summary END/);
});

/* ── #10: Monthly reminder SQL repeats after a missed month ─────────── */




test('#10: dueRecurringSeries compares GREATEST(last_paid_at, last_reminded_at) + 1 month', async () => {
  let sqlSeen = '';

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    sqlSeen = String(sql);
    return { rows: [] };
  };

  await donationRepo.dueRecurringSeries();
  assert.match(sqlSeen, /GREATEST\(s\.last_paid_at, s\.last_reminded_at\) \+ interval '1 month' <= now\(\)/);
});

/* ── #13: Drafts excluded & scoring_config hidden from students ─────── */




test('#13: campaignDetail excludes drafts and programForStudent excludes drafts + scoring_config', async () => {
  const queries = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    queries.push(String(sql));
    return { rows: [] };
  };

  await donationRepo.campaignDetail(42);
  await discoveryRepo.programForStudent(7, 42);

  // Check the result.
  assert.match(queries[0], /p\.status <> 'draft'/);
  assert.match(queries[1], /p\.status <> 'draft' OR a\.id IS NOT NULL/);
  assert.doesNotMatch(queries[1], /SELECT p\.\*/);
  assert.doesNotMatch(queries[1], /scoring_config/);
});

/* ── Low: Ticket resolved_at cleared on reopen ──────────────────────── */




test('Low: ticket setStatus clears resolved_at when reopened', async () => {
  let sqlSeen = '';

  const fake = makeFakeClient((sql) => {
    sqlSeen = sql;
    return { rows: [{ id: 3, status: 'open', resolved_at: null }] };
  });

  await ticketRepo.setStatus(fake, 3, 'open');
  assert.match(sqlSeen, /ELSE NULL/);
});

/* ── Low: Gemini sends API key in header, not URL ───────────────────── */




test('Low: Gemini sends API key in x-goog-api-key header, never in the URL', async () => {
  process.env.GEMINI_API_KEY = 'super-secret-gemini-key';
  let seenUrl = '';
  let seenHeader = '';

  globalThis.fetch = async (url, init) => {
    seenUrl = String(url);
    seenHeader = init?.headers?.['x-goog-api-key'] || '';
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }), { status: 200 });
  };

  await gemini.generate('hello');

  // Check the result.
  assert.ok(!seenUrl.includes('super-secret-gemini-key'));
  assert.equal(seenHeader, 'super-secret-gemini-key');
});

/* ── Follow-up: ticket attachments, reconcile queue, session restore ── */




function mockTicketDb({ doc, stored = [] }) {
  const inserted = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    const s = String(sql);
    if (s.includes('FROM documents WHERE id = ANY')) return { rows: doc ? [doc] : [] };
    if (s.includes('FROM tickets t')) return { rows: [{ id: 3, user_id: 7, status: 'open' }] };
    if (s.includes('FROM ticket_messages m')) return { rows: [{ id: 1, attachments: stored }] };
    return { rows: [], rowCount: 0 };
  };

  pool.connect = async () => makeFakeClient((sql, params) => {
    if (sql.includes('INSERT INTO ticket_messages')) {
      inserted.push(JSON.parse(params[4]));
      return { rows: [{ id: 1 }] };
    }

    return { rows: [], rowCount: 0 };
  });

  return inserted;
}




test('tickets: a vault attachment is stored by document id, never as an expiring link', async () => {
  const parsed = attachmentSchema.parse({ document_id: 12, url: 'https://example.org/x.pdf', name: 'spoofed' });
  assert.deepEqual(parsed, { document_id: 12 });
  const inserted = mockTicketDb({ doc: { id: '12', student_id: '7', file_name: 'nid.pdf', available: true } });
  await ticketService.reply({ id: 7, role: 'student' }, 3, { body: 'hi', attachments: [parsed] });
  assert.deepEqual(inserted, [[{ document_id: 12, name: 'nid.pdf' }]]);
});




test('tickets: a foreign, deleted or unknown document cannot be attached', async () => {
  for (const doc of [
    { id: 12, student_id: 8, file_name: 'a.pdf', available: true },
    { id: 12, student_id: 7, file_name: 'a.pdf', available: false },
    null,
  ]) {
    const inserted = mockTicketDb({ doc });

    // This must be refused with INVALID_ATTACHMENT.
    await assert.rejects(
      ticketService.reply({ id: 7, role: 'student' }, 3, { body: 'hi', attachments: [{ document_id: 12 }] }),
      { code: 'INVALID_ATTACHMENT', status: 400 },
    );

    assert.equal(inserted.length, 0);
  }
});




test('tickets: the thread flags replaced files and keeps old plain links', async () => {
  const stored = [{ document_id: 12, name: 'nid.pdf' }, { name: 'old.pdf', url: 'https://example.org/old.pdf' }];
  mockTicketDb({ stored, doc: { id: '12', student_id: 7, available: false } });

  // Run the real code: ticketService.getTicket().
  const { messages } = await ticketService.getTicket({ id: 7, role: 'student' }, 3);
  assert.deepEqual(messages[0].attachments, [{ ...stored[0], available: false }, stored[1]]);
});




test('ShurjoPay reconcile: abandoned orders take turns, so a later paid order is reached', async () => {
  process.env.SHURJOPAY_USERNAME = 'u';
  process.env.SHURJOPAY_PASSWORD = 'p';

  // 3 pending orders, 2 checked per run; the database mock orders by updated_at like the query.
  const orders = [1, 2, 3].map((id) => ({ id, sp_order_id: `SP-${id}`, updated_at: id }));
  let clock = 100;

  // Pretend database: it gives fixed answers, so no real database is needed. The check runs inside it.
  pool.query = async (sql, params) => {
    const s = String(sql);

    if (s.includes("gateway_payload->>'sp_order_id' IS NOT NULL")) {
      assert.match(s, /ORDER BY \(created_at > now\(\) - interval '1 day'\) DESC, updated_at ASC/);
      return { rows: [...orders].sort((a, b) => a.updated_at - b.updated_at).slice(0, params[0]) };
    }

    if (s.includes('UPDATE donations SET updated_at')) {
      orders.find((o) => o.id === params[0]).updated_at = clock += 1;
    }
    return { rows: [], rowCount: 0 };
  };

  const seen = [];

  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/get_token')) return new Response(JSON.stringify({ token: 't', store_id: '1' }), { status: 200 });
    seen.push(JSON.parse(init.body).order_id);
    throw new Error('gateway down');
  };

  await donationService.reconcilePendingShurjopay({ limit: 2 });

  // Check the result.
  assert.equal(seen.includes('SP-3'), false);
  await donationService.reconcilePendingShurjopay({ limit: 2 });
  assert.equal(seen.includes('SP-3'), true);
});




test('session restore: only an auth failure signs out; other errors are retried', async () => {
  const isAuth = (e) => e.status === 401;


  const run = (results) => {
    let calls = 0;


    const refresh = async () => {
      const r = results[Math.min(calls, results.length - 1)];
      calls += 1;
      if (r.status) throw r;
      return r;
    };


    return restoreSession(refresh, isAuth, { delays: [1, 1], sleep: async () => {} }).then((out) => ({ ...out, calls }));
  };


  // Check the result.
  assert.deepEqual(await run([{ status: 401 }]), { status: 'signedOut', calls: 1 });
  assert.deepEqual(await run([{ status: 503 }, { user: { id: 1 } }]), { status: 'signedIn', user: { id: 1 }, calls: 2 });
  assert.deepEqual(await run([{ status: 503 }]), { status: 'unavailable', calls: 3 });
});
