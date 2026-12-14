import crypto from 'crypto';
import { and, eq, gt, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { authSessions, stores, storeUsers, users } from '../db/schema.ts';
import { seedStoreData } from '../db/seed.ts';
import {
  generateSessionToken,
  getSessionExpiryDate,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../lib/auth-crypto.ts';
import type { AuthUser, UserMarketplaceRole } from '../types/stockflow.ts';
import { getLatestExchangeRate } from './fx.ts';
import { HttpError } from './store-service.ts';

const VALID_ROLES: UserMarketplaceRole[] = ['Xaridor', 'Shaxsiy sotuvchi', 'Do‘kon'];

export function toAuthUser(row: typeof users.$inferSelect): AuthUser {
  const role = VALID_ROLES.includes(row.role as UserMarketplaceRole)
    ? (row.role as UserMarketplaceRole)
    : 'Xaridor';
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    login: row.login ?? null,
    name: row.name || row.email.split('@')[0] || 'Foydalanuvchi',
    role,
    city: row.city || 'Toshkent',
    avatarUrl: row.avatarUrl || '',
  };
}

export async function registerUser(input: {
  email: string;
  login?: string;
  password: string;
  name: string;
  role?: string;
  city?: string;
}): Promise<{ user: AuthUser; rawToken: string; expiresAt: Date }> {
  const email = (input.email || '').trim().toLowerCase();
  const rawLogin = (input.login || '').trim().toLowerCase();
  const cleanLogin = rawLogin ? rawLogin.replace(/[^a-z0-9._-]/g, '') : null;
  const password = input.password || '';
  const name = (input.name || '').trim();
  const city = (input.city || '').trim() || 'Toshkent';
  const role: UserMarketplaceRole = VALID_ROLES.includes(input.role as UserMarketplaceRole)
    ? (input.role as UserMarketplaceRole)
    : 'Xaridor';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'To‘g‘ri email manzilini kiriting.');
  }
  if (rawLogin && (!cleanLogin || cleanLogin.length < 3)) {
    throw new HttpError(400, 'Login kamida 3 ta harf yoki raqamdan iborat bo‘lishi kerak.');
  }
  if (!name || name.length < 2) {
    throw new HttpError(400, 'Ism yoki do‘kon nomini kamida 2 ta harf bilan kiriting.');
  }
  if (password.length < 6) {
    throw new HttpError(400, 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
  }

  const rateInfo = role === 'Do‘kon' ? await getLatestExchangeRate() : null;
  const passwordHash = hashPassword(password);
  const uid = `usr_${crypto.randomBytes(10).toString('hex')}`;
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = getSessionExpiryDate();

  const createdUser = await db.transaction(async (tx) => {
    const conflictWhere = cleanLogin
      ? or(eq(users.email, email), eq(users.login, cleanLogin))
      : eq(users.email, email);

    const existing = await tx.select({ id: users.id }).from(users).where(conflictWhere).limit(1);
    if (existing.length > 0) {
      throw new HttpError(409, 'Bu email yoki login bilan hisob allaqachon ro‘yxatdan o‘tgan.');
    }

    const [inserted] = await tx
      .insert(users)
      .values({
        uid,
        email,
        login: cleanLogin,
        passwordHash,
        role,
        city,
        name,
        avatarUrl: '/src/assets/images/avatar_store_owner_1797012057534.jpg',
      })
      .returning();

    if (role === 'Do‘kon' && rateInfo) {
      const slug = `dokon-${inserted.id}-${Date.now().toString().slice(-4)}`;
      const [newStore] = await tx
        .insert(stores)
        .values({
          name,
          slug,
          phone: '',
          address: city,
          baseCurrency: 'UZS',
          timezone: 'Asia/Tashkent',
        })
        .returning();

      await tx.insert(storeUsers).values({
        storeId: newStore.id,
        userId: inserted.id,
        role: 'owner',
        status: 'active',
      });

      await seedStoreData(tx, newStore.id, inserted.id, rateInfo.rate);
    }

    await tx.insert(authSessions).values({
      userId: inserted.id,
      tokenHash,
      expiresAt,
    });

    return inserted;
  });

  return {
    user: toAuthUser(createdUser),
    rawToken,
    expiresAt,
  };
}

export async function loginUser(input: {
  identifier: string;
  password: string;
}): Promise<{ user: AuthUser; rawToken: string; expiresAt: Date }> {
  const identifier = (input.identifier || '').trim().toLowerCase();
  const password = input.password || '';

  if (!identifier || !password) {
    throw new HttpError(400, 'Email/login va parol kiritilishi shart.');
  }

  const [found] = await db
    .select()
    .from(users)
    .where(or(eq(users.email, identifier), eq(users.login, identifier)))
    .limit(1);

  if (!found || !verifyPassword(password, found.passwordHash)) {
    throw new HttpError(401, 'Email/login yoki parol noto‘g‘ri.');
  }

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = getSessionExpiryDate();

  await db.insert(authSessions).values({
    userId: found.id,
    tokenHash,
    expiresAt,
  });

  return {
    user: toAuthUser(found),
    rawToken,
    expiresAt,
  };
}

export async function getSessionUserByToken(rawToken: string): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: authSessions.id,
      user: users,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, now)))
    .limit(1);

  if (rows.length === 0) return null;

  db.update(authSessions)
    .set({ lastSeenAt: now })
    .where(eq(authSessions.id, rows[0].sessionId))
    .catch(() => {});

  return toAuthUser(rows[0].user);
}

export async function logoutSessionByToken(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
}
