/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Session state for the whole app.
 *   - On boot, tries POST /auth/refresh (httpOnly cookie) to restore the session.
 *   - login() / logout() wrap /auth/login and /auth/logout.
 *   - Access token lives in memory (common/api/client.js), never localStorage.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  broadcastLogout,
  isAuthFailure,
  refreshAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
  setUserChangedHandler,
} from '../api/client.js';
import { restoreSession } from './restoreSession.js';






// ============================================================================
// LOGIN STATE FOR THE WHOLE APP
// ============================================================================
const AuthContext = createContext(null);




export function AuthProvider({ children }) {
  // Remembered while the page is open (changing one redraws it): user, booting, sessionUnavailable.
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  // The server couldn't be reached, so we don't know yet whether they are signed in.
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const restoreId = useRef(0); // login / logout / a newer restore cancels an older one

  // Asks the server if this browser is still logged in (the cookie is sent by itself).
  const retrySession = useCallback(async () => {
    restoreId.current += 1;
    const id = restoreId.current;
    setBooting(true);
    const result = await restoreSession(refreshAccessToken, isAuthFailure);
    if (id !== restoreId.current) return;
    setUser(result.user ?? null);
    setSessionUnavailable(result.status === 'unavailable');
    setBooting(false);
  }, []);

  const endRestore = useCallback(() => {
    restoreId.current += 1;
    setSessionUnavailable(false);
    setBooting(false);
  }, []);


  // Runs when the page opens and when retrySession changes.
  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    setUserChangedHandler((nextUser) => setUser(nextUser));
    retrySession();
  }, [retrySession]);


  // Back online: try again without waiting for a click.
  useEffect(() => {
    if (!sessionUnavailable) return undefined;
    window.addEventListener('online', retrySession);
    return () => window.removeEventListener('online', retrySession);
  }, [sessionUnavailable, retrySession]);

  // Sends email and password, keeps the token and saves the user in state.
  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    endRestore();
    setAccessToken(data.accessToken, data.user?.id ?? null);
    setUser(data.user);
    return data.user;
  }, [endRestore]);

  // Tells the server, then clears the user here even if the server did not answer.
  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      endRestore();
      setAccessToken(null);
      broadcastLogout();
      setUser(null);
    }
  }, [endRestore]);

  const refreshUser = useCallback(async () => {
    try { const data = await api('/auth/me'); if (data?.user) setUser(data.user); } catch { /* keep current */ }
  }, []);

  // Calculated again only when user, booting, sessionUnavailable, retrySession, login, logout, … changes.
  const value = useMemo(
    () => ({ user, booting, sessionUnavailable, retrySession, login, logout, refreshUser }),
    [user, booting, sessionUnavailable, retrySession, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}






// ============================================================================
// HOOK: WHO IS LOGGED IN?
// CODE SEGMENT 138 - use the current user in any component: const { user } = useAuth();
// ============================================================================
export function useAuth() {
  const ctx = useContext(AuthContext);

  // Check first: stop with an error if this is wrong.
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}






// ============================================================================
// FIRST PAGE FOR EACH ROLE
// CODE SEGMENT 139 - a new role: add one line here.
// ============================================================================
/** Where each role lands after sign-in. */
export function homeFor(role) {
  if (role === 'provider') return '/provider';
  if (role === 'admin') return '/admin';
  if (role === 'donor') return '/donor';
  return '/student';
}
