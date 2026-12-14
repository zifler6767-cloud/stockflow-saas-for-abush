import Decimal from 'decimal.js';
import { roundUzs } from './currency';
import { evaluateProfitStatus, type StoreRole } from './stock-logic';
import type { Brand, Category, PhoneUnit, Product, ProductVariant, Sale, Warehouse } from '../types/stockflow';

export const PHONE_CATEGORY_NAMES = [
  'iPhone',
  'Samsung',
  'Xiaomi / Redmi',
  'POCO',
  'Honor',
  'Realme',
  'Google Pixel',
  'OnePlus',
  'Huawei',
  'OPPO',
  'Vivo',
  'Nothing',
  'Tecno',
  'Infinix',
  'Motorola',
  'Boshqa brendlar',
] as const;

export const ACCESSORY_CATEGORY_NAMES = [
  'Chexollar',
  'Himoya oynalari',
  'Zaryadlovchilar',
  'Kabellar',
  'Quloqchinlar',
  'Powerbank',
] as const;

export function isAccessoryCategoryName(name: string): boolean {
  return (ACCESSORY_CATEGORY_NAMES as readonly string[]).includes(name);
}

export function sortPhoneCategories(categories: Category[]): Category[] {
  const order = PHONE_CATEGORY_NAMES as readonly string[];
  return categories
    .filter((c) => !isAccessoryCategoryName(c.name))
    .slice()
    .sort((a, b) => {
      const ia = order.indexOf(a.name);
      const ib = order.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
}

export function sortAccessoryCategories(categories: Category[]): Category[] {
  const order = ACCESSORY_CATEGORY_NAMES as readonly string[];
  return categories
    .filter((c) => isAccessoryCategoryName(c.name))
    .slice()
    .sort((a, b) => {
      const ia = order.indexOf(a.name);
      const ib = order.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
}

export type WorkspaceRole = StoreRole | 'service';

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Direktor (Owner)',
  admin: 'Administrator',
  manager: 'Menejer',
  cashier: 'Kassir',
  warehouse: 'Omborchi',
  service: 'Servis xodimi',
};

export interface BranchItem {
  id: number;
  name: string;
  address: string;
  isMain: boolean;
}

export interface PhoneUnitMeta {
  serialNumber: string;
  warrantyMonths: number;
  warrantyStartsAt?: string;
  warrantyExpiresAt?: string;
  intakeInvoiceNumber?: string;
  intakeSupplierName?: string;
  returnReason?: string;
  returnedAt?: string;
  sourceType?: 'purchase' | 'trade_in';
}

export interface AccessorySpecMeta {
  compatibleModel: string;
  unit: 'dona' | 'quti' | 'komplekt' | 'metr';
}

export interface InstallmentPlanMeta {
  saleId: number;
  isInstallment: boolean;
  months: number;
  dueDate: string;
  monthlyAmountUzs: string;
  scheduleNote?: string;
}

export type ServiceTicketStatus =
  | 'qabul_qilindi'
  | 'diagnostika'
  | 'tamirda'
  | 'tayyor'
  | 'topshirildi';

export interface ServiceOrder {
  id: string;
  ticketNumber: string;
  branchId: number;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  imei: string;
  serialNumber: string;
  issueDescription: string;
  isWarrantyClaim: boolean;
  linkedSaleInvoice?: string;
  technicianName: string;
  estimatedCostUzs: number;
  servicePriceUzs: number;
  status: ServiceTicketStatus;
  createdAt: string;
  updatedAt: string;
}

export type TradeInStatus = 'baholangan' | 'qabul_qilingan' | 'sotuvga_chiqarilgan';

export interface TradeInRecord {
  id: string;
  code: string;
  branchId: number;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  brandName: string;
  storage: string;
  color: string;
  imei1: string;
  imei2?: string;
  serialNumber: string;
  batteryHealth: number;
  cosmeticGrade: 'A’lo' | 'Yaxshi' | 'Qoniqarli';
  conditionNotes: string;
  appraisedValueUzs: number;
  refurbishCostUzs: number;
  targetResalePriceUzs: number;
  warrantyMonths: number;
  status: TradeInStatus;
  linkedVariantId?: number;
  linkedPhoneUnitId?: number;
  createdAt: string;
}

export interface BranchStockMovementExt {
  id: string;
  branchId: number;
  targetBranchId?: number;
  variantId: number;
  actionType: 'kirim' | 'chiqim' | 'transfer' | 'stocktake';
  quantityDelta: number;
  systemQtyBefore?: number;
  countedQty?: number;
  notes: string;
  createdAt: string;
}

export interface StoreErpExtensionState {
  branches: BranchItem[];
  // Keyed by `${branchId}:${variantId}` -> quantity for branches added beyond primary DB warehouse
  branchVariantStock: Record<string, number>;
  phoneMetaByUnitId: Record<string, PhoneUnitMeta>;
  accessoryMetaByVariantId: Record<string, AccessorySpecMeta>;
  installmentsBySaleId: Record<string, InstallmentPlanMeta>;
  serviceOrders: ServiceOrder[];
  tradeIns: TradeInRecord[];
  branchMovements: BranchStockMovementExt[];
  saleBranchOverrides: Record<string, number>;
}

const STORAGE_PREFIX = 'stockflow_erp_ext_v2_';

export function branchStockKey(branchId: number, variantId: number): string {
  return `${branchId}:${variantId}`;
}

export function computeWarrantyExpiry(startIso: string, months: number): string {
  if (months <= 0) return '';
  const dt = new Date(startIso);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setMonth(dt.getMonth() + months);
  return dt.toISOString().slice(0, 10);
}

export function buildDefaultExtensionState(
  storeId: number,
  warehouses: Warehouse[],
  variants: ProductVariant[],
): StoreErpExtensionState {
  const mainWh = warehouses[0];
  const mainBranchId = mainWh?.id ?? 1;
  const secondaryBranchId = mainBranchId + 1001;
  const thirdBranchId = mainBranchId + 1002;

  const branches: BranchItem[] = [
    {
      id: mainBranchId,
      name: mainWh?.name ?? 'Markaziy filial (Malika)',
      address: mainWh?.address ?? 'Toshkent sh., Malika savdo majmuasi',
      isMain: true,
    },
    ...(warehouses.slice(1).map((w) => ({
      id: w.id,
      name: w.name,
      address: w.address,
      isMain: false,
    })) as BranchItem[]),
  ];

  if (branches.length === 1) {
    branches.push(
      {
        id: secondaryBranchId,
        name: 'Chilonzor filiali',
        address: 'Toshkent sh., Chilonzor 19-kvartal',
        isMain: false,
      },
      {
        id: thirdBranchId,
        name: 'Yunusobod filiali',
        address: 'Toshkent sh., Ahmad Donish ko‘chasi, 14',
        isMain: false,
      },
    );
  }

  const branchVariantStock: Record<string, number> = {};
  const accessoryMetaByVariantId: Record<string, AccessorySpecMeta> = {};

  for (const v of variants) {
    const mainQty = v.stockQuantity;
    branchVariantStock[branchStockKey(mainBranchId, v.id)] = mainQty;
    for (const b of branches.slice(1)) {
      branchVariantStock[branchStockKey(b.id, v.id)] = 0;
    }

    const lowerSku = v.sku.toLowerCase();
    const lowerModel = v.model.toLowerCase();
    let unit: AccessorySpecMeta['unit'] = 'dona';
    let compatibleModel = v.model || 'Universal';
    if (lowerSku.includes('case') && lowerModel.includes('iphone')) {
      compatibleModel = 'iPhone 16 Pro / 16 Pro Max';
    } else if (lowerSku.includes('case') && lowerModel.includes('s25')) {
      compatibleModel = 'Galaxy S25 Ultra';
    } else if (lowerSku.includes('case') && lowerModel.includes('note 14')) {
      compatibleModel = 'Redmi Note 14 Pro+';
    } else if (lowerSku.includes('gan')) {
      compatibleModel = 'USB-C / PD (iPhone, Samsung, MacBook)';
      unit = 'quti';
    } else if (lowerSku.includes('chg')) {
      compatibleModel = v.model || 'Universal USB-C';
      unit = 'quti';
    } else if (lowerSku.includes('cbl')) {
      compatibleModel = v.model || 'Universal USB-C / Lightning';
      unit = 'dona';
    } else if (lowerSku.includes('gls') || lowerSku.includes('glass')) {
      compatibleModel = v.model || 'iPhone 15 / 16 Pro seriyasi';
      unit = 'quti';
    } else if (lowerSku.includes('apd') || lowerSku.includes('bud')) {
      compatibleModel = v.model || 'Bluetooth 5.3 / iOS & Android';
      unit = 'komplekt';
    } else if (lowerSku.includes('pb')) {
      compatibleModel = v.model || 'Universal USB-C / PD';
      unit = 'dona';
    }
    accessoryMetaByVariantId[String(v.id)] = {
      compatibleModel,
      unit,
    };
  }

  const nowIso = new Date().toISOString();
  const serviceOrders: ServiceOrder[] = [
    {
      id: `srv-${storeId}-1`,
      ticketNumber: 'SRV-1042',
      branchId: mainBranchId,
      customerName: 'Sardorbek Karimov',
      customerPhone: '+998 90 412 88 10',
      deviceModel: 'iPhone 15 Pro 256GB',
      imei: '356910284710294',
      serialNumber: 'SN-AP99241KL',
      issueDescription: 'Kafolat muddati ichida Face ID va kamera fokuslash tekshiruvi',
      isWarrantyClaim: true,
      linkedSaleInvoice: 'SF-1001',
      technicianName: 'Javohir (Servis xodimi)',
      estimatedCostUzs: 0,
      servicePriceUzs: 0,
      status: 'diagnostika',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `srv-${storeId}-2`,
      ticketNumber: 'SRV-1043',
      branchId: branches[1]?.id ?? mainBranchId,
      customerName: 'Dilshodbek Rustamov',
      customerPhone: '+998 93 551 19 04',
      deviceModel: 'Galaxy S24 Ultra',
      imei: '359102938471205',
      serialNumber: 'SN-SM88310RT',
      issueDescription: 'Ekran moduli va zaryad porti almashtirish',
      isWarrantyClaim: false,
      technicianName: 'Javohir (Servis xodimi)',
      estimatedCostUzs: 1650000,
      servicePriceUzs: 2200000,
      status: 'tamirda',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const tradeIns: TradeInRecord[] = [
    {
      id: `ti-${storeId}-1`,
      code: 'TI-201',
      branchId: mainBranchId,
      customerName: 'Azizbek Tursunov',
      customerPhone: '+998 97 701 33 45',
      deviceModel: 'iPhone 15 Pro',
      brandName: 'Apple',
      storage: '256 GB',
      color: 'Natural Titanium',
      imei1: '358401928374651',
      serialNumber: 'SN-TI15P901',
      batteryHealth: 91,
      cosmeticGrade: 'A’lo',
      conditionNotes: 'Trade-in · Quti va original kabeli bor, tirnalishsiz',
      appraisedValueUzs: 9200000,
      refurbishCostUzs: 150000,
      targetResalePriceUzs: 10800000,
      warrantyMonths: 3,
      status: 'baholangan',
      createdAt: nowIso,
    },
  ];

  return {
    branches,
    branchVariantStock,
    phoneMetaByUnitId: {},
    accessoryMetaByVariantId,
    installmentsBySaleId: {},
    serviceOrders,
    tradeIns,
    branchMovements: [],
    saleBranchOverrides: {},
  };
}

export function loadStoreExtensionState(
  storeId: number,
  warehouses: Warehouse[],
  variants: ProductVariant[],
): StoreErpExtensionState {
  const defaults = buildDefaultExtensionState(storeId, warehouses, variants);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${storeId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoreErpExtensionState>;
    const branches = parsed.branches && parsed.branches.length > 0 ? parsed.branches : defaults.branches;
    const mainBranchId = branches[0]?.id ?? 1;
    const mergedBranchStock: Record<string, number> = { ...defaults.branchVariantStock };
    if (parsed.branchVariantStock) {
      for (const [k, qty] of Object.entries(parsed.branchVariantStock)) {
        if (typeof qty === 'number' && Number.isFinite(qty) && qty >= 0) {
          mergedBranchStock[k] = qty;
        }
      }
    }
    // Keep main branch aligned if a new variant appeared in DB
    for (const v of variants) {
      const mainKey = branchStockKey(mainBranchId, v.id);
      if (mergedBranchStock[mainKey] === undefined) {
        mergedBranchStock[mainKey] = v.stockQuantity;
      }
    }

    return {
      branches,
      branchVariantStock: mergedBranchStock,
      phoneMetaByUnitId: parsed.phoneMetaByUnitId ?? {},
      accessoryMetaByVariantId: {
        ...defaults.accessoryMetaByVariantId,
        ...(parsed.accessoryMetaByVariantId ?? {}),
      },
      installmentsBySaleId: parsed.installmentsBySaleId ?? {},
      serviceOrders: parsed.serviceOrders ?? defaults.serviceOrders,
      tradeIns: parsed.tradeIns ?? defaults.tradeIns,
      branchMovements: parsed.branchMovements ?? [],
      saleBranchOverrides: parsed.saleBranchOverrides ?? {},
    };
  } catch {
    return defaults;
  }
}

export function saveStoreExtensionState(storeId: number, state: StoreErpExtensionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${storeId}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function getBranchVariantQuantity(
  state: StoreErpExtensionState,
  branchId: number,
  variant: ProductVariant,
): number {
  const k = branchStockKey(branchId, variant.id);
  if (state.branchVariantStock[k] !== undefined) {
    return state.branchVariantStock[k];
  }
  const mainBranchId = state.branches[0]?.id;
  return branchId === mainBranchId ? variant.stockQuantity : 0;
}

export function getBranchPhoneInStockUnits(
  phoneUnits: PhoneUnit[],
  branches: BranchItem[],
  branchId: number,
  variantId: number,
): PhoneUnit[] {
  const mainBranchId = branches[0]?.id;
  return phoneUnits.filter((u) => {
    if (u.status !== 'in_stock' || u.variantId !== variantId) return false;
    if (u.warehouseId === branchId) return true;
    // Fallback if unit was received in primary DB warehouse and branchId matches primary
    return branchId === mainBranchId && !branches.some((b) => b.id !== mainBranchId && b.id === u.warehouseId);
  });
}

export function filterCatalogVariants(params: {
  variants: ProductVariant[];
  products: Product[];
  categories: Category[];
  brands: Brand[];
  phoneUnits: PhoneUnit[];
  phoneMetaByUnitId?: Record<string, PhoneUnitMeta>;
  accessoryMetaByVariantId?: Record<string, AccessorySpecMeta>;
  selectedCategoryId?: number | 'all';
  productTypeFilter?: 'all' | 'phone' | 'accessory';
  searchQuery?: string;
}): ProductVariant[] {
  const {
    variants,
    products,
    categories,
    brands,
    phoneUnits,
    phoneMetaByUnitId = {},
    accessoryMetaByVariantId = {},
    selectedCategoryId = 'all',
    productTypeFilter = 'all',
    searchQuery = '',
  } = params;

  const productById = new Map(products.map((p) => [p.id, p]));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const unitsByVariant = new Map<number, PhoneUnit[]>();
  for (const u of phoneUnits) {
    const arr = unitsByVariant.get(u.variantId) ?? [];
    arr.push(u);
    unitsByVariant.set(u.variantId, arr);
  }

  const q = searchQuery.trim().toLowerCase();

  return variants.filter((v) => {
    const prod = productById.get(v.productId);
    if (!prod) return false;
    if (productTypeFilter !== 'all' && prod.productType !== productTypeFilter) return false;
    if (selectedCategoryId !== 'all' && prod.categoryId !== selectedCategoryId) return false;
    if (!q) return true;

    const cat = catById.get(prod.categoryId);
    const brand = brandById.get(prod.brandId);
    const accMeta = accessoryMetaByVariantId[String(v.id)];
    const units = unitsByVariant.get(v.id) ?? [];

    const unitMatch = units.some((u) => {
      const meta = phoneMetaByUnitId[String(u.id)];
      const imei1 = u.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '';
      const fallbackSn = imei1 ? `sn-${imei1.slice(-6)}`.toLowerCase() : '';
      return (
        u.imeis.some((im) => im.imei.toLowerCase().includes(q)) ||
        (meta?.serialNumber && meta.serialNumber.toLowerCase().includes(q)) ||
        (fallbackSn && fallbackSn.includes(q))
      );
    });

    return (
      prod.name.toLowerCase().includes(q) ||
      (brand?.name.toLowerCase().includes(q) ?? false) ||
      (cat?.name.toLowerCase().includes(q) ?? false) ||
      v.model.toLowerCase().includes(q) ||
      v.sku.toLowerCase().includes(q) ||
      (v.barcode && v.barcode.toLowerCase().includes(q)) ||
      v.color.toLowerCase().includes(q) ||
      v.storage.toLowerCase().includes(q) ||
      (accMeta?.compatibleModel && accMeta.compatibleModel.toLowerCase().includes(q)) ||
      unitMatch
    );
  });
}

export function validateBranchTransfer(params: {
  fromBranchId: number;
  toBranchId: number;
  quantity: number;
  availableFromQty: number;
}): { valid: boolean; error?: string } {
  if (params.fromBranchId === params.toBranchId) {
    return { valid: false, error: 'Chiqim va kirim filiallari bir xil bo‘lishi mumkin emas.' };
  }
  if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
    return { valid: false, error: 'Ko‘chirish miqdori musbat butun son bo‘lishi kerak.' };
  }
  if (params.quantity > params.availableFromQty) {
    return {
      valid: false,
      error: `Manba filialda yetarli qoldiq yo‘q (mavjud: ${params.availableFromQty}).`,
    };
  }
  return { valid: true };
}

export function computeStocktakeDelta(systemQty: number, countedQty: number): number {
  if (!Number.isInteger(countedQty) || countedQty < 0) {
    throw new Error('Haqiqiy sanoq manfiy bo‘lmagan butun son bo‘lishi kerak.');
  }
  return countedQty - systemQty;
}

export interface TradeInValuationSummary {
  totalCostBasisUzs: string;
  projectedProfitUzs: string;
  projectedMarginPct: number;
  isBelowCost: boolean;
}

export function evaluateTradeInResale(
  appraisedValueUzs: number,
  refurbishCostUzs: number,
  targetResalePriceUzs: number,
): TradeInValuationSummary {
  const totalCost = roundUzs(new Decimal(appraisedValueUzs || 0).plus(refurbishCostUzs || 0));
  const evalRes = evaluateProfitStatus(targetResalePriceUzs || 0, totalCost);
  return {
    totalCostBasisUzs: totalCost.toFixed(2),
    projectedProfitUzs: evalRes.profitUzs,
    projectedMarginPct: evalRes.marginPct,
    isBelowCost: evalRes.isBelowCost,
  };
}

export interface BranchFinancialRow {
  branchId: number;
  branchName: string;
  salesCount: number;
  revenueUzs: number;
  cogsUzs: number;
  grossProfitUzs: number;
  paidUzs: number;
  dueUzs: number;
}

export interface TopSellingItemRow {
  variantId: number;
  productName: string;
  sku: string;
  productType: 'phone' | 'accessory';
  unitsSold: number;
  revenueUzs: number;
  cogsUzs: number;
  profitUzs: number;
}

export interface FinancialAnalyticsSummary {
  cogsUzs: number;
  branchBreakdown: BranchFinancialRow[];
  topItems: TopSellingItemRow[];
}

export function computeFinancialAnalytics(params: {
  sales: Sale[];
  products: Product[];
  variants: ProductVariant[];
  branches: BranchItem[];
  saleBranchOverrides?: Record<string, number>;
}): FinancialAnalyticsSummary {
  const { sales, products, variants, branches, saleBranchOverrides = {} } = params;
  const productById = new Map(products.map((p) => [p.id, p]));
  const variantById = new Map(variants.map((v) => [v.id, v]));
  const branchMap = new Map<number, BranchFinancialRow>();

  for (const b of branches) {
    branchMap.set(b.id, {
      branchId: b.id,
      branchName: b.name,
      salesCount: 0,
      revenueUzs: 0,
      cogsUzs: 0,
      grossProfitUzs: 0,
      paidUzs: 0,
      dueUzs: 0,
    });
  }

  const itemMap = new Map<number, TopSellingItemRow>();
  let totalCogs = new Decimal(0);

  for (const sale of sales) {
    if (sale.status === 'cancelled' || sale.status === 'returned') continue;

    let saleCogs = new Decimal(0);
    for (const si of sale.items) {
      const lineCogs = new Decimal(si.unitCostUzs).mul(si.quantity);
      const lineRev = new Decimal(si.subtotalUzs);
      saleCogs = saleCogs.plus(lineCogs);

      const v = variantById.get(si.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      const existing = itemMap.get(si.variantId) ?? {
        variantId: si.variantId,
        productName: p?.name ?? 'Mahsulot',
        sku: v?.sku ?? `SKU-${si.variantId}`,
        productType: p?.productType ?? 'accessory',
        unitsSold: 0,
        revenueUzs: 0,
        cogsUzs: 0,
        profitUzs: 0,
      };
      existing.unitsSold += si.quantity;
      existing.revenueUzs += lineRev.toNumber();
      existing.cogsUzs += lineCogs.toNumber();
      existing.profitUzs = existing.revenueUzs - existing.cogsUzs;
      itemMap.set(si.variantId, existing);
    }

    totalCogs = totalCogs.plus(saleCogs);

    const effectiveBranchId =
      saleBranchOverrides[String(sale.id)] ?? sale.warehouseId ?? branches[0]?.id ?? 1;
    const bRow =
      branchMap.get(effectiveBranchId) ??
      ({
        branchId: effectiveBranchId,
        branchName: `Filial #${effectiveBranchId}`,
        salesCount: 0,
        revenueUzs: 0,
        cogsUzs: 0,
        grossProfitUzs: 0,
        paidUzs: 0,
        dueUzs: 0,
      } satisfies BranchFinancialRow);

    const rev = Number(sale.totalAmountUzs);
    const cogsNum = saleCogs.toNumber();
    bRow.salesCount += 1;
    bRow.revenueUzs += rev;
    bRow.cogsUzs += cogsNum;
    bRow.grossProfitUzs += rev - cogsNum;
    bRow.paidUzs += Number(sale.paidAmountUzs);
    bRow.dueUzs += Number(sale.dueAmountUzs);
    branchMap.set(effectiveBranchId, bRow);
  }

  const topItems = Array.from(itemMap.values()).sort((a, b) => b.revenueUzs - a.revenueUzs);

  return {
    cogsUzs: roundUzs(totalCogs).toNumber(),
    branchBreakdown: Array.from(branchMap.values()),
    topItems,
  };
}

export function buildSalesCsv(
  sales: Sale[],
  branches: BranchItem[],
  saleBranchOverrides: Record<string, number> = {},
): string {
  const branchNameById = new Map(branches.map((b) => [b.id, b.name]));
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const headers = [
    'Chek raqami',
    'Filial',
    'Sana',
    'Holat',
    'Tushum (UZS)',
    'Tannarx COGS (UZS)',
    'Foyda/Zarar (UZS)',
    'Tolangan (UZS)',
    'Qarz (UZS)',
    'Kurs (UZS/USD)',
  ];

  const rows = sales.map((s) => {
    const cogs = s.items.reduce((acc, si) => acc + Number(si.unitCostUzs) * si.quantity, 0);
    const profit = Number(s.totalAmountUzs) - cogs;
    const bId = saleBranchOverrides[String(s.id)] ?? s.warehouseId;
    return [
      s.invoiceNumber,
      branchNameById.get(bId) ?? `Filial #${bId}`,
      s.createdAt,
      s.status,
      s.totalAmountUzs,
      cogs.toFixed(2),
      profit.toFixed(2),
      s.paidAmountUzs,
      s.dueAmountUzs,
      s.exchangeRate,
    ]
      .map(escape)
      .join(',');
  });

  return [headers.map(escape).join(','), ...rows].join('\n');
}
