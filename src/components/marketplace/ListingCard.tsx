import React, { useState } from 'react';
import {
  BatteryCharging,
  Bookmark,
  CheckCircle2,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Tag,
} from 'lucide-react';
import { formatUsd, formatUzs } from '../../lib/currency';
import type { MarketplaceListing } from '../../types/stockflow';

interface ListingCardProps {
  listing: MarketplaceListing;
  isSaved?: boolean;
  onToggleSave?: (listingId: number) => void;
  onOpenDetail: (listing: MarketplaceListing, initialAction?: 'offer' | 'chat') => void;
}

const CONDITION_TONES: Record<string, string> = {
  Yangi: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Qayta tiklangan': 'border-sky-200 bg-sky-50 text-sky-800',
  Ishlatilgan: 'border-amber-200 bg-amber-50 text-amber-800',
  Boshqa: 'border-slate-200 bg-slate-100 text-slate-700',
};

export const ListingCard: React.FC<ListingCardProps> = ({
  listing,
  isSaved = false,
  onToggleSave,
  onOpenDetail,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const conditionTone =
    CONDITION_TONES[listing.conditionCategory] ?? 'border-slate-200 bg-slate-100 text-slate-700';

  const conditionLabel = listing.conditionTier
    ? `${listing.conditionCategory} · ${listing.conditionTier}`
    : listing.conditionCategory;

  const specSummary = [listing.deviceType, listing.storage, listing.color].filter(Boolean).join(' · ');

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      <div>
        {/* Image Frame */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-50 border-b border-slate-100">
          <button
            type="button"
            onClick={() => onOpenDetail(listing)}
            className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-sky-600"
            aria-label={`${listing.title} batafsil ko‘rish`}
          >
            {listing.image && !imgFailed ? (
              <img
                src={listing.image}
                alt={listing.title}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
                <Smartphone className="h-10 w-10" />
                <span className="text-xs font-medium">{listing.model}</span>
              </div>
            )}
          </button>

          <span
            className={`pointer-events-none absolute left-2.5 top-2.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-xs ${conditionTone}`}
          >
            {conditionLabel}
          </span>

          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(listing.id)}
              aria-pressed={isSaved}
              aria-label={isSaved ? `${listing.title} saqlanganlardan olish` : `${listing.title} saqlash`}
              title={isSaved ? 'Saqlangan' : 'Saqlash'}
              className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-md border backdrop-blur-sm transition-colors ${
                isSaved
                  ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                  : 'border-slate-200/90 bg-white/90 text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`font-semibold ${
                  listing.sellerType === 'Shaxsiy sotuvchi' ? 'text-sky-700' : 'text-slate-600'
                }`}
              >
                {listing.sellerType}
              </span>
              {listing.moderationStatus === 'Bron qilingan' ? (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Bron qilingan
                </span>
              ) : listing.moderationStatus === 'Sotilgan' ? (
                <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                  Sotilgan
                </span>
              ) : listing.agreedPriceUzs ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Narx kelishilgan
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => onOpenDetail(listing)}
              className="text-left font-display text-[15px] font-bold leading-snug text-slate-900 line-clamp-2 hover:text-sky-700 transition-colors"
            >
              {listing.title}
            </button>

            <p className="mt-1 text-xs text-slate-500 truncate">{specSummary}</p>
          </div>

          {/* Battery & Masked IMEI */}
          <div className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600">
            {listing.batteryHealth !== null && (
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <BatteryCharging className="h-3.5 w-3.5 text-emerald-600" />
                  Batareya sig‘imi
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {listing.batteryHealth}%
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
                {listing.imeiMasked
                  ? `IMEI: ${listing.imeiMasked}`
                  : listing.deviceType === 'Smartfon'
                    ? 'IMEI kiritilmagan'
                    : 'Aksessuar / qurilma'}
              </span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  !listing.imeiMasked && listing.deviceType !== 'Smartfon'
                    ? 'text-slate-500'
                    : listing.isImeiRegistered
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                }`}
              >
                {!listing.imeiMasked && listing.deviceType !== 'Smartfon'
                  ? 'IMEI talab qilinmaydi'
                  : listing.isImeiRegistered
                    ? 'Ro‘yxatdan o‘tgan'
                    : 'Tekshirilmagan'}
              </span>
            </div>
          </div>

          {/* Price */}
          <div className="pt-0.5">
            <div className="font-mono text-lg font-extrabold tracking-tight text-slate-950 tabular-nums">
              {formatUzs(listing.priceUzs)}
            </div>
            <div className="mt-0.5 flex items-center justify-between text-xs text-slate-500">
              <span className="font-mono tabular-nums">{formatUsd(listing.priceUsd)}</span>
              {listing.installmentAvailable && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Muddatli to‘lov
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: Seller & Quick Actions */}
      <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="truncate font-semibold text-slate-800">{listing.sellerName}</span>
          <span className="inline-flex items-center gap-1 shrink-0 text-slate-500">
            <MapPin className="h-3 w-3" />
            {listing.sellerCity.split('·')[0].trim()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {listing.moderationStatus === 'Tasdiqlangan' && listing.acceptsOffers ? (
            <button
              type="button"
              onClick={() => onOpenDetail(listing, 'offer')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap"
            >
              <Tag className="h-3.5 w-3.5" />
              Taklif yuborish
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenDetail(listing, 'chat')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              {listing.moderationStatus === 'Bron qilingan'
                ? 'Bron qilingan · Ko‘rish'
                : listing.moderationStatus === 'Sotilgan'
                  ? 'Sotilgan · Ko‘rish'
                  : 'Batafsil ko‘rish'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenDetail(listing, 'chat')}
            aria-label={`${listing.title} bo'yicha xabar yozish`}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Xabar
          </button>
        </div>
      </div>
    </article>
  );
};
