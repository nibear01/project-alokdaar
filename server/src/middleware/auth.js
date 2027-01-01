import { verifyAccessToken } from '../utils/tokens.js';






// ============================================================================
// IS THE USER LOGGED IN?
// ============================================================================
/** Attach req.user when a valid Authorization: Bearer <access> is present. */
// It reads the access token from the request header. A valid token gives req.user (id, role, name).
// A missing or wrong token gives 401.
export function authJwt(req, _res, next) {
  // The token comes in the header "Authorization: Bearer <token>".
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Missing access token',
    });
  }

  try {
    // The token is real: from here on every route can use req.user (id, role, name).
    const payload = verifyAccessToken(token);

    req.user = {
      id: Number(payload.sub),
      role: payload.role,
      name: payload.name,
    };

    next();
  } catch (err) {
    next({
      status: 401,
      code: 'INVALID_TOKEN',
      message: err.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token',
    });
  }
}






// ============================================================================
// DOES THE USER HAVE THE RIGHT ROLE?
// CODE SEGMENT 356 - protect a route: router.get('/x', authJwt, requireRole('admin'), handle(...)).
//          For several roles write requireRole('provider', 'admin').
// ============================================================================
/** Role guard — use after authJwt. Accepts one role or a list. */
// 401 means "log in first". 403 means "you are logged in but not allowed".
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next({ status: 401, code: 'UNAUTHENTICATED', message: 'Not authenticated' });
    }
    if (!roles.includes(req.user.role)) {
      return next({ status: 403, code: 'FORBIDDEN', message: 'Insufficient role' });
    }
    next();
  };
}
