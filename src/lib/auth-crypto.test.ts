import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSuspiciousContent,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './auth-crypto.ts';
import { filterAndSortListings, validateNewOfferSubmission } from './marketplace-logic.ts';
import type { MarketplaceFilterState, MarketplaceListing } from '../types/stockflow.ts';

describe('PostgreSQL Auth Crypto Helpers', () => {
  it('hashes passwords with unique salts and verifies accurately', () => {
    const h1 = hashPassword('Sirliparol123');
    const h2 = hashPassword('Sirliparol123');
    assert.notEqual(h1, h2);
    assert.ok(h1.startsWith('scrypt$'));
    assert.equal(verifyPassword('Sirliparol123', h1), true);
    assert.equal(verifyPassword('WrongPass', h1), false);
    assert.equal(verifyPassword('Sirliparol123', null), false);
  });

  it('generates and hashes session tokens deterministically', () => {
    const t = generateSessionToken();
    assert.equal(t.length, 64);
    const hashA = hashSessionToken(t);
    const hashB = hashSessionToken(t);
    assert.equal(hashA, hashB);
    assert.notEqual(hashA, t);
  });

  it('flags suspicious external links and advance-payment scam phrases', () => {
    const clean = detectSuspiciousContent('Assalomu alaykum, telefon holati yaxshimi?');
    assert.equal(clean.isSuspicious, false);

    const link = detectSuspiciousContent('Mana bu yerga kiring: https://fake-pay.example/uz');
    assert.equal(link.isSuspicious, true);
    assert.ok(link.warningNote.includes('Diqqat'));

    const scam = detectSuspiciousContent('Oldindan to‘lov qiling va karta raqamni yuboring');
    assert.equal(scam.isSuspicious, true);
  });
});

describe('Marketplace Reservation & Visibility Rules', () => {
  const baseFilters: MarketplaceFilterState = {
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
    sortBy: 'newest',
  };

  const makeItem = (id: number, status: MarketplaceListing['moderationStatus']): MarketplaceListing => ({
    id,
    storeId: null,
    sellerUid: 'u1',
    sellerType: 'Shaxsiy sotuvchi',
    sellerName: 'Jasur',
    sellerCity: 'Toshkent',
    sellerRating: '4.9',
    title: `iPhone #${id}`,
    deviceType: 'Smartfon',
    brand: 'Apple',
    model: 'iPhone 15',
    storage: '128 GB',
    color: 'Black',
    conditionCategory: 'Ishlatilgan',
    conditionTier: 'A’lo',
    batteryHealth: 90,
    defectNotes: '',
    priceUzs: '8000000.00',
    priceUsd: '622.00',
    priceCurrency: 'UZS',
    installmentAvailable: false,
    acceptsOffers: true,
    imeiMasked: '3568****9012',
    isImeiRegistered: true,
    image: '',
    moderationStatus: status,
    moderationNote: '',
    agreedPriceUzs: null,
    agreedBuyerKey: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  it('displays Tasdiqlangan, Bron qilingan, and Sotilgan publicly while hiding Tekshiruvda', () => {
    const items = [
      makeItem(1, 'Tasdiqlangan'),
      makeItem(2, 'Bron qilingan'),
      makeItem(3, 'Sotilgan'),
      makeItem(4, 'Tekshiruvda'),
      makeItem(5, 'Rad etilgan'),
    ];
    const visible = filterAndSortListings(items, baseFilters);
    assert.deepEqual(
      visible.map((i) => i.id),
      [1, 2, 3],
    );
  });

  it('blocks new offers when listing is Bron qilingan or Sotilgan', () => {
    assert.throws(
      () =>
        validateNewOfferSubmission({
          existingOffers: [],
          buyerKey: 'b1',
          listingId: 2,
          amountUzs: '7500000',
          listingPriceUzs: '8000000',
          acceptsOffers: true,
          moderationStatus: 'Bron qilingan',
        }),
      /bron qilingan/i,
    );

    assert.throws(
      () =>
        validateNewOfferSubmission({
          existingOffers: [],
          buyerKey: 'b1',
          listingId: 3,
          amountUzs: '7500000',
          listingPriceUzs: '8000000',
          acceptsOffers: true,
          moderationStatus: 'Sotilgan',
        }),
      /sotilgan/i,
    );
  });
});
