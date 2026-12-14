import Decimal from 'decimal.js';
import type {
  ConditionCategory,
  DeviceType,
  ListingOffer,
  MarketplaceFilterState,
  MarketplaceListing,
  OfferStatus,
  SellerType,
} from '../types/stockflow';

export function maskImei(rawImei: string): string {
  const cleaned = rawImei.replace(/\s+/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.length <= 6) {
    return `${cleaned.slice(0, 2)}****`;
  }
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-4)}`;
}

export function sanitizePublicListing<T extends { imeiFull?: string }>(
  listing: T,
  includePrivateImei = false,
): Omit<T, 'imeiFull'> & { imeiFull?: string } {
  if (includePrivateImei) {
    return listing;
  }
  const { imeiFull: _hidden, ...publicFields } = listing;
  return publicFields;
}

export function isOfferExpired(
  offer: Pick<ListingOffer, 'status' | 'expiresAt'>,
  now: Date = new Date(),
): boolean {
  if (offer.status === 'Muddati tugagan') return true;
  if (offer.status !== 'Kutilmoqda' && offer.status !== 'Qarshi taklif') return false;
  const expMs = Date.parse(offer.expiresAt);
  if (Number.isNaN(expMs)) return false;
  return expMs <= now.getTime();
}

export function resolveOfferEffectiveStatus(
  offer: Pick<ListingOffer, 'status' | 'expiresAt'>,
  now: Date = new Date(),
): OfferStatus {
  if (isOfferExpired(offer, now)) {
    return 'Muddati tugagan';
  }
  return offer.status;
}

export function formatRemainingTimeUz(expiresAt: string, now: Date = new Date()): string {
  const expMs = Date.parse(expiresAt);
  if (Number.isNaN(expMs)) return 'Muddat noma’lum';
  const diffMs = expMs - now.getTime();
  if (diffMs <= 0) return 'Muddati tugagan';

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return `${days} kun ${hours} soat qoldi`;
  }
  if (hours > 0) {
    return `${hours} soat ${mins} daq qoldi`;
  }
  return `${Math.max(1, mins)} daqiqa qoldi`;
}

const UZ_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];

export function formatUzDateTime(iso: string, includeDate = true): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!includeDate) return `${hh}:${mm}`;
  const day = String(d.getDate()).padStart(2, '0');
  const mon = UZ_MONTHS[d.getMonth()] ?? '';
  return `${day} ${mon}, ${hh}:${mm}`;
}

export function validateNewOfferSubmission(params: {
  existingOffers: ListingOffer[];
  buyerKey: string;
  listingId: number;
  amountUzs: Decimal.Value;
  listingPriceUzs: Decimal.Value;
  acceptsOffers: boolean;
  moderationStatus: string;
  now?: Date;
}): void {
  const now = params.now ?? new Date();
  if (params.moderationStatus === 'Bron qilingan') {
    throw new Error('Bu e’lon boshqa xaridor uchun bron qilingan.');
  }
  if (params.moderationStatus === 'Sotilgan') {
    throw new Error('Bu qurilma allaqachon sotilgan.');
  }
  if (params.moderationStatus !== 'Tasdiqlangan') {
    throw new Error('Ushbu e’lon hozircha takliflar uchun faol emas.');
  }
  if (!params.acceptsOffers) {
    throw new Error("Sotuvchi ushbu e’lon bo‘yicha narx takliflarini o‘chirib qo‘ygan.");
  }

  const offerDec = new Decimal(params.amountUzs);
  const priceDec = new Decimal(params.listingPriceUzs);
  if (!offerDec.isFinite() || offerDec.lte(0)) {
    throw new Error("Taklif summasi musbat bo‘lishi kerak.");
  }
  if (offerDec.gt(priceDec.mul(1.25))) {
    throw new Error("Taklif summasi e’lon narxidan haddan tashqari yuqori.");
  }

  // Enforce max 1 active pending offer ('Kutilmoqda') per buyer per listing
  const activePending = params.existingOffers.find(
    (o) =>
      o.listingId === params.listingId &&
      o.buyerKey === params.buyerKey &&
      resolveOfferEffectiveStatus(o, now) === 'Kutilmoqda',
  );

  if (activePending) {
    throw new Error(
      'Sizda ushbu e’lon bo‘yicha faol taklif allaqachon mavjud. Takroriy taklif yuborish o‘rniga mavjud taklifni yangilang yoki bekor qiling.',
    );
  }
}

export function validateOfferUpdate(params: {
  offer: ListingOffer;
  buyerKey: string;
  newAmountUzs: Decimal.Value;
  now?: Date;
}): void {
  const now = params.now ?? new Date();
  if (params.offer.buyerKey !== params.buyerKey) {
    throw new Error("Siz faqat o‘zingiz yuborgan taklifni yangilashingiz mumkin.");
  }
  const eff = resolveOfferEffectiveStatus(params.offer, now);
  if (eff !== 'Kutilmoqda' && eff !== 'Qarshi taklif') {
    throw new Error(`Holati "${eff}" bo‘lgan taklifni yangilab bo‘lmaydi.`);
  }
  const dec = new Decimal(params.newAmountUzs);
  if (!dec.isFinite() || dec.lte(0)) {
    throw new Error("Yangi taklif summasi musbat bo‘lishi kerak.");
  }
}

export function validateOfferWithdrawal(params: {
  offer: ListingOffer;
  buyerKey: string;
  now?: Date;
}): void {
  const now = params.now ?? new Date();
  if (params.offer.buyerKey !== params.buyerKey) {
    throw new Error("Siz faqat o‘z taklifingizni qaytarib olishingiz mumkin.");
  }
  const eff = resolveOfferEffectiveStatus(params.offer, now);
  if (eff !== 'Kutilmoqda' && eff !== 'Qarshi taklif') {
    throw new Error(`Holati "${eff}" bo‘lgan taklifni bekor qilib bo‘lmaydi.`);
  }
}

export function validateSellerDecision(params: {
  offer: ListingOffer;
  action: 'accept' | 'reject' | 'counter';
  counterAmountUzs?: Decimal.Value;
  now?: Date;
}): void {
  const now = params.now ?? new Date();
  const eff = resolveOfferEffectiveStatus(params.offer, now);
  if (eff === 'Muddati tugagan') {
    throw new Error("Ushbu taklifning amal qilish muddati tugagan. Uni qabul qilib bo‘lmaydi.");
  }
  if (eff !== 'Kutilmoqda' && eff !== 'Qarshi taklif') {
    throw new Error(`Holati "${eff}" bo‘lgan taklifga javob berib bo‘lmaydi.`);
  }
  if (params.action === 'counter') {
    const dec = new Decimal(params.counterAmountUzs ?? 0);
    if (!dec.isFinite() || dec.lte(0)) {
      throw new Error("Qarshi taklif summasi musbat bo‘lishi kerak.");
    }
  }
}

export function filterAndSortListings(
  listings: MarketplaceListing[],
  filters: MarketplaceFilterState,
  savedIds: number[] = [],
): MarketplaceListing[] {
  const q = filters.search.trim().toLowerCase();
  const minP = filters.minPriceUzs ? Number(filters.minPriceUzs) : null;
  const maxP = filters.maxPriceUzs ? Number(filters.maxPriceUzs) : null;
  const minBat = filters.minBattery ? Number(filters.minBattery) : null;
  const savedSet = new Set(savedIds);

  const filtered = listings.filter((item) => {
    // Public storefront shows approved, reserved (Bron qilingan), and sold listings; hide pending/rejected unless requested
    const isPubliclyVisible =
      item.moderationStatus === 'Tasdiqlangan' ||
      item.moderationStatus === 'Bron qilingan' ||
      item.moderationStatus === 'Sotilgan';
    if (!filters.includeUnapproved && !isPubliclyVisible) {
      return false;
    }
    if (filters.onlySaved && !savedSet.has(item.id)) {
      return false;
    }
    if (filters.condition !== 'Barchasi' && item.conditionCategory !== filters.condition) {
      return false;
    }
    if (filters.deviceType !== 'Barchasi' && item.deviceType !== filters.deviceType) {
      return false;
    }
    if (filters.sellerType !== 'Barchasi' && item.sellerType !== filters.sellerType) {
      return false;
    }
    if (filters.onlyImeiRegistered && !item.isImeiRegistered) {
      return false;
    }
    if (filters.onlyInstallment && !item.installmentAvailable) {
      return false;
    }
    if (filters.onlyAcceptsOffers && !item.acceptsOffers) {
      return false;
    }
    const price = Number(item.priceUzs);
    if (minP !== null && !Number.isNaN(minP) && price < minP) return false;
    if (maxP !== null && !Number.isNaN(maxP) && price > maxP) return false;
    if (minBat !== null && !Number.isNaN(minBat)) {
      if (item.batteryHealth === null || item.batteryHealth < minBat) return false;
    }
    if (q) {
      const hay = `${item.title} ${item.brand} ${item.model} ${item.color} ${item.storage} ${item.sellerName} ${item.sellerCity} ${item.defectNotes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'price_asc') {
      return Number(a.priceUzs) - Number(b.priceUzs);
    }
    if (filters.sortBy === 'price_desc') {
      return Number(b.priceUzs) - Number(a.priceUzs);
    }
    if (filters.sortBy === 'offers_first') {
      if (a.acceptsOffers !== b.acceptsOffers) return a.acceptsOffers ? -1 : 1;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export const CONDITION_CATEGORIES: ConditionCategory[] = [
  'Ishlatilgan',
  'Qayta tiklangan',
  'Yangi',
  'Boshqa',
];

export const DEVICE_TYPES: DeviceType[] = [
  'Smartfon',
  'Planshet',
  'Noutbuk',
  'Aksessuar',
  'Boshqa',
];

export const SELLER_TYPES: SellerType[] = ['Do‘kon', 'Shaxsiy sotuvchi'];
