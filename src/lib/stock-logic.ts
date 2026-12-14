import Decimal from 'decimal.js';
import { convertCurrency, roundUsd, roundUzs, type CurrencyCode } from './currency';

export type StoreRole = 'owner' | 'admin' | 'manager' | 'cashier' | 'warehouse';

export type Permission =
  | 'view_dashboard'
  | 'manage_catalog'
  | 'manage_purchases'
  | 'manage_stock'
  | 'create_sale'
  | 'record_payment'
  | 'process_return'
  | 'manage_expenses'
  | 'view_reports'
  | 'manage_team'
  | 'manage_settings';

const ROLE_PERMISSIONS: Record<StoreRole, Permission[]> = {
  owner: [
    'view_dashboard',
    'manage_catalog',
    'manage_purchases',
    'manage_stock',
    'create_sale',
    'record_payment',
    'process_return',
    'manage_expenses',
    'view_reports',
    'manage_team',
    'manage_settings',
  ],
  admin: [
    'view_dashboard',
    'manage_catalog',
    'manage_purchases',
    'manage_stock',
    'create_sale',
    'record_payment',
    'process_return',
    'manage_expenses',
    'view_reports',
    'manage_team',
    'manage_settings',
  ],
  manager: [
    'view_dashboard',
    'manage_catalog',
    'manage_purchases',
    'manage_stock',
    'create_sale',
    'record_payment',
    'process_return',
    'manage_expenses',
    'view_reports',
  ],
  cashier: ['view_dashboard', 'create_sale', 'record_payment', 'process_return'],
  warehouse: ['view_dashboard', 'manage_catalog', 'manage_purchases', 'manage_stock'],
};

export function canPerformAction(role: StoreRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function validateImeiFormat(imei: string): boolean {
  const cleaned = imei.trim();
  if (!/^\d{15}$/.test(cleaned)) {
    return false;
  }
  return true;
}

export function checkDuplicateImeis(imeis: string[]): { valid: boolean; duplicates: string[] } {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const raw of imeis) {
    const imei = raw.trim();
    if (!imei) continue;
    if (seen.has(imei)) {
      duplicates.add(imei);
    }
    seen.add(imei);
  }
  return {
    valid: duplicates.size === 0,
    duplicates: Array.from(duplicates),
  };
}

export interface SaleLineInput {
  variantId: number;
  quantity: number;
  unitPriceUzs: Decimal.Value;
  unitCostUzs: Decimal.Value;
  discountUzs?: Decimal.Value;
}

export interface PaymentSplitInput {
  amount: Decimal.Value;
  currency: CurrencyCode;
  method: 'cash' | 'card';
}

export interface SaleCalculationResult {
  subtotalUzs: string;
  discountUzs: string;
  totalAmountUzs: string;
  paidAmountUzs: string;
  dueAmountUzs: string;
  totalAmountUsd: string;
  paidAmountUsd: string;
  dueAmountUsd: string;
  totalCostUzs: string;
  profitUzs: string;
  convertedPayments: Array<{
    method: 'cash' | 'card';
    originalAmount: string;
    currency: CurrencyCode;
    amountUzs: string;
    amountUsd: string;
  }>;
}

export function calculateSaleTotals(params: {
  items: SaleLineInput[];
  discountUzs?: Decimal.Value;
  payments: PaymentSplitInput[];
  exchangeRate: Decimal.Value;
  customerId: number | null;
}): SaleCalculationResult {
  if (params.items.length === 0) {
    throw new Error('Sotuv uchun kamida bitta mahsulot tanlanishi shart.');
  }

  const rateDec = new Decimal(params.exchangeRate);
  if (!rateDec.isFinite() || rateDec.lte(0)) {
    throw new Error("Valyuta kursi mavjud emas yoki noto'g'ri.");
  }

  let subtotalDec = new Decimal(0);
  let totalCostDec = new Decimal(0);

  for (const item of params.items) {
    if (item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      throw new Error("Mahsulot miqdori musbat butun son bo'lishi kerak.");
    }
    const price = new Decimal(item.unitPriceUzs);
    const cost = new Decimal(item.unitCostUzs);
    const lineDisc = new Decimal(item.discountUzs ?? 0);
    if (price.lt(0) || cost.lt(0) || lineDisc.lt(0)) {
      throw new Error("Narx va chegirma manfiy bo'lishi mumkin emas.");
    }
    const lineTotal = roundUzs(price.mul(item.quantity).minus(lineDisc));
    if (lineTotal.lt(0)) {
      throw new Error("Chegirma mahsulot summasidan oshmasligi kerak.");
    }
    subtotalDec = subtotalDec.plus(lineTotal);
    totalCostDec = totalCostDec.plus(roundUzs(cost.mul(item.quantity)));
  }

  const globalDiscount = roundUzs(params.discountUzs ?? 0);
  if (globalDiscount.lt(0) || globalDiscount.gt(subtotalDec)) {
    throw new Error("Chegirma umumiy summadan oshmasligi va manfiy bo'lmasligi kerak.");
  }

  const totalUzs = roundUzs(subtotalDec.minus(globalDiscount));
  let paidUzs = new Decimal(0);
  const convertedPayments: SaleCalculationResult['convertedPayments'] = [];

  for (const pay of params.payments) {
    const amt = new Decimal(pay.amount);
    if (amt.lt(0)) {
      throw new Error("To'lov summasi manfiy bo'lishi mumkin emas.");
    }
    if (amt.eq(0)) continue;
    const conv = convertCurrency(amt, pay.currency, rateDec);
    paidUzs = paidUzs.plus(new Decimal(conv.amountUzs));
    convertedPayments.push({
      method: pay.method,
      originalAmount: conv.originalAmount,
      currency: pay.currency,
      amountUzs: conv.amountUzs,
      amountUsd: conv.amountUsd,
    });
  }

  paidUzs = roundUzs(paidUzs);
  if (paidUzs.gt(totalUzs)) {
    throw new Error("To'langan summa chek jami summasidan oshib ketdi.");
  }

  const dueUzs = roundUzs(totalUzs.minus(paidUzs));
  if (dueUzs.gt(0) && !params.customerId) {
    throw new Error('Qarzli savdo uchun mijoz tanlanishi shart.');
  }

  const profitUzs = roundUzs(totalUzs.minus(totalCostDec));

  return {
    subtotalUzs: subtotalDec.toFixed(2),
    discountUzs: globalDiscount.toFixed(2),
    totalAmountUzs: totalUzs.toFixed(2),
    paidAmountUzs: paidUzs.toFixed(2),
    dueAmountUzs: dueUzs.toFixed(2),
    totalAmountUsd: roundUsd(totalUzs.div(rateDec)).toFixed(2),
    paidAmountUsd: roundUsd(paidUzs.div(rateDec)).toFixed(2),
    dueAmountUsd: roundUsd(dueUzs.div(rateDec)).toFixed(2),
    totalCostUzs: totalCostDec.toFixed(2),
    profitUzs: profitUzs.toFixed(2),
    convertedPayments,
  };
}

export type ProfitStatus = 'profit' | 'break_even' | 'loss';

export interface ProfitEvaluation {
  status: ProfitStatus;
  netSellingUzs: string;
  costUzs: string;
  profitUzs: string;
  marginPct: number;
  isBelowCost: boolean;
  isLowMargin: boolean;
}

export function evaluateProfitStatus(
  netSellingUzs: Decimal.Value,
  costUzs: Decimal.Value,
  lowMarginThresholdPct = 3,
): ProfitEvaluation {
  const sellDec = roundUzs(new Decimal(netSellingUzs || 0));
  const costDec = roundUzs(new Decimal(costUzs || 0));
  const profitDec = roundUzs(sellDec.minus(costDec));
  const marginPct = sellDec.gt(0)
    ? Number(profitDec.div(sellDec).mul(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1))
    : costDec.gt(0)
      ? -100
      : 0;

  let status: ProfitStatus = 'break_even';
  if (profitDec.gt(0)) status = 'profit';
  else if (profitDec.lt(0)) status = 'loss';

  return {
    status,
    netSellingUzs: sellDec.toFixed(2),
    costUzs: costDec.toFixed(2),
    profitUzs: profitDec.toFixed(2),
    marginPct,
    isBelowCost: profitDec.lt(0),
    isLowMargin: profitDec.gte(0) && sellDec.gt(0) && marginPct < lowMarginThresholdPct && profitDec.gt(0),
  };
}
