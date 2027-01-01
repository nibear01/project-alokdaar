import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createHub } from '../src/realtime/hub.js';
import { directDatabaseUrl } from '../src/realtime/index.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
// Tokens in these tests: "user-<id>" is valid, "expiring" expires in ~0.3 s, anything else is rejected.
function verify(token) {
  if (token === 'expiring') return { userId: 9, exp: (Date.now() + 300) / 1000 };
  const m = /^user-(\d+)$/.exec(token);
  if (!m) throw new Error('bad token');
  return { userId: Number(m[1]) };
}




async function start(opts = {}) {
  const server = http.createServer();
  const hub = createHub({ verify, authTimeoutMs: 300, ...opts });
  hub.attach(server, '/api/ws');
  await new Promise((r) => server.listen(0, r));
  const url = `ws://127.0.0.1:${server.address().port}/api/ws`;
  const stop = () => new Promise((r) => { hub.close(); server.close(r); });
  return { hub, url, stop };
}




function connect(url, headers) {
  const ws = new WebSocket(url, { headers });
  const inbox = [];
  const waiters = [];

  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw));
    const w = waiters.shift();
    if (w) w(msg); else inbox.push(msg);
  });

  const closed = new Promise((r) => ws.on('close', (code) => r(code)));
  const next = () => (inbox.length ? Promise.resolve(inbox.shift()) : new Promise((r) => waiters.push(r)));
  const open = new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  return { ws, next, closed, open };
}




// ============================================================================
// TESTS FOR LIVE NOTIFICATIONS
// CODE SEGMENT 458 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('a socket that signs in gets only its own user\'s messages', async () => {
  const { hub, url, stop } = await start();
  const a = connect(url); const b = connect(url);
  await Promise.all([a.open, b.open]);
  a.ws.send(JSON.stringify({ type: 'auth', token: 'user-1' }));
  b.ws.send(JSON.stringify({ type: 'auth', token: 'user-2' }));

  // Check the result.
  assert.deepEqual(await a.next(), { type: 'ready' });
  assert.deepEqual(await b.next(), { type: 'ready' });

  assert.equal(hub.isOnline(1), true);
  assert.equal(hub.send(1, { type: 'unread', unread: 3 }), 1);
  assert.deepEqual(await a.next(), { type: 'unread', unread: 3 });
  assert.equal(hub.send(42, { type: 'unread', unread: 1 }), 0); // nobody online

  a.ws.close(); b.ws.close();
  await Promise.all([a.closed, b.closed]);
  await stop();
});




test('two tabs of the same user both get the message', async () => {
  const { hub, url, stop } = await start();
  const t1 = connect(url); const t2 = connect(url);
  await Promise.all([t1.open, t2.open]);
  for (const t of [t1, t2]) t.ws.send(JSON.stringify({ type: 'auth', token: 'user-5' }));
  await t1.next(); await t2.next();

  // Check the result.
  assert.equal(hub.send(5, { type: 'unread', unread: 0 }), 2);
  assert.equal(hub.stats().sockets, 2);
  t1.ws.close(); t2.ws.close();
  await Promise.all([t1.closed, t2.closed]);

  // the server sees the close a moment after the client does
  for (let i = 0; i < 50 && hub.isOnline(5); i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(hub.isOnline(5), false);
  await stop();
});




test('a bad token is closed with 4401', async () => {
  const { url, stop } = await start();
  const c = connect(url);
  await c.open;
  c.ws.send(JSON.stringify({ type: 'auth', token: 'forged' }));
  assert.equal(await c.closed, 4401);
  await stop();
});




test('a socket that never signs in is closed after the timeout', async () => {
  const { url, stop } = await start();
  const c = connect(url);
  await c.open;
  assert.equal(await c.closed, 4401);
  await stop();
});




test('the socket closes with 4001 when its access token expires', async () => {
  const { url, stop } = await start();
  const c = connect(url);
  await c.open;
  c.ws.send(JSON.stringify({ type: 'auth', token: 'expiring' }));
  await c.next();
  assert.equal(await c.closed, 4001);
  await stop();
});




test('a foreign origin is refused', async () => {
  const { url, stop } = await start({ allowedOrigins: ['http://localhost:5173'] });
  const c = connect(url, { Origin: 'https://evil.example' });
  await c.open;
  assert.equal(await c.closed, 1008);
  await stop();
});




test('LISTEN uses a direct Neon host, not the pooler', () => {
  const prev = process.env.DATABASE_URL_DIRECT;
  delete process.env.DATABASE_URL_DIRECT;

  // Check the result.
  assert.equal(
    directDatabaseUrl('postgresql://u:p@ep-cool-1234-pooler.ap-southeast-1.aws.neon.tech/db?sslmode=require'),
    'postgresql://u:p@ep-cool-1234.ap-southeast-1.aws.neon.tech/db?sslmode=require',
  );

  assert.equal(directDatabaseUrl('postgresql://u:p@localhost:5432/db'), 'postgresql://u:p@localhost:5432/db');
  if (prev !== undefined) process.env.DATABASE_URL_DIRECT = prev;
});
