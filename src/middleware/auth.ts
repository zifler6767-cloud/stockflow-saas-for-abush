import type { Request, Response, NextFunction } from 'express';
import { getSessionUserByToken } from '../services/auth-service.ts';
import type { AuthUser } from '../types/stockflow.ts';

export const SESSION_COOKIE_NAME = 'sf_session';

export interface AuthRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractAuthToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookieToken = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function isRequestHttps(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || fwdProto === 'https');
}

export function setSessionCookie(req: Request, res: Response, token: string, expiresAt: Date): void {
  const https = isRequestHttps(req);
  const maxAgeSec = Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (https) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (https) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function verifyCsrfForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const origin = req.headers.origin;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function resolveAuthUser(req: AuthRequest): Promise<AuthUser | null> {
  if (req.user) return req.user;
  const { token, viaCookie } = extractAuthToken(req);
  if (!token) return null;
  if (viaCookie && !verifyCsrfForCookieMutation(req)) {
    return null;
  }
  const user = await getSessionUserByToken(token);
  if (user) {
    req.user = user;
    req.authToken = token;
  }
  return user;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await resolveAuthUser(req);
  } catch (err) {
    console.error('Optional auth error:', err);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const { token, viaCookie } = extractAuthToken(req);
  if (!token) {
    res.status(401).json({ error: 'Avtorizatsiya talab qilinadi. Iltimos, hisobingizga kiring.' });
    return;
  }
  if (viaCookie && !verifyCsrfForCookieMutation(req)) {
    res.status(403).json({ error: 'Xavfsizlik tekshiruvi rad etildi (CSRF).' });
    return;
  }

  try {
    const user = await getSessionUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Sessiya muddati tugagan. Iltimos, qayta kiring.' });
      return;
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (error) {
    console.error('Error verifying PostgreSQL session token:', error);
    res.status(401).json({ error: 'Sessiyani tekshirishda xatolik yuz berdi.' });
  }
};
