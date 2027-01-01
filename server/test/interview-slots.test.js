/**
 * Interview times: automatic office hours, weekly times, any length, and moving an
 * interview whose Google event was deleted. The database is mocked.
 */
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://test:test@localhost:5432/test';
const { pool } = await import('../src/config/db.js');
const service = await import('../src/modules/interviews/service.js');






// ============================================================================
// SETUP: PRETEND DATABASE
// CODE SEGMENT 451 - a test without a real database: replace pool.query before each test and put it back after.
// ============================================================================
const provider = { id: 3, role: 'provider' };
const real = pool.query;
let weekly;
let busy;




beforeEach(() => {
  weekly = [];
  busy = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (sql, params) => {
    if (/SELECT provider_id FROM programs/i.test(sql)) return { rows: [{ provider_id: 3 }] };
    if (/INSERT INTO interview_slots/i.test(sql)) return { rows: [{ id: 9, duration_minutes: params[4] }] };
    if (/FROM interview_slots/i.test(sql)) return { rows: weekly };
    if (/FROM interviews i/i.test(sql)) return { rows: busy };
    return { rows: [] };
  };
});




afterEach(() => { pool.query = real; });






// ============================================================================
// TESTS
// ============================================================================
// 2 January 2028 is a Sunday; times below are UTC (Dhaka is +6).
const range = { from: '2028-01-01T18:00:00Z', to: '2028-01-08T18:00:00Z' };




const starts = (r) => r.slots.map((s) => s.slot_start.slice(0, 16));




test('no weekly times: office hours are offered, Sunday–Thursday, without the lunch hour', async () => {
  // Run the real code: service.availableSlots().
  const r = await service.availableSlots(7, provider, range);
  assert.equal(r.source, 'auto');
  assert.equal(r.slots.length, 5 * 12);
  assert.equal(starts(r)[0], '2028-01-02T04:00'); // 10:00 AM Dhaka
  assert.ok(!starts(r).includes('2028-01-02T07:00')); // 1:00 PM
  assert.ok(!starts(r).some((s) => /2028-01-0[78]/.test(s))); // Friday, Saturday
});




test('the chosen length sets the automatic times, and each interview ends inside office hours', async () => {
  // Run the real code: service.availableSlots().
  const r = await service.availableSlots(7, provider, { ...range, duration_minutes: 45 });
  assert.equal(r.slots.length, 5 * 8);
  assert.ok(r.slots.every((s) => s.duration_minutes === 45));
});




test('any length works: odd lengths start on a 5-minute mark, long ones may run through lunch', async () => {
  const at = async (n) => starts(await service.availableSlots(7, provider, { ...range, duration_minutes: n })).slice(0, 2);
  assert.deepEqual(await at(37), ['2028-01-02T04:00', '2028-01-02T04:40']);
  assert.deepEqual(await at(240), ['2028-01-02T04:00', '2028-01-03T04:00']);
  assert.deepEqual(await at(480), []); // longer than the working day: type a time instead
});




test('busy times are left out, back-to-back times are kept', async () => {
  busy = [{ id: 1, slot_start: new Date('2028-01-02T04:30:00Z'), duration_minutes: 30 }];
  const s = starts(await service.availableSlots(7, provider, range));
  assert.ok(s.includes('2028-01-02T04:00'));
  assert.ok(!s.includes('2028-01-02T04:30'));
  assert.ok(s.includes('2028-01-02T05:00'));
});




test('weekly times replace the automatic ones; when all are taken the automatic ones come back', async () => {
  weekly = [{ id: 1, weekday: 5, start_time: '16:30:00', duration_minutes: 30 }];

  // Run the real code: service.availableSlots().
  const own = await service.availableSlots(7, provider, range);
  assert.equal(own.source, 'weekly');
  assert.deepEqual(starts(own), ['2028-01-07T10:30']);
  busy = [{ id: 1, slot_start: new Date('2028-01-07T10:30:00Z'), duration_minutes: 30 }];
  assert.equal((await service.availableSlots(7, provider, range)).source, 'auto');
});




test('a programme can mix lengths, but times on one day still cannot overlap', async () => {
  weekly = [{ id: 1, weekday: 4, start_time: '10:00:00', duration_minutes: 30 }];
  const add = (start_time, duration_minutes) => service.addSlot(7, provider, { weekday: 4, start_time, duration_minutes });
  assert.equal((await add('10:30', 45)).slot.duration_minutes, 45);

  // This must be refused with SLOT_OVERLAP.
  await assert.rejects(add('10:15', 45), (e) => e.code === 'SLOT_OVERLAP');
});




test('rescheduling makes a new Google event when the old one was deleted', async () => {
  const saved = { ...process.env };
  const realFetch = global.fetch;
  const realConnect = pool.connect;
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 'r' });

  const iv = {
    id: 5, program_id: 7, application_id: 60, student_id: 22, provider_id: 3, status: 'scheduled', application_status: 'shortlisted',
    mode: 'online', duration_minutes: 30, slot_start: '2028-01-02T04:00:00Z', meet_link: 'https://meet.google.com/old', calendar_event_id: 'gone', program_title: 'P',
  };

  global.fetch = async (url, init = {}) => {
    const reply = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
    if (String(url).includes('oauth2')) return reply(200, { access_token: 't', expires_in: 3600 });
    if (init.method === 'PATCH') return reply(404, { error: { message: 'Not Found' } });
    return reply(200, { id: 'fresh', hangoutLink: 'https://meet.google.com/new' });
  };

  pool.query = async (sql) => ({ rows: /WHERE i\.id = \$1/i.test(sql) ? [iv] : [] });
  let update;

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.connect = async () => ({
    release() {},
    query: async (sql, params) => {
      if (/UPDATE interviews SET/i.test(sql)) { update = params; return { rows: [{ ...iv, meet_link: 'https://meet.google.com/new' }] }; }
      if (/FOR UPDATE OF i, a/i.test(sql)) return { rows: [iv] };
      return { rows: [] };
    },
  });

  try {
    // Run the real code: service.reschedule().
    const r = await service.reschedule(5, provider, { slot_start: '2028-01-03T04:00:00Z' });
    assert.equal(r.calendar, 'google');
    assert.ok(update.includes('fresh') && update.includes('https://meet.google.com/new'));
  } finally {
    global.fetch = realFetch;
    pool.connect = realConnect;
    for (const k of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  }
});
