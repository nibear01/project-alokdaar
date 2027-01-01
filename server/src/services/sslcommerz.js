/**
 * SSLCommerz wrapper (ARCHITECTURE §5.3): session create + IPN validation behind
 * one boundary with timeouts. Dev fallback: when store credentials are absent,
 * isConfigured() is false and the donations module exposes a dev-confirm path
 * instead of redirecting to the gateway (never in production).
 */






// ============================================================================
// SETTINGS FROM .ENV
// ============================================================================
// true only if both keys are in the .env file. The donations service asks this before using the gateway.
export function isConfigured() {
  return Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWORD);
}




// Sandbox (test, no real money) unless it is switched off on purpose.
function baseUrl() {
  return process.env.SSLCOMMERZ_SANDBOX === 'false'
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';
}






// ============================================================================
// START A PAYMENT
// CODE SEGMENT 432 - calling any outside API: build the body, fetch with a timeout, check the reply, throw a clear error.
// ============================================================================
/** Create a hosted-checkout session → { gatewayUrl }. Throws on gateway failure. */
// Sends the order to SSLCommerz and gets the address of its payment page back.
// Called by createOrder() in donations/service.js. Card details never reach our server.
export async function createSession({ tranId, total, donorName, donorEmail, donorPhone, purpose }) {
  const app = process.env.APP_URL || 'http://localhost:4000';

  const body = new URLSearchParams({
    store_id: process.env.SSLCOMMERZ_STORE_ID,
    store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD,
    total_amount: String(total),
    currency: 'BDT',
    tran_id: tranId,
    // The donor's browser comes back here (form POST); the server validates and redirects to the status page.
    success_url: process.env.SSLCOMMERZ_SUCCESS_URL || `${app}/api/donations/sslcommerz/return`,
    fail_url: process.env.SSLCOMMERZ_FAIL_URL || `${app}/api/donations/sslcommerz/return`,
    cancel_url: process.env.SSLCOMMERZ_CANCEL_URL || `${app}/api/donations/sslcommerz/return`,
    ipn_url: `${app}/api/donations/ipn`,
    product_name: purpose,
    product_category: 'donation',
    product_profile: 'non-physical-goods',
    cus_name: donorName || 'Alokdaar donor',
    cus_email: donorEmail || 'donor@alokdaar.local',
    cus_phone: donorPhone || '01700000000',
    cus_add1: 'Bangladesh',
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
    shipping_method: 'NO',
    num_of_item: '1',
  });

  // AbortSignal.timeout: give up after 15 seconds, so the donor is not left waiting forever.
  const res = await fetch(`${baseUrl()}/gwprocess/v4/api.php`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(15_000),
  });

  // Checks. The function stops here with an error if one fails: SUCCESS.
  if (!res.ok) throw new Error(`SSLCommerz HTTP ${res.status}`);
  const json = await res.json();

  // SSLCommerz can answer HTTP 200 and still say it failed, so the content is checked too.
  if (json.status !== 'SUCCESS' || !json.GatewayPageURL) {
    throw new Error(json.failedreason || 'SSLCommerz session failed');
  }
  return { gatewayUrl: json.GatewayPageURL, raw: json };
}






// ============================================================================
// ASK THE GATEWAY IF THE PAYMENT IS REAL
// ============================================================================
/**
 * Server-to-server IPN validation (never trust the POST body alone — RULES §3).
 * @returns validator JSON: { status: 'VALID'|'VALIDATED'|..., tran_id, amount, ... }
 */
export async function validateIpn(valId) {
  const url = new URL(`${baseUrl()}/validator/api/validationserverAPI.php`);
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', process.env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set('store_passwd', process.env.SSLCOMMERZ_STORE_PASSWORD);
  url.searchParams.set('format', 'json');
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`SSLCommerz validator HTTP ${res.status}`);
  return res.json();
}




/**
 * Server-to-server lookup of a transaction by our tran_id (SSLCommerz "Transaction
 * Query" API). Used to check a FAILED/CANCELLED IPN before believing it.
 * @returns the gateway's records for this tran_id: [{ status, val_id, amount, ... }]
 */
export async function queryByTranId(tranId) {
  const url = new URL(`${baseUrl()}/validator/api/merchantTransIDvalidationAPI.php`);
  url.searchParams.set('tran_id', tranId);
  url.searchParams.set('store_id', process.env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set('store_passwd', process.env.SSLCOMMERZ_STORE_PASSWORD);
  url.searchParams.set('format', 'json');
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`SSLCommerz transaction query HTTP ${res.status}`);
  const body = await res.json();
  return Array.isArray(body.element) ? body.element : [];
}
