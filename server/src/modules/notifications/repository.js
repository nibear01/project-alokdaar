import { query } from '../../config/db.js';






// ============================================================================
// CATEGORIES
// COPY ME: a new notification type: add its kind to one of these lines so the right filter shows it.
// ============================================================================
/**
 * Notification categories for the center's filter chips, by kind prefix
 * (kinds look like "application_approved:42"). Anything else is "other".
 */
export const CATEGORY_SQL = `CASE
  WHEN kind LIKE 'interview%' THEN 'interviews'
  WHEN kind LIKE 'application%' OR kind LIKE 'waitlist%' OR kind LIKE 'program%' OR kind LIKE 'status_shortcode%' THEN 'applications'
  WHEN kind LIKE 'document%' THEN 'documents'
  WHEN kind LIKE 'donation%' OR kind LIKE 'disbursement%' OR kind LIKE 'installments%' OR kind LIKE 'installment_%' OR kind LIKE 'renewal%' THEN 'money'
  WHEN kind LIKE 'ticket%' THEN 'support'
  ELSE 'other' END`;






// ============================================================================
// LISTS AND COUNTS
// ============================================================================
/** In-app notification center rows (email/SMS rows are delivery logs, not shown). */
// Database: reads notifications.
// NEW COLUMN notifications: add the column name to this SELECT, or the page will not get it.
export async function listForUser(userId, { unread, category, page, limit }) {
  const where = [`user_id = $1`, `channel = 'in_app'`];
  const params = [userId];
  if (unread === 'true') where.push('read_at IS NULL');
  if (unread === 'false') where.push('read_at IS NOT NULL');

  if (category) {
    params.push(category);
    where.push(`(${CATEGORY_SQL}) = $${params.length}`);
  }

  params.push(limit, (page - 1) * limit);

  const { rows } = await query(
    `SELECT id, kind, title, body, application_id, interview_id, read_at, created_at,
            ${CATEGORY_SQL} AS category,
            count(*) OVER() AS total_count
     FROM notifications
     WHERE ${where.join(' AND ')}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return rows;
}




// Database: reads notifications.
export async function unreadCount(userId) {
  const { rows } = await query(
    `SELECT count(*)::int AS unread FROM notifications
     WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`,
    [userId],
  );

  return rows[0].unread;
}




// AND user_id = $2 makes sure that a user can only change their own notifications.
// Database: changes notifications.
export async function markRead(userId, id) {
  const { rows } = await query(
    `UPDATE notifications SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2 AND channel = 'in_app'
     RETURNING id, read_at`,
    [id, userId],
  );

  return rows[0] || null;
}




/** Unread counts per category (for the filter chips). */
// Database: reads notifications.
export async function unreadByCategory(userId) {
  const { rows } = await query(
    `SELECT ${CATEGORY_SQL} AS category, count(*)::int AS unread
     FROM notifications
     WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL
     GROUP BY 1`,
    [userId],
  );

  return Object.fromEntries(rows.map((r) => [r.category, r.unread]));
}




// Database: changes notifications.
export async function markUnread(userId, id) {
  const { rows } = await query(
    `UPDATE notifications SET read_at = NULL
     WHERE id = $1 AND user_id = $2 AND channel = 'in_app'
     RETURNING id, read_at`,
    [id, userId],
  );

  return rows[0] || null;
}




// Database: changes notifications.
export async function markAllRead(userId) {
  const { rowCount } = await query(
    `UPDATE notifications SET read_at = now()
     WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`,
    [userId],
  );

  return rowCount;
}






// ============================================================================
// EMAIL AND SMS SETTINGS
// ============================================================================
// Database: reads users, notification_preferences.
// PRACTICE 1 (3 of 6): use this getPreferences() and delete the one below it.
// export async function getPreferences(userId) {
//   const { rows } = await query(
//     `SELECT COALESCE(p.email_enabled, TRUE) AS email_enabled,
//             COALESCE(p.sms_enabled, TRUE) AS sms_enabled,
//             COALESCE(p.weeklysummary_enabled, FALSE) AS weeklysummary_enabled
//      FROM users u
//      LEFT JOIN notification_preferences p ON p.user_id = u.id
//      WHERE u.id = $1`,
//     [userId],
//   );
//
//   return rows[0] || { email_enabled: true, sms_enabled: true, weeklysummary_enabled: false };
// }

export async function getPreferences(userId) {
  const { rows } = await query(
    `SELECT COALESCE(p.email_enabled, TRUE) AS email_enabled,
            COALESCE(p.sms_enabled, TRUE) AS sms_enabled
     FROM users u
     LEFT JOIN notification_preferences p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );

  return rows[0] || { email_enabled: true, sms_enabled: true };
}




// COPY ME notifications 2/5 (repository): add the row, or update it if the user already has one. Also add a new switch to getPreferences().
// Database: adds rows to notification_preferences.
// PRACTICE 1 (4 of 6): use this upsertPreferences() and delete the one below it.
// export async function upsertPreferences(userId, { email_enabled, sms_enabled, weeklysummary_enabled }) {
//   const current = await getPreferences(userId);
//
//   const next = {
//     email_enabled: email_enabled ?? current.email_enabled,
//     sms_enabled: sms_enabled ?? current.sms_enabled,
//     weeklysummary_enabled: weeklysummary_enabled ?? current.weeklysummary_enabled,
//   };
//
//   const { rows } = await query(
//     `INSERT INTO notification_preferences (user_id, email_enabled, sms_enabled, weeklysummary_enabled)
//      VALUES ($1, $2, $3, $4)
//      ON CONFLICT (user_id) DO UPDATE
//        SET email_enabled = $2, sms_enabled = $3, weeklysummary_enabled = $4, updated_at = now()
//      RETURNING email_enabled, sms_enabled, weeklysummary_enabled`,
//     [userId, next.email_enabled, next.sms_enabled, next.weeklysummary_enabled],
//   );
//
//   return rows[0];
// }

export async function upsertPreferences(userId, { email_enabled, sms_enabled }) {
  const current = await getPreferences(userId);

  const next = {
    email_enabled: email_enabled ?? current.email_enabled,
    sms_enabled: sms_enabled ?? current.sms_enabled,
  };

  const { rows } = await query(
    `INSERT INTO notification_preferences (user_id, email_enabled, sms_enabled)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE
       SET email_enabled = $2, sms_enabled = $3, updated_at = now()
     RETURNING email_enabled, sms_enabled`,
    [userId, next.email_enabled, next.sms_enabled],
  );

  return rows[0];
}






// ============================================================================
// SMS STATUS QUESTION
// ============================================================================
/** STATUS <application_id> lookup: application + owning student's phone. */
// Database: reads applications, users, programs.
export async function applicationForShortcode(applicationId) {
  const { rows } = await query(
    `SELECT a.id, a.status, a.student_id, u.phone AS student_phone, p.title AS program_title
     FROM applications a
     JOIN users u ON u.id = a.student_id
     JOIN programs p ON p.id = a.program_id
     WHERE a.id = $1`,
    [applicationId],
  );

  return rows[0] || null;
}






// ============================================================================
// LIVE UPDATES
// ============================================================================
/** In-app rows newer than `afterId` (for the live pop-ups), oldest first, capped. */
// Database: reads notifications.
export async function newerThan(userId, afterId, limit = 5) {
  const { rows } = await query(
    `SELECT id, kind, title, body, application_id, interview_id, read_at, created_at
     FROM notifications
     WHERE user_id = $1 AND channel = 'in_app' AND id > $2
     ORDER BY id DESC
     LIMIT $3`,
    [userId, afterId, limit],
  );

  return rows.reverse();
}




// Database: reads notifications.
export async function latestId(userId) {
  const { rows } = await query(
    `SELECT COALESCE(max(id), 0)::bigint AS id FROM notifications WHERE user_id = $1 AND channel = 'in_app'`,
    [userId],
  );

  return Number(rows[0].id);
}
