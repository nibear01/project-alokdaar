import { getClient, query } from '../config/db.js';
import { notify } from '../lib/notify.js';
import { sendRecurringReminders, reconcilePendingShurjopay } from '../modules/donations/service.js';
import { sweepStuckProcessing } from '../modules/documents/service.js';

/**
 * In-process scheduler (ARCHITECTURE §9: "Render worker or in-process scheduler").
 * Runs every 15 minutes; each job is independent and failure-isolated. Reminder
 * jobs dedupe through notify({ dedupHours }), so a restart never double-sends;
 * a lease in job_runs makes only one server copy run each round (claimSchedulerLease).
 * Disable with JOBS_ENABLED=false (tests, one-off scripts).
 */






// ============================================================================
// HOW OFTEN THE JOBS RUN
// ============================================================================
const INTERVAL_MS = 15 * 60 * 1000;
const STARTUP_DELAY_MS = 10 * 1000;






// ============================================================================
// THE JOBS
// ============================================================================
/** Auto-close open programs whose deadline passed or seats ran out (RULES §2, M4.1). */
export async function autoClosePrograms() {
  const { rows } = await query(
    `UPDATE programs
     SET status = 'closed', updated_at = now()
     WHERE status = 'open'
       AND ((deadline IS NOT NULL AND deadline < now())
            OR (seats > 0 AND seats_available <= 0))
     RETURNING id, title, provider_id,
               (deadline IS NOT NULL AND deadline < now()) AS deadline_passed`,
  );

  // Do this for every p in `rows`.
  for (const p of rows) {
    const client = await getClient();

    try {
      // Tell the user with a notification.
      await notify(client, {
        userId: p.provider_id,
        kind: `program_auto_closed:${p.id}`,
        title: `Programme closed: ${p.title}`,
        body: p.deadline_passed
          ? 'The application deadline has passed, so the programme was closed automatically.'
          : 'All seats are taken, so the programme was closed automatically.',
        dedupHours: 24,
      });
    } finally {
      client.release();
    }
  }

  return rows.length;
}




// CODE SEGMENT 347 - a new reminder: copy this function, change the SELECT and the notify() text, keep dedupHours
//          (it stops the same reminder from being sent twice), then add its name to JOBS below.
/** Remind providers 48h before an open programme's deadline (FR-M2-03). */
export async function programDeadlineReminders() {
  const { rows } = await query(
    `SELECT id, title, provider_id, seats, seats_available, deadline
     FROM programs
     WHERE status = 'open'
       AND deadline IS NOT NULL
       AND deadline BETWEEN now() AND now() + interval '48 hours'`,
  );

  let sent = 0;

  // Do this for every p in `rows`.
  for (const p of rows) {
    const client = await getClient();

    try {
      const hours = Math.max(1, Math.round((new Date(p.deadline) - Date.now()) / 36e5));

      const r = await notify(client, {
        userId: p.provider_id,
        kind: `program_deadline:${p.id}`,
        title: `${p.title} closes in ~${hours}h`,
        body: `${p.seats_available} of ${p.seats} seats are still unfilled. The programme auto-closes at the deadline.`,
        dedupHours: 24,
      });

      if (!r.deduped) sent += 1;
    } finally {
      client.release();
    }
  }

  return sent;
}




/**
 * Nudge students who still have a rejected document 24h after the rejection
 * (FR-M2-03 + FR-DV-03). Student-side "unfinished application" reminders join
 * here once M2 adds drafts/bookmarks — noted in TASKS.
 */
export async function rejectedDocumentReminders() {
  const { rows } = await query(
    `SELECT id, student_id, kind
     FROM documents
     WHERE status = 'rejected'
       AND superseded_at IS NULL AND deleted_at IS NULL
       AND reviewed_at < now() - interval '24 hours'`,
  );

  let sent = 0;

  // Do this for every d in `rows`.
  for (const d of rows) {
    const client = await getClient();

    try {
      const r = await notify(client, {
        userId: d.student_id,
        kind: `document_reupload_reminder:${d.id}`,
        title: 'A document still needs a re-upload',
        body: 'One of your documents was rejected. Re-upload it from your Document Vault so your applications stay complete.',
        dedupHours: 72,
      });

      if (!r.deduped) sent += 1;
    } finally {
      client.release();
    }
  }

  return sent;
}




/** Monthly gifts that fell due get a "pay this month" reminder (FR-DN-06). */
async function monthlyDonationReminders() {
  const { sent } = await sendRecurringReminders();
  return sent;
}




/** Reconcile pending ShurjoPay donations whose donor closed the tab before redirect (FR-DN-09). */
async function reconcileShurjopayDonations() {
  const { confirmed } = await reconcilePendingShurjopay();
  return confirmed;
}




/** Recover documents stuck in 'processing' after an OCR crash or server restart (FR-DV-02). */
async function sweepStuckDocuments() {
  const { recovered } = await sweepStuckProcessing();
  return recovered;
}






// ============================================================================
// LIST OF ALL JOBS
// ============================================================================
// A new job only runs after its function name is added to this list.
const JOBS = [autoClosePrograms, programDeadlineReminders, rejectedDocumentReminders, monthlyDonationReminders, reconcileShurjopayDonations, sweepStuckDocuments];






// ============================================================================
// ONLY ONE SERVER COPY RUNS THE JOBS
// ============================================================================
/**
 * Only one server copy runs the jobs per round. Every copy has its own timer, so with
 * 2+ copies on Render they'd all run the same jobs. The first copy to tick claims a
 * lease row in job_runs; the others see it was claimed less than LEASE_MIN minutes ago
 * and skip. If that copy dies, another one claims the lease on its next tick.
 *
 * A lease row (not pg_advisory_lock) on purpose: advisory locks belong to one DB
 * session, and Neon's pooled URL doesn't keep a session between queries.
 * LEASE_MIN < the 15-min interval so the claiming copy always gets the next round.
 */
const LEASE_NAME = '__scheduler_lease';
const LEASE_MIN = 10;




// Database: adds rows to job_runs.
export async function claimSchedulerLease(name = LEASE_NAME) {
  const { rows } = await query(
    `INSERT INTO job_runs (name, last_run_at) VALUES ($1, now())
     ON CONFLICT (name) DO UPDATE SET last_run_at = now()
       WHERE job_runs.last_run_at < now() - make_interval(mins => $2)
     RETURNING name`,
    [name, LEASE_MIN],
  );

  return rows.length === 1;
}






// ============================================================================
// RUN THE JOBS AND START THE TIMER
// ============================================================================
// One failing job must not stop the others.
async function tick() {
  try {
    if (!(await claimSchedulerLease())) return; // another copy ran this round
  } catch (err) {
    console.error('[jobs] could not claim the scheduler lease:', err.message);
    return;
  }

  // Do this for every job in `JOBS`.
  for (const job of JOBS) {
    try {
      const result = await job();
      if (result) console.log(`[jobs] ${job.name}: ${result}`);

      await query(
        `INSERT INTO job_runs (name, last_run_at) VALUES ($1, now())
         ON CONFLICT (name) DO UPDATE SET last_run_at = now()`,
        [job.name],
      );
    } catch (err) {
      // DB down or job bug — log and keep the server healthy
      console.error(`[jobs] ${job.name} failed:`, err.message);
    }
  }
}




// Called once from index.js when the server has started.
export function startJobs() {
  if (process.env.JOBS_ENABLED === 'false') {
    console.log('[jobs] disabled (JOBS_ENABLED=false)');
    return null;
  }

  setTimeout(tick, STARTUP_DELAY_MS);
  const handle = setInterval(tick, INTERVAL_MS);
  handle.unref?.(); // never keep the process alive on its own
  console.log('[jobs] scheduler on — every 15 min: auto-close, deadline + re-upload reminders, monthly gift reminders, ShurjoPay reconcile');
  return handle;
}
