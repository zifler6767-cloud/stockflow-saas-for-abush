import { and, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  listingMessages,
  listingOffers,
  listingThreads,
  marketplaceListings,
  marketplaceReports,
} from '../db/schema.ts';
import { detectSuspiciousContent } from '../lib/auth-crypto.ts';
import { MAX_CHAT_IMAGE_BYTES, validateChatImageSize } from '../lib/e2ee.ts';
import { convertCurrency, formatUzs } from '../lib/currency.ts';
import {
  maskImei,
  resolveOfferEffectiveStatus,
  sanitizePublicListing,
  validateNewOfferSubmission,
  validateOfferUpdate,
  validateOfferWithdrawal,
  validateSellerDecision,
} from '../lib/marketplace-logic.ts';
import type {
  ConditionCategory,
  ConditionTier,
  CurrencyCode,
  DeviceType,
  ListingMessage,
  ListingOffer,
  ListingThread,
  MarketplaceListing,
  ModerationStatus,
  OfferStatus,
  SellerType,
} from '../types/stockflow.ts';
import { getLatestExchangeRate } from './fx.ts';
import { HttpError } from './store-service.ts';

function toListingDto(row: typeof marketplaceListings.$inferSelect): MarketplaceListing & { imeiFull: string } {
  return {
    id: row.id,
    storeId: row.storeId,
    sellerUid: row.sellerUid,
    sellerType: row.sellerType as SellerType,
    sellerName: row.sellerName,
    sellerCity: row.sellerCity,
    sellerRating: String(row.sellerRating),
    title: row.title,
    deviceType: row.deviceType as DeviceType,
    brand: row.brand,
    model: row.model,
    storage: row.storage,
    color: row.color,
    conditionCategory: row.conditionCategory as ConditionCategory,
    conditionTier: (row.conditionTier || '') as ConditionTier,
    batteryHealth: row.batteryHealth,
    defectNotes: row.defectNotes,
    priceUzs: String(row.priceUzs),
    priceUsd: String(row.priceUsd),
    priceCurrency: row.priceCurrency as CurrencyCode,
    installmentAvailable: row.installmentAvailable,
    acceptsOffers: row.acceptsOffers,
    imeiMasked: row.imeiMasked,
    imeiFull: row.imeiFull,
    isImeiRegistered: row.isImeiRegistered,
    image: row.image,
    moderationStatus: row.moderationStatus as ModerationStatus,
    moderationNote: row.moderationNote,
    agreedPriceUzs: row.agreedPriceUzs ? String(row.agreedPriceUzs) : null,
    agreedBuyerKey: row.agreedBuyerKey,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toOfferDto(row: typeof listingOffers.$inferSelect, now = new Date()): ListingOffer {
  const base: ListingOffer = {
    id: row.id,
    listingId: row.listingId,
    buyerKey: row.buyerKey,
    buyerName: row.buyerName,
    offerAmountUzs: String(row.offerAmountUzs),
    offerAmountUsd: String(row.offerAmountUsd),
    originalCurrency: row.originalCurrency as CurrencyCode,
    counterAmountUzs: row.counterAmountUzs ? String(row.counterAmountUzs) : null,
    status: row.status as OfferStatus,
    note: row.note,
    expiresAt: row.expiresAt.toISOString(),
    respondedAt: row.respondedAt ? row.respondedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  return {
    ...base,
    status: resolveOfferEffectiveStatus(base, now),
  };
}

function toMessageDto(row: typeof listingMessages.$inferSelect): ListingMessage {
  return {
    id: row.id,
    threadId: row.threadId,
    senderRole: row.senderRole as 'buyer' | 'seller' | 'system',
    senderName: row.senderName,
    body: row.body,
    messageType: (row.messageType || 'text') as 'text' | 'image' | 'voice',
    attachmentUrl: row.attachmentUrl ?? null,
    attachmentName: row.attachmentName ?? null,
    attachmentSize: row.attachmentSize ?? null,
    replyToId: row.replyToId ?? null,
    replyPreview: row.replyPreview ?? null,
    isEncrypted: row.isEncrypted ?? true,
    cipherText: row.cipherText ?? null,
    isSuspicious: row.isSuspicious ?? false,
    warningNote: row.warningNote ?? '',
    offerId: row.offerId,
    createdAt: row.createdAt.toISOString(),
  };
}

let seedChecked = false;
let seedPromise: Promise<void> | null = null;

export async function ensureMarketplaceSeed(): Promise<void> {
  if (seedChecked) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const existing = await db.select({ id: marketplaceListings.id }).from(marketplaceListings).limit(1);
    if (existing.length > 0) {
      seedChecked = true;
      return;
    }
    await runMarketplaceSeed();
    seedChecked = true;
  })().finally(() => {
    seedPromise = null;
  });

  return seedPromise;
}

async function runMarketplaceSeed(): Promise<void> {

  const rateInfo = await getLatestExchangeRate();
  const rate = rateInfo.rate;

  const seedItems: Array<{
    sellerUid: string;
    sellerType: SellerType;
    sellerName: string;
    sellerCity: string;
    sellerRating: string;
    title: string;
    deviceType: DeviceType;
    brand: string;
    model: string;
    storage: string;
    color: string;
    conditionCategory: ConditionCategory;
    conditionTier: ConditionTier;
    batteryHealth: number | null;
    defectNotes: string;
    amount: string;
    currency: CurrencyCode;
    installmentAvailable: boolean;
    acceptsOffers: boolean;
    imeiFull: string;
    isImeiRegistered: boolean;
    image: string;
    moderationStatus: ModerationStatus;
    moderationNote: string;
  }> = [
    {
      sellerUid: 'cosmotech-shop',
      sellerType: 'Do‘kon',
      sellerName: 'CosmoTech Do‘koni',
      sellerCity: 'Toshkent · Malika bozori',
      sellerRating: '4.9',
      title: 'Apple iPhone 16 Pro Max — Yangi, muhrlangan quti',
      deviceType: 'Smartfon',
      brand: 'Apple',
      model: 'iPhone 16 Pro Max',
      storage: '256 GB',
      color: 'Desert Titanium',
      conditionCategory: 'Yangi',
      conditionTier: 'A’lo',
      batteryHealth: 100,
      defectNotes: 'Yangi zavod qadoqda. 1 yillik rasmiy do‘kon kafolati va chek beriladi.',
      amount: '1290',
      currency: 'USD',
      installmentAvailable: true,
      acceptsOffers: true,
      imeiFull: '356812345679012',
      isImeiRegistered: true,
      image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Do‘kon hujjatlari va IMEI tasdiqlangan.',
    },
    {
      sellerUid: 'owner-jasur',
      sellerType: 'Shaxsiy sotuvchi',
      sellerName: 'Jasur Alimov',
      sellerCity: 'Toshkent · Chilonzor',
      sellerRating: '4.8',
      title: 'iPhone 15 Pro 256 GB — Shaxsiy telefondan, ideal holatda',
      deviceType: 'Smartfon',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      storage: '256 GB',
      color: 'Natural Titanium',
      conditionCategory: 'Ishlatilgan',
      conditionTier: 'A’lo',
      batteryHealth: 91,
      defectNotes: 'Usta ko‘rmagan, tirnalish yo‘q. Qutisi, original kabeli va himoya g‘ilofi bilan.',
      amount: '10400000',
      currency: 'UZS',
      installmentAvailable: false,
      acceptsOffers: true,
      imeiFull: '358420911224508',
      isImeiRegistered: true,
      image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Shaxsiy egasi tomonidan IMEI tekshirildi.',
    },
    {
      sellerUid: 'cosmotech-shop',
      sellerType: 'Do‘kon',
      sellerName: 'CosmoTech Do‘koni',
      sellerCity: 'Toshkent · Malika bozori',
      sellerRating: '4.9',
      title: 'Samsung Galaxy S25 Ultra 512 GB — Global versiya',
      deviceType: 'Smartfon',
      brand: 'Samsung',
      model: 'Galaxy S25 Ultra',
      storage: '512 GB',
      color: 'Titanium Black',
      conditionCategory: 'Yangi',
      conditionTier: 'A’lo',
      batteryHealth: 100,
      defectNotes: 'Yangi, S-Pen bilan, barcha tarmoqlar va 5G ishlaydi.',
      amount: '1190',
      currency: 'USD',
      installmentAvailable: true,
      acceptsOffers: true,
      imeiFull: '359100234457781',
      isImeiRegistered: true,
      image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Rasmiy yetkazib berish.',
    },
    {
      sellerUid: 'refurb-lab',
      sellerType: 'Do‘kon',
      sellerName: 'Toshkent Refurb Lab',
      sellerCity: 'Toshkent · Yunusobod',
      sellerRating: '4.7',
      title: 'Samsung Galaxy S23 Ultra 256 GB — Servisda qayta tiklangan',
      deviceType: 'Smartfon',
      brand: 'Samsung',
      model: 'Galaxy S23 Ultra',
      storage: '256 GB',
      color: 'Phantom Black',
      conditionCategory: 'Qayta tiklangan',
      conditionTier: 'A’lo',
      batteryHealth: 96,
      defectNotes: 'Servis markazimizda yangi original batareya o‘rnatildi, barcha sensorlar testdan o‘tgan. 6 oy kafolat.',
      amount: '7850000',
      currency: 'UZS',
      installmentAvailable: true,
      acceptsOffers: true,
      imeiFull: '352910448813320',
      isImeiRegistered: true,
      image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Diagnostika varaqasi tasdiqlangan.',
    },
    {
      sellerUid: 'owner-malika',
      sellerType: 'Shaxsiy sotuvchi',
      sellerName: 'Malika Rustamova',
      sellerCity: 'Samarqand',
      sellerRating: '5.0',
      title: 'MacBook Air M3 13" (16/512 GB) — Deyarli yangi',
      deviceType: 'Noutbuk',
      brand: 'Apple',
      model: 'MacBook Air M3',
      storage: '512 GB SSD · 16 GB RAM',
      color: 'Space Gray',
      conditionCategory: 'Ishlatilgan',
      conditionTier: 'A’lo',
      batteryHealth: 97,
      defectNotes: 'Faqat ofis dasturlarida ishlatilgan. Batareya sikli 24 ta. Qutisi va MagSafe zaryadkasi bor.',
      amount: '1150',
      currency: 'USD',
      installmentAvailable: false,
      acceptsOffers: true,
      imeiFull: 'C02XM4299Q2R',
      isImeiRegistered: true,
      image: '/src/assets/images/product_macbook_air_1797238232440.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Seriya raqami tasdiqlandi.',
    },
    {
      sellerUid: 'refurb-lab',
      sellerType: 'Do‘kon',
      sellerName: 'Toshkent Refurb Lab',
      sellerCity: 'Toshkent · Yunusobod',
      sellerRating: '4.7',
      title: 'iPad Pro M4 11" 256 GB Wi-Fi — Qayta tiklangan',
      deviceType: 'Planshet',
      brand: 'Apple',
      model: 'iPad Pro M4 11"',
      storage: '256 GB',
      color: 'Space Black',
      conditionCategory: 'Qayta tiklangan',
      conditionTier: 'Yaxshi',
      batteryHealth: 94,
      defectNotes: 'Orqa alyuminiy qismida juda mayda iz bor, OLED ekrani mukammal holatda.',
      amount: '9600000',
      currency: 'UZS',
      installmentAvailable: true,
      acceptsOffers: true,
      imeiFull: 'DMPZ99214410',
      isImeiRegistered: true,
      image: '/src/assets/images/product_ipad_pro_1797238229258.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Planshet tekshiruvdan o‘tgan.',
    },
    {
      sellerUid: 'cosmotech-shop',
      sellerType: 'Do‘kon',
      sellerName: 'CosmoTech Do‘koni',
      sellerCity: 'Toshkent · Malika bozori',
      sellerRating: '4.9',
      title: 'Apple AirPods Pro 2 (USB-C) — Original yangi',
      deviceType: 'Aksessuar',
      brand: 'Apple',
      model: 'AirPods Pro 2',
      storage: 'MagSafe USB-C',
      color: 'Oq',
      conditionCategory: 'Yangi',
      conditionTier: 'A’lo',
      batteryHealth: 100,
      defectNotes: 'Original muhrlangan qadoqda. Shovqinni bosish (ANC) va kafolat mavjud.',
      amount: '245',
      currency: 'USD',
      installmentAvailable: false,
      acceptsOffers: false,
      imeiFull: 'H2L910234401',
      isImeiRegistered: true,
      image: '/src/assets/images/product_airpods_pro_1797238229691.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Original aksessuar.',
    },
    {
      sellerUid: 'owner-sardor',
      sellerType: 'Shaxsiy sotuvchi',
      sellerName: 'Sardorbek Tursunov',
      sellerCity: 'Buxoro',
      sellerRating: '4.6',
      title: 'iPhone 13 128 GB — Halol ishlatilgan, arzon narxda',
      deviceType: 'Smartfon',
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128 GB',
      color: 'Midnight',
      conditionCategory: 'Ishlatilgan',
      conditionTier: 'Qoniqarli',
      batteryHealth: 83,
      defectNotes: 'Yon qirrasida mayda tirnalishlar bor. Face ID, True Tone va kameralar a’lo ishlaydi.',
      amount: '4850000',
      currency: 'UZS',
      installmentAvailable: false,
      acceptsOffers: true,
      imeiFull: '354199002216430',
      isImeiRegistered: true,
      image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'IMEI bazada tasdiqlangan.',
    },
    {
      sellerUid: 'owner-dilshod',
      sellerType: 'Shaxsiy sotuvchi',
      sellerName: 'Dilshod Karimov',
      sellerCity: 'Farg‘ona',
      sellerRating: '4.9',
      title: 'Anker 65W GaN Tez Quvvatlagich + MagSafe G‘ilof to‘plami',
      deviceType: 'Boshqa',
      brand: 'Anker',
      model: 'GaNPrime 65W',
      storage: '3 portli USB-C',
      color: 'Kulrang',
      conditionCategory: 'Boshqa',
      conditionTier: 'Yaxshi',
      batteryHealth: null,
      defectNotes: '2 oy ishlatilgan to‘plam, barcha portlar tez zaryad beradi.',
      amount: '580000',
      currency: 'UZS',
      installmentAvailable: false,
      acceptsOffers: true,
      imeiFull: '',
      isImeiRegistered: false,
      image: '/src/assets/images/product_gan_charger_1797012056892.jpg',
      moderationStatus: 'Tasdiqlangan',
      moderationNote: 'Aksessuar to‘plami.',
    },
    {
      sellerUid: 'owner-azizbek',
      sellerType: 'Shaxsiy sotuvchi',
      sellerName: 'Azizbek Umarov',
      sellerCity: 'Andijon',
      sellerRating: '4.5',
      title: 'iPhone 14 Pro Max 128 GB — Deep Purple',
      deviceType: 'Smartfon',
      brand: 'Apple',
      model: 'iPhone 14 Pro Max',
      storage: '128 GB',
      color: 'Deep Purple',
      conditionCategory: 'Ishlatilgan',
      conditionTier: 'Yaxshi',
      batteryHealth: 87,
      defectNotes: 'Ekran himoya oynasi bilan ishlatilgan. IMEI UZIMEI da ro‘yxatdan o‘tgan.',
      amount: '8200000',
      currency: 'UZS',
      installmentAvailable: false,
      acceptsOffers: true,
      imeiFull: '357711223348899',
      isImeiRegistered: true,
      image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
      moderationStatus: 'Tekshiruvda',
      moderationNote: 'Moderator tomonidan IMEI va suratlar tekshirilmoqda.',
    },
  ];

  const inserted = await db
    .insert(marketplaceListings)
    .values(
      seedItems.map((item) => {
        const conv = convertCurrency(item.amount, item.currency, rate);
        return {
          sellerUid: item.sellerUid,
          sellerType: item.sellerType,
          sellerName: item.sellerName,
          sellerCity: item.sellerCity,
          sellerRating: item.sellerRating,
          title: item.title,
          deviceType: item.deviceType,
          brand: item.brand,
          model: item.model,
          storage: item.storage,
          color: item.color,
          conditionCategory: item.conditionCategory,
          conditionTier: item.conditionTier,
          batteryHealth: item.batteryHealth,
          defectNotes: item.defectNotes,
          priceUzs: conv.amountUzs,
          priceUsd: conv.amountUsd,
          priceCurrency: item.currency,
          installmentAvailable: item.installmentAvailable,
          acceptsOffers: item.acceptsOffers,
          imeiFull: item.imeiFull,
          imeiMasked: item.imeiFull ? maskImei(item.imeiFull) : '',
          isImeiRegistered: item.isImeiRegistered,
          image: item.image,
          moderationStatus: item.moderationStatus,
          moderationNote: item.moderationNote,
        };
      }),
    )
    .returning();

  // Seed one active conversation + offer + expired historical offer on the 2nd listing (Jasur's iPhone 15 Pro)
  const targetListing = inserted[1] ?? inserted[0];
  if (targetListing) {
    const [thread] = await db
      .insert(listingThreads)
      .values({
        listingId: targetListing.id,
        buyerKey: 'sample-buyer-bekzod',
        buyerName: 'Bekzod Toshmatov',
        sellerName: targetListing.sellerName,
      })
      .returning();

    const expFuture = new Date(Date.now() + 18 * 60 * 60 * 1000);
    const expPast = new Date(Date.now() - 3 * 60 * 60 * 1000);

    await db.insert(listingOffers).values({
      listingId: targetListing.id,
      buyerKey: 'sample-buyer-old',
      buyerName: 'Otabek Qodirov',
      offerAmountUzs: '9400000.00',
      offerAmountUsd: convertCurrency('9400000', 'UZS', rate).amountUsd,
      originalCurrency: 'UZS',
      status: 'Muddati tugagan',
      note: '24 soat ichida javob olinmagani uchun muddati tugagan.',
      expiresAt: expPast,
    });

    const [activeOffer] = await db
      .insert(listingOffers)
      .values({
        listingId: targetListing.id,
        buyerKey: 'sample-buyer-bekzod',
        buyerName: 'Bekzod Toshmatov',
        offerAmountUzs: '9900000.00',
        offerAmountUsd: convertCurrency('9900000', 'UZS', rate).amountUsd,
        originalCurrency: 'UZS',
        status: 'Kutilmoqda',
        note: 'Bugun naqd olib ketaman, batareyasi 91% ekan.',
        expiresAt: expFuture,
      })
      .returning();

    await db.insert(listingMessages).values([
      {
        threadId: thread.id,
        senderRole: 'buyer',
        senderName: 'Bekzod Toshmatov',
        body: 'Assalomu alaykum! Telefon hali sotilmadimi? Batareya sikli nechta?',
      },
      {
        threadId: thread.id,
        senderRole: 'seller',
        senderName: targetListing.sellerName,
        body: 'Vaalaykum assalom! Ha, mavjud. Batareya 91%, sikli 245 ta, hech qayeri ochilmagan.',
      },
      {
        threadId: thread.id,
        senderRole: 'system',
        senderName: 'Tizim',
        body: `Bekzod Toshmatov ${formatUzs(activeOffer.offerAmountUzs)} narx taklifini yubordi (amal qilish muddati: 18 soat).`,
        offerId: activeOffer.id,
      },
    ]);
  }

  seedChecked = true;
}

export async function expireStaleOffers(): Promise<void> {
  const now = new Date();
  await db
    .update(listingOffers)
    .set({ status: 'Muddati tugagan', updatedAt: now })
    .where(
      and(
        inArray(listingOffers.status, ['Kutilmoqda', 'Qarshi taklif']),
        lte(listingOffers.expiresAt, now),
      ),
    );
}

export async function listPublicListings(): Promise<MarketplaceListing[]> {
  await ensureMarketplaceSeed();
  await expireStaleOffers();
  const rows = await db
    .select()
    .from(marketplaceListings)
    .where(inArray(marketplaceListings.moderationStatus, ['Tasdiqlangan', 'Bron qilingan', 'Sotilgan']))
    .orderBy(desc(marketplaceListings.createdAt));

  return rows.map((row) => sanitizePublicListing(toListingDto(row), false));
}

export async function listStudioListings(sellerUid?: string): Promise<MarketplaceListing[]> {
  await ensureMarketplaceSeed();
  await expireStaleOffers();
  const rows = await db
    .select()
    .from(marketplaceListings)
    .orderBy(desc(marketplaceListings.createdAt));

  return rows.map((row) => {
    const dto = toListingDto(row);
    // Only expose private imeiFull in studio for owner or moderator verification view
    const canViewPrivateImei = !sellerUid || row.sellerUid === sellerUid || row.moderationStatus === 'Tekshiruvda';
    return sanitizePublicListing(dto, canViewPrivateImei);
  });
}

export async function createMarketplaceListing(input: {
  sellerUserId?: number | null;
  sellerUid: string;
  sellerType: SellerType;
  sellerName: string;
  sellerCity: string;
  title: string;
  deviceType: DeviceType;
  brand: string;
  model: string;
  storage?: string;
  color?: string;
  conditionCategory: ConditionCategory;
  conditionTier?: ConditionTier;
  batteryHealth?: number | null;
  defectNotes?: string;
  priceAmount: string | number;
  priceCurrency: CurrencyCode;
  installmentAvailable?: boolean;
  acceptsOffers?: boolean;
  imeiFull?: string;
  isImeiRegistered?: boolean;
  image?: string;
  submitForReview?: boolean;
}): Promise<MarketplaceListing> {
  await ensureMarketplaceSeed();
  if (!input.title?.trim() || !input.model?.trim() || !input.sellerName?.trim()) {
    throw new HttpError(400, 'Sarlavha, model va sotuvchi ismi kiritilishi shart.');
  }

  const rateInfo = await getLatestExchangeRate();
  const conv = convertCurrency(input.priceAmount, input.priceCurrency, rateInfo.rate);
  if (Number(conv.amountUzs) <= 0) {
    throw new HttpError(400, 'Narx 0 dan katta bo‘lishi kerak.');
  }

  const rawImei = (input.imeiFull ?? '').replace(/\s+/g, '').trim();
  if (input.deviceType === 'Smartfon' && rawImei && rawImei.length < 8) {
    throw new HttpError(400, 'Smartfon IMEI raqami kamida 8 ta belgidan iborat bo‘lishi kerak.');
  }

  const masked = rawImei ? maskImei(rawImei) : '';
  const moderationStatus: ModerationStatus = input.submitForReview ? 'Tekshiruvda' : 'Tasdiqlangan';

  const [created] = await db
    .insert(marketplaceListings)
    .values({
      sellerUserId: input.sellerUserId ?? null,
      sellerUid: input.sellerUid,
      sellerType: input.sellerType,
      sellerName: input.sellerName.trim(),
      sellerCity: input.sellerCity?.trim() || 'Toshkent',
      sellerRating: input.sellerType === 'Do‘kon' ? '4.9' : '4.8',
      title: input.title.trim(),
      deviceType: input.deviceType,
      brand: input.brand?.trim() || 'Boshqa',
      model: input.model.trim(),
      storage: input.storage?.trim() ?? '',
      color: input.color?.trim() ?? '',
      conditionCategory: input.conditionCategory,
      conditionTier: input.conditionTier ?? (input.conditionCategory === 'Yangi' ? 'A’lo' : 'Yaxshi'),
      batteryHealth: input.batteryHealth ?? null,
      defectNotes: input.defectNotes?.trim() ?? '',
      priceUzs: conv.amountUzs,
      priceUsd: conv.amountUsd,
      priceCurrency: input.priceCurrency,
      installmentAvailable: Boolean(input.installmentAvailable),
      acceptsOffers: input.acceptsOffers ?? true,
      imeiFull: rawImei,
      imeiMasked: masked,
      isImeiRegistered: input.isImeiRegistered ?? true,
      image: input.image?.trim() || '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
      moderationStatus,
      moderationNote:
        moderationStatus === 'Tekshiruvda'
          ? 'Moderatsiya navbatiga yuborildi.'
          : 'E’lon chop etildi va IMEI yashirildi.',
    })
    .returning();

  return sanitizePublicListing(toListingDto(created), false);
}

export async function moderateListing(
  listingId: number,
  status: ModerationStatus,
  note?: string,
): Promise<MarketplaceListing> {
  const valid: ModerationStatus[] = [
    'Tekshiruvda',
    'Tasdiqlangan',
    'Bron qilingan',
    'Sotilgan',
    'Rad etilgan',
  ];
  if (!valid.includes(status)) {
    throw new HttpError(400, 'Noto‘g‘ri moderatsiya holati.');
  }

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(marketplaceListings)
      .where(eq(marketplaceListings.id, listingId))
      .for('update')
      .limit(1);

    if (!existing) throw new HttpError(404, 'E’lon topilmadi.');

    const clearReservation = existing.moderationStatus === 'Bron qilingan' && status === 'Tasdiqlangan';

    const [row] = await tx
      .update(marketplaceListings)
      .set({
        moderationStatus: status,
        moderationNote: note?.trim() ?? existing.moderationNote,
        ...(clearReservation ? { agreedPriceUzs: null, agreedBuyerKey: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(marketplaceListings.id, listingId))
      .returning();

    return row;
  });

  return sanitizePublicListing(toListingDto(updated), true);
}

export async function getListingDetail(listingId: number, buyerKey: string) {
  await ensureMarketplaceSeed();
  await expireStaleOffers();

  const [row] = await db
    .select()
    .from(marketplaceListings)
    .where(eq(marketplaceListings.id, listingId))
    .limit(1);

  if (!row) throw new HttpError(404, 'E’lon topilmadi.');

  const allOffersRows = await db
    .select()
    .from(listingOffers)
    .where(eq(listingOffers.listingId, listingId))
    .orderBy(desc(listingOffers.createdAt));

  const now = new Date();
  const allOffers = allOffersRows.map((o) => toOfferDto(o, now));
  const buyerOffers = allOffers.filter((o) => o.buyerKey === buyerKey);
  const activeOfferCount = allOffers.filter((o) => o.status === 'Kutilmoqda' || o.status === 'Qarshi taklif').length;

  const [threadRow] = await db
    .select()
    .from(listingThreads)
    .where(and(eq(listingThreads.listingId, listingId), eq(listingThreads.buyerKey, buyerKey)))
    .limit(1);

  let messages: ListingMessage[] = [];
  if (threadRow) {
    const msgRows = await db
      .select()
      .from(listingMessages)
      .where(eq(listingMessages.threadId, threadRow.id))
      .orderBy(listingMessages.createdAt);
    messages = msgRows.map(toMessageDto);
  }

  return {
    listing: sanitizePublicListing(toListingDto(row), false),
    buyerOffers,
    allOffers,
    activeOfferCount,
    thread: threadRow
      ? {
          id: threadRow.id,
          listingId: threadRow.listingId,
          buyerKey: threadRow.buyerKey,
          buyerName: threadRow.buyerName,
          sellerName: threadRow.sellerName,
          createdAt: threadRow.createdAt.toISOString(),
          updatedAt: threadRow.updatedAt.toISOString(),
          messages,
          offers: buyerOffers,
        }
      : null,
  };
}

async function getOrCreateThread(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    listingId: number;
    buyerKey: string;
    buyerName: string;
    sellerName: string;
  },
) {
  const [existing] = await tx
    .select()
    .from(listingThreads)
    .where(and(eq(listingThreads.listingId, params.listingId), eq(listingThreads.buyerKey, params.buyerKey)))
    .limit(1);

  if (existing) return existing;

  const [created] = await tx
    .insert(listingThreads)
    .values({
      listingId: params.listingId,
      buyerKey: params.buyerKey,
      buyerName: params.buyerName,
      sellerName: params.sellerName,
    })
    .returning();

  return created;
}

export async function submitOffer(input: {
  listingId: number;
  buyerKey: string;
  buyerName: string;
  amount: string | number;
  currency: CurrencyCode;
  expiryHours?: number;
  note?: string;
}) {
  await ensureMarketplaceSeed();
  await expireStaleOffers();
  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const [listingRow] = await tx
      .select()
      .from(marketplaceListings)
      .where(eq(marketplaceListings.id, input.listingId))
      .for('update')
      .limit(1);

    if (!listingRow) throw new HttpError(404, 'E’lon topilmadi.');

    const conv = convertCurrency(input.amount, input.currency, rateInfo.rate);
    const existingRows = await tx
      .select()
      .from(listingOffers)
      .where(and(eq(listingOffers.listingId, input.listingId), eq(listingOffers.buyerKey, input.buyerKey)));

    const now = new Date();
    const existingDtos = existingRows.map((o) => toOfferDto(o, now));

    try {
      validateNewOfferSubmission({
        existingOffers: existingDtos,
        buyerKey: input.buyerKey,
        listingId: input.listingId,
        amountUzs: conv.amountUzs,
        listingPriceUzs: listingRow.priceUzs,
        acceptsOffers: listingRow.acceptsOffers,
        moderationStatus: listingRow.moderationStatus,
        now,
      });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : 'Taklif yuborishda xatolik.');
    }

    const hours = Math.min(72, Math.max(1, Number(input.expiryHours) || 24));
    const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);

    const [offerRow] = await tx
      .insert(listingOffers)
      .values({
        listingId: input.listingId,
        buyerKey: input.buyerKey,
        buyerName: input.buyerName.trim() || 'Xaridor',
        offerAmountUzs: conv.amountUzs,
        offerAmountUsd: conv.amountUsd,
        originalCurrency: input.currency,
        status: 'Kutilmoqda',
        note: input.note?.trim() ?? '',
        expiresAt,
      })
      .returning();

    const thread = await getOrCreateThread(tx, {
      listingId: input.listingId,
      buyerKey: input.buyerKey,
      buyerName: input.buyerName.trim() || 'Xaridor',
      sellerName: listingRow.sellerName,
    });

    await tx.insert(listingMessages).values({
      threadId: thread.id,
      senderRole: 'system',
      senderName: 'Tizim',
      body: `${input.buyerName.trim() || 'Xaridor'} ${formatUzs(conv.amountUzs)} taklif yubordi (${hours} soat amal qiladi)${input.note?.trim() ? ` — "${input.note.trim()}"` : ''}.`,
      offerId: offerRow.id,
    });

    await tx.update(listingThreads).set({ updatedAt: new Date() }).where(eq(listingThreads.id, thread.id));

    return { offer: toOfferDto(offerRow, now), threadId: thread.id };
  });
}

export async function updateOrWithdrawOffer(input: {
  offerId: number;
  buyerKey: string;
  action: 'update' | 'withdraw';
  amount?: string | number;
  currency?: CurrencyCode;
  expiryHours?: number;
  note?: string;
}) {
  await expireStaleOffers();
  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const [offerRow] = await tx
      .select()
      .from(listingOffers)
      .where(eq(listingOffers.id, input.offerId))
      .for('update')
      .limit(1);
    if (!offerRow) throw new HttpError(404, 'Taklif topilmadi.');

    const [listingRow] = await tx
      .select()
      .from(marketplaceListings)
      .where(eq(marketplaceListings.id, offerRow.listingId))
      .limit(1);
    if (!listingRow) throw new HttpError(404, 'E’lon topilmadi.');

    const now = new Date();
    const dto = toOfferDto(offerRow, now);

    if (input.action === 'withdraw') {
      try {
        validateOfferWithdrawal({ offer: dto, buyerKey: input.buyerKey, now });
      } catch (err) {
        throw new HttpError(400, err instanceof Error ? err.message : 'Taklifni qaytarib bo‘lmadi.');
      }

      const [updated] = await tx
        .update(listingOffers)
        .set({ status: 'Taklif qaytarildi', updatedAt: now })
        .where(eq(listingOffers.id, input.offerId))
        .returning();

      const thread = await getOrCreateThread(tx, {
        listingId: offerRow.listingId,
        buyerKey: offerRow.buyerKey,
        buyerName: offerRow.buyerName,
        sellerName: listingRow.sellerName,
      });
      await tx.insert(listingMessages).values({
        threadId: thread.id,
        senderRole: 'system',
        senderName: 'Tizim',
        body: `${offerRow.buyerName} yuborgan taklifini qaytarib oldi.`,
        offerId: offerRow.id,
      });

      return { offer: toOfferDto(updated, now) };
    }

    const curr = input.currency ?? (offerRow.originalCurrency as CurrencyCode);
    const conv = convertCurrency(input.amount ?? offerRow.offerAmountUzs, curr, rateInfo.rate);

    try {
      validateOfferUpdate({ offer: dto, buyerKey: input.buyerKey, newAmountUzs: conv.amountUzs, now });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : 'Taklifni yangilab bo‘lmadi.');
    }

    const hours = Math.min(72, Math.max(1, Number(input.expiryHours) || 24));
    const nextExpiry = new Date(now.getTime() + hours * 60 * 60 * 1000);

    const [updated] = await tx
      .update(listingOffers)
      .set({
        offerAmountUzs: conv.amountUzs,
        offerAmountUsd: conv.amountUsd,
        originalCurrency: curr,
        status: 'Kutilmoqda',
        counterAmountUzs: null,
        note: input.note !== undefined ? input.note.trim() : offerRow.note,
        expiresAt: nextExpiry,
        updatedAt: now,
      })
      .where(eq(listingOffers.id, input.offerId))
      .returning();

    const thread = await getOrCreateThread(tx, {
      listingId: offerRow.listingId,
      buyerKey: offerRow.buyerKey,
      buyerName: offerRow.buyerName,
      sellerName: listingRow.sellerName,
    });
    await tx.insert(listingMessages).values({
      threadId: thread.id,
      senderRole: 'system',
      senderName: 'Tizim',
      body: `${offerRow.buyerName} taklifini ${formatUzs(conv.amountUzs)} ga yangiladi (${hours} soat amal qiladi).`,
      offerId: offerRow.id,
    });

    return { offer: toOfferDto(updated, now) };
  });
}

export async function respondToOffer(input: {
  offerId: number;
  actorUserId?: number | null;
  action: 'accept' | 'reject' | 'counter';
  counterAmount?: string | number;
  counterCurrency?: CurrencyCode;
  note?: string;
}) {
  await expireStaleOffers();
  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const [offerRow] = await tx
      .select()
      .from(listingOffers)
      .where(eq(listingOffers.id, input.offerId))
      .for('update')
      .limit(1);
    if (!offerRow) throw new HttpError(404, 'Taklif topilmadi.');

    const [listingRow] = await tx
      .select()
      .from(marketplaceListings)
      .where(eq(marketplaceListings.id, offerRow.listingId))
      .for('update')
      .limit(1);
    if (!listingRow) throw new HttpError(404, 'E’lon topilmadi.');

    if (listingRow.sellerUserId && listingRow.sellerUserId !== input.actorUserId) {
      throw new HttpError(403, 'Faqat e’lon egasi ushbu taklifga javob bera oladi.');
    }

    const now = new Date();
    const dto = toOfferDto(offerRow, now);

    let counterUzs: string | undefined;
    if (input.action === 'counter') {
      const conv = convertCurrency(input.counterAmount ?? 0, input.counterCurrency ?? 'UZS', rateInfo.rate);
      counterUzs = conv.amountUzs;
    }

    try {
      validateSellerDecision({
        offer: dto,
        action: input.action,
        counterAmountUzs: counterUzs,
        now,
      });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : 'Taklifga javob berib bo‘lmadi.');
    }

    let nextStatus: OfferStatus = 'Qabul qilindi';
    let bodyMsg = '';

    if (input.action === 'accept') {
      if (listingRow.moderationStatus !== 'Tasdiqlangan') {
        throw new HttpError(400, 'Bu e’lon allaqachon bron qilingan yoki sotilgan.');
      }

      nextStatus = 'Qabul qilindi';
      const acceptedAmount = offerRow.counterAmountUzs || offerRow.offerAmountUzs;
      await tx
        .update(marketplaceListings)
        .set({
          moderationStatus: 'Bron qilingan',
          agreedPriceUzs: acceptedAmount,
          agreedBuyerKey: offerRow.buyerKey,
          updatedAt: now,
        })
        .where(eq(marketplaceListings.id, listingRow.id));

      // Automatically close competing active offers on this reserved listing
      await tx
        .update(listingOffers)
        .set({
          status: 'Rad etildi',
          respondedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(listingOffers.listingId, listingRow.id),
            ne(listingOffers.id, offerRow.id),
            inArray(listingOffers.status, ['Kutilmoqda', 'Qarshi taklif']),
          ),
        );

      bodyMsg = `Sotuvchi (${listingRow.sellerName}) ${formatUzs(acceptedAmount)} narx taklifini qabul qildi! Qurilma xaridor uchun bron qilindi.`;
    } else if (input.action === 'reject') {
      nextStatus = 'Rad etildi';
      bodyMsg = `Sotuvchi (${listingRow.sellerName}) taklifni rad etdi${input.note?.trim() ? `: "${input.note.trim()}"` : '.'}`;
    } else {
      nextStatus = 'Qarshi taklif';
      bodyMsg = `Sotuvchi (${listingRow.sellerName}) ${formatUzs(counterUzs!)} miqdorida qarshi taklif yubordi.`;
    }

    const [updated] = await tx
      .update(listingOffers)
      .set({
        status: nextStatus,
        counterAmountUzs: input.action === 'counter' ? counterUzs! : offerRow.counterAmountUzs,
        respondedAt: now,
        expiresAt: input.action === 'counter' ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : offerRow.expiresAt,
        updatedAt: now,
      })
      .where(eq(listingOffers.id, input.offerId))
      .returning();

    const thread = await getOrCreateThread(tx, {
      listingId: offerRow.listingId,
      buyerKey: offerRow.buyerKey,
      buyerName: offerRow.buyerName,
      sellerName: listingRow.sellerName,
    });

    await tx.insert(listingMessages).values({
      threadId: thread.id,
      senderRole: 'system',
      senderName: 'Tizim',
      body: bodyMsg,
      offerId: offerRow.id,
    });

    await tx.update(listingThreads).set({ updatedAt: now }).where(eq(listingThreads.id, thread.id));

    return { offer: toOfferDto(updated, now) };
  });
}

function measureBase64AttachmentBytes(dataUrlOrBase64: string): number {
  const commaIdx = dataUrlOrBase64.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrlOrBase64.slice(commaIdx + 1) : dataUrlOrBase64;
  return Buffer.byteLength(b64, 'base64');
}

export async function sendThreadMessage(input: {
  listingId: number;
  buyerKey: string;
  sessionKey?: string;
  actorUserId?: number | null;
  buyerName: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  body: string;
  messageType?: 'text' | 'image' | 'voice';
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentSize?: number | null;
  replyToId?: number | null;
  replyPreview?: string | null;
  isEncrypted?: boolean;
  cipherText?: string | null;
}) {
  await ensureMarketplaceSeed();
  const msgType = input.messageType ?? 'text';
  if (msgType === 'text' && !input.body?.trim()) {
    throw new HttpError(400, 'Xabar matni bo‘sh bo‘lishi mumkin emas.');
  }
  if (msgType === 'image') {
    if (!input.attachmentUrl) {
      throw new HttpError(400, 'Rasm fayli biriktirilishi shart.');
    }
    const declaredSize = input.attachmentSize ?? 0;
    const decodedSize = input.attachmentUrl.startsWith('data:')
      ? measureBase64AttachmentBytes(input.attachmentUrl)
      : declaredSize;
    try {
      validateChatImageSize(Math.max(declaredSize, decodedSize));
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : 'Rasm hajmi 100 MB dan oshmasligi kerak.');
    }
  }
  if (msgType === 'voice') {
    if (!input.attachmentUrl) {
      throw new HttpError(400, 'Ovozli xabar yozuvi bo‘sh bo‘lishi mumkin emas.');
    }
    const voiceBytes = input.attachmentUrl.startsWith('data:')
      ? measureBase64AttachmentBytes(input.attachmentUrl)
      : input.attachmentSize ?? 0;
    if (voiceBytes <= 0) {
      throw new HttpError(400, 'Ovozli xabar bo‘sh yozib olindi. Qaytadan urinib ko‘ring.');
    }
    if (voiceBytes > MAX_CHAT_IMAGE_BYTES) {
      throw new HttpError(400, 'Ovozli xabar hajmi juda katta.');
    }
  }

  return db.transaction(async (tx) => {
    const [listingRow] = await tx
      .select()
      .from(marketplaceListings)
      .where(eq(marketplaceListings.id, input.listingId))
      .limit(1);
    if (!listingRow) throw new HttpError(404, 'E’lon topilmadi.');

    // Participant authorization checks
    if (input.senderRole === 'seller') {
      if (listingRow.sellerUserId && listingRow.sellerUserId !== input.actorUserId) {
        throw new HttpError(403, 'Faqat e’lon egasi sotuvchi nomidan xabar yubora oladi.');
      }
    } else if (input.sessionKey && input.buyerKey !== input.sessionKey) {
      throw new HttpError(403, 'Boshqa xaridor suhbatiga yozishga ruxsat yo‘q.');
    }

    const thread = await getOrCreateThread(tx, {
      listingId: input.listingId,
      buyerKey: input.buyerKey,
      buyerName: input.buyerName.trim() || 'Xaridor',
      sellerName: listingRow.sellerName,
    });

    // Server-side rate limit: max 20 messages per 60 seconds per sender role in thread
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    const [{ cnt }] = await tx
      .select({ cnt: sql<number>`count(*)::int` })
      .from(listingMessages)
      .where(
        and(
          eq(listingMessages.threadId, thread.id),
          eq(listingMessages.senderRole, input.senderRole),
          gte(listingMessages.createdAt, oneMinuteAgo),
        ),
      );

    if (cnt >= 20) {
      throw new HttpError(429, 'Juda ko‘p xabar yuborildi. Iltimos, birozdan so‘ng davom eting.');
    }

    const cleanBody =
      input.body?.trim() ||
      (msgType === 'image'
        ? `Rasm yuborildi${input.attachmentName ? `: ${input.attachmentName}` : ''}`
        : 'Ovozli xabar yuborildi');

    const safety = detectSuspiciousContent(cleanBody);

    const [msg] = await tx
      .insert(listingMessages)
      .values({
        threadId: thread.id,
        senderRole: input.senderRole,
        senderName:
          input.senderRole === 'seller'
            ? listingRow.sellerName
            : input.senderName.trim() || input.buyerName.trim() || 'Xaridor',
        body: cleanBody,
        messageType: msgType,
        attachmentUrl: input.attachmentUrl ?? null,
        attachmentName: input.attachmentName ?? null,
        attachmentSize: input.attachmentSize ?? null,
        replyToId: input.replyToId ?? null,
        replyPreview: input.replyPreview ?? null,
        isEncrypted: input.isEncrypted ?? true,
        cipherText: input.cipherText ?? null,
        isSuspicious: safety.isSuspicious,
        warningNote: safety.warningNote,
      })
      .returning();

    await tx.update(listingThreads).set({ updatedAt: new Date() }).where(eq(listingThreads.id, thread.id));

    return { message: toMessageDto(msg), threadId: thread.id };
  });
}

export async function createMarketplaceReport(input: {
  listingId: number;
  threadId?: number | null;
  reporterKey: string;
  reason: string;
  details?: string;
}) {
  if (!input.reason?.trim()) {
    throw new HttpError(400, 'Shikoyat sababi tanlanishi shart.');
  }
  const [created] = await db
    .insert(marketplaceReports)
    .values({
      listingId: input.listingId,
      threadId: input.threadId ?? null,
      reporterKey: input.reporterKey,
      reason: input.reason.trim(),
      details: input.details?.trim() ?? '',
    })
    .returning();
  return { report: created };
}

export async function listMarketplaceThreads(buyerKey?: string): Promise<ListingThread[]> {
  await ensureMarketplaceSeed();
  await expireStaleOffers();

  const threads = await db
    .select()
    .from(listingThreads)
    .orderBy(desc(listingThreads.updatedAt));

  if (threads.length === 0) return [];

  const listingIds = Array.from(new Set(threads.map((t) => t.listingId)));
  const threadIds = threads.map((t) => t.id);

  const [listingsRows, offersRows, msgRows] = await Promise.all([
    db.select().from(marketplaceListings).where(inArray(marketplaceListings.id, listingIds)),
    db.select().from(listingOffers).where(inArray(listingOffers.listingId, listingIds)).orderBy(desc(listingOffers.createdAt)),
    db.select().from(listingMessages).where(inArray(listingMessages.threadId, threadIds)).orderBy(listingMessages.createdAt),
  ]);

  const now = new Date();
  const listingById = new Map(
    listingsRows.map((r) => [r.id, sanitizePublicListing(toListingDto(r), false)]),
  );

  return threads
    .filter((t) => {
      if (!buyerKey) return true;
      const listing = listingById.get(t.listingId);
      return t.buyerKey === buyerKey || listing?.sellerUid === buyerKey;
    })
    .map((t) => ({
      id: t.id,
      listingId: t.listingId,
      buyerKey: t.buyerKey,
      buyerName: t.buyerName,
      sellerName: t.sellerName,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      listing: listingById.get(t.listingId),
      messages: msgRows.filter((m) => m.threadId === t.id).map(toMessageDto),
      offers: offersRows
        .filter((o) => o.listingId === t.listingId && o.buyerKey === t.buyerKey)
        .map((o) => toOfferDto(o, now)),
    }));
}
