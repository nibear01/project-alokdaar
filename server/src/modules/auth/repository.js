import { getClient, query } from '../../config/db.js';






// ============================================================================
// SETUP
// ============================================================================
const defaultDb = { query };

const PUBLIC_USER_COLS = `
  id, role, name, email, phone, locale,
  email_verified, created_at, updated_at
`;




// CODE SEGMENT 374 - run several queries together: await withTransaction(async (tx) => { ... }).
export async function withTransaction(fn) {
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const result = await fn(client);

    // Everything worked: save it.
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}






// ============================================================================
// FIND A USER
// ============================================================================
// Database: reads users.
export async function findUserByEmail(email, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_USER_COLS}, password_hash, otp_hash, otp_expires_at, otp_attempts
     FROM users WHERE email = $1`,
    [email],
  );

  return rows[0] || null;
}




// FOR UPDATE locks the row, so two requests cannot use the same code at the same moment.
// Database: reads users.
export async function findUserByEmailForUpdate(email, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_USER_COLS}, password_hash, otp_hash, otp_expires_at, otp_attempts
     FROM users WHERE email = $1
     FOR UPDATE`,
    [email],
  );

  return rows[0] || null;
}




// Database: reads users.
export async function findUserById(id, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = $1`,
    [id],
  );

  return rows[0] || null;
}






// ============================================================================
// CREATE AN ACCOUNT
// ============================================================================
/**
 * Insert user. Unique-constraint violation (email) is rethrown as a
 * friendly error — pre-check in service handles the common race, this
 * is the safety net.
 */
// Database: adds rows to users.
export async function insertUser({ name, email, passwordHash, role, phone, locale }) {
  try {
    const { rows } = await query(
      `INSERT INTO users (role, name, email, phone, password_hash, locale)
       VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6)
       RETURNING ${PUBLIC_USER_COLS}`,
      [role, name, email, phone || null, passwordHash, locale || 'en'],
    );

    return rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const e = new Error('Email already registered');
      e.status = 409;
      e.code = 'EMAIL_TAKEN';
      throw e;
    }

    throw err;
  }
}




/**
 * A signup that never finished (email code not entered) does not own the
 * address: registering again with the same email takes the row over with the
 * new details. Only touches rows that are still unverified.
 */
// Database: changes users.
export async function replaceUnverifiedUser(id, { name, passwordHash, role, phone, locale }) {
  const { rows } = await query(
    `UPDATE users
     SET role = $2, name = $3, phone = NULLIF($4, ''), password_hash = $5, locale = $6,
         otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0, updated_at = now()
     WHERE id = $1 AND email_verified = FALSE
     RETURNING ${PUBLIC_USER_COLS}`,
    [id, role, name, phone || null, passwordHash, locale || 'en'],
  );

  return rows[0] || null;
}






// ============================================================================
// EMAIL CODES AND PASSWORD RESET
// ============================================================================
// Database: changes users.
export async function setOtp(userId, otpHash, expiresAt, db = defaultDb) {
  await db.query(
    `UPDATE users
     SET otp_hash = $2, otp_expires_at = $3, otp_attempts = 0, updated_at = now()
     WHERE id = $1`,
    [userId, otpHash, expiresAt],
  );
}




/**
 * Atomically increments otp_attempts only while strictly below maxAttempts.
 * Returns the new attempt count, or null if the lockout cap was already reached.
 */
// Database: changes users.
export async function incrementOtpAttempts(userId, maxAttempts = 5, db = defaultDb) {
  const { rows } = await db.query(
    `UPDATE users
     SET otp_attempts = otp_attempts + 1, updated_at = now()
     WHERE id = $1 AND otp_attempts < $2
     RETURNING otp_attempts`,
    [userId, maxAttempts],
  );

  return rows[0]?.otp_attempts ?? null;
}




// Database: changes users.
export async function clearOtpAndMarkVerified(userId, db = defaultDb) {
  await db.query(
    `UPDATE users
     SET otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0,
         email_verified = TRUE, updated_at = now()
     WHERE id = $1`,
    [userId],
  );
}




// Database: changes users.
export async function clearOtp(userId, db = defaultDb) {
  await db.query(
    `UPDATE users
     SET otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0, updated_at = now()
     WHERE id = $1`,
    [userId],
  );
}




/** Password reset: new hash, clear the code; proving the inbox also verifies the email. */
// Database: changes users.
export async function resetPasswordAndClearOtp(userId, passwordHash, db = defaultDb) {
  await db.query(
    `UPDATE users
     SET password_hash = $2, otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0,
         email_verified = TRUE, updated_at = now()
     WHERE id = $1`,
    [userId, passwordHash],
  );
}

// --- sessions ---






// ============================================================================
// LOGIN SESSIONS
// ============================================================================
// One row per login (device). The refresh token is saved only as a hash.
// Database: adds rows to auth_sessions.
export async function createSession({ id, userId, refreshTokenHash, userAgent, ip, expiresAt }, db = defaultDb) {
  const { rows } = await db.query(
    `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, user_agent, ip, expires_at)
     VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5::inet, COALESCE($6, now() + interval '7 days'))
     RETURNING id, created_at, expires_at`,
    [id || null, userId, refreshTokenHash, userAgent || null, ip || null, expiresAt || null],
  );

  return rows[0];
}




// Database: reads auth_sessions.
export async function findSessionById(sessionId, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT id, user_id, refresh_token_hash, prev_refresh_token_hash, rotated_at,
            revoked_at, expires_at, created_at, last_used_at, user_agent, ip
     FROM auth_sessions WHERE id = $1`,
    [sessionId],
  );

  return rows[0] || null;
}




// Database: reads auth_sessions.
export async function findSessionByIdForUpdate(sessionId, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT id, user_id, refresh_token_hash, prev_refresh_token_hash, rotated_at,
            revoked_at, expires_at, created_at, last_used_at, user_agent, ip
     FROM auth_sessions WHERE id = $1
     FOR UPDATE`,
    [sessionId],
  );

  return rows[0] || null;
}




// Saves the new token hash and keeps the old one for a short time (see REFRESH_GRACE_MS).
// Database: changes auth_sessions.
export async function touchSession(sessionId, refreshTokenHash, expiresAt = null, db = defaultDb) {
  await db.query(
    `UPDATE auth_sessions
     SET prev_refresh_token_hash = refresh_token_hash,
         refresh_token_hash = $2,
         rotated_at = now(),
         last_used_at = now(),
         expires_at = COALESCE($3, now() + interval '7 days')
     WHERE id = $1`,
    [sessionId, refreshTokenHash, expiresAt],
  );
}




// Database: changes auth_sessions.
export async function markSessionUsed(sessionId, db = defaultDb) {
  await db.query(
    `UPDATE auth_sessions
     SET last_used_at = now()
     WHERE id = $1`,
    [sessionId],
  );
}




// Logging out marks the session as revoked, so its refresh token stops working.
// Database: changes auth_sessions.
export async function revokeSession(sessionId, db = defaultDb) {
  await db.query(
    `UPDATE auth_sessions SET revoked_at = now()
     WHERE id = $1 AND revoked_at IS NULL`,
    [sessionId],
  );
}




// Database: changes auth_sessions.
export async function revokeAllUserSessions(userId, db = defaultDb) {
  const { rowCount } = await db.query(
    `UPDATE auth_sessions SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );

  return rowCount;
}




// Database: reads auth_sessions.
export async function listActiveSessions(userId, db = defaultDb) {
  const { rows } = await db.query(
    `SELECT id, user_agent, ip, created_at, last_used_at, expires_at
     FROM auth_sessions
     WHERE user_id = $1
       AND revoked_at IS NULL
       AND COALESCE(expires_at, created_at + interval '7 days') > now()
     ORDER BY last_used_at DESC`,
    [userId],
  );

  return rows;
}
