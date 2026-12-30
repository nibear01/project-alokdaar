/**
 * OWNER: Hemel (FR-M2-03 · live notifications)
 * PURPOSE: WebSocket hub. Keeps the open sockets of each signed-in user and
 *          pushes JSON messages to them. Knows nothing about the database, so
 *          it can be tested on its own (see test/realtime-hub.test.js).
 *
 * Protocol (one socket per browser tab):
 *   client → { type: 'auth', token }        first message, within authTimeoutMs
 *   server → { type: 'ready' }              authenticated
 *   server → { type: 'notification', item, unread } | { type: 'unread', unread }
 *   client → { type: 'ping' } / server → { type: 'pong' }   optional app-level ping
 *
 * Close codes: 4401 not authenticated · 4001 access token expired (client
 * refreshes the token and reconnects) · 1008 origin not allowed · 1001 server
 * shutting down.
 *
 * Why the token goes in the first message, not the URL: URLs end up in proxy
 * and server logs; a message body does not.
 */
import { WebSocketServer } from 'ws';






// ============================================================================
// WEBSOCKET HUB: WHO IS ONLINE AND HOW TO REACH THEM
// ============================================================================
export function createHub({
  verify,                  // (token) => { userId, exp? }  — throws when invalid
  allowedOrigins = null,   // array of origins, or null to allow any
  authTimeoutMs = 5000,
  heartbeatMs = 30_000,
  onReady = null,          // (userId) => void, after a socket authenticates
} = {}) {
  const sockets = new Map(); // userId → Set<WebSocket>
  let wss = null;
  let beat = null;


  // One user can have several tabs open, so every user id has a SET of sockets.
  const add = (userId, ws) => {
    if (!sockets.has(userId)) sockets.set(userId, new Set());
    sockets.get(userId).add(ws);
  };


  const remove = (ws) => {
    const set = ws.userId != null ? sockets.get(ws.userId) : null;
    if (!set) return;
    set.delete(ws);
    if (!set.size) sockets.delete(ws.userId);
  };


  // Sends only when the socket is still open, because sending on a closed one would fail.
  const json = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };


  // A new socket must send its token first. Without a valid token in time it is closed (4401).
  function onConnection(ws, req) {
    const origin = req.headers.origin;

    if (allowedOrigins && origin && !allowedOrigins.includes(origin)) {
      ws.close(1008, 'origin not allowed');
      return;
    }

    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const authTimer = setTimeout(() => ws.close(4401, 'auth timeout'), authTimeoutMs);
    let expiryTimer = null;

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { msg = null; }

      if (ws.userId == null) {
        if (msg?.type !== 'auth' || typeof msg.token !== 'string') return ws.close(4401, 'unauthorized');
        let who;
        try { who = verify(msg.token); } catch { return ws.close(4401, 'unauthorized'); }
        if (!who?.userId) return ws.close(4401, 'unauthorized');
        clearTimeout(authTimer);
        ws.userId = who.userId;
        add(ws.userId, ws);

        // The socket is only as good as the token that opened it.
        if (who.exp) {
          const ms = who.exp * 1000 - Date.now();
          expiryTimer = setTimeout(() => ws.close(4001, 'token expired'), Math.max(ms, 0));
        }

        json(ws, { type: 'ready' });
        onReady?.(ws.userId);
        return undefined;
      }

      if (msg?.type === 'ping') json(ws, { type: 'pong' });
      return undefined;
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      clearTimeout(expiryTimer);
      remove(ws);
    });

    ws.on('error', () => { /* a broken socket just closes */ });
  }


  // The answer that is sent back.
  return {
    /** Attach to an http.Server; sockets live at `path`. */
    attach(server, path = '/api/ws') {
      wss = new WebSocketServer({ server, path, maxPayload: 4 * 1024 });
      wss.on('connection', onConnection);

      // Drop sockets that stopped answering pings (sleeping laptops, dead Wi-Fi).
      beat = setInterval(() => {
        for (const ws of wss.clients) {
          if (!ws.isAlive) { ws.terminate(); continue; }
          ws.isAlive = false;
          ws.ping();
        }
      }, heartbeatMs);

      beat.unref?.();
      return wss;
    },

    /** Push a message to every open tab of a user. Returns how many got it. */
    send(userId, msg) {
      const set = sockets.get(Number(userId));
      if (!set) return 0;
      for (const ws of set) json(ws, msg);
      return set.size;
    },

    isOnline(userId) {
      return sockets.has(Number(userId));
    },

    stats() {
      let tabs = 0;
      for (const set of sockets.values()) tabs += set.size;
      return { users: sockets.size, sockets: tabs };
    },

    close() {
      clearInterval(beat);
      if (!wss) return;
      for (const ws of wss.clients) ws.close(1001, 'server shutting down');
      wss.close();
    },
  };
}
