import { query } from '../../config/db.js';






// ============================================================================
// COLUMNS EVERY QUERY RETURNS
// CODE SEGMENT 409 - a new programme field: add it to COLS, insertProgram(), updateProgram(), schemas.js and a migration.
// ============================================================================
// Every query returns these columns, so a new column must be added here or the client never receives it.
// Values always go in as $1, $2 … (never joined into the SQL text): this prevents SQL injection.
const COLS = `
  id, provider_id, title, description, criteria,
  total_fund, fund_raised, fund_disbursed, amount_per_student, seats, seats_available,
  required_docs, deadline, status, location_district, education_level,
  created_at, updated_at
`;






// ============================================================================
// CREATE AND READ
// ============================================================================
// LIVE-EDIT new column: add it to the column list, add the next $n, and add its value in the same position of the array.
// Database: adds rows to programs.
export async function insertProgram(providerId, data) {
  const { rows } = await query(
    `INSERT INTO programs (
       provider_id, title, description, criteria,
       total_fund, amount_per_student, seats, required_docs,
       deadline, location_district, education_level, status
     ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8::jsonb,$9,$10,$11,'draft')
     RETURNING ${COLS}`,
    [
      providerId,
      data.title,
      data.description ?? '',
      JSON.stringify(data.criteria ?? {}),
      data.total_fund ?? 0,
      data.amount_per_student ?? 0,
      data.seats ?? 0,
      JSON.stringify(data.required_docs ?? []),
      data.deadline ?? null,
      data.location_district ?? null,
      data.education_level ?? null,
    ],
  );

  return rows[0];
}




// Database: reads programs.
export async function findProgramById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM programs WHERE id = $1`, [id]);
  return rows[0] || null;
}




// Database: reads programs.
export async function findProgramByIdForUpdate(client, id) {
  const { rows } = await client.query(`SELECT ${COLS} FROM programs WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] || null;
}






// ============================================================================
// UPDATE
// ============================================================================
// Builds the SET list from only the fields that were sent, so a PATCH never wipes the others.
// LIVE-EDIT new column: copy one of the has('…') blocks below.
// Builds "SET a = $1, b = $2" only from the fields that were sent, so other fields stay as they are.
// Database: changes programs.
export async function updateProgram(id, data, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const sets = [];
  const where = ['id = $1', `status <> 'closed'`];
  const params = [id];
  const has = (k) => Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined;

  if (has('title')) {
    params.push(data.title);
    sets.push(`title = $${params.length}`);
  }

  if (has('description')) {
    params.push(data.description);
    sets.push(`description = $${params.length}`);
  }

  if (has('criteria')) {
    params.push(JSON.stringify(data.criteria));
    sets.push(`criteria = $${params.length}::jsonb`);
  }

  if (has('total_fund')) {
    params.push(data.total_fund);
    sets.push(`total_fund = $${params.length}`);
  }

  if (has('amount_per_student')) {
    params.push(data.amount_per_student);
    sets.push(`amount_per_student = $${params.length}`);
  }

  if (has('seats')) {
    params.push(data.seats);
    const p = `$${params.length}`;
    sets.push(`seats = ${p}`);

    // keep available seats in step: shift by the change in total seats
    // (right-hand "seats" is the old value inside UPDATE)
    sets.push(`seats_available = COALESCE(seats_available, seats) + (${p} - seats)`);
    where.push(`COALESCE(seats_available, seats) + (${p} - seats) >= 0`);
  }

  if (has('required_docs')) {
    params.push(JSON.stringify(data.required_docs));
    sets.push(`required_docs = $${params.length}::jsonb`);
  }

  // Nullable fields: explicit null clears the column; omitted/undefined leaves it untouched.
  if (has('deadline')) {
    params.push(data.deadline);
    sets.push(`deadline = $${params.length}`);
  }

  if (has('location_district')) {
    params.push(data.location_district);
    sets.push(`location_district = $${params.length}`);
  }

  if (has('education_level')) {
    params.push(data.education_level);
    sets.push(`education_level = $${params.length}`);
  }

  sets.push('updated_at = now()');

  const { rows } = await exec(
    `UPDATE programs SET
       ${sets.join(',\n       ')}
     WHERE ${where.join(' AND ')}
     RETURNING ${COLS}`,
    params,
  );

  return rows[0] || null;
}






// ============================================================================
// CHANGE STATUS
// ============================================================================
/**
 * Atomic status transition — only flips when current status matches expected.
 * Returns the updated row, or null if the transition was illegal (stale state).
 */
// Database: changes programs.
export async function transitionStatus(id, expectedStatuses, newStatus) {
  const { rows } = await query(
    `UPDATE programs SET status = $3::program_status, updated_at = now()
     WHERE id = $1 AND status = ANY($2::program_status[])
     RETURNING ${COLS}`,
    [id, expectedStatuses, newStatus],
  );

  return rows[0] || null;
}






// ============================================================================
// LIST WITH FILTERS AND PAGES
// ============================================================================
// count(*) OVER() returns the total along with the page, so pagination needs only one query.
// LIVE-EDIT new filter: add it to listProgramsQuerySchema, pass it on in service.js listPrograms, then copy the status block below.
// Database: reads programs.
export async function listPrograms({ providerId, status, page, limit }) {
  const where = [];
  const params = [];

  if (providerId !== undefined) {
    params.push(providerId);
    where.push(`provider_id = $${params.length}`);
  }

  if (status) {
    params.push(status);
    where.push(`status = $${params.length}::program_status`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(limit, (page - 1) * limit);

  const { rows } = await query(
    `SELECT ${COLS}, count(*) OVER() AS total_count
     FROM programs ${whereSql}
     ORDER BY created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return rows;
}
