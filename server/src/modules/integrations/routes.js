/**
 * Google Calendar connection (Module 2 · FR-RS-06) — one-time setup of the refresh token.
 *
 *   GET /api/integrations/google/status      admin: is Calendar configured? which redirect URI?
 *   GET /api/integrations/google/connect-url admin: Google consent URL (same as `npm run google:connect`)
 *   GET /api/integrations/google/callback    Google redirects here after consent → shows the
 *                                            refresh token to paste into GOOGLE_REFRESH_TOKEN
 *
 * The callback only works with a signed, 15-minute `state` that we generated, and the page is
 * never cached. Register the callback URL as an "Authorized redirect URI" on the OAuth client.
 */
import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as calendar from '../../services/calendar.js';






// ============================================================================
// HELPERS
// ============================================================================
// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// Makes text safe to put into the HTML page.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));




// Builds the small HTML page that the admin sees after connecting Google.
function page(res, status, title, body) {
  res.status(status)
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Alokdaar</title>
<style>body{margin:0;background:#F6F3EA;font:15px/1.55 system-ui,Segoe UI,Arial,sans-serif;color:#1F2A22}
main{max-width:640px;margin:48px auto;padding:28px;background:#fff;border:1px solid #E7E2D6;border-radius:16px}
h1{font-size:22px;margin:0 0 12px} code,textarea{font-family:Consolas,monospace;font-size:13px}
textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #E7E2D6;border-radius:10px;background:#F6F3EA}
.warn{background:#FCEFD0;border-radius:10px;padding:10px 12px;font-size:13px}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`);
}






// ============================================================================
// ADMIN: STATUS AND LINK
// ============================================================================
router.get('/google/status', authJwt, requireRole('admin'), (_req, res) => {
  res.json({
    configured: calendar.isConfigured(),
    has_client: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    calendar_id: process.env.GOOGLE_CALENDAR_ID || 'primary',
    redirect_uri: calendar.redirectUri(),
  });
});




// GET /api/integrations/google/connect-url (only for: admin).
router.get('/google/connect-url', authJwt, requireRole('admin'), (req, res, next) => {
  try {
    res.json({ url: calendar.consentUrl({ gmail: req.query.gmail === '1' }), redirect_uri: calendar.redirectUri() });
  } catch (e) {
    next(Object.assign(e, { status: 400, code: 'GOOGLE_CLIENT_MISSING' }));
  }
});






// ============================================================================
// GOOGLE SENDS THE ADMIN BACK HERE
// ============================================================================
router.get('/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) return page(res, 400, 'Google connection cancelled', `<p>Google returned <code>${esc(error)}</code>. Run <code>npm run google:connect</code> again.</p>`);
  const stateInfo = calendar.parseState(state);
  if (!stateInfo) {
    return page(res, 400, 'Link expired or invalid', '<p>This link is invalid or older than 15 minutes. Run <code>npm run google:connect</code> to get a fresh one.</p>');
  }

  try {
    const tokens = await calendar.exchangeCode(String(code || ''));

    if (!tokens.refresh_token) {
      return page(res, 400, 'No refresh token returned',
        '<p>Google did not return a refresh token. Remove the app at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>, then run <code>npm run google:connect</code> again.</p>');
    }

    // Determine target from signed OAuth state (not tokens.scope, which includes prior granted scopes).
    const gmail = Boolean(stateInfo.gmail);
    const envVar = gmail ? 'GMAIL_REFRESH_TOKEN' : 'GOOGLE_REFRESH_TOKEN';

    return page(res, 200, gmail ? 'Gmail connected for sending ✓' : 'Google Calendar connected ✓', `
<p>Copy this line into <code>server/.env</code> (and into the Render environment for production), then restart the API:</p>
<textarea rows="3" readonly onclick="this.select()">${envVar}=${esc(tokens.refresh_token)}</textarea>
${gmail ? '<p>Also set <code>EMAIL_PROVIDER=gmail</code> and <code>EMAIL_FROM</code> to this Gmail address.</p>' : ''}
<p class="warn">Treat this like a password: never commit it or share it. Scope granted: <code>${esc(tokens.scope || calendar.CALENDAR_SCOPE)}</code>.
If the OAuth consent screen is still in <b>Testing</b>, Google expires this token after 7 days — publish the app (In production) to keep it.</p>
<p>You can close this tab.</p>`);
  } catch (e) {
    return page(res, 502, 'Could not finish connecting', `<p>${esc(e.message)}</p><p>Check that the redirect URI <code>${esc(calendar.redirectUri())}</code> is listed on the OAuth client, then try again.</p>`);
  }
});




export default router;
