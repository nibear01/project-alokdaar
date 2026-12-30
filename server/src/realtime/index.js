/**
 * OWNER: Hemel (FR-M2-03 · live notifications)
 * PURPOSE: Wire the WebSocket hub to Postgres LISTEN.
 *
 *   notify() ──INSERT + pg_notify──► Postgres ──(on COMMIT)──► LISTEN client
 *        ──► hub.send(user) ──► that user's open browser tabs
 *
 * The database is only touched when something actually happens (one unread
 * count per delivered event, and only for users who are online) — nothing
 * runs on a timer per user, unlike polling.
 *
 * LISTEN needs a direct (session) connection: a Neon "-pooler" URL runs in
 * transaction mode and drops LISTEN. DATABASE_URL_DIRECT wins if set; otherwise
 * the "-pooler" part is removed from a Neon host.
 */
import pg from 'pg';
import { verifyAccessToken } from '../utils/tokens.js';
import * as repo from '../modules/notifications/repository.js';
import { createHub } from './hub.js';
import { CHANNEL } from './publish.js';






// ============================================================================
// STATE OF THIS SERVER
// ============================================================================
let hub = null;
let listener = null;
let retryMs = 1000;
let stopped = false;






// ============================================================================
// DATABASE ADDRESS FOR LISTEN
// ============================================================================
export function directDatabaseUrl(url = process.env.DATABASE_URL || '') {
  if (process.env.DATABASE_URL_DIRECT) return process.env.DATABASE_URL_DIRECT;
  return url.replace(/(@[^/]*?)-pooler(\.)/, '$1$2');
}






// ============================================================================
// SEND ONE EVENT TO THE OPEN TABS OF A USER
// ============================================================================
async function deliver(evt) {
  if (!hub || !evt?.user_id || !hub.isOnline(evt.user_id)) return;
  const unread = await repo.unreadCount(evt.user_id);
  if (evt.type === 'notification') hub.send(evt.user_id, { type: 'notification', item: evt.item, unread });
  else if (evt.type === 'unread') hub.send(evt.user_id, { type: 'unread', unread });
}






// ============================================================================
// LISTEN TO POSTGRES AND RECONNECT WHEN NEEDED
// ============================================================================
// If the connection breaks, retry() waits a little longer each time and connects again.
async function listen() {
  if (stopped) return;
  const url = directDatabaseUrl();

  const client = new pg.Client({
    connectionString: url,
    ssl: process.env.NODE_ENV === 'production' || url.includes('neon.tech') ? { rejectUnauthorized: false } : false,
    keepAlive: true,
  });


  const retry = (why) => {
    if (listener !== client) return; // already retrying
    listener = null;
    client.end().catch(() => {});
    if (stopped) return;
    console.warn(`[realtime] LISTEN lost (${why}); retrying in ${retryMs / 1000}s`);
    setTimeout(listen, retryMs).unref?.();
    retryMs = Math.min(retryMs * 2, 30_000);
  };


  // Listen to the database: it tells us when a new notification is saved.
  listener = client;
  client.on('error', (e) => retry(e.message));
  client.on('end', () => retry('connection ended'));

  client.on('notification', (msg) => {
    let evt;
    try { evt = JSON.parse(msg.payload); } catch { return; }
    deliver(evt).catch((e) => console.error('[realtime] deliver failed', e.message));
  });

  try {
    // Connect. If the connection is lost, try again after a longer and longer pause.
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
    retryMs = 1000;
    console.log('[realtime] listening for notifications');
  } catch (e) {
    retry(e.message);
  }
}






// ============================================================================
// START, STATUS AND STOP
// ============================================================================
/** Call once with the http.Server returned by app.listen(). */
// Starts the live connection (WebSocket at /api/ws). Called once from server/src/index.js.
export function startRealtime(server) {
  if (process.env.REALTIME_ENABLED === 'false') return null;
  const origins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);

  hub = createHub({
    verify: (token) => {
      const p = verifyAccessToken(token);
      return { userId: Number(p.sub), exp: p.exp };
    },
    allowedOrigins: origins,
  });

  hub.attach(server, '/api/ws');
  listen();
  return hub;
}




export function realtimeStats() {
  return hub ? { enabled: true, listening: Boolean(listener), ...hub.stats() } : { enabled: false };
}




// Closes everything when the server stops.
export async function stopRealtime() {
  stopped = true;
  hub?.close();
  const c = listener;
  listener = null;
  await c?.end().catch(() => {});
}
