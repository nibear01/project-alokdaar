/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Unit tests for the critical pure logic named in RULES.md §3
 *          (eligibility calc, score weights Σ=100, ledger verify) plus dropout
 *          scoring and the API error mapping. No DB or network needed.
 * RUN: npm test (root) or `npm test -w server` — uses Node's built-in test runner.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/modules/discovery/eligibility.js';
import { computeScore, resolveScoringConfig } from '../src/modules/ranking/scoring.js';
import { weightsSchema } from '../src/modules/ranking/schemas.js';
import { scoreStudent } from '../src/modules/dropout/scoring.js';
import { GENESIS, entryHash, verifyChain } from '../src/lib/ledger.js';
import { errorHandler } from '../src/middleware/error.js';
import { gradeCriteriaError, scaleForLevel } from '../src/lib/grades.js';

/* ── Eligibility (FR-DA-02) ───────────────────────────────────────────── */






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const criteria = { min_cgpa: 3.0, max_household_income: 15000, districts: ['Kurigram', 'Rangpur'], education_levels: ['undergraduate'] };
const student = { cgpa: 3.78, monthly_income: 7000, district: 'Kurigram', education_level: 'undergraduate', verified_kinds: ['transcript'] };




// ============================================================================
// TESTS FOR ELIGIBILITY, GRADE SCALES, RANKING AND DROPOUT SCORES
// CODE SEGMENT 438 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('eligibility: passes every rule and reports missing documents separately', () => {
  const r = evaluate(criteria, ['transcript', 'income_certificate'], student);
  assert.equal(r.eligible, true);
  assert.equal(r.checks.length, 4);
  assert.deepEqual(r.missing_docs, ['income_certificate']);
});




test('eligibility: names the exact failed rule', () => {
  const r = evaluate(criteria, [], { ...student, cgpa: 3.2, district: 'Sylhet' });
  assert.equal(r.eligible, false);
  const failed = r.checks.filter((c) => !c.pass).map((c) => c.criterion);
  assert.deepEqual(failed.sort(), ['districts']); // 3.2 ≥ 3.0 still passes
  assert.match(r.checks.find((c) => c.criterion === 'districts').reason, /Sylhet/);
});




test('eligibility: missing student data fails with guidance instead of passing silently', () => {
  const r = evaluate({ min_cgpa: 3 }, [], {});
  assert.equal(r.eligible, false);
  assert.match(r.checks[0].reason, /academic record/i);
});




test('eligibility: district match is case-insensitive', () => {
  assert.equal(evaluate({ districts: ['Kurigram'] }, [], { district: 'kurigram' }).eligible, true);
});

/* ── GPA (out of 5, SSC/HSC) vs CGPA (out of 4, diploma/university) ─── */




test('grade scale follows the education level (SSC/HSC = 5, others and unknown = 4)', () => {
  assert.equal(scaleForLevel('hsc'), 5);
  assert.equal(scaleForLevel('SSC'), 5);
  assert.equal(scaleForLevel('undergraduate'), 4);
  assert.equal(scaleForLevel(null), 4); // stricter cap until a level is set
});




test('programme thresholds must match the levels it admits', () => {
  assert.equal(gradeCriteriaError({ min_cgpa: 3, education_levels: ['undergraduate'] }), null);
  assert.equal(gradeCriteriaError({ min_gpa: 4.5, education_levels: ['hsc'] }), null);
  assert.equal(gradeCriteriaError({ min_cgpa: 3, min_gpa: 4, education_levels: [] }), null);
  assert.match(gradeCriteriaError({ min_cgpa: 3, education_levels: ['hsc'] }), /only for SSC\/HSC/);
  assert.match(gradeCriteriaError({ min_gpa: 4, education_levels: ['diploma'] }), /only for diploma\/university/);

  // admits both groups (no level restriction) → one threshold alone is a loophole
  assert.match(gradeCriteriaError({ min_cgpa: 3 }), /set their minimum GPA/);
  assert.match(gradeCriteriaError({ min_gpa: 4, education_levels: ['hsc', 'undergraduate'] }), /set their minimum CGPA/);
});




test('an HSC student is checked against the minimum GPA (out of 5)', () => {
  const c = { min_cgpa: 3.0, min_gpa: 4.5 };
  assert.equal(evaluate(c, [], { cgpa: 4.8, grade_scale: 5, education_level: 'hsc' }).eligible, true);
  const low = evaluate(c, [], { cgpa: 4.2, grade_scale: 5, education_level: 'hsc' });
  assert.equal(low.eligible, false);
  assert.equal(low.checks[0].criterion, 'min_gpa');
  assert.match(low.checks[0].reason, /GPA 4.2 < 4.5/);
});




test('a GPA out of 5 can never satisfy a CGPA-only rule (no scale conversion)', () => {
  const r = evaluate({ min_cgpa: 3.5, education_levels: ['undergraduate'] }, [], { cgpa: 4.8, grade_scale: 5, education_level: 'undergraduate' });
  assert.equal(r.eligible, false);
  assert.equal(r.checks[0].criterion, 'grade_scale');
  assert.match(r.checks[0].reason, /Needs a CGPA \(out of 4\); your latest result is a GPA \(out of 5\)/);
});




test('ranking merit uses each record\'s own scale (no >100% from a 5-point GPA)', () => {
  const w = { merit: 100, need: 0, attendance: 0 };
  assert.equal(computeScore({ cgpa: 4.8, grade_scale: 5 }, w, {}).breakdown.merit.normalized, 96);
  assert.equal(computeScore({ cgpa: 3.6, grade_scale: 4 }, w, {}).breakdown.merit.normalized, 90);
  assert.equal(computeScore({ cgpa: 4.8 }, w, {}).breakdown.merit.normalized, 100); // legacy scale-4 value is capped
});




test('dropout measures GPAs on the 4-point basis', () => {
  // raw 5.0 → 4.85 is a 0.15 drop (would be flagged), but on the 4-point basis it is only 0.12
  const steady = scoreStudent([{ term: 'a', cgpa: 5.0, grade_scale: 5 }, { term: 'b', cgpa: 4.85, grade_scale: 5 }], null);
  assert.equal(steady.factors.some((f) => f.factor === 'cgpa_drop'), false);
  const drop = scoreStudent([{ term: 'a', cgpa: 5.0, grade_scale: 5 }, { term: 'b', cgpa: 4.5, grade_scale: 5 }], null);
  assert.equal(drop.factors.find((f) => f.factor === 'cgpa_drop')?.value, '5/5 → 4.5/5');
});

/* ── Ranking weights + score (FR-RS-02) ───────────────────────────────── */




test('weights must sum to exactly 100', () => {
  assert.equal(weightsSchema.safeParse({ merit: 40, need: 40, attendance: 20 }).success, true);
  assert.equal(weightsSchema.safeParse({ merit: 40, need: 45, attendance: 23 }).success, false);
  assert.equal(weightsSchema.safeParse({ merit: 30, need: 30, attendance: 30 }).success, false);
});




test('score = weighted normalised parts, with a stored breakdown', () => {
  const { score, breakdown } = computeScore(
    { cgpa: 3.8, attendance_pct: 92, household: { family_size: 4, monthly_income: 12000 } },
    { merit: 50, need: 30, attendance: 20 },
    { need_reference_income: 10000 },
  );

  // merit 95 · need 1 − 3000/10000 = 70 · attendance 92
  assert.equal(breakdown.merit.normalized, 95);
  assert.equal(breakdown.need.normalized, 70);
  assert.equal(score, (50 * 95 + 30 * 70 + 20 * 92) / 100);
});




test('need score uses income per member, earning members and family size', () => {
  const cfg = resolveScoringConfig({});
  const w = { merit: 0, need: 100, attendance: 0 };

  // 5 people, 1 earner, ৳7,000: income part 86, dependency part 80 → 0.7·86 + 0.3·80 = 84.2
  const one = computeScore({ household: { family_size: 5, earners: 1, monthly_income: 7000 } }, w, cfg).breakdown.need;
  assert.equal(one.income_component, 86);
  assert.equal(one.dependency_component, 80);
  assert.equal(one.members_per_earner, 5);
  assert.equal(one.normalized, 84.2);

  // same family and income but 2 earners → less dependency → lower need
  const two = computeScore({ household: { family_size: 5, earners: 2, monthly_income: 7000 } }, w, cfg).breakdown.need;
  assert.equal(two.dependency_component, 30);
  assert.ok(two.normalized < one.normalized);

  // nobody earning → dependency part is maximal
  const none = computeScore({ household: { family_size: 3, earners: 0, monthly_income: 0 } }, w, cfg).breakdown.need;
  assert.equal(none.dependency_component, 100);
  assert.equal(none.normalized, 100);
});




test('need score falls back to income per member when earners are unknown', () => {
  const r = computeScore({ household: { family_size: 4, monthly_income: 12000 } }, { merit: 0, need: 100, attendance: 0 }, {});
  assert.equal(r.breakdown.need.dependency_component, null);
  assert.equal(r.breakdown.need.normalized, 70); // 1 − 3000/10000
});




test('scoring config ignores junk and falls back to defaults', () => {
  const cfg = resolveScoringConfig({ max_cgpa: -1, attendance_max: 'x' });
  assert.equal(cfg.max_cgpa, 4);
  assert.equal(cfg.attendance_max, 100);
});

/* ── Hash-chained ledger (FR-M3-01) ───────────────────────────────────── */




function chain(payloads) {
  let prev = GENESIS;

  return payloads.map((payload, i) => {
    const hash = entryHash(prev, payload);
    const row = { id: i + 1, prev_hash: prev, hash, payload };
    prev = hash;
    return row;
  });
}




const pay = (amount, ref) => ({ entry_type: 'payment', application_id: 1, program_id: 1, amount, method: 'bkash', ref });




test('ledger: an untouched chain verifies', () => {
  assert.deepEqual(verifyChain(chain([pay(3000, 'a'), pay(3000, 'b'), pay(3000, 'c')])), { ok: true, entries: 3 });
});




test('ledger: editing a stored amount is detected at that entry', () => {
  const rows = chain([pay(3000, 'a'), pay(3000, 'b'), pay(3000, 'c')]);
  rows[1].payload = { ...rows[1].payload, amount: 30000 };
  const r = verifyChain(rows);
  assert.equal(r.ok, false);
  assert.equal(r.broken_at, 2);
});




test('ledger: removing a row breaks the chain', () => {
  const rows = chain([pay(3000, 'a'), pay(3000, 'b'), pay(3000, 'c')]);
  const r = verifyChain([rows[0], rows[2]]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'prev_hash mismatch');
});

/* ── Dropout risk (FR-M3-05) ──────────────────────────────────────────── */




test('dropout: CGPA drop + low attendance + low income per member → high risk', () => {
  const r = scoreStudent(
    [{ term: 't1', cgpa: 3.4, attendance_pct: 90 }, { term: 't2', cgpa: 2.9, attendance_pct: 70 }],
    { monthly_income: 6000, family_size: 6 },
  );

  assert.equal(r.level, 'high'); // 35 + 25 + 25 = 85
});




test('dropout: a steady student is low risk', () => {
  const r = scoreStudent([{ term: 't1', cgpa: 3.6, attendance_pct: 95 }, { term: 't2', cgpa: 3.7, attendance_pct: 96 }], { monthly_income: 30000, family_size: 4 });
  assert.equal(r.level, 'low');
});

/* ── API error mapping ────────────────────────────────────────────────── */




function run(err) {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  const original = console.error;
  console.error = () => {};
  try { errorHandler(err, {}, res, () => {}); } finally { console.error = original; }
  return res;
}




test('a non-numeric id (Postgres 22P02) becomes a 400, not a 500', () => {
  const res = run(Object.assign(new Error('invalid input syntax for type bigint: "NaN"'), { code: '22P02' }));
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_INPUT');
});




test('unexpected errors never leak driver codes', () => {
  const res = run(Object.assign(new Error('boom'), { code: '42P01' }));
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.code, 'INTERNAL');
  assert.equal(res.body.error, 'Internal server error');
});




test('domain errors keep their status and code', () => {
  const res = run(Object.assign(new Error('Not your program'), { status: 403, code: 'FORBIDDEN' }));
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'FORBIDDEN');
});

/* ── Renewal hold (FR-M1-03) ──────────────────────────────────────────── */
import { decisionError, evaluateRenewal, renewalThreshold } from '../src/modules/renewals/rules.js';




test('renewal threshold: explicit renewal minimum wins, else the eligibility minimum, per scale', () => {
  assert.deepEqual(renewalThreshold({ min_cgpa: 3.0, renewal_min_cgpa: 3.2 }, 4), { threshold: 3.2, source: 'renewal_min_cgpa' });
  assert.deepEqual(renewalThreshold({ min_cgpa: 3.0 }, 4), { threshold: 3.0, source: 'min_cgpa' });
  assert.deepEqual(renewalThreshold({ min_cgpa: 3.0, min_gpa: 4.5 }, 5), { threshold: 4.5, source: 'min_gpa' });

  // a GPA (out of 5) is never compared with a CGPA minimum
  assert.equal(renewalThreshold({ min_cgpa: 3.0 }, 5).threshold, null);
  assert.equal(renewalThreshold({}, 4).threshold, null);
});




test('renewal evaluation: below threshold → on_hold, at/above → pending, missing grade → on_hold', () => {
  const criteria = { renewal_min_cgpa: 3.0 };
  assert.equal(evaluateRenewal({ grade: 2.95, scale: 4, criteria }).status, 'on_hold');
  assert.equal(evaluateRenewal({ grade: 3.0, scale: 4, criteria }).status, 'pending');
  assert.equal(evaluateRenewal({ grade: 3.6, scale: 4, criteria }).below, false);
  assert.equal(evaluateRenewal({ grade: null, scale: 4, criteria }).status, 'on_hold');
  assert.equal(evaluateRenewal({ grade: 1.0, scale: 4, criteria: {} }).status, 'pending'); // no threshold set
});




test('renewal decisions: reasons required for terminate, hold, and renewing a below-threshold result', () => {
  assert.match(decisionError({ status: 'on_hold', below_threshold: true }, 'renew', ''), /below the renewal threshold/);
  assert.equal(decisionError({ status: 'on_hold', below_threshold: true }, 'renew', 'Medical leave, documented'), null);
  assert.equal(decisionError({ status: 'pending', below_threshold: false }, 'renew'), null);
  assert.match(decisionError({ status: 'pending' }, 'terminate', 'no'), /reason/);
  assert.match(decisionError({ status: 'terminated' }, 'renew', 'anything here'), /Cannot renew/);
  assert.match(decisionError({ status: 'on_hold' }, 'hold', 'already held'), /Cannot hold/);
});
