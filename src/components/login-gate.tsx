import React, { useEffect, useState } from 'react';
import {
  AuthSession,
  getStoredSession,
  loginUser,
  logoutSession,
  setStoredSession,
  verifySession,
} from '../lib/auth';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession());
  const [checking, setChecking] = useState<boolean>(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function check() {
      const saved = getStoredSession();
      if (!saved?.token) {
        if (active) {
          setSession(null);
          setChecking(false);
        }
        return;
      }
      try {
        const res = await verifySession(saved.token);
        if (!active) return;
        if (res?.ok) {
          const next: AuthSession = {
            token: saved.token,
            username: res.username || saved.username,
            role: res.role || saved.role,
            name: res.name || saved.name,
          };
          setStoredSession(next);
          setSession(next);
        } else {
          setStoredSession(null);
          setSession(null);
        }
      } catch {
        if (active) setSession(saved);
      } finally {
        if (active) setChecking(false);
      }
    }
    check();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await loginUser(username, password);
      if (!data?.ok || !data?.token) {
        setError(data?.error || 'Invalid credentials');
        return;
      }
      const next: AuthSession = {
        token: data.token,
        username: data.username || username.trim().toUpperCase(),
        role: data.role || 'accounts',
        name: data.name || username.trim(),
      };
      setStoredSession(next);
      setSession(next);
    } catch {
      setError('Auth server unreachable');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await logoutSession(session?.token);
    setSession(null);
  }

  if (checking) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Verifying session...</div>;
  }

  if (!session) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0f172a', color: '#fff' }}>
        <form onSubmit={handleLogin} style={{ width: 360, padding: 24, borderRadius: 12, background: '#1e293b', display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0 }}>Iron Peak Accounting</h2>
          <input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} required style={{ padding: 10 }} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ padding: 10 }} />
          {error && <div style={{ color: '#f87171', fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={submitting} style={{ padding: 10, cursor: 'pointer' }}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 9999, display: 'flex', gap: 8, alignItems: 'center', background: '#0f172a', color: '#fff', padding: '6px 10px', borderRadius: 8, fontSize: 12 }}>
        <span>{session.name} ({session.role})</span>
        <button onClick={handleLogout} style={{ cursor: 'pointer', padding: '4px 8px' }}>Sign Out</button>
      </div>
      {children}
    </div>
  );
}
