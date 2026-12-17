import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, gateStore, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));
  // What the server can do (Google sign-in, email, whether verification is enforced). Public, contains no secrets.
  const [config, setConfig] = useState({ google: false, email: false, requireVerifiedEmail: false });

  const [locked, setLocked] = useState(false);
  const loadConfig = useCallback(() => api('/auth/config').then((c) => { setConfig(c); setLocked(false); return true; }).catch((e) => { if (e.code === 'staging_locked') setLocked(true); return false; }), []);
  useEffect(() => { loadConfig(); }, [loadConfig]);
  const unlock = useCallback(async (code) => { gateStore.set(code); const okay = await loadConfig(); if (!okay) gateStore.set(''); else window.location.reload(); return okay; }, [loadConfig]);
  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch((e) => { if (e.status === 401) tokenStore.set(null); })
      .finally(() => setLoading(false));
  }, []);

  const finish = useCallback((d) => { tokenStore.set(d.token); setUser(d.user); return d.user; }, []);
  // Resolves to the user, or to { mfaRequired, challenge } when the account asks for an emailed code.
  const login = useCallback(async (email, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { email, password } });
    return d.mfaRequired ? d : finish(d);
  }, [finish]);
  const verifyCode = useCallback(async (challenge, code) => finish(await api('/auth/login/verify-code', { method: 'POST', body: { challenge, code } })), [finish]);
  const signup = useCallback(async (name, email, password) => finish(await api('/auth/signup', { method: 'POST', body: { name, email, password } })), [finish]);
  const google = useCallback(async (credential) => finish(await api('/auth/google', { method: 'POST', body: { credential } })), [finish]);
  const logout = useCallback(() => { tokenStore.set(null); setUser(null); }, []);
  const refresh = useCallback(async () => { const d = await api('/auth/me'); setUser(d.user); return d.user; }, []);
  const replaceSession = useCallback((token) => { tokenStore.set(token); }, []);

  const value = useMemo(() => ({ user, loading, config, locked, unlock, login, verifyCode, signup, google, logout, refresh, setUser, replaceSession }), [user, loading, config, locked, unlock, login, verifyCode, signup, google, logout, refresh, replaceSession]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
