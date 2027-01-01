/**
 * Google Calendar + Meet for interviews (FR-RS-06 · Module 2 "External API: Google Calendar").
 *
 * Talks to the Calendar REST API directly (fetch, no SDK). Auth = OAuth 2.0 refresh token of the
 * Google account that owns the interview calendar:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN   (required to enable)
 *   GOOGLE_CALENDAR_ID   (optional, default "primary")
 *   GOOGLE_OAUTH_REDIRECT_URI (only for the one-time connect flow — see oauthUrls())
 * Get the refresh token once with `npm run google:connect` (docs: documents/api-flows/interviews.md).
 *
 * Without credentials isConfigured() is false and the interview module falls back to its
 * placeholder Meet link (dev/demo only).
 */
import crypto from 'node:crypto';






// ============================================================================
// ADDRESSES AND SETTINGS
// ============================================================================
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const API = 'https://www.googleapis.com/calendar/v3';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
/** Lets services/email.js send OTP and notification emails through the Gmail API. */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const TIMEOUT_MS = 10_000;
const TIME_ZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';






// ============================================================================
// ERROR TYPE AND CONFIGURATION CHECK
// ============================================================================
export class CalendarError extends Error {
  constructor(message, details) {
    super(message);
    this.status = 502;
    this.code = 'CALENDAR_UNAVAILABLE';
    this.details = details;
  }
}




export function isConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);
}




const calendarId = () => encodeURIComponent(process.env.GOOGLE_CALENDAR_ID || 'primary');






// ============================================================================
// ONE HTTP REQUEST WITH A TIME LIMIT
// CODE SEGMENT 422 - any call to an outside API: it has a timeout and gives a clear error.
// ============================================================================
async function http(url, init = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    throw new CalendarError(e.name === 'AbortError' ? 'Google Calendar timed out' : `Google Calendar unreachable: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
}






// ============================================================================
// ACCESS TOKEN
// ============================================================================
// ── access token (cached until shortly before expiry) ───────────────────
let cached = { token: null, expiresAt: 0 };




export function clearTokenCache() {
  cached = { token: null, expiresAt: 0 };
}




async function accessToken() {
  if (cached.token && Date.now() < cached.expiresAt - 60_000) return cached.token;

  const { ok, body } = await http(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });

  // Check first: stop with an error if this is wrong.
  if (!ok) {
    // invalid_grant = refresh token revoked/expired (e.g. consent screen still in "Testing": 7-day tokens)
    throw new CalendarError(`Google sign-in failed (${body?.error || 'unknown'}) — reconnect with npm run google:connect`, { google: body?.error });
  }

  cached = { token: body.access_token, expiresAt: Date.now() + Number(body.expires_in || 3600) * 1000 };
  return cached.token;
}






// ============================================================================
// CALL THE CALENDAR API
// ============================================================================
// 401 means the token is old: get a new one and try one more time. retried stops an endless loop.
async function api(method, path, body, retried = false) {
  const token = await accessToken();

  const res = await http(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  // Cached access token may have been revoked early or expired — clear and retry once.
  if (res.status === 401 && !retried) {
    cached = { token: null, expiresAt: 0 };
    return api(method, path, body, true);
  }

  // Checks. The function stops here with an error if one fails: DELETE.
  if (!res.ok && !(method === 'DELETE' && (res.status === 404 || res.status === 410))) {
    throw new CalendarError(`Google Calendar error ${res.status}: ${res.body?.error?.message || 'request failed'}`, { status: res.status });
  }
  return res.body;
}






// ============================================================================
// CREATE, MOVE AND CANCEL AN EVENT
// ============================================================================
function meetLinkOf(event) {
  return event?.hangoutLink
    || event?.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri
    || null;
}




// Works out the start and end time from the length in minutes.
function times(start, durationMinutes) {
  const s = new Date(start);
  const e = new Date(s.getTime() + Number(durationMinutes || 30) * 60_000);
  return { start: { dateTime: s.toISOString(), timeZone: TIME_ZONE }, end: { dateTime: e.toISOString(), timeZone: TIME_ZONE } };
}




/**
 * Create the interview event, invite the student (and provider), and get a real Meet link.
 * @returns {{ eventId: string, meetLink: string|null, htmlLink: string }}
 */
export async function createInterviewEvent({ programTitle, student, provider, start, durationMinutes, online, notes }) {
  const attendees = [student, provider]
    .filter((p) => p?.email)
    .map((p) => ({ email: p.email, displayName: p.name || undefined }));

  const event = {
    summary: `Interview · ${programTitle} (Alokdaar)`,
    description: [
      `Scholarship interview for "${programTitle}" with ${student?.name || 'the applicant'}.`,
      notes ? `Notes from the provider: ${notes}` : null,
      'Scheduled through Alokdaar — reschedule requests go through the Alokdaar app.',
    ].filter(Boolean).join('\n\n'),
    ...times(start, durationMinutes),
    attendees,
    guestsCanModify: false,
    reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 24 * 60 }, { method: 'popup', minutes: 30 }] },
    ...(online ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  };

  let created = await api('POST', `/calendars/${calendarId()}/events?conferenceDataVersion=1&sendUpdates=all`, event);

  // Meet creation is usually immediate; if still pending, read the event back once.
  if (online && !meetLinkOf(created) && created?.conferenceData?.createRequest?.status?.statusCode === 'pending') {
    const pollMs = Number(process.env.CALENDAR_POLL_MS ?? 1500);
    if (pollMs > 0) await new Promise((r) => setTimeout(r, pollMs));
    created = await api('GET', `/calendars/${calendarId()}/events/${encodeURIComponent(created.id)}`);
  }

  return { eventId: created.id, meetLink: online ? meetLinkOf(created) : null, htmlLink: created.htmlLink };
}




/** Move an existing event (add Meet if switching to online, clear conferenceData if switching away). Guests are notified. */
export async function updateInterviewEvent(eventId, { start, durationMinutes, online, hasMeet }) {
  const patch = {
    ...times(start, durationMinutes),
    ...(online && !hasMeet
      ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
      : !online && hasMeet
        ? { conferenceData: null }
        : {}),
  };

  let updated = await api('PATCH', `/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=all`, patch);

  // Meet creation is usually immediate; if still pending, read the event back once.
  if (online && !meetLinkOf(updated) && updated?.conferenceData?.createRequest?.status?.statusCode === 'pending') {
    const pollMs = Number(process.env.CALENDAR_POLL_MS ?? 1500);
    if (pollMs > 0) await new Promise((r) => setTimeout(r, pollMs));
    updated = await api('GET', `/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}`);
  }

  return { eventId: updated.id, meetLink: online ? meetLinkOf(updated) : null };
}




/** Cancel the event; guests receive a cancellation email. Already-deleted events are fine. */
export async function cancelInterviewEvent(eventId) {
  if (!eventId) return;
  await api('DELETE', `/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}?sendUpdates=all`);
}

// ── one-time OAuth connect (gets the refresh token) ─────────────────────






// ============================================================================
// CONNECT THE GOOGLE ACCOUNT (DONE ONCE)
// ============================================================================
export function redirectUri() {
  return process.env.GOOGLE_OAUTH_REDIRECT_URI || `http://localhost:${process.env.PORT || 4000}/api/integrations/google/callback`;
}




function stateSecret() {
  const s = process.env.JWT_SECRET;

  // Check first: stop with an error if this is wrong.
  if (!s) throw new Error('JWT_SECRET is required to sign the OAuth state');
  return s;
}




/** Signed, 15-minute state value encoding target (`calendar` or `gmail`) so only links we generated can complete the flow. */
export function makeState({ gmail = false } = {}) {
  const target = gmail ? 'gmail' : 'calendar';
  const payload = `${Date.now() + 15 * 60_000}.${target}_${crypto.randomBytes(8).toString('hex')}`;
  const sig = crypto.createHmac('sha256', stateSecret()).update(payload).digest('hex').slice(0, 32);
  return `${payload}.${sig}`;
}




/** Verify state and return its signed payload ({ gmail }), or null if invalid/expired. */
export function parseState(state) {
  const parts = String(state || '').split('.');
  if (parts.length !== 3) return null;
  const [exp, nonce, sig] = parts;
  const expected = crypto.createHmac('sha256', stateSecret()).update(`${exp}.${nonce}`).digest('hex').slice(0, 32);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || !(Number(exp) > Date.now())) {
    return null;
  }
  return { gmail: nonce.startsWith('gmail_') };
}




export function verifyState(state) {
  return parseState(state) !== null;
}




/** `gmail: true` asks for permission to send email instead of managing the calendar. */
export function consentUrl({ gmail = false } = {}) {
  if (!process.env.GOOGLE_CLIENT_ID) throw new Error('Set GOOGLE_CLIENT_ID (and GOOGLE_CLIENT_SECRET) in server/.env first');

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: gmail ? GMAIL_SCOPE : CALENDAR_SCOPE,
    access_type: 'offline', // → refresh token
    prompt: 'consent',      // always return a refresh token, even on re-consent
    include_granted_scopes: 'true',
    state: makeState({ gmail }),
  });

  return `${AUTH_URL}?${params}`;
}




/** Exchange the one-time code from Google for tokens (refresh_token is what we keep). */
export async function exchangeCode(code) {
  const { ok, body } = await http(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
    }),
  });

  // Check first: stop with an error if this is wrong.
  if (!ok) throw new CalendarError(`Google rejected the code (${body?.error || 'unknown'})`, { google: body?.error });
  return body;
}
