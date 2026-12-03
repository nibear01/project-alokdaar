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

/* ── Eligibility (FR-DA-02) ───────────────────────────────────────────── */

const criteria = { min_cgpa: 3.0, max_household_income: 15000, districts: ['Kurigram', 'Rangpur'], education_levels: ['undergraduate'] };
const student = { cgpa: 3.78, monthly_income: 7000, district: 'Kurigram', education_level: 'undergraduate', verified_kinds: ['transcript'] };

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
