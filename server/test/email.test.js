// OWNER: Hemel Uddin Chowdhury (22299367) — email delivery through nodemailer (OTP + notifications).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isUndeliverable, provider, sendEmail } from '../src/services/email.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const KEYS = ['EMAIL_PROVIDER', 'GMAIL_REFRESH_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN',
  'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'];
let saved;
const realFetch = globalThis.fetch;




beforeEach(() => { saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])); KEYS.forEach((k) => delete process.env[k]); });




afterEach(() => {
  KEYS.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k])));
  globalThis.fetch = realFetch;
});




const google = () => Object.assign(process.env, { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' });




// ============================================================================
// TESTS FOR SENDING EMAILS
// CODE SEGMENT 441 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('provider: console without credentials, gmail or smtp when configured', () => {
  assert.equal(provider(), 'console');
  Object.assign(process.env, { SMTP_USER: 'a@gmail.com', SMTP_PASS: 'x' });
  assert.equal(provider(), 'smtp');
  google(); process.env.GMAIL_REFRESH_TOKEN = 'r';
  assert.equal(provider(), 'gmail', 'gmail wins when both are set (works on Render free)');
  process.env.EMAIL_PROVIDER = 'smtp';
  assert.equal(provider(), 'smtp');
});




test('provider: a forced provider without its credentials falls back to console', () => {
  process.env.EMAIL_PROVIDER = 'gmail';
  assert.equal(provider(), 'console');
  google(); process.env.GOOGLE_REFRESH_TOKEN = 'calendar-token';
  assert.equal(provider(), 'gmail', 'a calendar token granted gmail.send may be reused');
});




test('demo addresses are never emailed', async () => {
  assert.ok(isUndeliverable('student@alokdaar.local'));
  assert.ok(!isUndeliverable('someone@gmail.com'));
  google(); process.env.GMAIL_REFRESH_TOKEN = 'r';
  globalThis.fetch = () => { throw new Error('must not be called'); };
  assert.equal((await sendEmail({ to: 'x@alokdaar.local', subject: 's', text: 't' })).status, 'skipped');
});




test('gmail: nodemailer builds the message and the Gmail API gets it base64url-encoded', async () => {
  google(); Object.assign(process.env, { GMAIL_REFRESH_TOKEN: 'r', EMAIL_FROM: 'alokdaar.app@gmail.com' });
  const calls = [];

  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    return new Response('{}', { status: 200 });
  };

  const r = await sendEmail({ to: 'student@gmail.com', name: 'Nusrat', subject: 'Your Alokdaar verification code', text: 'Code: 123456' });

  // Check the result.
  assert.equal(r.status, 'sent');
  const send = calls.find((c) => c.url.includes('gmail.googleapis.com'));
  assert.equal(send.init.headers.Authorization, 'Bearer tok');
  const mime = Buffer.from(JSON.parse(send.init.body).raw, 'base64url').toString();

  // Check the result.
  assert.match(mime, /Subject: Your Alokdaar verification code/);
  assert.match(mime, /To: Nusrat <student@gmail.com>/);
  assert.match(mime, /From: Alokdaar <alokdaar.app@gmail.com>/);
  assert.match(mime, /Code: 123456/);
});




test('gmail: an API refusal is reported, never thrown', async () => {
  google(); process.env.GMAIL_REFRESH_TOKEN = 'r';
  globalThis.fetch = async (url) => (String(url).includes('oauth2')
    ? new Response(JSON.stringify({ access_token: 'tok2', expires_in: 3600 }))
    : new Response(JSON.stringify({ error: { message: 'Insufficient Permission' } }), { status: 403 }));
  const r = await sendEmail({ to: 'student@gmail.com', subject: 's', text: 't' });
  assert.equal(r.status, 'failed');
  assert.match(r.error, /403.*Insufficient Permission/);
});
