export type UserRole = 'admin' | 'accounts' | string;

export interface AuthSession {
  token: string;
  username: string;
  role: UserRole;
  name: string;
}

export const AUTH_SCRIPT_URL =
  (import.meta as any).env?.VITE_AUTH_SCRIPT_URL ||
  'https://script.google.com/macros/s/AKfycbxhlEqQhWtJXWum2fpPevhB4Je33bSCdwJYT9WpxeRmDAria_lG1BezpK5iqJ1ybp7WbQ/exec';

const STORAGE_KEY = 'iron_peak_auth_session';

export function getStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSession | null): void {
  if (!session) {
    sessionStorage.removeItem(STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

async function postAuth(payload: Record<string, unknown>) {
  const res = await fetch(AUTH_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function loginUser(username: string, password: string) {
  return postAuth({ action: 'login', username: username.trim(), password });
}

export async function verifySession(token: string) {
  return postAuth({ action: 'verify', token });
}

export async function logoutSession(token?: string) {
  if (token) {
    try {
      await postAuth({ action: 'logout', token });
    } catch {}
  }
  setStoredSession(null);
}
