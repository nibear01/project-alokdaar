import { query as poolQuery } from '../config/db.js';
import { sendEmail } from '../services/email.js';
import * as sms from '../services/sms.js';
import { publishNotification } from '../realtime/publish.js';






// ============================================================================
// WAIT UNTIL THE DATABASE ROW IS SAVED
// ============================================================================
const DEFAULT_COMMIT_WAIT_MS = [0, 50, 150, 400];




function sleep(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref?.();
  });
}




// The email is sent only if the notification row really exists. If the transaction was rolled
// back the row never appears, and no wrong email goes out.
async function waitForCommittedRow(dbQuery, inAppId, delays) {
  if (!inAppId) return true;

  for (const ms of delays) {
    if (ms > 0) await sleep(ms);

    try {
      const { rows } = await dbQuery('SELECT 1 FROM notifications WHERE id = $1', [inAppId]);
      if (rows?.length) return true;
    } catch {
      return false;
    }
  }

  return false;
}






// ============================================================================
// SEND THE EMAIL AND THE SMS
// ============================================================================
async function dispatchExternal({
  inAppId,
  emailRowId,
  smsRowId,
  wantEmail,
  wantSms,
  user,
  title,
  body,
  dbQuery = poolQuery,
  emailSender = sendEmail,
  smsSender = sms.send,
  commitWaitMs = DEFAULT_COMMIT_WAIT_MS,
}) {
  const committed = await waitForCommittedRow(dbQuery, inAppId, commitWaitMs);
  if (!committed) return { skippedRollback: true };

  // Email: try to send it and save whether it worked. A failure never stops the app.
  let emailStatus = 'skipped';

  if (wantEmail) {
    try {
      const r = await emailSender({
        to: user.email,
        name: user.name,
        subject: title || 'Alokdaar update',
        text: body || title || '',
      });

      emailStatus = r?.status || 'failed';
    } catch {
      emailStatus = 'failed';
    }

    if (emailRowId) {
      await dbQuery('UPDATE notifications SET status = $2 WHERE id = $1', [emailRowId, emailStatus]).catch(() => {});
    }
  }

  // SMS: the same.
  let smsStatus = 'skipped';

  if (wantSms) {
    try {
      const r = await smsSender({ to: user.phone, body: `${title ? `${title}: ` : ''}${body || ''}`.slice(0, 320) });
      smsStatus = r?.sent ? 'sent' : r?.failed ? 'failed' : 'skipped';
    } catch {
      smsStatus = 'failed';
    }

    if (smsRowId) {
      await dbQuery('UPDATE notifications SET status = $2 WHERE id = $1', [smsRowId, smsStatus]).catch(() => {});
    }
  }

  return { email: emailStatus, sms: smsStatus };
}






// ============================================================================
// NOTIFY ONE USER
// CODE SEGMENT 350 - tell a user about anything: await notify(client, { userId, kind: 'my_kind', title, body });
//          To open the right page on click, also add the kind in client notifications/targets.js.
// ============================================================================
/**
 * Notification fan-out (ARCHITECTURE §5.7): in-app always; email (nodemailer, services/email.js)
 * and SMS (BulkSMSBD/Twilio) honour the user's notification_preferences and are
 * skipped when the gateway is unconfigured.
 *
 * DB inserts + pg_notify stay inside the caller's transaction (`client`), while
 * external Email/SMS network calls run asynchronously after commit so open DB
 * transactions never hold locks across slow network I/O and rolled-back
 * transactions never send ghost emails/SMS.
 *
 * Options: `dedupHours` — skip entirely when the same (user, kind) was already
 * notified inside the window (used by scheduled reminder jobs).
 */
export async function notify(
  client,
  { userId, applicationId = null, interviewId = null, kind, title, body, dedupHours = 0 },
  _deps = {},
) {
  if (dedupHours > 0) {
    const { rows } = await client.query(
      `SELECT 1 FROM notifications
       WHERE user_id = $1 AND kind = $2 AND created_at > now() - ($3 || ' hours')::interval
       LIMIT 1`,
      [userId, kind, dedupHours],
    );

    if (rows.length) return { deduped: true };
  }

  // Database: reads users, notification_preferences.
  const { rows: users } = await client.query(
    `SELECT u.email, u.phone, u.name,
            COALESCE(p.email_enabled, TRUE) AS email_enabled,
            COALESCE(p.sms_enabled, TRUE) AS sms_enabled
     FROM users u
     LEFT JOIN notification_preferences p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );

  const user = users[0];
  if (!user) return { skipped: true, error: 'user not found' };


  const insert = (channel, status) =>
    client.query(
      `INSERT INTO notifications (user_id, application_id, interview_id, kind, channel, title, body, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, user_id, kind, title, body, application_id, interview_id, created_at`,
      [userId, applicationId, interviewId, kind, channel, title ?? null, body ?? null, status],
    );


  const { rows: [inApp] } = await insert('in_app', 'sent');

  // Live push: reaches the user's open tabs when the caller's transaction
  // commits, never if it rolls back (payload is clipped well under pg's 8 KB cap).
  await publishNotification(client, inApp);

  // Does the user want an email or an SMS, and do we have an address or number?
  const wantEmail = Boolean(user.email_enabled && user.email);
  const wantSms = Boolean(user.sms_enabled && user.phone);

  const emailInitial = wantEmail ? 'pending' : 'skipped';
  const smsInitial = wantSms ? 'pending' : 'skipped';

  const { rows: [emailRow] } = await insert('email', emailInitial);
  const { rows: [smsRow] } = await insert('sms', smsInitial);

  if (wantEmail || wantSms) {
    // Send them after this request is finished, so the user does not have to wait.
    const schedule = _deps.schedule || ((fn) => setImmediate(fn));

    schedule(() => {
      dispatchExternal({
        inAppId: inApp?.id,
        emailRowId: emailRow?.id,
        smsRowId: smsRow?.id,
        wantEmail,
        wantSms,
        user,
        title,
        body,
        dbQuery: _deps.dbQuery || poolQuery,
        emailSender: _deps.emailSender || sendEmail,
        smsSender: _deps.smsSender || sms.send,
        commitWaitMs: _deps.commitWaitMs || DEFAULT_COMMIT_WAIT_MS,
      }).catch((e) => console.error('[notify] external dispatch failed', kind, e.message));
    });
  }

  return { in_app: 'sent', email: emailInitial, sms: smsInitial };
}






// ============================================================================
// NOTIFY EVERY ADMIN
// ============================================================================
/**
 * Every admin gets the notification (help-desk tickets, documents waiting for
 * verification, newly published programmes). Same fan-out rules as notify().
 */
export async function notifyAdmins(client, payload) {
  const { rows } = await client.query(`SELECT id FROM users WHERE role = 'admin' ORDER BY id`);
  for (const { id } of rows) await notify(client, { ...payload, userId: id });
  return rows.length;
}






// ============================================================================
// NOTIFY AFTER THE WORK IS SAVED
// CODE SEGMENT 351 - the easiest way in a new feature: call it once, after COMMIT, with a list of messages.
// ============================================================================
/**
 * Fire-and-forget fan-out after the caller's transaction has committed, on its own
 * connection: a slow email/SMS gateway never delays the response, and a failed send
 * never undoes the action that caused it. Each item is a notify() payload; an item
 * with `toAdmins: true` goes to every admin instead of `userId`.
 */
export function notifyAfterCommit(items) {
  const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
  if (!list.length) return Promise.resolve();

  return (async () => {
    const { getClient } = await import('../config/db.js');
    const client = await getClient();

    try {
      for (const { toAdmins, ...payload } of list) {
        try {
          if (toAdmins) await notifyAdmins(client, payload);
          else if (payload.userId) await notify(client, payload);
        } catch (e) {
          console.error('[notify] failed', payload.kind, e.message);
        }
      }
    } finally {
      client.release();
    }
  })().catch((e) => console.error('[notify] fan-out failed', e.message));
}
