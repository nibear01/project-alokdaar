import cookieParser from 'cookie-parser';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { pool } from './config/db.js';
import authRoutes from './modules/auth/routes.js';
import programRoutes from './modules/programs/routes.js';
import applicationRoutes from './modules/applications/routes.js';
import interviewRoutes from './modules/interviews/routes.js';
import documentRoutes from './modules/documents/routes.js';
import notificationRoutes from './modules/notifications/routes.js';
import donationRoutes from './modules/donations/routes.js';
import dropoutRoutes from './modules/dropout/routes.js';
import impactRoutes from './modules/impact/routes.js';
import analyticsRoutes from './modules/analytics/routes.js'; // FR-M3-04 (Naved)
import profileRoutes from './modules/profiles/routes.js';
import onboardingRoutes from './modules/profiles/onboarding.js';
import { router as providerProfileRoutes } from './modules/profiles/providerProfile.js';
import { adminRouter as profileRequestAdminRoutes, studentRouter as profileRequestRoutes } from './modules/profiles/changeRequests.js';
import discoveryRoutes from './modules/discovery/routes.js';
import recordRoutes from './modules/records/routes.js';
import renewalRoutes from './modules/renewals/routes.js';
import disbursementRoutes from './modules/disbursements/routes.js';
import ticketRoutes from './modules/tickets/routes.js';
import knowledgeRoutes from './modules/knowledge/routes.js';
import integrationRoutes from './modules/integrations/routes.js';
import { startJobs } from './jobs/scheduler.js';
import { warmUp as warmUpOcr } from './services/ocr.js';
import { realtimeStats, startRealtime } from './realtime/index.js';
import { errorHandler, notFound } from './middleware/error.js';
import { apiLimiter, heavyLimiter } from './middleware/rateLimit.js';






// ============================================================================
// READ SETTINGS AND STOP EARLY IF THEY ARE UNSAFE
// ============================================================================
dotenv.config();

// Deploy guard: several dev-only fallbacks (simulated payment IPN, direct document
// URLs, console OTPs) switch off only when NODE_ENV=production. Render sets RENDER=true,
// so refuse to boot a hosted instance that would leave them open.
if (process.env.RENDER && process.env.NODE_ENV !== 'production') {
  console.error('[server] Refusing to start on Render without NODE_ENV=production (dev fallbacks would be exposed).');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production' && !(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)) {
  console.warn('[server] CLOUDINARY_* not set: document uploads (and their OCR) are disabled on this instance.');
}






// ============================================================================
// BASIC APP SETUP (SECURITY, BODY PARSING, LOGGING)
// ============================================================================
// Everything passed to app.use() runs in this order for every request, so the order matters:
// security headers, then CORS, then body parsing, and only then the routes.
const app = express();
const PORT = process.env.PORT || 4000;

app.set('trust proxy', 1);
app.use(helmet());




app.use(
  cors({
    origin: (process.env.CLIENT_URL || 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim()),
    credentials: true,
  }),
);




app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false })); // SSLCommerz IPN posts form-encoded
app.use(cookieParser());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));






// ============================================================================
// LIMIT HOW MANY REQUESTS ONE USER CAN SEND
// CODE SEGMENT 345 - a slow or costly endpoint: add one line with heavyLimiter for its URL.
// ============================================================================
// Rate limits: a generous cap on every /api call, a tight one on the endpoints that
// burn CPU or money (document upload → OCR, AI assistant). See middleware/rateLimit.js.
app.use('/api', apiLimiter);
app.post('/api/documents', heavyLimiter);
app.post('/api/assistant/chat', heavyLimiter);
app.get('/api/applications/:id/ai-summary', heavyLimiter);






// ============================================================================
// CONNECT EVERY MODULE TO ITS URL
// CODE SEGMENT 346 - a new module: import its router at the top of this file, then add one line here:
//          app.use('/api/my-feature', myFeatureRoutes);
// ============================================================================
// The path here is joined with the path inside the module. '/api/auth' + '/login' = /api/auth/login.
app.use('/api/auth', authRoutes);
// Google Calendar connect + OAuth callback (Module 2). Mounted before the /api-wide routers
// so Google's browser redirect to /api/integrations/google/callback is never auth-gated.
app.use('/api/integrations', integrationRoutes);
app.use('/api/programs', programRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api', interviewRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api', donationRoutes);
app.use('/api/dropout', dropoutRoutes);
app.use('/api', impactRoutes);
app.use('/api/analytics', analyticsRoutes); // after impact: /api/analytics/overview lives there
app.use('/api', renewalRoutes); // FR-M1-03 renewal (provider-only decisions, student read)
app.use('/api/me', profileRoutes);
app.use('/api/me', profileRequestRoutes);
app.use('/api/me', onboardingRoutes); // first-login setup
app.use('/api/me', providerProfileRoutes);
app.use('/api/admin/profile-requests', profileRequestAdminRoutes);
app.use('/api/me', recordRoutes);
app.use('/api/discovery', discoveryRoutes);
app.use('/api', disbursementRoutes);
app.use('/api', ticketRoutes);
app.use('/api/admin/knowledge', knowledgeRoutes);






// ============================================================================
// HEALTH CHECK AND API INFO PAGE
// ============================================================================
// Render calls this URL to see if the server and the database are alive.
// GET /api/health: is the server running and can it reach the database?
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'up', service: process.env.APP_NAME || 'Alokdaar', realtime: realtimeStats().listening ? 'up' : 'off' });
  } catch (err) {
    res.status(503).json({ ok: false, db: 'down', error: err.message });
  }
});




// GET /api: a list of all URLs, only for information. After adding a new route you can add a line here.
app.get('/api', (_req, res) => {
  res.json({
    name: process.env.APP_NAME || 'Alokdaar',
    docs: 'See docs/ARCHITECTURE.md',
    endpoints: [
      '/api/health',
      // Login and accounts
      'POST /api/auth/register',
      'POST /api/auth/verify-otp',
      'POST /api/auth/resend-otp',
      'POST /api/auth/login',
      'GET  /api/auth/me',
      'POST /api/auth/refresh',
      'POST /api/auth/logout',
      'POST /api/auth/logout-all',
      'GET  /api/auth/sessions',
      // Programmes, applications and waitlist
      'POST /api/programs',
      'GET  /api/programs',
      'GET  /api/programs/:id',
      'PATCH /api/programs/:id',
      'POST /api/programs/:id/publish',
      'POST /api/programs/:id/pause',
      'POST /api/programs/:id/resume',
      'POST /api/programs/:id/close',
      'GET  /api/programs/:id/weights',
      'PUT  /api/programs/:id/weights',
      'GET  /api/programs/:id/applications',
      'POST /api/programs/:id/bulk-decide',
      'GET  /api/applications/:id',
      'POST /api/applications/:id/pre-approve-check',
      'POST /api/applications/:id/decide',
      'GET  /api/programs/:id/waitlist',
      'PUT  /api/programs/:id/waitlist/reorder',
      'POST /api/programs/:id/waitlist/:applicationId/promote',
      'POST /api/applications/:id/withdraw',
      // Interviews
      'GET  /api/programs/:id/slots',
      'POST /api/programs/:id/slots',
      'DELETE /api/slots/:id',
      'GET  /api/programs/:id/slots/available',
      'POST /api/applications/:id/interview',
      'GET  /api/applications/:id/interview',
      'GET  /api/programs/:id/interviews',
      'GET  /api/interviews/mine',
      'POST /api/interviews/:id/reschedule',
      'POST /api/interviews/:id/status',
      'POST /api/interviews/:id/request-slot',
      // Documents
      'GET  /api/documents',
      'POST /api/documents/upload-sign',
      'POST /api/documents',
      'GET  /api/documents/:id',
      'POST /api/documents/:id/confirm',
      'DELETE /api/documents/:id',
      'GET  /api/documents/queue',
      'POST /api/documents/:id/verify',
      'POST /api/documents/:id/reject',
      // Notifications
      'GET  /api/notifications',
      'POST /api/notifications/:id/read',
      'POST /api/notifications/read-all',
      'GET  /api/notifications/preferences',
      'PUT  /api/notifications/preferences',
      'POST /api/notifications/sms/inbound',
      // Donations
      'GET  /api/campaigns',
      'GET  /api/campaigns/:id',
      'POST /api/donations/order',
      'POST /api/donations/ipn',
      'GET /api/donations/shurjopay/return',
      'POST /api/donations/sslcommerz/return',
      'GET /api/donations/gateways',
      'GET /api/donations/:id/renewal',
      'GET  /api/donations/:id/status',
      'GET  /api/donations/mine',
      'POST /api/donations/:id/recurring/pause|resume|cancel',
      'GET  /api/donations/:id/receipt',
      'GET  /api/donations/impact',
      'GET  /api/providers/donations',
      // Profile
      'GET  /api/me/profile',
      'PUT  /api/me/profile',
      // Dropout risk
      'POST /api/dropout/recompute',
      'GET  /api/dropout/cases',
      'GET  /api/dropout/cases/:id',
      'POST /api/dropout/cases/:id/notes',
      'POST /api/dropout/cases/:id/status',
      'POST /api/dropout/cases/:id/recommend',
      // Impact map and analytics
      'GET  /api/impact/public',
      'GET  /api/impact/summary',
      'GET  /api/impact/districts/:district',
      'GET  /api/impact/providers',
      'GET  /api/analytics/overview',
      'GET  /api/analytics/options',
      'GET  /api/analytics/dashboard',
      'GET  /api/analytics/export?format=csv|pdf',
      'GET  /api/analytics/reports',
      'POST /api/analytics/reports',
      'PATCH /api/analytics/reports/:id',
      'DELETE /api/analytics/reports/:id',
      // Records and renewals
      'GET  /api/me/records',
      'POST /api/me/academic',
      'POST /api/me/household',
      'PUT  /api/me/academic/:id',
      'DELETE /api/me/academic/:id',
      'PUT  /api/me/household/:id',
      'DELETE /api/me/household/:id',
      'GET  /api/me/renewals',
      'GET  /api/renewals',
      'POST /api/renewals/:id/decision',
      // Finding and applying for scholarships
      'GET  /api/discovery/programs',
      'GET  /api/discovery/programs/:id',
      'GET  /api/discovery/bookmarks',
      'PUT  /api/discovery/bookmarks/:programId',
      'DELETE /api/discovery/bookmarks/:programId',
      'POST /api/discovery/applications',
      'GET  /api/discovery/applications',
      'GET  /api/discovery/applications/:id',
      'PATCH /api/discovery/applications/:id',
      'POST /api/discovery/applications/:id/submit',
      'DELETE /api/discovery/applications/:id',
      // Payments, ledger and award letters
      'POST /api/applications/:id/installments',
      'GET  /api/applications/:id/installments',
      'POST /api/installments/:id/disburse',
      'GET  /api/disbursements/scholars',
      'PATCH /api/disbursements/:id',
      'PATCH /api/installments/:id',
      'POST /api/applications/:id/installments/add',
      'POST /api/disbursements/:id/void',
      'POST /api/disbursements/:id/confirm-receipt',
      'GET  /api/me/payments',
      'GET  /api/ledger',
      'GET  /api/ledger/verify',
      'GET  /api/ledger/public',
      'POST /api/applications/:id/award-letter',
      'GET  /api/applications/:id/award-letter',
      'GET  /api/verify/award/:code',
      // AI assistant and help desk
      'POST /api/assistant/chat',
      'GET  /api/applications/:id/ai-summary',
      'POST /api/tickets',
      'GET  /api/tickets/mine',
      'GET  /api/tickets/:id',
      'POST /api/tickets/:id/messages',
      'POST /api/tickets/:id/rate',
      'GET  /api/tickets',
      'POST /api/tickets/:id/status',
      'POST /api/tickets/:id/assign',
    ],
  });
});






// ============================================================================
// ERRORS (MUST STAY AFTER ALL ROUTES)
// ============================================================================
// If no route above matched, notFound answers 404. errorHandler turns every error into JSON.
// A route added below this line would never be reached.
app.use(notFound);
app.use(errorHandler);






// ============================================================================
// START THE SERVER, THE TIMED JOBS AND LIVE NOTIFICATIONS
// ============================================================================
const server = app.listen(PORT, () => {
  console.log(`[server] http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`);
  startJobs();
  warmUpOcr();
});
// Live notifications over WebSocket at /api/ws (FR-M2-03), fed by Postgres LISTEN.
startRealtime(server);
