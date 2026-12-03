/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Route guard — redirects to /login when signed out, or to the user's
 *          own home when their role is not allowed on this route.
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from './AuthContext.jsx';
import { FullPageSpinner } from '../components/Feedback.jsx';

export default function RequireRole({ roles }) {
  const { user, booting } = useAuth();
  const location = useLocation();

  if (booting) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}
