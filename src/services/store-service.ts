import Decimal from 'decimal.js';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  brands,
  categories,
  customers,
  expenses,
  payments,
  phoneImeis,
  phoneUnits,
  products,
  productVariants,
  purchaseItems,
  purchases,
  returnItems,
  returns,
  saleItems,
  saleItemUnits,
  sales,
  stockBalances,
  stockMovements,
  stores,
  storeUsers,
  subscriptions,
  suppliers,
  users,
  warehouses,
} from '../db/schema.ts';
import { convertCurrency, roundUsd, roundUzs, type CurrencyCode } from '../lib/currency.ts';
import {
  calculateSaleTotals,
  canPerformAction,
  checkDuplicateImeis,
  validateImeiFormat,
  type Permission,
  type StoreRole,
} from '../lib/stock-logic.ts';
import { getLatestExchangeRate } from './fx.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireStoreAccess(
  userId: number,
  storeId: number,
  permission?: Permission,
) {
  const rows = await db
    .select({
      store: stores,
      membership: storeUsers,
    })
    .from(storeUsers)
    .innerJoin(stores, eq(storeUsers.storeId, stores.id))
    .where(and(eq(storeUsers.userId, userId), eq(storeUsers.storeId, storeId)))
    .limit(1);

  if (rows.length === 0) {
    throw new HttpError(403, "Sizda ushbu do'konga kirish huquqi yo'q.");
  }

  const { store, membership } = rows[0];
  if (membership.status !== 'active') {
    throw new HttpError(403, "Sizning do'kondagi hisobingiz faol emas.");
  }

  const role = membership.role as StoreRole;
  if (permission && !canPerformAction(role, permission)) {
    throw new HttpError(403, `Ushbu amal uchun "${role}" rolida ruxsat yetarli emas.`);
  }

  return { store, membership, role };
}

export async function getStoreSnapshot(storeId: number) {
  const [store] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) throw new HttpError(404, "Do'kon topilmadi.");

  const [rateInfo, whRows, catRows, brandRows, prodRows, varRows, balRows, unitRows, imeiRows, supRows, custRows, purchRows, saleRows, saleItemRows, paymentRows, expRows, movRows, auditRows, subRows] =
    await Promise.all([
      getLatestExchangeRate(),
      db.select().from(warehouses).where(eq(warehouses.storeId, storeId)),
      db.select().from(categories).where(eq(categories.storeId, storeId)),
      db.select().from(brands).where(eq(brands.storeId, storeId)),
      db.select().from(products).where(eq(products.storeId, storeId)).orderBy(desc(products.id)),
      db.select().from(productVariants).where(eq(productVariants.storeId, storeId)).orderBy(productVariants.id),
      db.select().from(stockBalances).where(eq(stockBalances.storeId, storeId)),
      db.select().from(phoneUnits).where(eq(phoneUnits.storeId, storeId)).orderBy(desc(phoneUnits.id)),
      db.select().from(phoneImeis).where(eq(phoneImeis.storeId, storeId)),
      db.select().from(suppliers).where(eq(suppliers.storeId, storeId)).orderBy(suppliers.id),
      db.select().from(customers).where(eq(customers.storeId, storeId)).orderBy(customers.id),
      db.select().from(purchases).where(eq(purchases.storeId, storeId)).orderBy(desc(purchases.createdAt)).limit(50),
      db.select().from(sales).where(eq(sales.storeId, storeId)).orderBy(desc(sales.createdAt)).limit(100),
      db.select().from(saleItems).where(eq(saleItems.storeId, storeId)),
      db.select().from(payments).where(eq(payments.storeId, storeId)).orderBy(desc(payments.createdAt)),
      db.select().from(expenses).where(eq(expenses.storeId, storeId)).orderBy(desc(expenses.createdAt)),
      db.select().from(stockMovements).where(eq(stockMovements.storeId, storeId)).orderBy(desc(stockMovements.createdAt)).limit(80),
      db.select().from(auditLogs).where(eq(auditLogs.storeId, storeId)).orderBy(desc(auditLogs.createdAt)).limit(60),
      db.select().from(subscriptions).where(eq(subscriptions.storeId, storeId)).limit(1),
    ]);

  const saleItemUnitRows = await db.select().from(saleItemUnits).where(eq(saleItemUnits.storeId, storeId));

  // Aggregate KPIs accurately using Decimal
  let totalRevenueUzs = new Decimal(0);
  let totalRevenueUsd = new Decimal(0);
  let totalReceivablesUzs = new Decimal(0);
  let totalReceivablesUsd = new Decimal(0);
  let totalCostUzs = new Decimal(0);
  let totalExpensesUzs = new Decimal(0);

  const activeSaleIds = new Set<number>();
  for (const s of saleRows) {
    if (s.status !== 'cancelled') {
      activeSaleIds.add(s.id);
      totalRevenueUzs = totalRevenueUzs.plus(s.totalAmountUzs);
      totalRevenueUsd = totalRevenueUsd.plus(s.totalAmountUsd);
      totalReceivablesUzs = totalReceivablesUzs.plus(s.dueAmountUzs);
      totalReceivablesUsd = totalReceivablesUsd.plus(s.dueAmountUsd);
    }
  }

  for (const si of saleItemRows) {
    if (activeSaleIds.has(si.saleId)) {
      totalCostUzs = totalCostUzs.plus(new Decimal(si.unitCostUzs).mul(si.quantity));
    }
  }

  for (const ex of expRows) {
    totalExpensesUzs = totalExpensesUzs.plus(ex.amountUzs);
  }

  const grossProfitUzs = roundUzs(totalRevenueUzs.minus(totalCostUzs));
  const netProfitUzs = roundUzs(grossProfitUzs.minus(totalExpensesUzs));

  const balByVariant = new Map<number, number>();
  for (const b of balRows) {
    balByVariant.set(b.variantId, (balByVariant.get(b.variantId) ?? 0) + b.quantity);
  }

  const imeisByUnit = new Map<number, Array<{ id: number; imei: string; slotLabel: string }>>();
  for (const im of imeiRows) {
    const arr = imeisByUnit.get(im.phoneUnitId) ?? [];
    arr.push({ id: im.id, imei: im.imei, slotLabel: im.slotLabel });
    imeisByUnit.set(im.phoneUnitId, arr);
  }

  const lowStockVariants = varRows
    .map((v) => {
      const qty = balByVariant.get(v.id) ?? 0;
      const prod = prodRows.find((p) => p.id === v.productId);
      return {
        variantId: v.id,
        sku: v.sku,
        productName: prod?.name ?? '',
        model: v.model,
        color: v.color,
        storage: v.storage,
        quantity: qty,
        minStock: v.minStock,
      };
    })
    .filter((v) => v.quantity <= v.minStock);

  const phonesInStock = unitRows.filter((u) => u.status === 'in_stock').length;

  return {
    store,
    exchangeRate: rateInfo,
    warehouses: whRows,
    categories: catRows,
    brands: brandRows,
    products: prodRows,
    variants: varRows.map((v) => ({
      ...v,
      stockQuantity: balByVariant.get(v.id) ?? 0,
    })),
    phoneUnits: unitRows.map((u) => ({
      ...u,
      imeis: imeisByUnit.get(u.id) ?? [],
    })),
    suppliers: supRows,
    customers: custRows,
    purchases: purchRows,
    sales: saleRows.map((s) => ({
      ...s,
      items: saleItemRows
        .filter((si) => si.saleId === s.id)
        .map((si) => ({
          ...si,
          phoneUnitIds: saleItemUnitRows
            .filter((siu) => siu.saleItemId === si.id)
            .map((siu) => siu.phoneUnitId),
        })),
      payments: paymentRows.filter((p) => p.saleId === s.id),
    })),
    expenses: expRows,
    stockMovements: movRows,
    auditLogs: auditRows,
    subscription: subRows[0] ?? null,
    summary: {
      salesCount: activeSaleIds.size,
      totalRevenueUzs: roundUzs(totalRevenueUzs).toFixed(2),
      totalRevenueUsd: roundUsd(totalRevenueUsd).toFixed(2),
      grossProfitUzs: grossProfitUzs.toFixed(2),
      netProfitUzs: netProfitUzs.toFixed(2),
      totalReceivablesUzs: roundUzs(totalReceivablesUzs).toFixed(2),
      totalReceivablesUsd: roundUsd(totalReceivablesUsd).toFixed(2),
      totalExpensesUzs: roundUzs(totalExpensesUzs).toFixed(2),
      phonesInStock,
      lowStockCount: lowStockVariants.length,
      lowStockVariants,
    },
  };
}

export async function createProductWithVariant(
  storeId: number,
  userId: number,
  body: {
    name: string;
    categoryId: number;
    brandId: number;
    productType: 'phone' | 'accessory';
    description?: string;
    sku: string;
    barcode?: string;
    color?: string;
    model?: string;
    storage?: string;
    costPrice: number | string;
    sellingPrice: number | string;
    priceCurrency: CurrencyCode;
    minStock?: number;
  },
) {
  if (!body.name?.trim() || !body.sku?.trim()) {
    throw new HttpError(400, 'Mahsulot nomi va SKU majburiy.');
  }

  const rateInfo = await getLatestExchangeRate();
  const costConv = convertCurrency(body.costPrice || 0, body.priceCurrency, rateInfo.rate);
  const sellConv = convertCurrency(body.sellingPrice || 0, body.priceCurrency, rateInfo.rate);

  return db.transaction(async (tx) => {
    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.storeId, storeId)).limit(1);
    if (!wh) throw new HttpError(400, 'Ombor topilmadi.');

    const [cat] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.id, body.categoryId), eq(categories.storeId, storeId)))
      .limit(1);
    if (!cat) throw new HttpError(400, 'Kategoriya topilmadi.');

    const [brand] = await tx
      .select()
      .from(brands)
      .where(and(eq(brands.id, body.brandId), eq(brands.storeId, storeId)))
      .limit(1);
    if (!brand) throw new HttpError(400, 'Brend topilmadi.');

    const [prod] = await tx
      .insert(products)
      .values({
        storeId,
        categoryId: cat.id,
        brandId: brand.id,
        name: body.name.trim(),
        productType: body.productType,
        description: body.description?.trim() ?? '',
      })
      .returning();

    const [variant] = await tx
      .insert(productVariants)
      .values({
        storeId,
        productId: prod.id,
        sku: body.sku.trim().toUpperCase(),
        barcode: body.barcode?.trim() ?? '',
        color: body.color?.trim() ?? '',
        model: body.model?.trim() || body.name.trim(),
        storage: body.storage?.trim() ?? '',
        costPriceUzs: costConv.amountUzs,
        costPriceUsd: costConv.amountUsd,
        sellingPriceUzs: sellConv.amountUzs,
        sellingPriceUsd: sellConv.amountUsd,
        priceCurrency: body.priceCurrency,
        minStock: Math.max(0, Number(body.minStock ?? 3)),
      })
      .returning();

    await tx.insert(stockBalances).values({
      storeId,
      warehouseId: wh.id,
      variantId: variant.id,
      quantity: 0,
    });

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'product.created',
      entityType: 'product',
      entityId: prod.id,
      summary: `Yangi mahsulot qo'shildi: ${prod.name} (${variant.sku})`,
      newValues: { name: prod.name, sku: variant.sku, currency: body.priceCurrency },
    });

    return { product: prod, variant };
  });
}

export async function createPurchaseAndReceive(
  storeId: number,
  userId: number,
  body: {
    supplierId: number;
    warehouseId?: number;
    invoiceNumber?: string;
    currency: CurrencyCode;
    notes?: string;
    items: Array<{
      variantId: number;
      quantity: number;
      unitCost: number | string;
      imeis?: Array<{ imei1: string; imei2?: string; conditionNotes?: string }>;
    }>;
  },
) {
  if (!body.items || body.items.length === 0) {
    throw new HttpError(400, "Xarid uchun kamida bitta mahsulot qo'shing.");
  }

  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const whQuery = body.warehouseId
      ? and(eq(warehouses.id, body.warehouseId), eq(warehouses.storeId, storeId))
      : eq(warehouses.storeId, storeId);
    const [wh] = await tx.select().from(warehouses).where(whQuery).limit(1);
    if (!wh) throw new HttpError(400, 'Ombor topilmadi.');

    const [sup] = await tx
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.id, body.supplierId), eq(suppliers.storeId, storeId)))
      .limit(1);
    if (!sup) throw new HttpError(400, 'Yetkazib beruvchi topilmadi.');

    let totalOrigDec = new Decimal(0);
    const allIncomingImeis: string[] = [];

    const preparedItems: Array<{
      variant: typeof productVariants.$inferSelect;
      product: typeof products.$inferSelect;
      quantity: number;
      unitCostConv: ReturnType<typeof convertCurrency>;
      subtotalOrig: Decimal;
      imeis: Array<{ imei1: string; imei2?: string; conditionNotes?: string }>;
    }> = [];

    for (const item of body.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new HttpError(400, "Xarid miqdori musbat butun son bo'lishi kerak.");
      }

      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(and(eq(productVariants.id, item.variantId), eq(productVariants.storeId, storeId)))
        .limit(1);
      if (!variant) throw new HttpError(404, 'Mahsulot varianti topilmadi.');

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, variant.productId))
        .limit(1);
      if (!prod) throw new HttpError(404, 'Mahsulot topilmadi.');

      const unitCostConv = convertCurrency(item.unitCost, body.currency, rateInfo.rate);
      const subtotalOrig = new Decimal(unitCostConv.originalAmount).mul(item.quantity);
      totalOrigDec = totalOrigDec.plus(subtotalOrig);

      const itemImeis = item.imeis ?? [];
      if (prod.productType === 'phone') {
        if (itemImeis.length !== item.quantity) {
          throw new HttpError(
            400,
            `"${prod.name}" uchun ${item.quantity} ta IMEI yozuvi kiritilishi shart.`,
          );
        }
        for (const u of itemImeis) {
          if (!validateImeiFormat(u.imei1)) {
            throw new HttpError(400, `Yaroqsiz IMEI1 formati: "${u.imei1}". 15 ta raqam bo'lishi shart.`);
          }
          allIncomingImeis.push(u.imei1.trim());
          if (u.imei2 && u.imei2.trim()) {
            if (!validateImeiFormat(u.imei2)) {
              throw new HttpError(400, `Yaroqsiz IMEI2 formati: "${u.imei2}". 15 ta raqam bo'lishi shart.`);
            }
            allIncomingImeis.push(u.imei2.trim());
          }
        }
      }

      preparedItems.push({
        variant,
        product: prod,
        quantity: item.quantity,
        unitCostConv,
        subtotalOrig,
        imeis: itemImeis,
      });
    }

    // Check duplicate IMEIs inside batch
    const dupCheck = checkDuplicateImeis(allIncomingImeis);
    if (!dupCheck.valid) {
      throw new HttpError(400, `Takroriy IMEI aniqlandi: ${dupCheck.duplicates.join(', ')}`);
    }

    // Check global IMEI uniqueness in DB
    if (allIncomingImeis.length > 0) {
      const existingImeis = await tx
        .select({ imei: phoneImeis.imei })
        .from(phoneImeis)
        .where(inArray(phoneImeis.imei, allIncomingImeis));
      if (existingImeis.length > 0) {
        throw new HttpError(
          409,
          `Ushbu IMEI bazada allaqachon mavjud: ${existingImeis.map((e) => e.imei).join(', ')}`,
        );
      }
    }

    const totalConv = convertCurrency(totalOrigDec, body.currency, rateInfo.rate);
    const invoiceNumber = body.invoiceNumber?.trim() || `PR-${Date.now().toString().slice(-6)}`;

    const [purchase] = await tx
      .insert(purchases)
      .values({
        storeId,
        warehouseId: wh.id,
        supplierId: sup.id,
        invoiceNumber,
        originalAmount: totalConv.originalAmount,
        originalCurrency: body.currency,
        exchangeRate: rateInfo.rate,
        totalAmountUzs: totalConv.amountUzs,
        totalAmountUsd: totalConv.amountUsd,
        status: 'received',
        notes: body.notes?.trim() ?? '',
        createdBy: userId,
      })
      .returning();

    for (const item of preparedItems) {
      const subConv = convertCurrency(item.subtotalOrig, body.currency, rateInfo.rate);

      const [pi] = await tx
        .insert(purchaseItems)
        .values({
          storeId,
          purchaseId: purchase.id,
          variantId: item.variant.id,
          quantity: item.quantity,
          originalUnitCost: item.unitCostConv.originalAmount,
          originalCurrency: body.currency,
          unitCostUzs: item.unitCostConv.amountUzs,
          unitCostUsd: item.unitCostConv.amountUsd,
          subtotalUzs: subConv.amountUzs,
          subtotalUsd: subConv.amountUsd,
        })
        .returning();

      // Update latest variant cost price
      await tx
        .update(productVariants)
        .set({
          costPriceUzs: item.unitCostConv.amountUzs,
          costPriceUsd: item.unitCostConv.amountUsd,
        })
        .where(eq(productVariants.id, item.variant.id));

      // Lock/upsert stock balance
      const existingBal = await tx
        .select()
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.storeId, storeId),
            eq(stockBalances.warehouseId, wh.id),
            eq(stockBalances.variantId, item.variant.id),
          ),
        )
        .for('update')
        .limit(1);

      if (existingBal.length === 0) {
        await tx.insert(stockBalances).values({
          storeId,
          warehouseId: wh.id,
          variantId: item.variant.id,
          quantity: item.quantity,
        });
      } else {
        await tx
          .update(stockBalances)
          .set({
            quantity: existingBal[0].quantity + item.quantity,
            updatedAt: new Date(),
          })
          .where(eq(stockBalances.id, existingBal[0].id));
      }

      if (item.product.productType === 'phone') {
        for (const u of item.imeis) {
          const [unit] = await tx
            .insert(phoneUnits)
            .values({
              storeId,
              warehouseId: wh.id,
              variantId: item.variant.id,
              purchaseItemId: pi.id,
              status: 'in_stock',
              costUzs: item.unitCostConv.amountUzs,
              costUsd: item.unitCostConv.amountUsd,
              conditionNotes: u.conditionNotes?.trim() || 'Yangi · Qutida',
            })
            .returning();

          const imeiRows: Array<{ storeId: number; phoneUnitId: number; imei: string; slotLabel: string }> = [
            {
              storeId,
              phoneUnitId: unit.id,
              imei: u.imei1.trim(),
              slotLabel: 'IMEI1',
            },
          ];
          if (u.imei2 && u.imei2.trim()) {
            imeiRows.push({
              storeId,
              phoneUnitId: unit.id,
              imei: u.imei2.trim(),
              slotLabel: 'IMEI2',
            });
          }
          await tx.insert(phoneImeis).values(imeiRows);

          await tx.insert(stockMovements).values({
            storeId,
            warehouseId: wh.id,
            variantId: item.variant.id,
            phoneUnitId: unit.id,
            movementType: 'purchase_in',
            quantityDelta: 1,
            referenceType: 'purchase',
            referenceId: purchase.id,
            notes: `Kirim IMEI: ${u.imei1.trim()}`,
            createdBy: userId,
          });
        }
      } else {
        await tx.insert(stockMovements).values({
          storeId,
          warehouseId: wh.id,
          variantId: item.variant.id,
          movementType: 'purchase_in',
          quantityDelta: item.quantity,
          referenceType: 'purchase',
          referenceId: purchase.id,
          notes: `Kirim: ${invoiceNumber}`,
          createdBy: userId,
        });
      }
    }

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'purchase.received',
      entityType: 'purchase',
      entityId: purchase.id,
      summary: `Xarid qabul qilindi: ${invoiceNumber} (${sup.name}) — ${totalConv.amountUzs} so'm`,
      newValues: { invoiceNumber, totalUzs: totalConv.amountUzs, totalUsd: totalConv.amountUsd },
    });

    return purchase;
  });
}

export async function createSaleTransaction(
  storeId: number,
  userId: number,
  body: {
    customerId: number | null;
    warehouseId?: number;
    discountUzs?: number | string;
    notes?: string;
    items: Array<{
      variantId: number;
      quantity: number;
      phoneUnitIds?: number[];
      discountUzs?: number | string;
    }>;
    payments: Array<{
      amount: number | string;
      currency: CurrencyCode;
      method: 'cash' | 'card';
    }>;
  },
) {
  if (!body.items || body.items.length === 0) {
    throw new HttpError(400, 'Sotuv savati bo‘sh.');
  }

  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const whQuery = body.warehouseId
      ? and(eq(warehouses.id, body.warehouseId), eq(warehouses.storeId, storeId))
      : eq(warehouses.storeId, storeId);
    const [wh] = await tx.select().from(warehouses).where(whQuery).limit(1);
    if (!wh) throw new HttpError(400, 'Ombor topilmadi.');

    if (body.customerId) {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, body.customerId), eq(customers.storeId, storeId)))
        .limit(1);
      if (!cust) throw new HttpError(404, 'Mijoz topilmadi.');
    }

    const lineInputs: Array<{
      variantId: number;
      quantity: number;
      unitPriceUzs: string;
      unitCostUzs: string;
      unitPriceUsd: string;
      unitCostUsd: string;
      discountUzs: string;
      productType: string;
      productName: string;
      phoneUnitIds: number[];
    }> = [];

    for (const item of body.items) {
      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(and(eq(productVariants.id, item.variantId), eq(productVariants.storeId, storeId)))
        .limit(1);
      if (!variant) throw new HttpError(404, 'Mahsulot varianti topilmadi.');

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, variant.productId))
        .limit(1);
      if (!prod) throw new HttpError(404, 'Mahsulot topilmadi.');

      // Lock stock balance row FOR UPDATE to prevent race-condition negative stock
      const [bal] = await tx
        .select()
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.storeId, storeId),
            eq(stockBalances.warehouseId, wh.id),
            eq(stockBalances.variantId, variant.id),
          ),
        )
        .for('update')
        .limit(1);

      const availableQty = bal?.quantity ?? 0;
      if (availableQty < item.quantity) {
        throw new HttpError(
          409,
          `Omborda yetarli qoldiq yo'q: "${prod.name}" (mavjud: ${availableQty}, so'ralgan: ${item.quantity}).`,
        );
      }

      // Compute backend authoritative selling price in UZS using live rate if USD-priced
      const sellConv =
        variant.priceCurrency === 'USD'
          ? convertCurrency(variant.sellingPriceUsd, 'USD', rateInfo.rate)
          : convertCurrency(variant.sellingPriceUzs, 'UZS', rateInfo.rate);

      let unitCostUzs = variant.costPriceUzs;
      let unitCostUsd = variant.costPriceUsd;
      const phoneUnitIds = item.phoneUnitIds ?? [];

      if (prod.productType === 'phone') {
        if (phoneUnitIds.length !== item.quantity) {
          throw new HttpError(
            400,
            `"${prod.name}" smartfoni uchun ${item.quantity} ta aniq IMEI qurilma tanlanishi shart.`,
          );
        }

        const lockedUnits = await tx
          .select()
          .from(phoneUnits)
          .where(
            and(
              eq(phoneUnits.storeId, storeId),
              eq(phoneUnits.variantId, variant.id),
              inArray(phoneUnits.id, phoneUnitIds),
            ),
          )
          .for('update');

        if (lockedUnits.length !== phoneUnitIds.length) {
          throw new HttpError(404, 'Tanlangan smartfon qurilmalaridan biri topilmadi.');
        }

        for (const lu of lockedUnits) {
          if (lu.status !== 'in_stock') {
            throw new HttpError(409, `Smartfon #${lu.id} hozirda sotuvda emas (holati: ${lu.status}).`);
          }
        }

        // Average/exact historical cost from locked units
        const totalUnitsCostUzs = lockedUnits.reduce(
          (acc, u) => acc.plus(u.costUzs),
          new Decimal(0),
        );
        unitCostUzs = roundUzs(totalUnitsCostUzs.div(lockedUnits.length)).toFixed(2);
        unitCostUsd = roundUsd(
          lockedUnits.reduce((acc, u) => acc.plus(u.costUsd), new Decimal(0)).div(lockedUnits.length),
        ).toFixed(2);

        await tx
          .update(phoneUnits)
          .set({ status: 'sold' })
          .where(inArray(phoneUnits.id, phoneUnitIds));
      }

      // Decrement balance
      await tx
        .update(stockBalances)
        .set({ quantity: availableQty - item.quantity, updatedAt: new Date() })
        .where(eq(stockBalances.id, bal!.id));

      lineInputs.push({
        variantId: variant.id,
        quantity: item.quantity,
        unitPriceUzs: sellConv.amountUzs,
        unitCostUzs,
        unitPriceUsd: sellConv.amountUsd,
        unitCostUsd,
        discountUzs: String(item.discountUzs ?? '0'),
        productType: prod.productType,
        productName: prod.name,
        phoneUnitIds,
      });
    }

    let totals;
    try {
      totals = calculateSaleTotals({
        items: lineInputs.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          unitPriceUzs: l.unitPriceUzs,
          unitCostUzs: l.unitCostUzs,
          discountUzs: l.discountUzs,
        })),
        discountUzs: body.discountUzs ?? 0,
        payments: body.payments,
        exchangeRate: rateInfo.rate,
        customerId: body.customerId,
      });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Sotuv hisob-kitobida xatolik.");
    }

    const invoiceNumber = `SF-${Date.now().toString().slice(-6)}`;

    const [sale] = await tx
      .insert(sales)
      .values({
        storeId,
        warehouseId: wh.id,
        customerId: body.customerId,
        invoiceNumber,
        subtotalUzs: totals.subtotalUzs,
        discountUzs: totals.discountUzs,
        totalAmountUzs: totals.totalAmountUzs,
        paidAmountUzs: totals.paidAmountUzs,
        dueAmountUzs: totals.dueAmountUzs,
        totalAmountUsd: totals.totalAmountUsd,
        paidAmountUsd: totals.paidAmountUsd,
        dueAmountUsd: totals.dueAmountUsd,
        originalCurrency: 'UZS',
        exchangeRate: rateInfo.rate,
        status: 'completed',
        notes: body.notes?.trim() ?? '',
        soldBy: userId,
      })
      .returning();

    for (const line of lineInputs) {
      const subUzs = roundUzs(
        new Decimal(line.unitPriceUzs).mul(line.quantity).minus(line.discountUzs),
      );
      const subUsd = roundUsd(subUzs.div(rateInfo.rate));

      const [si] = await tx
        .insert(saleItems)
        .values({
          storeId,
          saleId: sale.id,
          variantId: line.variantId,
          quantity: line.quantity,
          unitPriceUzs: line.unitPriceUzs,
          unitCostUzs: line.unitCostUzs,
          discountUzs: roundUzs(line.discountUzs).toFixed(2),
          subtotalUzs: subUzs.toFixed(2),
          unitPriceUsd: line.unitPriceUsd,
          unitCostUsd: line.unitCostUsd,
          subtotalUsd: subUsd.toFixed(2),
        })
        .returning();

      if (line.phoneUnitIds.length > 0) {
        for (const uid of line.phoneUnitIds) {
          await tx.insert(saleItemUnits).values({
            storeId,
            saleItemId: si.id,
            phoneUnitId: uid,
          });
          await tx.insert(stockMovements).values({
            storeId,
            warehouseId: wh.id,
            variantId: line.variantId,
            phoneUnitId: uid,
            movementType: 'sale_out',
            quantityDelta: -1,
            referenceType: 'sale',
            referenceId: sale.id,
            notes: `Sotuv: ${invoiceNumber}`,
            createdBy: userId,
          });
        }
      } else {
        await tx.insert(stockMovements).values({
          storeId,
          warehouseId: wh.id,
          variantId: line.variantId,
          movementType: 'sale_out',
          quantityDelta: -line.quantity,
          referenceType: 'sale',
          referenceId: sale.id,
          notes: `Sotuv: ${invoiceNumber}`,
          createdBy: userId,
        });
      }
    }

    for (const p of totals.convertedPayments) {
      await tx.insert(payments).values({
        storeId,
        saleId: sale.id,
        customerId: body.customerId,
        amount: p.originalAmount,
        currency: p.currency,
        amountUzs: p.amountUzs,
        amountUsd: p.amountUsd,
        exchangeRate: rateInfo.rate,
        paymentMethod: p.method,
        paymentDirection: 'incoming',
        notes: `Chek ${invoiceNumber}`,
        createdBy: userId,
      });
    }

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'sale.completed',
      entityType: 'sale',
      entityId: sale.id,
      summary: `Yangi sotuv: ${invoiceNumber} — Jami ${totals.totalAmountUzs} so'm (Qarz: ${totals.dueAmountUzs} so'm)`,
      newValues: {
        invoiceNumber,
        totalUzs: totals.totalAmountUzs,
        paidUzs: totals.paidAmountUzs,
        dueUzs: totals.dueAmountUzs,
        profitUzs: totals.profitUzs,
      },
    });

    return sale;
  });
}

export async function recordDebtPayment(
  storeId: number,
  userId: number,
  saleId: number,
  body: {
    amount: number | string;
    currency: CurrencyCode;
    method: 'cash' | 'card';
    notes?: string;
  },
) {
  const rateInfo = await getLatestExchangeRate();
  const payConv = convertCurrency(body.amount, body.currency, rateInfo.rate);
  if (new Decimal(payConv.amountUzs).lte(0)) {
    throw new HttpError(400, "To'lov summasi musbat bo'lishi kerak.");
  }

  return db.transaction(async (tx) => {
    const [sale] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, saleId), eq(sales.storeId, storeId)))
      .for('update')
      .limit(1);

    if (!sale) throw new HttpError(404, 'Sotuv cheki topilmadi.');

    const currentDue = new Decimal(sale.dueAmountUzs);
    if (currentDue.lte(0)) {
      throw new HttpError(400, "Ushbu chek bo'yicha qarz qolmagan.");
    }

    const payUzs = new Decimal(payConv.amountUzs);
    if (payUzs.gt(currentDue)) {
      throw new HttpError(400, "To'lov summasi qolgan qarzdan oshib ketdi.");
    }

    const newPaidUzs = roundUzs(new Decimal(sale.paidAmountUzs).plus(payUzs));
    const newDueUzs = roundUzs(currentDue.minus(payUzs));
    const newPaidUsd = roundUsd(newPaidUzs.div(sale.exchangeRate));
    const newDueUsd = roundUsd(newDueUzs.div(sale.exchangeRate));

    await tx.insert(payments).values({
      storeId,
      saleId: sale.id,
      customerId: sale.customerId,
      amount: payConv.originalAmount,
      currency: body.currency,
      amountUzs: payConv.amountUzs,
      amountUsd: payConv.amountUsd,
      exchangeRate: rateInfo.rate,
      paymentMethod: body.method,
      paymentDirection: 'incoming',
      notes: body.notes?.trim() || "Qarz to'lovi",
      createdBy: userId,
    });

    const [updated] = await tx
      .update(sales)
      .set({
        paidAmountUzs: newPaidUzs.toFixed(2),
        dueAmountUzs: newDueUzs.toFixed(2),
        paidAmountUsd: newPaidUsd.toFixed(2),
        dueAmountUsd: newDueUsd.toFixed(2),
      })
      .where(eq(sales.id, sale.id))
      .returning();

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'payment.debt_repaid',
      entityType: 'sale',
      entityId: sale.id,
      summary: `Qarz to'lovi qabul qilindi (${sale.invoiceNumber}): ${payConv.amountUzs} so'm`,
      oldValues: { dueAmountUzs: sale.dueAmountUzs },
      newValues: { dueAmountUzs: newDueUzs.toFixed(2), paidUzs: payConv.amountUzs },
    });

    return updated;
  });
}

export async function processSaleReturn(
  storeId: number,
  userId: number,
  saleId: number,
  body: {
    reason: string;
    refundMethod: 'cash' | 'card';
  },
) {
  if (!body.reason?.trim()) {
    throw new HttpError(400, 'Qaytarish sababini kiriting.');
  }
  const rateInfo = await getLatestExchangeRate();

  return db.transaction(async (tx) => {
    const [sale] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, saleId), eq(sales.storeId, storeId)))
      .for('update')
      .limit(1);

    if (!sale) throw new HttpError(404, 'Sotuv topilmadi.');
    if (sale.status === 'returned') {
      throw new HttpError(400, 'Ushbu sotuv allaqachon to‘liq qaytarilgan.');
    }

    const items = await tx
      .select()
      .from(saleItems)
      .where(and(eq(saleItems.saleId, sale.id), eq(saleItems.storeId, storeId)));

    const refundAmountUzs = sale.paidAmountUzs;
    const refundConv = convertCurrency(refundAmountUzs, 'UZS', rateInfo.rate);

    const [ret] = await tx
      .insert(returns)
      .values({
        storeId,
        saleId: sale.id,
        reason: body.reason.trim(),
        totalRefundUzs: refundConv.amountUzs,
        totalRefundUsd: refundConv.amountUsd,
        exchangeRate: rateInfo.rate,
        createdBy: userId,
      })
      .returning();

    for (const si of items) {
      const unitLinks = await tx
        .select()
        .from(saleItemUnits)
        .where(eq(saleItemUnits.saleItemId, si.id));

      if (unitLinks.length > 0) {
        for (const ul of unitLinks) {
          await tx
            .update(phoneUnits)
            .set({ status: 'returned' })
            .where(eq(phoneUnits.id, ul.phoneUnitId));

          await tx.insert(returnItems).values({
            storeId,
            returnId: ret.id,
            saleItemId: si.id,
            variantId: si.variantId,
            phoneUnitId: ul.phoneUnitId,
            quantity: 1,
            refundAmountUzs: si.unitPriceUzs,
          });

          await tx.insert(stockMovements).values({
            storeId,
            warehouseId: sale.warehouseId,
            variantId: si.variantId,
            phoneUnitId: ul.phoneUnitId,
            movementType: 'return_in',
            quantityDelta: 1,
            referenceType: 'return',
            referenceId: ret.id,
            notes: `Qaytarish (${sale.invoiceNumber}): ${body.reason.trim()}`,
            createdBy: userId,
          });
        }
      } else {
        await tx.insert(returnItems).values({
          storeId,
          returnId: ret.id,
          saleItemId: si.id,
          variantId: si.variantId,
          quantity: si.quantity,
          refundAmountUzs: si.subtotalUzs,
        });

        await tx.insert(stockMovements).values({
          storeId,
          warehouseId: sale.warehouseId,
          variantId: si.variantId,
          movementType: 'return_in',
          quantityDelta: si.quantity,
          referenceType: 'return',
          referenceId: ret.id,
          notes: `Qaytarish (${sale.invoiceNumber}): ${body.reason.trim()}`,
          createdBy: userId,
        });
      }

      const [bal] = await tx
        .select()
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.storeId, storeId),
            eq(stockBalances.warehouseId, sale.warehouseId),
            eq(stockBalances.variantId, si.variantId),
          ),
        )
        .for('update')
        .limit(1);

      if (bal) {
        await tx
          .update(stockBalances)
          .set({ quantity: bal.quantity + si.quantity, updatedAt: new Date() })
          .where(eq(stockBalances.id, bal.id));
      }
    }

    if (new Decimal(refundAmountUzs).gt(0)) {
      await tx.insert(payments).values({
        storeId,
        saleId: sale.id,
        customerId: sale.customerId,
        amount: refundConv.originalAmount,
        currency: 'UZS',
        amountUzs: refundConv.amountUzs,
        amountUsd: refundConv.amountUsd,
        exchangeRate: rateInfo.rate,
        paymentMethod: body.refundMethod || 'cash',
        paymentDirection: 'refund',
        notes: `Qaytarish to'lovi: ${body.reason.trim()}`,
        createdBy: userId,
      });
    }

    const [updatedSale] = await tx
      .update(sales)
      .set({
        status: 'returned',
        dueAmountUzs: '0.00',
        dueAmountUsd: '0.00',
      })
      .where(eq(sales.id, sale.id))
      .returning();

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'sale.returned',
      entityType: 'return',
      entityId: ret.id,
      summary: `Sotuv qaytarildi (${sale.invoiceNumber}): ${body.reason.trim()}`,
      newValues: { returnId: ret.id, refundUzs: refundConv.amountUzs },
    });

    return { returnRecord: ret, sale: updatedSale };
  });
}

export async function getStoreTeam(storeId: number) {
  return db
    .select({
      membershipId: storeUsers.id,
      role: storeUsers.role,
      status: storeUsers.status,
      createdAt: storeUsers.createdAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        telegramId: users.telegramId,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(storeUsers)
    .innerJoin(users, eq(storeUsers.userId, users.id))
    .where(eq(storeUsers.storeId, storeId))
    .orderBy(storeUsers.id);
}

export async function getUserByUid(uid: string) {
  const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  return rows[0] ?? null;
}

export async function adjustInventoryStock(
  storeId: number,
  userId: number,
  body: { variantId: number; quantityDelta: number; notes: string },
) {
  if (!Number.isInteger(body.quantityDelta) || body.quantityDelta === 0) {
    throw new HttpError(400, "O'zgarish miqdori noldan farqli butun son bo'lishi kerak.");
  }

  return db.transaction(async (tx) => {
    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.storeId, storeId)).limit(1);
    if (!wh) throw new HttpError(400, 'Ombor topilmadi.');

    const [bal] = await tx
      .select()
      .from(stockBalances)
      .where(
        and(
          eq(stockBalances.storeId, storeId),
          eq(stockBalances.warehouseId, wh.id),
          eq(stockBalances.variantId, body.variantId),
        ),
      )
      .for('update')
      .limit(1);

    const currentQty = bal?.quantity ?? 0;
    const nextQty = currentQty + body.quantityDelta;
    if (nextQty < 0) {
      throw new HttpError(400, "Qoldiq manfiy qiymatga tushishi mumkin emas.");
    }

    if (bal) {
      await tx
        .update(stockBalances)
        .set({ quantity: nextQty, updatedAt: new Date() })
        .where(eq(stockBalances.id, bal.id));
    } else {
      await tx.insert(stockBalances).values({
        storeId,
        warehouseId: wh.id,
        variantId: body.variantId,
        quantity: nextQty,
      });
    }

    const [mov] = await tx
      .insert(stockMovements)
      .values({
        storeId,
        warehouseId: wh.id,
        variantId: body.variantId,
        movementType: 'adjustment',
        quantityDelta: body.quantityDelta,
        referenceType: 'adjustment',
        referenceId: body.variantId,
        notes: body.notes?.trim() || 'Inventarizatsiya tuzatishi',
        createdBy: userId,
      })
      .returning();

    await tx.insert(auditLogs).values({
      storeId,
      userId,
      action: 'stock.adjusted',
      entityType: 'stock_balance',
      entityId: body.variantId,
      summary: `Ombor tuzatishi: ${body.quantityDelta > 0 ? '+' : ''}${body.quantityDelta} (${body.notes || 'Inventarizatsiya'})`,
      oldValues: { quantity: currentQty },
      newValues: { quantity: nextQty },
    });

    return mov;
  });
}
