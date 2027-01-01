/**
 * Email delivery (OTP + notification emails) — nodemailer only.
 *
 * EMAIL_PROVIDER = gmail | smtp
 *   gmail — nodemailer builds the message and the Gmail API sends it over HTTPS
 *           (port 443). Use this on Render's free plan, which blocks outbound
 *           SMTP ports 25/465/587. Needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *           and GMAIL_REFRESH_TOKEN (get one with `npm run google:connect -- --gmail`;
 *           a GOOGLE_REFRESH_TOKEN granted the gmail.send scope works too).
 *   smtp  — nodemailer over SMTP, e.g. Gmail with an app password
 *           (SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER, SMTP_PASS).
 *           Fine locally and on paid hosting.
 *   unset — gmail if GMAIL_REFRESH_TOKEN is set, else smtp if SMTP_USER+SMTP_PASS, else console.
 * EMAIL_FROM      = sender address (gmail: the connected Google account; default SMTP_USER)
 * EMAIL_FROM_NAME = display name (default "Alokdaar")
 *
 * Without credentials nothing is sent: outside production OTPs are printed to the
 * server console so local dev and demos still work.
 */
import nodemailer from 'nodemailer';






// ============================================================================
// WHICH EMAIL SERVICE IS USED
// ============================================================================
const TIMEOUT_MS = 10_000;




const smtpReady = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);




const gmailToken = () => process.env.GMAIL_REFRESH_TOKEN || '';




const gmailReady = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  && (gmailToken() || process.env.GOOGLE_REFRESH_TOKEN));




export function provider() {
  const p = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (p === 'gmail') return gmailReady() ? 'gmail' : 'console';
  if (p === 'smtp') return smtpReady() ? 'smtp' : 'console';
  if (gmailToken() && gmailReady()) return 'gmail';
  if (smtpReady()) return 'smtp';
  return 'console';
}




function sender() {
  return {
    address: process.env.EMAIL_FROM || process.env.SMTP_USER || '',
    name: process.env.EMAIL_FROM_NAME || process.env.APP_NAME || 'Alokdaar',
  };
}






// ============================================================================
// SEND WITH SMTP
// ============================================================================
// One pooled SMTP connection per process (created on first send).
let smtp = null;




function smtpTransport() {
  if (!smtp) {
    const port = Number(process.env.SMTP_PORT || 465);

    smtp = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      pool: true,
      auth: { user: process.env.SMTP_USER, pass: (process.env.SMTP_PASS || '').replace(/\s+/g, '') },
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: TIMEOUT_MS,
    });
  }

  return smtp;
}






// ============================================================================
// SEND WITH THE GMAIL API
// ============================================================================
// nodemailer only composes the MIME message here; the Gmail API delivers it.
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });

let accessToken = null; // { value, expiresAt }




async function gmailAccessToken() {
  if (accessToken && accessToken.expiresAt > Date.now() + 60_000) return accessToken.value;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: gmailToken() || process.env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body = await res.json().catch(() => ({}));

  // Check first: stop with an error if this is wrong.
  if (!res.ok || !body.access_token) throw new Error(`Google token refresh failed (${body.error || res.status})`);
  accessToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in || 3600) * 1000 };
  return accessToken.value;
}




async function sendViaGmail(message) {
  const { message: raw } = await composer.sendMail(message);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await gmailAccessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: raw.toString('base64url') }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (res.status === 401) accessToken = null; // refreshed on the next send

  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(`Gmail API HTTP ${res.status}${detail.error?.message ? `: ${detail.error.message}` : ''}`);
  }
}






// ============================================================================
// SEND ANY EMAIL
// ============================================================================
/** Reserved/demo domains (seeded accounts): never deliver — bounces hurt the sender's reputation. */
export function isUndeliverable(email) {
  return !email || /@(?:[^@]+\.)?(?:local|localhost|test|invalid|example)$|@example\.(?:com|org|net)$/i.test(email);
}




// CODE SEGMENT 424 - send a new kind of email: await sendEmail({ to, name, subject, text, html }).
/**
 * Send one email. Never throws.
 * @returns {Promise<{ status: 'sent'|'failed'|'skipped', provider: string, error?: string }>}
 */
export async function sendEmail({ to, name, subject, text, html }) {
  const via = provider();
  if (via === 'console') return { status: 'skipped', provider: via };
  if (isUndeliverable(to)) return { status: 'skipped', provider: via, error: 'reserved domain' };
  const from = sender();
  if (!from.address && via === 'smtp') return { status: 'failed', provider: via, error: 'EMAIL_FROM is not set' };

  const message = {
    // Gmail API sends as the connected account; a From it doesn't own is replaced by Google.
    from: from.address ? from : undefined,
    to: name ? { name, address: to } : to,
    subject,
    text,
    ...(html ? { html } : {}),
  };

  try {
    if (via === 'gmail') await sendViaGmail(message);
    else await smtpTransport().sendMail(message);
    return { status: 'sent', provider: via };
  } catch (e) {
    console.warn(`[email] ${via} error: ${e.message}`);
    return { status: 'failed', provider: via, error: e.message };
  }
}






// ============================================================================
// EMAIL TEXTS
// ============================================================================
// Text typed by users must go through this before it is put in HTML, or it could add its own tags.
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}




// CODE SEGMENT 425 - a new email design: copy this object and change subject, text and html.
export const OTP_TEMPLATE = (otp, name) => ({
  subject: 'Your Alokdaar verification code',
  text: `Hi ${name || ''},\n\nYour verification code is: ${otp}\n\nIt expires in 10 minutes. If you did not request this, ignore this email.\n\n— Alokdaar`,
  html: `
    <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;background:#F6F3EA;border-radius:12px">
      <h2 style="color:#1F2A22;margin:0 0 8px">Alokdaar</h2>
      <p style="color:#1F2A22">Hi ${escapeHtml(name || '')},</p>
      <p style="color:#1F2A22">Your verification code is:</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#1F2A22;background:#fff;padding:16px;text-align:center;border-radius:8px">${escapeHtml(otp)}</p>
      <p style="color:#555;font-size:14px">Expires in 10 minutes. If you did not request this, ignore this email.</p>
      <p style="color:#888;font-size:12px">— Alokdaar · Education aid, made transparent.</p>
    </div>`,
});




/** Send the sign-up OTP. Without an email provider the code is logged to the server console. */
export async function sendOtpEmail({ to, name, otp }) {
  // Codes are only ever printed outside production: anyone reading production
  // logs could otherwise verify any account.
  const showCode = process.env.NODE_ENV !== 'production' ? `: ${otp}` : ' (not shown in production)';

  if (provider() === 'console' || isUndeliverable(to)) {
    console.log(`[email] not sent (${provider() === 'console' ? 'no email provider configured' : 'demo address'}) — OTP for ${to}${showCode}`);
    return { delivered: false, mode: 'console' };
  }

  const r = await sendEmail({ to, name, ...OTP_TEMPLATE(otp, name) });

  if (r.status !== 'sent') {
    console.log(`[email] ${r.provider} failed (${r.error}) — OTP for ${to}${showCode}`);
    return { delivered: false, mode: r.provider };
  }

  return { delivered: true, mode: r.provider };
}
