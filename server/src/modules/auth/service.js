import { randomUUID, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import * as defaultRepo from './repository.js';
import {
  hashPassword,
  verifyPassword,
  generateOtp,
  hashOtp,
  hashToken,
} from '../../utils/crypto.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/tokens.js';
import { sendOtpEmail } from '../../services/email.js';






// ============================================================================
// SETTINGS AND SMALL HELPERS
// ============================================================================
// A code works for 10 minutes and allows 5 wrong tries.
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const REFRESH_TTL_FALLBACK_MS = 7 * 24 * 60 * 60 * 1000;
export const REFRESH_GRACE_MS = 15 * 1000;

const COOKIE_NAME = 'refreshToken';




// httpOnly means JavaScript in the browser cannot read the cookie, so a script cannot steal it.
function cookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: isProd,
    // Vercel ↔ Render are cross-site in prod; localhost ports are same-site in dev.
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}




// Removes the password hash and code before the user is sent to the browser.
function publicUser(u) {
  if (!u) return null;
  const { password_hash, otp_hash, otp_expires_at, otp_attempts, ...rest } = u;
  return rest;
}




// Compares in constant time, so the time taken does not tell an attacker how much was right.
function hashesEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}




function tokenExpiresAt(rawJwt) {
  try {
    const decoded = jwt.decode(rawJwt);
    if (decoded && typeof decoded.exp === 'number') {
      return new Date(decoded.exp * 1000);
    }
  } catch {
    /* fallback below */
  }

  return new Date(Date.now() + REFRESH_TTL_FALLBACK_MS);
}




// Makes the access token and the refresh token and saves the session.
async function issueTokens(user, meta, repo = defaultRepo) {
  // Refresh token is a JWT carrying sid + jti; we hash the JWT string for storage.
  // Pick the session id first so the JWT can reference it.
  const sessionId = randomUUID();
  const refreshToken = signRefreshToken(user.id, sessionId);

  await repo.createSession({
    id: sessionId,
    userId: user.id,
    refreshTokenHash: hashToken(refreshToken),
    userAgent: meta?.userAgent,
    ip: meta?.ip,
    expiresAt: tokenExpiresAt(refreshToken),
  });

  // The answer that is sent back.
  return {
    accessToken: signAccessToken(user),
    refreshToken,
    sessionId,
    expiresInSeconds: 15 * 60,
  };
}

// --- register ---






// ============================================================================
// REGISTER
// ============================================================================
export async function register(input, meta, repo = defaultRepo) {
  // Pre-check: friendly error + avoids a wasted insert on the common path.
  // DB unique constraint still guards the race.
  const existing = await repo.findUserByEmail(input.email);

  if (existing?.email_verified) {
    const err = new Error('Email already registered');
    err.status = 409;
    err.code = 'EMAIL_TAKEN';
    throw err;
  }

  const passwordHash = await hashPassword(input.password);

  const details = {
    name: input.name,
    email: input.email,
    passwordHash,
    role: input.role,
    phone: input.phone,
    locale: input.locale,
  };

  // Unfinished signup (code never entered): start it again with these details
  // instead of locking the address forever.
  const user = existing
    ? await repo.replaceUnverifiedUser(existing.id, details)
    : await repo.insertUser(details);

  if (!user) {
    const err = new Error('Email already registered');
    err.status = 409;
    err.code = 'EMAIL_TAKEN';
    throw err;
  }

  await issueOtp(user, meta, repo);
  return { user: publicUser(user) };
}

// --- OTP ---






// ============================================================================
// EMAIL CODE (OTP)
// CODE SEGMENT 377 - send a code before any sensitive action: make it, save the hash, email it, check it later.
// ============================================================================
async function issueOtp(user, _meta, repo = defaultRepo) {
  const otp = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  await repo.setOtp(user.id, hashOtp(otp), expiresAt);

  const result = await sendOtpEmail({
    to: user.email,
    name: user.name,
    otp,
  });

  return result;
}




export async function verifyOtp({ email, otp, password }, repo = defaultRepo) {
  // Ask the database: with transaction (repo.withTransaction, in repository.js).
  const outcome = await repo.withTransaction(async (tx) => {
    const user = await repo.findUserByEmailForUpdate(email, tx);

    // Never reveal whether an email exists or is already verified, and never
    // return user PII without verifying a valid active OTP (#4).
    if (!user || user.email_verified || !user.otp_hash || !user.otp_expires_at) {
      const err = new Error('Invalid or expired verification code');
      err.status = 400;
      err.code = 'OTP_INVALID';
      return { error: err };
    }

    if (new Date(user.otp_expires_at) < new Date()) {
      // Ask the database: clear otp (repo.clearOtp, in repository.js).
      await repo.clearOtp(user.id, tx);
      const err = new Error('OTP expired — request a new code');
      err.status = 400;
      err.code = 'OTP_EXPIRED';
      return { error: err };
    }

    if (user.otp_attempts >= MAX_OTP_ATTEMPTS) {
      await repo.clearOtp(user.id, tx);
      const err = new Error('Too many incorrect attempts — request a new code');
      err.status = 429;
      err.code = 'OTP_LOCKED';
      return { error: err };
    }

    // Bind verification to the registration that requested it: prevents an attacker
    // from re-registering an unverified email with their own password/role and
    // having the victim verify the attacker's account.
    const passwordOk = Boolean(password && user.password_hash && (await verifyPassword(password, user.password_hash)));

    if (!passwordOk || !hashesEqual(hashOtp(otp), user.otp_hash)) {
      const attempts = await repo.incrementOtpAttempts(user.id, MAX_OTP_ATTEMPTS, tx);

      if (attempts == null || attempts >= MAX_OTP_ATTEMPTS) {
        await repo.clearOtp(user.id, tx);

        if (attempts == null) {
          const err = new Error('Too many incorrect attempts — request a new code');
          err.status = 429;
          err.code = 'OTP_LOCKED';
          return { error: err };
        }
      }

      const remaining = Math.max(MAX_OTP_ATTEMPTS - attempts, 0);
      const err = new Error(
        remaining > 0 ? `Incorrect code — ${remaining} attempt(s) left` : 'Too many incorrect attempts',
      );
      err.status = 400;
      err.code = 'OTP_INVALID';
      err.details = { attempts_left: remaining };
      return { error: err };
    }

    // Ask the database: clear otp and mark verified (repo.clearOtpAndMarkVerified, in repository.js).
    await repo.clearOtpAndMarkVerified(user.id, tx);
    const refreshed = await repo.findUserById(user.id, tx);
    return { result: { user: publicUser(refreshed), alreadyVerified: false } };
  });

  // Check first: stop with an error if this is wrong.
  if (outcome.error) throw outcome.error;
  return outcome.result;
}




export async function resendOtp({ email }, meta, repo = defaultRepo) {
  const user = await repo.findUserByEmail(email);

  // Always return the same response whether the email is unknown or already verified (no enumeration).
  if (!user || user.email_verified) return { sent: true };

  await issueOtp(user, meta, repo);
  return { sent: true };
}

// --- forgot / reset password ---






// ============================================================================
// FORGOT AND RESET PASSWORD
// ============================================================================
export async function forgotPassword({ email }, meta, repo = defaultRepo) {
  const user = await repo.findUserByEmail(email);

  // Same answer whether or not the account exists (no enumeration).
  if (user) await issueOtp(user, meta, repo);
  return { sent: true };
}




export async function resetPassword({ email, otp, password }, repo = defaultRepo) {
  const fail = (message, code, status = 400, details) => {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    if (details) err.details = details;
    return err;
  };


  // Ask the database: with transaction (repo.withTransaction, in repository.js).
  const outcome = await repo.withTransaction(async (tx) => {
    const user = await repo.findUserByEmailForUpdate(email, tx);
    if (!user || !user.otp_hash || !user.otp_expires_at) {
      return { error: fail('No reset code requested — request a new code', 'OTP_NOT_FOUND') };
    }

    if (new Date(user.otp_expires_at) < new Date()) {
      await repo.clearOtp(user.id, tx);
      return { error: fail('Code expired — request a new one', 'OTP_EXPIRED') };
    }

    if (user.otp_attempts >= MAX_OTP_ATTEMPTS) {
      // Ask the database: clear otp (repo.clearOtp, in repository.js).
      await repo.clearOtp(user.id, tx);
      return { error: fail('Too many incorrect attempts — request a new code', 'OTP_LOCKED', 429) };
    }

    if (!hashesEqual(hashOtp(otp), user.otp_hash)) {
      const attempts = await repo.incrementOtpAttempts(user.id, MAX_OTP_ATTEMPTS, tx);

      if (attempts == null || attempts >= MAX_OTP_ATTEMPTS) {
        await repo.clearOtp(user.id, tx);
        if (attempts == null) {
          return { error: fail('Too many incorrect attempts — request a new code', 'OTP_LOCKED', 429) };
        }
      }

      const remaining = Math.max(MAX_OTP_ATTEMPTS - attempts, 0);

      // The answer that is sent back.
      return {
        error: fail(
          remaining > 0 ? `Incorrect code — ${remaining} attempt(s) left` : 'Too many incorrect attempts',
          'OTP_INVALID',
          400,
          { attempts_left: remaining },
        ),
      };
    }

    // Ask the database: reset password and clear otp (repo.resetPasswordAndClearOtp, in repository.js).
    await repo.resetPasswordAndClearOtp(user.id, await hashPassword(password), tx);

    // Sign out every device that used the old password.
    await repo.revokeAllUserSessions(user.id, tx);
    return { result: { reset: true } };
  });

  // Check first: stop with an error if this is wrong.
  if (outcome.error) throw outcome.error;
  return outcome.result;
}

// --- login ---






// ============================================================================
// LOGIN
// ============================================================================
export async function login({ email, password }, meta, repo = defaultRepo) {
  const user = await repo.findUserByEmail(email);


  // Same error for unknown email vs bad password — no user enumeration.
  const invalid = () => {
    const err = new Error('Invalid email or password');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  };


  if (!user) invalid();

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) invalid();

  if (!user.email_verified) {
    const err = new Error('Email not verified — check your inbox for the code');
    err.status = 403;
    err.code = 'EMAIL_NOT_VERIFIED';
    throw err;
  }

  const tokens = await issueTokens(user, meta, repo);

  return {
    user: publicUser(user),
    ...tokens,
  };
}

// --- refresh (with row-locked rotation, multi-tab grace window & reuse detection) ---






// ============================================================================
// REFRESH THE LOGIN
// ============================================================================
// Every refresh gives a NEW token and the old one stops working. If an old token is used again
// later, somebody may have stolen it, so all sessions of that user are closed.
export async function refresh(rawToken, _meta, repo = defaultRepo) {
  if (!rawToken) {
    const err = new Error('Missing refresh token');
    err.status = 401;
    err.code = 'MISSING_REFRESH_TOKEN';
    throw err;
  }

  let payload;

  try {
    payload = verifyRefreshToken(rawToken);
  } catch {
    const err = new Error('Invalid or expired refresh token');
    err.status = 401;
    err.code = 'INVALID_REFRESH_TOKEN';
    throw err;
  }

  const incomingHash = hashToken(rawToken);

  // Ask the database: with transaction (repo.withTransaction, in repository.js).
  const outcome = await repo.withTransaction(async (tx) => {
    const session = await repo.findSessionByIdForUpdate(payload.sid, tx);

    if (!session) {
      const err = new Error('Session not found');
      err.status = 401;
      err.code = 'INVALID_REFRESH_TOKEN';
      return { error: err };
    }

    // Reuse detection: an already-revoked session means the token was
    // stolen/leaked after logout or rotation — kill every session.
    if (session.revoked_at) {
      await repo.revokeAllUserSessions(session.user_id, tx);
      const err = new Error('Session revoked — please sign in again');
      err.status = 401;
      err.code = 'SESSION_REVOKED';
      return { error: err };
    }

    if (session.expires_at && new Date(session.expires_at) <= new Date()) {
      // Ask the database: revoke session (repo.revokeSession, in repository.js).
      await repo.revokeSession(session.id, tx);
      const err = new Error('Invalid or expired refresh token');
      err.status = 401;
      err.code = 'INVALID_REFRESH_TOKEN';
      return { error: err };
    }

    const matchesCurrent = hashesEqual(incomingHash, session.refresh_token_hash);

    if (!matchesCurrent) {
      // Allow a brief grace window for the immediately previous hash so two tabs
      // refreshing in parallel don't trigger a false TOKEN_REUSE lockout (#5).
      const rotatedAtMs = session.rotated_at ? new Date(session.rotated_at).getTime() : 0;

      const withinGrace =
        Boolean(session.prev_refresh_token_hash) &&
        hashesEqual(incomingHash, session.prev_refresh_token_hash) &&
        rotatedAtMs > 0 &&
        Date.now() - rotatedAtMs <= REFRESH_GRACE_MS;

      if (!withinGrace) {
        // Ask the database: revoke session (repo.revokeSession, in repository.js).
        await repo.revokeSession(session.id, tx);
        await repo.revokeAllUserSessions(session.user_id, tx);
        const err = new Error('Refresh token reuse detected — all sessions revoked');
        err.status = 401;
        err.code = 'TOKEN_REUSE';
        return { error: err };
      }

      const user = await repo.findUserById(session.user_id, tx);

      if (!user) {
        // Ask the database: revoke session (repo.revokeSession, in repository.js).
        await repo.revokeSession(session.id, tx);
        const err = new Error('User no longer exists');
        err.status = 401;
        err.code = 'INVALID_REFRESH_TOKEN';
        return { error: err };
      }

      // Do not overwrite the already-rotated refresh token or cookie during the
      // grace window so concurrent tabs never race Set-Cookie responses.
      await repo.markSessionUsed(session.id, tx);

      return {
        result: {
          accessToken: signAccessToken(user),
          refreshToken: null,
          sessionId: session.id,
          user: publicUser(user),
          expiresInSeconds: 15 * 60,
        },
      };
    }

    // Ask the database: find user by id (repo.findUserById, in repository.js).
    const user = await repo.findUserById(session.user_id, tx);

    if (!user) {
      await repo.revokeSession(session.id, tx);
      const err = new Error('User no longer exists');
      err.status = 401;
      err.code = 'INVALID_REFRESH_TOKEN';
      return { error: err };
    }

    // Rotate: new refresh JWT (with fresh jti), same session row.
    const newRefreshToken = signRefreshToken(session.user_id, session.id);
    await repo.touchSession(session.id, hashToken(newRefreshToken), tokenExpiresAt(newRefreshToken), tx);

    return {
      result: {
        accessToken: signAccessToken(user),
        refreshToken: newRefreshToken,
        sessionId: session.id,
        user: publicUser(user),
        expiresInSeconds: 15 * 60,
      },
    };
  });

  // Check first: stop with an error if this is wrong.
  if (outcome.error) throw outcome.error;
  return outcome.result;
}

// --- logout ---






// ============================================================================
// LOGOUT
// ============================================================================
export async function logout(rawToken, repo = defaultRepo) {
  if (!rawToken) return { revoked: 0 };

  try {
    const payload = verifyRefreshToken(rawToken);
    await repo.revokeSession(payload.sid);
  } catch {
    // Already invalid — treat as success so logout is idempotent.
  }

  return { revoked: 1 };
}




export async function logoutAll(userId, repo = defaultRepo) {
  const revoked = await repo.revokeAllUserSessions(userId);
  return { revoked };
}

// --- helpers for routes ---






// ============================================================================
// HELPERS FOR THE ROUTES
// ============================================================================
export function setRefreshCookie(res, token) {
  res.cookie(COOKIE_NAME, token, cookieOptions());
}




export function clearRefreshCookie(res) {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
}




export function getRefreshCookie(req) {
  return req.cookies?.[COOKIE_NAME];
}




export async function getMe(userId, repo = defaultRepo) {
  // Ask the database: find user by id (repo.findUserById, in repository.js).
  const user = await repo.findUserById(userId);

  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    err.code = 'USER_NOT_FOUND';
    throw err;
  }

  return { user };
}




export async function getSessions(userId, repo = defaultRepo) {
  // Ask the database: list active sessions (repo.listActiveSessions, in repository.js).
  const sessions = await repo.listActiveSessions(userId);
  return { sessions };
}
