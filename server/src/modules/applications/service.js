import * as repo from './repository.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import { refreshRanking } from '../ranking/service.js';
import * as calendar from '../../services/calendar.js';






// ============================================================================
// DECISION RULES
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

// --- decision rules (Application Lifecycle State Diagram) ---




// DECISION_TO: the status a decision leads to. DECISION_FROM: the statuses it is allowed from (otherwise 409 INVALID_TRANSITION).
// LIVE-EDIT change when a decision is allowed: edit DECISION_FROM, and the button conditions in ApplicantDetail.jsx.
// New decision: also decideSchema, decisionNotice() below, DecisionDialogs.jsx and the locales.
// The new status after each decision.
const DECISION_TO = {
  shortlist: 'shortlisted',
  approve: 'approved',
  reject: 'rejected',
  waitlist: 'waitlisted',
};




// CODE SEGMENT 367 - a new decision or status: add it to DECISION_TO, DECISION_FROM, decideSchema, decisionNotice(),
//          the DB enum application_status and the client status texts.
// From which status each decision is allowed. Anything else is refused.
const DECISION_FROM = {
  shortlist: ['submitted', 'under_review'],
  approve: ['submitted', 'under_review', 'shortlisted', 'waitlisted'],
  reject: ['submitted', 'under_review', 'shortlisted', 'waitlisted'],
  waitlist: ['submitted', 'under_review', 'shortlisted'],
};




// A provider can only touch applications for their own programmes.
function assertOwnership(detail, actor) {
  if (!['provider', 'admin'].includes(actor.role)) throw err('Providers and admins only', 'FORBIDDEN', 403);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (actor.role === 'provider' && Number(detail.provider_id) !== actor.id) {
    throw err('Not your program', 'FORBIDDEN', 403);
  }
}




// Changes a database row into the shape the review table expects.
function rowToQueueItem(row) {
  const { total_count, student_id, student_name, student_email, score_breakdown, ...app } = row;

  return {
    ...app,
    student: { id: student_id, name: student_name, email: student_email },
    breakdown: score_breakdown,
  };
}






// ============================================================================
// REVIEW QUEUE AND APPLICANT DETAILS
// ============================================================================
/**
 * Review queue for a program (FR-RS-01).
 * Access: owning provider or admin.
 */
export async function getQueue(programId, actor, filters) {
  const { query } = await import('../../config/db.js');
  const { rows } = await query(`SELECT provider_id FROM programs WHERE id = $1`, [programId]);

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err('Program not found', 'PROGRAM_NOT_FOUND', 404);
  if (actor.role === 'provider' && Number(rows[0].provider_id) !== actor.id) {
    throw err('Not your program', 'FORBIDDEN', 403);
  }
  if (!['provider', 'admin'].includes(actor.role)) throw err('Providers and admins only', 'FORBIDDEN', 403);

  const rowsQ = await repo.queueForProgram(programId, filters);
  const total = rowsQ.length ? Number(rowsQ[0].total_count) : 0;

  // The answer that is sent back.
  return {
    applications: rowsQ.map(rowToQueueItem),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}




/**
 * Applicant detail (FR-RS-03).
 * Access: owning provider, the student themselves, or admin.
 */
/** submitted → under_review, once (the WHERE makes concurrent opens a no-op). Mutates `detail`. */
async function markUnderReview(detail, actor) {
  const { getClient } = await import('../../config/db.js');
  const client = await getClient();
  const appId = detail.application_id ?? detail.id;

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    const { rows } = await client.query(
      `UPDATE applications SET status = 'under_review', updated_at = now()
       WHERE id = $1 AND status = 'submitted' RETURNING id`,
      [appId],
    );

    if (rows.length) {
      await repo.insertEvent(client, {
        applicationId: appId, fromStatus: 'submitted', toStatus: 'under_review',
        actorId: actor.id, actorRole: 'provider', note: 'Opened by the provider',
      });
    }

    // Everything worked: save it.
    await client.query('COMMIT');

    if (rows.length) {
      detail.status = 'under_review';

      // Tell the user, but only after the data is really saved.
      notifyAfterCommit({
        userId: detail.student_id, applicationId: appId, kind: `application_under_review:${appId}`,
        title: `Under review — ${detail.program_title}`,
        body: `The provider has started reviewing your application for "${detail.program_title}". You can still edit or withdraw it until the deadline.`,
      });
    }
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[applications] mark under_review failed', appId, e.message); // never blocks opening the page
  } finally {
    client.release();
  }
}




export async function getDetail(applicationId, actor) {
  // Ask the database: find detail (repo.findDetail, in repository.js).
  const detail = await repo.findDetail(applicationId);
  if (!detail || detail.status === 'draft') throw err('Application not found', 'APPLICATION_NOT_FOUND', 404);

  // Allow-list: the student who applied, the programme's provider, or an admin.
  if (!['student', 'provider', 'admin'].includes(actor.role)) throw err('Forbidden', 'FORBIDDEN', 403);
  if (actor.role === 'student' && Number(detail.student_id) !== actor.id) {
    throw err('Forbidden', 'FORBIDDEN', 403);
  }

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (actor.role === 'provider' && Number(detail.provider_id) !== actor.id) {
    throw err('Forbidden', 'FORBIDDEN', 403);
  }

  // FR-DA-06 timeline: the first time the programme's provider opens a submitted
  // application it moves to "under review" (the student is told). Only the owning
  // provider triggers this — an admin looking at it does not.
  if (actor.role === 'provider' && detail.status === 'submitted') {
    await markUnderReview(detail, actor);
  }

  const [trend, household, events] = await Promise.all([
    repo.academicTrend(detail.student_id),
    repo.householdRecord(detail.student_id),
    repo.timeline(detail.application_id ?? detail.id),
  ]);

  const {
    student_name, student_email, student_phone, student_locale,
    program_title, amount_per_student, seats, seats_available, deadline, program_status, provider_id,
    statement, score_breakdown, score, rank, status, duplicate_aid,
    decision_remarks, force_reason, submitted_at, decided_at,
    program_id, student_id, ai_summary, ai_originality,
    id,
  } = detail;

  // The answer that is sent back.
  return {
    application: {
      id, program_id, student_id, statement, status, score, rank,
      score_breakdown, duplicate_aid, decision_remarks, force_reason,
      submitted_at, decided_at,
      ai_summary, ai_originality, // FR-AI-04: text lines + { flagged, confidence, note, advisory }
    },
    student: {
      id: student_id, name: student_name, email: student_email,
      phone: student_phone, locale: student_locale,
    },
    program: {
      id: program_id, title: program_title, amount_per_student, seats,
      seats_available, deadline, status: program_status,
    },
    academic_trend: trend,
    household,
    timeline: events,
    // "Why this rank?" — convenience views of the stored breakdown
    score_explanation: {
      total: score_breakdown?.total ?? score,
      weights: score_breakdown
        ? {
            merit: score_breakdown.merit?.weight,
            need: score_breakdown.need?.weight,
            attendance: score_breakdown.attendance?.weight,
          }
        : null,
      parts: score_breakdown,
    },
  };
}

// --- pre-approve duplicate-aid check (FR-RS-04, Sequence 1) ---






// ============================================================================
// WARN BEFORE GIVING TWO SCHOLARSHIPS
// ============================================================================
export async function preApproveCheck(applicationId, actor) {
  const row = await repo.findForDecision(applicationId);

  // Checks. The function stops here with an error if one fails: APPLICATION_NOT_FOUND.
  if (!row) throw err('Application not found', 'APPLICATION_NOT_FOUND', 404);
  assertOwnership(row, actor);

  const conflicts = await repo.findActiveScholarships(row.student_id, row.id);

  return {
    application_id: row.id,
    conflict: conflicts.length > 0,
    existing: conflicts[0] || null,
    seats_available: row.seats_available,
    amount_per_student: row.amount_per_student,
  };
}

// --- decide (FR-RS-05) ---






// ============================================================================
// DECIDE: SHORTLIST, APPROVE, REJECT, WAITLIST
// CODE SEGMENT 368 - the message a student gets after a decision. Change the texts here.
// ============================================================================
// LIVE-EDIT change what the student is told: edit the title/body of that case.
/** What the student is told about a decision (sent once the decision has committed). */
export function decisionNotice(row, decision, { remarks, message, waitlistPosition } = {}) {
  const title = row.program_title;
  const base = { userId: row.student_id, applicationId: row.id, kind: `application_${DECISION_TO[decision]}:${row.id}` };

  switch (decision) {
    case 'shortlist':
      return { ...base, title: `Shortlisted — ${title}`,
        body: `Good news: you've been shortlisted for "${title}". Watch for an interview invitation.${remarks ? ` Note from the provider: ${remarks}` : ''}` };
    case 'approve':
      return { ...base, title: `Approved — ${title}`,
        body: `Congratulations! Your application for "${title}" was approved.${message ? ` Message from the provider: ${message}` : ''}` };
    case 'reject':
      return { ...base, title: `Not selected — ${title}`,
        body: `Your application for "${title}" was not selected this time.${remarks ? ` Reason: ${remarks}` : ''} Other open scholarships are listed under Find scholarships.` };
    case 'waitlist':
      return { ...base, title: `Waitlisted — ${title}`,
        body: `You're on the waitlist for "${title}"${waitlistPosition ? ` at position #${waitlistPosition}` : ''}. If a seat opens up you'll be approved automatically.` };
    default:
      return null;
  }
}




// Google is called only after COMMIT, so a slow Google never holds the database.
function cancelCalendarEventsAfterCommit(cancelledRows, contextLabel) {
  for (const iv of cancelledRows || []) {
    if (iv.calendar_event_id && calendar.isConfigured()) {
      calendar.cancelInterviewEvent(iv.calendar_event_id)
        .catch((e) => console.error(`[calendar] cancel after ${contextLabel} failed`, iv.id, e.message));
    }
  }
}




// Runs inside the transaction opened by the caller, so seats, waitlist, status and history change together or not at all.
// Error codes: INVALID_TRANSITION, DUPLICATE_AID, SEATS_EXHAUSTED, CONFLICT (409) · REMARKS_REQUIRED (400).
// LIVE-EDIT new rule for a decision: add an if + throw err(…) before repo.updateDecision.
// The real work of a decision. decide(), bulkDecide() and promote all use this one function, so
// the rules (seats, duplicate aid, waitlist, history) are always the same.
async function applyDecision(client, row, input, actor) {
  const toStatus = DECISION_TO[input.decision];
  const allowedFrom = DECISION_FROM[input.decision];

  // Checks. The function stops here with an error if one fails: INVALID_TRANSITION, REMARKS_REQUIRED.
  if (!allowedFrom.includes(row.status)) {
    throw err(
      `Cannot ${input.decision} an application in status "${row.status}" (allowed from: ${allowedFrom.join(', ')})`,
      'INVALID_TRANSITION',
      409,
    );
  }

  if (input.decision === 'reject' && !input.remarks) {
    throw err('Remarks are required to reject', 'REMARKS_REQUIRED');
  }

  let seatsAvailable = row.seats_available;
  let waitlistPosition = null;
  let existing = null;
  let cancelledRows = [];

  if (input.decision === 'approve') {
    // Lock the student's user row inside this tx before checking active scholarships
    // so two concurrent approvals on different programmes cannot both bypass the guard.
    await repo.lockStudentForAidCheck(client, row.student_id);
    const conflicts = await repo.findActiveScholarships(row.student_id, row.id, client);

    // Checks. The function stops here with an error if one fails: DUPLICATE_AID, SEATS_EXHAUSTED.
    if (conflicts.length > 0 && !input.force_reason) {
      throw err(
        'Student already holds an active scholarship — provide force_reason to override',
        'DUPLICATE_AID',
        409,
        { existing: conflicts[0] },
      );
    }

    existing = conflicts[0] || null;

    // Ask the database: decrement seats (repo.decrementSeats, in repository.js).
    const seats = await repo.decrementSeats(client, row.program_id);
    if (seats === null) {
      throw err('No seats left — use waitlist instead', 'SEATS_EXHAUSTED', 409);
    }
    seatsAvailable = seats;
    await repo.removeFromWaitlist(client, row.id);
  }

  if (input.decision === 'waitlist') {
    const position = input.position ?? (await repo.nextWaitlistPosition(client, row.program_id));

    // Ask the database: remove from waitlist (repo.removeFromWaitlist, in repository.js).
    await repo.removeFromWaitlist(client, row.id); // re-waitlisting safety
    await repo.shiftWaitlist(client, row.program_id, position);

    await repo.insertWaitlist(client, {
      programId: row.program_id,
      applicationId: row.id,
      position,
    });

    waitlistPosition = position;
  }

  if (input.decision === 'reject' || input.decision === 'shortlist') {
    // Ask the database: remove from waitlist (repo.removeFromWaitlist, in repository.js).
    await repo.removeFromWaitlist(client, row.id);
  }

  if (['approve', 'reject', 'waitlist'].includes(input.decision)) {
    cancelledRows = await repo.cancelOpenInterviews(client, row.id);
  }

  const note =
    input.decision === 'reject'
      ? input.remarks
      : input.decision === 'approve'
        ? [input.message, input.force_reason && `forced: ${input.force_reason}`].filter(Boolean).join(' | ')
        : input.remarks ?? null;

  // Ask the database: update decision (repo.updateDecision, in repository.js).
  const updated = await repo.updateDecision(client, row.id, {
    fromStatus: row.status,
    toStatus,
    remarks: input.decision === 'approve' ? input.message ?? input.remarks ?? null : input.remarks ?? null,
    forceReason: input.decision === 'approve' ? input.force_reason ?? null : null,
  });

  if (!updated) {
    throw err('Concurrent status change — reload and retry', 'CONFLICT', 409);
  }

  // Ask the database: insert event (repo.insertEvent, in repository.js).
  await repo.insertEvent(client, {
    applicationId: row.id,
    fromStatus: row.status,
    toStatus,
    actorId: actor.id,
    actorRole: actor.role,
    note,
  });

  // The answer that is sent back.
  return {
    result: {
      application: updated,
      seats_available: seatsAvailable,
      waitlist_position: waitlistPosition,
      duplicate_aid_override: input.decision === 'approve' ? existing : null,
      cancelled_interviews: cancelledRows.length,
    },
    cancelledRows,
  };
}




// BEGIN → lock the row (FOR UPDATE) → check owner → applyDecision → COMMIT → then notify and cancel calendar events.
// Notices are sent after COMMIT, so a rolled-back decision never sends a message.
export async function decide(applicationId, actor, input) {
  const { getClient } = await import('../../config/db.js');
  const client = await getClient();
  let released = false;
  const releaseOnce = () => { if (!released) { released = true; client.release(); } };

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const row = await repo.findForDecisionForUpdate(client, applicationId);
    if (!row) throw err('Application not found', 'APPLICATION_NOT_FOUND', 404);
    assertOwnership(row, actor);

    const { result, cancelledRows } = await applyDecision(client, row, input, actor);

    // Everything worked: save it.
    await client.query('COMMIT');

    // Release the checked-out client BEFORE refreshRanking queries the pool (prevents deadlock).
    releaseOnce();

    // an approval makes this student's applications elsewhere a duplicate-aid conflict
    if (input.decision === 'approve') await refreshRanking({ studentIds: [row.student_id] });

    // Tell the user, but only after the data is really saved.
    notifyAfterCommit(decisionNotice(row, input.decision, {
      remarks: input.remarks, message: input.message, waitlistPosition: result.waitlist_position,
    }));
    cancelCalendarEventsAfterCommit(cancelledRows, input.decision);
    return result;
  } catch (e) {
    if (!released) await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    releaseOnce();
  }
}




// CODE SEGMENT 369 - one action for many selected rows: each row is tried alone, so one failure does not stop the rest.
/** FR-RS-01: bulk shortlist/reject — per-item validation, partial success reported. */
export async function bulkDecide(programId, actor, input) {
  const { query } = await import('../../config/db.js');
  const { rows } = await query(`SELECT provider_id FROM programs WHERE id = $1`, [programId]);

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err('Program not found', 'PROGRAM_NOT_FOUND', 404);
  if (actor.role === 'provider' && Number(rows[0].provider_id) !== actor.id) {
    throw err('Not your program', 'FORBIDDEN', 403);
  }

  const uniqueIds = [...new Set(input.application_ids.map(Number))];
  const { getClient } = await import('../../config/db.js');
  const client = await getClient();
  const updated = [];
  const skipped = [];
  const notices = [];
  const cancelledInterviews = [];
  let bulkReleased = false;
  const releaseBulkOnce = () => { if (!bulkReleased) { bulkReleased = true; client.release(); } };

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    for (let i = 0; i < uniqueIds.length; i += 1) {
      const appId = uniqueIds[i];

      // A savepoint for every student: if one fails, only that one is undone and the others go on.
      const sp = `bulk_decide_${i}`;
      await client.query(`SAVEPOINT ${sp}`);

      try {
        const row = await repo.findForDecisionForUpdate(client, appId);

        if (!row || Number(row.program_id) !== Number(programId)) {
          await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
          await client.query(`RELEASE SAVEPOINT ${sp}`);
          skipped.push({ id: appId, reason: 'NOT_IN_PROGRAM' });
          continue;
        }

        const { result, cancelledRows } = await applyDecision(
          client,
          { ...row, seats_available: row.seats_available, provider_id: rows[0].provider_id },
          { decision: input.decision, remarks: input.remarks },
          actor,
        );

        await client.query(`RELEASE SAVEPOINT ${sp}`);
        updated.push(result.application);
        if (cancelledRows.length) cancelledInterviews.push(...cancelledRows);
        notices.push(decisionNotice(row, input.decision, { remarks: input.remarks, waitlistPosition: result.waitlist_position }));
      } catch (e) {
        await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        await client.query(`RELEASE SAVEPOINT ${sp}`);
        skipped.push({ id: appId, reason: e.code || 'ERROR', message: e.message });
      }
    }

    // Everything worked: save it.
    await client.query('COMMIT');

    // Release client before refreshRanking hits the pool to prevent pool exhaustion deadlocks.
    releaseBulkOnce();
    if (input.decision === 'approve') await refreshRanking({ studentIds: updated.map((a) => a.student_id) });

    // Tell the user, but only after the data is really saved.
    notifyAfterCommit(notices);
    cancelCalendarEventsAfterCommit(cancelledInterviews, `bulk_${input.decision}`);
    return { decision: input.decision, updated, skipped, counts: { updated: updated.length, skipped: skipped.length } };
  } catch (e) {
    if (!bulkReleased) await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    releaseBulkOnce();
  }
}

// --- withdraw + auto-promote (FR-DA-05, FR-RS-08) ---






// ============================================================================
// WITHDRAW AND GIVE THE SEAT TO THE WAITLIST
// ============================================================================
/**
 * Student withdraws own application.
 * Deadline lock applies to pre-decision states only (RULES: edit-locked after
 * deadline); waitlisted/approved may withdraw anytime so seat release +
 * auto-promote stay available post-deadline.
 * Approved withdrawal frees a seat → promotes the next waitlisted applicant.
 */
export async function withdraw(applicationId, actor, input) {
  if (actor.role !== 'student') throw err('Students only', 'FORBIDDEN', 403);

  const { getClient } = await import('../../config/db.js');
  const client = await getClient();
  let withdrawReleased = false;
  const releaseWithdrawOnce = () => { if (!withdrawReleased) { withdrawReleased = true; client.release(); } };

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    const row = await repo.findForDecisionForUpdate(client, applicationId);

    // Checks. The function stops here with an error if one fails: APPLICATION_NOT_FOUND, FORBIDDEN,
    // DEADLINE_PASSED, INVALID_TRANSITION, CONFLICT.
    if (!row) throw err('Application not found', 'APPLICATION_NOT_FOUND', 404);
    if (Number(row.student_id) !== actor.id) throw err('Not your application', 'FORBIDDEN', 403);

    const PRE_DECISION = ['submitted', 'under_review', 'shortlisted'];

    if (PRE_DECISION.includes(row.status) && Date.parse(row.deadline) < Date.now()) {
      throw err('Edit/withdraw is locked after the deadline', 'DEADLINE_PASSED', 409, {
        deadline: row.deadline,
      });
    }

    if (['rejected', 'withdrawn'].includes(row.status)) {
      throw err(`Cannot withdraw from status "${row.status}"`, 'INVALID_TRANSITION', 409);
    }

    if (row.status === 'draft') {
      // M2 wizard drafts are discarded, not withdrawn (DELETE /api/discovery/applications/:id)
      throw err('Drafts are deleted, not withdrawn', 'INVALID_TRANSITION', 409);
    }

    const wasApproved = row.status === 'approved';

    const { rows: updatedRows } = await client.query(
      `UPDATE applications
       SET status = 'withdrawn', updated_at = now()
       WHERE id = $1 AND status = $2::application_status
       RETURNING id, program_id, student_id, status, rank, score`,
      [row.id, row.status],
    );

    if (!updatedRows[0]) {
      throw err('Concurrent status change — reload and retry', 'CONFLICT', 409);
    }

    // Ask the database: insert event (repo.insertEvent, in repository.js).
    await repo.insertEvent(client, {
      applicationId: row.id,
      fromStatus: row.status,
      toStatus: 'withdrawn',
      actorId: actor.id,
      actorRole: 'student',
      note: input.reason ?? null,
    });

    await repo.removeFromWaitlist(client, row.id);

    // Ask the database: cancel open interviews (repo.cancelOpenInterviews, in repository.js).
    const cancelledRows = await repo.cancelOpenInterviews(client, row.id);
    const cancelledInterviews = cancelledRows.length;

    let promoted = null;
    let skipped = [];
    let seatsAvailable = row.seats_available;

    if (wasApproved) {
      seatsAvailable = await repo.freeSeat(client, row.program_id);

      // Duplicate-aid check also applies to automatic promotion: waitlisted students who
      // already hold an active scholarship are skipped (they stay on the waitlist, flagged)
      // and the provider decides them manually. The first conflict-free one is promoted.
      const queue = await repo.waitlistWithConflicts(client, row.program_id);
      let next = null;

      for (const candidate of queue) {
        await repo.lockStudentForAidCheck(client, candidate.student_id);
        const liveConflicts = await repo.findActiveScholarships(candidate.student_id, candidate.application_id, client);

        if (liveConflicts.length > 0) {
          skipped.push({
            ...candidate,
            conflicts: liveConflicts.map((c) => ({ application_id: c.application_id, program_title: c.program_title })),
          });

          continue;
        }

        next = candidate;
        break;
      }

      if (next) {
        // consume the freed seat for the promote — net seat change zero
        const seats = await repo.decrementSeats(client, row.program_id);

        if (seats !== null) {
          const { rows: promoRows } = await client.query(
            `UPDATE applications
             SET status = 'approved', decided_at = now(), updated_at = now()
             WHERE id = $1 AND status = 'waitlisted'
             RETURNING id, program_id, student_id, status, rank, score, decided_at`,
            [next.application_id],
          );

          if (promoRows[0]) {
            seatsAvailable = seats;
            promoted = promoRows[0];

            // Ask the database: remove from waitlist (repo.removeFromWaitlist, in repository.js).
            await repo.removeFromWaitlist(client, next.application_id);

            await repo.insertEvent(client, {
              applicationId: next.application_id,
              fromStatus: 'waitlisted',
              toStatus: 'approved',
              actorId: null,
              actorRole: 'system',
              note: 'Auto-promoted: seat freed by withdrawal',
            });

            // Tell the user with a notification.
            await notify(client, {
              userId: next.student_id,
              applicationId: next.application_id,
              kind: 'waitlist_promoted',
              title: `You've been promoted — ${row.program_title}`,
              body: `A seat opened up for "${row.program_title}" and you've been approved (rank #${next.rank}).`,
            });
          } else {
            // Candidate changed state concurrently — restore the freed seat.
            seatsAvailable = await repo.freeSeat(client, row.program_id);
          }
        }
      }
    }

    // Everything worked: save it.
    await client.query('COMMIT');

    const { rows: finalRow } = await client.query(
      `SELECT id, program_id, student_id, status, rank, score FROM applications WHERE id = $1`,
      [row.id],
    );

    // Release client before refreshRanking hits the pool to prevent pool exhaustion deadlocks.
    releaseWithdrawOnce();

    // ranks shift once the applicant leaves; flags change for the withdrawn + promoted students
    await refreshRanking({ programIds: [row.program_id], studentIds: [row.student_id, promoted?.student_id] });

    // Tell the user, but only after the data is really saved.
    notifyAfterCommit({
      userId: row.provider_id, applicationId: row.id, kind: `application_withdrawn:${row.id}`,
      title: `Application withdrawn — ${row.program_title}`,
      body: `Application #${row.id} was withdrawn by the student${wasApproved ? ' after approval, so a seat was freed' : ''}.`
        + (promoted ? ` The next waitlisted applicant (#${promoted.id}) was approved automatically.` : '')
        + (skipped.length ? ` Skipped ${skipped.length} waitlisted applicant${skipped.length > 1 ? 's' : ''} who already hold${skipped.length > 1 ? '' : 's'} another active scholarship (#${skipped.map((s) => s.application_id).join(', #')}) — review them manually.` : '')
        + (wasApproved && !promoted && !skipped.length ? ' The waitlist is empty, so the seat is open.' : '')
        + (wasApproved && !promoted && skipped.length ? ' No conflict-free applicant was left, so the seat is open.' : '')
        + (input.reason ? ` Reason given: ${input.reason}` : ''),
    });

    // The withdrawal cancelled the interviews in our DB — also cancel their Google Calendar
    // events (guests get a cancellation email). Best effort: never undo a committed withdrawal.
    cancelCalendarEventsAfterCommit(cancelledRows, 'withdraw');

    return {
      application: finalRow[0] || updatedRows[0],
      promoted,
      skipped_duplicate_aid: skipped.map((s) => ({ application_id: s.application_id, position: s.position, conflicts: s.conflicts })),
      seats_available: seatsAvailable,
      cancelled_interviews: cancelledInterviews,
    };
  } catch (e) {
    if (!withdrawReleased) await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    releaseWithdrawOnce();
  }
}

// --- waitlist view / reorder / manual promote (FR-RS-08) ---






// ============================================================================
// WAITLIST: SHOW, REORDER, PROMOTE
// ============================================================================
async function assertProgramOwned(programId, actor) {
  const { query } = await import('../../config/db.js');
  const { rows } = await query(`SELECT provider_id FROM programs WHERE id = $1`, [programId]);

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err('Program not found', 'PROGRAM_NOT_FOUND', 404);
  if (actor.role === 'provider' && Number(rows[0].provider_id) !== actor.id) {
    throw err('Not your program', 'FORBIDDEN', 403);
  }
}




export async function listWaitlist(programId, actor) {
  await assertProgramOwned(programId, actor);
  const waitlist = await repo.listWaitlist(programId);
  return { waitlist, total: waitlist.length };
}




// CODE SEGMENT 370 - drag and drop order: the client sends all ids in the new order.
// The client must send every waitlisted id exactly once; otherwise 409 WAITLIST_MISMATCH (someone else changed the list).
export async function reorderWaitlist(programId, actor, applicationIds) {
  await assertProgramOwned(programId, actor);
  const current = await repo.listWaitlist(programId);
  const currentIds = current.map((r) => Number(r.application_id));
  const nextIds = applicationIds.map(Number);

  const sameSet =
    nextIds.length === currentIds.length &&
    new Set(nextIds).size === nextIds.length &&
    nextIds.every((id) => currentIds.includes(id));

  // Checks. The function stops here with an error if one fails: WAITLIST_MISMATCH.
  if (!sameSet) {
    throw err(
      'Reorder must include exactly the current waitlist entries, each once',
      'WAITLIST_MISMATCH',
      409,
      { expected: currentIds, received: nextIds },
    );
  }

  const { getClient } = await import('../../config/db.js');
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    // offset first so the unique (program_id, position) constraint never fires mid-swap
    await client.query(`UPDATE waitlist SET position = position + 100000 WHERE program_id = $1`, [programId]);

    for (let i = 0; i < nextIds.length; i++) {
      await client.query(
        `UPDATE waitlist SET position = $1 WHERE program_id = $2 AND application_id = $3`,
        [i + 1, programId, nextIds[i]],
      );
    }

    // Everything worked: save it.
    await client.query('COMMIT');
    return { waitlist: await repo.listWaitlist(programId) };
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}




/** Manual promote — only waitlisted rows; reuses approve rules (seats, duplicate-aid, events). */
export async function promoteFromWaitlist(programId, applicationId, actor, input = {}) {
  await assertProgramOwned(programId, actor);
  const row = await repo.findForDecision(applicationId);

  // Checks. The function stops here with an error if one fails: NOT_IN_PROGRAM, INVALID_TRANSITION.
  if (!row || Number(row.program_id) !== Number(programId)) {
    throw err('Application not in this program', 'NOT_IN_PROGRAM', 404);
  }

  if (row.status !== 'waitlisted') {
    throw err(
      `Only waitlisted applications can be promoted (current: ${row.status})`,
      'INVALID_TRANSITION',
      409,
    );
  }

  return decide(applicationId, actor, { decision: 'approve', ...input });
}
