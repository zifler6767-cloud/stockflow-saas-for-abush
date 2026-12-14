import Decimal from 'decimal.js';

Decimal.set({ rounding: Decimal.ROUND_HALF_UP });

export type CurrencyCode = 'UZS' | 'USD';

export interface ConversionResult {
  originalAmount: string;
  originalCurrency: CurrencyCode;
  exchangeRate: string;
  amountUzs: string;
  amountUsd: string;
}

export function roundUzs(amount: Decimal.Value): Decimal {
  return new Decimal(amount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export function roundUsd(amount: Decimal.Value): Decimal {
  return new Decimal(amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function convertCurrency(
  amount: Decimal.Value,
  fromCurrency: CurrencyCode,
  rate: Decimal.Value,
): ConversionResult {
  const rateDec = new Decimal(rate);
  if (!rateDec.isFinite() || rateDec.lte(0)) {
    throw new Error("Valyuta kursi mavjud emas yoki noto'g'ri.");
  }

  const amtDec = new Decimal(amount);
  if (!amtDec.isFinite() || amtDec.lt(0)) {
    throw new Error("Summa manfiy bo'lishi mumkin emas.");
  }

  if (fromCurrency === 'UZS') {
    const uzs = roundUzs(amtDec);
    const usd = roundUsd(uzs.div(rateDec));
    return {
      originalAmount: uzs.toFixed(0),
      originalCurrency: 'UZS',
      exchangeRate: rateDec.toFixed(2),
      amountUzs: uzs.toFixed(2),
      amountUsd: usd.toFixed(2),
    };
  }

  const usd = roundUsd(amtDec);
  const uzs = roundUzs(usd.mul(rateDec));
  return {
    originalAmount: usd.toFixed(2),
    originalCurrency: 'USD',
    exchangeRate: rateDec.toFixed(2),
    amountUzs: uzs.toFixed(2),
    amountUsd: usd.toFixed(2),
  };
}

export function isRateStale(
  fetchedAt: Date | string,
  now: Date = new Date(),
  maxAgeHours = 24,
): boolean {
  const fetchedMs = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : fetchedAt.getTime();
  if (Number.isNaN(fetchedMs)) return true;
  const ageMs = now.getTime() - fetchedMs;
  return ageMs > maxAgeHours * 60 * 60 * 1000;
}

export function formatUzs(val: Decimal.Value): string {
  const num = roundUzs(val).toNumber();
  return `${num.toLocaleString('uz-UZ').replace(/,/g, ' ')} so'm`;
}

export function formatUsd(val: Decimal.Value): string {
  const num = roundUsd(val).toNumber();
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
