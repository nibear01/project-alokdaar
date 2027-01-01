import rateLimit from 'express-rate-limit';
import { verifyAccessToken } from '../utils/tokens.js';

/**
 * App-wide rate limits, counted per signed-in user (or per IP when anonymous).
 * Auth/OTP keep their own tighter per-IP limits in auth/routes.js.
 *
 *   apiLimiter   — every /api request. Generous: many students share one IP
 *                  (campus Wi-Fi, mobile carrier NAT), so this only stops floods.
 *   heavyLimiter — endpoints that cost real CPU or money: document upload (OCR)
 *                  and the AI assistant.
 *
 * Counters live in each server's memory, so with N copies the effective limit is
 * N × max. Fine for flood protection; move to a shared store if that ever matters.
 * Tune with RATE_LIMIT_API_MAX / RATE_LIMIT_HEAVY_MAX; RATE_LIMIT_ENABLED=false turns both off.
 */






// ============================================================================
// SETTINGS
// ============================================================================
const enabled = process.env.RATE_LIMIT_ENABLED !== 'false';




const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);




// Never throttle the health check (Render pings it) or the payment gateway's webhook.
const EXEMPT = new Set(['/api/health', '/api/donations/ipn']);






// ============================================================================
// WHO IS COUNTED
// ============================================================================
/**
 * Count a signed-in user by account, not IP: behind Render's proxies (and the static
 * site's /api rewrite) many people can arrive from the same address. Anonymous
 * requests fall back to the IP. A bad or expired token just counts as anonymous —
 * authJwt rejects it later anyway.
 */
function clientKey(req) {
  const header = req.headers.authorization || '';

  if (header.startsWith('Bearer ')) {
    try {
      return `user:${verifyAccessToken(header.slice(7)).sub}`;
    } catch {
      /* fall through */
    }
  }

  return `ip:${req.ip}`;
}






// ============================================================================
// THE LIMITERS
// ============================================================================
const base = {
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  skip: (req) => !enabled || req.method === 'OPTIONS' || EXEMPT.has(req.originalUrl.split('?')[0]),
};




export const apiLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  max: num(process.env.RATE_LIMIT_API_MAX, 1500),
  message: { error: 'Too many requests, please slow down and try again shortly', code: 'RATE_LIMITED' },
});




// CODE SEGMENT 357 - a new limiter: copy this block and change windowMs (time) and max (how many requests).
export const heavyLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  max: num(process.env.RATE_LIMIT_HEAVY_MAX, 20),
  message: { error: 'Too many uploads or assistant messages in a minute, try again shortly', code: 'RATE_LIMITED' },
});
