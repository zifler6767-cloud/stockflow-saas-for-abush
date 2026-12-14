import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortListings,
  formatRemainingTimeUz,
  formatUzDateTime,
  isOfferExpired,
  maskImei,
  resolveOfferEffectiveStatus,
  sanitizePublicListing,
  validateNewOfferSubmission,
  validateOfferUpdate,
  validateOfferWithdrawal,
  validateSellerDecision,
} from './marketplace-logic';
import type { ListingOffer, MarketplaceFilterState, MarketplaceListing } from '../types/stockflow';

test('maskImei hides middle digits and sanitizePublicListing strips imeiFull', () => {
  assert.equal(maskImei('356812345679012'), '3568****9012');
  const pub = sanitizePublicListing({
    id: 1,
    title: 'iPhone 15 Pro',
    imeiFull: '356812345679012',
    imeiMasked: '3568****9012',
  });
  assert.equal('imeiFull' in pub, false);
  assert.equal(pub.imeiMasked, '3568****9012');
});

test('offer anti-spam enforces max 1 active pending offer per buyer per listing', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  const future = new Date('2026-12-15T10:00:00Z').toISOString();
  const existing: ListingOffer[] = [
    {
      id: 10,
      listingId: 5,
      buyerKey: 'buyer-1',
      buyerName: 'Ali',
      offerAmountUzs: '9500000.00',
      offerAmountUsd: '782.00',
      originalCurrency: 'UZS',
      counterAmountUzs: null,
      status: 'Kutilmoqda',
      note: '',
      expiresAt: future,
      respondedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ];

  // Same buyer cannot spam a second pending offer on the same listing
  assert.throws(
    () =>
      validateNewOfferSubmission({
        existingOffers: existing,
        buyerKey: 'buyer-1',
        listingId: 5,
        amountUzs: 9600000,
        listingPriceUzs: 10000000,
        acceptsOffers: true,
        moderationStatus: 'Tasdiqlangan',
        now,
      }),
    /faol taklif allaqachon mavjud/,
  );

  // Different buyer CAN submit an offer
  assert.doesNotThrow(() =>
    validateNewOfferSubmission({
      existingOffers: existing,
      buyerKey: 'buyer-2',
      listingId: 5,
      amountUzs: 9600000,
      listingPriceUzs: 10000000,
      acceptsOffers: true,
      moderationStatus: 'Tasdiqlangan',
      now,
    }),
  );
});

test('expired offers automatically resolve to Muddati tugagan and cannot be accepted', () => {
  const past = '2026-12-13T10:00:00Z';
  const now = new Date('2026-12-14T10:00:00Z');
  const expiredOffer: ListingOffer = {
    id: 11,
    listingId: 5,
    buyerKey: 'buyer-1',
    buyerName: 'Ali',
    offerAmountUzs: '9000000.00',
    offerAmountUsd: '740.00',
    originalCurrency: 'UZS',
    counterAmountUzs: null,
    status: 'Kutilmoqda',
    note: '',
    expiresAt: past,
    respondedAt: null,
    createdAt: '2026-12-12T10:00:00Z',
    updatedAt: '2026-12-12T10:00:00Z',
  };

  assert.equal(isOfferExpired(expiredOffer, now), true);
  assert.equal(resolveOfferEffectiveStatus(expiredOffer, now), 'Muddati tugagan');
  assert.equal(formatRemainingTimeUz(past, now), 'Muddati tugagan');

  assert.throws(
    () => validateSellerDecision({ offer: expiredOffer, action: 'accept', now }),
    /amal qilish muddati tugagan/,
  );

  // Once expired, buyer CAN submit a fresh new offer without anti-spam blocking
  assert.doesNotThrow(() =>
    validateNewOfferSubmission({
      existingOffers: [expiredOffer],
      buyerKey: 'buyer-1',
      listingId: 5,
      amountUzs: 9200000,
      listingPriceUzs: 10000000,
      acceptsOffers: true,
      moderationStatus: 'Tasdiqlangan',
      now,
    }),
  );
});

test('buyer can update or withdraw active offer', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  const offer: ListingOffer = {
    id: 12,
    listingId: 5,
    buyerKey: 'buyer-1',
    buyerName: 'Ali',
    offerAmountUzs: '9000000.00',
    offerAmountUsd: '740.00',
    originalCurrency: 'UZS',
    counterAmountUzs: null,
    status: 'Kutilmoqda',
    note: '',
    expiresAt: '2026-12-15T10:00:00Z',
    respondedAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  assert.doesNotThrow(() =>
    validateOfferUpdate({ offer, buyerKey: 'buyer-1', newAmountUzs: 9300000, now }),
  );
  assert.doesNotThrow(() => validateOfferWithdrawal({ offer, buyerKey: 'buyer-1', now }));
});

test('filterAndSortListings filters by condition, sellerType, battery and sorts by price', () => {
  const base: MarketplaceListing = {
    id: 1,
    storeId: null,
    sellerUid: 'u1',
    sellerType: 'Shaxsiy sotuvchi',
    sellerName: 'Jasur',
    sellerCity: 'Toshkent',
    sellerRating: '4.8',
    title: 'iPhone 14 Pro',
    deviceType: 'Smartfon',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '256 GB',
    color: 'Qora',
    conditionCategory: 'Ishlatilgan',
    conditionTier: 'A’lo',
    batteryHealth: 91,
    defectNotes: 'Toza',
    priceUzs: '8500000.00',
    priceUsd: '700.00',
    priceCurrency: 'UZS',
    installmentAvailable: false,
    acceptsOffers: true,
    imeiMasked: '3568****1122',
    isImeiRegistered: true,
    image: '',
    moderationStatus: 'Tasdiqlangan',
    moderationNote: '',
    agreedPriceUzs: null,
    agreedBuyerKey: null,
    createdAt: '2026-12-14T08:00:00Z',
    updatedAt: '2026-12-14T08:00:00Z',
  };

  const list: MarketplaceListing[] = [
    base,
    {
      ...base,
      id: 2,
      sellerType: 'Do‘kon',
      conditionCategory: 'Qayta tiklangan',
      batteryHealth: 100,
      priceUzs: '7200000.00',
    },
  ];

  const filters: MarketplaceFilterState = {
    search: '',
    condition: 'Qayta tiklangan',
    deviceType: 'Barchasi',
    sellerType: 'Do‘kon',
    minPriceUzs: '',
    maxPriceUzs: '',
    minBattery: '95',
    onlyImeiRegistered: true,
    onlyInstallment: false,
    onlyAcceptsOffers: false,
    sortBy: 'price_asc',
  };

  const res = filterAndSortListings(list, filters);
  assert.equal(res.length, 1);
  assert.equal(res[0].id, 2);
});

test('formatUzDateTime outputs clean Uzbek month labels instead of M12', () => {
  const formatted = formatUzDateTime('2026-12-14T08:45:00', true);
  assert.equal(formatted, '14 Dek, 08:45');
  assert.equal(formatUzDateTime('2026-12-14T08:45:00', false), '08:45');
});

test('filterAndSortListings supports onlySaved filter with savedIds', () => {
  const mkItem = (id: number): MarketplaceListing => ({
    id,
    storeId: null,
    sellerUid: 'u1',
    sellerType: 'Shaxsiy sotuvchi',
    sellerName: 'Aziz',
    sellerCity: 'Toshkent',
    sellerRating: '4.9',
    title: `Telefon #${id}`,
    deviceType: 'Smartfon',
    brand: 'Apple',
    model: `iPhone ${id}`,
    storage: '256 GB',
    color: 'Qora',
    conditionCategory: 'Ishlatilgan',
    conditionTier: 'A’lo',
    batteryHealth: 90,
    defectNotes: '',
    priceUzs: '8000000.00',
    priceUsd: '620.00',
    priceCurrency: 'UZS',
    installmentAvailable: false,
    acceptsOffers: true,
    imeiMasked: '3568****9012',
    isImeiRegistered: true,
    image: '',
    moderationStatus: 'Tasdiqlangan',
    moderationNote: '',
    agreedPriceUzs: null,
    agreedBuyerKey: null,
    createdAt: '2026-12-14T08:00:00Z',
    updatedAt: '2026-12-14T08:00:00Z',
  });

  const filters: MarketplaceFilterState = {
    search: '',
    condition: 'Barchasi',
    deviceType: 'Barchasi',
    sellerType: 'Barchasi',
    minPriceUzs: '',
    maxPriceUzs: '',
    minBattery: '',
    onlyImeiRegistered: false,
    onlyInstallment: false,
    onlyAcceptsOffers: false,
    onlySaved: true,
    sortBy: 'newest',
  };

  const result = filterAndSortListings([mkItem(101), mkItem(102), mkItem(103)], filters, [102]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 102);
});

