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

export default function App() {
  return (
    <BrowserRouter>
      <RouteManager />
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
