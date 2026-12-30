import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';






// ============================================================================
// SECRET KEYS
// ============================================================================
// The server must not run with the example secret, because then anyone could make a valid token.
function accessSecret() {
  const s = process.env.JWT_SECRET;

  // Check first: stop with an error if this is wrong.
  if (!s || s.includes('change-me')) {
    throw new Error('JWT_SECRET is not set to a real secret');
  }
  return s;
}




function refreshSecret() {
  const s = process.env.JWT_REFRESH_SECRET;

  // Check first: stop with an error if this is wrong.
  if (!s || s.includes('change-me')) {
    throw new Error('JWT_REFRESH_SECRET is not set to a real secret');
  }
  return s;
}






// ============================================================================
// CREATE TOKENS
// ============================================================================
// The access token is short (15 minutes) and carries the user id, role and name.
export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role, name: user.name },
    accessSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' },
  );
}




/** Refresh JWT carries sid = session id + unique jti so same-second rotations never collide. */
export function signRefreshToken(userId, sessionId) {
  return jwt.sign({ sub: String(userId), sid: sessionId, jti: randomUUID() }, refreshSecret(), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });
}






// ============================================================================
// CHECK TOKENS
// ============================================================================
// jwt.verify throws when the token is changed or expired. The caller answers 401 then.
export function verifyAccessToken(token) {
  return jwt.verify(token, accessSecret());
}




export function verifyRefreshToken(token) {
  return jwt.verify(token, refreshSecret());
}
