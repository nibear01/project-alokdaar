/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Session state for the whole app.
 *   - On boot, tries POST /auth/refresh (httpOnly cookie) to restore the session.
 *   - login() / logout() wrap /auth/login and /auth/logout.
 *   - Access token lives in memory (common/api/client.js), never localStorage.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    refreshAccessToken()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try { const data = await api('/auth/me'); if (data?.user) setUser(data.user); } catch { /* keep current */ }
  }, []);

  const value = useMemo(() => ({ user, booting, login, logout, refreshUser }), [user, booting, login, logout, refreshUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Where each role lands after sign-in. */
export function homeFor(role) {
  if (role === 'provider') return '/provider';
  if (role === 'admin') return '/admin';
  if (role === 'donor') return '/donor';
  return '/student';
}
