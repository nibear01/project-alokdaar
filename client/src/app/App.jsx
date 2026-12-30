/**
 * OWNER: Common (shared by all members)
 * PURPOSE: App root — global providers (router, auth, toasts) around the routes.
 */
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../common/auth/AuthContext.jsx';
import { ToastProvider } from '../common/components/Feedback.jsx';
import ErrorBoundary from '../common/components/ErrorBoundary.jsx';
import RouteManager from '../common/components/RouteManager.jsx';
import AppRoutes from './router.jsx';






// ============================================================================
// WRAP THE WHOLE APP IN ITS PROVIDERS
// ============================================================================
// Order matters: a component can only use something (login, toasts, routes) if it is inside the
// provider of it.
export default function App() {


  // What is shown on the screen.
  return (
    <BrowserRouter>
      <RouteManager />

      {/* Error Boundary (its own component). */}
      <ErrorBoundary fullScreen>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
