/**
 * ShurjoPay wrapper (v2 API) — the second payment gateway, used while the
 * SSLCommerz sandbox is offline. Same shape as services/sslcommerz.js:
 * create a hosted-checkout payment, then confirm it ONLY through the gateway's
 * own server-to-server verification (never trust the browser redirect alone).
 *
 * Flow: get_token → secret-pay (returns checkout_url + sp_order_id) → donor pays
 * on ShurjoPay → browser comes back to return_url?order_id=<sp_order_id> →
 * POST /api/verification → sp_code "1000" means paid.
 *
 * Sandbox: https://sandbox.shurjopayment.com with ShurjoPay's published shared
 * test merchant (SHURJOPAY_USERNAME=sp_sandbox, prefix NOK). Live: set
 * SHURJOPAY_SANDBOX=false and your own merchant credentials.
 */






// ============================================================================
// SETTINGS FROM .ENV
// ============================================================================
const TIMEOUT_MS = 15_000;




// true only if both keys are in the .env file, same as in sslcommerz.js.
export function isConfigured() {
  return Boolean(process.env.SHURJOPAY_USERNAME && process.env.SHURJOPAY_PASSWORD);
}




// Sandbox (test, no real money) unless it is switched off on purpose.
function baseUrl() {
  return process.env.SHURJOPAY_SANDBOX === 'false'
    ? 'https://engine.shurjopayment.com'
    : 'https://sandbox.shurjopayment.com';
}




// Every ShurjoPay shop has its own prefix. NOK is the one of the public test shop.
function prefix() {
  return process.env.SHURJOPAY_PREFIX || 'NOK';
}




// Tokens live 15 minutes; reuse one until shortly before it expires.
let cached = null;






// ============================================================================
// LOGIN TOKEN (KEPT AND REUSED)
// ============================================================================
export function clearTokenCache() {
  cached = null;
}




// CODE SEGMENT 430 - any API that needs a login token first: keep it until it expires.
// ShurjoPay needs a token before every request. We keep it in memory and use it again.
// + 60_000 = get a new one a minute early, so it does not expire in the middle of a payment.
async function token(force = false) {
  if (!force && cached && cached.expiresAt > Date.now() + 60_000) return cached;
  cached = null;

  const res = await fetch(`${baseUrl()}/api/get_token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: process.env.SHURJOPAY_USERNAME,
      password: process.env.SHURJOPAY_PASSWORD,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`ShurjoPay token HTTP ${res.status}`);
  const json = await res.json();
  if (!json.token) throw new Error(json.message || 'ShurjoPay token request failed');

  cached = {
    token: json.token,
    storeId: json.store_id,
    executeUrl: json.execute_url || `${baseUrl()}/api/secret-pay`,
    expiresAt: Date.now() + Number(json.expires_in || 900) * 1000,
  };

  return cached;
}




/** Run an authenticated ShurjoPay request; on HTTP 401 refresh the cached token once. */
// requestFn is a function we receive and call here. This way the retry is written once
// and works for both createSession and verify.
async function withAuth(requestFn) {
  let t = await token(false);
  let res = await requestFn(t);

  if (res.status === 401) {
    cached = null;
    t = await token(true);
    res = await requestFn(t);
  }

  return res;
}






// ============================================================================
// START A PAYMENT
// ============================================================================
/** Where ShurjoPay sends the donor back (it appends ?order_id=<sp_order_id>). */
export function returnUrl() {
  const app = process.env.APP_URL || 'http://localhost:4000';
  return process.env.SHURJOPAY_RETURN_URL || `${app}/api/donations/shurjopay/return`;
}




/**
 * Create a hosted-checkout payment → { gatewayUrl, spOrderId }.
 * Our tran_id travels as order_id and comes back as customer_order_id.
 */
export async function createSession({ tranId, total, donorName, donorEmail, donorPhone, purpose }) {
  const res = await withAuth((t) => fetch(t.executeUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${t.token}` },
    body: JSON.stringify({
      token: t.token,
      store_id: t.storeId,
      prefix: prefix(),
      currency: 'BDT',
      return_url: returnUrl(),
      cancel_url: returnUrl(),
      amount: Number(total),
      order_id: tranId,
      client_ip: '127.0.0.1',
      customer_name: donorName || 'Alokdaar donor',
      customer_phone: donorPhone || '01700000000',
      customer_email: donorEmail || 'donor@alokdaar.local',
      customer_address: 'Bangladesh',
      customer_city: 'Dhaka',
      customer_post_code: '1000',
      customer_country: 'Bangladesh',
      value1: purpose,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }));

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`ShurjoPay HTTP ${res.status}`);
  const json = await res.json();
  if (!json.checkout_url || !json.sp_order_id) {
    throw new Error(json.message || json.sp_message || 'ShurjoPay payment request failed');
  }
  return { gatewayUrl: json.checkout_url, spOrderId: json.sp_order_id, raw: json };
}






// ============================================================================
// ASK THE GATEWAY IF THE PAYMENT IS REAL
// ============================================================================
/**
 * Server-to-server verification of a payment by ShurjoPay's order id.
 * @returns the gateway's record { sp_code, customer_order_id, amount, method, bank_trx_id, ... } or null
 */
export async function verify(spOrderId) {
  const res = await withAuth((t) => fetch(`${baseUrl()}/api/verification`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${t.token}` },
    body: JSON.stringify({ order_id: spOrderId }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }));

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`ShurjoPay verification HTTP ${res.status}`);
  const json = await res.json();

  // The answer is a list with one record. An error comes as an object, and then we return null.
  return Array.isArray(json) ? json[0] || null : null;
}




/**
 * Map a verification record to our outcome.
 * 1000 = paid; 1001 declined, 1002 cancelled → failed; anything else (1068
 * "initiated", pending bank) → still pending.
 */
export function outcome(record) {
  const code = String(record?.sp_code ?? '');
  if (code === '1000') return 'paid';
  if (code === '1001' || code === '1002') return 'failed';
  return 'pending';
}
