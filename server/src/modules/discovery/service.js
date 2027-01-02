/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * TASK 1
 *   "Add a button that removes all my saved scholarships."
 *   line    311
 *   before  discovery/repository.js
 *   after   discovery/routes.js
 *
 * TASK 2
 *   "Let the student write a private note on each saved scholarship."
 *   line    319
 *   before  discovery/repository.js
 *   after   discovery/routes.js
 *
 * TASK 4 (the final task in my notes)
 *   "Let a student pin a saved scholarship. Pinned scholarships must show a 'Pinned'
 *   label and come first in the list. Clicking the button again removes the pin. It
 *   must still be pinned after a refresh."
 *   line    300
 *   before  discovery/repository.js
 *   after   discovery/routes.js
 *
 * DRILL 5
 *   "A student can bookmark a scholarship even after its deadline has passed. Stop
 *   that and show an error. They must still be able to remove an old bookmark."
 *   line    281
 *   before  nothing, start here
 *   after   nothing, this is the last file
 *
 * DRILL 13
 *   "On the Find scholarships page, show the student how many scholarships they have
 *   saved. The number must come from a new API."
 *   line    344
 *   before  discovery/repository.js
 *   after   discovery/routes.js
 *
 * If I add lines, these numbers move. Then search for the name, like:  TASK 1 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * user       the logged-in student. user.id = their id
 * programId  the scholarship's id, from the address
 * on         true = save the bookmark, false = remove it
 * f          the search filters (f.page, f.limit ...)
 * program    the scholarship: program.deadline, program.status
 * snapshot   the student's facts: cgpa, monthly_income, district ...
 * elig       the eligibility result: elig.eligible, elig.checks, elig.missing_docs
 * app        the application: app.status, app.deadline, app.statement
 * id         the application's id
 * statement  the text the student wrote
 * client     the database connection of one transaction
 * repo       the functions in repository.js, where the SQL is
 */

import { getClient } from '../../config/db.js';
import { notify } from '../../lib/notify.js';
import { generateSummaryInBackground } from '../assistant/service.js';
import { refreshRanking } from '../ranking/service.js';
import { evaluate } from './eligibility.js';
import * as repo from './repository.js';










// ============================================================================
// HELPER: ERROR WITH A CODE
// ============================================================================
// Builds an error with an HTTP status and a code. The central error handler turns it into the
// JSON reply, and the client uses the code to choose which message to show.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}










// ============================================================================
// PERSONAL STATEMENT RULES
// CODE SEGMENT 10 - another text field with a word limit: change the two numbers and reuse wordCount().
// ============================================================================
export const MIN_STATEMENT_WORDS = 50;
export const MAX_STATEMENT_WORDS = 500;










// Splits on any spaces/new lines and drops empty pieces, so double spaces are not counted as words.
export const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;










// Throws if the statement is too short or too long. Used on submit, and on edits made after submitting.
// The same limits are in ApplyWizard.jsx, but that check is only for the user. This one is the real guard.
export function validateStatementWords(statement) {
  const words = wordCount(statement);



  // Checks. The function stops here with an error if one fails: STATEMENT_TOO_SHORT, STATEMENT_TOO_LONG.
  if (words < MIN_STATEMENT_WORDS) {
    throw err(`Personal statement must be at least ${MIN_STATEMENT_WORDS} words`, 'STATEMENT_TOO_SHORT', 400, { words });
  }
  if (words > MAX_STATEMENT_WORDS) {
    throw err(`Personal statement must be at most ${MAX_STATEMENT_WORDS} words`, 'STATEMENT_TOO_LONG', 400, { words });
  }
  return words;
}










// ============================================================================
// SEARCH AND PROGRAMME DETAILS
// ============================================================================
// Adds three things to a programme row: the eligibility result, expired, and days_left.
// Used everywhere a programme is shown to a student, so every page agrees with the others.
export function withEligibility(program, snapshot, now = Date.now()) {
  const result = evaluate(program.criteria, program.required_docs, snapshot);
  const deadlineMs = program.deadline ? new Date(program.deadline).getTime() : null;
  const expired = deadlineMs != null && deadlineMs <= now;



  // The answer that is sent back.
  return {
    ...program,
    eligibility: result,
    expired,
    days_left: deadlineMs == null || expired
      ? null
      // 864e5 = 86,400,000 = the number of milliseconds in one day. ceil: 1.2 days left is shown as 2.
      : Math.ceil((deadlineMs - now) / 864e5),
  };
}










/** Find scholarships (FR-DA-01/02): filters + per-card eligibility badge. */
export async function search(user, f) {
  // Promise.all runs the three queries at the same time instead of one after another.
  const [snapshot, programs, providers] = await Promise.all([
    repo.studentSnapshot(user.id),
    repo.openPrograms(user.id, f),
    repo.openProviders(),
  ]);



  // Eligibility is calculated here in JS and not in SQL, so we get the rows first and then filter them.
  // That is also why the page is cut with slice() below and not with LIMIT/OFFSET in the query.
  let items = programs.map((p) => withEligibility(p, snapshot));



  // Counted before the eligible filter, so "matches your profile" shows the same number either way.
  const matching = items.filter((p) => p.eligibility.eligible).length;
  if (f.eligible === 'true') items = items.filter((p) => p.eligibility.eligible);
  else if (f.eligible === 'false') items = items.filter((p) => !p.eligibility.eligible);



  const total = items.length;
  const start = (f.page - 1) * f.limit;



  // The answer that is sent back.
  return {
    items: items.slice(start, start + f.limit),
    page: f.page,
    limit: f.limit,
    total,
    matching_profile: matching,
    providers, // for the provider filter (FR-DA-01)
  };
}










/** Programme detail (FR-DA-05): checklist ✓/✗ + vault doc status + apply gate. */
export async function detail(user, programId) {
  const [snapshot, program] = await Promise.all([
    repo.studentSnapshot(user.id),
    repo.programForStudent(user.id, programId),
  ]);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!program) throw err('Programme not found', 'NOT_FOUND', 404);
  const p = withEligibility(program, snapshot);



  return {
    program: p,
    // All four must be true to show the Apply button. The server checks them again in createDraft.
    can_apply:
      p.status === 'open' &&
      p.eligibility.eligible &&
      !p.application_id &&
      (!p.deadline || new Date(p.deadline) > new Date()),
  };
}










// ============================================================================
// BOOKMARKS
// ============================================================================
// One function for both save and remove: on = true adds, on = false removes.
export async function bookmark(user, programId, on) {
  const program = await repo.programForStudent(user.id, programId);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!program) throw err('Programme not found', 'NOT_FOUND', 404);



  // DRILL 5: a student cannot bookmark a programme after its deadline, but can still remove one.
  // Uncomment the 3 code lines at the end.
  // ME: this is how we use add the feature of deadline restriction on application,
  // i.e. block students from bookmarking those programs whose deadline have passed
  // and for this error to throw 3conditions must be met
  // first of all the on==true, 2nd program must have a deadline i.e. program.deadline can not be Null
  // and finally the brogram deadline must be at this moment or have passed
  // if (on && program.deadline && new Date(program.deadline) <= new Date()) {
  //   throw err('The deadline has passed', 'DEADLINE_PASSED', 409);
  // }



  if (on) await repo.addBookmark(user.id, programId);
  else await repo.removeBookmark(user.id, programId);
  return { program_id: programId, bookmarked: on };
}


// TASK 4 (4 of 8): uncomment the lines below.
// export async function bookmarkPin(user, programId, pinned) {
//   const changed = await repo.saveBookmarkPin(user.id, programId, pinned);
//   if (!changed) throw err('Save this scholarship first', 'NOT_SAVED', 404);
//   return { program_id: programId, pinned };
// }





// TASK 1 (2 of 5): uncomment the lines below.
// export async function clearBookmarks(user)
// {
//   return { removed: await repo.removeAllBookmarks(user.id)};
// }



// TASK 2 (4 of 7): uncomment the lines below.
// export async function bookmarkNote(user, programId, note) {
//   const changed = await repo.saveBookmarkNote(user.id, programId, note || null);
//   if (!changed) throw err('Save this scholarship first', 'NOT_SAVED', 404);
//   return { program_id: programId, note };
// }









export async function bookmarks(user) {
  const snapshot = await repo.studentSnapshot(user.id);
  const rows = await repo.listBookmarks(user.id);
  return { items: rows.map((p) => withEligibility(p, snapshot)) };
}





// DRILL 13 (2 of 5): the answer that is sent to the page. Uncomment the 3 lines below.
// export async function bookmarkCount(user) {
//   return { total: await repo.countBookmarks(user.id) };
// }










// ============================================================================
// APPLICATION DRAFT: CREATE, EDIT
// CODE SEGMENT 11 - creating a record with checks and history: BEGIN, check rules, insert, insertEvent, COMMIT,
//          and ROLLBACK in catch.
// ============================================================================
/** Step 0: start the wizard — drafts allowed only for eligible students (RULES §2). */
export async function createDraft(user, { program_id }) {
  // Uses detail() again so the rule for "can this student apply" is written in one place only.
  const { can_apply, program } = await detail(user, program_id);



  if (program.application_id) {
    throw err('You already have an application for this programme', 'APPLICATION_EXISTS', 409, {
      application_id: program.application_id,
      status: program.application_status,
    });
  }



  // Checks. The function stops here with an error if one fails: NOT_ELIGIBLE.
  if (!can_apply) {
    throw err('You are not eligible for this programme', 'NOT_ELIGIBLE', 403, {
      checks: program.eligibility.checks.filter((c) => !c.pass),
      program_status: program.status,
    });
  }



  // BEGIN ... COMMIT is a transaction: the draft and its timeline event are saved together or not at all.
  const client = await getClient();



  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const draft = await repo.insertDraft(client, { programId: program_id, studentId: user.id });



    await repo.insertEvent(client, {
      applicationId: draft.id,
      from: null,
      to: 'draft',
      actorId: user.id,
      actorRole: 'student',
      note: 'wizard_started',
    });



    // Everything worked: save it.
    await client.query('COMMIT');
    return draft;
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');



    // 23505 is the PostgreSQL code for "unique constraint broken". It happens if the student double-clicks
    // Apply and both requests pass the check above. The database stops the second one.
    if (e.code === '23505') {
      throw err('You already have an application for this programme', 'APPLICATION_EXISTS', 409);
    }
    throw e;
  // finally runs in both cases. Without release() the connection is never given back and the pool runs out.
  } finally {
    client.release();
  }
}










// Decides if the statement can still be changed. It returns nothing when it is allowed and throws when not.
// draft: always. submitted / under_review: only while the programme is open and before the deadline.
export function assertEditable(app, now = Date.now()) {
  if (app.status === 'draft') return;
  const editable = ['submitted', 'under_review'].includes(app.status);



  // Checks. The function stops here with an error if one fails: INVALID_STATUS, PROGRAM_CLOSED, DEADLINE_PASSED.
  if (!editable) {
    throw err(`Cannot edit a ${app.status} application`, 'INVALID_STATUS', 409);
  }
  if (app.program_status && app.program_status !== 'open') {
    throw err('Programme is no longer open', 'PROGRAM_CLOSED', 409);
  }
  const beforeDeadline = !app.deadline || new Date(app.deadline).getTime() > now;
  if (!beforeDeadline) {
    throw err('Editing is locked after the deadline', 'DEADLINE_PASSED', 409);
  }
}










/** Step 3 autosave + post-submit edits before the deadline (FR-DA-04/05). */
export async function saveStatement(user, id, { statement }) {
  const client = await getClient();



  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');



    // "ForUpdate" locks the row, so the status cannot change between our check and our save.
    const app = await repo.findOwnForUpdate(client, user.id, id);
    if (!app) throw err('Application not found', 'NOT_FOUND', 404);
    assertEditable(app);



    // A draft may have any length. An already submitted statement must still follow the word limits.
    if (app.status !== 'draft') {
      validateStatementWords(statement);
    }
    const saved = await repo.saveStatement(id, statement, client);



    if (app.status !== 'draft') {
      await repo.insertEvent(client, {
        applicationId: id,
        from: app.status,
        to: app.status,
        actorId: user.id,
        actorRole: 'student',
        note: 'statement_edited_before_deadline',
      });
    }



    // Everything worked: save it.
    await client.query('COMMIT');



    // Statement edited on a submitted application: regenerate the AI summary & originality flag.
    if (app.status !== 'draft' && saved.summary_cleared) generateSummaryInBackground(id);



    // Takes summary_cleared out of the object, because it is only for us and not for the client.
    const { summary_cleared, ...out } = saved;
    return { ...out, words: wordCount(out.statement), autosaved_at: new Date().toISOString() };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}










// ============================================================================
// SUBMIT AN APPLICATION
// CODE SEGMENT 12 - a status change that needs strict checks: lock the row first, check every rule, then update.
// ============================================================================
/** Step 4: review & submit (FR-DA-04) — re-checks everything server-side inside a locked tx. */
// The most important function of this feature. The wizard already checked everything, but time may have
// passed (deadline over, new result added, document removed), so nothing from the client is trusted.
export async function submit(user, id) {
  const client = await getClient();
  let app;
  let submitted;



  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    app = await repo.findOwnForUpdate(client, user.id, id);
    if (!app) throw err('Application not found', 'NOT_FOUND', 404);



    // Checks. The function stops here with an error if one fails: INVALID_STATUS, PROGRAM_CLOSED, DEADLINE_PASSED,
    // NOT_ELIGIBLE, DOCUMENTS_MISSING.
    if (app.status !== 'draft') throw err(`Application is already ${app.status}`, 'INVALID_STATUS', 409);
    if (app.program_status !== 'open') throw err('Programme is no longer open', 'PROGRAM_CLOSED', 409);
    if (app.deadline && new Date(app.deadline).getTime() <= Date.now()) {
      throw err('The deadline has passed', 'DEADLINE_PASSED', 409);
    }



    const words = validateStatementWords(app.statement);



    // The client is passed in so that this read is part of the same transaction.
    const snapshot = await repo.studentSnapshot(user.id, client);
    const elig = evaluate(app.criteria, app.required_docs, snapshot);



    if (!elig.eligible) {
      throw err('You no longer meet the eligibility criteria', 'NOT_ELIGIBLE', 409, {
        checks: elig.checks.filter((c) => !c.pass),
      });
    }



    if (elig.missing_docs.length) {
      throw err('Required documents are missing from your vault', 'DOCUMENTS_MISSING', 409, {
        missing: elig.missing_docs,
      });
    }



    // Returns null if the row is no longer a draft, so one application cannot be submitted twice.
    submitted = await repo.submit(client, id);
    if (!submitted) throw err('Already submitted', 'INVALID_STATUS', 409);



    await repo.insertEvent(client, {
      applicationId: id,
      from: 'draft',
      to: 'submitted',
      actorId: user.id,
      actorRole: 'student',
      note: `submitted: ${words} words, docs complete`,
    });



    // Two notifications: one tells the student it was sent, the other tells the provider it arrived.
    await notify(client, {
      userId: user.id,
      applicationId: id,
      kind: `application_submitted:${id}`,
      title: 'Application sent',
      body: `Your application for ${app.program_title} was submitted. Track it in My Applications (ID APP-${id}).`,
    });



    // Tell the user with a notification.
    await notify(client, {
      userId: app.provider_id,
      applicationId: id,
      kind: `application_received:${id}`,
      title: `New application — ${app.program_title}`,
      body: `A new application arrived and is ready for review.`,
    });



    // Everything worked: save it.
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }



  // Score + rank the new applicant right away so the provider's queue shows it in place
  // with its breakdown (FR-RS-02) — not only after the next weights save.
  await refreshRanking({ programIds: [app.program_id], studentIds: [user.id] });
  generateSummaryInBackground(id); // FR-AI-04: reviewer panel ready before the provider opens it
  return submitted;
}










// ============================================================================
// STUDENT'S OWN APPLICATIONS: LIST, OPEN, DISCARD
// CODE SEGMENT 13 - a "my items" list: always pass user.id, so nobody can read another person's rows.
// ============================================================================
/** My Applications list with status tabs + interview block (FR-DA-06). */
export async function listMine(user, filters) {
  const rows = await repo.listOwn(user.id, filters);



  // total_count is on every row (count(*) OVER() in the query), so reading the first row is enough.
  const total = rows.length ? Number(rows[0].total_count) : 0;



  return {
    // Removes total_count from each item and keeps the rest as "a".
    items: rows.map(({ total_count, ...a }) => a),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}










/** Own application detail: timeline, interview, edit/withdraw affordances. */
export async function getMine(user, id) {
  const app = await repo.findOwn(user.id, id);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!app) throw err('Application not found', 'NOT_FOUND', 404);
  const beforeDeadline = !app.deadline || new Date(app.deadline).getTime() > Date.now();
  const snapshot = await repo.studentSnapshot(user.id);



  return {
    application: app,
    events: await repo.eventsFor(id),
    eligibility: evaluate(app.criteria, app.required_docs, snapshot),
    // These two only tell the page which buttons to show. The real checks run again when a button is used.
    can_edit: app.status === 'draft' ||
      (['submitted', 'under_review'].includes(app.status) && app.program_status === 'open' && beforeDeadline),
    can_withdraw: !['draft', 'rejected', 'withdrawn'].includes(app.status) &&
      (beforeDeadline || app.status === 'approved' || app.status === 'waitlisted'),
    statement_words: wordCount(app.statement),
  };
}










/** Abandon the wizard — drafts are deleted, not "withdrawn". */
export async function discardDraft(user, id) {
  const deleted = await repo.deleteDraft(user.id, id);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!deleted) throw err('No draft of yours with that id', 'NOT_FOUND', 404);
  return { deleted: true, id };
}
