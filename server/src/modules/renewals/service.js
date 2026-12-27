/**
 * OWNER: Rafi Uddin Auntik (22201075) — FR-M1-03 scholarship renewal
 *
 * Flow: a student with an approved (active) scholarship adds a new semester result
 * (POST /api/me/academic) → one renewal per active scholarship is opened inside the
 * same transaction and the result is locked. If the grade is below the programme's
 * renewal threshold, the renewal starts 'on_hold' and the next unpaid installment is
 * held; disbursing any installment of that scholarship is refused until the provider
 * decides. Only the programme's own provider (NGO) can renew / hold / terminate —
 * admins and other providers get 403.
 */
import { getClient, query } from '../../config/db.js';
import { gradeName } from '../../lib/grades.js';
import { notifyAfterCommit } from '../../lib/notify.js';
import { decisionError, evaluateRenewal } from './rules.js';

function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

const fmt = (grade, scale) => (grade == null ? 'no grade' : `${gradeName(scale)} ${Number(grade).toFixed(2)}/${scale}`);

/** Is this academic record part of a renewal (and therefore locked)? */
export async function recordLock(client, recordId) {
  const { rows } = await client.query(
    `SELECT r.id, r.status, p.title AS program_title
     FROM renewals r JOIN applications a ON a.id = r.application_id JOIN programs p ON p.id = a.program_id
     WHERE r.academic_record_id = $1 LIMIT 1`,
    [recordId],
  );
  return rows[0] || null;
}

/**
 * Called by the records route inside its transaction when a NEW term is added.
 * Opens renewals for every active scholarship when this term is the student's latest.
 * Returns the notifications to send once the transaction commits.
 */
export async function openForNewTerm(client, { student, record }) {
  // only the newest semester renews a scholarship (back-filling an old term does not)
  const { rows: newer } = await client.query(
    `SELECT 1 FROM academic_records WHERE student_id = $1 AND id <> $2 AND academic_term_key(term) > academic_term_key($3) LIMIT 1`,
    [student.id, record.id, record.term],
  );
  if (newer.length) return { renewals: [], notices: [] };

  const { rows: active } = await client.query(
    `SELECT a.id AS application_id, a.program_id, p.title AS program_title, p.provider_id, p.criteria
     FROM applications a JOIN programs p ON p.id = a.program_id
     WHERE a.student_id = $1 AND a.status = 'approved'
       AND NOT EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated')
       AND NOT EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.term = $2)`,
    [student.id, record.term],
  );

  const renewals = [];
  const notices = [];
  for (const app of active) {
    const scale = Number(record.grade_scale) || 4;
    const outcome = evaluateRenewal({ grade: record.cgpa, scale, criteria: app.criteria || {} });
    const { rows } = await client.query(
      `INSERT INTO renewals (application_id, academic_record_id, term, grade, grade_scale, threshold, below_threshold, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [app.application_id, record.id, record.term, record.cgpa, scale, outcome.threshold, outcome.below, outcome.status],
    );
    const renewal = rows[0];
    renewals.push(renewal);
    const result = fmt(record.cgpa, scale);

    if (outcome.below) {
      const held = await holdNextInstallment(client, app.application_id, renewal.id,
        `Renewal ${record.term}: ${result} is below the minimum ${Number(outcome.threshold).toFixed(2)}`);
      const what = held ? `Installment #${held.seq} (৳${Number(held.amount)}) is on hold` : 'Payments are on hold';
      notices.push({
        userId: app.provider_id, applicationId: app.application_id, kind: `renewal_hold:${renewal.id}`,
        title: `Renewal on hold — ${student.name} (${app.program_title})`,
        body: `${student.name}'s ${record.term} result is ${result}, below the renewal minimum of ${Number(outcome.threshold).toFixed(2)}. ${what} until you renew or end the scholarship.`,
      });
      notices.push({
        userId: student.id, applicationId: app.application_id, kind: `renewal_hold_student:${renewal.id}`,
        title: `Scholarship payment on hold — ${app.program_title}`,
        body: `Your ${record.term} result (${result}) is below the renewal minimum of ${Number(outcome.threshold).toFixed(2)}, so your next installment is on hold. The provider will review it and may contact you.`,
      });
    } else {
      notices.push({
        userId: app.provider_id, applicationId: app.application_id, kind: `renewal_submitted:${renewal.id}`,
        title: `Renewal to review — ${student.name} (${app.program_title})`,
        body: `${student.name} uploaded the ${record.term} result: ${result}${outcome.threshold != null ? ` (minimum ${Number(outcome.threshold).toFixed(2)})` : ''}. Review and renew the scholarship.`,
      });
    }
  }
  return { renewals, notices };
}

/** Hold the next unpaid installment of an application. Returns the held row (or null if none). */
async function holdNextInstallment(client, applicationId, renewalId, reason) {
  const { rows } = await client.query(
    `UPDATE installments SET on_hold = TRUE, hold_reason = $3, held_at = now(), hold_renewal_id = $2, updated_at = now()
     WHERE id = (SELECT id FROM installments WHERE application_id = $1 AND status = 'scheduled'
                 ORDER BY seq LIMIT 1)
     RETURNING id, seq, amount, due_date`,
    [applicationId, renewalId, reason],
  );
  return rows[0] || null;
}

/**
 * Disbursement guard (called inside the disburse transaction): refuses to pay an
 * installment that is held, or any installment of a scholarship whose renewal is on
 * hold / ended. Applies to every role, admins included.
 */
export async function assertPayable(client, installment) {
  if (installment.on_hold) {
    throw err(`Installment #${installment.seq} is on hold: ${installment.hold_reason || 'renewal under review'}`, 'INSTALLMENT_ON_HOLD', 409);
  }
  const { rows } = await client.query(
    `SELECT id, term, status FROM renewals
     WHERE application_id = $1 AND status IN ('on_hold', 'terminated')
     ORDER BY (status = 'terminated') DESC, created_at DESC LIMIT 1`,
    [installment.application_id],
  );
  if (rows[0]?.status === 'terminated') {
    throw err('This scholarship was ended at renewal — no further payments', 'SCHOLARSHIP_TERMINATED', 409, { renewal_id: rows[0].id });
  }
  if (rows[0]) {
    throw err(`Renewal for ${rows[0].term} is on hold — renew it before paying`, 'RENEWAL_ON_HOLD', 409, { renewal_id: rows[0].id });
  }
}

// ── NGO (provider) side ─────────────────────────────────────────────────

const BASE_SELECT = `
  SELECT r.*, a.student_id, a.program_id, a.status AS application_status,
         EXISTS (SELECT 1 FROM renewals r2 WHERE r2.application_id = r.application_id AND r2.status = 'terminated') AS scholarship_terminated,
         EXISTS (SELECT 1 FROM renewals r2 WHERE r2.application_id = r.application_id AND r2.status = 'on_hold') AS has_active_hold,
         p.title AS program_title, p.provider_id,
         u.name AS student_name, sp.institution, sp.education_level,
         (SELECT json_agg(json_build_object('id', i.id, 'seq', i.seq, 'amount', i.amount, 'due_date', i.due_date,
                                            'status', i.status, 'on_hold', i.on_hold, 'hold_reason', i.hold_reason)
                          ORDER BY i.seq)
            FROM installments i WHERE i.application_id = r.application_id) AS installments
  FROM renewals r
  JOIN applications a ON a.id = r.application_id
  JOIN programs p ON p.id = a.program_id
  JOIN users u ON u.id = a.student_id
  LEFT JOIN student_profiles sp ON sp.user_id = a.student_id`;

/**
 * If a scholarship has an active renewal hold but its installments were scheduled
 * after the hold was placed, reflect the effective hold on the next scheduled
 * installment so provider and student views match assertPayable().
 */
export function normalizeRenewalInstallments(row) {
  if (!row) return row;
  const activeHold = Boolean(row.has_active_hold || row.status === 'on_hold');
  if (!activeHold || row.scholarship_terminated || !Array.isArray(row.installments)) return row;
  const alreadyHeld = row.installments.some((i) => i.status === 'scheduled' && i.on_hold);
  if (alreadyHeld) return row;
  let marked = false;
  const installments = row.installments.map((i) => {
    if (!marked && i.status === 'scheduled') {
      marked = true;
      return { ...i, on_hold: true, hold_reason: i.hold_reason || 'Renewal is on hold' };
    }
    return i;
  });
  return { ...row, installments };
}

export async function listForProvider(actor, { status, program_id: programId } = {}) {
  const where = ['p.provider_id = $1'];
  const params = [actor.id];
  if (status) { params.push(status); where.push(`r.status = $${params.length}`); }
  if (programId) { params.push(programId); where.push(`a.program_id = $${params.length}`); }
  const { rows } = await query(
    `${BASE_SELECT} WHERE ${where.join(' AND ')}
     ORDER BY (r.status = 'on_hold') DESC, (r.status = 'pending') DESC, r.created_at DESC LIMIT 200`,
    params,
  );
  const countWhere = ['p.provider_id = $1'];
  const countParams = [actor.id];
  if (programId) { countParams.push(programId); countWhere.push(`a.program_id = $${countParams.length}`); }
  const { rows: counts } = await query(
    `SELECT r.status, count(*)::int AS n FROM renewals r
     JOIN applications a ON a.id = r.application_id JOIN programs p ON p.id = a.program_id
     WHERE ${countWhere.join(' AND ')} GROUP BY r.status`,
    countParams,
  );
  return {
    renewals: rows.map(normalizeRenewalInstallments),
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
  };
}

export async function decide(actor, id, { decision, note }) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`${BASE_SELECT} WHERE r.id = $1 FOR UPDATE OF r, a`, [id]);
    const r = rows[0];
    if (!r) throw err('Renewal not found', 'NOT_FOUND', 404);
    if (Number(r.provider_id) !== Number(actor.id)) throw err('Only the programme’s provider can decide this renewal', 'FORBIDDEN', 403);
    if (r.application_status !== 'approved') {
      throw err(`Cannot decide renewal — application is ${r.application_status}`, 'APPLICATION_NOT_APPROVED', 409);
    }
    const { rows: terminated } = await client.query(
      `SELECT id FROM renewals WHERE application_id = $1 AND status = 'terminated' LIMIT 1`,
      [r.application_id],
    );
    if (terminated.length) {
      throw err('This scholarship has already been ended at renewal', 'SCHOLARSHIP_TERMINATED', 409);
    }
    const problem = decisionError(r, decision, note);
    if (problem) throw err(problem, problem.startsWith('Cannot') ? 'INVALID_TRANSITION' : 'REASON_REQUIRED', problem.startsWith('Cannot') ? 409 : 400);

    const trimmed = note?.trim() || null;
    const to = { renew: 'renewed', hold: 'on_hold', terminate: 'terminated' }[decision];
    await client.query(
      `UPDATE renewals SET status = $2, decision_note = $3, decided_by = $4, decided_at = now(), updated_at = now() WHERE id = $1`,
      [id, to, trimmed, actor.id],
    );

    let affected = 0;
    if (decision === 'renew') {
      // Lift installment holds only when NO other renewal for this application remains on_hold.
      const { rows: otherHolds } = await client.query(
        `SELECT id, term FROM renewals WHERE application_id = $1 AND status = 'on_hold' AND id <> $2 LIMIT 1`,
        [r.application_id, id],
      );
      if (otherHolds.length === 0) {
        const res = await client.query(
          `UPDATE installments SET on_hold = FALSE, hold_reason = NULL, held_at = NULL, hold_renewal_id = NULL, updated_at = now()
           WHERE application_id = $1 AND on_hold`,
          [r.application_id],
        );
        affected = res.rowCount;
      } else {
        await client.query(
          `UPDATE installments SET hold_renewal_id = $2, hold_reason = $3, updated_at = now()
           WHERE application_id = $1 AND on_hold AND hold_renewal_id = $4`,
          [r.application_id, otherHolds[0].id, `Renewal ${otherHolds[0].term} is still on hold`, id],
        );
        affected = 0;
      }
    } else if (decision === 'hold') {
      affected = (await holdNextInstallment(client, r.application_id, id, `Held by provider: ${trimmed}`)) ? 1 : 0;
    } else {
      // ended: remaining unpaid installments are voided (paid ones stay in the ledger untouched)
      const res = await client.query(
        `UPDATE installments SET status = 'void', on_hold = FALSE, hold_reason = $2, updated_at = now()
         WHERE application_id = $1 AND status = 'scheduled'`,
        [r.application_id, `Scholarship ended at renewal: ${trimmed}`],
      );
      affected = res.rowCount;
    }
    await client.query('COMMIT');
    const { rows: fresh } = await client.query(`${BASE_SELECT} WHERE r.id = $1`, [id]);

    const title = {
      renew: `Scholarship renewed — ${r.program_title}`,
      hold: `Scholarship payment on hold — ${r.program_title}`,
      terminate: `Scholarship ended — ${r.program_title}`,
    }[decision];
    const body = {
      renew: `Your ${r.term} result was reviewed and "${r.program_title}" is renewed.${affected ? ' Held payments are released.' : ''}${trimmed ? ` Note: ${trimmed}` : ''}`,
      hold: `The provider put your next "${r.program_title}" installment on hold after reviewing your ${r.term} result. Reason: ${trimmed}`,
      terminate: `The provider ended "${r.program_title}" after reviewing your ${r.term} result. Reason: ${trimmed}. Payments already made are not affected.`,
    }[decision];
    notifyAfterCommit({ userId: r.student_id, applicationId: r.application_id, kind: `renewal_${to}:${id}`, title, body });

    return { renewal: normalizeRenewalInstallments(fresh[0]), installments_affected: affected };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// ── Student side (read-only) ────────────────────────────────────────────

/** My active scholarships with their renewal threshold and latest renewal status. */
export async function listMine(student) {
  const { rows } = await query(
    `SELECT a.id AS application_id, p.id AS program_id, p.title AS program_title, p.criteria,
            EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'on_hold') AS has_active_hold,
            (SELECT to_jsonb(r) FROM (
               SELECT id, term, grade, grade_scale, threshold, below_threshold, status, decision_note, decided_at, created_at
               FROM renewals WHERE application_id = a.id ORDER BY created_at DESC LIMIT 1) r) AS latest,
            (SELECT count(*)::int FROM renewals WHERE application_id = a.id) AS renewals_count,
            (SELECT to_jsonb(i) FROM (
               SELECT seq, amount, due_date, on_hold, hold_reason FROM installments
               WHERE application_id = a.id AND status = 'scheduled' ORDER BY seq LIMIT 1) i) AS next_installment
     FROM applications a JOIN programs p ON p.id = a.program_id
     WHERE a.student_id = $1 AND a.status = 'approved'
       AND NOT EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated')
     ORDER BY a.decided_at DESC NULLS LAST`,
    [student.id],
  );
  return {
    scholarships: rows.map(({ criteria, ...s }) => ({
      ...s,
      next_installment: s.next_installment && s.has_active_hold && !s.next_installment.on_hold
        ? { ...s.next_installment, on_hold: true, hold_reason: s.next_installment.hold_reason || 'Renewal is on hold' }
        : s.next_installment,
      threshold: {
        cgpa: evaluateRenewal({ grade: 0, scale: 4, criteria }).threshold,
        gpa: evaluateRenewal({ grade: 0, scale: 5, criteria }).threshold,
      },
    })),
  };
}
