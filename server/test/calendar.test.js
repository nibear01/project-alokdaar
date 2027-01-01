/**
 * OWNER: Naved Abrar Nibir (22201025) — Module 2 · Google Calendar (FR-RS-06)
 * PURPOSE: Unit tests for services/calendar.js against a fake Google (global fetch is mocked),
 *          so they run without credentials or network.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
process.env.GOOGLE_REFRESH_TOKEN = 'test-refresh';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-state';
const calendar = await import('../src/services/calendar.js');

const realFetch = global.fetch;
let calls = [];
let replies = [];




const reply = (status, body) => replies.push({ status, body });




beforeEach(() => {
  calls = [];
  replies = [];

  global.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    const r = replies.shift() || { status: 500, body: { error: 'no reply queued' } };
    return { ok: r.status < 400, status: r.status, text: async () => (r.body == null ? '' : JSON.stringify(r.body)) };
  };
});




after(() => { global.fetch = realFetch; });




// ============================================================================
// TESTS FOR GOOGLE CALENDAR EVENTS AND LOGIN
// CODE SEGMENT 437 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('isConfigured needs client id, secret and refresh token', () => {
  assert.equal(calendar.isConfigured(), true);
  const saved = process.env.GOOGLE_REFRESH_TOKEN;
  delete process.env.GOOGLE_REFRESH_TOKEN;
  assert.equal(calendar.isConfigured(), false);
  process.env.GOOGLE_REFRESH_TOKEN = saved;
});




test('creates an event with a Meet request, invites student + provider, emails guests', async () => {
  reply(200, { access_token: 'ya29.token', expires_in: 3600 });
  reply(200, { id: 'evt123', htmlLink: 'https://calendar.google.com/event?eid=x', hangoutLink: 'https://meet.google.com/abc-defg-hij' });

  const ev = await calendar.createInterviewEvent({
    programTitle: 'Rural Girls STEM', student: { email: 'student@example.com', name: 'Nusrat' },
    provider: { email: 'provider@example.com', name: 'Shikkha Trust' },
    start: '2026-12-20T05:00:00.000Z', durationMinutes: 30, online: true, notes: 'Bring transcript',
  });

  // Check the result.
  assert.deepEqual(ev, { eventId: 'evt123', meetLink: 'https://meet.google.com/abc-defg-hij', htmlLink: 'https://calendar.google.com/event?eid=x' });

  const [tokenCall, insertCall] = calls;
  assert.match(tokenCall.url, /oauth2\.googleapis\.com\/token/);
  assert.match(String(tokenCall.body), /grant_type=refresh_token/);
  assert.match(insertCall.url, /\/calendars\/primary\/events\?conferenceDataVersion=1&sendUpdates=all$/);
  assert.equal(insertCall.headers.Authorization, 'Bearer ya29.token');
  const body = JSON.parse(insertCall.body);

  // Check the result.
  assert.deepEqual(body.attendees.map((a) => a.email), ['student@example.com', 'provider@example.com']);
  assert.equal(body.conferenceData.createRequest.conferenceSolutionKey.type, 'hangoutsMeet');
  assert.equal(body.start.dateTime, '2026-12-20T05:00:00.000Z');
  assert.equal(body.end.dateTime, '2026-12-20T05:30:00.000Z');
  assert.match(body.description, /Bring transcript/);
});




test('in-person interviews get an invite but no Meet link', async () => {
  // access token is cached from the previous test → only the insert call happens
  reply(200, { id: 'evt456', htmlLink: 'https://calendar.google.com/x' });
  const ev = await calendar.createInterviewEvent({
    programTitle: 'P', student: { email: 's@example.com' }, start: '2026-12-21T05:00:00Z', online: false,
  });
  assert.equal(ev.meetLink, null);
  assert.equal(JSON.parse(calls[0].body).conferenceData, undefined);
});




test('reads the Meet link from conferenceData when hangoutLink is absent', async () => {
  reply(200, { id: 'e', conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:+1' }, { entryPointType: 'video', uri: 'https://meet.google.com/xyz-abcd-efg' }] } });
  const ev = await calendar.createInterviewEvent({ programTitle: 'P', student: { email: 's@example.com' }, start: '2026-12-22T05:00:00Z', online: true });
  assert.equal(ev.meetLink, 'https://meet.google.com/xyz-abcd-efg');
});




test('Google errors become a 502 CALENDAR_UNAVAILABLE for the provider', async () => {
  reply(403, { error: { message: 'Calendar usage limits exceeded.' } });

  // This must be refused with CALENDAR_UNAVAILABLE.
  await assert.rejects(
    calendar.createInterviewEvent({ programTitle: 'P', student: { email: 's@example.com' }, start: '2026-12-23T05:00:00Z', online: true }),
    (e) => e.status === 502 && e.code === 'CALENDAR_UNAVAILABLE' && /usage limits/.test(e.message),
  );
});




test('cancelling an event that is already gone is not an error', async () => {
  reply(410, { error: { message: 'Resource has been deleted' } });
  await calendar.cancelInterviewEvent('gone-event');
  assert.match(calls[0].url, /\/events\/gone-event\?sendUpdates=all$/);
  assert.equal(calls[0].method, 'DELETE');
});




test('OAuth state is signed and expires; tampering is rejected', () => {
  const state = calendar.makeState();
  assert.equal(calendar.verifyState(state), true);
  const flipped = `${state.slice(0, -1)}${state.endsWith('a') ? 'b' : 'a'}`; // always a different signature
  assert.equal(calendar.verifyState(flipped), false);
  const [, nonce, sig] = state.split('.');
  assert.equal(calendar.verifyState(`${Date.now() - 1000}.${nonce}.${sig}`), false); // expired / re-signed
  assert.equal(calendar.verifyState('garbage'), false);
});




test('consent URL asks for offline access to calendar events at our redirect URI', () => {
  const url = new URL(calendar.consentUrl());
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  assert.equal(url.searchParams.get('scope'), calendar.CALENDAR_SCOPE);
  assert.equal(url.searchParams.get('redirect_uri'), calendar.redirectUri());
  assert.ok(calendar.verifyState(url.searchParams.get('state')));
});
