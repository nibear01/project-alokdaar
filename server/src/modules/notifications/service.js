import crypto from 'crypto';
import { query } from '../../config/db.js';
import * as sms from '../../services/sms.js';
import * as repo from './repository.js';
import { publishUnread } from '../../realtime/publish.js';






// ============================================================================
// HELPER
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}






// ============================================================================
// LIST AND MARK AS READ
// ============================================================================
/** Notification center list + unread badge (FR-M2-03). */
export async function listMine(user, filters) {
  const rows = await repo.listForUser(user.id, filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;

  return {
    items: rows.map(({ total_count, ...n }) => n),
    unread: await repo.unreadCount(user.id),
    unread_by_category: await repo.unreadByCategory(user.id),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}




export async function markRead(user, id) {
  // Ask the database: mark read (repo.markRead, in repository.js).
  const row = await repo.markRead(user.id, id);
  if (!row) throw err('Notification not found', 'NOT_FOUND', 404);
  publishUnread(user.id).catch(() => {});
  return { id: row.id, read_at: row.read_at, unread: await repo.unreadCount(user.id) };
}




export async function markUnread(user, id) {
  const row = await repo.markUnread(user.id, id);

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!row) throw err('Notification not found', 'NOT_FOUND', 404);
  publishUnread(user.id).catch(() => {});
  return { id: row.id, read_at: null, unread: await repo.unreadCount(user.id) };
}




export async function markAllRead(user) {
  const marked = await repo.markAllRead(user.id);
  publishUnread(user.id).catch(() => {});
  return { marked, unread: 0 };
}






// ============================================================================
// EMAIL AND SMS SETTINGS
// ============================================================================
export function getPreferences(user) {
  return repo.getPreferences(user.id);
}




// COPY ME notifications 3/5 (service): user.id comes from the login, so people can only change their own settings.
export async function updatePreferences(user, data) {
  return { preferences: await repo.upsertPreferences(user.id, data) };
}

// ------------------------------------------------- STATUS shortcode (FR-M2-03)






// ============================================================================
// ANSWER AN SMS LIKE "STATUS 42"
// COPY ME: a new SMS command: add another pattern like this one and a branch in handleInboundSms().
// ============================================================================
const STATUS_RE = /^\s*status\s+(\d{1,12})\s*$/i;




export function parseShortcode(text) {
  const m = String(text || '').match(STATUS_RE);
  return m ? Number(m[1]) : null;
}




// The text of the SMS answer for each status.
const STATUS_TEXT = {
  submitted: 'submitted and waiting for review',
  under_review: 'under review',
  shortlisted: 'shortlisted — watch for an interview slot',
  approved: 'approved — congratulations!',
  waitlisted: 'waitlisted',
  rejected: 'not selected this cycle',
  withdrawn: 'withdrawn',
};




/**
 * Inbound SMS webhook: "STATUS <application_id>" → reply with the current status.
 * Only answers the phone number that owns the application (no PII to strangers,
 * and no outbound SMS for unmatched/non-existent applications to prevent SMS bombing).
 * Always 200 to the gateway; `replied` says whether a reply was sent.
 */
export async function handleInboundSms({ from, text }) {
  const applicationId = parseShortcode(text);
  if (!applicationId) {
    return { ok: true, handled: false, replied: false, hint: 'Expected: STATUS <application_id>' };
  }

  const app = await repo.applicationForShortcode(applicationId);
  if (!app || !app.student_phone || !sms.samePhone(from, app.student_phone)) {
    return { ok: true, handled: true, replied: false };
  }

  const reply = `Alokdaar: application #${app.id} (${app.program_title}) is ${STATUS_TEXT[app.status] || app.status}.`;
  const result = await sms.send({ to: app.student_phone, body: reply });

  await query(
    `INSERT INTO notifications (user_id, application_id, kind, channel, title, body, status)
     VALUES ($1, $2, 'status_shortcode', 'sms', 'STATUS reply', $3, $4)`,
    [app.student_id, app.id, reply, result.sent ? 'sent' : result.failed ? 'failed' : 'skipped'],
  );

  return { ok: true, handled: true, replied: Boolean(result.sent || result.skipped) };
}




// COPY ME: protect a URL that another company's server calls: compare a shared secret.
/** Shared-secret guard for the public webhook (required in production; header/body only). */
export function assertWebhookSecret(req) {
  const expected = process.env.SMS_WEBHOOK_SECRET;

  if (!expected) {
    // Checks. The function stops here with an error if one fails: WEBHOOK_NOT_CONFIGURED.
    if (process.env.NODE_ENV === 'production') {
      throw err('SMS webhook secret is not configured', 'WEBHOOK_NOT_CONFIGURED', 503);
    }
    return; // dev: open
  }

  const got = req.get?.('x-webhook-secret') ?? req.headers?.['x-webhook-secret'] ?? req.body?.secret;

  // Checks. The function stops here with an error if one fails: UNAUTHENTICATED.
  if (typeof got !== 'string' || !got) {
    throw err('Bad webhook secret', 'UNAUTHENTICATED', 401);
  }
  const a = Buffer.from(got, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw err('Bad webhook secret', 'UNAUTHENTICATED', 401);
  }
}






// ============================================================================
// LIVE UPDATES
// ============================================================================
/**
 * Live poll for the header bell + top-of-screen pop-ups. Without `after` it only
 * returns the cursor (so a fresh page never replays old notifications as pop-ups).
 */
export async function poll(user, { after }) {
  const unread = await repo.unreadCount(user.id);
  if (after == null) return { unread, cursor: await repo.latestId(user.id), items: [] };
  const items = await repo.newerThan(user.id, after);
  return { unread, cursor: items.length ? Number(items[items.length - 1].id) : after, items };
}
