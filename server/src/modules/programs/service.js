import * as repo from './repository.js';
import { gradeCriteriaError } from '../../lib/grades.js';
import { notifyAfterCommit } from '../../lib/notify.js';

/**
 * Program lifecycle (Program Lifecycle State Diagram):
 *
 *   draft --publish--> open --pause--> paused --resume--> open
 *   open|paused --close--> closed            (manual)
 *   open|paused --auto--> closed             (deadline passed / fund exhausted)
 *
 * Editing: drafts freely; open/paused within guard rails (see assertEditable);
 * closed is read-only. RULES: "Auto-close when deadline passes or fund exhausted."
 */






// ============================================================================
// WHICH STATUS CHANGE IS ALLOWED
// CODE SEGMENT 413 - a new action (for example "archive"): add archive: { from: ['closed'], to: 'archived' } here,
//          the word in the list in routes.js and the value in the program_status enum (new migration).
// ============================================================================
// State machine: each action lists the statuses it may start from and the one it ends in.
// LIVE-EDIT allow an action from another status: change "from". A brand-new status also needs a migration
// (ALTER TYPE program_status ADD VALUE …), listProgramsQuerySchema, ACTIONS in Programmes.jsx and status.* in the locales.
// NOTE: the 15-minute job (jobs/scheduler.js autoClosePrograms) closes only 'open' programmes, not paused ones.
const TRANSITIONS = {
  publish: { from: ['draft'], to: 'open' },
  pause: { from: ['open'], to: 'paused' },
  resume: { from: ['paused'], to: 'open' },
  close: { from: ['open', 'paused'], to: 'closed' },
};




// Builds an error with an HTTP status and a short code that the client can translate.
function lifecycleError(message, code, status = 400, details) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  if (details) err.details = details;
  return err;
}






// ============================================================================
// RULES FOR EDITING A PROGRAMME
// ============================================================================
/**
 * Edit rules (FR-M1-02). Drafts: anything. Open/paused: editable, but never in a way
 * that breaks commitments already made to applicants. Closed: read-only.
 * Only fields that actually change are checked, so re-sending the whole form is safe.
 */
/**
 * A deadline can never be set before the moment the programme is created/edited —
 * the programme "starts" when it is created and published, so the earliest valid
 * deadline is today (the client sends today's date as 23:59:59 local time).
 */
function assertFutureDeadline(deadline) {
  if (deadline && new Date(deadline) <= new Date()) {
    throw lifecycleError('The deadline must be today or later', 'DEADLINE_IN_PAST', 400);
  }
}




// Checks the deadline only when it really changed, so saving an old programme still works.
function deadlineChanged(program, input) {
  return Boolean(input.deadline)
    && (!program.deadline || new Date(input.deadline).getTime() !== new Date(program.deadline).getTime());
}




// LIVE-EDIT new editing rule: add another "if (changed('field') …) throw lifecycleError(message, CODE, 409)" below.
// The client shows the message under the field through ruleError('CODE') in Programmes.jsx.
function assertEditable(program, input) {
  if (deadlineChanged(program, input)) assertFutureDeadline(input.deadline);
  if (program.status === 'draft') return;

  // Checks. The function stops here with an error if one fails: PROGRAM_CLOSED, SEATS_BELOW_COMMITTED,
  // FUND_BELOW_DISBURSED, AMOUNT_LOCKED.
  if (program.status === 'closed') {
    throw lifecycleError('Closed programmes cannot be edited', 'PROGRAM_CLOSED', 409);
  }

  // Seats that are already promised to approved students.
  const committedSeats = Number(program.seats) - Number(program.seats_available ?? program.seats);
  const changed = (key) => input[key] !== undefined && input[key] !== null
    && String(input[key]) !== String(program[key]);

  if (changed('seats') && Number(input.seats) < committedSeats) {
    throw lifecycleError(
      `Seats cannot go below the ${committedSeats} already approved`,
      'SEATS_BELOW_COMMITTED', 409, { min_seats: committedSeats },
    );
  }

  if (changed('total_fund') && Number(input.total_fund) < Number(program.fund_disbursed || 0)) {
    throw lifecycleError(
      `Total fund cannot go below the ৳${Number(program.fund_disbursed)} already disbursed`,
      'FUND_BELOW_DISBURSED', 409, { min_total_fund: Number(program.fund_disbursed) },
    );
  }

  if (changed('amount_per_student') && Number(input.amount_per_student) !== Number(program.amount_per_student)
      && committedSeats > 0) {
    throw lifecycleError(
      'Amount per student is locked once students are approved — they were promised this amount',
      'AMOUNT_LOCKED', 409, { approved: committedSeats },
    );
  }
}




/**
 * Grade thresholds must match the levels the programme admits: CGPA (out of 4) for
 * diploma/university, GPA (out of 5) for SSC/HSC, and BOTH when it admits both groups —
 * otherwise one group would get in with no grade check at all (lib/grades.js).
 */
function assertGradeCriteria(criteria) {
  if (!criteria) return;
  const message = gradeCriteriaError(criteria);

  // Checks. The function stops here with an error if one fails: GRADE_CRITERIA_INVALID.
  if (message) throw lifecycleError(message, 'GRADE_CRITERIA_INVALID', 400, { criteria: [message] });
}






// ============================================================================
// CREATE AND READ
// ============================================================================
export async function createProgram(providerId, input) {
  assertFutureDeadline(input.deadline);
  assertGradeCriteria(input.criteria);
  return repo.insertProgram(providerId, input);
}




export async function getProgram(id) {
  const program = await repo.findProgramById(id);

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND.
  if (!program) throw lifecycleError('Program not found', 'PROGRAM_NOT_FOUND', 404);
  return program;
}




// CODE SEGMENT 414 - "only the owner may do this" check for any provider feature.
/** Provider must own the program (admins pass through). */
export async function getOwnedProgram(id, actor) {
  const program = await getProgram(id);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (actor.role !== 'admin' && Number(program.provider_id) !== actor.id) {
    throw lifecycleError('Not your program', 'FORBIDDEN', 403);
  }
  return program;
}






// ============================================================================
// UPDATE
// ============================================================================
export async function updateProgram(id, actor, input) {
  const { getClient } = await import('../../config/db.js');
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const program = await repo.findProgramByIdForUpdate(client, id);
    if (!program) throw lifecycleError('Program not found', 'PROGRAM_NOT_FOUND', 404);

    // Checks. The function stops here with an error if one fails: FORBIDDEN, CONFLICT.
    if (actor.role !== 'admin' && Number(program.provider_id) !== actor.id) {
      throw lifecycleError('Not your program', 'FORBIDDEN', 403);
    }
    assertEditable(program, input);
    assertGradeCriteria(input.criteria);
    const updated = await repo.updateProgram(id, input, client);

    if (!updated) {
      throw lifecycleError(
        'Program could not be updated — seats below committed or program closed',
        'CONFLICT',
        409,
      );
    }

    // Everything worked: save it.
    await client.query('COMMIT');
    return updated;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}






// ============================================================================
// PUBLISH, PAUSE, RESUME, CLOSE
// ============================================================================
export async function transition(id, actor, action) {
  const rule = TRANSITIONS[action];

  // Checks. The function stops here with an error if one fails: UNKNOWN_ACTION, INVALID_TRANSITION, CONFLICT.
  if (!rule) throw lifecycleError('Unknown lifecycle action', 'UNKNOWN_ACTION', 404);

  const program = await getOwnedProgram(id, actor);

  if (!rule.from.includes(program.status)) {
    throw lifecycleError(
      `Cannot ${action} a program in status "${program.status}" (allowed from: ${rule.from.join(', ')})`,
      'INVALID_TRANSITION',
      409,
    );
  }

  // LIVE-EDIT new publish rule: add an if + throw in this block.
  // NOTE: a missing deadline is only blocked by the form (Programmes.jsx save); here only a past deadline is refused.
  // publish sanity: needs seats + fund + deadline
  if (action === 'publish') {
    if (!Number(program.seats)) {
      throw lifecycleError('Set seats before publishing', 'SEATS_REQUIRED');
    }

    // Checks. The function stops here with an error if one fails: AMOUNT_REQUIRED, DEADLINE_PAST.
    if (!Number(program.amount_per_student)) {
      throw lifecycleError('Set amount_per_student before publishing', 'AMOUNT_REQUIRED');
    }
    if (program.deadline && new Date(program.deadline) <= new Date()) {
      throw lifecycleError('Deadline is in the past', 'DEADLINE_PAST');
    }
  }

  if (action === 'resume') {
    // Checks. The function stops here with an error if one fails: DEADLINE_PAST.
    if (program.deadline && new Date(program.deadline) <= new Date()) {
      throw lifecycleError('Deadline is in the past', 'DEADLINE_PAST');
    }
  }

  const updated = await repo.transitionStatus(id, rule.from, rule.to);
  if (!updated) {
    throw lifecycleError('Concurrent status change — reload and retry', 'CONFLICT', 409);
  }

  const notices = [];

  if (action === 'publish') {
    notices.push({
      toAdmins: true, kind: `program_published:${id}`, title: `New programme live — ${program.title}`,
      body: `"${program.title}" is now open for applications (${program.seats} seats).`,
    });
  }

  // An admin acting on someone else's programme — tell the owner what happened.
  if (actor.role === 'admin' && Number(program.provider_id) !== Number(actor.id)) {
    const verb = { publish: 'published', pause: 'paused', resume: 'reopened', close: 'closed' }[action];

    notices.push({
      userId: program.provider_id, kind: `program_${action}:${id}`, title: `Programme ${verb} by an admin — ${program.title}`,
      body: `An Alokdaar admin ${verb} "${program.title}". Contact the help desk if you have questions.`,
    });
  }

  // Tell the user, but only after the data is really saved.
  notifyAfterCommit(notices);
  return updated;
}






// ============================================================================
// LIST
// ============================================================================
export async function listPrograms(actor, query) {
  const filters = {
    status: query.status,
    page: query.page,
    limit: query.limit,
  };

  // mine=true → only caller's programs; otherwise admins see all, providers see own
  if (query.mine === true || actor.role === 'provider') {
    filters.providerId = actor.id;
  }
  if (actor.role === 'admin' && query.mine !== true && !query.provider_id) {
    delete filters.providerId; // admin sees everything unless filtering own
  }
  const rows = await repo.listPrograms(filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;

  // The answer that is sent back.
  return {
    programs: rows.map(({ total_count, ...p }) => p),
    page: query.page,
    limit: query.limit,
    total,
  };
}
