/**
 * SMS wrapper (ARCHITECTURE §5.7): BulkSMSBD or Twilio behind one boundary with
 * timeouts. Dev fallback (no provider configured): log + report skipped, so every
 * caller can run without gateway credentials.
 */






// ============================================================================
// SETTINGS
// ============================================================================
export function isConfigured() {
  const p = (process.env.SMS_PROVIDER || '').toLowerCase();
  if (p === 'bulksmsbd') {
    return Boolean(process.env.BULKSMSBD_API_KEY && process.env.BULKSMSBD_SENDER_ID);
  }

  if (p === 'twilio') {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM_NUMBER,
    );
  }

  return false;
}






// ============================================================================
// PHONE NUMBERS
// ============================================================================
/** Normalize Bangladeshi numbers to 8801XXXXXXXXX; leaves other formats as digits. */
// 017..., +88017... and 88017... are the same number, so they are changed to one form first.
export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('008801') && digits.length === 15) return digits.slice(2);
  if (digits.startsWith('8801') && digits.length === 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  return digits;
}




/** True when two raw numbers refer to the same subscriber (full normalized match). */
export function samePhone(a, b) {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return na.length >= 10 && na === nb;
}






// ============================================================================
// THE TWO SMS SERVICES
// CODE SEGMENT 431 - another SMS service: copy one of these functions, then add it to isConfigured() and send().
// ============================================================================
async function sendBulkSmsBd(to, body) {
  const params = new URLSearchParams({
    api_key: process.env.BULKSMSBD_API_KEY,
    type: 'text',
    senderid: process.env.BULKSMSBD_SENDER_ID,
    number: to,
    message: body,
  });

  const res = await fetch('https://bulksmsbd.net/api/smsapi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    signal: AbortSignal.timeout(10_000),
  });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`BulkSMSBD HTTP ${res.status}`);
  return { provider: 'bulksmsbd', response: await res.text() };
}




async function sendTwilio(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      To: `+${normalizePhone(to)}`,
      From: process.env.TWILIO_FROM_NUMBER,
      Body: body,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`Twilio HTTP ${res.status}`);
  return { provider: 'twilio', response: await res.json() };
}






// ============================================================================
// SEND AN SMS
// ============================================================================
/**
 * Send one SMS. Never throws — returns { sent } | { skipped } | { failed }.
 * @returns {Promise<{sent?: true, skipped?: true, failed?: true, error?: string}>}
 */
export async function send({ to, body }) {
  const number = normalizePhone(to);
  if (!number) return { skipped: true, error: 'no phone number' };

  if (!isConfigured()) {
    console.log(`[sms:dev] to=${number} body="${body}"`);
    return { skipped: true };
  }

  try {
    const p = (process.env.SMS_PROVIDER || '').toLowerCase();
    if (p === 'bulksmsbd') await sendBulkSmsBd(number, body);
    else await sendTwilio(number, body);
    return { sent: true };
  } catch (err) {
    console.error('[sms] send failed:', err.message);
    return { failed: true, error: err.message };
  }
}
