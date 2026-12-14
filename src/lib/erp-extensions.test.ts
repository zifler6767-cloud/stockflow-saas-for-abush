import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSalesCsv,
  computeFinancialAnalytics,
  computeStocktakeDelta,
  computeWarrantyExpiry,
  evaluateTradeInResale,
  filterCatalogVariants,
  getBranchPhoneInStockUnits,
  sortAccessoryCategories,
  sortPhoneCategories,
  validateBranchTransfer,
} from './erp-extensions';
import type { Brand, Category, PhoneUnit, Product, ProductVariant, Sale } from '../types/stockflow';

test('validateBranchTransfer blocks self-transfers and insufficient branch stock', () => {
  const same = validateBranchTransfer({
    fromBranchId: 1,
    toBranchId: 1,
    quantity: 2,
    availableFromQty: 10,
  });
  assert.equal(same.valid, false);

  const insufficient = validateBranchTransfer({
    fromBranchId: 1,
    toBranchId: 2,
    quantity: 5,
    availableFromQty: 3,
  });
  assert.equal(insufficient.valid, false);

  const ok = validateBranchTransfer({
    fromBranchId: 1,
    toBranchId: 2,
    quantity: 3,
    availableFromQty: 5,
  });
  assert.equal(ok.valid, true);
});

test('computeStocktakeDelta calculates positive and negative variance accurately', () => {
  assert.equal(computeStocktakeDelta(10, 8), -2);
  assert.equal(computeStocktakeDelta(10, 12), 2);
  assert.equal(computeStocktakeDelta(10, 10), 0);
  assert.throws(() => computeStocktakeDelta(10, -1), /manfiy/);
});

test('evaluateTradeInResale sums appraised value + refurbishment against target resale', () => {
  const profitable = evaluateTradeInResale(9000000, 200000, 10500000);
  assert.equal(profitable.totalCostBasisUzs, '9200000.00');
  assert.equal(profitable.projectedProfitUzs, '1300000.00');
  assert.equal(profitable.isBelowCost, false);

  const belowCost = evaluateTradeInResale(9500000, 300000, 9400000);
  assert.equal(belowCost.totalCostBasisUzs, '9800000.00');
  assert.equal(belowCost.projectedProfitUzs, '-400000.00');
  assert.equal(belowCost.isBelowCost, true);
});

test('computeWarrantyExpiry adds warranty months cleanly', () => {
  assert.equal(computeWarrantyExpiry('2026-01-15T10:00:00.000Z', 12), '2027-01-15');
  assert.equal(computeWarrantyExpiry('2026-01-15T10:00:00.000Z', 0), '');
});

test('computeFinancialAnalytics and buildSalesCsv compute COGS, branch breakdown, and top items', () => {
  const products: Product[] = [
    {
      id: 1,
      storeId: 1,
      categoryId: 1,
      brandId: 1,
      name: 'iPhone 16 Pro',
      productType: 'phone',
      description: '',
      image: '',
      isActive: true,
    },
    {
      id: 2,
      storeId: 1,
      categoryId: 2,
      brandId: 2,
      name: 'MagSafe Case',
      productType: 'accessory',
      description: '',
      image: '',
      isActive: true,
    },
  ];
  const variants: ProductVariant[] = [
    {
      id: 11,
      storeId: 1,
      productId: 1,
      sku: 'APL-16P',
      barcode: '',
      color: 'Black',
      model: 'iPhone 16 Pro',
      storage: '256 GB',
      costPriceUzs: '12000000.00',
      costPriceUsd: '950.00',
      sellingPriceUzs: '14000000.00',
      sellingPriceUsd: '1100.00',
      priceCurrency: 'USD',
      minStock: 1,
      isActive: true,
      stockQuantity: 3,
    },
    {
      id: 12,
      storeId: 1,
      productId: 2,
      sku: 'CASE-16P',
      barcode: '',
      color: 'Slate',
      model: 'iPhone 16 Pro',
      storage: '',
      costPriceUzs: '100000.00',
      costPriceUsd: '8.00',
      sellingPriceUzs: '250000.00',
      sellingPriceUsd: '20.00',
      priceCurrency: 'UZS',
      minStock: 5,
      isActive: true,
      stockQuantity: 10,
    },
  ];
  const sales: Sale[] = [
    {
      id: 100,
      storeId: 1,
      warehouseId: 1,
      customerId: 1,
      invoiceNumber: 'SF-100',
      subtotalUzs: '14500000.00',
      discountUzs: '0.00',
      totalAmountUzs: '14500000.00',
      paidAmountUzs: '14500000.00',
      dueAmountUzs: '0.00',
      totalAmountUsd: '1128.40',
      paidAmountUsd: '1128.40',
      dueAmountUsd: '0.00',
      originalCurrency: 'UZS',
      exchangeRate: '12850.00',
      status: 'completed',
      notes: '',
      createdAt: '2026-12-10T10:00:00.000Z',
      items: [
        {
          id: 1,
          saleId: 100,
          variantId: 11,
          quantity: 1,
          unitPriceUzs: '14000000.00',
          unitCostUzs: '12000000.00',
          discountUzs: '0.00',
          subtotalUzs: '14000000.00',
          unitPriceUsd: '1100.00',
          unitCostUsd: '950.00',
          subtotalUsd: '1100.00',
          phoneUnitIds: [1],
        },
        {
          id: 2,
          saleId: 100,
          variantId: 12,
          quantity: 2,
          unitPriceUzs: '250000.00',
          unitCostUzs: '100000.00',
          discountUzs: '0.00',
          subtotalUzs: '500000.00',
          unitPriceUsd: '20.00',
          unitCostUsd: '8.00',
          subtotalUsd: '40.00',
          phoneUnitIds: [],
        },
      ],
      payments: [],
    },
  ];
  const branches = [
    { id: 1, name: 'Markaziy filial', address: 'Malika', isMain: true },
    { id: 2, name: 'Chilonzor filiali', address: 'Chilonzor', isMain: false },
  ];

  const analytics = computeFinancialAnalytics({ sales, products, variants, branches });
  assert.equal(analytics.cogsUzs, 12200000);
  assert.equal(analytics.branchBreakdown[0].grossProfitUzs, 2300000);
  assert.equal(analytics.topItems[0].variantId, 11);
  assert.equal(analytics.topItems[1].unitsSold, 2);

  const csv = buildSalesCsv(sales, branches);
  assert.match(csv, /SF-100/);
  assert.match(csv, /Markaziy filial/);
  assert.match(csv, /12200000\.00/);
});

test('filterCatalogVariants strictly isolates categories and searches by brand, SKU, barcode, IMEI, and S/N', () => {
  const categories: Category[] = [
    { id: 1, storeId: 1, name: 'iPhone' },
    { id: 2, storeId: 1, name: 'Samsung' },
    { id: 3, storeId: 1, name: 'Chexollar' },
  ];
  const brands: Brand[] = [
    { id: 10, storeId: 1, name: 'Apple' },
    { id: 11, storeId: 1, name: 'Samsung' },
    { id: 12, storeId: 1, name: 'Spigen' },
  ];
  const products: Product[] = [
    {
      id: 100,
      storeId: 1,
      categoryId: 1,
      brandId: 10,
      name: 'iPhone 16 Pro',
      productType: 'phone',
      description: '',
      image: '',
      isActive: true,
    },
    {
      id: 101,
      storeId: 1,
      categoryId: 2,
      brandId: 11,
      name: 'Galaxy S25 Ultra',
      productType: 'phone',
      description: '',
      image: '',
      isActive: true,
    },
    {
      id: 102,
      storeId: 1,
      categoryId: 3,
      brandId: 12,
      name: 'MagSafe Silikon Chexol',
      productType: 'accessory',
      description: '',
      image: '',
      isActive: true,
    },
  ];
  const variants: ProductVariant[] = [
    {
      id: 201,
      storeId: 1,
      productId: 100,
      sku: 'APL-16P-256',
      barcode: '4780011223344',
      color: 'Desert Titanium',
      model: 'iPhone 16 Pro',
      storage: '256 GB',
      costPriceUzs: '12500000.00',
      costPriceUsd: '970.00',
      sellingPriceUzs: '14200000.00',
      sellingPriceUsd: '1105.00',
      priceCurrency: 'USD',
      minStock: 1,
      isActive: true,
      stockQuantity: 2,
    },
    {
      id: 202,
      storeId: 1,
      productId: 101,
      sku: 'SAM-S25U-512',
      barcode: '8806095112233',
      color: 'Titanium Gray',
      model: 'Galaxy S25 Ultra',
      storage: '512 GB',
      costPriceUzs: '13000000.00',
      costPriceUsd: '1010.00',
      sellingPriceUzs: '15000000.00',
      sellingPriceUsd: '1165.00',
      priceCurrency: 'USD',
      minStock: 1,
      isActive: true,
      stockQuantity: 1,
    },
    {
      id: 203,
      storeId: 1,
      productId: 102,
      sku: 'SPG-CASE-16P',
      barcode: '8809896778899',
      color: 'Black',
      model: 'iPhone 16 Pro',
      storage: '',
      costPriceUzs: '120000.00',
      costPriceUsd: '9.50',
      sellingPriceUzs: '280000.00',
      sellingPriceUsd: '21.80',
      priceCurrency: 'UZS',
      minStock: 5,
      isActive: true,
      stockQuantity: 12,
    },
  ];
  const phoneUnits: PhoneUnit[] = [
    {
      id: 301,
      storeId: 1,
      warehouseId: 1,
      variantId: 201,
      purchaseItemId: null,
      status: 'in_stock',
      costUzs: '12500000.00',
      costUsd: '970.00',
      conditionNotes: 'Yangi',
      receivedAt: '2026-12-01T10:00:00.000Z',
      imeis: [
        { id: 1, imei: '358881112223334', slotLabel: 'IMEI1' },
        { id: 2, imei: '358881112223335', slotLabel: 'IMEI2' },
      ],
    },
    {
      id: 302,
      storeId: 1,
      warehouseId: 2,
      variantId: 202,
      purchaseItemId: null,
      status: 'in_stock',
      costUzs: '13000000.00',
      costUsd: '1010.00',
      conditionNotes: 'Yangi',
      receivedAt: '2026-12-01T10:00:00.000Z',
      imeis: [{ id: 3, imei: '359994445556667', slotLabel: 'IMEI1' }],
    },
  ];

  // Strict category separation: selecting iPhone never includes Chexollar even though both mention iPhone 16 Pro
  const iphoneOnly = filterCatalogVariants({
    variants,
    products,
    categories,
    brands,
    phoneUnits,
    selectedCategoryId: 1,
  });
  assert.deepEqual(
    iphoneOnly.map((v) => v.id),
    [201],
  );

  const casesOnly = filterCatalogVariants({
    variants,
    products,
    categories,
    brands,
    phoneUnits,
    selectedCategoryId: 3,
  });
  assert.deepEqual(
    casesOnly.map((v) => v.id),
    [203],
  );

  // Search by brand, barcode, IMEI2, and fallback S/N
  assert.deepEqual(
    filterCatalogVariants({ variants, products, categories, brands, phoneUnits, searchQuery: 'Spigen' }).map((v) => v.id),
    [203],
  );
  assert.deepEqual(
    filterCatalogVariants({ variants, products, categories, brands, phoneUnits, searchQuery: '8806095112233' }).map((v) => v.id),
    [202],
  );
  assert.deepEqual(
    filterCatalogVariants({ variants, products, categories, brands, phoneUnits, searchQuery: '358881112223335' }).map((v) => v.id),
    [201],
  );
  assert.deepEqual(
    filterCatalogVariants({ variants, products, categories, brands, phoneUnits, searchQuery: 'SN-556667' }).map((v) => v.id),
    [202],
  );

  // Branch-level phone unit counting
  const branches = [
    { id: 1, name: 'Markaziy ombor (Malika)', address: 'Malika', isMain: true },
    { id: 2, name: 'Chilonzor filiali', address: 'Chilonzor', isMain: false },
  ];
  assert.equal(getBranchPhoneInStockUnits(phoneUnits, branches, 1, 201).length, 1);
  assert.equal(getBranchPhoneInStockUnits(phoneUnits, branches, 2, 201).length, 0);
  assert.equal(getBranchPhoneInStockUnits(phoneUnits, branches, 2, 202).length, 1);
});
