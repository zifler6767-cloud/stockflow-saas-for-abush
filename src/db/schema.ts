import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Multi-tenant Stores & Users
export const stores = pgTable('stores', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  phone: text('phone').default(''),
  address: text('address').default(''),
  baseCurrency: text('base_currency').notNull().default('UZS'),
  timezone: text('timezone').notNull().default('Asia/Tashkent'),
  telegramChatId: text('telegram_chat_id').default(''),
  telegramNotifications: boolean('telegram_notifications').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    login: text('login').unique(),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('Xaridor'), // Xaridor | Shaxsiy sotuvchi | Do‘kon
    city: text('city').notNull().default('Toshkent'),
    name: text('name').notNull().default(''),
    telegramId: text('telegram_id'),
    phone: text('phone').default(''),
    avatarUrl: text('avatar_url').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_uniq').on(table.email)],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('auth_sessions_user_idx').on(table.userId, table.expiresAt)],
);

export const storeUsers = pgTable(
  'store_users',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('owner'), // owner | admin | manager | cashier | warehouse
    status: text('status').notNull().default('active'), // active | invited | disabled
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('store_users_store_user_uniq').on(table.storeId, table.userId),
    index('store_users_store_idx').on(table.storeId),
  ],
);

// 2. Catalog (Categories, Brands, Products, Variants)
export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    parentId: integer('parent_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('categories_store_idx').on(table.storeId)],
);

export const brands = pgTable(
  'brands',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('brands_store_idx').on(table.storeId)],
);

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => categories.id)
      .notNull(),
    brandId: integer('brand_id')
      .references(() => brands.id)
      .notNull(),
    name: text('name').notNull(),
    productType: text('product_type').notNull().default('accessory'), // phone | accessory
    description: text('description').default(''),
    image: text('image').default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('products_store_created_idx').on(table.storeId, table.createdAt)],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    sku: text('sku').notNull(),
    barcode: text('barcode').default(''),
    color: text('color').default(''),
    model: text('model').default(''),
    storage: text('storage').default(''),
    costPriceUzs: numeric('cost_price_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    costPriceUsd: numeric('cost_price_usd', { precision: 18, scale: 2 }).notNull().default('0.00'),
    sellingPriceUzs: numeric('selling_price_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    sellingPriceUsd: numeric('selling_price_usd', { precision: 18, scale: 2 }).notNull().default('0.00'),
    priceCurrency: text('price_currency').notNull().default('UZS'), // UZS | USD
    minStock: integer('min_stock').notNull().default(3),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('variants_store_sku_uniq').on(table.storeId, table.sku),
    index('variants_store_product_idx').on(table.storeId, table.productId),
  ],
);

// 3. Warehouses & Stock
export const warehouses = pgTable(
  'warehouses',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    address: text('address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('warehouses_store_idx').on(table.storeId)],
);

export const stockBalances = pgTable(
  'stock_balances',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    warehouseId: integer('warehouse_id')
      .references(() => warehouses.id, { onDelete: 'cascade' })
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: integer('quantity').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('stock_balances_uniq').on(table.storeId, table.warehouseId, table.variantId),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    warehouseId: integer('warehouse_id')
      .references(() => warehouses.id, { onDelete: 'cascade' })
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id, { onDelete: 'cascade' })
      .notNull(),
    phoneUnitId: integer('phone_unit_id'),
    movementType: text('movement_type').notNull(), // purchase_in | sale_out | return_in | adjustment
    quantityDelta: integer('quantity_delta').notNull(),
    referenceType: text('reference_type').notNull(),
    referenceId: integer('reference_id').notNull(),
    notes: text('notes').default(''),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('stock_movements_store_created_idx').on(table.storeId, table.createdAt)],
);

// 4. Suppliers & Purchases
export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').default(''),
    address: text('address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_store_idx').on(table.storeId)],
);

export const purchases = pgTable(
  'purchases',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    warehouseId: integer('warehouse_id')
      .references(() => warehouses.id)
      .notNull(),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id)
      .notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    originalAmount: numeric('original_amount', { precision: 18, scale: 2 }).notNull(),
    originalCurrency: text('original_currency').notNull().default('USD'),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 2 }).notNull(),
    totalAmountUzs: numeric('total_amount_uzs', { precision: 18, scale: 2 }).notNull(),
    totalAmountUsd: numeric('total_amount_usd', { precision: 18, scale: 2 }).notNull(),
    status: text('status').notNull().default('received'), // draft | received | cancelled
    notes: text('notes').default(''),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('purchases_store_created_idx').on(table.storeId, table.createdAt)],
);

export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    purchaseId: integer('purchase_id')
      .references(() => purchases.id, { onDelete: 'cascade' })
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id)
      .notNull(),
    quantity: integer('quantity').notNull(),
    originalUnitCost: numeric('original_unit_cost', { precision: 18, scale: 2 }).notNull(),
    originalCurrency: text('original_currency').notNull().default('USD'),
    unitCostUzs: numeric('unit_cost_uzs', { precision: 18, scale: 2 }).notNull(),
    unitCostUsd: numeric('unit_cost_usd', { precision: 18, scale: 2 }).notNull(),
    subtotalUzs: numeric('subtotal_uzs', { precision: 18, scale: 2 }).notNull(),
    subtotalUsd: numeric('subtotal_usd', { precision: 18, scale: 2 }).notNull(),
  },
  (table) => [index('purchase_items_purchase_idx').on(table.purchaseId)],
);

// 5. Smartphone Units & IMEI Registry
export const phoneUnits = pgTable(
  'phone_units',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    warehouseId: integer('warehouse_id')
      .references(() => warehouses.id)
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id)
      .notNull(),
    purchaseItemId: integer('purchase_item_id').references(() => purchaseItems.id),
    status: text('status').notNull().default('in_stock'), // in_stock | reserved | sold | returned | defective
    costUzs: numeric('cost_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    costUsd: numeric('cost_usd', { precision: 18, scale: 2 }).notNull().default('0.00'),
    conditionNotes: text('condition_notes').default('Yangi · Qutida'),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
  },
  (table) => [index('phone_units_store_status_idx').on(table.storeId, table.status)],
);

export const phoneImeis = pgTable(
  'phone_imeis',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    phoneUnitId: integer('phone_unit_id')
      .references(() => phoneUnits.id, { onDelete: 'cascade' })
      .notNull(),
    imei: text('imei').notNull().unique(), // Global unique IMEI across platform
    slotLabel: text('slot_label').notNull().default('IMEI1'), // IMEI1 | IMEI2
  },
  (table) => [index('phone_imeis_unit_idx').on(table.phoneUnitId)],
);

// 6. Customers, Sales, Payments & Returns
export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('customers_store_idx').on(table.storeId)],
);

export const sales = pgTable(
  'sales',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    warehouseId: integer('warehouse_id')
      .references(() => warehouses.id)
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id),
    invoiceNumber: text('invoice_number').notNull(),
    subtotalUzs: numeric('subtotal_uzs', { precision: 18, scale: 2 }).notNull(),
    discountUzs: numeric('discount_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    totalAmountUzs: numeric('total_amount_uzs', { precision: 18, scale: 2 }).notNull(),
    paidAmountUzs: numeric('paid_amount_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    dueAmountUzs: numeric('due_amount_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    totalAmountUsd: numeric('total_amount_usd', { precision: 18, scale: 2 }).notNull(),
    paidAmountUsd: numeric('paid_amount_usd', { precision: 18, scale: 2 }).notNull().default('0.00'),
    dueAmountUsd: numeric('due_amount_usd', { precision: 18, scale: 2 }).notNull().default('0.00'),
    originalCurrency: text('original_currency').notNull().default('UZS'),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 2 }).notNull(),
    status: text('status').notNull().default('completed'), // completed | partially_returned | returned | cancelled
    notes: text('notes').default(''),
    soldBy: integer('sold_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sales_store_created_idx').on(table.storeId, table.createdAt)],
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id)
      .notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceUzs: numeric('unit_price_uzs', { precision: 18, scale: 2 }).notNull(),
    unitCostUzs: numeric('unit_cost_uzs', { precision: 18, scale: 2 }).notNull(),
    discountUzs: numeric('discount_uzs', { precision: 18, scale: 2 }).notNull().default('0.00'),
    subtotalUzs: numeric('subtotal_uzs', { precision: 18, scale: 2 }).notNull(),
    unitPriceUsd: numeric('unit_price_usd', { precision: 18, scale: 2 }).notNull(),
    unitCostUsd: numeric('unit_cost_usd', { precision: 18, scale: 2 }).notNull(),
    subtotalUsd: numeric('subtotal_usd', { precision: 18, scale: 2 }).notNull(),
  },
  (table) => [index('sale_items_sale_idx').on(table.saleId)],
);

export const saleItemUnits = pgTable(
  'sale_item_units',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    saleItemId: integer('sale_item_id')
      .references(() => saleItems.id, { onDelete: 'cascade' })
      .notNull(),
    phoneUnitId: integer('phone_unit_id')
      .references(() => phoneUnits.id)
      .notNull(),
  },
  (table) => [index('sale_item_units_item_idx').on(table.saleItemId)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id),
    amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('UZS'),
    amountUzs: numeric('amount_uzs', { precision: 18, scale: 2 }).notNull(),
    amountUsd: numeric('amount_usd', { precision: 18, scale: 2 }).notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull(), // cash | card
    paymentDirection: text('payment_direction').notNull().default('incoming'), // incoming | refund
    notes: text('notes').default(''),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('payments_store_sale_idx').on(table.storeId, table.saleId)],
);

export const returns = pgTable(
  'returns',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id)
      .notNull(),
    reason: text('reason').notNull(),
    totalRefundUzs: numeric('total_refund_uzs', { precision: 18, scale: 2 }).notNull(),
    totalRefundUsd: numeric('total_refund_usd', { precision: 18, scale: 2 }).notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 2 }).notNull(),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('returns_store_idx').on(table.storeId)],
);

export const returnItems = pgTable(
  'return_items',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    returnId: integer('return_id')
      .references(() => returns.id, { onDelete: 'cascade' })
      .notNull(),
    saleItemId: integer('sale_item_id')
      .references(() => saleItems.id)
      .notNull(),
    variantId: integer('variant_id')
      .references(() => productVariants.id)
      .notNull(),
    phoneUnitId: integer('phone_unit_id').references(() => phoneUnits.id),
    quantity: integer('quantity').notNull(),
    refundAmountUzs: numeric('refund_amount_uzs', { precision: 18, scale: 2 }).notNull(),
  },
  (table) => [index('return_items_return_idx').on(table.returnId)],
);

// 7. Expenses, Exchange Rates, Audit Logs, SaaS Subscriptions
export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    originalAmount: numeric('original_amount', { precision: 18, scale: 2 }).notNull(),
    originalCurrency: text('original_currency').notNull().default('UZS'),
    exchangeRate: numeric('exchange_rate', { precision: 18, scale: 2 }).notNull(),
    amountUzs: numeric('amount_uzs', { precision: 18, scale: 2 }).notNull(),
    amountUsd: numeric('amount_usd', { precision: 18, scale: 2 }).notNull(),
    expenseDate: text('expense_date').notNull(),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('expenses_store_idx').on(table.storeId)],
);

export const exchangeRates = pgTable('exchange_rates', {
  id: serial('id').primaryKey(),
  baseCurrency: text('base_currency').notNull().default('USD'),
  quoteCurrency: text('quote_currency').notNull().default('UZS'),
  rate: numeric('rate', { precision: 18, scale: 2 }).notNull(),
  source: text('source').notNull().default('CBU'), // CBU | Manual
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: integer('entity_id').notNull(),
    summary: text('summary').notNull().default(''),
    oldValues: jsonb('old_values'),
    newValues: jsonb('new_values'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_store_created_idx').on(table.storeId, table.createdAt)],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => stores.id, { onDelete: 'cascade' })
      .notNull(),
    planName: text('plan_name').notNull().default('Pro'), // Starter | Pro | Enterprise
    status: text('status').notNull().default('active'), // active | trial
    monthlyPriceUsd: numeric('monthly_price_usd', { precision: 18, scale: 2 }).notNull().default('29.00'),
    startsAt: timestamp('starts_at').defaultNow().notNull(),
    endsAt: timestamp('ends_at').notNull(),
  },
  (table) => [index('subscriptions_store_idx').on(table.storeId)],
);

// Relations
export const storeRelations = relations(stores, ({ many }) => ({
  members: many(storeUsers),
  products: many(products),
  warehouses: many(warehouses),
  sales: many(sales),
}));

export const productRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  brand: one(brands, { fields: [products.brandId], references: [brands.id] }),
  variants: many(productVariants),
}));

export const variantRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
  phoneUnits: many(phoneUnits),
  balances: many(stockBalances),
}));

export const phoneUnitRelations = relations(phoneUnits, ({ one, many }) => ({
  variant: one(productVariants, { fields: [phoneUnits.variantId], references: [productVariants.id] }),
  imeis: many(phoneImeis),
}));

export const phoneImeiRelations = relations(phoneImeis, ({ one }) => ({
  unit: one(phoneUnits, { fields: [phoneImeis.phoneUnitId], references: [phoneUnits.id] }),
}));

// 8. Consumer Marketplace (eBay-style Storefront, P2P Chat, Offers & Moderation)
export const marketplaceListings = pgTable(
  'marketplace_listings',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id').references(() => stores.id, { onDelete: 'set null' }),
    sellerUserId: integer('seller_user_id').references(() => users.id, { onDelete: 'set null' }),
    sellerUid: text('seller_uid').notNull().default('demo-cosmotech'),
    sellerType: text('seller_type').notNull().default('Do‘kon'), // Do‘kon | Shaxsiy sotuvchi
    sellerName: text('seller_name').notNull(),
    sellerCity: text('seller_city').notNull().default('Toshkent'),
    sellerRating: numeric('seller_rating', { precision: 3, scale: 1 }).notNull().default('4.9'),
    title: text('title').notNull(),
    deviceType: text('device_type').notNull().default('Smartfon'), // Smartfon | Planshet | Noutbuk | Aksessuar | Boshqa
    brand: text('brand').notNull().default('Apple'),
    model: text('model').notNull(),
    storage: text('storage').notNull().default(''),
    color: text('color').notNull().default(''),
    conditionCategory: text('condition_category').notNull().default('Ishlatilgan'), // Ishlatilgan | Qayta tiklangan | Yangi | Boshqa
    conditionTier: text('condition_tier').notNull().default('A’lo'), // A’lo | Yaxshi | Qoniqarli | ''
    batteryHealth: integer('battery_health'),
    defectNotes: text('defect_notes').notNull().default(''),
    priceUzs: numeric('price_uzs', { precision: 18, scale: 2 }).notNull(),
    priceUsd: numeric('price_usd', { precision: 18, scale: 2 }).notNull(),
    priceCurrency: text('price_currency').notNull().default('UZS'),
    installmentAvailable: boolean('installment_available').notNull().default(false),
    acceptsOffers: boolean('accepts_offers').notNull().default(true),
    imeiFull: text('imei_full').notNull().default(''), // Private: never returned on public views
    imeiMasked: text('imei_masked').notNull().default(''), // Public: e.g. 3568****9012
    isImeiRegistered: boolean('is_imei_registered').notNull().default(true),
    image: text('image').notNull().default(''),
    moderationStatus: text('moderation_status').notNull().default('Tasdiqlangan'), // Tekshiruvda | Tasdiqlangan | Sotilgan | Rad etilgan
    moderationNote: text('moderation_note').notNull().default(''),
    agreedPriceUzs: numeric('agreed_price_uzs', { precision: 18, scale: 2 }),
    agreedBuyerKey: text('agreed_buyer_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('mp_listings_status_idx').on(table.moderationStatus, table.createdAt),
    index('mp_listings_cond_idx').on(table.conditionCategory, table.deviceType),
  ],
);

export const listingOffers = pgTable(
  'listing_offers',
  {
    id: serial('id').primaryKey(),
    listingId: integer('listing_id')
      .references(() => marketplaceListings.id, { onDelete: 'cascade' })
      .notNull(),
    buyerKey: text('buyer_key').notNull(),
    buyerName: text('buyer_name').notNull(),
    offerAmountUzs: numeric('offer_amount_uzs', { precision: 18, scale: 2 }).notNull(),
    offerAmountUsd: numeric('offer_amount_usd', { precision: 18, scale: 2 }).notNull(),
    originalCurrency: text('original_currency').notNull().default('UZS'),
    counterAmountUzs: numeric('counter_amount_uzs', { precision: 18, scale: 2 }),
    status: text('status').notNull().default('Kutilmoqda'), // Kutilmoqda | Qabul qilindi | Rad etildi | Qarshi taklif | Taklif qaytarildi | Muddati tugagan
    note: text('note').notNull().default(''),
    expiresAt: timestamp('expires_at').notNull(),
    respondedAt: timestamp('responded_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('mp_offers_listing_buyer_idx').on(table.listingId, table.buyerKey, table.status)],
);

export const listingThreads = pgTable(
  'listing_threads',
  {
    id: serial('id').primaryKey(),
    listingId: integer('listing_id')
      .references(() => marketplaceListings.id, { onDelete: 'cascade' })
      .notNull(),
    buyerKey: text('buyer_key').notNull(),
    buyerName: text('buyer_name').notNull(),
    sellerName: text('seller_name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('mp_threads_listing_buyer_uniq').on(table.listingId, table.buyerKey)],
);

export const listingMessages = pgTable(
  'listing_messages',
  {
    id: serial('id').primaryKey(),
    threadId: integer('thread_id')
      .references(() => listingThreads.id, { onDelete: 'cascade' })
      .notNull(),
    senderRole: text('sender_role').notNull(), // buyer | seller | system
    senderName: text('sender_name').notNull(),
    body: text('body').notNull(),
    messageType: text('message_type').notNull().default('text'), // text | image | voice
    attachmentUrl: text('attachment_url'),
    attachmentName: text('attachment_name'),
    attachmentSize: integer('attachment_size'),
    replyToId: integer('reply_to_id'),
    replyPreview: text('reply_preview'),
    isEncrypted: boolean('is_encrypted').notNull().default(true),
    cipherText: text('cipher_text'),
    isSuspicious: boolean('is_suspicious').notNull().default(false),
    warningNote: text('warning_note').notNull().default(''),
    offerId: integer('offer_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('mp_messages_thread_idx').on(table.threadId, table.createdAt)],
);

export const marketplaceReports = pgTable(
  'marketplace_reports',
  {
    id: serial('id').primaryKey(),
    listingId: integer('listing_id')
      .references(() => marketplaceListings.id, { onDelete: 'cascade' })
      .notNull(),
    threadId: integer('thread_id').references(() => listingThreads.id, { onDelete: 'set null' }),
    reporterKey: text('reporter_key').notNull(),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('mp_reports_listing_idx').on(table.listingId, table.createdAt)],
);


