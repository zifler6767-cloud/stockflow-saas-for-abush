import React, { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Eye,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { formatUsd, formatUzs } from '../../lib/currency';
import { loadStoreExtensionState } from '../../lib/erp-extensions';
import { marketplaceFetch } from '../../lib/marketplace-session';
import type {
  CurrencyCode,
  MarketplaceListing,
  ModerationStatus,
  StoreSnapshot,
} from '../../types/stockflow';
import { CatalogInventoryView } from '../CatalogInventoryView';
import { PhonesImeiView } from '../PhonesImeiView';

interface SellerStudioViewProps {
  studioListings: MarketplaceListing[];
  snapshot: StoreSnapshot | null;
  onOpenUpload: () => void;
  onRefreshMarketplace: () => Promise<void>;
  onCreateProduct: (payload: {
    name: string;
    categoryId: number;
    brandId: number;
    productType: 'phone' | 'accessory';
    sku: string;
    color?: string;
    model?: string;
    storage?: string;
    costPrice: string;
    sellingPrice: string;
    priceCurrency: CurrencyCode;
    minStock: number;
  }) => Promise<void>;
  onAdjustStock: (payload: { variantId: number; quantityDelta: number; notes: string }) => Promise<void>;
}

type StudioTab = 'moderation' | 'inventory' | 'imei';

const MOD_STATUS_TONES: Record<ModerationStatus, string> = {
  Tekshiruvda: 'border-amber-200 bg-amber-50 text-amber-800',
  Tasdiqlangan: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Bron qilingan': 'border-sky-200 bg-sky-50 text-sky-800',
  Sotilgan: 'border-slate-200 bg-slate-100 text-slate-700',
  'Rad etilgan': 'border-red-200 bg-red-50 text-red-700',
};

export const SellerStudioView: React.FC<SellerStudioViewProps> = ({
  studioListings,
  snapshot,
  onOpenUpload,
  onRefreshMarketplace,
  onCreateProduct,
  onAdjustStock,
}) => {
  const [subTab, setSubTab] = useState<StudioTab>('moderation');
  const [statusFilter, setStatusFilter] = useState<ModerationStatus | 'Barchasi'>('Barchasi');
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const extFallback = useMemo(
    () =>
      snapshot
        ? loadStoreExtensionState(snapshot.store.id, snapshot.warehouses, snapshot.variants)
        : null,
    [snapshot],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      Barchasi: studioListings.length,
      Tekshiruvda: 0,
      Tasdiqlangan: 0,
      'Bron qilingan': 0,
      Sotilgan: 0,
      'Rad etilgan': 0,
    };
    for (const item of studioListings) {
      map[item.moderationStatus] = (map[item.moderationStatus] ?? 0) + 1;
    }
    return map;
  }, [studioListings]);

  const filtered = useMemo(() => {
    if (statusFilter === 'Barchasi') return studioListings;
    return studioListings.filter((l) => l.moderationStatus === statusFilter);
  }, [studioListings, statusFilter]);

  const handleModerate = async (listingId: number, nextStatus: ModerationStatus) => {
    setBusyId(listingId);
    try {
      const note =
        nextStatus === 'Tasdiqlangan'
          ? 'Moderator tomonidan tasdiqlandi.'
          : nextStatus === 'Rad etilgan'
            ? 'Qo‘shimcha ma’lumot yoki surat talab qilinadi.'
            : nextStatus === 'Sotilgan'
              ? 'Qurilma sotildi deb belgilandi.'
              : 'Qayta tekshiruvga o‘tkazildi.';
      const res = await marketplaceFetch(`/api/v1/marketplace/listings/${listingId}/moderation`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note }),
      });
      if (!res.ok) throw new Error('Moderatsiya holatini yangilab bo‘lmadi.');
      await onRefreshMarketplace();
    } catch (err) {
      console.error('Moderation update error:', err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Studio Switcher */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab('moderation')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'moderation'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            E’lonlar va Moderatsiya
          </button>
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" />
            Do‘kon ombori
          </button>
          <button
            type="button"
            onClick={() => setSubTab('imei')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'imei'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Ombor IMEI nazorati
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Yangi e’lon qo‘shish
        </button>
      </div>

      {subTab === 'moderation' && (
        <div className="space-y-4">
          {/* Moderation Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  'Barchasi',
                  'Tekshiruvda',
                  'Tasdiqlangan',
                  'Bron qilingan',
                  'Sotilgan',
                  'Rad etilgan',
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'border-sky-600 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {st} ({counts[st] ?? 0})
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              To‘liq IMEI faqat sotuvchi va moderator tekshiruvi uchun ochiladi.
            </span>
          </div>

          {/* Moderation Table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-500">
                    <th className="px-4 py-3">Qurilma va holati</th>
                    <th className="px-4 py-3">Sotuvchi</th>
                    <th className="px-4 py-3">IMEI nazorati</th>
                    <th className="px-4 py-3 text-right">Narxi</th>
                    <th className="px-4 py-3">Moderatsiya holati</th>
                    <th className="px-4 py-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => {
                    const revealed = Boolean(revealedIds[item.id]);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{item.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {item.conditionCategory}
                            {item.conditionTier ? ` · ${item.conditionTier}` : ''} · {item.deviceType}
                            {item.batteryHealth !== null ? ` · Batareya ${item.batteryHealth}%` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <div className="font-medium">{item.sellerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.sellerType} · {item.sellerCity}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-900">
                              {revealed && item.imeiFull
                                ? item.imeiFull
                                : item.imeiMasked || 'Kiritilmagan'}
                            </span>
                            {item.imeiFull && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                                }
                                title="To‘liq IMEI ni ko‘rish"
                                aria-label={`${item.title} to‘liq IMEI ni ko‘rish`}
                                className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                              >
                                <Eye className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[10px] font-sans text-slate-500">
                            {!item.imeiMasked && item.deviceType !== 'Smartfon'
                              ? 'IMEI talab qilinmaydi'
                              : item.isImeiRegistered
                                ? 'UZIMEI ro‘yxatdan o‘tgan'
                                : 'Tekshirilmagan'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">{formatUzs(item.priceUzs)}</div>
                          <div className="text-[11px] text-slate-500">{formatUsd(item.priceUsd)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                              MOD_STATUS_TONES[item.moderationStatus]
                            }`}
                          >
                            {item.moderationStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {item.moderationStatus !== 'Tasdiqlangan' && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleModerate(item.id, 'Tasdiqlangan')}
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {item.moderationStatus === 'Bron qilingan'
                                  ? 'Bronni ochish'
                                  : 'Tasdiqlash'}
                              </button>
                            )}
                            {(item.moderationStatus === 'Tasdiqlangan' ||
                              item.moderationStatus === 'Bron qilingan') && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleModerate(item.id, 'Sotilgan')}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Sotildi
                              </button>
                            )}
                            {item.moderationStatus !== 'Rad etilgan' && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleModerate(item.id, 'Rad etilgan')}
                                className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                              >
                                <XCircle className="h-3 w-3" />
                                Rad etish
                              </button>
                            )}
                            {item.moderationStatus !== 'Tekshiruvda' && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleModerate(item.id, 'Tekshiruvda')}
                                className="inline-flex items-center gap-1 rounded border border-amber-200 bg-white px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50"
                              >
                                <ShieldAlert className="h-3 w-3" />
                                Tekshiruvga
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'inventory' && snapshot && extFallback && (
        <CatalogInventoryView
          snapshot={snapshot}
          branches={extFallback.branches}
          activeBranchId={extFallback.branches[0]?.id ?? 1}
          branchVariantStock={extFallback.branchVariantStock}
          accessoryMetaByVariantId={extFallback.accessoryMetaByVariantId}
          branchMovements={extFallback.branchMovements}
          onCreateProduct={onCreateProduct}
          onWarehouseOperation={async (payload) => {
            const delta =
              payload.mode === 'kirim'
                ? payload.quantity
                : payload.mode === 'chiqim'
                  ? -payload.quantity
                  : 0;
            await onAdjustStock({
              variantId: payload.variantId,
              quantityDelta: delta,
              notes: payload.notes,
            });
          }}
        />
      )}

      {subTab === 'imei' && snapshot && extFallback && (
        <PhonesImeiView
          snapshot={snapshot}
          branches={extFallback.branches}
          phoneMetaByUnitId={extFallback.phoneMetaByUnitId}
        />
      )}
    </div>
  );
};
