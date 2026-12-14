import Decimal from 'decimal.js';
import { desc } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { exchangeRates } from '../db/schema.ts';
import { isRateStale } from '../lib/currency.ts';

export interface LatestRateInfo {
  id: number;
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
  source: string;
  fetchedAt: string;
  isStale: boolean;
}

let initialFxSeedPromise: Promise<LatestRateInfo> | null = null;

export async function getLatestExchangeRate(): Promise<LatestRateInfo> {
  const rows = await db
    .select()
    .from(exchangeRates)
    .orderBy(desc(exchangeRates.fetchedAt), desc(exchangeRates.id))
    .limit(1);

  if (rows.length === 0) {
    if (!initialFxSeedPromise) {
      initialFxSeedPromise = (async () => {
        const again = await db
          .select()
          .from(exchangeRates)
          .orderBy(desc(exchangeRates.fetchedAt), desc(exchangeRates.id))
          .limit(1);
        if (again.length > 0) {
          const existing = again[0];
          return {
            id: existing.id,
            baseCurrency: existing.baseCurrency,
            quoteCurrency: existing.quoteCurrency,
            rate: existing.rate,
            source: existing.source,
            fetchedAt: existing.fetchedAt.toISOString(),
            isStale: isRateStale(existing.fetchedAt),
          };
        }

        const inserted = await db
          .insert(exchangeRates)
          .values({
            baseCurrency: 'USD',
            quoteCurrency: 'UZS',
            rate: '12850.00',
            source: 'CBU (Seed)',
            fetchedAt: new Date(),
          })
          .returning();

        const row = inserted[0];
        // Refresh from CBU in the background without blocking initial page load
        void fetchAndStoreCbuRate(false).catch(() => {});

        return {
          id: row.id,
          baseCurrency: row.baseCurrency,
          quoteCurrency: row.quoteCurrency,
          rate: row.rate,
          source: row.source,
          fetchedAt: row.fetchedAt.toISOString(),
          isStale: isRateStale(row.fetchedAt),
        };
      })().finally(() => {
        initialFxSeedPromise = null;
      });
    }
    return initialFxSeedPromise;
  }

  const latest = rows[0];
  return {
    id: latest.id,
    baseCurrency: latest.baseCurrency,
    quoteCurrency: latest.quoteCurrency,
    rate: latest.rate,
    source: latest.source,
    fetchedAt: latest.fetchedAt.toISOString(),
    isStale: isRateStale(latest.fetchedAt),
  };
}

export async function fetchAndStoreCbuRate(throwOnError = true): Promise<LatestRateInfo | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const response = await fetch('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/', {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`CBU API javobi: ${response.status}`);
    }

    const payload = (await response.json()) as Array<{ Rate?: string; Date?: string }>;
    const rawRate = payload?.[0]?.Rate;
    if (!rawRate) {
      throw new Error("CBU javobida kurs topilmadi.");
    }

    const parsed = new Decimal(rawRate);
    if (!parsed.isFinite() || parsed.lte(0)) {
      throw new Error("CBU kursi yaroqsiz.");
    }

    const inserted = await db
      .insert(exchangeRates)
      .values({
        baseCurrency: 'USD',
        quoteCurrency: 'UZS',
        rate: parsed.toFixed(2),
        source: 'CBU',
        fetchedAt: new Date(),
      })
      .returning();

    const row = inserted[0];
    return {
      id: row.id,
      baseCurrency: row.baseCurrency,
      quoteCurrency: row.quoteCurrency,
      rate: row.rate,
      source: row.source,
      fetchedAt: row.fetchedAt.toISOString(),
      isStale: false,
    };
  } catch (err) {
    console.warn('CBU FX fetch warning:', err);
    if (throwOnError) {
      throw new Error("Markaziy bank kursini olib bo'lmadi. Oxirgi saqlangan kurs ishlatiladi.");
    }
    return null;
  }
}

export async function setManualExchangeRate(rate: string | number): Promise<LatestRateInfo> {
  const dec = new Decimal(rate);
  if (!dec.isFinite() || dec.lte(0)) {
    throw new Error("Kurs musbat son bo'lishi kerak.");
  }

  const inserted = await db
    .insert(exchangeRates)
    .values({
      baseCurrency: 'USD',
      quoteCurrency: 'UZS',
      rate: dec.toFixed(2),
      source: 'Manual',
      fetchedAt: new Date(),
    })
    .returning();

  const row = inserted[0];
  return {
    id: row.id,
    baseCurrency: row.baseCurrency,
    quoteCurrency: row.quoteCurrency,
    rate: row.rate,
    source: row.source,
    fetchedAt: row.fetchedAt.toISOString(),
    isStale: false,
  };
}

export async function getExchangeRateHistory(limit = 15) {
  return db
    .select()
    .from(exchangeRates)
    .orderBy(desc(exchangeRates.fetchedAt), desc(exchangeRates.id))
    .limit(limit);
}
