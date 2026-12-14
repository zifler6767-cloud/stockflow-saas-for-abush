import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, Search, ShieldCheck, Smartphone } from 'lucide-react';
import { formatUsd, formatUzs } from '../lib/currency';
import {
  computeWarrantyExpiry,
  sortPhoneCategories,
  type BranchItem,
  type PhoneUnitMeta,
} from '../lib/erp-extensions';
import type { Purchase, Sale, StoreSnapshot } from '../types/stockflow';

interface PhonesImeiViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  phoneMetaByUnitId: Record<string, PhoneUnitMeta>;
}

const STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  in_stock: { label: 'Omborda', badgeClass: 'bg-emerald-50 text-emerald-700' },
  sold: { label: 'Sotilgan', badgeClass: 'bg-slate-100 text-slate-700' },
  returned: { label: 'Qaytarilgan', badgeClass: 'bg-amber-50 text-amber-800' },
  reserved: { label: 'Band qilingan', badgeClass: 'bg-sky-50 text-sky-700' },
  defective: { label: 'Nuqsonli', badgeClass: 'bg-red-50 text-red-700' },
};

export const PhonesImeiView: React.FC<PhonesImeiViewProps> = ({
  snapshot,
  branches,
  phoneMetaByUnitId,
}) => {
  const {
    phoneUnits,
    variants,
    products,
    categories,
    brands,
    warehouses,
    sales,
    customers,
    purchases,
    suppliers,
  } = snapshot;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<number | 'all'>('all');

  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const warehouseById = useMemo(() => new Map(warehouses.map((w) => [w.id, w])), [warehouses]);
  const branchById = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const supplierById = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  const categoryUnitCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const u of phoneUnits) {
      const v = variantById.get(u.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      if (!p) continue;
      map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [phoneUnits, variantById, productById]);

  const phoneCategories = useMemo(
    () =>
      sortPhoneCategories(categories).filter(
        (cat) => (categoryUnitCounts.get(cat.id) ?? 0) > 0,
      ),
    [categories, categoryUnitCounts],
  );

  // Link unit -> sale
  const saleByPhoneUnitId = useMemo(() => {
    const map = new Map<number, Sale>();
    for (const sale of sales) {
      for (const item of sale.items) {
        for (const uid of item.phoneUnitIds) {
          if (!map.has(uid)) {
            map.set(uid, sale);
          }
        }
      }
    }
    return map;
  }, [sales]);

  // Link unit -> intake purchase (via purchaseItemId or matching timestamp/reference)
  const purchaseById = useMemo(() => {
    const map = new Map<number, Purchase>();
    for (const p of purchases) map.set(p.id, p);
    return map;
  }, [purchases]);

  const mainBranchId = branches[0]?.id;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return phoneUnits.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      const v = variantById.get(u.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      if (selectedCategoryId !== 'all' && p?.categoryId !== selectedCategoryId) return false;
      if (selectedBranchId !== 'all') {
        const matchesDirect = u.warehouseId === selectedBranchId;
        const matchesMainFallback =
          selectedBranchId === mainBranchId &&
          !branches.some((b) => b.id !== mainBranchId && b.id === u.warehouseId);
        if (!matchesDirect && !matchesMainFallback) return false;
      }
      if (!q) return true;
      const cat = p ? catById.get(p.categoryId) : undefined;
      const brand = p ? brandById.get(p.brandId) : undefined;
      const linkedSale = saleByPhoneUnitId.get(u.id);
      const meta = phoneMetaByUnitId[String(u.id)];
      const imei1 = u.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '';
      const fallbackSn = imei1 ? `sn-${imei1.slice(-6)}`.toLowerCase() : '';
      return (
        u.imeis.some((im) => im.imei.toLowerCase().includes(q)) ||
        (meta?.serialNumber && meta.serialNumber.toLowerCase().includes(q)) ||
        (fallbackSn && fallbackSn.includes(q)) ||
        (meta?.intakeInvoiceNumber && meta.intakeInvoiceNumber.toLowerCase().includes(q)) ||
        (p?.name.toLowerCase().includes(q) ?? false) ||
        (brand?.name.toLowerCase().includes(q) ?? false) ||
        (cat?.name.toLowerCase().includes(q) ?? false) ||
        (v?.model.toLowerCase().includes(q) ?? false) ||
        (v?.sku.toLowerCase().includes(q) ?? false) ||
        (v?.barcode && v.barcode.toLowerCase().includes(q)) ||
        (v?.color.toLowerCase().includes(q) ?? false) ||
        (v?.storage.toLowerCase().includes(q) ?? false) ||
        (linkedSale?.invoiceNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    phoneUnits,
    statusFilter,
    selectedCategoryId,
    selectedBranchId,
    mainBranchId,
    branches,
    search,
    variantById,
    productById,
    catById,
    brandById,
    saleByPhoneUnitId,
    phoneMetaByUnitId,
  ]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      all: phoneUnits.length,
      in_stock: 0,
      sold: 0,
      returned: 0,
      reserved: 0,
      defective: 0,
    };
    for (const u of phoneUnits) {
      map[u.status] = (map[u.status] ?? 0) + 1;
    }
    return map;
  }, [phoneUnits]);

  const nonInStockMatches = useMemo(() => {
    if (!search.trim()) return [];
    return filtered.filter((u) => u.status !== 'in_stock');
  }, [search, filtered]);

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Brend, model, IMEI1, IMEI2, S/N, SKU, shtrix-kod..."
                aria-label="IMEI va seriya raqami bo'yicha qidirish"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 font-mono text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Ombor yoki filial bo'yicha filter"
                value={selectedBranchId}
                onChange={(e) =>
                  setSelectedBranchId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
              >
                <option value="all">Barcha omborlar ({phoneUnits.length})</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
            {(
              [
                ['all', `Barchasi (${counts.all ?? 0})`],
                ['in_stock', `Omborda (${counts.in_stock ?? 0})`],
                ['sold', `Sotilgan (${counts.sold ?? 0})`],
                ['returned', `Qaytarilgan (${counts.returned ?? 0})`],
                ['reserved', `Band (${counts.reserved ?? 0})`],
                ['defective', `Nuqsonli (${counts.defective ?? 0})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Strict Phone Brand Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
              selectedCategoryId === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Barcha brendlar ({phoneUnits.length})
          </button>
          {phoneCategories.map((cat) => {
            const count = categoryUnitCounts.get(cat.id) ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  selectedCategoryId === cat.id
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {nonInStockMatches.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Qidiruv natijasida{' '}
            <strong className="font-mono tabular-nums">{nonInStockMatches.length}</strong> ta
            sotilgan, qaytarilgan yoki nuqsonli qurilma mavjud — ularni kassada qayta sotib bo‘lmaydi.
          </span>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Qidiruv bo‘yicha smartfon qurilmalari topilmadi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Qurilma / Model</th>
                  <th className="px-4 py-3">IMEI 1 / IMEI 2 / S/N</th>
                  <th className="px-4 py-3">Filial va Kafolat</th>
                  <th className="px-4 py-3">Kirim / Savdo / Qaytarish zanjiri</th>
                  <th className="px-4 py-3 text-right">Xarid narxi</th>
                  <th className="px-4 py-3 text-right">Holati</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((unit) => {
                  const v = variantById.get(unit.variantId);
                  const p = v ? productById.get(v.productId) : undefined;
                  const br = branchById.get(unit.warehouseId) ?? warehouseById.get(unit.warehouseId);
                  const imei1 = unit.imeis.find((i) => i.slotLabel === 'IMEI1')?.imei ?? '—';
                  const imei2 = unit.imeis.find((i) => i.slotLabel === 'IMEI2')?.imei;
                  const meta = phoneMetaByUnitId[String(unit.id)];
                  const serialNumber = meta?.serialNumber || `SN-${imei1.slice(-6)}`;
                  const warrantyMonths = meta?.warrantyMonths ?? 12;

                  const linkedSale = saleByPhoneUnitId.get(unit.id);
                  const linkedCust =
                    linkedSale?.customerId ? customerById.get(linkedSale.customerId) : null;

                  const linkedPurchase =
                    (unit.purchaseItemId ? purchaseById.get(unit.purchaseItemId) : undefined) ??
                    purchases[0];
                  const intakeInv = meta?.intakeInvoiceNumber ?? linkedPurchase?.invoiceNumber ?? 'PR-BOSHLANGICH';
                  const intakeSup =
                    meta?.intakeSupplierName ??
                    (linkedPurchase ? supplierById.get(linkedPurchase.supplierId)?.name : undefined) ??
                    'Rasmiy ta’minotchi';

                  const warrantyBaseDate = linkedSale?.createdAt ?? unit.receivedAt;
                  const warrantyUntil =
                    meta?.warrantyExpiresAt ||
                    (warrantyMonths > 0 ? computeWarrantyExpiry(warrantyBaseDate, warrantyMonths) : '');

                  const st = STATUS_LABELS[unit.status] ?? {
                    label: unit.status,
                    badgeClass: 'bg-slate-100 text-slate-700',
                  };

                  return (
                    <tr key={unit.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Smartphone className="h-4 w-4 text-slate-400 shrink-0" />
                          <div>
                            <div className="font-medium text-slate-900">{p?.name ?? 'Smartfon'}</div>
                            <div className="text-xs text-slate-500">
                              {[v?.storage, v?.color, v?.sku].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">IMEI1: {imei1}</div>
                        {imei2 && <div className="text-slate-500">IMEI2: {imei2}</div>}
                        <div className="text-[11px] text-slate-400">S/N: {serialNumber}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>{br?.name ?? 'Markaziy filial'}</div>
                        <div className="text-slate-400">{unit.conditionNotes}</div>
                        <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-sky-700 tabular-nums">
                          <ShieldCheck className="h-3 w-3" />
                          Kafolat: {warrantyMonths} oy
                          {warrantyUntil ? ` (gacha ${warrantyUntil})` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs space-y-0.5">
                        <div className="text-slate-600">
                          <span className="text-slate-400">Kirim:</span>{' '}
                          <span className="font-mono font-medium text-slate-800 tabular-nums">
                            {intakeInv}
                          </span>{' '}
                          <span className="text-slate-500">({intakeSup})</span>
                        </div>
                        {linkedSale ? (
                          <div className="text-slate-600">
                            <span className="text-slate-400">Savdo:</span>{' '}
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {linkedSale.invoiceNumber}
                            </span>{' '}
                            <span className="text-slate-500">
                              ({linkedCust ? linkedCust.name : 'Naqd mijoz'})
                            </span>
                          </div>
                        ) : (
                          <div className="text-slate-400">Savdo: Hali sotilmagan</div>
                        )}
                        {(unit.status === 'returned' || linkedSale?.status === 'returned') && (
                          <div className="font-medium text-amber-800">
                            Qaytarish: {meta?.returnReason ?? 'Mijoz tomonidan qaytarilgan'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        <div className="font-medium text-slate-900">{formatUzs(unit.costUzs)}</div>
                        <div className="text-slate-500">{formatUsd(unit.costUsd)}</div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-block rounded px-2.5 py-1 text-xs font-semibold ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
