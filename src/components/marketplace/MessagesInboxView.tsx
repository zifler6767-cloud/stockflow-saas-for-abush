import React, { useEffect, useState } from 'react';
import { Clock, MessageSquare, ShieldCheck, Tag } from 'lucide-react';
import { formatUzs } from '../../lib/currency';
import {
  formatRemainingTimeUz,
  resolveOfferEffectiveStatus,
} from '../../lib/marketplace-logic';
import {
  getMarketplaceDisplayName,
  getMarketplaceSessionKey,
  marketplaceFetch,
} from '../../lib/marketplace-session';
import type { ListingThread } from '../../types/stockflow';
import { P2PChatThread } from './P2PChatThread';

interface MessagesInboxViewProps {
  threads: ListingThread[];
  onRefresh: () => Promise<void>;
}

const OFFER_STATUS_CLASSES: Record<string, string> = {
  Kutilmoqda: 'border-amber-200 bg-amber-50 text-amber-800',
  'Qabul qilindi': 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Rad etildi': 'border-red-200 bg-red-50 text-red-700',
  'Qarshi taklif': 'border-sky-200 bg-sky-50 text-sky-800',
  'Taklif qaytarildi': 'border-slate-200 bg-slate-100 text-slate-600',
  'Muddati tugagan': 'border-slate-200 bg-slate-100 text-slate-500',
};

export const MessagesInboxView: React.FC<MessagesInboxViewProps> = ({ threads, onRefresh }) => {
  const [selectedId, setSelectedId] = useState<number | null>(threads[0]?.id ?? null);
  const [replyRole, setReplyRole] = useState<'buyer' | 'seller'>('buyer');
  const [counterVal, setCounterVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && threads.length > 0) {
      setSelectedId(threads[0].id);
    } else if (selectedId && !threads.some((t) => t.id === selectedId) && threads.length > 0) {
      setSelectedId(threads[0].id);
    }
  }, [threads, selectedId]);

  const activeThread = threads.find((t) => t.id === selectedId) ?? threads[0] ?? null;

  const handleRespondOffer = async (offerId: number, action: 'accept' | 'reject' | 'counter') => {
    setNotice(null);
    setBusy(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/offers/${offerId}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          counterAmount: action === 'counter' ? counterVal : undefined,
          counterCurrency: 'UZS',
        }),
      });
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(b.error || 'Taklifga javob berib bo‘lmadi.');
      setCounterVal('');
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  };

  if (threads.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-12 text-center">
        <MessageSquare className="mx-auto h-10 w-10 text-slate-300" />
        <h2 className="mt-3 font-display text-base font-bold text-slate-900">
          Hozircha suhbatlar yo‘q
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Bozordagi istalgan qurilmani ochib sotuvchiga xabar yozing yoki narx taklifini yuboring.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:min-h-[calc(100vh-150px)]">
      {/* Left Thread List */}
      <div className="lg:col-span-4 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 shrink-0">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Suhbatlar va takliflar ({threads.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[360px] lg:max-h-[calc(100vh-220px)]">
          {threads.map((t) => {
            const active = t.id === activeThread?.id;
            const lastMsg = t.messages[t.messages.length - 1];
            const latestOffer = t.offers[0];
            const offerStatus = latestOffer ? resolveOfferEffectiveStatus(latestOffer) : null;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full px-4 py-3 text-left transition-colors ${
                  active ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-xs text-slate-900 line-clamp-1">
                    {t.listing?.title ?? `E’lon #${t.listingId}`}
                  </div>
                  {offerStatus && (
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        OFFER_STATUS_CLASSES[offerStatus] ?? 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {offerStatus}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Xaridor: {t.buyerName} ↔ Sotuvchi: {t.sellerName}
                </div>
                {lastMsg && (
                  <p className="mt-1 text-xs text-slate-600 line-clamp-1">{lastMsg.body}</p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Active Thread (Full Height) */}
      {activeThread && (
        <div className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5 shrink-0">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-slate-900 truncate">
                {activeThread.listing?.title ?? `E’lon #${activeThread.listingId}`}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {activeThread.listing && (
                  <>
                    <span className="font-mono font-semibold text-slate-800">
                      {formatUzs(activeThread.listing.priceUzs)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
                      {activeThread.listing.imeiMasked || 'IMEI himoyalangan'}
                    </span>
                    {activeThread.listing.moderationStatus === 'Bron qilingan' && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        Bron qilingan
                      </span>
                    )}
                    {activeThread.listing.moderationStatus === 'Sotilgan' && (
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        Sotilgan
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-md bg-slate-200/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setReplyRole('buyer')}
                className={`rounded px-2.5 py-1 font-semibold ${
                  replyRole === 'buyer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Xaridor ({activeThread.buyerName})
              </button>
              <button
                type="button"
                onClick={() => setReplyRole('seller')}
                className={`rounded px-2.5 py-1 font-semibold ${
                  replyRole === 'seller' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sotuvchi ({activeThread.sellerName})
              </button>
            </div>
          </div>

          {notice && (
            <div className="mx-5 mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {notice}
            </div>
          )}

          {/* Inline Active Offers for this thread */}
          {activeThread.offers.length > 0 && (
            <div className="border-b border-slate-100 bg-slate-50/40 px-5 py-2.5 space-y-2 shrink-0">
              {activeThread.offers.slice(0, 2).map((off) => {
                const eff = resolveOfferEffectiveStatus(off);
                const canRespond = eff === 'Kutilmoqda' || eff === 'Qarshi taklif';
                return (
                  <div
                    key={off.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag className="h-3.5 w-3.5 text-sky-600" />
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatUzs(off.offerAmountUzs)}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          OFFER_STATUS_CLASSES[eff] ?? 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {eff}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        {formatRemainingTimeUz(off.expiresAt)}
                      </span>
                    </div>

                    {canRespond && replyRole === 'seller' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondOffer(off.id, 'accept')}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          Qabul qilish
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondOffer(off.id, 'reject')}
                          className="rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                        >
                          Rad etish
                        </button>
                        <input
                          type="number"
                          min="1"
                          placeholder="Qarshi narx"
                          value={counterVal}
                          onChange={(e) => setCounterVal(e.target.value)}
                          className="w-24 rounded border border-slate-200 px-2 py-1 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={busy || !counterVal}
                          onClick={() => handleRespondOffer(off.id, 'counter')}
                          className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          Qarshi taklif
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Tall P2P Chat */}
          <div className="flex-1 flex flex-col p-4 bg-white">
            {(() => {
              const myKey = getMarketplaceSessionKey();
              const myName = getMarketplaceDisplayName();
              const isMyBuyerThread = activeThread.buyerKey === myKey;
              const matchingMyThread =
                replyRole === 'buyer' && !isMyBuyerThread
                  ? threads.find(
                      (t) => t.listingId === activeThread.listingId && t.buyerKey === myKey,
                    ) ?? null
                  : null;
              const resolvedThread = matchingMyThread ?? activeThread;
              const effectiveBuyerKey =
                replyRole === 'buyer' && resolvedThread.buyerKey !== myKey
                  ? myKey
                  : resolvedThread.buyerKey;
              const effectiveBuyerName =
                replyRole === 'buyer' && resolvedThread.buyerKey !== myKey
                  ? myName
                  : resolvedThread.buyerName;
              const effectiveMessages =
                effectiveBuyerKey === resolvedThread.buyerKey ? resolvedThread.messages : [];
              const effectiveThreadId =
                effectiveBuyerKey === resolvedThread.buyerKey ? resolvedThread.id : null;
              return (
                <P2PChatThread
                  listingId={activeThread.listingId}
                  threadId={effectiveThreadId}
                  buyerKey={effectiveBuyerKey}
                  buyerName={effectiveBuyerName}
                  sellerName={activeThread.sellerName}
                  perspective={replyRole}
                  messages={effectiveMessages}
                  showQuickStarters={false}
                  timelineClassName="flex-1 min-h-[440px] lg:h-[calc(100vh-320px)]"
                  onRefresh={onRefresh}
                />
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
