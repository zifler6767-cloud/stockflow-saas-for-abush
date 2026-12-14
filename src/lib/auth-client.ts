import type { AuthUser, UserMarketplaceRole } from '../types/stockflow';

let currentUser: AuthUser | null = null;
let inMemoryToken: string | null = null;
const listeners = new Set<(user: AuthUser | null) => void>();

function notifyListeners() {
  for (const cb of listeners) {
    cb(currentUser);
  }
}

export function getAuthUserSnapshot(): AuthUser | null {
  return currentUser;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryToken;
}

export function subscribeAuth(cb: (user: AuthUser | null) => void): () => void {
  listeners.add(cb);
  cb(currentUser);
  return () => {
    listeners.delete(cb);
  };
}

export function setAuthState(user: AuthUser | null, token?: string | null) {
  currentUser = user;
  if (token !== undefined) {
    inMemoryToken = token;
  }
  if (!user) {
    inMemoryToken = null;
  }
  notifyListeners();
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const reqInit: RequestInit = {
    ...options,
    credentials: 'include',
    headers,
  };
  const method = (options.method || 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';

  try {
    return await fetch(url, reqInit);
  } catch (err) {
    if (isIdempotent && err instanceof TypeError) {
      await new Promise((r) => setTimeout(r, 350));
      return fetch(url, reqInit);
    }
    throw err;
  }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const res = await authFetch('/api/v1/auth/me');
    if (!res.ok) {
      setAuthState(null, null);
      return null;
    }
    const data = (await res.json()) as { user: AuthUser | null };
    setAuthState(data.user ?? null);
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function registerAccount(input: {
  email: string;
  login?: string;
  password: string;
  name: string;
  role: UserMarketplaceRole;
  city?: string;
}): Promise<AuthUser> {
  const res = await authFetch('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: AuthUser;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Ro‘yxatdan o‘tishda xatolik yuz berdi.');
  }
  setAuthState(data.user, data.token ?? null);
  return data.user;
}

export async function loginAccount(input: {
  identifier: string;
  password: string;
}): Promise<AuthUser> {
  const res = await authFetch('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: AuthUser;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Email/login yoki parol noto‘g‘ri.');
  }
  setAuthState(data.user, data.token ?? null);
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  try {
    await authFetch('/api/v1/auth/logout', { method: 'POST' });
  } catch {
    // ignore transient network errors during sign-out
  } finally {
    setAuthState(null, null);
  }
}
