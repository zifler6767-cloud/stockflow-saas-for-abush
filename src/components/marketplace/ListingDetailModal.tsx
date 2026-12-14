import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BatteryCharging,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Tag,
} from 'lucide-react';
import { convertCurrency, formatUsd, formatUzs } from '../../lib/currency';
import {
  formatRemainingTimeUz,
  formatUzDateTime,
  resolveOfferEffectiveStatus,
} from '../../lib/marketplace-logic';
import {
  getMarketplaceDisplayName,
  getMarketplaceSessionKey,
  marketplaceFetch,
  setMarketplaceDisplayName,
} from '../../lib/marketplace-session';
import type {
  CurrencyCode,
  ListingMessage,
  ListingOffer,
  MarketplaceListing,
} from '../../types/stockflow';
import { Modal } from '../ui/Modal';
import { P2PChatThread } from './P2PChatThread';

interface ListingDetailModalProps {
  listing: MarketplaceListing | null;
  exchangeRate: string;
  initialFocus?: 'offer' | 'chat';
  onClose: () => void;
  onListingUpdated: () => Promise<void> | void;
}

const OFFER_STATUS_CLASSES: Record<string, string> = {
  Kutilmoqda: 'border-amber-200 bg-amber-50 text-amber-800',
  'Qabul qilindi': 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Rad etildi': 'border-red-200 bg-red-50 text-red-700',
  'Qarshi taklif': 'border-sky-200 bg-sky-50 text-sky-800',
  'Taklif qaytarildi': 'border-slate-200 bg-slate-100 text-slate-600',
  'Muddati tugagan': 'border-slate-200 bg-slate-100 text-slate-500',
};

export const ListingDetailModal: React.FC<ListingDetailModalProps> = ({
  listing,
  exchangeRate,
  initialFocus = 'offer',
  onClose,
  onListingUpdated,
}) => {
  const [detailListing, setDetailListing] = useState<MarketplaceListing | null>(listing);
  const [buyerOffers, setBuyerOffers] = useState<ListingOffer[]>([]);
  const [allOffers, setAllOffers] = useState<ListingOffer[]>([]);
  const [threadId, setThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ListingMessage[]>([]);
  const [loading, setLoading] = useState(false);

  // Offer submission / revision states
  const [buyerName, setBuyerName] = useState(getMarketplaceDisplayName());
  const [offerAmount, setOfferAmount] = useState('');
  const [offerCurrency, setOfferCurrency] = useState<CurrencyCode>('UZS');
  const [expiryHours, setExpiryHours] = useState('24');
  const [offerNote, setOfferNote] = useState('');
  const [editingOfferMode, setEditingOfferMode] = useState(false);

  // Chat & right-pane tab states
  const [activePane, setActivePane] = useState<'offer' | 'chat'>(initialFocus);
  const [perspective, setPerspective] = useState<'buyer' | 'seller'>('buyer');
  const [counterDrafts, setCounterDrafts] = useState<Record<number, string>>({});

  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const buyerKey = getMarketplaceSessionKey();

  const loadDetail = useCallback(async () => {
    if (!listing) return;
    setLoading(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/listings/${listing.id}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        listing: MarketplaceListing;
        buyerOffers: ListingOffer[];
        allOffers: ListingOffer[];
        thread: { id: number; messages: ListingMessage[] } | null;
      };
      setDetailListing(data.listing);
      setBuyerOffers(data.buyerOffers);
      setAllOffers(data.allOffers);
      setThreadId(data.thread?.id ?? null);
      setMessages(data.thread?.messages ?? []);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'E’lon ma’lumotlarini yuklashda xatolik.',
      });
    } finally {
      setLoading(false);
    }
  }, [listing]);

  useEffect(() => {
    setDetailListing(listing);
    setNotice(null);
    setEditingOfferMode(false);
    setActivePane(initialFocus);
    if (listing) {
      loadDetail();
    }
  }, [listing, initialFocus, loadDetail]);

  const current = detailListing ?? listing;

  const activeBuyerOffer = useMemo(() => {
    const now = new Date();
    return buyerOffers.find((o) => resolveOfferEffectiveStatus(o, now) === 'Kutilmoqda') ?? null;
  }, [buyerOffers]);

  const offerPreview = useMemo(() => {
    if (!offerAmount || Number(offerAmount) <= 0) return null;
    try {
      return convertCurrency(offerAmount, offerCurrency, exchangeRate);
    } catch {
      return null;
    }
  }, [offerAmount, offerCurrency, exchangeRate]);

  if (!current) return null;

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!offerAmount || Number(offerAmount) <= 0) {
      setNotice({ type: 'error', text: 'Taklif summasini kiriting.' });
      return;
    }

    setActionBusy(true);
    try {
      setMarketplaceDisplayName(buyerName);
      const res = await marketplaceFetch(`/api/v1/marketplace/listings/${current.id}/offers`, {
        method: 'POST',
        body: JSON.stringify({
          buyerName,
          amount: offerAmount,
          currency: offerCurrency,
          expiryHours: Number(expiryHours) || 24,
          note: offerNote,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'Taklif yuborishda xatolik.');
      }
      setOfferAmount('');
      setOfferNote('');
      setNotice({ type: 'success', text: 'Narx taklifingiz sotuvchiga yuborildi.' });
      await loadDetail();
      await onListingUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpdateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBuyerOffer) return;
    setNotice(null);
    setActionBusy(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/offers/${activeBuyerOffer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'update',
          amount: offerAmount,
          currency: offerCurrency,
          expiryHours: Number(expiryHours) || 24,
          note: offerNote,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Taklifni yangilab bo‘lmadi.');
      setEditingOfferMode(false);
      setOfferAmount('');
      setOfferNote('');
      setNotice({ type: 'success', text: 'Faol taklifingiz muvaffaqiyatli yangilandi.' });
      await loadDetail();
      await onListingUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleWithdrawOffer = async (offerId: number) => {
    setNotice(null);
    setActionBusy(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/offers/${offerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'withdraw' }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Taklifni qaytarib bo‘lmadi.');
      setEditingOfferMode(false);
      setNotice({ type: 'success', text: 'Taklif qaytarib olindi. Endi yangi taklif yuborishingiz mumkin.' });
      await loadDetail();
      await onListingUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSellerRespond = async (
    offerId: number,
    action: 'accept' | 'reject' | 'counter',
  ) => {
    setNotice(null);
    const counterVal = counterDrafts[offerId];
    if (action === 'counter' && (!counterVal || Number(counterVal) <= 0)) {
      setNotice({ type: 'error', text: 'Qarshi taklif summasini kiriting.' });
      return;
    }

    setActionBusy(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/offers/${offerId}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          counterAmount: action === 'counter' ? counterVal : undefined,
          counterCurrency: 'UZS',
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Javob berishda xatolik.');
      setNotice({
        type: 'success',
        text:
          action === 'accept'
            ? 'Taklif qabul qilindi va kelishilgan narx saqlandi!'
            : action === 'reject'
              ? 'Taklif rad etildi.'
              : 'Qarshi taklif xaridorga yuborildi.',
      });
      await loadDetail();
      await onListingUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(listing)}
      onClose={onClose}
      title={current.title}
      subtitle={`${current.sellerType}: ${current.sellerName} · ${current.sellerCity}`}
      maxWidthClass="max-w-5xl"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Product Visual, Specs & Masked IMEI */}
        <div className="lg:col-span-5 space-y-4">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 aspect-[4/3]">
            {current.image ? (
              <img
                src={current.image}
                alt={current.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">
                <Smartphone className="h-12 w-12" />
              </div>
            )}
          </div>

          {/* Reservation / Sold / Agreed Price Banner */}
          {(current.moderationStatus === 'Bron qilingan' ||
            current.moderationStatus === 'Sotilgan' ||
            current.agreedPriceUzs) && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>
                    {current.moderationStatus === 'Sotilgan'
                      ? 'Qurilma sotilgan'
                      : current.moderationStatus === 'Bron qilingan'
                        ? 'Xaridor uchun bron qilingan'
                        : 'Kelishilgan narx tasdiqlangan'}
                  </span>
                </div>
                <span className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {current.moderationStatus}
                </span>
              </div>
              {current.agreedPriceUzs && (
                <div className="font-mono text-base font-bold tabular-nums">
                  {formatUzs(current.agreedPriceUzs)}
                </div>
              )}
              {current.moderationStatus === 'Bron qilingan' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        const res = await marketplaceFetch(`/api/v1/marketplace/listings/${current.id}/moderation`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            status: 'Sotilgan',
                            note: 'Sotuv yakunlandi va sotilgan deb belgilandi.',
                          }),
                        });
                        if (!res.ok) throw new Error('Holatni yangilab bo‘lmadi.');
                        await loadDetail();
                        await onListingUpdated();
                      } catch (err) {
                        setNotice({
                          type: 'error',
                          text: err instanceof Error ? err.message : 'Holatni yangilashda xatolik.',
                        });
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    Sotilgan deb belgilash
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        const res = await marketplaceFetch(`/api/v1/marketplace/listings/${current.id}/moderation`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            status: 'Tasdiqlangan',
                            note: 'Bron bekor qilindi va e’lon qayta ochildi.',
                          }),
                        });
                        if (!res.ok) throw new Error('Bronni bekor qilib bo‘lmadi.');
                        await loadDetail();
                        await onListingUpdated();
                      } catch (err) {
                        setNotice({
                          type: 'error',
                          text: err instanceof Error ? err.message : 'Bronni bekor qilishda xatolik.',
                        });
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                  >
                    Bronni bekor qilish
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Price & Specs Card */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <div className="text-xs text-slate-500">So‘ralayotgan narx</div>
              <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatUzs(current.priceUzs)}
              </div>
              <div className="font-mono text-xs text-slate-500 tabular-nums">
                {formatUsd(current.priceUsd)}
                {current.installmentAvailable && ' · Muddatli to‘lov mavjud'}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-xs">
              <div>
                <dt className="text-slate-500">Holati</dt>
                <dd className="font-semibold text-slate-900">
                  {current.conditionCategory}
                  {current.conditionTier ? ` · ${current.conditionTier}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Qurilma turi</dt>
                <dd className="font-semibold text-slate-900">{current.deviceType}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Xotira / Rang</dt>
                <dd className="font-semibold text-slate-900">
                  {[current.storage, current.color].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Batareya sig‘imi</dt>
                <dd className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 tabular-nums">
                  <BatteryCharging className="h-3.5 w-3.5 text-emerald-600" />
                  {current.batteryHealth !== null ? `${current.batteryHealth}%` : 'Ko‘rsatilmagan'}
                </dd>
              </div>
            </dl>

            {/* Masked IMEI Security Box */}
            <div className="rounded-md border border-sky-200 bg-white p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck className="h-4 w-4 text-sky-600" />
                  {current.imeiMasked ? `IMEI: ${current.imeiMasked}` : 'Seriya tekshiruvi'}
                </span>
                <span
                  className={`font-semibold ${
                    current.isImeiRegistered ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {current.isImeiRegistered ? 'Ro‘yxatdan o‘tgan' : 'Ro‘yxatdan o‘tmagan'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Xavfsizlik va maxfiylik uchun to‘liq IMEI raqami ommaviy sahifada yashirilgan.
              </p>
            </div>

            {current.defectNotes && (
              <div className="border-t border-slate-200 pt-2.5 text-xs">
                <div className="font-semibold text-slate-700">Sotuvchi izohi va holati</div>
                <p className="mt-1 text-slate-600 leading-relaxed">{current.defectNotes}</p>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs text-slate-600">
              <span>{current.sellerType}: {current.sellerName}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                {current.sellerCity}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Tabbed Offer Negotiation OR Tall P2P Chat */}
        <div className="lg:col-span-7 flex flex-col space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 p-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActivePane('offer')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activePane === 'offer'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Tag className="h-3.5 w-3.5 text-sky-600" />
                Savdolashish ({allOffers.length})
              </button>
              <button
                type="button"
                onClick={() => setActivePane('chat')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activePane === 'chat'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 text-sky-600" />
                Sotuvchi bilan chat ({messages.length})
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-md bg-slate-200/70 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPerspective('buyer')}
                className={`rounded px-2 py-1 font-semibold ${
                  perspective === 'buyer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Xaridor
              </button>
              <button
                type="button"
                onClick={() => setPerspective('seller')}
                className={`rounded px-2 py-1 font-semibold ${
                  perspective === 'seller' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sotuvchi javobi
              </button>
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className={`rounded-md border px-3.5 py-2.5 text-xs font-medium ${
                notice.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Offer Section */}
          {activePane === 'offer' && (
          <section
            aria-label="Narx takliflari"
            className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-sky-600" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Narx taklifi yuborish (Savdolashish)
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                {perspective === 'buyer' ? 'Xaridor sifatida' : 'Sotuvchi javobi'}
              </span>
            </div>

            {current.moderationStatus !== 'Tasdiqlangan' ? (
              <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900">
                {current.moderationStatus === 'Bron qilingan'
                  ? 'Ushbu qurilma boshqa xaridor uchun bron qilingan. Yangi narx takliflari vaqtincha yopiq.'
                  : current.moderationStatus === 'Sotilgan'
                    ? 'Bu qurilma allaqachon sotilgan.'
                    : 'Ushbu e’lon hozircha tekshiruv jarayonida.'}
              </div>
            ) : !current.acceptsOffers ? (
              <div className="rounded-md bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                Sotuvchi ushbu e’lon uchun qat’iy narx belgilagan (takliflar o‘chirilgan). Savollaringizni chat bo‘limida yozishingiz mumkin.
              </div>
            ) : perspective === 'buyer' ? (
              activeBuyerOffer && !editingOfferMode ? (
                /* Anti-spam active pending offer notice */
                <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Sizda ushbu e’lon bo‘yicha faol taklif allaqachon mavjud.
                      </p>
                      <p className="mt-0.5 text-amber-800">
                        Takroriy taklif yuborish (spam) cheklangan. Mavjud taklifni yangilashingiz yoki qaytarib olishingiz mumkin.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white px-3 py-2 border border-amber-200 text-xs">
                    <div>
                      <span className="text-slate-500">Sizning taklifingiz: </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatUzs(activeBuyerOffer.offerAmountUzs)}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-800">
                      <Clock className="h-3.5 w-3.5" />
                      {formatRemainingTimeUz(activeBuyerOffer.expiresAt)}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600">
                    Muddati tugash vaqti:{' '}
                    <span className="font-mono font-medium">
                      {formatUzDateTime(activeBuyerOffer.expiresAt, true)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        setOfferAmount(String(Math.round(Number(activeBuyerOffer.offerAmountUzs))));
                        setOfferCurrency('UZS');
                        setOfferNote(activeBuyerOffer.note);
                        setEditingOfferMode(true);
                      }}
                      className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      Taklifni yangilash
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleWithdrawOffer(activeBuyerOffer.id)}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Taklifni qaytarish
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={editingOfferMode ? handleUpdateOffer : handleSubmitOffer}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label htmlFor="offer-name" className="block text-[11px] font-medium text-slate-600">
                        Ismingiz
                      </label>
                      <input
                        id="offer-name"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="offer-amt" className="block text-[11px] font-medium text-slate-600">
                        Taklif summasi
                      </label>
                      <input
                        id="offer-amt"
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={offerAmount}
                        onChange={(e) => setOfferAmount(e.target.value)}
                        placeholder="9500000"
                        className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="offer-curr" className="block text-[11px] font-medium text-slate-600">
                        Valyuta
                      </label>
                      <select
                        id="offer-curr"
                        value={offerCurrency}
                        onChange={(e) => setOfferCurrency(e.target.value as CurrencyCode)}
                        className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-sky-600 focus:outline-none"
                      >
                        <option value="UZS">UZS</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="offer-exp" className="block text-[11px] font-medium text-slate-600">
                        Amal qilish muddati
                      </label>
                      <select
                        id="offer-exp"
                        value={expiryHours}
                        onChange={(e) => setExpiryHours(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-sky-600 focus:outline-none"
                      >
                        <option value="6">6 soat</option>
                        <option value="12">12 soat</option>
                        <option value="24">24 soat</option>
                        <option value="48">48 soat</option>
                      </select>
                    </div>
                  </div>

                  {offerPreview && (
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Konvertatsiya: {formatUzs(offerPreview.amountUzs)} · {formatUsd(offerPreview.amountUsd)}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={offerNote}
                      onChange={(e) => setOfferNote(e.target.value)}
                      placeholder="Izoh (ixtiyoriy): Masalan, bugun naqd olib ketaman"
                      aria-label="Taklif izohi"
                      className="flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs focus:border-sky-600 focus:outline-none"
                    />
                    <div className="flex gap-2 shrink-0">
                      {editingOfferMode && (
                        <button
                          type="button"
                          onClick={() => setEditingOfferMode(false)}
                          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Bekor qilish
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
                      >
                        {editingOfferMode ? 'Taklifni saqlash' : 'Taklif yuborish'}
                      </button>
                    </div>
                  </div>
                </form>
              )
            ) : (
              /* Seller Negotiation Responses */
              <div className="space-y-2.5">
                {allOffers.length === 0 ? (
                  <p className="text-xs text-slate-500">Hozircha bu e’lon bo‘yicha takliflar kelmagan.</p>
                ) : (
                  allOffers.map((off) => {
                    const effStatus = resolveOfferEffectiveStatus(off);
                    const isFinal =
                      effStatus === 'Muddati tugagan' ||
                      effStatus === 'Qabul qilindi' ||
                      effStatus === 'Rad etildi' ||
                      effStatus === 'Taklif qaytarildi';
                    return (
                      <div
                        key={off.id}
                        className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">{off.buyerName}</span>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {formatUzs(off.offerAmountUzs)}
                            </span>
                            {off.counterAmountUzs && (
                              <span className="ml-2 font-mono text-sky-700 tabular-nums">
                                (Qarshi taklif: {formatUzs(off.counterAmountUzs)})
                              </span>
                            )}
                          </div>
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                              OFFER_STATUS_CLASSES[effStatus] ?? 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            {effStatus}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>{off.note || 'Izohsiz taklif'}</span>
                          <span className="font-mono">{formatRemainingTimeUz(off.expiresAt)}</span>
                        </div>
                        {!isFinal && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleSellerRespond(off.id, 'accept')}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Qabul qilish
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleSellerRespond(off.id, 'reject')}
                              className="rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              Rad etish
                            </button>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="1"
                                placeholder="Qarshi summa"
                                value={counterDrafts[off.id] ?? ''}
                                onChange={(e) =>
                                  setCounterDrafts((prev) => ({ ...prev, [off.id]: e.target.value }))
                                }
                                className="w-28 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => handleSellerRespond(off.id, 'counter')}
                                className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                Qarshi taklif
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Offer History for Buyer */}
            {perspective === 'buyer' && buyerOffers.length > 0 && (
              <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">Takliflar tarixi</div>
                {buyerOffers.slice(0, 3).map((off) => {
                  const eff = resolveOfferEffectiveStatus(off);
                  return (
                    <div
                      key={off.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"
                    >
                      <span className="font-mono font-semibold tabular-nums">
                        {formatUzs(off.offerAmountUzs)}
                        {off.counterAmountUzs && ` → Qarshi: ${formatUzs(off.counterAmountUzs)}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatRemainingTimeUz(off.expiresAt)}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            OFFER_STATUS_CLASSES[eff] ?? 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          {eff}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {/* Direct P2P Chat Section (Tall when active) */}
          {activePane === 'chat' && (
          <section
            aria-label="To‘g‘ridan-to‘g‘ri chat"
            className="flex-1 flex flex-col rounded-lg border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Sotuvchi bilan chat ({current.sellerName})
              </h3>
              <span className="text-[11px] text-slate-500">
                {perspective === 'buyer' ? 'Xaridor sifatida' : 'Sotuvchi sifatida'}
              </span>
            </div>

            <P2PChatThread
              listingId={current.id}
              threadId={threadId}
              buyerKey={buyerKey}
              buyerName={buyerName}
              sellerName={current.sellerName}
              perspective={perspective}
              messages={messages}
              loading={loading}
              timelineClassName="flex-1 min-h-[440px] max-h-[540px]"
              onRefresh={async () => {
                setMarketplaceDisplayName(buyerName);
                await loadDetail();
                await onListingUpdated();
              }}
            />
          </section>
          )}
        </div>
      </div>
    </Modal>
  );
};
