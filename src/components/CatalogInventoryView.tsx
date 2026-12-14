import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  ClipboardCheck,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { convertCurrency, formatUsd, formatUzs } from '../lib/currency';
import {
  filterCatalogVariants,
  getBranchPhoneInStockUnits,
  getBranchVariantQuantity,
  sortAccessoryCategories,
  sortPhoneCategories,
  type AccessorySpecMeta,
  type BranchItem,
  type BranchStockMovementExt,
  type PhoneUnitMeta,
} from '../lib/erp-extensions';
import { evaluateProfitStatus } from '../lib/stock-logic';
import type { CurrencyCode, ProductVariant, StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';
import { ProductThumb } from './ui/ProductThumb';

interface CatalogInventoryViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  activeBranchId: number;
  branchVariantStock: Record<string, number>;
  accessoryMetaByVariantId: Record<string, AccessorySpecMeta>;
  phoneMetaByUnitId?: Record<string, PhoneUnitMeta>;
  branchMovements: BranchStockMovementExt[];
  initialSection?: 'catalog' | 'warehouse';
  onCreateProduct: (payload: {
    name: string;
    categoryId: number;
    brandId: number;
    productType: 'phone' | 'accessory';
    sku: string;
    barcode?: string;
    color?: string;
    model?: string;
    storage?: string;
    compatibleModel?: string;
    unit?: AccessorySpecMeta['unit'];
    costPrice: string;
    sellingPrice: string;
    priceCurrency: CurrencyCode;
    minStock: number;
  }) => Promise<void>;
  onWarehouseOperation: (payload: {
    mode: 'kirim' | 'chiqim' | 'transfer' | 'stocktake';
    variantId: number;
    branchId: number;
    targetBranchId?: number;
    quantity: number;
    countedQuantity?: number;
    notes: string;
  }) => Promise<void>;
  onCreateCategory?: (name: string) => Promise<{ id: number; name: string }>;
  onCreateBrand?: (name: string) => Promise<{ id: number; name: string }>;
}

const MOVEMENT_LABELS: Record<string, { label: string; badgeClass: string }> = {
  purchase_in: { label: 'Kirim', badgeClass: 'bg-emerald-50 text-emerald-700' },
  kirim: { label: 'Kirim', badgeClass: 'bg-emerald-50 text-emerald-700' },
  sale_out: { label: 'Sotuv', badgeClass: 'bg-sky-50 text-sky-700' },
  chiqim: { label: 'Chiqim', badgeClass: 'bg-amber-50 text-amber-800' },
  transfer: { label: 'Ko‘chirish', badgeClass: 'bg-indigo-50 text-indigo-700' },
  stocktake: { label: 'Sanoq', badgeClass: 'bg-slate-200 text-slate-800' },
  return_in: { label: 'Qaytarish', badgeClass: 'bg-amber-50 text-amber-800' },
  adjustment: { label: 'Tuzatish', badgeClass: 'bg-slate-100 text-slate-700' },
};

export const CatalogInventoryView: React.FC<CatalogInventoryViewProps> = ({
  snapshot,
  branches,
  activeBranchId,
  branchVariantStock,
  accessoryMetaByVariantId,
  phoneMetaByUnitId = {},
  branchMovements,
  initialSection = 'catalog',
  onCreateProduct,
  onWarehouseOperation,
  onCreateCategory,
  onCreateBrand,
}) => {
  const { products, variants, categories, brands, stockMovements, phoneUnits, exchangeRate } =
    snapshot;
  const rate = Number(exchangeRate.rate) || 12850;

  const [activeSection, setActiveSection] = useState<'catalog' | 'warehouse'>(initialSection);
  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [selectedBranchFilter, setSelectedBranchFilter] = useState<number>(activeBranchId);
  useEffect(() => {
    setSelectedBranchFilter(activeBranchId);
  }, [activeBranchId]);

  const [search, setSearch] = useState('');
  const [mainCategory, setMainCategory] = useState<'all' | 'phones' | number>('all');
  const [selectedBrandCategoryId, setSelectedBrandCategoryId] = useState<number | 'all'>('all');
  const [onlyInBranchStock, setOnlyInBranchStock] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // Warehouse operation modal state (kirim, chiqim, transfer, stocktake)
  const [opVariant, setOpVariant] = useState<ProductVariant | null>(null);
  const [opMode, setOpMode] = useState<'kirim' | 'chiqim' | 'transfer' | 'stocktake'>('kirim');
  const [opBranchId, setOpBranchId] = useState<number>(activeBranchId);
  const [opTargetBranchId, setOpTargetBranchId] = useState<number>(
    branches[1]?.id ?? branches[0]?.id ?? 1,
  );
  const [opQuantity, setOpQuantity] = useState('1');
  const [opCountedQty, setOpCountedQty] = useState('0');
  const [opNotes, setOpNotes] = useState('');
  const [opSubmitting, setOpSubmitting] = useState(false);
  const [opError, setOpError] = useState<string | null>(null);

  // Form states for new product
  const [name, setName] = useState('');
  const [productType, setProductType] = useState<'phone' | 'accessory'>('accessory');
  const [categoryId, setCategoryId] = useState<string>(String(categories[0]?.id ?? ''));
  const [brandId, setBrandId] = useState<string>(String(brands[0]?.id ?? ''));
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [color, setColor] = useState('');
  const [storage, setStorage] = useState('');
  const [compatibleModel, setCompatibleModel] = useState('');
  const [unit, setUnit] = useState<AccessorySpecMeta['unit']>('dona');
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>('USD');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [minStock, setMinStock] = useState('3');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick category/brand inline creators
  const [newCatName, setNewCatName] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [showNewBrand, setShowNewBrand] = useState(false);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const branchById = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);

  const extStateProxy = useMemo(
    () => ({
      branches,
      branchVariantStock,
      phoneMetaByUnitId,
      accessoryMetaByVariantId,
      installmentsBySaleId: {},
      serviceOrders: [],
      tradeIns: [],
      branchMovements: [],
      saleBranchOverrides: {},
    }),
    [branches, branchVariantStock, phoneMetaByUnitId, accessoryMetaByVariantId],
  );

  const getEffectiveBranchQty = (v: ProductVariant, prodType: 'phone' | 'accessory', branchId: number): number => {
    if (prodType === 'phone') {
      return getBranchPhoneInStockUnits(phoneUnits, branches, branchId, v.id).length;
    }
    return getBranchVariantQuantity(extStateProxy, branchId, v);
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

  const filtered = useMemo(() => {
    const base = filterCatalogVariants({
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
    });
    if (!onlyInBranchStock) return base;
    return base.filter((v) => {
      const p = productById.get(v.productId);
      if (!p) return false;
      return getEffectiveBranchQty(v, p.productType, selectedBranchFilter) > 0;
    });
  }, [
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
    onlyInBranchStock,
    selectedBranchFilter,
    productById,
    branches,
    extStateProxy,
  ]);

  const warehouseStats = useMemo(() => {
    let totalBranchUnits = 0;
    let totalAllUnits = 0;
    let lowCount = 0;
    let branchPhonesInStock = 0;
    for (const v of variants) {
      const p = productById.get(v.productId);
      totalAllUnits += v.stockQuantity;
      const bQty = p
        ? getEffectiveBranchQty(v, p.productType, selectedBranchFilter)
        : getBranchVariantQuantity(extStateProxy, selectedBranchFilter, v);
      totalBranchUnits += bQty;
      if (p?.productType === 'phone') branchPhonesInStock += bQty;
      if (v.stockQuantity <= v.minStock) lowCount += 1;
    }
    const phonesInStock = phoneUnits.filter((u) => u.status === 'in_stock').length;
    return { totalBranchUnits, totalAllUnits, lowCount, phonesInStock, branchPhonesInStock };
  }, [variants, phoneUnits, productById, extStateProxy, selectedBranchFilter, branches]);

  const combinedMovements = useMemo(() => {
    const extRows = branchMovements.map((bm) => ({
      id: bm.id,
      variantId: bm.variantId,
      branchName: branchById.get(bm.branchId)?.name ?? 'Filial',
      targetBranchName: bm.targetBranchId ? branchById.get(bm.targetBranchId)?.name : undefined,
      movementType: bm.actionType,
      quantityDelta: bm.quantityDelta,
      notes: bm.notes,
      createdAt: bm.createdAt,
    }));
    const dbRows = stockMovements.map((m) => ({
      id: `db-${m.id}`,
      variantId: m.variantId,
      branchName: branchById.get(m.warehouseId)?.name ?? branches[0]?.name ?? 'Markaziy filial',
      targetBranchName: undefined,
      movementType: m.movementType,
      quantityDelta: m.quantityDelta,
      notes: m.notes,
      createdAt: m.createdAt,
    }));
    return [...extRows, ...dbRows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [branchMovements, stockMovements, branchById, branches]);

  const openWarehouseOpModal = (
    v: ProductVariant,
    mode: 'kirim' | 'chiqim' | 'transfer' | 'stocktake',
  ) => {
    setOpVariant(v);
    setOpMode(mode);
    setOpBranchId(selectedBranchFilter);
    const otherBranch = branches.find((b) => b.id !== selectedBranchFilter) ?? branches[0];
    setOpTargetBranchId(otherBranch?.id ?? selectedBranchFilter);
    const curBranchQty = getBranchVariantQuantity(extStateProxy, selectedBranchFilter, v);
    setOpQuantity('1');
    setOpCountedQty(String(curBranchQty));
    setOpNotes('');
    setOpError(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !sku.trim()) {
      setFormError('Mahsulot nomi va SKU majburiy.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateProduct({
        name: name.trim(),
        categoryId: Number(categoryId || categories[0]?.id),
        brandId: Number(brandId || brands[0]?.id),
        productType,
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || undefined,
        color: color.trim(),
        storage: storage.trim(),
        model: compatibleModel.trim() || name.trim(),
        compatibleModel: compatibleModel.trim() || name.trim(),
        unit,
        costPrice: costPrice || '0',
        sellingPrice: sellingPrice || '0',
        priceCurrency,
        minStock: Number(minStock) || 0,
      });
      setCreateOpen(false);
      setName('');
      setSku('');
      setBarcode('');
      setColor('');
      setStorage('');
      setCompatibleModel('');
      setCostPrice('');
      setSellingPrice('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opVariant) return;
    setOpError(null);
    const qty = Number(opQuantity);
    const counted = Number(opCountedQty);

    if (opMode !== 'stocktake' && (!Number.isInteger(qty) || qty <= 0)) {
      setOpError('Miqdor musbat butun son bo‘lishi kerak.');
      return;
    }
    if (opMode === 'stocktake' && (!Number.isInteger(counted) || counted < 0)) {
      setOpError('Haqiqiy sanoq manfiy bo‘lmagan butun son bo‘lishi kerak.');
      return;
    }

    setOpSubmitting(true);
    try {
      await onWarehouseOperation({
        mode: opMode,
        variantId: opVariant.id,
        branchId: opBranchId,
        targetBranchId: opMode === 'transfer' ? opTargetBranchId : undefined,
        quantity: qty,
        countedQuantity: opMode === 'stocktake' ? counted : undefined,
        notes:
          opNotes.trim() ||
          (opMode === 'transfer'
            ? 'Filiallararo ko‘chirish'
            : opMode === 'stocktake'
              ? 'Inventarizatsiya sanoq'
              : opMode === 'kirim'
                ? 'Ombor kirimi'
                : 'Ombor chiqimi'),
      });
      setOpVariant(null);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Ombor amalida xatolik.');
    } finally {
      setOpSubmitting(false);
    }
  };

  const previewConverted = useMemo(() => {
    if (!sellingPrice || Number(sellingPrice) <= 0) return null;
    try {
      const sellConv = convertCurrency(sellingPrice, priceCurrency, rate);
      const costConv = convertCurrency(costPrice || 0, priceCurrency, rate);
      const profitEval = evaluateProfitStatus(sellConv.amountUzs, costConv.amountUzs);
      return { sellConv, costConv, profitEval };
    } catch {
      return null;
    }
  }, [sellingPrice, costPrice, priceCurrency, rate]);

  return (
    <div className="space-y-6">
      {/* Section & Multi-Branch Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tanlangan filial</span>
            <WarehouseIcon className="h-4 w-4 text-slate-400" />
          </div>
          <select
            aria-label="Filialni tanlash"
            value={selectedBranchFilter}
            onChange={(e) => setSelectedBranchFilter(Number(e.target.value))}
            className="mt-1.5 w-full rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="mt-1 truncate text-[11px] text-slate-500">
            Jami filiallar: <span className="font-mono tabular-nums">{branches.length}</span> ta
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Katalog variantlari</span>
            <Package className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {variants.length} ta SKU
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {categories.length} kategoriya · {brands.length} brend
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Filial / Umumiy qoldiq</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {warehouseStats.totalBranchUnits} / {warehouseStats.totalAllUnits}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Filialda smartfonlar: {warehouseStats.branchPhonesInStock} ta IMEI (Jami: {warehouseStats.phonesInStock})
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Kam qolgan pozitsiyalar</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              warehouseStats.lowCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {warehouseStats.lowCount} ta
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Minimal qoldiq nazorati</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveSection('catalog')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeSection === 'catalog'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mahsulotlar va Qoldiq ({variants.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('warehouse')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeSection === 'warehouse'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ombor, Ko‘chirish va Sanoq ({combinedMovements.length})
              </button>
            </div>

            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Model, SKU, shtrix-kod, mos model, S/N yoki IMEI..."
                aria-label="Katalogda qidirish"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={onlyInBranchStock}
                onChange={(e) => setOnlyInBranchStock(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-600"
              />
              Faqat omborda bor
            </label>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Yangi mahsulot
            </button>
          </div>
        </div>

        {/* Single-Row Main Category Bar + Contextual Phone Brand Sub-Bar */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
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

      {/* Product Variants Table */}
      {activeSection === 'catalog' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/50 px-4 py-2 text-xs text-slate-500">
            <span>
              Ko‘rsatilmoqda: <strong className="font-mono text-slate-800 tabular-nums">{filtered.length}</strong> ta variant
              {mainCategory === 'phones' && (
                <>
                  {' '}· Kategoriya:{' '}
                  <strong className="text-slate-800">
                    {selectedBrandCategoryId === 'all'
                      ? 'Smartfonlar (Barcha brendlar)'
                      : catById.get(selectedBrandCategoryId)?.name}
                  </strong>
                </>
              )}
              {typeof mainCategory === 'number' && (
                <> · Kategoriya: <strong className="text-slate-800">{catById.get(mainCategory)?.name}</strong></>
              )}
            </span>
            <span>
              Ombor: <strong className="text-slate-800">{branchById.get(selectedBranchFilter)?.name}</strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Mahsulot va mos model</th>
                  <th className="px-4 py-3">SKU / Shtrix-kod</th>
                  <th className="px-4 py-3 text-right">Tannarx / Sotuv</th>
                  <th className="px-4 py-3 text-right">Marja (Foyda/Zarar)</th>
                  <th className="px-4 py-3 text-right">Filial qoldig‘i</th>
                  <th className="px-4 py-3 text-right">Ombor amallari</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      Tanlangan kategoriya, ombor yoki qidiruv bo‘yicha mahsulot topilmadi.
                    </td>
                  </tr>
                ) : (
                  filtered.map((v) => {
                    const prod = productById.get(v.productId);
                    if (!prod) return null;
                    const cat = catById.get(prod.categoryId);
                    const brand = brandById.get(prod.brandId);
                    const accMeta = accessoryMetaByVariantId[String(v.id)];
                    const unitLabel = prod.productType === 'phone' ? 'ta IMEI' : accMeta?.unit ?? 'dona';

                    const liveSell =
                      v.priceCurrency === 'USD'
                        ? convertCurrency(v.sellingPriceUsd, 'USD', rate)
                        : convertCurrency(v.sellingPriceUzs, 'UZS', rate);
                    const profitEval = evaluateProfitStatus(liveSell.amountUzs, v.costPriceUzs);
                    const branchQty = getEffectiveBranchQty(v, prod.productType, selectedBranchFilter);
                    const isLow = branchQty <= v.minStock;

                    const qLower = search.trim().toLowerCase();
                    const matchedUnit =
                      qLower.length >= 4 && prod.productType === 'phone'
                        ? phoneUnits.find((u) => {
                            if (u.variantId !== v.id) return false;
                            const meta = phoneMetaByUnitId[String(u.id)];
                            const im1 = u.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '';
                            const fallbackSn = im1 ? `sn-${im1.slice(-6)}`.toLowerCase() : '';
                            return (
                              u.imeis.some((im) => im.imei.toLowerCase().includes(qLower)) ||
                              (meta?.serialNumber && meta.serialNumber.toLowerCase().includes(qLower)) ||
                              (fallbackSn && fallbackSn.includes(qLower))
                            );
                          })
                        : undefined;

                    return (
                      <tr key={v.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <ProductThumb
                              src={prod.image}
                              alt={prod.name}
                              productType={prod.productType}
                              sizeClass="h-10 w-10"
                            />
                            <div>
                              <div className="font-medium text-slate-900">{prod.name}</div>
                              <div className="text-xs text-slate-500">
                                {[brand?.name, cat?.name, v.storage, v.color].filter(Boolean).join(' · ')}
                              </div>
                              {prod.productType === 'accessory' && accMeta?.compatibleModel && (
                                <div className="text-[11px] text-sky-700">
                                  Mos: {accMeta.compatibleModel}
                                </div>
                              )}
                              {matchedUnit && (
                                <div className="mt-0.5 font-mono text-[11px] text-sky-700 tabular-nums">
                                  Topildi: {matchedUnit.imeis.map((im) => im.imei).join(' / ')}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                          <div className="font-semibold text-slate-800">{v.sku}</div>
                          {v.barcode && <div className="text-[11px] text-slate-400">{v.barcode}</div>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div className="font-semibold text-slate-900">{formatUzs(liveSell.amountUzs)}</div>
                          <div className="text-[11px] text-slate-500">{formatUsd(liveSell.amountUsd)}</div>
                          <div className="text-[11px] text-slate-400">
                            Tannarx: {formatUzs(v.costPriceUzs)} ({formatUsd(v.costPriceUsd)})
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div
                            className={
                              profitEval.isBelowCost
                                ? 'font-semibold text-red-700'
                                : profitEval.status === 'break_even'
                                  ? 'text-slate-500'
                                  : 'font-medium text-emerald-700'
                            }
                          >
                            {profitEval.isBelowCost
                              ? `${formatUzs(profitEval.profitUzs)} zarar`
                              : profitEval.status === 'break_even'
                                ? '0 so‘m'
                                : `+${formatUzs(profitEval.profitUzs)}`}
                          </div>
                          <div className="text-[11px] text-slate-400">{profitEval.marginPct}%</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div className={isLow ? 'font-semibold text-red-700' : 'font-semibold text-slate-900'}>
                            {branchQty} {unitLabel}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Jami: {v.stockQuantity} · Min: {v.minStock}
                          </div>
                          {isLow && <div className="text-[11px] text-red-600">Kam qoldiq</div>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {prod.productType === 'accessory' ? (
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openWarehouseOpModal(v, 'kirim')}
                                className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                              >
                                + Kirim
                              </button>
                              <button
                                type="button"
                                onClick={() => openWarehouseOpModal(v, 'chiqim')}
                                className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                              >
                                - Chiqim
                              </button>
                              {branches.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => openWarehouseOpModal(v, 'transfer')}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <ArrowLeftRight className="h-3 w-3" />
                                  Ko‘chirish
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openWarehouseOpModal(v, 'stocktake')}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <ClipboardCheck className="h-3 w-3" />
                                Sanoq
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">IMEI orqali boshqariladi</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-Branch Stock Matrix when in warehouse mode */}
      {activeSection === 'warehouse' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Filiallar kesimida qoldiqlar va tezkor ko‘chirish
              </h3>
            </div>
            <span className="text-xs text-slate-500">Kirim, chiqim, ko‘chirish va inventarizatsiya</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 pr-4">Mahsulot / SKU</th>
                  {branches.map((b) => (
                    <th key={b.id} className="pb-2 pr-4 text-right">
                      {b.name}
                    </th>
                  ))}
                  <th className="pb-2 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((v) => {
                  const p = productById.get(v.productId);
                  if (!p) return null;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">
                          {p.name} {v.storage ? `(${v.storage})` : ''}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">{v.sku}</div>
                      </td>
                      {branches.map((b) => {
                        const qty = getEffectiveBranchQty(v, p.productType, b.id);
                        return (
                          <td
                            key={b.id}
                            className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                              qty <= v.minStock ? 'font-semibold text-amber-700' : 'text-slate-800'
                            }`}
                          >
                            {p.productType === 'phone' ? `${qty} IMEI` : qty}
                          </td>
                        );
                      })}
                      <td className="py-2.5 text-right">
                        {p.productType === 'accessory' ? (
                          <button
                            type="button"
                            onClick={() => openWarehouseOpModal(v, 'transfer')}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            Boshqarish
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">IMEI</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Movements History */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Ombor harakatlari tarixi (Doimiy jurnal)
            </h3>
            <p className="text-xs text-slate-500">
              Kirim, chiqim, filiallararo ko‘chirish, sotuv, qaytarish va inventarizatsiya harakatlari
            </p>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 pr-4">Mahsulot</th>
                <th className="pb-2 pr-4">Filial</th>
                <th className="pb-2 pr-4">Harakat turi</th>
                <th className="pb-2 pr-4">Izoh</th>
                <th className="pb-2 pr-4">Sana</th>
                <th className="pb-2 text-right">O‘zgarish</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(activeSection === 'warehouse'
                ? combinedMovements
                : combinedMovements.slice(0, 12)
              ).map((m) => {
                const v = variantById.get(m.variantId);
                const p = v ? productById.get(v.productId) : undefined;
                const movMeta = MOVEMENT_LABELS[m.movementType] ?? {
                  label: m.movementType,
                  badgeClass: 'bg-slate-100 text-slate-700',
                };
                return (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-800">
                      {p?.name ?? 'Mahsulot'} ·{' '}
                      <span className="font-mono font-normal text-slate-500">{v?.sku}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {m.branchName}
                      {m.targetBranchName ? ` → ${m.targetBranchName}` : ''}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${movMeta.badgeClass}`}
                      >
                        {movMeta.label}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-500">{m.notes}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(m.createdAt).toLocaleString('uz-UZ')}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                        m.quantityDelta > 0 ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Product Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi mahsulot va variant qo‘shish"
        subtitle="Aksessuarlar uchun mos telefon modeli, shtrix-kod va o‘lchov birligini kiriting."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700">
                Mahsulot nomi
              </label>
              <input
                id="prod-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: MagSafe Silicone Case"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-type" className="block text-xs font-medium text-slate-700">
                Hisob turi
              </label>
              <select
                id="prod-type"
                value={productType}
                onChange={(e) => setProductType(e.target.value as 'phone' | 'accessory')}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="phone">Smartfon (IMEI bo‘yicha)</option>
                <option value="accessory">Aksessuar (Miqdor bo‘yicha)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="prod-cat" className="block text-xs font-medium text-slate-700">
                  Kategoriya / Turi
                </label>
                {onCreateCategory && (
                  <button
                    type="button"
                    onClick={() => setShowNewCat((p) => !p)}
                    className="text-[11px] font-semibold text-sky-700 hover:underline"
                  >
                    + Yangi
                  </button>
                )}
              </div>
              <select
                id="prod-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {showNewCat && onCreateCategory && (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Kategoriya nomi"
                    className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newCatName.trim()) return;
                      const created = await onCreateCategory(newCatName.trim());
                      setCategoryId(String(created.id));
                      setNewCatName('');
                      setShowNewCat(false);
                    }}
                    className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Qo‘shish
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="prod-brand" className="block text-xs font-medium text-slate-700">
                  Brend
                </label>
                {onCreateBrand && (
                  <button
                    type="button"
                    onClick={() => setShowNewBrand((p) => !p)}
                    className="text-[11px] font-semibold text-sky-700 hover:underline"
                  >
                    + Yangi
                  </button>
                )}
              </div>
              <select
                id="prod-brand"
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              {showNewBrand && onCreateBrand && (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    placeholder="Brend nomi"
                    className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newBrandName.trim()) return;
                      const created = await onCreateBrand(newBrandName.trim());
                      setBrandId(String(created.id));
                      setNewBrandName('');
                      setShowNewBrand(false);
                    }}
                    className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Qo‘shish
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="prod-compat" className="block text-xs font-medium text-slate-700">
                Mos keluvchi telefon modeli
              </label>
              <input
                id="prod-compat"
                value={compatibleModel}
                onChange={(e) => setCompatibleModel(e.target.value)}
                placeholder="Masalan: iPhone 16 Pro / Galaxy S25 Ultra / Universal"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-unit" className="block text-xs font-medium text-slate-700">
                O‘lchov birligi
              </label>
              <select
                id="prod-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as AccessorySpecMeta['unit'])}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="dona">dona</option>
                <option value="quti">quti</option>
                <option value="komplekt">komplekt</option>
                <option value="metr">metr</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700">
                SKU kodi *
              </label>
              <input
                id="prod-sku"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="APL-16PM-256"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-700">
                Shtrix-kod
              </label>
              <input
                id="prod-barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="195949012399"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-color" className="block text-xs font-medium text-slate-700">
                Rang
              </label>
              <input
                id="prod-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Natural Titanium"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-storage" className="block text-xs font-medium text-slate-700">
                Xotira / O‘lcham
              </label>
              <input
                id="prod-storage"
                value={storage}
                onChange={(e) => setStorage(e.target.value)}
                placeholder="256 GB"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="prod-curr" className="block text-xs font-medium text-slate-700">
                Valyuta
              </label>
              <select
                id="prod-curr"
                value={priceCurrency}
                onChange={(e) => setPriceCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="USD">USD</option>
                <option value="UZS">UZS</option>
              </select>
            </div>
            <div>
              <label htmlFor="prod-cost" className="block text-xs font-medium text-slate-700">
                Tannarx
              </label>
              <input
                id="prod-cost"
                type="number"
                min="0"
                step="any"
                required
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-sell" className="block text-xs font-medium text-slate-700">
                Sotuv narxi
              </label>
              <input
                id="prod-sell"
                type="number"
                min="0"
                step="any"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-min" className="block text-xs font-medium text-slate-700">
                Min qoldiq
              </label>
              <input
                id="prod-min"
                type="number"
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          {previewConverted && (
            <div
              className={`rounded-md border px-3 py-2 text-xs font-mono tabular-nums space-y-0.5 ${
                previewConverted.profitEval.isBelowCost
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <div>
                Sotuv (1 USD = {formatUzs(rate)}): {formatUzs(previewConverted.sellConv.amountUzs)} ·{' '}
                {formatUsd(previewConverted.sellConv.amountUsd)}
              </div>
              <div>
                Marja:{' '}
                {previewConverted.profitEval.isBelowCost
                  ? `ZARAR (${formatUzs(previewConverted.profitEval.profitUzs)} — tannarxdan past!)`
                  : `+${formatUzs(previewConverted.profitEval.profitUzs)} (${previewConverted.profitEval.marginPct}%)`}
              </div>
            </div>
          )}

          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting ? 'Saqlanmoqda...' : 'Mahsulotni saqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Warehouse Operations Modal: Kirim / Chiqim / Transfer / Stocktake */}
      <Modal
        open={Boolean(opVariant)}
        onClose={() => setOpVariant(null)}
        title="Ombor operatsiyasi (Kirim / Chiqim / Ko‘chirish / Sanoq)"
        subtitle={
          opVariant
            ? `${productById.get(opVariant.productId)?.name} · SKU: ${opVariant.sku}`
            : ''
        }
      >
        {opVariant && (
          <form onSubmit={handleOpSubmit} className="space-y-4">
            <div className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-1 text-xs">
              {(
                [
                  ['kirim', 'Kirim'],
                  ['chiqim', 'Chiqim'],
                  ['transfer', 'Ko‘chirish'],
                  ['stocktake', 'Sanoq'],
                ] as const
              ).map(([mKey, mLabel]) => (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => {
                    setOpMode(mKey);
                    setOpError(null);
                    if (mKey === 'stocktake') {
                      const cur = getBranchVariantQuantity(extStateProxy, opBranchId, opVariant);
                      setOpCountedQty(String(cur));
                    }
                  }}
                  className={`rounded py-1.5 font-semibold transition-colors ${
                    opMode === mKey ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {mLabel}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="op-branch" className="block text-xs font-medium text-slate-700">
                  {opMode === 'transfer' ? 'Qaysi filialdan' : 'Filial'}
                </label>
                <select
                  id="op-branch"
                  value={opBranchId}
                  onChange={(e) => {
                    const bId = Number(e.target.value);
                    setOpBranchId(bId);
                    if (opMode === 'stocktake') {
                      const cur = getBranchVariantQuantity(extStateProxy, bId, opVariant);
                      setOpCountedQty(String(cur));
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (Qoldiq: {getBranchVariantQuantity(extStateProxy, b.id, opVariant)})
                    </option>
                  ))}
                </select>
              </div>

              {opMode === 'transfer' && (
                <div>
                  <label htmlFor="op-target" className="block text-xs font-medium text-slate-700">
                    Qaysi filialga
                  </label>
                  <select
                    id="op-target"
                    value={opTargetBranchId}
                    onChange={(e) => setOpTargetBranchId(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} (Qoldiq: {getBranchVariantQuantity(extStateProxy, b.id, opVariant)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {opMode === 'stocktake' ? (
                <div>
                  <label htmlFor="op-counted" className="block text-xs font-medium text-slate-700">
                    Haqiqiy sanoq (dona)
                  </label>
                  <input
                    id="op-counted"
                    type="number"
                    min="0"
                    required
                    value={opCountedQty}
                    onChange={(e) => setOpCountedQty(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="op-qty" className="block text-xs font-medium text-slate-700">
                    Miqdor
                  </label>
                  <input
                    id="op-qty"
                    type="number"
                    min="1"
                    required
                    value={opQuantity}
                    onChange={(e) => setOpQuantity(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              )}
            </div>

            {opMode === 'stocktake' && (
              <div className="rounded bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 tabular-nums flex justify-between">
                <span>
                  Tizimdagi qoldiq: {getBranchVariantQuantity(extStateProxy, opBranchId, opVariant)}
                </span>
                <span>
                  Farq:{' '}
                  {(Number(opCountedQty) || 0) -
                    getBranchVariantQuantity(extStateProxy, opBranchId, opVariant)}
                </span>
              </div>
            )}

            <div>
              <label htmlFor="op-notes" className="block text-xs font-medium text-slate-700">
                Sabab / izoh
              </label>
              <input
                id="op-notes"
                value={opNotes}
                onChange={(e) => setOpNotes(e.target.value)}
                placeholder="Hujjat raqami yoki izoh..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>

            {opError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {opError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpVariant(null)}
                className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={opSubmitting}
                className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {opSubmitting ? 'Saqlanmoqda...' : 'Tasdiqlash'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
