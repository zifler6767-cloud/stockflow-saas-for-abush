import React from 'react';
import { ArrowRight, ShieldCheck, Tag, UserCheck } from 'lucide-react';
import type { MarketplaceFilterState, MarketplaceListing } from '../../types/stockflow';
import { ListingCard } from './ListingCard';

interface DiscoverySectionsProps {
  listings: MarketplaceListing[];
  savedIds: number[];
  onToggleSave: (listingId: number) => void;
  onOpenDetail: (listing: MarketplaceListing, initialAction?: 'offer' | 'chat') => void;
  onApplyBandFilter: (patch: Partial<MarketplaceFilterState>) => void;
}

export const DiscoverySections: React.FC<DiscoverySectionsProps> = ({
  listings,
  savedIds,
  onToggleSave,
  onOpenDetail,
  onApplyBandFilter,
}) => {
  const bestOfferListings = listings
    .filter((l) => l.acceptsOffers)
    .slice(0, 3);

  const personalOwnerListings = listings
    .filter((l) => l.sellerType === 'Shaxsiy sotuvchi')
    .slice(0, 3);

  const refurbishedListings = listings
    .filter((l) => l.conditionCategory === 'Qayta tiklangan')
    .slice(0, 3);

  const bands = [
    {
      id: 'best-offers',
      title: 'Bugungi eng yaxshi takliflar',
      subtitle: 'Narx bo‘yicha kelishish ochiq bo‘lgan dolzarb qurilmalar',
      icon: Tag,
      items: bestOfferListings,
      ctaLabel: 'Taklifga ochiqlari',
      filterPatch: { onlyAcceptsOffers: true } as Partial<MarketplaceFilterState>,
    },
    {
      id: 'personal-owners',
      title: 'Shaxsiy telefonlardan (to‘g‘ridan-to‘g‘ri egasidan)',
      subtitle: 'Vositachilarsiz, egasining haqiqiy batareya ko‘rsatkichi va izohi bilan',
      icon: UserCheck,
      items: personalOwnerListings,
      ctaLabel: 'Barcha shaxsiy e’lonlar',
      filterPatch: { sellerType: 'Shaxsiy sotuvchi' } as Partial<MarketplaceFilterState>,
    },
    {
      id: 'refurbished-warranty',
      title: 'Qayta tiklangan va kafolatli qurilmalar',
      subtitle: 'Do‘kon diagnostikasidan o‘tgan, IMEI tasdiqlangan smartfonlar',
      icon: ShieldCheck,
      items: refurbishedListings,
      ctaLabel: 'Qayta tiklanganlar',
      filterPatch: { condition: 'Qayta tiklangan' } as Partial<MarketplaceFilterState>,
    },
  ].filter((band) => band.items.length > 0);

  if (bands.length === 0) return null;

  return (
    <div className="space-y-8">
      {bands.map((band) => {
        const Icon = band.icon;
        return (
          <section key={band.id} aria-labelledby={`band-title-${band.id}`} className="space-y-3.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-sky-600 shrink-0" />
                  <h2
                    id={`band-title-${band.id}`}
                    className="font-display text-base font-bold text-slate-900 sm:text-lg"
                  >
                    {band.title}
                  </h2>
                </div>
                <p className="text-xs text-slate-500">{band.subtitle}</p>
              </div>

              <button
                type="button"
                onClick={() => onApplyBandFilter(band.filterPatch)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 whitespace-nowrap"
              >
                {band.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {band.items.map((item) => (
                <ListingCard
                  key={`${band.id}-${item.id}`}
                  listing={item}
                  isSaved={savedIds.includes(item.id)}
                  onToggleSave={onToggleSave}
                  onOpenDetail={onOpenDetail}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};
