/**
 * Email delivery (OTP + notification emails) behind one function, REST only.
 *
 * EMAIL_PROVIDER = smtp | brevo | sendgrid
 *   smtp     — any SMTP server; Gmail works free with an app password
 *              (SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER, SMTP_PASS)
 *   unset    — smtp if SMTP_USER+SMTP_PASS, else brevo/sendgrid if their key, else console
 * EMAIL_FROM     = verified sender address (falls back to SENDGRID_FROM_EMAIL)
 * EMAIL_FROM_NAME= display name (default "Alokdaar")
 *
 * Without keys nothing is sent: OTPs are printed to the server console so local
 * dev and demos still work.
 */

const smtpReady = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

export function provider() {
  const p = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (p === 'smtp' && smtpReady()) return 'smtp';
  if (!p && smtpReady()) return 'smtp';
  if (p === 'brevo' && process.env.BREVO_API_KEY) return 'brevo';
  if (p === 'sendgrid' && process.env.SENDGRID_API_KEY) return 'sendgrid';
  if (!p && process.env.BREVO_API_KEY) return 'brevo';
  if (!p && process.env.SENDGRID_API_KEY) return 'sendgrid';
  return 'console';
}

function sender() {
  return {
    email: process.env.EMAIL_FROM || process.env.SENDGRID_FROM_EMAIL || process.env.SMTP_USER || '',
    name: process.env.EMAIL_FROM_NAME || process.env.APP_NAME || 'Alokdaar',
  };
}

// One pooled SMTP connection per process (created on first send).
let transportPromise = null;
function smtpTransport() {
  if (!transportPromise) {
    transportPromise = import('nodemailer').then(({ default: nodemailer }) => {
      const port = Number(process.env.SMTP_PORT || 465);
      return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        pool: true,
        auth: { user: process.env.SMTP_USER, pass: (process.env.SMTP_PASS || '').replace(/\s+/g, '') },
        connectionTimeout: 8_000,
        greetingTimeout: 8_000,
        socketTimeout: 10_000,
      });
    });
  }
  return transportPromise;
}

/** Reserved/demo domains (seeded accounts): never deliver — bounces get sender accounts suspended. */
export function isUndeliverable(email) {
  return !email || /@(?:[^@]+\.)?(?:local|localhost|test|invalid|example)$|@example\.(?:com|org|net)$/i.test(email);
}

/**
 * Send one email. Never throws.
 * @returns {Promise<{ status: 'sent'|'failed'|'skipped', provider: string, error?: string }>}
 */
export async function sendEmail({ to, name, subject, text, html }) {
  const via = provider();
  if (via === 'console') return { status: 'skipped', provider: via };
  if (isUndeliverable(to)) return { status: 'skipped', provider: via, error: 'reserved domain' };
  const from = sender();
  if (!from.email) return { status: 'failed', provider: via, error: 'EMAIL_FROM is not set' };

  if (via === 'smtp') {
    try {
      const transport = await smtpTransport();
      await transport.sendMail({
        from: { name: from.name, address: from.email },
        to: name ? { name, address: to } : to,
        subject,
        text,
        ...(html ? { html } : {}),
      });
      return { status: 'sent', provider: via };
    } catch (e) {
      console.warn(`[email] smtp error: ${e.message}`);
      return { status: 'failed', provider: via, error: e.message };
    }
  }

  try {
    const res = via === 'brevo'
      ? await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: from,
          to: [{ email: to, ...(name ? { name } : {}) }],
          subject,
          textContent: text,
          ...(html ? { htmlContent: html } : {}),
        }),
        signal: AbortSignal.timeout(8_000),
      })
      : await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to, ...(name ? { name } : {}) }] }],
          from,
          subject,
          content: [{ type: 'text/plain', value: text }, ...(html ? [{ type: 'text/html', value: html }] : [])],
        }),
        signal: AbortSignal.timeout(8_000),
      });
    if (res.ok) return { status: 'sent', provider: via };
    const detail = await res.text().catch(() => '');
    console.warn(`[email] ${via} HTTP ${res.status}: ${detail.slice(0, 200)}`);
    return { status: 'failed', provider: via, error: `HTTP ${res.status}` };
  } catch (e) {
    console.warn(`[email] ${via} error: ${e.message}`);
    return { status: 'failed', provider: via, error: e.message };
  }
}

const OTP_TEMPLATE = (otp, name) => ({
  subject: 'Your Alokdaar verification code',
  text: `Hi ${name || ''},\n\nYour verification code is: ${otp}\n\nIt expires in 10 minutes. If you did not request this, ignore this email.\n\n— Alokdaar`,
  html: `
    <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;background:#F6F3EA;border-radius:12px">
      <h2 style="color:#1F2A22;margin:0 0 8px">Alokdaar</h2>
      <p style="color:#1F2A22">Hi ${name || ''},</p>
      <p style="color:#1F2A22">Your verification code is:</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#1F2A22;background:#fff;padding:16px;text-align:center;border-radius:8px">${otp}</p>
      <p style="color:#555;font-size:14px">Expires in 10 minutes. If you did not request this, ignore this email.</p>
      <p style="color:#888;font-size:12px">— Alokdaar · Education aid, made transparent.</p>
    </div>`,
});

/** Send the sign-up OTP. Without an email provider the code is logged to the server console. */
export async function sendOtpEmail({ to, name, otp }) {
  if (provider() === 'console' || isUndeliverable(to)) {
    console.log(`[email] not sent (${provider() === 'console' ? 'no email provider configured' : 'demo address'}) — OTP for ${to}: ${otp}`);
    return { delivered: false, mode: 'console' };
  }
  const r = await sendEmail({ to, name, ...OTP_TEMPLATE(otp, name) });
  if (r.status !== 'sent') {
    // Keep sign-up usable during a demo even if the provider hiccups.
    console.log(`[email] ${r.provider} failed (${r.error}) — OTP for ${to}: ${otp}`);
    return { delivered: false, mode: r.provider };
  }
  return { delivered: true, mode: r.provider };
}
