import bcrypt from 'bcryptjs';
import crypto from 'crypto';






// ============================================================================
// PASSWORDS
// ============================================================================
// bcrypt is slow on purpose. That makes guessing stolen passwords very expensive.
const BCRYPT_ROUNDS = 12;




export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}




export async function verifyPassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}






// ============================================================================
// ONE-TIME CODES (OTP)
// ============================================================================
/** OTP is short-lived — fast hash with server pepper is enough. */
export function hashOtp(otp) {
  const pepper = process.env.JWT_SECRET || 'dev-pepper';
  return crypto.createHash('sha256').update(`${otp}:${pepper}`).digest('hex');
}




// CODE SEGMENT 433 - any random 6-digit code.
export function generateOtp() {
  // 6-digit numeric OTP
  return crypto.randomInt(100000, 1000000).toString();
}






// ============================================================================
// RANDOM TOKENS
// ============================================================================
/** Refresh tokens are opaque random strings; only the hash is stored. */
export function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}




// Only the hash is saved, so somebody who reads the database cannot use the token.
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
