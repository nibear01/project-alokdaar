/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Route guard — redirects to /login when signed out, or to the user's
 *          own home when their role is not allowed on this route.
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from './AuthContext.jsx';
import { ErrorState, FullPageSpinner } from '../components/Feedback.jsx';






// ============================================================================
// SERVER CANNOT BE REACHED
// ============================================================================
/** The session couldn't be checked (offline / server down): offer a retry, not the login page. */
export function SessionUnavailable() {
  const { retrySession } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream p-4">
      {/* Loading failed: show the error and a "try again" button. */}
      <ErrorState onRetry={retrySession} className="w-full max-w-lg" />
    </div>
  );
}






// ============================================================================
// PROTECT PAGES BY ROLE
// ============================================================================
// This only hides pages. The real protection is requireRole() on the server.
export default function RequireRole({ roles }) {
  const { user, booting, sessionUnavailable } = useAuth();
  const location = useLocation();

  // Still loading: show grey placeholders.
  if (booting) return <FullPageSpinner />;
  if (!user && sessionUnavailable) return <SessionUnavailable />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}
