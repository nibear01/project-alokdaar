import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-access-secret-value-for-unit-tests';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-value-for-unit-tests';

import { signRefreshToken, verifyRefreshToken } from '../src/utils/tokens.js';
import { hashOtp, hashToken } from '../src/utils/crypto.js';
import * as authService from '../src/modules/auth/service.js';
import { requireAllowedOrigin } from '../src/modules/auth/routes.js';
import { listActiveSessions } from '../src/modules/auth/repository.js';
import { errorHandler } from '../src/middleware/error.js';
import { notify } from '../src/lib/notify.js';
import { MIGRATE_LOCK_ID, runMigrations } from '../src/db/migrate.js';
import { providerProfileSchema, pickOrgUpdateKeys } from '../src/modules/profiles/providerProfile.js';
import { isValidCalendarDate, requestSchema, splitChanges } from '../src/modules/profiles/changeRequests.js';
import { onboardingSchema, runOnboarding } from '../src/modules/profiles/onboarding.js';
import { planProfileUpdate } from '../src/modules/profiles/routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));




function makeTxRepo(overrides = {}) {
  return {
    withTransaction: async (fn) => fn({}),
    ...overrides,
  };
}

// ── #4: Auth OTP PII disclosure & enumeration ──────────────────────────────




// ============================================================================
// TESTS FOR LOGIN, EMAIL CODES AND SESSIONS
// CODE SEGMENT 444 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#4: verifyOtp returns generic error for unknown and already-verified emails without leaking PII', async () => {
  const unknownRepo = makeTxRepo({
    findUserByEmailForUpdate: async () => null,
  });
  let unknownErr;

  try {
    await authService.verifyOtp({ email: 'nobody@example.com', otp: '123456' }, unknownRepo);
  } catch (e) {
    unknownErr = e;
  }

  // Check the result.
  assert.equal(unknownErr?.status, 400);
  assert.equal(unknownErr?.code, 'OTP_INVALID');
  assert.equal(unknownErr?.details, undefined);

  const verifiedRepo = makeTxRepo({
    findUserByEmailForUpdate: async () => ({
      id: 99,
      name: 'Secret Name',
      email: 'verified@example.com',
      phone: '+8801711000000',
      role: 'admin',
      email_verified: true,
      otp_hash: null,
      otp_expires_at: null,
      otp_attempts: 0,
    }),
  });

  let verifiedErr;

  try {
    await authService.verifyOtp({ email: 'verified@example.com', otp: '000000' }, verifiedRepo);
  } catch (e) {
    verifiedErr = e;
  }

  // Check the result.
  assert.equal(verifiedErr?.status, 400);
  assert.equal(verifiedErr?.code, 'OTP_INVALID');
  assert.equal(verifiedErr?.message, unknownErr.message);
  assert.equal(verifiedErr?.details, undefined);
});




test('#4: resendOtp returns identical { sent: true } for non-existent and already-verified accounts', async () => {
  // Run the real code: authService.resendOtp().
  const r1 = await authService.resendOtp({ email: 'nobody@example.com' }, {}, {
    findUserByEmail: async () => null,
  });

  // Run the real code: authService.resendOtp().
  const r2 = await authService.resendOtp({ email: 'verified@example.com' }, {}, {
    findUserByEmail: async () => ({ id: 1, email: 'verified@example.com', email_verified: true }),
    setOtp: async () => { throw new Error('must not issue OTP for already-verified user'); },
  });

  // Check the result.
  assert.deepEqual(r1, { sent: true });
  assert.deepEqual(r2, { sent: true });
});

// ── #5: Refresh token jti + row-locked grace window + real TOKEN_REUSE ─────




test('#5: signRefreshToken emits unique jti values on same-millisecond calls', () => {
  const t1 = signRefreshToken(42, '11111111-1111-4111-8111-111111111111');
  const t2 = signRefreshToken(42, '11111111-1111-4111-8111-111111111111');
  assert.notEqual(t1, t2);
  const p1 = verifyRefreshToken(t1);
  const p2 = verifyRefreshToken(t2);
  assert.ok(p1.jti && p2.jti);
  assert.notEqual(p1.jti, p2.jti);
});




test('#5: refresh rotates token, permits previous hash within 15s grace window, and revokes all on late reuse', async () => {
  const sid = '22222222-2222-4222-8222-222222222222';
  const user = { id: 7, role: 'student', name: 'Nusrat', email: 'n@example.com', email_verified: true };
  const t0 = signRefreshToken(user.id, sid);

  const session = {
    id: sid,
    user_id: user.id,
    refresh_token_hash: hashToken(t0),
    prev_refresh_token_hash: null,
    rotated_at: null,
    revoked_at: null,
    expires_at: new Date(Date.now() + 7 * 86400_000),
  };

  let revokedAllCount = 0;

  const repo = makeTxRepo({
    findSessionByIdForUpdate: async (id) => (id === sid ? { ...session } : null),
    findUserById: async (id) => (id === user.id ? user : null),
    touchSession: async (_id, newHash, newExp) => {
      session.prev_refresh_token_hash = session.refresh_token_hash;
      session.refresh_token_hash = newHash;
      session.rotated_at = new Date();
      session.expires_at = newExp;
    },
    markSessionUsed: async () => {},
    revokeSession: async () => { session.revoked_at = new Date(); },
    revokeAllUserSessions: async () => { revokedAllCount += 1; return 2; },
  });

  // Tab 1 rotates T0 → T1
  const res1 = await authService.refresh(t0, {}, repo);
  assert.ok(res1.accessToken);
  assert.ok(res1.refreshToken && res1.refreshToken !== t0);
  const t1 = res1.refreshToken;

  // Tab 2 arrives within 15s grace window with T0 → succeeds without rotating cookie or triggering TOKEN_REUSE
  const res2 = await authService.refresh(t0, {}, repo);
  assert.ok(res2.accessToken);
  assert.equal(res2.refreshToken, null);
  assert.equal(revokedAllCount, 0);
  assert.equal(session.revoked_at, null);

  // T1 is still the active current refresh token
  assert.equal(session.refresh_token_hash, hashToken(t1));

  // Replay of T0 AFTER the 15s grace window → triggers TOKEN_REUSE and revokes all sessions
  session.rotated_at = new Date(Date.now() - authService.REFRESH_GRACE_MS - 1000);

  await assert.rejects(
    authService.refresh(t0, {}, repo),
    (e) => e.status === 401 && e.code === 'TOKEN_REUSE',
  );

  assert.equal(revokedAllCount, 1);
  assert.ok(session.revoked_at);
});

// ── #32: Partial PUT /api/me/provider-profile preserves omitted fields ─────




test('#32: providerProfileSchema partial payload never turns omitted fields into null', () => {
  const raw = { about: 'Helping students in Kurigram' };
  const parsed = providerProfileSchema.safeParse(raw);

  // Check the result.
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.about, 'Helping students in Kurigram');
  assert.equal(parsed.data.district, undefined);
  assert.equal(parsed.data.website, undefined);
  assert.equal(parsed.data.org_type, undefined);
  assert.deepEqual(pickOrgUpdateKeys(raw, parsed.data), ['about']);

  // Explicitly clearing fields still converts '' → null and includes them
  const clearingRaw = { about: '', org_type: '', website: '' };
  const clearingParsed = providerProfileSchema.safeParse(clearingRaw);
  assert.equal(clearingParsed.success, true);
  assert.equal(clearingParsed.data.about, null);
  assert.equal(clearingParsed.data.org_type, null);
  assert.equal(clearingParsed.data.website, null);
  assert.deepEqual(pickOrgUpdateKeys(clearingRaw, clearingParsed.data), ['org_type', 'website', 'about']);
});

// ── #33: CSRF Origin validation on /refresh and /logout ────────────────────




test('#33: requireAllowedOrigin allows configured origins and blocks foreign origins', () => {
  const prevUrl = process.env.CLIENT_URL;
  const prevEnv = process.env.NODE_ENV;
  process.env.CLIENT_URL = 'https://alokdaar.vercel.app, http://localhost:5173';


  const runMw = (headers, cookies = {}) => {
    let calledNext = false;
    let statusCode = 200;
    let body = null;
    const req = { headers, cookies };

    const res = {
      status(code) { statusCode = code; return this; },
      json(payload) { body = payload; return this; },
    };

    requireAllowedOrigin(req, res, () => { calledNext = true; });
    return { calledNext, statusCode, body };
  };


  try {
    process.env.NODE_ENV = 'production';
    assert.equal(runMw({ origin: 'https://alokdaar.vercel.app' }, { refreshToken: 'x' }).calledNext, true);
    assert.equal(runMw({ referer: 'https://alokdaar.vercel.app/login' }, { refreshToken: 'x' }).calledNext, true);

    const evilOrigin = runMw({ origin: 'https://evil.example' }, { refreshToken: 'x' });

    // Check the result.
    assert.equal(evilOrigin.calledNext, false);
    assert.equal(evilOrigin.statusCode, 403);
    assert.equal(evilOrigin.body.code, 'CSRF_ORIGIN_DENIED');

    const evilReferer = runMw({ referer: 'https://evil.example/csrf' }, { refreshToken: 'x' });

    // Check the result.
    assert.equal(evilReferer.calledNext, false);
    assert.equal(evilReferer.statusCode, 403);

    const missingInProd = runMw({}, { refreshToken: 'x' });

    // Check the result.
    assert.equal(missingInProd.calledNext, false);
    assert.equal(missingInProd.statusCode, 403);
  } finally {
    if (prevUrl === undefined) delete process.env.CLIENT_URL; else process.env.CLIENT_URL = prevUrl;
    if (prevEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prevEnv;
  }
});

// ── #34: Atomic otp_attempts increment & lockout ───────────────────────────




test('#34: verifyOtp atomically increments otp_attempts and locks out at 5', async () => {
  const row = {
    id: 5,
    email: 'stu@example.com',
    email_verified: false,
    otp_hash: hashOtp('111111'),
    otp_expires_at: new Date(Date.now() + 60_000),
    otp_attempts: 4,
  };

  let cleared = false;

  const repo = makeTxRepo({
    findUserByEmailForUpdate: async () => ({ ...row }),
    incrementOtpAttempts: async (_id, max) => {
      if (row.otp_attempts >= max) return null;
      row.otp_attempts += 1;
      return row.otp_attempts;
    },
    clearOtp: async () => {
      cleared = true;
      row.otp_hash = null;
      row.otp_expires_at = null;
      row.otp_attempts = 0;
    },
  });

  // 5th wrong attempt clears the OTP and reports 0 attempts left
  await assert.rejects(
    authService.verifyOtp({ email: 'stu@example.com', otp: '999999' }, repo),
    (e) => e.status === 400 && e.code === 'OTP_INVALID' && e.details?.attempts_left === 0,
  );

  assert.equal(cleared, true);

  // If concurrent cap already hit (incrementOtpAttempts returns null), returns 429 OTP_LOCKED
  const cappedRepo = makeTxRepo({
    findUserByEmailForUpdate: async () => ({
      id: 6,
      email: 'stu2@example.com',
      email_verified: false,
      otp_hash: hashOtp('111111'),
      otp_expires_at: new Date(Date.now() + 60_000),
      otp_attempts: 4,
    }),
    incrementOtpAttempts: async () => null,
    clearOtp: async () => {},
  });

  // Check the result.
  await assert.rejects(
    authService.verifyOtp({ email: 'stu2@example.com', otp: '999999' }, cappedRepo),
    (e) => e.status === 429 && e.code === 'OTP_LOCKED',
  );
});

// ── #35: Clear id_kind and strip spaces from id_number ─────────────────────




test('#35: requestSchema allows clearing id_kind and strips spaces from id_number', () => {
  const r = requestSchema.safeParse({ id_kind: '', id_number: '1234 5678 90' });
  assert.equal(r.success, true);
  assert.equal(r.data.id_kind, null);
  assert.equal(r.data.id_number, '1234567890');

  const split = splitChanges({ id_kind: 'nid', id_number: '1234567890' }, { id_kind: r.data.id_kind });

  // Check the result.
  assert.deepEqual(split.review, { id_kind: null });
  assert.deepEqual(split.previous, { id_kind: 'nid' });
});

// ── #36: Calendar-invalid dates & PG 22008 mapping ─────────────────────────




test('#36: rejects calendar-invalid dates like 2020-02-31 and maps PG 22008 to 400', () => {
  assert.equal(isValidCalendarDate('2020-02-31'), false);
  assert.equal(isValidCalendarDate('2021-02-29'), false);
  assert.equal(isValidCalendarDate('2020-02-29'), true);

  assert.equal(requestSchema.safeParse({ date_of_birth: '2020-02-31' }).success, false);
  assert.equal(onboardingSchema.safeParse({ name: 'Nusrat Jahan', date_of_birth: '2020-02-31' }).success, false);
  assert.equal(onboardingSchema.safeParse({ name: 'Nusrat Jahan', date_of_birth: '2004-02-29' }).success, true);

  let status = null;
  let body = null;

  const res = {
    status(c) { status = c; return this; },
    json(b) { body = b; return this; },
  };

  errorHandler({ code: '22008', message: 'date/time field value out of range' }, {}, res, () => {});

  // Check the result.
  assert.equal(status, 400);
  assert.equal(body.code, 'INVALID_INPUT');
});

// ── #37: Onboarding lock + pending change request refusal ──────────────────




test('#37: runOnboarding locks users row and refuses instead of discarding edits when a change request is pending', async () => {
  const queries = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const fakeClient = {
    query: async (sql) => {
      queries.push(sql);
      if (sql.includes('FROM student_profiles WHERE user_id = $1 FOR UPDATE')) return { rows: [] };
      if (sql.includes('FROM applications WHERE student_id = $1')) return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM profile_change_requests WHERE student_id = $1')) return { rows: [{ id: 12 }] };
      return { rows: [] };
    },
    release: () => {},
  };

  // Check the result.
  await assert.rejects(
    runOnboarding(
      42,
      { name: 'Updated Name', district: 'Dhaka', education_level: 'undergraduate' },
      {
        getClient: async () => fakeClient,
        currentProfile: async () => ({ name: 'Old Name', district: 'Kurigram', education_level: 'undergraduate' }),
        applyFields: async () => {},
        notifyAfterCommit: () => {},
        recheckIdentityDocument: async () => {},
      },
    ),
    (e) => e.status === 409 && e.code === 'REQUEST_PENDING',
  );

  // Must lock users row first and must ROLLBACK without setting onboarded_at
  assert.ok(queries.some((q) => q.includes('FROM users WHERE id = $1 FOR UPDATE')));
  assert.ok(queries.includes('ROLLBACK'));
  assert.equal(queries.some((q) => q.includes('onboarded_at = now()')), false);
});

// ── #46: notify() keeps DB tx fast & skips external I/O on rollback ────────




test('#46: notify() does not await Email/SMS inside transaction and skips delivery if tx rolled back', async () => {
  const scheduled = [];
  let emailCalls = 0;
  let smsCalls = 0;
  const statusUpdates = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const mockTxClient = {
    query: async (sql, params) => {
      if (sql.includes('FROM users u')) {
        return { rows: [{ email: 'u@example.com', phone: '+8801711111111', name: 'Test', email_enabled: true, sms_enabled: true }] };
      }

      if (sql.includes('INSERT INTO notifications')) {
        const channel = params[4];
        const id = channel === 'in_app' ? 101 : channel === 'email' ? 102 : 103;
        return { rows: [{ id, user_id: 1, kind: params[3], title: params[5], body: params[6], created_at: new Date().toISOString() }] };
      }

      return { rows: [] };
    },
  };


  // Slow email sender (would block if awaited inside notify)
  const slowEmail = async () => {
    emailCalls += 1;
    return { status: 'sent' };
  };


  const slowSms = async () => {
    smsCalls += 1;
    return { sent: true };
  };


  // Case 1: Transaction commits → external dispatch runs asynchronously and updates statuses
  const res = await notify(
    mockTxClient,
    { userId: 1, kind: 'test:1', title: 'Hi', body: 'Hello' },
    {
      schedule: (fn) => scheduled.push(fn),
      dbQuery: async (sql, params) => {
        if (sql.includes('SELECT 1 FROM notifications')) return { rows: [{ '?column?': 1 }] };
        if (sql.includes('UPDATE notifications SET status')) statusUpdates.push(params);
        return { rows: [] };
      },
      emailSender: slowEmail,
      smsSender: slowSms,
      commitWaitMs: [0],
    },
  );

  // Returned synchronously before any external call ran!
  assert.deepEqual(res, { in_app: 'sent', email: 'pending', sms: 'pending' });
  assert.equal(emailCalls, 0);
  assert.equal(smsCalls, 0);
  assert.equal(scheduled.length, 1);

  // Now execute the scheduled background task
  await scheduled[0]();

  // Wait a tick for internal promises
  await new Promise((r) => setImmediate(r));
  assert.equal(emailCalls, 1);
  assert.equal(smsCalls, 1);
  assert.deepEqual(statusUpdates, [[102, 'sent'], [103, 'sent']]);

  // Case 2: Transaction rolled back (inApp row never visible on pool) → zero emails/SMS sent
  const scheduledRb = [];
  emailCalls = 0;
  smsCalls = 0;

  await notify(
    mockTxClient,
    { userId: 1, kind: 'test:2', title: 'Hi', body: 'Rolled back' },
    {
      schedule: (fn) => scheduledRb.push(fn),
      dbQuery: async () => ({ rows: [] }),
      emailSender: slowEmail,
      smsSender: slowSms,
      commitWaitMs: [0],
    },
  );

  await scheduledRb[0]();
  await new Promise((r) => setImmediate(r));

  // Check the result.
  assert.equal(emailCalls, 0);
  assert.equal(smsCalls, 0);
});

// ── #103: migrate.js advisory lock & non-ENOENT error handling ─────────────




test('#103: runMigrations acquires/releases pg_advisory_lock and rethrows non-ENOENT readdir errors', async () => {
  const queries = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const fakePool = {
    connect: async () => ({
      query: async (sql, params) => {
        queries.push({ sql: sql.trim(), params });
        return { rows: [] };
      },
      release: () => {},
    }),
    end: async () => {},
  };

  // ENOENT is ignored gracefully while still acquiring and releasing the advisory lock
  const enoent = Object.assign(new Error('missing dir'), { code: 'ENOENT' });

  const r = await runMigrations({
    dbPool: fakePool,
    fsModule: { readdir: async () => { throw enoent; } },
    endPool: false,
  });

  // Check the result.
  assert.deepEqual(r, { applied: [], failed: false });
  assert.equal(queries[0].sql, 'SELECT pg_advisory_lock($1)');
  assert.deepEqual(queries[0].params, [MIGRATE_LOCK_ID]);
  assert.equal(queries[queries.length - 1].sql, 'SELECT pg_advisory_unlock($1)');

  // Non-ENOENT errors (e.g. EACCES) MUST propagate instead of being swallowed
  const eacces = Object.assign(new Error('permission denied'), { code: 'EACCES' });

  await assert.rejects(
    runMigrations({
      dbPool: fakePool,
      fsModule: { readdir: async () => { throw eacces; } },
      endPool: false,
    }),
    (e) => e.code === 'EACCES',
  );
});

// ── #106: PUT /api/me/profile triggers 409 NEEDS_APPROVAL on clearing ──────




test('#106: planProfileUpdate throws 409 NEEDS_APPROVAL when clearing a populated field', () => {
  const current = { district: 'Dhaka', upazila: null, education_level: 'undergraduate', institution: 'DU' };

  assert.throws(
    () => planProfileUpdate(current, { district: null }),
    (e) => e.status === 409 && e.code === 'NEEDS_APPROVAL' && e.details?.fields?.includes('district'),
  );

  assert.throws(
    () => planProfileUpdate(current, { institution: '' }),
    (e) => e.status === 409 && e.code === 'NEEDS_APPROVAL' && e.details?.fields?.includes('institution'),
  );

  assert.throws(
    () => planProfileUpdate(current, { education_level: '' }),
    (e) => e.status === 409 && e.code === 'NEEDS_APPROVAL' && e.details?.fields?.includes('education_level'),
  );

  // Filling an empty field still succeeds directly
  const ok = planProfileUpdate(current, { upazila: 'Savar' });
  assert.deepEqual(ok.direct, { upazila: 'Savar' });
});

// ── #25, #108, #119: Migration 024 & session expiry filter ─────────────────




test('#25, #108, #119: migration 024 contains required constraint & trigger fixes, and listActiveSessions filters expired rows', async () => {
  const sql = await fs.readFile(path.join(__dirname, '../src/db/migrations/024_bugfix_constraints.sql'), 'utf8');
  assert.match(sql, /DROP CONSTRAINT IF EXISTS applications_program_id_student_id_key/i);
  assert.match(sql, /prev_refresh_token_hash/i);
  assert.match(sql, /rotated_at/i);
  assert.match(sql, /expires_at/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION sync_seats_available/i);
  assert.match(sql, /CHECK\s*\(seats >= 0\)\s*NOT VALID/i);
  assert.match(sql, /CHECK\s*\(seats_available >= 0\)\s*NOT VALID/i);
  assert.match(sql, /CHECK\s*\(total_fund >= 0\)\s*NOT VALID/i);
  assert.match(sql, /CHECK\s*\(amount_per_student >= 0\)\s*NOT VALID/i);

  let capturedSql = '';
  await listActiveSessions(7, {
    query: async (q) => { capturedSql = q; return { rows: [] }; },
  });

  // Check the result.
  assert.match(capturedSql, /expires_at.*>\s*now\(\)/i);
});
