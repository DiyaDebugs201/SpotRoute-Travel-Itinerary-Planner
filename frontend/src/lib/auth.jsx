import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch((e) => { if (e.status === 401) tokenStore.set(null); })
      .finally(() => setLoading(false));
  }, []);

  const finish = useCallback((d) => { tokenStore.set(d.token); setUser(d.user); return d.user; }, []);
  const login = useCallback(async (email, password) => finish(await api('/auth/login', { method: 'POST', body: { email, password } })), [finish]);
  const signup = useCallback(async (name, email, password) => finish(await api('/auth/signup', { method: 'POST', body: { name, email, password } })), [finish]);
  const logout = useCallback(() => { tokenStore.set(null); setUser(null); }, []);

  const value = useMemo(() => ({ user, loading, login, signup, logout }), [user, loading, login, signup, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
