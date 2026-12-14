import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Check,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import { convertCurrency, formatUsd, formatUzs, roundUsd, roundUzs } from '../lib/currency';
import {
  filterCatalogVariants,
  getBranchPhoneInStockUnits,
  getBranchVariantQuantity,
  sortAccessoryCategories,
  sortPhoneCategories,
  type AccessorySpecMeta,
  type BranchItem,
  type PhoneUnitMeta,
} from '../lib/erp-extensions';
import { evaluateProfitStatus } from '../lib/stock-logic';
import type { CurrencyCode, PhoneUnit, ProductVariant, StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';
import { ProductThumb } from './ui/ProductThumb';

interface CartLine {
  variantId: number;
  quantity: number;
  phoneUnitIds: number[];
  lineDiscountUzs: number;
}

interface PosViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  activeBranchId: number;
  onSelectBranch: (branchId: number) => void;
  branchVariantStock: Record<string, number>;
  phoneMetaByUnitId: Record<string, PhoneUnitMeta>;
  accessoryMetaByVariantId: Record<string, AccessorySpecMeta>;
  onCompleteSale: (payload: {
    customerId: number | null;
    branchId: number;
    discountUzs: string;
    notes: string;
    installment?: {
      isInstallment: boolean;
      months: number;
      dueDate: string;
      scheduleNote?: string;
    };
    items: Array<{
      variantId: number;
      quantity: number;
      discountUzs?: string;
      phoneUnitIds?: number[];
    }>;
    payments: Array<{ amount: string; currency: CurrencyCode; method: 'cash' | 'card' }>;
  }) => Promise<void>;
  onCreateCustomer: (payload: { name: string; phone: string }) => Promise<{ id: number }>;
}

const UNIT_STATUS_UZ: Record<PhoneUnit['status'], string> = {
  in_stock: 'Omborda',
  sold: 'Sotilgan',
  returned: 'Qaytarilgan',
  defective: 'Nuqsonli',
  reserved: 'Band qilingan',
};

export const PosView: React.FC<PosViewProps> = ({
  snapshot,
  branches,
  activeBranchId,
  onSelectBranch,
  branchVariantStock,
  phoneMetaByUnitId,
  accessoryMetaByVariantId,
  onCompleteSale,
  onCreateCustomer,
}) => {
  const { products, variants, categories, brands, phoneUnits, customers, sales, exchangeRate } =
    snapshot;
  const rate = Number(exchangeRate.rate) || 12850;

  const [search, setSearch] = useState('');
  const [mainCategory, setMainCategory] = useState<'all' | 'phones' | number>('all');
  const [selectedBrandCategoryId, setSelectedBrandCategoryId] = useState<number | 'all'>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discountUzs, setDiscountUzs] = useState('0');
  const [cashAmount, setCashAmount] = useState('');
  const [cashCurrency, setCashCurrency] = useState<CurrencyCode>('UZS');
  const [cardAmount, setCardAmount] = useState('');
  const [cardCurrency, setCardCurrency] = useState<CurrencyCode>('UZS');
  const [notes, setNotes] = useState('');

  // Installment (Muddatli to'lov) fields when debt remains
  const [isInstallment, setIsInstallment] = useState(false);
  const [installmentMonths, setInstallmentMonths] = useState(3);
  const [installmentDueDate, setInstallmentDueDate] = useState(() => {
    const dt = new Date();
    dt.setMonth(dt.getMonth() + 1);
    return dt.toISOString().slice(0, 10);
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // IMEI picker modal state
  const [imeiPickerVariant, setImeiPickerVariant] = useState<ProductVariant | null>(null);
  const [tempUnitIds, setTempUnitIds] = useState<number[]>([]);

  // Quick customer modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [custBusy, setCustBusy] = useState(false);
  const [custErr, setCustErr] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const phoneUnitById = useMemo(() => new Map(phoneUnits.map((u) => [u.id, u])), [phoneUnits]);

  const extStateProxy = useMemo(
    () => ({ branches, branchVariantStock }),
    [branches, branchVariantStock],
  );

  const inStockUnitsByVariant = useMemo(() => {
    const map = new Map<number, PhoneUnit[]>();
    for (const v of variants) {
      const units = getBranchPhoneInStockUnits(phoneUnits, branches, activeBranchId, v.id);
      if (units.length > 0) {
        map.set(v.id, units);
      }
    }
    return map;
  }, [variants, phoneUnits, branches, activeBranchId]);

  const nonInStockUnitsByVariant = useMemo(() => {
    const map = new Map<number, PhoneUnit[]>();
    for (const u of phoneUnits) {
      if (u.status !== 'in_stock') {
        const list = map.get(u.variantId) ?? [];
        list.push(u);
        map.set(u.variantId, list);
      }
    }
    return map;
  }, [phoneUnits]);

  const searchedBlockedImeiUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 4) return [];
    return phoneUnits.filter((u) => {
      const meta = phoneMetaByUnitId[String(u.id)];
      const imei1 = u.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '';
      const fallbackSn = imei1 ? `sn-${imei1.slice(-6)}`.toLowerCase() : '';
      return (
        u.status !== 'in_stock' &&
        (u.imeis.some((im) => im.imei.toLowerCase().includes(q)) ||
          (meta?.serialNumber && meta.serialNumber.toLowerCase().includes(q)) ||
          (fallbackSn && fallbackSn.includes(q)))
      );
    });
  }, [search, phoneUnits, phoneMetaByUnitId]);

  const customerOpenDebtMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of sales) {
      if (!s.customerId || s.status === 'cancelled' || s.status === 'returned') continue;
      map.set(s.customerId, (map.get(s.customerId) ?? 0) + Number(s.dueAmountUzs));
    }
    return map;
  }, [sales]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );
  const selectedCustomerDebtUzs = selectedCustomer
    ? customerOpenDebtMap.get(selectedCustomer.id) ?? 0
    : 0;

  const getLiveSellPriceUzs = (v: ProductVariant): number => {
    if (v.priceCurrency === 'USD') {
      return Number(convertCurrency(v.sellingPriceUsd, 'USD', rate).amountUzs);
    }
    return Number(v.sellingPriceUzs);
  };

  const getBranchStock = (v: ProductVariant, prodType: 'phone' | 'accessory'): number => {
    if (prodType === 'phone') {
      return inStockUnitsByVariant.get(v.id)?.length ?? 0;
    }
    return getBranchVariantQuantity(
      { ...extStateProxy, phoneMetaByUnitId: {}, accessoryMetaByVariantId: {}, installmentsBySaleId: {}, serviceOrders: [], tradeIns: [], branchMovements: [], saleBranchOverrides: {} },
      activeBranchId,
      v,
    );
  };

  const categoryVariantCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const v of variants) {
      const p = productById.get(v.productId);
      if (!p) continue;
      map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [variants, productById]);

  const phoneVariantCount = useMemo(() => {
    let count = 0;
    for (const v of variants) {
      if (productById.get(v.productId)?.productType === 'phone') {
        count += 1;
      }
    }
    return count;
  }, [variants, productById]);

  const phoneCategories = useMemo(
    () =>
      sortPhoneCategories(categories).filter(
        (cat) => (categoryVariantCounts.get(cat.id) ?? 0) > 0,
      ),
    [categories, categoryVariantCounts],
  );
  const accessoryCategories = useMemo(
    () => sortAccessoryCategories(categories),
    [categories],
  );

  const derivedTypeFilter: 'all' | 'phone' | 'accessory' =
    mainCategory === 'all' ? 'all' : mainCategory === 'phones' ? 'phone' : 'accessory';
  const derivedCategoryId: number | 'all' =
    mainCategory === 'phones'
      ? selectedBrandCategoryId
      : typeof mainCategory === 'number'
        ? mainCategory
        : 'all';

  const filteredVariants = useMemo(
    () =>
      filterCatalogVariants({
        variants,
        products,
        categories,
        brands,
        phoneUnits,
        phoneMetaByUnitId,
        accessoryMetaByVariantId,
        selectedCategoryId: derivedCategoryId,
        productTypeFilter: derivedTypeFilter,
        searchQuery: search,
      }),
    [
      variants,
      products,
      categories,
      brands,
      phoneUnits,
      phoneMetaByUnitId,
      accessoryMetaByVariantId,
      derivedCategoryId,
      derivedTypeFilter,
      search,
    ],
  );

  const addVariantToCart = (v: ProductVariant) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const prod = productById.get(v.productId);
    if (!prod) return;

    if (prod.productType === 'phone') {
      const existing = cart.find((c) => c.variantId === v.id);
      setTempUnitIds(existing?.phoneUnitIds ?? []);
      setImeiPickerVariant(v);
      return;
    }

    const avail = getBranchStock(v, 'accessory');
    if (avail <= 0) {
      setErrorMsg(`"${prod.name}" tanlangan filialda qolmagan.`);
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.variantId === v.id);
      if (idx >= 0) {
        if (prev[idx].quantity >= avail) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { variantId: v.id, quantity: 1, phoneUnitIds: [], lineDiscountUzs: 0 }];
    });
  };

  const confirmImeiSelection = () => {
    if (!imeiPickerVariant) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.variantId === imeiPickerVariant.id);
      const without = prev.filter((c) => c.variantId !== imeiPickerVariant.id);
      if (tempUnitIds.length === 0) return without;
      return [
        ...without,
        {
          variantId: imeiPickerVariant.id,
          quantity: tempUnitIds.length,
          phoneUnitIds: tempUnitIds,
          lineDiscountUzs: existing?.lineDiscountUzs ?? 0,
        },
      ];
    });
    setImeiPickerVariant(null);
  };

  const subtotalUzs = useMemo(() => {
    let sum = new Decimal(0);
    for (const line of cart) {
      const v = variantById.get(line.variantId);
      if (!v) continue;
      const lineGross = new Decimal(getLiveSellPriceUzs(v)).mul(line.quantity);
      const netLine = Decimal.max(0, lineGross.minus(line.lineDiscountUzs || 0));
      sum = sum.plus(netLine);
    }
    return roundUzs(sum).toNumber();
  }, [cart, variantById, rate]);

  const totalCostUzs = useMemo(() => {
    let sum = new Decimal(0);
    for (const line of cart) {
      const v = variantById.get(line.variantId);
      if (!v) continue;
      if (line.phoneUnitIds.length > 0) {
        for (const uid of line.phoneUnitIds) {
          const unit = phoneUnitById.get(uid);
          sum = sum.plus(unit ? unit.costUzs : v.costPriceUzs);
        }
      } else {
        sum = sum.plus(new Decimal(v.costPriceUzs).mul(line.quantity));
      }
    }
    return roundUzs(sum).toNumber();
  }, [cart, variantById, phoneUnitById]);

  const discountNum = Math.max(0, Number(discountUzs) || 0);
  const totalUzs = Math.max(0, subtotalUzs - discountNum);
  const totalUsd = roundUsd(new Decimal(totalUzs).div(rate)).toNumber();

  const cartProfit = useMemo(
    () => evaluateProfitStatus(totalUzs, totalCostUzs),
    [totalUzs, totalCostUzs],
  );

  const cashUzsValue = useMemo(() => {
    const raw = Number(cashAmount) || 0;
    if (raw <= 0) return 0;
    return cashCurrency === 'USD'
      ? Number(convertCurrency(raw, 'USD', rate).amountUzs)
      : roundUzs(raw).toNumber();
  }, [cashAmount, cashCurrency, rate]);

  const cardUzsValue = useMemo(() => {
    const raw = Number(cardAmount) || 0;
    if (raw <= 0) return 0;
    return cardCurrency === 'USD'
      ? Number(convertCurrency(raw, 'USD', rate).amountUzs)
      : roundUzs(raw).toNumber();
  }, [cardAmount, cardCurrency, rate]);

  const paidUzs = cashUzsValue + cardUzsValue;
  const dueUzs = Math.max(0, totalUzs - paidUzs);
  const monthlyInstallmentUzs =
    dueUzs > 0 && installmentMonths > 0 ? Math.round(dueUzs / installmentMonths) : 0;

  const handleFillFullCash = () => {
    setCashCurrency('UZS');
    setCashAmount(String(totalUzs));
    setCardAmount('');
  };

  const handleFillFullCard = () => {
    setCashAmount('');
    setCardCurrency('UZS');
    setCardAmount(String(totalUzs));
  };

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (cart.length === 0) {
      setErrorMsg('Sotuv uchun savatga kamida bitta mahsulot qo‘shing.');
      return;
    }
    if (discountNum > subtotalUzs) {
      setErrorMsg('Chegirma oraliq summadan oshmasligi kerak.');
      return;
    }
    if (paidUzs > totalUzs) {
      setErrorMsg("To'langan summa chek jami summasidan oshib ketdi.");
      return;
    }
    if (dueUzs > 0 && !selectedCustomerId) {
      setErrorMsg('Qarzli yoki muddatli sotuvda mijoz tanlanishi shart.');
      return;
    }

    const paymentsPayload: Array<{ amount: string; currency: CurrencyCode; method: 'cash' | 'card' }> = [];
    if (Number(cashAmount) > 0) {
      paymentsPayload.push({
        amount: String(Number(cashAmount)),
        currency: cashCurrency,
        method: 'cash',
      });
    }
    if (Number(cardAmount) > 0) {
      paymentsPayload.push({
        amount: String(Number(cardAmount)),
        currency: cardCurrency,
        method: 'card',
      });
    }

    setSubmitting(true);
    try {
      await onCompleteSale({
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
        branchId: activeBranchId,
        discountUzs: String(discountNum),
        notes: notes.trim(),
        installment:
          dueUzs > 0
            ? {
                isInstallment,
                months: isInstallment ? installmentMonths : 1,
                dueDate: installmentDueDate,
                scheduleNote: isInstallment
                  ? `${installmentMonths} oy × ~${formatUzs(monthlyInstallmentUzs)}`
                  : `To‘lov muddati: ${installmentDueDate}`,
              }
            : undefined,
        items: cart.map((c) => ({
          variantId: c.variantId,
          quantity: c.quantity,
          discountUzs: c.lineDiscountUzs > 0 ? String(c.lineDiscountUzs) : undefined,
          phoneUnitIds: c.phoneUnitIds.length > 0 ? c.phoneUnitIds : undefined,
        })),
        payments: paymentsPayload,
      });
      setCart([]);
      setCashAmount('');
      setCardAmount('');
      setDiscountUzs('0');
      setNotes('');
      setIsInstallment(false);
      setSuccessMsg('Sotuv muvaffaqiyatli yakunlandi va filial qoldig‘i yangilandi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sotuvni saqlashda xatolik.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim() || !newCustPhone.trim()) return;
    setCustErr(null);
    setCustBusy(true);
    try {
      const created = await onCreateCustomer({
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
      });
      setSelectedCustomerId(String(created.id));
      setNewCustName('');
      setNewCustPhone('');
      setCustomerModalOpen(false);
    } catch (err) {
      setCustErr(err instanceof Error ? err.message : 'Mijozni saqlashda xatolik.');
    } finally {
      setCustBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Catalog Picker */}
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Model, SKU, shtrix-kod, mos model, S/N yoki IMEI..."
                aria-label="Katalogdan qidirish"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Building2 className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Sotuv filiali"
                value={activeBranchId}
                onChange={(e) => onSelectBranch(Number(e.target.value))}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setMainCategory('all');
                  setSelectedBrandCategoryId('all');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  mainCategory === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Barchasi ({variants.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMainCategory('phones');
                  setSelectedBrandCategoryId('all');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  mainCategory === 'phones'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Smartfonlar ({phoneVariantCount})
              </button>
              {accessoryCategories.map((cat) => {
                const count = categoryVariantCounts.get(cat.id) ?? 0;
                const active = mainCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setMainCategory(cat.id);
                      setSelectedBrandCategoryId('all');
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat.name} ({count})
                  </button>
                );
              })}
            </div>

            {mainCategory === 'phones' && phoneCategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-2">
                <span className="mr-0.5 text-[11px] font-semibold text-slate-500">Brend:</span>
                <button
                  type="button"
                  onClick={() => setSelectedBrandCategoryId('all')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    selectedBrandCategoryId === 'all'
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Barcha brendlar ({phoneVariantCount})
                </button>
                {phoneCategories.map((cat) => {
                  const count = categoryVariantCounts.get(cat.id) ?? 0;
                  const active = selectedBrandCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedBrandCategoryId(cat.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        active
                          ? 'bg-sky-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {cat.name} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Warning when scanned/searched IMEI is sold / returned / defective / reserved */}
        {searchedBlockedImeiUnits.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-1"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Qidirilgan IMEI / S/N hozirda sotuvda emas</span>
            </div>
            {searchedBlockedImeiUnits.slice(0, 3).map((u) => {
              const v = variantById.get(u.variantId);
              const p = v ? productById.get(v.productId) : undefined;
              const imei1 = u.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '';
              return (
                <div key={u.id} className="font-mono tabular-nums">
                  {p?.name ?? 'Smartfon'} · IMEI: {imei1} — Holati:{' '}
                  <strong className="font-sans">{UNIT_STATUS_UZ[u.status]}</strong>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filteredVariants.map((v) => {
            const prod = productById.get(v.productId);
            if (!prod) return null;
            const liveUzs = getLiveSellPriceUzs(v);
            const liveUsd = roundUsd(new Decimal(liveUzs).div(rate)).toNumber();
            const unitProfit = evaluateProfitStatus(liveUzs, v.costPriceUzs);
            const inCart = cart.find((c) => c.variantId === v.id);
            const unitsAvailable = getBranchStock(v, prod.productType);
            const accMeta = accessoryMetaByVariantId[String(v.id)];

            return (
              <button
                key={v.id}
                type="button"
                onClick={() => addVariantToCart(v)}
                disabled={unitsAvailable <= 0}
                className={`flex items-start gap-3.5 rounded-lg border p-4 text-left transition-colors ${
                  inCart
                    ? 'border-sky-600 bg-sky-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <ProductThumb
                  src={prod.image}
                  alt={prod.name}
                  productType={prod.productType}
                  sizeClass="h-14 w-14"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate font-display text-sm font-semibold text-slate-900">
                      {prod.name}
                    </span>
                    {inCart && (
                      <span className="font-mono text-xs font-semibold text-sky-700 tabular-nums shrink-0">
                        {inCart.quantity}x
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {[
                      v.storage,
                      v.color,
                      prod.productType === 'accessory' ? accMeta?.compatibleModel : null,
                      v.sku,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-2">
                    <div>
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatUzs(liveUzs)}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatUsd(liveUsd)} ·{' '}
                        <span
                          className={
                            unitProfit.isBelowCost
                              ? 'text-red-700 font-semibold'
                              : unitProfit.status === 'break_even'
                                ? 'text-slate-600'
                                : 'text-emerald-700'
                          }
                        >
                          {unitProfit.isBelowCost
                            ? `${formatUzs(unitProfit.profitUzs)} zarar`
                            : `+${formatUzs(unitProfit.profitUzs)}`}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        unitsAvailable > 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {prod.productType === 'phone'
                        ? `${unitsAvailable} ta IMEI`
                        : `${unitsAvailable} ${accMeta?.unit ?? 'dona'}`}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Checkout Cart & Mixed Payment */}
      <div className="lg:col-span-5">
        <form
          onSubmit={handleSubmitSale}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-slate-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">Joriy chek</h2>
            </div>
            <span
              className={`font-mono text-xs tabular-nums ${
                exchangeRate.isStale ? 'font-semibold text-amber-700' : 'text-slate-500'
              }`}
            >
              1 USD = {formatUzs(rate)}
              {exchangeRate.isStale ? ' (eski)' : ''}
            </span>
          </div>

          {cart.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              Chap tomondan mahsulot yoki smartfon IMEI tanlang
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
              {cart.map((line) => {
                const v = variantById.get(line.variantId);
                const prod = v ? productById.get(v.productId) : undefined;
                if (!v || !prod) return null;
                const priceUzs = getLiveSellPriceUzs(v);
                const grossRevUzs = priceUzs * line.quantity;
                const lineRevUzs = Math.max(0, grossRevUzs - (line.lineDiscountUzs || 0));
                const lineCostUzs =
                  line.phoneUnitIds.length > 0
                    ? line.phoneUnitIds.reduce(
                        (acc, uid) => acc + Number(phoneUnitById.get(uid)?.costUzs ?? v.costPriceUzs),
                        0,
                      )
                    : Number(v.costPriceUzs) * line.quantity;
                const lineEval = evaluateProfitStatus(lineRevUzs, lineCostUzs);

                return (
                  <div key={line.variantId} className="py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-900">
                          {prod.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {[v.storage, v.color].filter(Boolean).join(' · ')} ·{' '}
                          <span className="font-mono tabular-nums">{formatUzs(priceUzs)}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] tabular-nums">
                          <span className="text-slate-400">Tannarx: {formatUzs(lineCostUzs)}</span>
                          {' · '}
                          <span
                            className={
                              lineEval.isBelowCost
                                ? 'font-semibold text-red-700'
                                : lineEval.status === 'break_even'
                                  ? 'text-slate-600 font-medium'
                                  : 'text-emerald-700 font-medium'
                            }
                          >
                            {lineEval.isBelowCost
                              ? `${formatUzs(lineEval.profitUzs)} zarar — tannarxdan past`
                              : lineEval.status === 'break_even'
                                ? "0 so'm (Zararsiz nuqta)"
                                : `+${formatUzs(lineEval.profitUzs)} (${lineEval.marginPct}%)`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {prod.productType === 'accessory' ? (
                          <>
                            <button
                              type="button"
                              aria-label={`${prod.name} sonini kamaytirish`}
                              onClick={() =>
                                setCart((prev) =>
                                  prev
                                    .map((c) =>
                                      c.variantId === line.variantId
                                        ? { ...c, quantity: c.quantity - 1 }
                                        : c,
                                    )
                                    .filter((c) => c.quantity > 0),
                                )
                              }
                              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-6 text-center font-mono text-xs font-medium tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`${prod.name} sonini oshirish`}
                              onClick={() => addVariantToCart(v)}
                              className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setTempUnitIds(line.phoneUnitIds);
                              setImeiPickerVariant(v);
                            }}
                            className="rounded border border-slate-200 px-2 py-1 font-mono text-xs font-medium text-sky-700 hover:bg-sky-50 tabular-nums"
                          >
                            IMEI ({line.quantity})
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`${prod.name} ni o'chirish`}
                          onClick={() =>
                            setCart((prev) => prev.filter((c) => c.variantId !== line.variantId))
                          }
                          className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Per-item price / discount control */}
                    <div className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1 text-[11px]">
                      <span className="text-slate-500">Qator chegirmasi (UZS):</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max={grossRevUzs}
                          step="10000"
                          aria-label={`${prod.name} qator chegirmasi`}
                          value={line.lineDiscountUzs || ''}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(grossRevUzs, Number(e.target.value) || 0));
                            setCart((prev) =>
                              prev.map((c) =>
                                c.variantId === line.variantId ? { ...c, lineDiscountUzs: val } : c,
                              ),
                            );
                          }}
                          placeholder="0"
                          className="w-28 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono text-[11px] tabular-nums focus:border-sky-600 focus:outline-none"
                        />
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          = {formatUzs(lineRevUzs)}
                        </span>
                      </div>
                    </div>

                    {line.phoneUnitIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {line.phoneUnitIds.map((uid) => {
                          const u = phoneUnitById.get(uid);
                          const imei1 = u?.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei;
                          const sn = phoneMetaByUnitId[String(uid)]?.serialNumber;
                          return (
                            <span
                              key={uid}
                              className="font-mono text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded tabular-nums"
                            >
                              IMEI: {imei1 ?? uid}
                              {sn ? ` · S/N: ${sn}` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Customer Selector + Existing Open Debt */}
          <div className="border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <label htmlFor="pos-customer" className="text-xs font-medium text-slate-700">
                Mijoz {dueUzs > 0 && <span className="text-red-600">* (Qarz uchun majburiy)</span>}
              </label>
              <button
                type="button"
                onClick={() => {
                  setCustErr(null);
                  setCustomerModalOpen(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Yangi mijoz
              </button>
            </div>
            <select
              id="pos-customer"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            >
              <option value="">Naqd mijoz (ro‘yxatsiz)</option>
              {customers.map((c) => {
                const openDebt = customerOpenDebtMap.get(c.id) ?? 0;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                    {openDebt > 0 ? ` — Qarz: ${formatUzs(openDebt)}` : ''}
                  </option>
                );
              })}
            </select>

            {selectedCustomer && (
              <div
                className={`mt-2 flex items-center justify-between rounded-md px-3 py-1.5 text-xs ${
                  selectedCustomerDebtUzs > 0
                    ? 'border border-amber-200 bg-amber-50 text-amber-900'
                    : 'bg-slate-50 text-slate-600'
                }`}
              >
                <span>Mijozning joriy qarzi:</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUzs(selectedCustomerDebtUzs)}
                  {dueUzs > 0 && (
                    <span className="ml-1.5 text-amber-800">
                      → Yangi jami: {formatUzs(selectedCustomerDebtUzs + dueUzs)}
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Discount, Totals & Profit/Loss Analysis */}
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Oraliq summa</span>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {formatUzs(subtotalUzs)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="pos-discount" className="text-slate-500">
                Umumiy chegirma (UZS)
              </label>
              <input
                id="pos-discount"
                type="number"
                min="0"
                step="1000"
                value={discountUzs}
                onChange={(e) => setDiscountUzs(e.target.value)}
                className="w-36 rounded-md border border-slate-200 px-2.5 py-1 text-right font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div className="flex items-baseline justify-between border-t border-slate-100 pt-2">
              <span className="font-display font-semibold text-slate-900">Jami to‘lov</span>
              <div className="text-right">
                <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {formatUzs(totalUzs)}
                </div>
                <div className="font-mono text-xs text-slate-500 tabular-nums">
                  {formatUsd(totalUsd)}
                </div>
              </div>
            </div>

            {cart.length > 0 && (
              <div
                className={`rounded-md border px-3 py-2.5 text-xs ${
                  cartProfit.isBelowCost
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : cartProfit.isLowMargin
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : cartProfit.status === 'break_even'
                        ? 'border-slate-200 bg-slate-50 text-slate-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {cartProfit.isBelowCost ? (
                      <TrendingDown className="h-3.5 w-3.5 text-red-700" />
                    ) : (
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    {cartProfit.isBelowCost
                      ? 'Zarar ogohlantirishi (Tannarxdan past!)'
                      : cartProfit.status === 'break_even'
                        ? 'Zararsiz nuqta (0 so‘m foyda)'
                        : cartProfit.isLowMargin
                          ? 'Past marjali sotuv (< 3%)'
                          : 'Chek foydasi'}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {Number(cartProfit.profitUzs) > 0 ? '+' : ''}
                    {formatUzs(cartProfit.profitUzs)} ({cartProfit.marginPct}%)
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] opacity-85 font-mono tabular-nums">
                  <span>Tannarx: {formatUzs(totalCostUzs)}</span>
                  <span>Sof sotuv: {formatUzs(totalUzs)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Mixed Payment Inputs */}
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">To‘lov taqsimoti (UZS / USD)</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleFillFullCash}
                  className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  To‘liq naqd
                </button>
                <button
                  type="button"
                  onClick={handleFillFullCard}
                  className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  To‘liq karta
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="pos-cash" className="text-xs text-slate-600">
                  Naqd to‘lov
                </label>
                <div className="mt-1 flex">
                  <input
                    id="pos-cash"
                    type="number"
                    min="0"
                    step="any"
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                    placeholder="0"
                    className="min-w-0 flex-1 rounded-l-md border border-slate-200 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                  <select
                    aria-label="Naqd to'lov valyutasi"
                    value={cashCurrency}
                    onChange={(e) => setCashCurrency(e.target.value as CurrencyCode)}
                    className="w-[70px] shrink-0 rounded-r-md border border-l-0 border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    <option value="UZS">UZS</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="pos-card" className="text-xs text-slate-600">
                  Karta / Terminal
                </label>
                <div className="mt-1 flex">
                  <input
                    id="pos-card"
                    type="number"
                    min="0"
                    step="any"
                    value={cardAmount}
                    onChange={(e) => setCardAmount(e.target.value)}
                    placeholder="0"
                    className="min-w-0 flex-1 rounded-l-md border border-slate-200 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                  <select
                    aria-label="Karta to'lov valyutasi"
                    value={cardCurrency}
                    onChange={(e) => setCardCurrency(e.target.value as CurrencyCode)}
                    className="w-[70px] shrink-0 rounded-r-md border border-l-0 border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    <option value="UZS">UZS</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="text-slate-500">To‘landi: </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatUzs(paidUzs)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Qarz qoldig‘i: </span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    dueUzs > 0 ? 'text-amber-700' : 'text-slate-600'
                  }`}
                >
                  {formatUzs(dueUzs)}
                </span>
              </div>
            </div>

            {/* Installment / Due Date Controls when debt remains */}
            {dueUzs > 0 && cart.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-semibold text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isInstallment}
                      onChange={(e) => setIsInstallment(e.target.checked)}
                      className="h-4 w-4 rounded border-amber-400 text-sky-600"
                    />
                    <CalendarClock className="h-3.5 w-3.5 text-amber-700" />
                    Muddatli to‘lov (bo‘lib to‘lash jadvali)
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pos-due-date" className="block text-[11px] text-amber-900">
                      Keyingi / yakuniy to‘lov sanasi
                    </label>
                    <input
                      id="pos-due-date"
                      type="date"
                      value={installmentDueDate}
                      onChange={(e) => setInstallmentDueDate(e.target.value)}
                      className="mt-1 w-full rounded border border-amber-200 bg-white px-2.5 py-1 font-mono text-xs tabular-nums"
                    />
                  </div>
                  {isInstallment && (
                    <div>
                      <label htmlFor="pos-months" className="block text-[11px] text-amber-900">
                        Bo‘lib to‘lash muddati (oy)
                      </label>
                      <select
                        id="pos-months"
                        value={installmentMonths}
                        onChange={(e) => setInstallmentMonths(Number(e.target.value))}
                        className="mt-1 w-full rounded border border-amber-200 bg-white px-2.5 py-1 font-mono text-xs"
                      >
                        {[2, 3, 4, 6, 9, 12].map((m) => (
                          <option key={m} value={m}>
                            {m} oy (~{formatUzs(Math.round(dueUzs / m))}/oy)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Chek izohi (ixtiyoriy)"
              aria-label="Chek izohi"
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || cart.length === 0}
            className={`w-full rounded-md py-2.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-slate-300 ${
              cartProfit.isBelowCost
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-sky-600 hover:bg-sky-700'
            }`}
          >
            {submitting
              ? 'Saqlanmoqda...'
              : cartProfit.isBelowCost
                ? 'Zarar bilan sotuvni yakunlash'
                : 'Sotuvni yakunlash'}
          </button>
        </form>
      </div>

      {/* IMEI Unit Selection Modal */}
      <Modal
        open={Boolean(imeiPickerVariant)}
        onClose={() => setImeiPickerVariant(null)}
        title="Aniq smartfon qurilmalarini (IMEI / S/N) tanlang"
        subtitle={
          imeiPickerVariant
            ? `${productById.get(imeiPickerVariant.productId)?.name ?? ''} · ${imeiPickerVariant.storage} · ${imeiPickerVariant.color}`
            : ''
        }
      >
        {imeiPickerVariant && (
          <div className="space-y-4">
            {(nonInStockUnitsByVariant.get(imeiPickerVariant.id)?.length ?? 0) > 0 && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                Ushbu modeldan{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {nonInStockUnitsByVariant.get(imeiPickerVariant.id)?.length ?? 0}
                </span>{' '}
                ta qurilma sotilgan, qaytarilgan yoki nuqsonli holatda — faqat ombordagi IMEI lar ko‘rsatilmoqda.
              </div>
            )}

            <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {(inStockUnitsByVariant.get(imeiPickerVariant.id) ?? []).map((unit) => {
                const checked = tempUnitIds.includes(unit.id);
                const imei1 = unit.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '—';
                const imei2 = unit.imeis.find((i) => i.slotLabel === 'IMEI2')?.imei;
                const unitMeta = phoneMetaByUnitId[String(unit.id)];
                return (
                  <label
                    key={unit.id}
                    className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setTempUnitIds((prev) => [...prev, unit.id]);
                          } else {
                            setTempUnitIds((prev) => prev.filter((id) => id !== unit.id));
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-sky-600"
                      />
                      <div>
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          <Smartphone className="h-3.5 w-3.5 text-slate-400" />
                          IMEI1: {imei1}
                        </div>
                        {imei2 && (
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            IMEI2: {imei2}
                          </div>
                        )}
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                          S/N: {unitMeta?.serialNumber || (imei1 !== '—' ? `SN-${imei1.slice(-6)}` : `SN-${unit.id}`)} · Kafolat: {unitMeta?.warrantyMonths ?? 12} oy
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">{unit.conditionNotes}</div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        Tannarx: {formatUzs(unit.costUzs)}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setImeiPickerVariant(null)}
                className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={confirmImeiSelection}
                className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <Check className="h-3.5 w-3.5" />
                Tanlash ({tempUnitIds.length} dona)
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="Yangi mijoz qo‘shish"
      >
        <form onSubmit={handleQuickCreateCustomer} className="space-y-4">
          <div>
            <label htmlFor="cust-name" className="block text-xs font-medium text-slate-700">
              Mijoz F.I.Sh.
            </label>
            <input
              id="cust-name"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="Masalan: Jasur Toshmatov"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700">
              Telefon raqami
            </label>
            <input
              id="cust-phone"
              required
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
          {custErr && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {custErr}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCustomerModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={custBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {custBusy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
