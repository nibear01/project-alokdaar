/**
 * One-time Google Calendar connection — prints the consent link.
 *   npm run google:connect
 * Open the link in a browser, sign in with the Google account that should own the interview
 * calendar, allow access; Google sends you to the API's /api/integrations/google/callback page,
 * which shows GOOGLE_REFRESH_TOKEN to paste into server/.env. The API must be running.
 *
 *   npm run google:connect -- --gmail
 * Same, but asks for permission to send email (services/email.js, EMAIL_PROVIDER=gmail):
 * sign in with the Gmail account the OTP emails should come from; the page shows
 * GMAIL_REFRESH_TOKEN instead.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';






// ============================================================================
// LOAD SERVER/.ENV FIRST
// ============================================================================
// calendar.js is imported after this line because it reads the settings while loading.
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });
const calendar = await import('../services/calendar.js');






// ============================================================================
// PRINT THE LINK TO OPEN
// ============================================================================
try {
  const url = calendar.consentUrl({ gmail: process.argv.includes('--gmail') });
  console.log('\nRedirect URI this link uses (must be listed on your OAuth client):');
  console.log(`  ${calendar.redirectUri()}\n`);
  console.log('Open this link in your browser (valid for 15 minutes):\n');
  console.log(url, '\n');
} catch (e) {
  console.error(`\n${e.message}\nAdd GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to server/.env first.\n`);
  process.exit(1);
}
