export type StoreRole = 'owner' | 'admin' | 'manager' | 'cashier' | 'warehouse';
export type CurrencyCode = 'UZS' | 'USD';

export interface StoreInfo {
  id: number;
  name: string;
  slug: string;
  phone: string;
  address: string;
  baseCurrency: string;
  timezone: string;
  telegramChatId: string;
  telegramNotifications: boolean;
  role?: StoreRole;
}

export interface ExchangeRateInfo {
  id: number;
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
  source: string;
  fetchedAt: string;
  isStale: boolean;
}

export interface Warehouse {
  id: number;
  storeId: number;
  name: string;
  address: string;
}

export interface Category {
  id: number;
  storeId: number;
  name: string;
}

export interface Brand {
  id: number;
  storeId: number;
  name: string;
}

export interface Product {
  id: number;
  storeId: number;
  categoryId: number;
  brandId: number;
  name: string;
  productType: 'phone' | 'accessory';
  description: string;
  image: string;
  isActive: boolean;
}

export interface ProductVariant {
  id: number;
  storeId: number;
  productId: number;
  sku: string;
  barcode: string;
  color: string;
  model: string;
  storage: string;
  costPriceUzs: string;
  costPriceUsd: string;
  sellingPriceUzs: string;
  sellingPriceUsd: string;
  priceCurrency: CurrencyCode;
  minStock: number;
  isActive: boolean;
  stockQuantity: number;
}

export interface PhoneImei {
  id: number;
  imei: string;
  slotLabel: 'IMEI1' | 'IMEI2' | string;
}

export interface PhoneUnit {
  id: number;
  storeId: number;
  warehouseId: number;
  variantId: number;
  purchaseItemId: number | null;
  status: 'in_stock' | 'reserved' | 'sold' | 'returned' | 'defective';
  costUzs: string;
  costUsd: string;
  conditionNotes: string;
  receivedAt: string;
  imeis: PhoneImei[];
}

export interface Supplier {
  id: number;
  storeId: number;
  name: string;
  phone: string;
  address: string;
}

export interface Customer {
  id: number;
  storeId: number;
  name: string;
  phone: string;
  notes: string;
}

export interface Purchase {
  id: number;
  storeId: number;
  warehouseId: number;
  supplierId: number;
  invoiceNumber: string;
  originalAmount: string;
  originalCurrency: CurrencyCode;
  exchangeRate: string;
  totalAmountUzs: string;
  totalAmountUsd: string;
  status: string;
  notes: string;
  createdAt: string;
}

export interface SaleItem {
  id: number;
  saleId: number;
  variantId: number;
  quantity: number;
  unitPriceUzs: string;
  unitCostUzs: string;
  discountUzs: string;
  subtotalUzs: string;
  unitPriceUsd: string;
  unitCostUsd: string;
  subtotalUsd: string;
  phoneUnitIds: number[];
}

export interface Payment {
  id: number;
  saleId: number;
  customerId: number | null;
  amount: string;
  currency: CurrencyCode;
  amountUzs: string;
  amountUsd: string;
  exchangeRate: string;
  paymentMethod: 'cash' | 'card';
  paymentDirection: 'incoming' | 'refund';
  notes: string;
  createdAt: string;
}

export interface Sale {
  id: number;
  storeId: number;
  warehouseId: number;
  customerId: number | null;
  invoiceNumber: string;
  subtotalUzs: string;
  discountUzs: string;
  totalAmountUzs: string;
  paidAmountUzs: string;
  dueAmountUzs: string;
  totalAmountUsd: string;
  paidAmountUsd: string;
  dueAmountUsd: string;
  originalCurrency: string;
  exchangeRate: string;
  status: string;
  notes: string;
  createdAt: string;
  items: SaleItem[];
  payments: Payment[];
}

export interface Expense {
  id: number;
  storeId: number;
  title: string;
  category: string;
  originalAmount: string;
  originalCurrency: CurrencyCode;
  exchangeRate: string;
  amountUzs: string;
  amountUsd: string;
  expenseDate: string;
  createdAt: string;
}

export interface StockMovement {
  id: number;
  storeId: number;
  warehouseId: number;
  variantId: number;
  phoneUnitId: number | null;
  movementType: string;
  quantityDelta: number;
  referenceType: string;
  referenceId: number;
  notes: string;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  storeId: number;
  userId: number | null;
  action: string;
  entityType: string;
  entityId: number;
  summary: string;
  createdAt: string;
}

export interface StoreSnapshot {
  store: StoreInfo;
  exchangeRate: ExchangeRateInfo;
  warehouses: Warehouse[];
  categories: Category[];
  brands: Brand[];
  products: Product[];
  variants: ProductVariant[];
  phoneUnits: PhoneUnit[];
  suppliers: Supplier[];
  customers: Customer[];
  purchases: Purchase[];
  sales: Sale[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  auditLogs: AuditLog[];
  subscription: {
    planName: string;
    status: string;
    monthlyPriceUsd: string;
    endsAt: string;
  } | null;
  summary: {
    salesCount: number;
    totalRevenueUzs: string;
    totalRevenueUsd: string;
    grossProfitUzs: string;
    netProfitUzs: string;
    totalReceivablesUzs: string;
    totalReceivablesUsd: string;
    totalExpensesUzs: string;
    phonesInStock: number;
    lowStockCount: number;
    lowStockVariants: Array<{
      variantId: number;
      sku: string;
      productName: string;
      model: string;
      color: string;
      storage: string;
      quantity: number;
      minStock: number;
    }>;
  };
}

export interface TeamMember {
  membershipId: number;
  role: StoreRole;
  status: string;
  createdAt: string;
  user: {
    id: number;
    name: string;
    email: string;
    phone: string;
    telegramId: string | null;
    avatarUrl: string;
  };
}

// Consumer Marketplace (100% Uzbek eBay-style storefront, offers & P2P chat)
export type ConditionCategory = 'Ishlatilgan' | 'Qayta tiklangan' | 'Yangi' | 'Boshqa';
export type ConditionTier = 'A’lo' | 'Yaxshi' | 'Qoniqarli' | '';
export type SellerType = 'Do‘kon' | 'Shaxsiy sotuvchi';
export type DeviceType = 'Smartfon' | 'Planshet' | 'Noutbuk' | 'Aksessuar' | 'Boshqa';
export type UserMarketplaceRole = 'Xaridor' | 'Shaxsiy sotuvchi' | 'Do‘kon';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  login: string | null;
  name: string;
  role: UserMarketplaceRole;
  city: string;
  avatarUrl: string;
}

export type ModerationStatus =
  | 'Tekshiruvda'
  | 'Tasdiqlangan'
  | 'Bron qilingan'
  | 'Sotilgan'
  | 'Rad etilgan';
export type OfferStatus =
  | 'Kutilmoqda'
  | 'Qabul qilindi'
  | 'Rad etildi'
  | 'Qarshi taklif'
  | 'Taklif qaytarildi'
  | 'Muddati tugagan';

export interface MarketplaceListing {
  id: number;
  storeId: number | null;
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
  priceUzs: string;
  priceUsd: string;
  priceCurrency: CurrencyCode;
  installmentAvailable: boolean;
  acceptsOffers: boolean;
  imeiMasked: string;
  imeiFull?: string; // Private: only returned to owner/moderator
  isImeiRegistered: boolean;
  image: string;
  moderationStatus: ModerationStatus;
  moderationNote: string;
  agreedPriceUzs: string | null;
  agreedBuyerKey: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListingOffer {
  id: number;
  listingId: number;
  buyerKey: string;
  buyerName: string;
  offerAmountUzs: string;
  offerAmountUsd: string;
  originalCurrency: CurrencyCode;
  counterAmountUzs: string | null;
  status: OfferStatus;
  note: string;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListingMessage {
  id: number;
  threadId: number;
  senderRole: 'buyer' | 'seller' | 'system';
  senderName: string;
  body: string;
  messageType: 'text' | 'image' | 'voice';
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentSize: number | null;
  replyToId: number | null;
  replyPreview: string | null;
  isEncrypted: boolean;
  cipherText: string | null;
  isSuspicious?: boolean;
  warningNote?: string;
  offerId: number | null;
  createdAt: string;
}

export interface ListingThread {
  id: number;
  listingId: number;
  buyerKey: string;
  buyerName: string;
  sellerName: string;
  createdAt: string;
  updatedAt: string;
  listing?: MarketplaceListing;
  messages: ListingMessage[];
  offers: ListingOffer[];
}

export interface MarketplaceFilterState {
  search: string;
  condition: ConditionCategory | 'Barchasi';
  deviceType: DeviceType | 'Barchasi';
  sellerType: SellerType | 'Barchasi';
  minPriceUzs: string;
  maxPriceUzs: string;
  minBattery: string;
  onlyImeiRegistered: boolean;
  onlyInstallment: boolean;
  onlyAcceptsOffers: boolean;
  onlySaved?: boolean;
  includeUnapproved?: boolean;
  sortBy: 'newest' | 'price_asc' | 'price_desc' | 'offers_first';
}

