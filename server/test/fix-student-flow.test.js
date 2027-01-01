/**
 * Regression tests for student discovery, academic records, and renewals fixes:
 * #26, #27, #28, #50, #51, #52, #53, #54, #55, #56, #57, #58, #59, #60, #75, #110.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { gradeCriteriaError } from '../src/lib/grades.js';
import { evaluate } from '../src/modules/discovery/eligibility.js';
import { buildOpenProgramsQuery } from '../src/modules/discovery/repository.js';
import {
  assertEditable,
  validateStatementWords,
  withEligibility,
  wordCount,
} from '../src/modules/discovery/service.js';
import { mapDuplicateTermError, termField } from '../src/modules/records/routes.js';
import { evaluateRenewal, renewalThreshold } from '../src/modules/renewals/rules.js';
import { lockedMessage, normalizeRenewalInstallments, openForNewTerm } from '../src/modules/renewals/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');




const repeatWords = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

/* ── #57: Grades, Eligibility & Renewals dual-scale + 0 = no minimum ──── */




// ============================================================================
// TESTS FOR ELIGIBILITY, STATEMENT, RESULTS AND RENEWALS
// CODE SEGMENT 448 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#57 gradeCriteriaError checks dual-scale renewal thresholds on mixed-level programmes', () => {
  // Mixed-level (no education_levels restriction) with only renewal_min_cgpa
  assert.match(
    gradeCriteriaError({ renewal_min_cgpa: 3.2 }),
    /renewal GPA \(out of 5\)/i,
  );

  // Mixed-level explicit list with only renewal_min_gpa
  assert.match(
    gradeCriteriaError({ renewal_min_gpa: 4.0, education_levels: ['hsc', 'undergraduate'] }),
    /renewal CGPA \(out of 4\)/i,
  );

  // Both set (including 0 = no minimum) → valid
  assert.equal(gradeCriteriaError({ renewal_min_cgpa: 3.2, renewal_min_gpa: 0 }), null);
  assert.equal(gradeCriteriaError({ renewal_min_cgpa: 0, renewal_min_gpa: 4.0, education_levels: ['ssc', 'diploma'] }), null);

  // Single-group renewal thresholds remain valid
  assert.equal(gradeCriteriaError({ renewal_min_cgpa: 3.2, education_levels: ['undergraduate'] }), null);
  assert.equal(gradeCriteriaError({ renewal_min_gpa: 4.2, education_levels: ['hsc'] }), null);
});




test('#57 eligibility treats 0 ("no minimum") as no threshold even when cgpa is null', () => {
  // Both 0 → no grade check at all
  const allZero = evaluate({ min_cgpa: 0, min_gpa: 0 }, [], { cgpa: null, education_level: 'undergraduate' });
  assert.equal(allZero.eligible, true);
  assert.equal(allZero.checks.length, 0);

  // Mixed-level: CGPA ≥ 3.0 for tertiary, GPA 0 (no minimum) for SSC/HSC
  const mixed = { min_cgpa: 3.0, min_gpa: 0 };
  const hscNoRecord = evaluate(mixed, [], { cgpa: null, education_level: 'hsc' });
  assert.equal(hscNoRecord.eligible, true);
  assert.equal(hscNoRecord.checks.length, 0);

  const hscWithGpa = evaluate(mixed, [], { cgpa: 3.8, grade_scale: 5, education_level: 'hsc' });

  // Check the result.
  assert.equal(hscWithGpa.eligible, true);

  // Tertiary student still faces min_cgpa 3.0
  const ugNoRecord = evaluate(mixed, [], { cgpa: null, education_level: 'undergraduate' });
  assert.equal(ugNoRecord.eligible, false);
  assert.equal(ugNoRecord.checks[0].criterion, 'min_cgpa');

  const ugPassing = evaluate(mixed, [], { cgpa: 3.2, grade_scale: 4, education_level: 'undergraduate' });

  // Check the result.
  assert.equal(ugPassing.eligible, true);
});




test('#57 renewals treat 0 ("no minimum") as no threshold and do not hold missing grades', () => {
  // Explicit 0 renewal threshold overrides positive eligibility min_cgpa
  assert.deepEqual(renewalThreshold({ min_cgpa: 3.0, renewal_min_cgpa: 0 }, 4), { threshold: null, source: null });
  assert.deepEqual(renewalThreshold({ min_gpa: 4.5, renewal_min_gpa: 0 }, 5), { threshold: null, source: null });
  assert.deepEqual(renewalThreshold({ min_cgpa: 0 }, 4), { threshold: null, source: null });

  const res = evaluateRenewal({ grade: null, scale: 4, criteria: { min_cgpa: 3.0, renewal_min_cgpa: 0 } });

  // Check the result.
  assert.equal(res.threshold, null);
  assert.equal(res.below, false);
  assert.equal(res.status, 'pending');

  // Positive threshold still holds missing grade
  const held = evaluateRenewal({ grade: null, scale: 4, criteria: { renewal_min_cgpa: 3.0 } });
  assert.equal(held.below, true);
  assert.equal(held.status, 'on_hold');
});

/* ── #50: Post-submit statement word-count & program_status checks ────── */




test('#50 assertEditable enforces program_status === open and deadline timestamp', () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 1000).toISOString();

  // Draft always editable
  assert.doesNotThrow(() => assertEditable({ status: 'draft', program_status: 'closed', deadline: past }));

  // Submitted/under_review on open program before deadline → editable
  assert.doesNotThrow(() => assertEditable({ status: 'submitted', program_status: 'open', deadline: future }));
  assert.doesNotThrow(() => assertEditable({ status: 'under_review', program_status: 'open', deadline: null }));

  // Closed or paused program → 409 PROGRAM_CLOSED
  assert.throws(
    () => assertEditable({ status: 'submitted', program_status: 'closed', deadline: future }),
    (e) => e.code === 'PROGRAM_CLOSED' && e.status === 409,
  );

  assert.throws(
    () => assertEditable({ status: 'under_review', program_status: 'paused', deadline: future }),
    (e) => e.code === 'PROGRAM_CLOSED' && e.status === 409,
  );

  // Past deadline (even 1 second past) → 409 DEADLINE_PASSED
  assert.throws(
    () => assertEditable({ status: 'submitted', program_status: 'open', deadline: past }),
    (e) => e.code === 'DEADLINE_PASSED' && e.status === 409,
  );

  // Decided status → 409 INVALID_STATUS
  assert.throws(
    () => assertEditable({ status: 'shortlisted', program_status: 'open', deadline: future }),
    (e) => e.code === 'INVALID_STATUS' && e.status === 409,
  );
});




test('#50 validateStatementWords enforces 50–500 words', () => {
  assert.equal(wordCount(repeatWords(50)), 50);
  assert.equal(validateStatementWords(repeatWords(50)), 50);
  assert.equal(validateStatementWords(repeatWords(500)), 500);

  assert.throws(
    () => validateStatementWords(repeatWords(49)),
    (e) => e.code === 'STATEMENT_TOO_SHORT' && e.status === 400,
  );

  assert.throws(
    () => validateStatementWords(repeatWords(501)),
    (e) => e.code === 'STATEMENT_TOO_LONG' && e.status === 400,
  );
});

/* ── #52 & #58: openPrograms district + deadline SQL filters ──────────── */




test('#52 & #58 buildOpenProgramsQuery excludes expired programmes and matches multi-district & nationwide', () => {
  const base = buildOpenProgramsQuery(42, {});
  assert.match(base.sql, /p\.status = 'open'/);
  assert.match(base.sql, /\(p\.deadline IS NULL OR p\.deadline > now\(\)\)/);

  const byDistrict = buildOpenProgramsQuery(42, { district: 'Sylhet' });

  // Check the result.
  assert.deepEqual(byDistrict.params, [42, 'Sylhet']);
  assert.match(byDistrict.sql, /p\.location_district/);
  assert.match(byDistrict.sql, /p\.criteria->'districts'/);
  assert.match(byDistrict.sql, /jsonb_array_elements_text/);
  assert.match(byDistrict.sql, /p\.location_district IS NULL/);

  const within = buildOpenProgramsQuery(42, { deadline_within_days: 30 });

  // Check the result.
  assert.deepEqual(within.params, [42, 30]);
  assert.match(within.sql, /p\.deadline IS NOT NULL AND p\.deadline > now\(\) AND p\.deadline <= now\(\)/);
});

/* ── #54: withEligibility expired vs open days_left ───────────────────── */




test('#54 withEligibility marks past-deadline programmes as expired with null days_left', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');

  const expired = withEligibility(
    { id: 1, criteria: {}, required_docs: [], deadline: '2026-06-14T12:00:00Z' },
    {},
    now,
  );

  // Check the result.
  assert.equal(expired.expired, true);
  assert.equal(expired.days_left, null);

  const closingSoon = withEligibility(
    { id: 2, criteria: {}, required_docs: [], deadline: '2026-06-18T12:00:00Z' },
    {},
    now,
  );

  // Check the result.
  assert.equal(closingSoon.expired, false);
  assert.equal(closingSoon.days_left, 3);

  const openNoDeadline = withEligibility(
    { id: 3, criteria: {}, required_docs: [], deadline: null },
    {},
    now,
  );

  // Check the result.
  assert.equal(openNoDeadline.expired, false);
  assert.equal(openNoDeadline.days_left, null);
});

/* ── #59: records PG 23505 mapping & term validation ──────────────────── */




test('#59 mapDuplicateTermError converts Postgres 23505 to 409 DUPLICATE_TERM', () => {
  const dup = mapDuplicateTermError(Object.assign(new Error('duplicate key'), { code: '23505' }), '2026-spring');
  assert.equal(dup.status, 409);
  assert.equal(dup.code, 'DUPLICATE_TERM');
  assert.match(dup.message, /Spring 2026/);

  const other = Object.assign(new Error('other'), { code: '22P02' });

  // Check the result.
  assert.equal(mapDuplicateTermError(other, '2026-spring'), other);

  // Future terms remain rejected by termField
  assert.equal(termField.safeParse('2099-fall').success, false);
  assert.equal(termField.safeParse('2024-spring').success, true);
});

/* ── #60: Post-hold installment normalization ─────────────────────────── */




test('#60 normalizeRenewalInstallments flags next scheduled installment when renewal is on hold', () => {
  const row = {
    id: 10,
    status: 'on_hold',
    has_active_hold: true,
    scholarship_terminated: false,
    installments: [
      { id: 1, seq: 1, status: 'paid', on_hold: false, hold_reason: null },
      { id: 2, seq: 2, status: 'scheduled', on_hold: false, hold_reason: null },
      { id: 3, seq: 3, status: 'scheduled', on_hold: false, hold_reason: null },
    ],
  };

  const out = normalizeRenewalInstallments(row);

  // Check the result.
  assert.equal(out.installments[0].on_hold, false);
  assert.equal(out.installments[1].on_hold, true);
  assert.equal(out.installments[2].on_hold, false);

  // Terminated scholarship is not modified
  const termRow = { ...row, scholarship_terminated: true };
  assert.equal(normalizeRenewalInstallments(termRow).installments[1].on_hold, false);
});

/* ── Structural regression assertions for server & client flows ───────── */




test('#26, #28, #50, #53, #60 server routes/services enforce critical invariants', () => {
  const recordsSrc = fs.readFileSync(path.join(rootDir, 'server/src/modules/records/routes.js'), 'utf8');
  const putBlock = recordsSrc.slice(recordsSrc.indexOf("router.put('/academic/:id'"));

  // Check the result.
  assert.match(putBlock, /openForNewTerm\(/, 'PUT /api/me/academic/:id must invoke openForNewTerm');
  assert.match(putBlock, /mapDuplicateTermError\(/, 'PUT /api/me/academic/:id must map PG 23505 to 409 DUPLICATE_TERM');

  const renewalsSrc = fs.readFileSync(path.join(rootDir, 'server/src/modules/renewals/service.js'), 'utf8');

  // Check the result.
  assert.match(renewalsSrc, /application_status !== 'approved'/, 'decide() must require approved application');
  assert.match(renewalsSrc, /SCHOLARSHIP_TERMINATED/, 'decide() must reject already-terminated scholarships');
  assert.match(renewalsSrc, /status = 'on_hold' AND id <> \$2/, 'decide(renew) must keep holds when another renewal is on_hold');
  assert.match(renewalsSrc, /countWhere\.push\(`a\.program_id = \$\$\{countParams\.length\}`\)/, 'listForProvider counts must scope by program_id');
  assert.match(renewalsSrc, /AND NOT EXISTS \(SELECT 1 FROM renewals r WHERE r\.application_id = a\.id AND r\.status = 'terminated'\)/, 'listMine must exclude terminated scholarships');

  const discoverySrc = fs.readFileSync(path.join(rootDir, 'server/src/modules/discovery/service.js'), 'utf8');

  // Check the result.
  assert.match(discoverySrc, /f\.eligible === 'false'/, 'search() must filter eligible=false');
  assert.match(discoverySrc, /findOwnForUpdate\(client, user\.id, id\)/, 'submit() and saveStatement() must lock application FOR UPDATE');

  const discoveryRepoSrc = fs.readFileSync(path.join(rootDir, 'server/src/modules/discovery/repository.js'), 'utf8');

  // Check the result.
  assert.match(
    discoveryRepoSrc,
    /\(slot_start \+ make_interval\(mins => duration_minutes\)\) AS slot_end/,
    'findOwn() must compute slot_end from slot_start + duration_minutes (interviews has no slot_end column)',
  );

  assert.match(
    recordsSrc,
    /recomputeDropout\(null, \{ student_id: studentId \}\)/,
    'records refreshDerived() must call recomputeDropout(null, { student_id })',
  );
});




test('#27, #51, #53, #54, #55, #56, #58, #59, #75, #110 client fixes present in source', () => {
  const findSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/discovery/FindScholarships.jsx'), 'utf8');
  assert.match(findSrc, /limit: PAGE/, 'FindScholarships must paginate with page accumulation and fixed limit <= 50');
  assert.match(findSrc, /setParam\('search'/, 'FindScholarships search must not toggle off on repeat Enter');

  const wizardSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/discovery/ApplyWizard.jsx'), 'utf8');

  // Check the result.
  assert.match(wizardSrc, /NEEDS_APPROVAL/, 'ApplyWizard must handle 409 NEEDS_APPROVAL gracefully');
  assert.match(wizardSrc, /numChanged\(/, 'ApplyWizard Step 1 must detect null -> 0 changes');
  assert.match(wizardSrc, /if \(!ok\) return;/, 'ApplyWizard Step 3 must not advance when persist fails');
  assert.doesNotMatch(wizardSrc, /hidden text-xs text-danger hover:underline sm:block/, 'Discard draft must be reachable on mobile');

  const appDetailSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/discovery/ApplicationDetail.jsx'), 'utf8');

  // Check the result.
  assert.doesNotMatch(appDetailSrc, /useApi\('\/discovery\/applications', \{ limit: 100 \}\)/, 'ApplicationDetail must not rely on 100-app listing lookup');
  assert.match(appDetailSrc, /\/applications\/\$\{id\}\/installments/, 'ApplicationDetail must fetch real disbursement data when approved');
  assert.match(appDetailSrc, /new Date\(deadline\)\.getTime\(\) <= Date\.now\(\)/, 'ApplicationDetail must check deadline using exact timestamp');

  const bookmarksSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/discovery/Bookmarks.jsx'), 'utf8');

  // Check the result.
  assert.match(bookmarksSrc, /isDraft \? `\/student\/apply\/\$\{p\.id\}`/, 'Draft bookmarks must link to /student/apply/:programId');

  const sharedSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/discovery/shared.jsx'), 'utf8');
  assert.match(sharedSrc, /\[program\.id, program\.bookmarked\]/, 'BookmarkButton must sync state on prop change');

  const renewalsUiSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/renewals/RenewalsQueue.jsx'), 'utf8');

  // Check the result.
  assert.match(renewalsUiSrc, /_none/, 'RenewalsQueue must avoid 0 held installments released toast copy');
});

/* ── One renewal at a time; locked-result messages follow the decision ── */




test('openForNewTerm refuses a newer term while an earlier renewal is undecided', async () => {
  const sqls = [];

  // Pretend database: it gives fixed answers, so no real database is needed.
  const client = {
    query: async (sql) => {
      sqls.push(sql);
      if (sql.includes('academic_term_key(term) >')) return { rows: [] }; // this is the newest term
      if (sql.includes("r.status IN ('pending', 'on_hold')")) return { rows: [{ term: '2026-spring', program_title: 'Merit Fund' }] };
      return { rows: [] };
    },
  };

  // Check the result.
  await assert.rejects(
    () => openForNewTerm(client, { student: { id: 3, name: 'S' }, record: { id: 9, term: '2026-summer', cgpa: 3.5, grade_scale: 4 } }),
    (e) => e.status === 409 && e.code === 'RENEWAL_PENDING' && /Spring 2026/.test(e.message) && /Summer 2026/.test(e.message),
  );

  assert.ok(!sqls.some((q) => q.includes('INSERT INTO renewals')), 'no renewal opened');

  // Back-filling an older term never opens renewals, so it is not blocked.
  const older = { query: async (sql) => (sql.includes('academic_term_key(term) >') ? { rows: [{ 1: 1 }] } : assert.fail('should stop early')) };
  const out = await openForNewTerm(older, { student: { id: 3 }, record: { id: 8, term: '2025-fall' } });
  assert.deepEqual(out.renewals, []);
});




test('lockedMessage describes the renewal outcome instead of always "submitted"', () => {
  const lock = (status) => ({ status, program_title: 'Merit Fund' });
  assert.match(lockedMessage('2026-summer', lock('renewed')), /Summer 2026 result has already been used to renew "Merit Fund"/);
  assert.match(lockedMessage('2026-summer', lock('pending')), /waiting for a renewal decision/);
  assert.match(lockedMessage('2026-summer', lock('on_hold')), /on hold/);
  assert.match(lockedMessage('2026-summer', lock('terminated')), /ended the scholarship/);
});
