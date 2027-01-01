import { query } from '../../config/db.js';






// ============================================================================
// WEIGHTS (MERIT, NEED, ATTENDANCE)
// ============================================================================
// Used until a provider saves weights. LIVE-EDIT: also change DEFAULTS in RankingWeights.jsx and the column defaults (new migration).
export const DEFAULT_WEIGHTS = { merit: 40, need: 40, attendance: 20 };




// Database: reads program_weights.
export async function getWeights(programId) {
  const { rows } = await query(
    `SELECT merit, need, attendance FROM program_weights WHERE program_id = $1`,
    [programId],
  );

  if (!rows[0]) return { ...DEFAULT_WEIGHTS };
  const { merit, need, attendance } = rows[0];
  return { merit, need, attendance };
}




// CODE SEGMENT 415 - "insert or update" in one query: INSERT ... ON CONFLICT ... DO UPDATE.
// Database: adds rows to program_weights.
export async function upsertWeights(programId, weights) {
  const { rows } = await query(
    `INSERT INTO program_weights (program_id, merit, need, attendance)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (program_id) DO UPDATE
       SET merit = EXCLUDED.merit,
           need = EXCLUDED.need,
           attendance = EXCLUDED.attendance
     RETURNING merit, need, attendance`,
    [programId, weights.merit, weights.need, weights.attendance],
  );

  const { merit, need, attendance } = rows[0];
  return { merit, need, attendance };
}






// ============================================================================
// EXTRA SCORING SETTINGS
// ============================================================================
/** Per-program normalization params (empty object = defaults). */
// Database: reads programs.
export async function getScoringConfig(programId) {
  const { rows } = await query(
    `SELECT scoring_config FROM programs WHERE id = $1`,
    [programId],
  );

  return rows[0]?.scoring_config ?? {};
}




// Database: changes programs.
export async function saveScoringConfig(programId, config) {
  const { rows } = await query(
    `UPDATE programs SET scoring_config = $2::jsonb, updated_at = now()
     WHERE id = $1 RETURNING scoring_config`,
    [programId, JSON.stringify(config)],
  );

  return rows[0]?.scoring_config ?? {};
}






// ============================================================================
// READ THE INPUTS AND SAVE THE RANKS
// ============================================================================
/**
 * All rankable applications for a program with their latest scoring inputs.
 * Withdrawn students are excluded from ranking.
 */
// Database: reads applications, latest_academic, latest_household.
export async function getApplicationsWithInputs(programId) {
  const { rows } = await query(
    `SELECT a.id, a.status,
            la.cgpa, la.grade_scale, la.attendance_pct,
            lh.family_size, lh.earners, lh.monthly_income
     FROM applications a
     LEFT JOIN latest_academic la ON la.student_id = a.student_id
     LEFT JOIN latest_household lh ON lh.student_id = a.student_id
     WHERE a.program_id = $1 AND a.status NOT IN ('withdrawn', 'draft')
     ORDER BY a.id`,
    [programId],
  );

  return rows;
}




/** Persist computed score + breakdown + rank for a batch of applications. */
// Database: changes applications.
export async function saveRankedScores(programId, ranked) {
  const client = await (await import('../../config/db.js')).getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    for (const r of ranked) {
      await client.query(
        `UPDATE applications
         SET score = $2, rank = $3, score_breakdown = $4::jsonb, updated_at = now()
         WHERE id = $1`,
        [r.id, r.score, r.rank, JSON.stringify(r.breakdown)],
      );
    }

    // clear ranks for withdrawn (no longer in queue)
    await client.query(
      `UPDATE applications SET rank = NULL, updated_at = now()
       WHERE program_id = $1 AND status = 'withdrawn'`,
      [programId],
    );

    // Everything worked: save it.
    await client.query('COMMIT');
    return ranked.length;
  } catch (err) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}






// ============================================================================
// STUDENT ALREADY HAS ANOTHER SCHOLARSHIP
// ============================================================================
/** Re-check the duplicate-aid flag on every application of these students (after an approval / withdrawal). */
// Database: reads applications.
export async function refreshDuplicateAidForStudents(studentIds) {
  const ids = [...new Set(studentIds.filter(Boolean).map(Number))];
  if (!ids.length) return 0;
  const { rows } = await query('SELECT id FROM applications WHERE student_id = ANY($1::bigint[])', [ids]);
  return refreshDuplicateAidFlags(rows.map((r) => r.id));
}




// NOTE: despite its name, the parameter holds APPLICATION ids (see WHERE a.id = ANY below).
/** Duplicate-aid flag: student holds an approved scholarship on ANOTHER program. */
// Database: changes applications; reads applications.
export async function refreshDuplicateAidFlags(studentIds) {
  if (!studentIds.length) return;

  const { rowCount } = await query(
    `UPDATE applications a
     SET duplicate_aid = EXISTS (
           SELECT 1 FROM applications other
           WHERE other.student_id = a.student_id
             AND other.status = 'approved'
             AND other.program_id <> a.program_id
         ),
         updated_at = now()
     WHERE a.id = ANY($1::bigint[])`,
    [studentIds],
  );

  return rowCount;
}
