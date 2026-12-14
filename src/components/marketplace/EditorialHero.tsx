import React, { useState } from 'react';
import { Plus, Smartphone, Sparkles, Tag, UserCheck } from 'lucide-react';
import type { MarketplaceFilterState, MarketplaceListing } from '../../types/stockflow';

interface EditorialHeroProps {
  listings: MarketplaceListing[];
  filters: MarketplaceFilterState;
  onQuickDiscovery: (patch: Partial<MarketplaceFilterState>) => void;
  onOpenUpload: () => void;
}

export const EditorialHero: React.FC<EditorialHeroProps> = ({
  listings,
  filters,
  onQuickDiscovery,
  onOpenUpload,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const totalCount = listings.length;
  const offerOpenCount = listings.filter(
    (l) => l.acceptsOffers && l.moderationStatus === 'Tasdiqlangan',
  ).length;
  const individualCount = listings.filter((l) => l.sellerType === 'Shaxsiy sotuvchi').length;
  const refurbishedCount = listings.filter((l) => l.conditionCategory === 'Qayta tiklangan').length;

  const isRefurbActive = filters.condition === 'Qayta tiklangan';
  const isUsedBestActive = filters.condition === 'Ishlatilgan' && filters.minBattery === '85';
  const isPersonalActive = filters.sellerType === 'Shaxsiy sotuvchi';
  const isOffersActive = filters.onlyAcceptsOffers;

  const quickEntries = [
    {
      key: 'refurb',
      label: 'Qayta tiklangan',
      count: refurbishedCount,
      icon: Sparkles,
      active: isRefurbActive,
      onClick: () =>
        onQuickDiscovery({
          condition: isRefurbActive ? 'Barchasi' : 'Qayta tiklangan',
        }),
    },
    {
      key: 'used-good',
      label: 'Ishlatilgan · A’lo',
      count: listings.filter(
        (l) => l.conditionCategory === 'Ishlatilgan' && (l.batteryHealth ?? 0) >= 85,
      ).length,
      icon: Smartphone,
      active: isUsedBestActive,
      onClick: () =>
        onQuickDiscovery({
          condition: isUsedBestActive ? 'Barchasi' : 'Ishlatilgan',
          minBattery: isUsedBestActive ? '' : '85',
        }),
    },
    {
      key: 'personal',
      label: 'Shaxsiy sotuvchidan',
      count: individualCount,
      icon: UserCheck,
      active: isPersonalActive,
      onClick: () =>
        onQuickDiscovery({
          sellerType: isPersonalActive ? 'Barchasi' : 'Shaxsiy sotuvchi',
        }),
    },
    {
      key: 'offers',
      label: 'Taklifga ochiq',
      count: offerOpenCount,
      icon: Tag,
      active: isOffersActive,
      onClick: () =>
        onQuickDiscovery({
          onlyAcceptsOffers: !isOffersActive,
        }),
    },
  ];

  return (
    <section
      aria-label="StockFlow Bozor vitrinasi"
      className="border-b border-slate-200/90 bg-gradient-to-br from-[#FBFBF9] via-white to-[#F2F6FA]"
    >
      <div className="mx-auto max-w-[1400px] px-4 py-4 lg:px-6 lg:py-5">
        <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          {/* Left: Compact Editorial Headline + Quick Triggers + Live Counts */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                <span>StockFlow Bozor</span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500">Telefon va elektronika bozori</span>
              </div>

              <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-950 sm:text-[26px] sm:leading-[1.15]">
                Ishlatilgan, qayta tiklangan va yangi telefonlar bozori
              </h1>

              <p className="max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                Do‘konlar hamda shaxsiy egalardan tekshirilgan qurilmalar, yashirilgan IMEI nazorati va aniq muddatli savdo takliflari.
              </p>
            </div>

            {/* Quick Condition / Seller Entry Pills */}
            <div className="flex flex-wrap gap-1.5">
              {quickEntries.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    aria-pressed={item.active}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                      item.active
                        ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${item.active ? 'text-white' : 'text-sky-600'}`}
                    />
                    <span>{item.label}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        item.active ? 'text-sky-100' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Live Marketplace Metrics + CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3">
              <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-[11px] text-slate-500">E’lonlar:</dt>
                  <dd className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {totalCount} ta
                  </dd>
                </div>
                <div className="h-4 w-px bg-slate-200 hidden sm:block" />
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-[11px] text-slate-500">Taklifga ochiq:</dt>
                  <dd className="font-mono text-sm font-bold text-sky-700 tabular-nums">
                    {offerOpenCount} ta
                  </dd>
                </div>
                <div className="h-4 w-px bg-slate-200 hidden sm:block" />
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-[11px] text-slate-500">Shaxsiy egalardan:</dt>
                  <dd className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {individualCount} ta
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                E’lon joylashtirish
              </button>
            </div>
          </div>

          {/* Right: Clean Compact Hero Visual (No separated bottom caption strip) */}
          <div className="lg:col-span-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="relative h-44 w-full overflow-hidden bg-slate-100 sm:h-52 lg:h-[210px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_phone_bazaar_1797238864214.jpg"
                  alt="StockFlow Bozor — Smartfonlar va elektronika vitrinasi"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-slate-100 text-slate-400">
                  <Smartphone className="h-12 w-12" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
