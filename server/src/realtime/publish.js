/**
 * OWNER: Hemel (FR-M2-03 · live notifications)
 * PURPOSE: Announce a notification change through Postgres NOTIFY.
 *
 * Why Postgres and not an in-memory event: pg_notify() sent inside a
 * transaction is delivered only when that transaction COMMITS (and never if it
 * rolls back), so a socket can't show a notification for an action that failed.
 * Every API instance LISTENs on the same channel, so this also works when the
 * server is scaled to more than one instance.
 */
import { query } from '../config/db.js';






// ============================================================================
// CHANNEL NAME AND TEXT LIMIT
// ============================================================================
export const CHANNEL = 'alokdaar_notifications';




// NOTIFY payloads are capped at 8000 bytes; keep well under it.
const clip = (s, n) => (s == null ? null : String(s).slice(0, n));






// ============================================================================
// NEW NOTIFICATION
// ============================================================================
/** A new in-app notification row → its owner's open tabs. */
export function publishNotification(client, row) {
  const payload = {
    type: 'notification',
    user_id: Number(row.user_id),
    item: {
      id: Number(row.id),
      kind: row.kind,
      title: clip(row.title, 300),
      body: clip(row.body, 1500),
      application_id: row.application_id,
      interview_id: row.interview_id,
      read_at: null,
      created_at: row.created_at,
    },
  };

  return (client || { query }).query('SELECT pg_notify($1, $2)', [CHANNEL, JSON.stringify(payload)]);
}






// ============================================================================
// THE UNREAD NUMBER CHANGED
// ============================================================================
/** Read / unread / read-all changed → refresh the badge in the user's other tabs. */
export function publishUnread(userId) {
  return query('SELECT pg_notify($1, $2)', [CHANNEL, JSON.stringify({ type: 'unread', user_id: Number(userId) })]);
}
