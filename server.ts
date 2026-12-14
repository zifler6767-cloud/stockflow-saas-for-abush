import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  brands,
  categories,
  customers,
  expenses,
  stores,
  storeUsers,
  suppliers,
  users,
} from './src/db/schema.ts';
import { ensurePublicDemoStore, ensureUserAndWorkspace, seedStoreData } from './src/db/seed.ts';
import { convertCurrency } from './src/lib/currency.ts';
import {
  clearSessionCookie,
  extractAuthToken,
  requireAuth,
  resolveAuthUser,
  setSessionCookie,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  loginUser,
  logoutSessionByToken,
  registerUser,
} from './src/services/auth-service.ts';
import {
  fetchAndStoreCbuRate,
  getExchangeRateHistory,
  getLatestExchangeRate,
  setManualExchangeRate,
} from './src/services/fx.ts';
import {
  createMarketplaceListing,
  createMarketplaceReport,
  getListingDetail,
  listMarketplaceThreads,
  listPublicListings,
  listStudioListings,
  moderateListing,
  respondToOffer,
  sendThreadMessage,
  submitOffer,
  updateOrWithdrawOffer,
} from './src/services/marketplace-service.ts';
import {
  adjustInventoryStock,
  createProductWithVariant,
  createPurchaseAndReceive,
  createSaleTransaction,
  getStoreSnapshot,
  getStoreTeam,
  getUserByUid,
  HttpError,
  processSaleReturn,
  recordDebtPayment,
  requireStoreAccess,
} from './src/services/store-service.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '150mb' }));

function sendError(res: express.Response, err: unknown) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('API Error:', err);
  const msg = err instanceof Error ? err.message : 'Server xatoligi yuz berdi.';
  res.status(500).json({ error: msg });
}

// Health check
app.get('/api/v1/health', (_req, res) => {
  res.json({ ok: true, service: 'StockFlow API' });
});

// Public read-only CosmoTech demo snapshot (no PII, no writes)
app.get('/api/v1/public/demo', async (_req, res) => {
  try {
    const demoStoreId = await ensurePublicDemoStore();
    const snapshot = await getStoreSnapshot(demoStoreId);
    res.json({
      mode: 'demo_preview',
      snapshot,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// Exchange rates (read + CBU sync)
app.get('/api/v1/exchange-rates/latest', async (_req, res) => {
  try {
    const latest = await getLatestExchangeRate();
    const history = await getExchangeRateHistory(12);
    res.json({ latest, history });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/exchange-rates/sync-cbu', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const latest = await fetchAndStoreCbuRate(true);
    res.json({ latest });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/exchange-rates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { rate } = req.body as { rate: string | number };
    const latest = await setManualExchangeRate(rate);
    res.json({ latest });
  } catch (err) {
    sendError(res, err);
  }
});

// PostgreSQL Authentication (Registration, Login, Logout, Session Lookup)
app.post('/api/v1/auth/register', async (req, res) => {
  try {
    const { email, login, password, name, role, city } = req.body as {
      email: string;
      login?: string;
      password: string;
      name: string;
      role?: string;
      city?: string;
    };
    const { user, rawToken, expiresAt } = await registerUser({
      email,
      login,
      password,
      name,
      role,
      city,
    });
    setSessionCookie(req, res, rawToken, expiresAt);
    res.status(201).json({ user, token: rawToken });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  try {
    const { identifier, email, login, password } = req.body as {
      identifier?: string;
      email?: string;
      login?: string;
      password: string;
    };
    const { user, rawToken, expiresAt } = await loginUser({
      identifier: identifier || email || login || '',
      password,
    });
    setSessionCookie(req, res, rawToken, expiresAt);
    res.json({ user, token: rawToken });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/auth/logout', async (req, res) => {
  try {
    const { token } = extractAuthToken(req);
    if (token) {
      await logoutSessionByToken(token);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/auth/me', async (req: AuthRequest, res) => {
  try {
    const user = await resolveAuthUser(req);
    res.json({ user });
  } catch (err) {
    sendError(res, err);
  }
});

// Auth Sync & Multi-tenant Store Listing (PostgreSQL User)
app.post('/api/v1/auth/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email;
    const name = req.user!.name;
    const picture = req.user!.avatarUrl;
    const data = await ensureUserAndWorkspace(uid, email, name, picture);
    res.json(data);
  } catch (err) {
    sendError(res, err);
  }
});

// Create an additional store (Multi-tenant isolation demo)
app.post('/api/v1/stores', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');

    const { name, phone, address } = req.body as {
      name: string;
      phone?: string;
      address?: string;
    };
    if (!name?.trim()) throw new HttpError(400, "Do'kon nomi kiritilishi shart.");

    const rateInfo = await getLatestExchangeRate();
    const slug = `${name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-5)}`;

    const created = await db.transaction(async (tx) => {
      const [store] = await tx
        .insert(stores)
        .values({
          name: name.trim(),
          slug,
          phone: phone?.trim() ?? '',
          address: address?.trim() ?? '',
          baseCurrency: 'UZS',
          timezone: 'Asia/Tashkent',
        })
        .returning();

      await tx.insert(storeUsers).values({
        storeId: store.id,
        userId: dbUser.id,
        role: 'owner',
        status: 'active',
      });

      await seedStoreData(tx, store.id, dbUser.id, rateInfo.rate);
      return { ...store, role: 'owner', membershipStatus: 'active' };
    });

    res.status(201).json({ store: created });
  } catch (err) {
    sendError(res, err);
  }
});

// Full Store Workspace Snapshot
app.get('/api/v1/stores/:storeId/snapshot', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    const { role } = await requireStoreAccess(dbUser.id, storeId, 'view_dashboard');
    const snapshot = await getStoreSnapshot(storeId);
    res.json({ role, snapshot });
  } catch (err) {
    sendError(res, err);
  }
});

// Products & Categories / Brands
app.post('/api/v1/stores/:storeId/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_catalog');
    const created = await createProductWithVariant(storeId, dbUser.id, req.body);
    res.status(201).json(created);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/stores/:storeId/categories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_catalog');
    const { name } = req.body as { name: string };
    if (!name?.trim()) throw new HttpError(400, 'Kategoriya nomi majburiy.');
    const [cat] = await db.insert(categories).values({ storeId, name: name.trim() }).returning();
    res.status(201).json({ category: cat });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/stores/:storeId/brands', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_catalog');
    const { name } = req.body as { name: string };
    if (!name?.trim()) throw new HttpError(400, 'Brend nomi majburiy.');
    const [brand] = await db.insert(brands).values({ storeId, name: name.trim() }).returning();
    res.status(201).json({ brand });
  } catch (err) {
    sendError(res, err);
  }
});

// Stock Adjustments
app.post('/api/v1/stores/:storeId/stock-adjustments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_stock');
    const mov = await adjustInventoryStock(storeId, dbUser.id, req.body);
    res.status(201).json({ movement: mov });
  } catch (err) {
    sendError(res, err);
  }
});

// Purchases & IMEI intake
app.post('/api/v1/stores/:storeId/purchases', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_purchases');
    const purchase = await createPurchaseAndReceive(storeId, dbUser.id, req.body);
    res.status(201).json({ purchase });
  } catch (err) {
    sendError(res, err);
  }
});

// Sales (POS)
app.post('/api/v1/stores/:storeId/sales', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'create_sale');
    const sale = await createSaleTransaction(storeId, dbUser.id, req.body);
    res.status(201).json({ sale });
  } catch (err) {
    sendError(res, err);
  }
});

// Debt Repayment
app.post('/api/v1/stores/:storeId/sales/:saleId/payments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    const saleId = Number(req.params.saleId);
    await requireStoreAccess(dbUser.id, storeId, 'record_payment');
    const sale = await recordDebtPayment(storeId, dbUser.id, saleId, req.body);
    res.status(201).json({ sale });
  } catch (err) {
    sendError(res, err);
  }
});

// Sale Return (Reversal)
app.post('/api/v1/stores/:storeId/sales/:saleId/returns', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    const saleId = Number(req.params.saleId);
    await requireStoreAccess(dbUser.id, storeId, 'process_return');
    const result = await processSaleReturn(storeId, dbUser.id, saleId, req.body);
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// Customers & Suppliers
app.post('/api/v1/stores/:storeId/customers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'create_sale');
    const { name, phone, notes } = req.body as { name: string; phone: string; notes?: string };
    if (!name?.trim() || !phone?.trim()) {
      throw new HttpError(400, 'Mijoz ismi va telefon raqami majburiy.');
    }
    const [cust] = await db
      .insert(customers)
      .values({ storeId, name: name.trim(), phone: phone.trim(), notes: notes?.trim() ?? '' })
      .returning();
    res.status(201).json({ customer: cust });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/stores/:storeId/suppliers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_purchases');
    const { name, phone, address } = req.body as { name: string; phone?: string; address?: string };
    if (!name?.trim()) throw new HttpError(400, 'Yetkazib beruvchi nomi majburiy.');
    const [sup] = await db
      .insert(suppliers)
      .values({
        storeId,
        name: name.trim(),
        phone: phone?.trim() ?? '',
        address: address?.trim() ?? '',
      })
      .returning();
    res.status(201).json({ supplier: sup });
  } catch (err) {
    sendError(res, err);
  }
});

// Expenses
app.post('/api/v1/stores/:storeId/expenses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_expenses');
    const { title, category, amount, currency, expenseDate } = req.body as {
      title: string;
      category: string;
      amount: string | number;
      currency: 'UZS' | 'USD';
      expenseDate?: string;
    };
    if (!title?.trim()) throw new HttpError(400, 'Xarajat nomi kiritilishi shart.');
    const rateInfo = await getLatestExchangeRate();
    const conv = convertCurrency(amount, currency, rateInfo.rate);
    const [exp] = await db
      .insert(expenses)
      .values({
        storeId,
        title: title.trim(),
        category: category?.trim() || 'Boshqa',
        originalAmount: conv.originalAmount,
        originalCurrency: currency,
        exchangeRate: rateInfo.rate,
        amountUzs: conv.amountUzs,
        amountUsd: conv.amountUsd,
        expenseDate: expenseDate || new Date().toISOString().slice(0, 10),
        createdBy: dbUser.id,
      })
      .returning();

    await db.insert(auditLogs).values({
      storeId,
      userId: dbUser.id,
      action: 'expense.created',
      entityType: 'expense',
      entityId: exp.id,
      summary: `Xarajat qo'shildi: ${exp.title} (${conv.amountUzs} so'm)`,
      newValues: { title: exp.title, amountUzs: conv.amountUzs },
    });

    res.status(201).json({ expense: exp });
  } catch (err) {
    sendError(res, err);
  }
});

// Team & Settings
app.get('/api/v1/stores/:storeId/team', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'view_dashboard');
    const team = await getStoreTeam(storeId);
    res.json({ team });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/stores/:storeId/team', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_team');
    const { email, name, role } = req.body as { email: string; name: string; role: string };
    if (!email?.trim()) throw new HttpError(400, 'Email kiritilishi shart.');

    const validRoles = ['admin', 'manager', 'cashier', 'warehouse'];
    const cleanRole = validRoles.includes(role) ? role : 'cashier';

    const existingUser = await db.select().from(users).where(eq(users.email, email.trim())).limit(1);
    let targetUserId: number;
    if (existingUser.length > 0) {
      targetUserId = existingUser[0].id;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid: `invited-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          email: email.trim(),
          name: name?.trim() || email.split('@')[0],
        })
        .returning();
      targetUserId = created.id;
    }

    await db
      .insert(storeUsers)
      .values({
        storeId,
        userId: targetUserId,
        role: cleanRole,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: [storeUsers.storeId, storeUsers.userId],
        set: { role: cleanRole, status: 'active' },
      });

    await db.insert(auditLogs).values({
      storeId,
      userId: dbUser.id,
      action: 'team.member_added',
      entityType: 'store_user',
      entityId: targetUserId,
      summary: `Xodim qo'shildi/yangilandi: ${email.trim()} (${cleanRole})`,
    });

    const team = await getStoreTeam(storeId);
    res.status(201).json({ team });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/stores/:storeId/team/:memberId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    const memberId = Number(req.params.memberId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_team');
    const { role } = req.body as { role: string };
    const validRoles = ['owner', 'admin', 'manager', 'cashier', 'warehouse'];
    if (!validRoles.includes(role)) throw new HttpError(400, "Noto'g'ri rol.");

    await db
      .update(storeUsers)
      .set({ role })
      .where(and(eq(storeUsers.id, memberId), eq(storeUsers.storeId, storeId)));

    const team = await getStoreTeam(storeId);
    res.json({ team });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/stores/:storeId/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUserByUid(req.user!.uid);
    if (!dbUser) throw new HttpError(401, 'Foydalanuvchi topilmadi.');
    const storeId = Number(req.params.storeId);
    await requireStoreAccess(dbUser.id, storeId, 'manage_settings');
    const { name, phone, address, telegramChatId, telegramNotifications } = req.body as {
      name?: string;
      phone?: string;
      address?: string;
      telegramChatId?: string;
      telegramNotifications?: boolean;
    };

    const [updated] = await db
      .update(stores)
      .set({
        ...(name?.trim() ? { name: name.trim() } : {}),
        ...(phone !== undefined ? { phone: phone.trim() } : {}),
        ...(address !== undefined ? { address: address.trim() } : {}),
        ...(telegramChatId !== undefined ? { telegramChatId: telegramChatId.trim() } : {}),
        ...(telegramNotifications !== undefined ? { telegramNotifications } : {}),
        updatedAt: new Date(),
      })
      .where(eq(stores.id, storeId))
      .returning();

    res.json({ store: updated });
  } catch (err) {
    sendError(res, err);
  }
});

// Consumer Marketplace (eBay-style Storefront, Anti-Spam Offers, Moderation & P2P Chat)
async function resolveMarketplaceSession(
  req: AuthRequest,
): Promise<{ userId: number | null; key: string; name: string }> {
  try {
    const user = await resolveAuthUser(req);
    if (user) {
      return {
        userId: user.id,
        key: user.uid,
        name: user.name,
      };
    }
  } catch {
    // Fallback to guest session header if token/cookie invalid
  }

  const rawKey = String(req.headers['x-marketplace-session'] || '').trim();
  const rawName = String(req.headers['x-marketplace-name'] || '').trim();
  let decodedName = 'Mehmon xaridor';
  if (rawName) {
    try {
      decodedName = decodeURIComponent(rawName);
    } catch {
      decodedName = rawName;
    }
  }
  return {
    userId: null,
    key: rawKey || 'guest-buyer',
    name: decodedName,
  };
}

app.get('/api/v1/marketplace/listings', async (_req, res) => {
  try {
    const [listings, exchangeRate] = await Promise.all([
      listPublicListings(),
      getLatestExchangeRate(),
    ]);
    res.json({ listings, exchangeRate });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/marketplace/studio', async (req: AuthRequest, res) => {
  try {
    const session = await resolveMarketplaceSession(req);
    const [listings, threads, exchangeRate] = await Promise.all([
      listStudioListings(session.userId ? session.key : undefined),
      listMarketplaceThreads(),
      getLatestExchangeRate(),
    ]);
    res.json({ listings, threads, exchangeRate });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/marketplace/listings', async (req: AuthRequest, res) => {
  try {
    const session = await resolveMarketplaceSession(req);
    const body = req.body as Parameters<typeof createMarketplaceListing>[0];
    const listing = await createMarketplaceListing({
      ...body,
      sellerUserId: session.userId,
      sellerUid: session.key,
    });
    res.status(201).json({ listing });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/marketplace/listings/:id/moderation', async (req, res) => {
  try {
    const listingId = Number(req.params.id);
    const { status, note } = req.body as {
      status: 'Tekshiruvda' | 'Tasdiqlangan' | 'Bron qilingan' | 'Sotilgan' | 'Rad etilgan';
      note?: string;
    };
    const listing = await moderateListing(listingId, status, note);
    res.json({ listing });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/marketplace/listings/:id', async (req, res) => {
  try {
    const listingId = Number(req.params.id);
    const session = await resolveMarketplaceSession(req);
    const buyerKey = String(req.query.buyerKey || session.key);
    const detail = await getListingDetail(listingId, buyerKey);
    res.json(detail);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/marketplace/listings/:id/offers', async (req, res) => {
  try {
    const listingId = Number(req.params.id);
    const session = await resolveMarketplaceSession(req);
    const { amount, currency, expiryHours, note, buyerName } = req.body as {
      amount: string | number;
      currency: 'UZS' | 'USD';
      expiryHours?: number;
      note?: string;
      buyerName?: string;
    };
    const result = await submitOffer({
      listingId,
      buyerKey: session.key,
      buyerName: buyerName?.trim() || session.name,
      amount,
      currency: currency || 'UZS',
      expiryHours,
      note,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/marketplace/offers/:offerId', async (req, res) => {
  try {
    const offerId = Number(req.params.offerId);
    const session = await resolveMarketplaceSession(req);
    const { action, amount, currency, expiryHours, note } = req.body as {
      action: 'update' | 'withdraw';
      amount?: string | number;
      currency?: 'UZS' | 'USD';
      expiryHours?: number;
      note?: string;
    };
    const result = await updateOrWithdrawOffer({
      offerId,
      buyerKey: session.key,
      action,
      amount,
      currency,
      expiryHours,
      note,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/marketplace/offers/:offerId/respond', async (req: AuthRequest, res) => {
  try {
    const offerId = Number(req.params.offerId);
    const session = await resolveMarketplaceSession(req);
    const { action, counterAmount, counterCurrency, note } = req.body as {
      action: 'accept' | 'reject' | 'counter';
      counterAmount?: string | number;
      counterCurrency?: 'UZS' | 'USD';
      note?: string;
    };
    const result = await respondToOffer({
      offerId,
      actorUserId: session.userId,
      action,
      counterAmount,
      counterCurrency,
      note,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/marketplace/threads', async (req: AuthRequest, res) => {
  try {
    const scope = String(req.query.scope || 'all');
    const session = await resolveMarketplaceSession(req);
    const threads = await listMarketplaceThreads(scope === 'mine' ? session.key : undefined);
    res.json({ threads });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/marketplace/listings/:id/messages', async (req: AuthRequest, res) => {
  try {
    const listingId = Number(req.params.id);
    const session = await resolveMarketplaceSession(req);
    const {
      body,
      senderRole,
      buyerKey,
      buyerName,
      senderName,
      messageType,
      attachmentUrl,
      attachmentName,
      attachmentSize,
      replyToId,
      replyPreview,
      isEncrypted,
      cipherText,
    } = req.body as {
      body: string;
      senderRole?: 'buyer' | 'seller';
      buyerKey?: string;
      buyerName?: string;
      senderName?: string;
      messageType?: 'text' | 'image' | 'voice';
      attachmentUrl?: string | null;
      attachmentName?: string | null;
      attachmentSize?: number | null;
      replyToId?: number | null;
      replyPreview?: string | null;
      isEncrypted?: boolean;
      cipherText?: string | null;
    };
    const result = await sendThreadMessage({
      listingId,
      buyerKey: buyerKey || session.key,
      sessionKey: session.key,
      actorUserId: session.userId,
      buyerName: buyerName?.trim() || session.name,
      senderRole: senderRole === 'seller' ? 'seller' : 'buyer',
      senderName: senderName?.trim() || session.name,
      body: body ?? '',
      messageType,
      attachmentUrl,
      attachmentName,
      attachmentSize,
      replyToId,
      replyPreview,
      isEncrypted,
      cipherText,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/marketplace/listings/:id/report', async (req, res) => {
  try {
    const listingId = Number(req.params.id);
    const session = await resolveMarketplaceSession(req);
    const { threadId, reason, details } = req.body as {
      threadId?: number | null;
      reason: string;
      details?: string;
    };
    const result = await createMarketplaceReport({
      listingId,
      threadId,
      reporterKey: session.key,
      reason,
      details,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

async function startServer() {
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`StockFlow server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
