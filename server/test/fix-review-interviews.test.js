import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
process.env.GOOGLE_REFRESH_TOKEN = 'test-refresh';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-review-interviews';
process.env.CALENDAR_POLL_MS = '0';

const { pool } = await import('../src/config/db.js');
const calendar = await import('../src/services/calendar.js');
const integrationsRouter = (await import('../src/modules/integrations/routes.js')).default;
const programSchemas = await import('../src/modules/programs/schemas.js');
const programRepo = await import('../src/modules/programs/repository.js');
const programService = await import('../src/modules/programs/service.js');
const appRepo = await import('../src/modules/applications/repository.js');
const appService = await import('../src/modules/applications/service.js');
const { resolveScoringConfig, computeScore } = await import('../src/modules/ranking/scoring.js');
const interviewSchemas = await import('../src/modules/interviews/schemas.js');
const interviewRepo = await import('../src/modules/interviews/repository.js');
const interviewService = await import('../src/modules/interviews/service.js');

const realPoolQuery = pool.query.bind(pool);
const realPoolConnect = pool.connect.bind(pool);
const realFetch = global.fetch;

let poolQueries = [];
let clientQueries = [];
let fetchCalls = [];
let fetchReplies = [];




function makeMockClient(handler) {
  return {
    async query(sql, params) {
      const entry = { sql: String(sql), params };
      clientQueries.push(entry);
      if (handler) return handler(String(sql), params);
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
}




function queueFetch(status, body) {
  fetchReplies.push({ status, body });
}




beforeEach(() => {
  poolQueries = [];
  clientQueries = [];
  fetchCalls = [];
  fetchReplies = [];
  calendar.clearTokenCache();

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql, params) => {
    poolQueries.push({ sql: String(sql), params });
    return { rows: [], rowCount: 0 };
  };

  pool.connect = async () => makeMockClient();

  global.fetch = async (url, init = {}) => {
    fetchCalls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    const r = fetchReplies.shift() || { status: 200, body: {} };
    return { ok: r.status < 400, status: r.status, text: async () => (r.body == null ? '' : JSON.stringify(r.body)) };
  };
});




after(() => {
  pool.query = realPoolQuery;
  pool.connect = realPoolConnect;
  global.fetch = realFetch;
});

/* ── #9 & #83: Applications findDetail / getDetail ──────────────────────── */




// ============================================================================
// TESTS FOR REVIEW QUEUE, DECISIONS, WAITLIST AND INTERVIEWS
// CODE SEGMENT 447 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#9 & #83: findDetail excludes drafts and selects p.seats_available', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql, params) => {
    poolQueries.push({ sql: String(sql), params });
    return { rows: [] };
  };

  await appRepo.findDetail(42);

  // Check the result.
  assert.equal(poolQueries.length, 1);
  assert.match(poolQueries[0].sql, /a\.status\s*<>\s*'draft'/i);
  assert.match(poolQueries[0].sql, /p\.seats_available/i);
});




test('#9: getDetail returns 404 for draft applications even if row returned', async () => {
  pool.query = async () => ({
    rows: [{ id: 10, status: 'draft', student_id: 2, provider_id: 3 }],
  });

  // This must be refused with APPLICATION_NOT_FOUND.
  await assert.rejects(
    appService.getDetail(10, { id: 3, role: 'provider' }),
    (e) => e.status === 404 && e.code === 'APPLICATION_NOT_FOUND',
  );

  // This must be refused with APPLICATION_NOT_FOUND.
  await assert.rejects(
    appService.getDetail(10, { id: 1, role: 'admin' }),
    (e) => e.status === 404 && e.code === 'APPLICATION_NOT_FOUND',
  );
});




test('#83: getDetail returns program.seats_available', async () => {
  let call = 0;

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async () => {
    call += 1;

    if (call === 1) {
      return {
        rows: [{
          id: 11, program_id: 5, student_id: 2, provider_id: 3, status: 'under_review',
          student_name: 'Asha', student_email: 'a@example.com', student_phone: null, student_locale: 'en',
          program_title: 'STEM', amount_per_student: 5000, seats: 10, seats_available: 4,
          deadline: '2027-01-01T00:00:00Z', program_status: 'open',
          statement: 'hi', score: 85, rank: 1, score_breakdown: null, duplicate_aid: false,
          decision_remarks: null, force_reason: null, submitted_at: '2026-01-01T00:00:00Z', decided_at: null,
          ai_summary: null, ai_originality: null,
        }],
      };
    }

    return { rows: [] };
  };

  // Run the real code: appService.getDetail().
  const detail = await appService.getDetail(11, { id: 3, role: 'provider' });
  assert.equal(detail.program.seats, 10);
  assert.equal(detail.program.seats_available, 4);
});

/* ── #20 & #30 & #31: Applications decide / withdraw / bulkDecide / shiftWaitlist ── */




test('#20: freeSeat caps seats_available with LEAST(seats, seats_available + 1)', async () => {
  const client = makeMockClient(() => ({ rows: [{ seats_available: 10 }] }));

  // Run the real code: appRepo.freeSeat().
  const seats = await appRepo.freeSeat(client, 7);
  assert.equal(seats, 10);
  assert.match(clientQueries[0].sql, /LEAST\(\s*seats\s*,\s*seats_available\s*\+\s*1\s*\)/i);
});




test('#30: shiftWaitlist performs two-pass offset (+100000 then -99999)', async () => {
  const client = makeMockClient();
  await appRepo.shiftWaitlist(client, 9, 2);
  assert.equal(clientQueries.length, 2);
  assert.match(clientQueries[0].sql, /position\s*=\s*position\s*\+\s*100000/i);
  assert.deepEqual(clientQueries[0].params, [9, 2]);
  assert.match(clientQueries[1].sql, /position\s*=\s*position\s*-\s*99999/i);
  assert.deepEqual(clientQueries[1].params, [9, 100002]);
});




test('#20 & #31: decide locks app FOR UPDATE, locks student before aid check, guards status, and cancels open interviews + calendar events', async () => {
  queueFetch(200, { access_token: 'tok1', expires_in: 3600 });
  queueFetch(204, null); // DELETE calendar event

  pool.connect = async () => makeMockClient((sql) => {
    if (/FOR UPDATE OF a/i.test(sql)) {
      return {
        rows: [{
          id: 50, program_id: 7, student_id: 22, status: 'shortlisted',
          provider_id: 3, seats_available: 2, amount_per_student: 5000,
          deadline: '2027-01-01T00:00:00Z', program_title: 'Merit',
        }],
      };
    }

    if (/SELECT id FROM users WHERE id = \$1 FOR UPDATE/i.test(sql)) return { rows: [{ id: 22 }] };
    if (/AND a\.status = 'approved'/i.test(sql)) return { rows: [] };
    if (/SET seats_available = seats_available - 1/i.test(sql)) return { rows: [{ seats_available: 1 }] };
    if (/UPDATE interviews SET status = 'cancelled'/i.test(sql)) {
      return { rows: [{ id: 91, calendar_event_id: 'evt-open-1' }] };
    }
    if (/UPDATE applications\s+SET status = \$2/i.test(sql)) {
      return { rows: [{ id: 50, program_id: 7, student_id: 22, status: 'approved', rank: 1, score: 90 }] };
    }
    return { rows: [] };
  });

  // Run the real code: appService.decide().
  const res = await appService.decide(50, { id: 3, role: 'provider' }, { decision: 'approve' });
  assert.equal(res.application.status, 'approved');
  assert.equal(res.seats_available, 1);
  assert.equal(res.cancelled_interviews, 1);

  const lockAppIdx = clientQueries.findIndex((q) => /FOR UPDATE OF a/i.test(q.sql));
  const lockUserIdx = clientQueries.findIndex((q) => /FROM users WHERE id = \$1 FOR UPDATE/i.test(q.sql));
  const aidCheckIdx = clientQueries.findIndex((q) => /AND a\.status = 'approved'/i.test(q.sql));
  const updateApp = clientQueries.find((q) => /UPDATE applications\s+SET status = \$2/i.test(q.sql));

  // Check the result.
  assert.ok(lockAppIdx > 0, 'locks application row FOR UPDATE inside tx');
  assert.ok(lockUserIdx > lockAppIdx && aidCheckIdx > lockUserIdx, 'locks student row before duplicate-aid query on tx client');
  assert.match(updateApp.sql, /WHERE id = \$1 AND status = \$5::application_status/i);

  // Give best-effort post-commit calendar cancel promise a tick to complete
  await new Promise((r) => setTimeout(r, 10));
  const deleteCall = fetchCalls.find((c) => c.method === 'DELETE' && c.url.includes('evt-open-1'));
  assert.ok(deleteCall, 'cancels Google Calendar event for cancelled open interview after commit');
});




test('#20: bulkDecide deduplicates application_ids and uses SAVEPOINT per item so SQL error does not poison batch', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    if (/SELECT provider_id FROM programs/i.test(sql)) return { rows: [{ provider_id: 3 }] };
    return { rows: [] };
  };

  let seenAppIds = [];

  pool.connect = async () => makeMockClient((sql, params) => {
    if (/FOR UPDATE OF a/i.test(sql)) {
      const appId = params[0];
      seenAppIds.push(appId);

      if (appId === 101) {
        const dbErr = new Error('simulated SQL failure');
        dbErr.code = '23514';
        throw dbErr;
      }

      return {
        rows: [{
          id: appId, program_id: 7, student_id: 30, status: 'submitted',
          provider_id: 3, seats_available: 5, amount_per_student: 5000,
          deadline: '2027-01-01T00:00:00Z', program_title: 'Merit',
        }],
      };
    }

    if (/UPDATE interviews SET status = 'cancelled'/i.test(sql)) return { rows: [] };
    if (/UPDATE applications\s+SET status = \$2/i.test(sql)) {
      return { rows: [{ id: params[0], program_id: 7, student_id: 30, status: 'rejected' }] };
    }
    return { rows: [] };
  });

  // Run the real code: appService.bulkDecide().
  const res = await appService.bulkDecide(7, { id: 3, role: 'provider' }, {
    application_ids: [101, 101, 102, 102],
    decision: 'reject',
    remarks: 'Not eligible',
  });

  // Check the result.
  assert.deepEqual(seenAppIds, [101, 102], 'deduplicated duplicate IDs');
  assert.equal(res.counts.updated, 1);
  assert.equal(res.counts.skipped, 1);
  assert.equal(res.skipped[0].id, 101);
  assert.equal(res.updated[0].id, 102);
  assert.ok(clientQueries.some((q) => /SAVEPOINT bulk_decide_0/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /ROLLBACK TO SAVEPOINT bulk_decide_0/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /SAVEPOINT bulk_decide_1/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /RELEASE SAVEPOINT bulk_decide_1/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /^COMMIT$/i.test(q.sql)));
});




test('#20: withdraw locks row FOR UPDATE and guards UPDATE with current status', async () => {
  pool.connect = async () => makeMockClient((sql) => {
    if (/FOR UPDATE OF a/i.test(sql)) {
      return {
        rows: [{
          id: 88, program_id: 7, student_id: 12, status: 'submitted',
          provider_id: 3, seats_available: 4, amount_per_student: 5000,
          deadline: '2028-01-01T00:00:00Z', program_title: 'STEM',
        }],
      };
    }

    if (/UPDATE applications\s+SET status = 'withdrawn'/i.test(sql)) {
      return { rows: [{ id: 88, program_id: 7, student_id: 12, status: 'withdrawn', rank: 1, score: 80 }] };
    }
    if (/SELECT id, program_id, student_id, status/i.test(sql)) {
      return { rows: [{ id: 88, program_id: 7, student_id: 12, status: 'withdrawn', rank: 1, score: 80 }] };
    }
    return { rows: [] };
  });

  // Run the real code: appService.withdraw().
  const res = await appService.withdraw(88, { id: 12, role: 'student' }, { reason: 'Changing plans' });
  assert.equal(res.application.status, 'withdrawn');
  assert.ok(clientQueries.some((q) => /FOR UPDATE OF a/i.test(q.sql)));
  const updateQ = clientQueries.find((q) => /SET status = 'withdrawn'/i.test(q.sql));

  // Check the result.
  assert.match(updateQ.sql, /WHERE id = \$1 AND status = \$2::application_status/i);
});

/* ── #21, #22, #78, #79, #80: Programs ──────────────────────────────────── */




test('#21: updateProgramSchema does not populate defaults for omitted fields', () => {
  const parsed = programSchemas.validate(programSchemas.updateProgramSchema, { title: 'Updated Title' });
  assert.deepEqual(parsed, { title: 'Updated Title' });
  assert.equal('description' in parsed, false);
  assert.equal('criteria' in parsed, false);
  assert.equal('total_fund' in parsed, false);
  assert.equal('amount_per_student' in parsed, false);
  assert.equal('seats' in parsed, false);
  assert.equal('required_docs' in parsed, false);
});




test('#79: listProgramsQuerySchema parses boolean mine explicitly', () => {
  assert.equal(programSchemas.validate(programSchemas.listProgramsQuerySchema, { mine: 'true' }).mine, true);
  assert.equal(programSchemas.validate(programSchemas.listProgramsQuerySchema, { mine: '1' }).mine, true);
  assert.equal(programSchemas.validate(programSchemas.listProgramsQuerySchema, { mine: 'false' }).mine, false);
  assert.equal(programSchemas.validate(programSchemas.listProgramsQuerySchema, { mine: '0' }).mine, false);
  assert.equal(programSchemas.validate(programSchemas.listProgramsQuerySchema, {}).mine, undefined);

  assert.throws(
    () => programSchemas.validate(programSchemas.listProgramsQuerySchema, { mine: 'yes' }),
    (e) => e.status === 400 && e.code === 'VALIDATION_ERROR',
  );
});




test('#78 & #22: programs/repository updateProgram clears explicit nulls, omits untouched columns, and guards closed/seats_available', async () => {
  const client = makeMockClient(() => ({ rows: [{ id: 5, title: 'T', deadline: null, location_district: null, education_level: null }] }));
  await programRepo.updateProgram(5, { deadline: null, location_district: null, education_level: null, seats: 8 }, client);
  const { sql, params } = clientQueries[0];

  // Check the result.
  assert.doesNotMatch(sql, /COALESCE\(\$\d+, deadline\)/i);
  assert.match(sql, /deadline = \$\d+/i);
  assert.match(sql, /location_district = \$\d+/i);
  assert.match(sql, /education_level = \$\d+/i);
  assert.doesNotMatch(sql, /title =/i);
  assert.match(sql, /status <> 'closed'/i);
  assert.match(sql, /COALESCE\(seats_available, seats\) \+ \(\$\d+ - seats\) >= 0/i);
  assert.deepEqual(params, [5, 8, null, null, null]);
});




test('#22: programs/service updateProgram locks FOR UPDATE and rejects closed programs', async () => {
  pool.connect = async () => makeMockClient((sql) => {
    if (/FROM programs WHERE id = \$1 FOR UPDATE/i.test(sql)) {
      return { rows: [{ id: 5, provider_id: 3, status: 'closed', seats: 10, seats_available: 2 }] };
    }
    return { rows: [] };
  });

  // This must be refused with PROGRAM_CLOSED.
  await assert.rejects(
    programService.updateProgram(5, { id: 3, role: 'provider' }, { title: 'New Name' }),
    (e) => e.status === 409 && e.code === 'PROGRAM_CLOSED',
  );

  assert.ok(clientQueries.some((q) => /FROM programs WHERE id = \$1 FOR UPDATE/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /^ROLLBACK$/i.test(q.sql)));
});




test('#80: programs/service blocks resume when deadline is in the past', async () => {
  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async () => ({
    rows: [{
      id: 5, provider_id: 3, status: 'paused', title: 'Old',
      seats: 10, amount_per_student: 5000, deadline: '2020-01-01T00:00:00Z',
    }],
  });

  // This must be refused with DEADLINE_PAST.
  await assert.rejects(
    programService.transition(5, { id: 3, role: 'provider' }, 'resume'),
    (e) => e.status === 400 && e.code === 'DEADLINE_PAST',
  );
});

/* ── #77: Ranking resolveScoringConfig ──────────────────────────────────── */




test('#77: resolveScoringConfig allows need_income_share === 0 and ignores null/empty/out-of-range', () => {
  const zero = resolveScoringConfig({ need_income_share: 0 });
  assert.equal(zero.need_income_share, 0);

  // With need_income_share=0, need score equals dependency_component (80) rather than blending income (86).
  const res = computeScore(
    { household: { family_size: 5, earners: 1, monthly_income: 7000 } },
    { merit: 0, need: 100, attendance: 0 },
    { need_income_share: 0 },
  );

  // Check the result.
  assert.equal(res.breakdown.need.income_share, 0);
  assert.equal(res.breakdown.need.normalized, 80);

  assert.equal(resolveScoringConfig({ need_income_share: null }).need_income_share, 0.7);
  assert.equal(resolveScoringConfig({ need_income_share: '' }).need_income_share, 0.7);
  assert.equal(resolveScoringConfig({ need_income_share: -0.1 }).need_income_share, 0.7);
  assert.equal(resolveScoringConfig({ need_income_share: 1.5 }).need_income_share, 0.7);
});

/* ── #81, #82, #114: Calendar & Integrations ────────────────────────────── */




test('#81: OAuth state encodes gmail vs calendar target and callback ignores prior granted Gmail scope', async () => {
  const calUrl = new URL(calendar.consentUrl({ gmail: false }));
  const calState = calUrl.searchParams.get('state');

  // Check the result.
  assert.deepEqual(calendar.parseState(calState), { gmail: false });

  const gmailUrl = new URL(calendar.consentUrl({ gmail: true }));
  const gmailState = gmailUrl.searchParams.get('state');

  // Check the result.
  assert.deepEqual(calendar.parseState(gmailState), { gmail: true });

  // Simulate Google returning BOTH calendar and gmail scopes because of include_granted_scopes=true
  queueFetch(200, {
    refresh_token: '1//new-refresh',
    scope: `${calendar.CALENDAR_SCOPE} ${calendar.GMAIL_SCOPE}`,
  });

  const layer = integrationsRouter.stack.find((l) => l.route?.path === '/google/callback');
  const handler = layer.route.stack[0].handle;
  let statusCode = 0;
  let html = '';

  const res = {
    status(c) { statusCode = c; return this; },
    set() { return this; },
    type() { return this; },
    send(body) { html = body; return this; },
  };

  await handler({ query: { code: 'abc', state: calState } }, res);

  // Check the result.
  assert.equal(statusCode, 200);
  assert.match(html, /GOOGLE_REFRESH_TOKEN=1\/\/new-refresh/);
  assert.doesNotMatch(html, /GMAIL_REFRESH_TOKEN/);

  queueFetch(200, {
    refresh_token: '1//gmail-refresh',
    scope: `${calendar.CALENDAR_SCOPE} ${calendar.GMAIL_SCOPE}`,
  });

  await handler({ query: { code: 'xyz', state: gmailState } }, res);

  // Check the result.
  assert.equal(statusCode, 200);
  assert.match(html, /GMAIL_REFRESH_TOKEN=1\/\/gmail-refresh/);
});




test('#82: updateInterviewEvent polls pending conferenceData when switching to online and clears conferenceData when switching off online', async () => {
  queueFetch(200, { access_token: 'tok-82', expires_in: 3600 });

  // PATCH returns pending conference creation
  queueFetch(200, {
    id: 'evt-99',
    conferenceData: { createRequest: { status: { statusCode: 'pending' } } },
  });

  // Poll GET returns ready Meet link
  queueFetch(200, {
    id: 'evt-99',
    hangoutLink: 'https://meet.google.com/new-meet-lnk',
  });

  const switchedOnline = await calendar.updateInterviewEvent('evt-99', {
    start: '2027-01-10T05:00:00Z', durationMinutes: 30, online: true, hasMeet: false,
  });

  // Check the result.
  assert.equal(switchedOnline.meetLink, 'https://meet.google.com/new-meet-lnk');
  assert.equal(fetchCalls[1].method, 'PATCH');
  assert.ok(JSON.parse(fetchCalls[1].body).conferenceData.createRequest);
  assert.equal(fetchCalls[2].method, 'GET');

  // Switch away from online -> conferenceData: null
  queueFetch(200, { id: 'evt-99' });
  const switchedOffline = await calendar.updateInterviewEvent('evt-99', {
    start: '2027-01-10T06:00:00Z', durationMinutes: 30, online: false, hasMeet: true,
  });

  // Check the result.
  assert.equal(switchedOffline.meetLink, null);
  assert.equal(JSON.parse(fetchCalls[3].body).conferenceData, null);
});




test('#114: calendar api clears cached token on HTTP 401 and retries once with a fresh token', async () => {
  queueFetch(200, { access_token: 'stale-token', expires_in: 3600 });
  queueFetch(401, { error: { message: 'Invalid Credentials' } });
  queueFetch(200, { access_token: 'fresh-token', expires_in: 3600 });
  queueFetch(200, { id: 'evt-retry', htmlLink: 'https://calendar.google.com/r', hangoutLink: 'https://meet.google.com/aaa-bbbb-ccc' });

  const ev = await calendar.createInterviewEvent({
    programTitle: 'P', student: { email: 's@example.com' }, start: '2027-02-01T05:00:00Z', online: true,
  });

  // Check the result.
  assert.equal(ev.eventId, 'evt-retry');
  assert.equal(fetchCalls.length, 4);
  assert.equal(fetchCalls[1].headers.Authorization, 'Bearer stale-token');
  assert.equal(fetchCalls[3].headers.Authorization, 'Bearer fresh-token');
});

/* ── #23, #31, #91, #113: Interviews ────────────────────────────────────── */




test('#91: listByProgram past bucket excludes no_show and reschedule_requested', async () => {
  await interviewRepo.listByProgram(4, 'past');
  const sql = poolQueries[0].sql;
  const pastClause = sql.match(/WHEN 'past' THEN([\s\S]*?)WHEN 'no_show'/i)?.[1] || '';
  assert.match(pastClause, /i\.status IN \('completed', 'cancelled'\)/i);
  assert.match(pastClause, /i\.status = 'scheduled' AND i\.slot_start \+ .*::interval <= now\(\)/i, 'past starts when the interview ends');
  assert.doesNotMatch(pastClause, /i\.slot_start <= now\(\) OR/i);
});




test('#31: reschedule and requestSlot reject terminal/non-active application statuses', async () => {
  for (const appStatus of ['rejected', 'withdrawn', 'approved']) {
    const row = {
      id: 12, application_id: 50, program_id: 7, student_id: 22, provider_id: 3,
      status: 'scheduled', application_status: appStatus,
      slot_start: '2028-01-01T05:00:00Z', duration_minutes: 30, mode: 'online',
    };

    pool.query = async () => ({ rows: [row] });

    // Pretend database: it gives fixed answers, so no real database is needed.
    pool.connect = async () => ({
      query: async (sql) => (/FROM interviews/i.test(String(sql)) ? { rows: [row] } : { rows: [] }),
      release() {},
    });

    // Check the result.
    await assert.rejects(
      interviewService.reschedule(12, { id: 3, role: 'provider' }, { slot_start: '2028-01-02T05:00:00Z' }),
      (e) => e.status === 409 && e.code === 'INVALID_APPLICATION_STATUS',
    );

    // This must be refused with INVALID_APPLICATION_STATUS.
    await assert.rejects(
      interviewService.requestSlot(12, { id: 22, role: 'student' }, { proposed_slot_start: '2028-01-02T05:00:00Z' }),
      (e) => e.status === 409 && e.code === 'INVALID_APPLICATION_STATUS',
    );
  }
});




test('#23: reschedule acquires locks inside tx and cancels newly created Calendar event on DB rollback', async () => {
  queueFetch(200, { access_token: 'tok-23', expires_in: 3600 });
  queueFetch(200, { id: 'evt-newly-created', htmlLink: 'https://cal/x', hangoutLink: 'https://meet.google.com/x' });
  queueFetch(204, null); // DELETE cleanup on rollback

  const ivRow = {
    id: 15, application_id: 50, program_id: 7, student_id: 22, provider_id: 3,
    status: 'scheduled', application_status: 'shortlisted',
    slot_start: '2028-01-01T05:00:00Z', duration_minutes: 30, mode: 'online',
    calendar_event_id: null, meet_link: null, program_title: 'STEM',
    student_email: 's@example.com', student_name: 'S', provider_email: 'p@example.com', provider_name: 'P',
  };

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    if (/FROM interviews i/i.test(sql) && /WHERE i\.id = \$1/i.test(sql)) return { rows: [ivRow] };
    return { rows: [] };
  };

  pool.connect = async () => makeMockClient((sql) => {
    if (/FOR UPDATE OF i, a/i.test(sql)) return { rows: [ivRow] };
    if (/pg_advisory_xact_lock/i.test(sql)) return { rows: [{}] };

    // Simulate a concurrent booking detected AFTER lock acquisition!
    if (/FROM interviews i/i.test(sql) && /i\.slot_start </i.test(sql)) {
      return { rows: [{ id: 99, slot_start: '2028-01-02T05:00:00Z', duration_minutes: 30, status: 'scheduled' }] };
    }
    return { rows: [] };
  });

  // Check the result.
  await assert.rejects(
    interviewService.reschedule(15, { id: 3, role: 'provider' }, { slot_start: '2028-01-02T05:00:00Z' }),
    (e) => e.status === 409 && e.code === 'SLOT_CONFLICT',
  );

  assert.ok(clientQueries.some((q) => /FOR UPDATE OF i, a/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /pg_advisory_xact_lock/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /^ROLLBACK$/i.test(q.sql)));

  await new Promise((r) => setTimeout(r, 10));
  const cancelCall = fetchCalls.find((c) => c.method === 'DELETE' && c.url.includes('evt-newly-created'));

  // Check the result.
  assert.ok(cancelCall, 'cancels newly created Calendar event when reschedule rolls back');
});




test('#113: rescheduleSchema allows clearing notes with empty string or null, and availableSlots caps range to 31 days & passes excludeId/studentId', async () => {
  const parsedEmpty = interviewSchemas.validate(interviewSchemas.rescheduleSchema, {
    slot_start: '2028-01-02T05:00:00Z',
    notes: '',
  });

  assert.equal(parsedEmpty.notes, '');

  const parsedNull = interviewSchemas.validate(interviewSchemas.rescheduleSchema, {
    slot_start: '2028-01-02T05:00:00Z',
    notes: null,
  });

  // Check the result.
  assert.equal(parsedNull.notes, null);

  const qParsed = interviewSchemas.validate(interviewSchemas.slotQuerySchema, {
    from: '2028-01-01T00:00:00Z',
    to: '2029-01-01T00:00:00Z',
    exclude_id: '42',
    student_id: '77',
  });

  // Check the result.
  assert.equal(qParsed.exclude_id, 42);
  assert.equal(qParsed.student_id, 77);

  // Test availableSlots capping to 31 days and forwarding excludeId + studentId to findBusy
  const busyParams = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql, params) => {
    if (/SELECT provider_id FROM programs/i.test(sql)) return { rows: [{ provider_id: 3 }] };

    if (/FROM interview_slots/i.test(sql)) {
      // Every Sunday at 10:00 (Dhaka)
      return { rows: [{ id: 1, weekday: 0, start_time: '10:00', duration_minutes: 30 }] };
    }

    if (/FROM interviews i/i.test(sql) && /i\.slot_start </i.test(sql)) {
      busyParams.push(params);
      return { rows: [] };
    }

    return { rows: [] };
  };

  const from = '2028-01-01T00:00:00.000Z';
  const oneYearLater = '2029-01-01T00:00:00.000Z';

  // Run the real code: interviewService.availableSlots().
  const res = await interviewService.availableSlots(7, { id: 3, role: 'provider' }, {
    from,
    to: oneYearLater,
    excludeId: 42,
    studentId: 77,
  });

  // In 31 days there are at most 5 Sundays (vs ~52 in a year)
  assert.ok(res.slots.length >= 4 && res.slots.length <= 5, `expected 4-5 Sundays in 31-day cap, got ${res.slots.length}`);
  assert.equal(res.source, 'weekly');
  assert.equal(busyParams.length, 1, 'one query for the whole range');
  assert.equal(busyParams[0][3], 77, 'studentId forwarded to findBusy');
  assert.equal(busyParams[0][4], 42, 'excludeId forwarded to findBusy');
});




test('#23: schedule locks application FOR UPDATE + advisory locks and cancels created Calendar event on conflict rollback', async () => {
  queueFetch(200, { access_token: 'tok-sched', expires_in: 3600 });
  queueFetch(200, { id: 'evt-sched-orphan', htmlLink: 'https://cal/s', hangoutLink: 'https://meet.google.com/s' });
  queueFetch(204, null);

  const ctx = {
    application_id: 60, program_id: 7, student_id: 22, status: 'shortlisted',
    provider_id: 3, program_title: 'STEM',
    student_email: 's@example.com', student_name: 'S', provider_email: 'p@example.com', provider_name: 'P',
  };

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql) => {
    if (/FROM applications a/i.test(sql) && /WHERE a\.id = \$1/i.test(sql)) return { rows: [ctx] };
    return { rows: [] };
  };

  pool.connect = async () => makeMockClient((sql) => {
    if (/FOR UPDATE OF a/i.test(sql)) return { rows: [ctx] };
    if (/pg_advisory_xact_lock/i.test(sql)) return { rows: [{}] };

    // Simulate concurrent interview created between fast-check and lock
    if (/FROM interviews\s+WHERE application_id = \$1/i.test(sql)) {
      return { rows: [{ id: 88, slot_start: '2028-01-02T05:00:00Z', status: 'scheduled' }] };
    }
    return { rows: [] };
  });

  // Check the result.
  await assert.rejects(
    interviewService.schedule(60, { id: 3, role: 'provider' }, {
      slot_start: '2028-01-02T05:00:00Z', duration_minutes: 30, mode: 'online',
    }),
    (e) => e.status === 409 && e.code === 'INTERVIEW_EXISTS',
  );

  assert.ok(clientQueries.some((q) => /FOR UPDATE OF a/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /pg_advisory_xact_lock/i.test(q.sql)));
  assert.ok(clientQueries.some((q) => /^ROLLBACK$/i.test(q.sql)));

  await new Promise((r) => setTimeout(r, 10));
  const cancelCall = fetchCalls.find((c) => c.method === 'DELETE' && c.url.includes('evt-sched-orphan'));

  // Check the result.
  assert.ok(cancelCall, 'cancels Google Calendar event when schedule rolls back');
});




test('#113: reschedule converts empty string notes to null so existing notes can be cleared', async () => {
  const prevRefresh = process.env.GOOGLE_REFRESH_TOKEN;
  delete process.env.GOOGLE_REFRESH_TOKEN;

  try {
    const ivRow = {
      id: 19, application_id: 50, program_id: 7, student_id: 22, provider_id: 3,
      status: 'reschedule_requested', application_status: 'shortlisted',
      slot_start: '2028-01-01T05:00:00Z', duration_minutes: 30, mode: 'online',
      notes: 'Old note', calendar_event_id: null, meet_link: 'https://meet.google.com/abc-defg-hij',
      program_title: 'STEM', student_email: 's@example.com', student_name: 'S',
      provider_email: 'p@example.com', provider_name: 'P',
    };

    // Pretend database: it gives fixed answers, so no real database is needed.
    pool.query = async (sql) => {
      if (/FROM interviews i/i.test(sql) && /WHERE i\.id = \$1/i.test(sql)) return { rows: [ivRow] };
      return { rows: [] };
    };

    pool.connect = async () => makeMockClient((sql) => {
      if (/FOR UPDATE OF i, a/i.test(sql)) return { rows: [ivRow] };
      if (/pg_advisory_xact_lock/i.test(sql)) return { rows: [{}] };
      if (/UPDATE interviews SET/i.test(sql)) {
        return { rows: [{ ...ivRow, status: 'scheduled', notes: null }] };
      }
      return { rows: [] };
    });

    // Run the real code: interviewService.reschedule().
    const res = await interviewService.reschedule(19, { id: 3, role: 'provider' }, {
      slot_start: '2028-01-03T05:00:00Z', notes: '',
    });
    assert.equal(res.interview.notes, null);
    const updateQ = clientQueries.find((q) => /UPDATE interviews SET/i.test(q.sql));

    // Check the result.
    assert.match(updateQ.sql, /notes = \$\d+/i);
    assert.ok(updateQ.params.includes(null));
  } finally {
    process.env.GOOGLE_REFRESH_TOKEN = prevRefresh;
  }
});
