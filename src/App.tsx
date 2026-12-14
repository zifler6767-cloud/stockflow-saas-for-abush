import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShoppingCart,
  Smartphone,
  Truck,
  Users,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { CatalogInventoryView } from './components/CatalogInventoryView';
import { DashboardView } from './components/DashboardView';
import { PhonesImeiView } from './components/PhonesImeiView';
import { PosView } from './components/PosView';
import { PurchasesView } from './components/PurchasesView';
import { ReportsExpensesView } from './components/ReportsExpensesView';
import { SalesDebtView } from './components/SalesDebtView';
import { ServiceTradeInView } from './components/ServiceTradeInView';
import { SettingsView } from './components/SettingsView';
import { AuthModal } from './components/marketplace/AuthModal';
import { Modal } from './components/ui/Modal';
import {
  authFetch,
  fetchCurrentUser,
  logoutAccount,
  subscribeAuth,
} from './lib/auth-client';
import { convertCurrency, formatUsd, formatUzs, roundUsd, roundUzs } from './lib/currency';
import {
  branchStockKey,
  buildDefaultExtensionState,
  computeStocktakeDelta,
  computeWarrantyExpiry,
  getBranchVariantQuantity,
  loadStoreExtensionState,
  saveStoreExtensionState,
  validateBranchTransfer,
  WORKSPACE_ROLE_LABELS,
  type AccessorySpecMeta,
  type BranchItem,
  type PhoneUnitMeta,
  type ServiceOrder,
  type ServiceTicketStatus,
  type StoreErpExtensionState,
  type TradeInRecord,
  type WorkspaceRole,
} from './lib/erp-extensions';
import {
  calculateSaleTotals,
  canPerformAction,
  checkDuplicateImeis,
  validateImeiFormat,
  type Permission,
} from './lib/stock-logic';
import type {
  AuthUser,
  CurrencyCode,
  PhoneUnit,
  StoreInfo,
  StoreRole,
  StoreSnapshot,
  TeamMember,
} from './types/stockflow';

export type ErpModuleTab =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'warehouse'
  | 'phones'
  | 'service'
  | 'sales'
  | 'customers'
  | 'purchases'
  | 'reports'
  | 'telegram'
  | 'settings';

interface TelegramEventAlert {
  id: string;
  eventType: 'sale' | 'debt' | 'below_cost' | 'return' | 'purchase' | 'low_stock' | 'summary';
  title: string;
  body: string;
  createdAt: string;
  delivered: boolean;
}

interface NavItemConfig {
  id: ErpModuleTab;
  label: string;
  section: 'Asosiy' | 'Ombor va Katalog' | 'Moliya va Mijozlar' | 'Tizim';
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'Asosiy', icon: LayoutDashboard, permission: 'view_dashboard' },
  { id: 'pos', label: 'POS / Kassa', section: 'Asosiy', icon: ShoppingCart, permission: 'create_sale' },
  { id: 'products', label: 'Mahsulotlar', section: 'Ombor va Katalog', icon: Package, permission: 'manage_catalog' },
  { id: 'warehouse', label: 'Ombor va Filiallar', section: 'Ombor va Katalog', icon: Warehouse, permission: 'manage_stock' },
  { id: 'phones', label: 'Telefonlar va IMEI', section: 'Ombor va Katalog', icon: Smartphone, permission: 'view_dashboard' },
  { id: 'service', label: 'Servis va Trade-in', section: 'Ombor va Katalog', icon: Wrench, permission: 'view_dashboard' },
  { id: 'purchases', label: 'Xaridlar va Ta’minot', section: 'Ombor va Katalog', icon: Truck, permission: 'manage_purchases' },
  { id: 'sales', label: 'Sotuvlar va Qarz', section: 'Moliya va Mijozlar', icon: Receipt, permission: 'record_payment' },
  { id: 'customers', label: 'Mijozlar', section: 'Moliya va Mijozlar', icon: Users, permission: 'create_sale' },
  { id: 'reports', label: 'Hisobotlar va Xarajat', section: 'Moliya va Mijozlar', icon: BarChart3, permission: 'view_reports' },
  { id: 'telegram', label: 'Telegram Bot', section: 'Tizim', icon: Send, permission: 'view_dashboard' },
  { id: 'settings', label: 'Sozlamalar va RBAC', section: 'Tizim', icon: Settings, permission: 'manage_settings' },
];

const NAV_SECTIONS: NavItemConfig['section'][] = [
  'Asosiy',
  'Ombor va Katalog',
  'Moliya va Mijozlar',
  'Tizim',
];

function canWorkspaceAccess(role: WorkspaceRole, item: NavItemConfig): boolean {
  if (role === 'service') {
    return (
      item.id === 'dashboard' ||
      item.id === 'phones' ||
      item.id === 'service' ||
      item.id === 'warehouse' ||
      item.id === 'telegram'
    );
  }
  return canPerformAction(role, item.permission);
}

function recomputeSnapshotSummary(snap: StoreSnapshot): StoreSnapshot {
  let totalRevenueUzs = new Decimal(0);
  let totalRevenueUsd = new Decimal(0);
  let totalReceivablesUzs = new Decimal(0);
  let totalReceivablesUsd = new Decimal(0);
  let totalCostUzs = new Decimal(0);
  let salesCount = 0;

  for (const s of snap.sales) {
    if (s.status === 'cancelled' || s.status === 'returned') continue;
    salesCount += 1;
    totalRevenueUzs = totalRevenueUzs.plus(s.totalAmountUzs);
    totalRevenueUsd = totalRevenueUsd.plus(s.totalAmountUsd);
    totalReceivablesUzs = totalReceivablesUzs.plus(s.dueAmountUzs);
    totalReceivablesUsd = totalReceivablesUsd.plus(s.dueAmountUsd);
    for (const si of s.items) {
      totalCostUzs = totalCostUzs.plus(new Decimal(si.unitCostUzs).mul(si.quantity));
    }
  }

  let totalExpensesUzs = new Decimal(0);
  for (const ex of snap.expenses) {
    totalExpensesUzs = totalExpensesUzs.plus(ex.amountUzs);
  }

  const grossProfitUzs = roundUzs(totalRevenueUzs.minus(totalCostUzs));
  const netProfitUzs = roundUzs(grossProfitUzs.minus(totalExpensesUzs));

  const prodById = new Map(snap.products.map((p) => [p.id, p]));
  const lowStockVariants = snap.variants
    .filter((v) => v.stockQuantity <= v.minStock)
    .map((v) => ({
      variantId: v.id,
      sku: v.sku,
      productName: prodById.get(v.productId)?.name ?? 'Mahsulot',
      model: v.model,
      color: v.color,
      storage: v.storage,
      quantity: v.stockQuantity,
      minStock: v.minStock,
    }));

  const phonesInStock = snap.phoneUnits.filter((u) => u.status === 'in_stock').length;

  return {
    ...snap,
    summary: {
      salesCount,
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

export default function App() {
  const [activeTab, setActiveTab] = useState<ErpModuleTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [stores, setStores] = useState<StoreInfo[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<number | null>(null);
  const [activeRole, setActiveRole] = useState<StoreRole>('owner');
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole>('owner');
  const [snapshot, setSnapshot] = useState<StoreSnapshot | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);

  const [extState, setExtState] = useState<StoreErpExtensionState>(() =>
    buildDefaultExtensionState(1, [], []),
  );
  const [activeBranchId, setActiveBranchId] = useState<number>(1);

  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [fxSyncing, setFxSyncing] = useState(false);

  const [telegramPreview, setTelegramPreview] = useState<string | null>(null);
  const [telegramAlerts, setTelegramAlerts] = useState<TelegramEventAlert[]>([]);

  const [newStoreOpen, setNewStoreOpen] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStorePhone, setNewStorePhone] = useState('');
  const [newStoreAddress, setNewStoreAddress] = useState('');
  const [newStoreBusy, setNewStoreBusy] = useState(false);

  const updateExtState = useCallback(
    (
      storeId: number | undefined,
      updater: (prev: StoreErpExtensionState) => StoreErpExtensionState,
    ) => {
      setExtState((prev) => {
        const next = updater(prev);
        if (storeId) {
          saveStoreExtensionState(storeId, next);
        }
        return next;
      });
    },
    [],
  );

  const hydrateExtensionForSnapshot = useCallback((snap: StoreSnapshot) => {
    const loaded = loadStoreExtensionState(snap.store.id, snap.warehouses, snap.variants);
    setExtState(loaded);
    setActiveBranchId((prev) =>
      loaded.branches.some((b) => b.id === prev) ? prev : loaded.branches[0]?.id ?? 1,
    );
  }, []);

  const pushTelegramAlert = useCallback(
    (
      eventType: TelegramEventAlert['eventType'],
      title: string,
      body: string,
      storeSnap?: StoreSnapshot | null,
    ) => {
      const targetSnap = storeSnap ?? snapshot;
      const delivered = Boolean(targetSnap?.store.telegramNotifications);
      setTelegramAlerts((prev) => [
        {
          id: `tg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          eventType,
          title,
          body,
          createdAt: new Date().toISOString(),
          delivered,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [snapshot],
  );

  const loadStoreById = useCallback(
    async (storeId: number): Promise<StoreSnapshot> => {
      const [snapRes, teamRes] = await Promise.all([
        authFetch(`/api/v1/stores/${storeId}/snapshot`),
        authFetch(`/api/v1/stores/${storeId}/team`),
      ]);
      if (!snapRes.ok) {
        const b = (await snapRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Do'kon ma'lumotlarini yuklab bo'lmadi.");
      }
      const snapData = (await snapRes.json()) as { role: StoreRole; snapshot: StoreSnapshot };
      const nextRole = snapData.role || 'owner';
      setActiveStoreId(storeId);
      setActiveRole(nextRole);
      setWorkspaceRole(nextRole);
      setSnapshot(snapData.snapshot);
      hydrateExtensionForSnapshot(snapData.snapshot);

      if (teamRes.ok) {
        const teamData = (await teamRes.json()) as { team: TeamMember[] };
        setTeam(teamData.team);
      }
      return snapData.snapshot;
    },
    [hydrateExtensionForSnapshot],
  );

  const loadDemoOrUserStore = useCallback(
    async (user: AuthUser | null, preferredStoreId?: number | null) => {
      setErrorBanner(null);
      try {
        if (user) {
          const syncRes = await authFetch('/api/v1/auth/sync', { method: 'POST' });
          if (syncRes.ok) {
            const syncData = (await syncRes.json()) as { stores: StoreInfo[] };
            setStores(syncData.stores);
            if (syncData.stores.length > 0) {
              const targetStore =
                (preferredStoreId && syncData.stores.find((s) => s.id === preferredStoreId)) ||
                syncData.stores[0];
              await loadStoreById(targetStore.id);
              return;
            }
          }
        }

        const demoRes = await authFetch('/api/v1/public/demo');
        if (!demoRes.ok) {
          throw new Error("CosmoTech demo omborini yuklab bo'lmadi.");
        }
        const demoData = (await demoRes.json()) as { snapshot: StoreSnapshot };
        setSnapshot(demoData.snapshot);
        setStores([demoData.snapshot.store]);
        setActiveStoreId(demoData.snapshot.store.id);
        setActiveRole('owner');
        setWorkspaceRole('owner');
        setTeam([]);
        hydrateExtensionForSnapshot(demoData.snapshot);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Server bilan aloqa xatosi.');
      } finally {
        setLoading(false);
      }
    },
    [loadStoreById, hydrateExtensionForSnapshot],
  );

  useEffect(() => {
    let mounted = true;
    const unsub = subscribeAuth((user) => {
      if (!mounted) return;
      setAuthUser(user);
    });
    fetchCurrentUser().then((user) => {
      if (!mounted) return;
      loadDemoOrUserStore(user);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [loadDemoOrUserStore]);

  const refreshActiveStore = useCallback(async (): Promise<StoreSnapshot | null> => {
    if (authUser && activeStoreId) {
      return loadStoreById(activeStoreId);
    }
    await loadDemoOrUserStore(null);
    return null;
  }, [authUser, activeStoreId, loadStoreById, loadDemoOrUserStore]);

  const handleSwitchStore = async (nextStoreId: number) => {
    if (!authUser) return;
    setErrorBanner(null);
    try {
      await loadStoreById(nextStoreId);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Do'konni almashtirishda xatolik.");
    }
  };

  const handleCreateStore = async (payload: { name: string; phone?: string; address?: string }) => {
    if (!authUser) {
      setAuthModalOpen(true);
      throw new Error("Yangi do'kon yaratish uchun avval tizimga kiring.");
    }
    const res = await authFetch('/api/v1/stores', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(b.error || "Yangi do'kon yaratib bo'lmadi.");
    }
    const createdData = (await res.json()) as { store: StoreInfo };
    await loadDemoOrUserStore(authUser, createdData.store.id);
  };

  const handleSelectWorkspaceRole = (role: WorkspaceRole) => {
    setWorkspaceRole(role);
    if (role !== 'service') {
      setActiveRole(role);
    }
  };

  const handleCreateBranch = (payload: { name: string; address: string }) => {
    if (!snapshot) return;
    const newId =
      extState.branches.reduce((max, b) => Math.max(max, b.id), snapshot.warehouses[0]?.id ?? 1) + 1;
    const nextBranch: BranchItem = {
      id: newId,
      name: payload.name.trim(),
      address: payload.address.trim() || 'Toshkent shahri',
      isMain: false,
    };
    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      for (const v of snapshot.variants) {
        nextStock[branchStockKey(newId, v.id)] = 0;
      }
      return {
        ...prev,
        branches: [...prev.branches, nextBranch],
        branchVariantStock: nextStock,
      };
    });
    setActiveBranchId(newId);
  };

  // Catalog & Warehouse handlers
  const createProductInternal = async (payload: {
    name: string;
    categoryId: number;
    brandId: number;
    productType: 'phone' | 'accessory';
    sku: string;
    barcode?: string;
    color?: string;
    model?: string;
    storage?: string;
    compatibleModel?: string;
    unit?: AccessorySpecMeta['unit'];
    costPrice: string;
    sellingPrice: string;
    priceCurrency: CurrencyCode;
    minStock: number;
  }): Promise<number> => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/products`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Mahsulot qo'shishda xatolik.");
      }
      const created = (await res.json()) as { variant: { id: number } };
      updateExtState(activeStoreId, (prev) => {
        const nextStock = { ...prev.branchVariantStock };
        for (const b of prev.branches) {
          nextStock[branchStockKey(b.id, created.variant.id)] = 0;
        }
        return {
          ...prev,
          branchVariantStock: nextStock,
          accessoryMetaByVariantId: {
            ...prev.accessoryMetaByVariantId,
            [String(created.variant.id)]: {
              compatibleModel: payload.compatibleModel?.trim() || payload.model?.trim() || 'Universal',
              unit: payload.unit ?? 'dona',
            },
          },
        };
      });
      await refreshActiveStore();
      return created.variant.id;
    }

    if (!snapshot) throw new Error('Ombor yuklanmagan.');
    const rate = snapshot.exchangeRate.rate;
    const costConv = convertCurrency(payload.costPrice || '0', payload.priceCurrency, rate);
    const sellConv = convertCurrency(payload.sellingPrice || '0', payload.priceCurrency, rate);
    const prodId = Date.now();
    const variantId = prodId + 1;
    setSnapshot((prevSnap) => {
      if (!prevSnap) return prevSnap;
      return recomputeSnapshotSummary({
        ...prevSnap,
        products: [
          {
            id: prodId,
            storeId: prevSnap.store.id,
            categoryId: payload.categoryId,
            brandId: payload.brandId,
            name: payload.name,
            productType: payload.productType,
            description: '',
            image: '',
            isActive: true,
          },
          ...prevSnap.products,
        ],
        variants: [
          ...prevSnap.variants,
          {
            id: variantId,
            storeId: prevSnap.store.id,
            productId: prodId,
            sku: payload.sku,
            barcode: payload.barcode ?? '',
            color: payload.color ?? '',
            model: payload.model ?? payload.name,
            storage: payload.storage ?? '',
            costPriceUzs: costConv.amountUzs,
            costPriceUsd: costConv.amountUsd,
            sellingPriceUzs: sellConv.amountUzs,
            sellingPriceUsd: sellConv.amountUsd,
            priceCurrency: payload.priceCurrency,
            minStock: payload.minStock,
            isActive: true,
            stockQuantity: 0,
          },
        ],
      });
    });

    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      for (const b of prev.branches) {
        nextStock[branchStockKey(b.id, variantId)] = 0;
      }
      return {
        ...prev,
        branchVariantStock: nextStock,
        accessoryMetaByVariantId: {
          ...prev.accessoryMetaByVariantId,
          [String(variantId)]: {
            compatibleModel: payload.compatibleModel?.trim() || payload.model?.trim() || 'Universal',
            unit: payload.unit ?? 'dona',
          },
        },
      };
    });

    return variantId;
  };

  const handleCreateProduct = async (payload: {
    name: string;
    categoryId: number;
    brandId: number;
    productType: 'phone' | 'accessory';
    sku: string;
    barcode?: string;
    color?: string;
    model?: string;
    storage?: string;
    compatibleModel?: string;
    unit?: AccessorySpecMeta['unit'];
    costPrice: string;
    sellingPrice: string;
    priceCurrency: CurrencyCode;
    minStock: number;
  }) => {
    await createProductInternal(payload);
  };

  const handleCreateCategory = async (name: string): Promise<{ id: number; name: string }> => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/categories`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Kategoriya yaratib bo‘lmadi.');
      }
      const data = (await res.json()) as { category: { id: number; name: string } };
      await refreshActiveStore();
      return data.category;
    }
    if (!snapshot) throw new Error('Ombor yuklanmagan.');
    const cat = { id: Date.now(), storeId: snapshot.store.id, name: name.trim() };
    setSnapshot({ ...snapshot, categories: [...snapshot.categories, cat] });
    return cat;
  };

  const handleCreateBrand = async (name: string): Promise<{ id: number; name: string }> => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/brands`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Brend yaratib bo‘lmadi.');
      }
      const data = (await res.json()) as { brand: { id: number; name: string } };
      await refreshActiveStore();
      return data.brand;
    }
    if (!snapshot) throw new Error('Ombor yuklanmagan.');
    const brand = { id: Date.now(), storeId: snapshot.store.id, name: name.trim() };
    setSnapshot({ ...snapshot, brands: [...snapshot.brands, brand] });
    return brand;
  };

  const handleWarehouseOperation = async (payload: {
    mode: 'kirim' | 'chiqim' | 'transfer' | 'stocktake';
    variantId: number;
    branchId: number;
    targetBranchId?: number;
    quantity: number;
    countedQuantity?: number;
    notes: string;
  }) => {
    if (!snapshot) return;
    const targetVar = snapshot.variants.find((v) => v.id === payload.variantId);
    if (!targetVar) throw new Error('Variant topilmadi.');

    const currentBranchQty = getBranchVariantQuantity(extState, payload.branchId, targetVar);
    let totalDelta = 0;
    let branchDelta = 0;
    let countedQtyForLog: number | undefined;

    if (payload.mode === 'kirim') {
      if (!Number.isInteger(payload.quantity) || payload.quantity <= 0) {
        throw new Error('Kirim miqdori musbat butun son bo‘lishi kerak.');
      }
      branchDelta = payload.quantity;
      totalDelta = payload.quantity;
    } else if (payload.mode === 'chiqim') {
      if (!Number.isInteger(payload.quantity) || payload.quantity <= 0) {
        throw new Error('Chiqim miqdori musbat butun son bo‘lishi kerak.');
      }
      if (currentBranchQty < payload.quantity) {
        throw new Error(`Tanlangan filialda yetarli qoldiq yo‘q (mavjud: ${currentBranchQty}).`);
      }
      branchDelta = -payload.quantity;
      totalDelta = -payload.quantity;
    } else if (payload.mode === 'transfer') {
      const check = validateBranchTransfer({
        fromBranchId: payload.branchId,
        toBranchId: payload.targetBranchId ?? payload.branchId,
        quantity: payload.quantity,
        availableFromQty: currentBranchQty,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Filialga ko‘chirishda xatolik.');
      }
      branchDelta = -payload.quantity;
      totalDelta = 0;
    } else if (payload.mode === 'stocktake') {
      const counted = payload.countedQuantity ?? currentBranchQty;
      const delta = computeStocktakeDelta(currentBranchQty, counted);
      countedQtyForLog = counted;
      branchDelta = delta;
      totalDelta = delta;
    }

    if (totalDelta < 0 && targetVar.stockQuantity + totalDelta < 0) {
      throw new Error('Umumiy ombor qoldig‘i manfiy qiymatga tushishi mumkin emas.');
    }

    if (authUser && activeStoreId && totalDelta !== 0) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/stock-adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          variantId: payload.variantId,
          quantityDelta: totalDelta,
          notes: payload.notes,
        }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Ombor tuzatishda xatolik.');
      }
      await refreshActiveStore();
    } else if (totalDelta !== 0) {
      const whId = snapshot.warehouses[0]?.id ?? 1;
      setSnapshot((prevSnap) => {
        if (!prevSnap) return prevSnap;
        return recomputeSnapshotSummary({
          ...prevSnap,
          variants: prevSnap.variants.map((v) =>
            v.id === payload.variantId ? { ...v, stockQuantity: v.stockQuantity + totalDelta } : v,
          ),
          stockMovements: [
            {
              id: Date.now(),
              storeId: prevSnap.store.id,
              warehouseId: whId,
              variantId: payload.variantId,
              phoneUnitId: null,
              movementType: payload.mode === 'kirim' ? 'purchase_in' : 'adjustment',
              quantityDelta: totalDelta,
              referenceType: payload.mode,
              referenceId: payload.variantId,
              notes: payload.notes,
              createdAt: new Date().toISOString(),
            },
            ...prevSnap.stockMovements,
          ],
        });
      });
    }

    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      const srcKey = branchStockKey(payload.branchId, payload.variantId);
      const srcCur = getBranchVariantQuantity(prev, payload.branchId, targetVar);
      nextStock[srcKey] = Math.max(0, srcCur + branchDelta);

      if (payload.mode === 'transfer' && payload.targetBranchId) {
        const dstKey = branchStockKey(payload.targetBranchId, payload.variantId);
        const dstCur = getBranchVariantQuantity(prev, payload.targetBranchId, targetVar);
        nextStock[dstKey] = dstCur + payload.quantity;
      }

      const movEntry = {
        id: `bmov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        branchId: payload.branchId,
        targetBranchId: payload.targetBranchId,
        variantId: payload.variantId,
        actionType: payload.mode,
        quantityDelta: payload.mode === 'transfer' ? payload.quantity : branchDelta,
        systemQtyBefore: payload.mode === 'stocktake' ? currentBranchQty : undefined,
        countedQty: countedQtyForLog,
        notes: payload.notes,
        createdAt: new Date().toISOString(),
      };

      return {
        ...prev,
        branchVariantStock: nextStock,
        branchMovements: [movEntry, ...prev.branchMovements].slice(0, 80),
      };
    });
  };

  // Purchases & Suppliers
  const handleCreateSupplier = async (payload: {
    name: string;
    phone: string;
    address: string;
  }) => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/suppliers`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Ta'minotchini saqlashda xatolik.");
      }
      await refreshActiveStore();
      return;
    }
    if (!snapshot) return;
    setSnapshot({
      ...snapshot,
      suppliers: [
        ...snapshot.suppliers,
        {
          id: Date.now(),
          storeId: snapshot.store.id,
          name: payload.name,
          phone: payload.phone,
          address: payload.address,
        },
      ],
    });
  };

  const handleCreatePurchase = async (payload: {
    supplierId: number;
    branchId: number;
    currency: CurrencyCode;
    invoiceNumber?: string;
    notes?: string;
    sourceType?: 'purchase' | 'trade_in';
    items: Array<{
      variantId: number;
      quantity: number;
      unitCost: string;
      imeis?: Array<{
        imei1: string;
        imei2?: string;
        serialNumber?: string;
        warrantyMonths?: number;
        conditionNotes?: string;
      }>;
    }>;
  }) => {
    if (!snapshot) return;
    const dbWarehouseId = snapshot.warehouses[0]?.id;
    const supplierName =
      snapshot.suppliers.find((s) => s.id === payload.supplierId)?.name ?? "Ta'minotchi";

    if (authUser && activeStoreId) {
      const apiBody = {
        supplierId: payload.supplierId,
        warehouseId: dbWarehouseId,
        currency: payload.currency,
        invoiceNumber: payload.invoiceNumber,
        notes: payload.notes,
        items: payload.items.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
          unitCost: item.unitCost,
          imeis: item.imeis?.map((im) => ({
            imei1: im.imei1,
            imei2: im.imei2,
            conditionNotes: im.conditionNotes,
          })),
        })),
      };
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/purchases`, {
        method: 'POST',
        body: JSON.stringify(apiBody),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Xaridni saqlashda xatolik.');
      }
      const resData = (await res.json()) as { purchase?: { invoiceNumber?: string } };
      const refreshed = await refreshActiveStore();
      const invNo = resData.purchase?.invoiceNumber || payload.invoiceNumber || 'Avto';

      updateExtState(activeStoreId, (prev) => {
        const nextStock = { ...prev.branchVariantStock };
        const nextPhoneMeta = { ...prev.phoneMetaByUnitId };
        const nextMovs = [...prev.branchMovements];
        const nowIso = new Date().toISOString();

        for (const item of payload.items) {
          const variantObj = (refreshed ?? snapshot).variants.find((vr) => vr.id === item.variantId);
          const curQty = variantObj
            ? getBranchVariantQuantity(prev, payload.branchId, variantObj)
            : nextStock[branchStockKey(payload.branchId, item.variantId)] ?? 0;
          // In refreshActiveStore(), main branch may have been aligned with DB total; calculate cleanly:
          const prevRecorded = prev.branchVariantStock[branchStockKey(payload.branchId, item.variantId)];
          nextStock[branchStockKey(payload.branchId, item.variantId)] =
            (prevRecorded !== undefined ? prevRecorded : curQty - item.quantity) + item.quantity;

          nextMovs.unshift({
            id: `pmov-${Date.now()}-${item.variantId}`,
            branchId: payload.branchId,
            variantId: item.variantId,
            actionType: 'kirim',
            quantityDelta: item.quantity,
            notes: `Kirim: ${invNo}`,
            createdAt: nowIso,
          });

          if (item.imeis && refreshed) {
            for (const imInput of item.imeis) {
              const matchedUnit = refreshed.phoneUnits.find((pu) =>
                pu.imeis.some((pi) => pi.imei === imInput.imei1.trim()),
              );
              if (matchedUnit) {
                nextPhoneMeta[String(matchedUnit.id)] = {
                  serialNumber: imInput.serialNumber?.trim() || `SN-${matchedUnit.id}`,
                  warrantyMonths: Number(imInput.warrantyMonths ?? 12),
                  intakeInvoiceNumber: invNo,
                  intakeSupplierName: supplierName,
                  sourceType: payload.sourceType ?? 'purchase',
                };
              }
            }
          }
        }

        return {
          ...prev,
          branchVariantStock: nextStock,
          phoneMetaByUnitId: nextPhoneMeta,
          branchMovements: nextMovs.slice(0, 80),
        };
      });

      pushTelegramAlert(
        'purchase',
        'Yangi ombor kirimi qabul qilindi',
        `Do'kon: ${snapshot.store.name} · Hujjat: ${invNo}`,
      );
      return;
    }

    const rate = snapshot.exchangeRate.rate;
    const whId = dbWarehouseId ?? 1;
    const existingImeiSet = new Set(
      snapshot.phoneUnits.flatMap((u) => u.imeis.map((i) => i.imei.trim())),
    );
    const incomingImeis: string[] = [];

    for (const item of payload.items) {
      const v = snapshot.variants.find((vr) => vr.id === item.variantId);
      const p = v ? snapshot.products.find((pr) => pr.id === v.productId) : undefined;
      if (p?.productType === 'phone') {
        const list = item.imeis ?? [];
        if (list.length !== item.quantity) {
          throw new Error(`"${p.name}" uchun ${item.quantity} ta IMEI kiritilishi shart.`);
        }
        for (const u of list) {
          if (!validateImeiFormat(u.imei1)) {
            throw new Error(`Yaroqsiz IMEI1 formati: ${u.imei1}`);
          }
          incomingImeis.push(u.imei1.trim());
          if (u.imei2?.trim()) {
            if (!validateImeiFormat(u.imei2)) {
              throw new Error(`Yaroqsiz IMEI2 formati: ${u.imei2}`);
            }
            if (u.imei2.trim() === u.imei1.trim()) {
              throw new Error(`IMEI1 va IMEI2 bir xil bo'lishi mumkin emas: ${u.imei1}`);
            }
            incomingImeis.push(u.imei2.trim());
          }
        }
      }
    }

    const dup = checkDuplicateImeis(incomingImeis);
    if (!dup.valid) {
      throw new Error(`Takroriy IMEI aniqlandi: ${dup.duplicates.join(', ')}`);
    }
    const existingClash = incomingImeis.filter((im) => existingImeiSet.has(im));
    if (existingClash.length > 0) {
      throw new Error(`Ushbu IMEI bazada allaqachon mavjud: ${existingClash.join(', ')}`);
    }

    const nowIso = new Date().toISOString();
    const purId = Date.now();
    const invoiceNumber = payload.invoiceNumber?.trim() || `PR-${String(purId).slice(-6)}`;
    let totalOrig = new Decimal(0);
    const newUnits: PhoneUnit[] = [];
    const newPhoneMeta: Record<string, PhoneUnitMeta> = {};
    const newMovements = [...snapshot.stockMovements];
    const nextVariants = [...snapshot.variants];

    for (const item of payload.items) {
      const costConv = convertCurrency(item.unitCost, payload.currency, rate);
      totalOrig = totalOrig.plus(new Decimal(costConv.originalAmount).mul(item.quantity));
      const vIdx = nextVariants.findIndex((vr) => vr.id === item.variantId);
      if (vIdx >= 0) {
        nextVariants[vIdx] = {
          ...nextVariants[vIdx],
          costPriceUzs: costConv.amountUzs,
          costPriceUsd: costConv.amountUsd,
          stockQuantity: nextVariants[vIdx].stockQuantity + item.quantity,
        };
      }
      if (item.imeis && item.imeis.length > 0) {
        item.imeis.forEach((u, idx) => {
          const unitId = purId + idx + 1;
          const unitImeis = [{ id: unitId * 10 + 1, imei: u.imei1.trim(), slotLabel: 'IMEI1' }];
          if (u.imei2?.trim()) {
            unitImeis.push({ id: unitId * 10 + 2, imei: u.imei2.trim(), slotLabel: 'IMEI2' });
          }
          newUnits.unshift({
            id: unitId,
            storeId: snapshot.store.id,
            warehouseId: payload.branchId,
            variantId: item.variantId,
            purchaseItemId: purId,
            status: 'in_stock',
            costUzs: costConv.amountUzs,
            costUsd: costConv.amountUsd,
            conditionNotes: u.conditionNotes?.trim() || 'Yangi · Qutida',
            receivedAt: nowIso,
            imeis: unitImeis,
          });
          newPhoneMeta[String(unitId)] = {
            serialNumber: u.serialNumber?.trim() || `SN-${String(unitId).slice(-6)}`,
            warrantyMonths: Number(u.warrantyMonths ?? 12),
            intakeInvoiceNumber: invoiceNumber,
            intakeSupplierName: supplierName,
            sourceType: payload.sourceType ?? 'purchase',
          };
          newMovements.unshift({
            id: unitId + 1000,
            storeId: snapshot.store.id,
            warehouseId: whId,
            variantId: item.variantId,
            phoneUnitId: unitId,
            movementType: 'purchase_in',
            quantityDelta: 1,
            referenceType: 'purchase',
            referenceId: purId,
            notes: `Kirim IMEI: ${u.imei1.trim()}`,
            createdAt: nowIso,
          });
        });
      } else {
        newMovements.unshift({
          id: purId + 2000,
          storeId: snapshot.store.id,
          warehouseId: whId,
          variantId: item.variantId,
          phoneUnitId: null,
          movementType: 'purchase_in',
          quantityDelta: item.quantity,
          referenceType: 'purchase',
          referenceId: purId,
          notes: `Kirim: ${invoiceNumber}`,
          createdAt: nowIso,
        });
      }
    }

    const totalConv = convertCurrency(totalOrig, payload.currency, rate);
    const updated = recomputeSnapshotSummary({
      ...snapshot,
      variants: nextVariants,
      phoneUnits: [...newUnits, ...snapshot.phoneUnits],
      stockMovements: newMovements,
      purchases: [
        {
          id: purId,
          storeId: snapshot.store.id,
          warehouseId: payload.branchId,
          supplierId: payload.supplierId,
          invoiceNumber,
          originalAmount: totalConv.originalAmount,
          originalCurrency: payload.currency,
          exchangeRate: rate,
          totalAmountUzs: totalConv.amountUzs,
          totalAmountUsd: totalConv.amountUsd,
          status: 'received',
          notes: payload.notes ?? '',
          createdAt: nowIso,
        },
        ...snapshot.purchases,
      ],
    });
    setSnapshot(updated);

    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      const nextMovs = [...prev.branchMovements];
      for (const item of payload.items) {
        const vObj = snapshot.variants.find((vr) => vr.id === item.variantId);
        const curQty = vObj
          ? getBranchVariantQuantity(prev, payload.branchId, vObj)
          : nextStock[branchStockKey(payload.branchId, item.variantId)] ?? 0;
        nextStock[branchStockKey(payload.branchId, item.variantId)] = curQty + item.quantity;
        nextMovs.unshift({
          id: `pmov-${purId}-${item.variantId}`,
          branchId: payload.branchId,
          variantId: item.variantId,
          actionType: 'kirim',
          quantityDelta: item.quantity,
          notes: `Kirim: ${invoiceNumber}`,
          createdAt: nowIso,
        });
      }
      return {
        ...prev,
        branchVariantStock: nextStock,
        phoneMetaByUnitId: { ...prev.phoneMetaByUnitId, ...newPhoneMeta },
        branchMovements: nextMovs.slice(0, 80),
      };
    });

    pushTelegramAlert(
      'purchase',
      `Kirim: ${invoiceNumber}`,
      `${formatUzs(totalConv.amountUzs)} (${formatUsd(totalConv.amountUsd)}) omborga qabul qilindi.`,
      updated,
    );
  };

  // Customers & POS Sales
  const handleCreateCustomer = async (payload: {
    name: string;
    phone: string;
    notes?: string;
  }): Promise<{ id: number }> => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/customers`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Mijozni saqlashda xatolik.");
      }
      const data = (await res.json()) as { customer: { id: number } };
      await refreshActiveStore();
      return data.customer;
    }

    if (!snapshot) throw new Error('Ombor yuklanmagan.');
    const cust = {
      id: Date.now(),
      storeId: snapshot.store.id,
      name: payload.name.trim(),
      phone: payload.phone.trim(),
      notes: payload.notes?.trim() ?? '',
    };
    setSnapshot({ ...snapshot, customers: [...snapshot.customers, cust] });
    return cust;
  };

  const handleCompleteSale = async (payload: {
    customerId: number | null;
    branchId: number;
    discountUzs: string;
    notes: string;
    installment?: {
      isInstallment: boolean;
      months: number;
      dueDate: string;
      scheduleNote?: string;
    };
    items: Array<{
      variantId: number;
      quantity: number;
      discountUzs?: string;
      phoneUnitIds?: number[];
    }>;
    payments: Array<{ amount: string; currency: CurrencyCode; method: 'cash' | 'card' }>;
  }) => {
    if (!snapshot) return;
    const dbWarehouseId = snapshot.warehouses[0]?.id;

    if (authUser && activeStoreId) {
      const apiBody = {
        customerId: payload.customerId,
        warehouseId: dbWarehouseId,
        discountUzs: payload.discountUzs,
        notes: payload.notes,
        items: payload.items,
        payments: payload.payments,
      };
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/sales`, {
        method: 'POST',
        body: JSON.stringify(apiBody),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Sotuvni yakunlashda xatolik.');
      }
      const data = (await res.json()) as {
        sale: { id: number; invoiceNumber: string; totalAmountUzs: string; dueAmountUzs: string };
      };
      await refreshActiveStore();

      updateExtState(activeStoreId, (prev) => {
        const nextStock = { ...prev.branchVariantStock };
        const nextPhoneMeta = { ...prev.phoneMetaByUnitId };
        const nextMovs = [...prev.branchMovements];
        const nowIso = new Date().toISOString();

        for (const item of payload.items) {
          const vObj = snapshot.variants.find((vr) => vr.id === item.variantId);
          const curQty = vObj
            ? getBranchVariantQuantity(prev, payload.branchId, vObj)
            : nextStock[branchStockKey(payload.branchId, item.variantId)] ?? 0;
          nextStock[branchStockKey(payload.branchId, item.variantId)] = Math.max(0, curQty - item.quantity);
          nextMovs.unshift({
            id: `smov-${data.sale.id}-${item.variantId}`,
            branchId: payload.branchId,
            variantId: item.variantId,
            actionType: 'chiqim',
            quantityDelta: -item.quantity,
            notes: `POS Sotuv: ${data.sale.invoiceNumber}`,
            createdAt: nowIso,
          });
          for (const uid of item.phoneUnitIds ?? []) {
            const existingMeta = nextPhoneMeta[String(uid)] ?? {
              serialNumber: `SN-${String(uid).slice(-6)}`,
              warrantyMonths: 12,
            };
            nextPhoneMeta[String(uid)] = {
              ...existingMeta,
              warrantyStartsAt: nowIso,
              warrantyExpiresAt: computeWarrantyExpiry(nowIso, existingMeta.warrantyMonths),
            };
          }
        }

        const nextInstallments = { ...prev.installmentsBySaleId };
        if (payload.installment?.isInstallment && Number(data.sale.dueAmountUzs) > 0) {
          const months = Math.max(1, payload.installment.months);
          nextInstallments[String(data.sale.id)] = {
            saleId: data.sale.id,
            isInstallment: true,
            months,
            dueDate: payload.installment.dueDate,
            monthlyAmountUzs: roundUzs(new Decimal(data.sale.dueAmountUzs).div(months)).toFixed(2),
            scheduleNote: payload.installment.scheduleNote,
          };
        }

        return {
          ...prev,
          branchVariantStock: nextStock,
          phoneMetaByUnitId: nextPhoneMeta,
          branchMovements: nextMovs.slice(0, 80),
          saleBranchOverrides: {
            ...prev.saleBranchOverrides,
            [String(data.sale.id)]: payload.branchId,
          },
          installmentsBySaleId: nextInstallments,
        };
      });

      pushTelegramAlert(
        Number(data.sale.dueAmountUzs) > 0 ? 'debt' : 'sale',
        `Sotuv yakunlandi: ${data.sale.invoiceNumber}`,
        `Jami: ${formatUzs(data.sale.totalAmountUzs)} · Qarz: ${formatUzs(data.sale.dueAmountUzs)}`,
      );
      return;
    }

    const rate = snapshot.exchangeRate.rate;
    const whId = dbWarehouseId ?? 1;
    const nowIso = new Date().toISOString();
    const saleId = Date.now();
    const invoiceNumber = `SF-${String(saleId).slice(-6)}`;

    const lineInputs = payload.items.map((item) => {
      const v = snapshot.variants.find((vr) => vr.id === item.variantId);
      const p = v ? snapshot.products.find((pr) => pr.id === v.productId) : undefined;
      if (!v || !p) throw new Error('Mahsulot topilmadi.');

      const branchAvail = getBranchVariantQuantity(extState, payload.branchId, v);
      if (v.stockQuantity < item.quantity || branchAvail < item.quantity) {
        throw new Error(`Tanlangan filialda yetarli qoldiq yo'q: "${p.name}".`);
      }

      const sellConv =
        v.priceCurrency === 'USD'
          ? convertCurrency(v.sellingPriceUsd, 'USD', rate)
          : convertCurrency(v.sellingPriceUzs, 'UZS', rate);

      let unitCostUzs = v.costPriceUzs;
      let unitCostUsd = v.costPriceUsd;
      const unitIds = item.phoneUnitIds ?? [];
      if (p.productType === 'phone') {
        if (unitIds.length !== item.quantity) {
          throw new Error(`"${p.name}" uchun ${item.quantity} ta IMEI tanlanishi shart.`);
        }
        const matchedUnits = snapshot.phoneUnits.filter((u) => unitIds.includes(u.id));
        if (matchedUnits.some((u) => u.status !== 'in_stock')) {
          throw new Error('Tanlangan qurilmalardan biri omborda mavjud emas.');
        }
        const avgCostUzs = roundUzs(
          matchedUnits
            .reduce((acc, u) => acc.plus(u.costUzs), new Decimal(0))
            .div(matchedUnits.length),
        );
        const avgCostUsd = roundUsd(
          matchedUnits
            .reduce((acc, u) => acc.plus(u.costUsd), new Decimal(0))
            .div(matchedUnits.length),
        );
        unitCostUzs = avgCostUzs.toFixed(2);
        unitCostUsd = avgCostUsd.toFixed(2);
      }

      const lineDiscountNum = Math.max(0, Number(item.discountUzs ?? 0));

      return {
        variantId: v.id,
        quantity: item.quantity,
        unitPriceUzs: sellConv.amountUzs,
        unitPriceUsd: sellConv.amountUsd,
        unitCostUzs,
        unitCostUsd,
        lineDiscountUzs: roundUzs(lineDiscountNum).toFixed(2),
        phoneUnitIds: unitIds,
      };
    });

    const totals = calculateSaleTotals({
      items: lineInputs.map((l) => ({
        variantId: l.variantId,
        quantity: l.quantity,
        unitPriceUzs: l.unitPriceUzs,
        unitCostUzs: l.unitCostUzs,
        discountUzs: l.lineDiscountUzs,
      })),
      discountUzs: payload.discountUzs,
      payments: payload.payments,
      exchangeRate: rate,
      customerId: payload.customerId,
    });

    const soldUnitIds = new Set(lineInputs.flatMap((l) => l.phoneUnitIds));
    const soldQtyByVar = new Map(lineInputs.map((l) => [l.variantId, l.quantity]));

    const nextUnits = snapshot.phoneUnits.map((u) =>
      soldUnitIds.has(u.id) ? { ...u, status: 'sold' as const } : u,
    );
    const nextVariants = snapshot.variants.map((v) => {
      const q = soldQtyByVar.get(v.id) ?? 0;
      return q > 0 ? { ...v, stockQuantity: v.stockQuantity - q } : v;
    });

    const newSale = {
      id: saleId,
      storeId: snapshot.store.id,
      warehouseId: payload.branchId,
      customerId: payload.customerId,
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
      exchangeRate: rate,
      status: 'completed',
      notes: payload.notes,
      createdAt: nowIso,
      items: lineInputs.map((l, idx) => {
        const lineSubUzs = roundUzs(
          Decimal.max(0, new Decimal(l.unitPriceUzs).mul(l.quantity).minus(l.lineDiscountUzs)),
        );
        const lineSubUsd = roundUsd(lineSubUzs.div(rate));
        return {
          id: saleId + idx + 1,
          saleId,
          variantId: l.variantId,
          quantity: l.quantity,
          unitPriceUzs: l.unitPriceUzs,
          unitCostUzs: l.unitCostUzs,
          discountUzs: l.lineDiscountUzs,
          subtotalUzs: lineSubUzs.toFixed(2),
          unitPriceUsd: l.unitPriceUsd,
          unitCostUsd: l.unitCostUsd,
          subtotalUsd: lineSubUsd.toFixed(2),
          phoneUnitIds: l.phoneUnitIds,
        };
      }),
      payments: totals.convertedPayments.map((p, idx) => ({
        id: saleId + 100 + idx,
        saleId,
        customerId: payload.customerId,
        amount: p.originalAmount,
        currency: p.currency,
        amountUzs: p.amountUzs,
        amountUsd: p.amountUsd,
        exchangeRate: rate,
        paymentMethod: p.method,
        paymentDirection: 'incoming' as const,
        notes: `Chek ${invoiceNumber}`,
        createdAt: nowIso,
      })),
    };

    const newMovements = lineInputs.map((l, idx) => ({
      id: saleId + 300 + idx,
      storeId: snapshot.store.id,
      warehouseId: whId,
      variantId: l.variantId,
      phoneUnitId: l.phoneUnitIds[0] ?? null,
      movementType: 'sale_out',
      quantityDelta: -l.quantity,
      referenceType: 'sale',
      referenceId: saleId,
      notes: `Sotuv: ${invoiceNumber}`,
      createdAt: nowIso,
    }));

    const updated = recomputeSnapshotSummary({
      ...snapshot,
      variants: nextVariants,
      phoneUnits: nextUnits,
      sales: [newSale, ...snapshot.sales],
      stockMovements: [...newMovements, ...snapshot.stockMovements],
    });
    setSnapshot(updated);

    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      const nextPhoneMeta = { ...prev.phoneMetaByUnitId };
      const nextMovs = [...prev.branchMovements];

      for (const l of lineInputs) {
        const vObj = snapshot.variants.find((vr) => vr.id === l.variantId);
        const curQty = vObj
          ? getBranchVariantQuantity(prev, payload.branchId, vObj)
          : nextStock[branchStockKey(payload.branchId, l.variantId)] ?? 0;
        nextStock[branchStockKey(payload.branchId, l.variantId)] = Math.max(0, curQty - l.quantity);
        nextMovs.unshift({
          id: `smov-${saleId}-${l.variantId}`,
          branchId: payload.branchId,
          variantId: l.variantId,
          actionType: 'chiqim',
          quantityDelta: -l.quantity,
          notes: `POS Sotuv: ${invoiceNumber}`,
          createdAt: nowIso,
        });
        for (const uid of l.phoneUnitIds) {
          const existingMeta = nextPhoneMeta[String(uid)] ?? {
            serialNumber: `SN-${String(uid).slice(-6)}`,
            warrantyMonths: 12,
          };
          nextPhoneMeta[String(uid)] = {
            ...existingMeta,
            warrantyStartsAt: nowIso,
            warrantyExpiresAt: computeWarrantyExpiry(nowIso, existingMeta.warrantyMonths),
          };
        }
      }

      const nextInstallments = { ...prev.installmentsBySaleId };
      if (payload.installment?.isInstallment && Number(totals.dueAmountUzs) > 0) {
        const months = Math.max(1, payload.installment.months);
        nextInstallments[String(saleId)] = {
          saleId,
          isInstallment: true,
          months,
          dueDate: payload.installment.dueDate,
          monthlyAmountUzs: roundUzs(new Decimal(totals.dueAmountUzs).div(months)).toFixed(2),
          scheduleNote: payload.installment.scheduleNote,
        };
      }

      return {
        ...prev,
        branchVariantStock: nextStock,
        phoneMetaByUnitId: nextPhoneMeta,
        branchMovements: nextMovs.slice(0, 80),
        saleBranchOverrides: {
          ...prev.saleBranchOverrides,
          [String(saleId)]: payload.branchId,
        },
        installmentsBySaleId: nextInstallments,
      };
    });

    const profitNum = Number(totals.profitUzs);
    if (profitNum < 0) {
      pushTelegramAlert(
        'below_cost',
        `Ogohlantirish: Tannarxdan past sotuv (${invoiceNumber})`,
        `Jami: ${formatUzs(totals.totalAmountUzs)} · Zarar: ${formatUzs(profitNum)}`,
        updated,
      );
    } else if (Number(totals.dueAmountUzs) > 0) {
      pushTelegramAlert(
        'debt',
        `Qarzli sotuv: ${invoiceNumber}`,
        `Jami: ${formatUzs(totals.totalAmountUzs)} · To'landi: ${formatUzs(totals.paidAmountUzs)} · Qarz: ${formatUzs(totals.dueAmountUzs)}`,
        updated,
      );
    } else {
      pushTelegramAlert(
        'sale',
        `Sotuv: ${invoiceNumber}`,
        `Jami: ${formatUzs(totals.totalAmountUzs)} · Foyda: +${formatUzs(totals.profitUzs)}`,
        updated,
      );
    }

    if (updated.summary.lowStockCount > snapshot.summary.lowStockCount) {
      pushTelegramAlert(
        'low_stock',
        `Kam qoldiq ogohlantirishi (${updated.summary.lowStockCount} ta)`,
        updated.summary.lowStockVariants
          .slice(0, 3)
          .map((lv) => `${lv.productName}: ${lv.quantity} dona`)
          .join(', '),
        updated,
      );
    }
  };

  // Debt Repayment & Returns
  const handleRecordPayment = async (
    saleId: number,
    payload: { amount: string; currency: CurrencyCode; method: 'cash' | 'card'; notes?: string },
  ) => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/sales/${saleId}/payments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Qarz to'lovini saqlab bo'lmadi.");
      }
      await refreshActiveStore();
      pushTelegramAlert(
        'debt',
        "Qarz to'lovi qabul qilindi",
        `Summa: ${payload.amount} ${payload.currency} (${payload.method === 'cash' ? 'Naqd' : 'Karta'})`,
      );
      return;
    }

    if (!snapshot) return;
    const rate = snapshot.exchangeRate.rate;
    const payConv = convertCurrency(payload.amount, payload.currency, rate);
    const payUzs = new Decimal(payConv.amountUzs);
    if (payUzs.lte(0)) throw new Error("To'lov summasi musbat bo'lishi kerak.");

    const sale = snapshot.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Sotuv topilmadi.');
    const curDue = new Decimal(sale.dueAmountUzs);
    if (payUzs.gt(curDue)) throw new Error("To'lov summasi qolgan qarzdan oshib ketdi.");

    const newPaidUzs = roundUzs(new Decimal(sale.paidAmountUzs).plus(payUzs));
    const newDueUzs = roundUzs(curDue.minus(payUzs));
    const newPaidUsd = roundUsd(newPaidUzs.div(sale.exchangeRate));
    const newDueUsd = roundUsd(newDueUzs.div(sale.exchangeRate));

    const updated = recomputeSnapshotSummary({
      ...snapshot,
      sales: snapshot.sales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              paidAmountUzs: newPaidUzs.toFixed(2),
              dueAmountUzs: newDueUzs.toFixed(2),
              paidAmountUsd: newPaidUsd.toFixed(2),
              dueAmountUsd: newDueUsd.toFixed(2),
              payments: [
                {
                  id: Date.now(),
                  saleId: s.id,
                  customerId: s.customerId,
                  amount: payConv.originalAmount,
                  currency: payload.currency,
                  amountUzs: payConv.amountUzs,
                  amountUsd: payConv.amountUsd,
                  exchangeRate: rate,
                  paymentMethod: payload.method,
                  paymentDirection: 'incoming',
                  notes: payload.notes || "Qarz to'lovi",
                  createdAt: new Date().toISOString(),
                },
                ...s.payments,
              ],
            }
          : s,
      ),
    });
    setSnapshot(updated);
    pushTelegramAlert(
      'debt',
      `Qarz to'landi: ${sale.invoiceNumber}`,
      `Qabul qilindi: ${formatUzs(payConv.amountUzs)} · Qolgan qarz: ${formatUzs(newDueUzs.toFixed(2))}`,
      updated,
    );
  };

  const handleProcessReturn = async (
    saleId: number,
    payload: { reason: string; refundMethod: 'cash' | 'card' },
  ) => {
    if (!snapshot) return;
    const sale = snapshot.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Sotuv topilmadi.');

    const targetBranchId =
      extState.saleBranchOverrides[String(saleId)] ?? sale.warehouseId ?? extState.branches[0]?.id ?? 1;
    const nowIso = new Date().toISOString();

    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/sales/${saleId}/returns`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Sotuvni qaytarishda xatolik.');
      }
      await refreshActiveStore();

      updateExtState(activeStoreId, (prev) => {
        const nextStock = { ...prev.branchVariantStock };
        const nextPhoneMeta = { ...prev.phoneMetaByUnitId };
        const nextMovs = [...prev.branchMovements];
        for (const item of sale.items) {
          const vObj = snapshot.variants.find((vr) => vr.id === item.variantId);
          const curQty = vObj
            ? getBranchVariantQuantity(prev, targetBranchId, vObj)
            : nextStock[branchStockKey(targetBranchId, item.variantId)] ?? 0;
          nextStock[branchStockKey(targetBranchId, item.variantId)] = curQty + item.quantity;
          nextMovs.unshift({
            id: `rmov-${saleId}-${item.variantId}`,
            branchId: targetBranchId,
            variantId: item.variantId,
            actionType: 'kirim',
            quantityDelta: item.quantity,
            notes: `Qaytarish (${sale.invoiceNumber}): ${payload.reason}`,
            createdAt: nowIso,
          });
          for (const uid of item.phoneUnitIds) {
            const existing = nextPhoneMeta[String(uid)] ?? {
              serialNumber: `SN-${String(uid).slice(-6)}`,
              warrantyMonths: 12,
            };
            nextPhoneMeta[String(uid)] = {
              ...existing,
              returnReason: payload.reason,
              returnedAt: nowIso,
            };
          }
        }
        return {
          ...prev,
          branchVariantStock: nextStock,
          phoneMetaByUnitId: nextPhoneMeta,
          branchMovements: nextMovs.slice(0, 80),
        };
      });

      pushTelegramAlert('return', 'Sotuv qaytarildi', `Sabab: ${payload.reason}`);
      return;
    }

    if (sale.status === 'returned') throw new Error('Bu sotuv allaqachon qaytarilgan.');

    const rate = snapshot.exchangeRate.rate;
    const refundConv = convertCurrency(sale.paidAmountUzs, 'UZS', rate);
    const returnedUnitIds = new Set(sale.items.flatMap((i) => i.phoneUnitIds));
    const qtyByVar = new Map<number, number>();
    for (const i of sale.items) {
      qtyByVar.set(i.variantId, (qtyByVar.get(i.variantId) ?? 0) + i.quantity);
    }

    const updated = recomputeSnapshotSummary({
      ...snapshot,
      phoneUnits: snapshot.phoneUnits.map((u) =>
        returnedUnitIds.has(u.id) ? { ...u, status: 'returned' as const } : u,
      ),
      variants: snapshot.variants.map((v) => {
        const add = qtyByVar.get(v.id) ?? 0;
        return add > 0 ? { ...v, stockQuantity: v.stockQuantity + add } : v;
      }),
      sales: snapshot.sales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              status: 'returned',
              dueAmountUzs: '0.00',
              dueAmountUsd: '0.00',
              payments:
                Number(sale.paidAmountUzs) > 0
                  ? [
                      {
                        id: Date.now(),
                        saleId: s.id,
                        customerId: s.customerId,
                        amount: refundConv.originalAmount,
                        currency: 'UZS',
                        amountUzs: refundConv.amountUzs,
                        amountUsd: refundConv.amountUsd,
                        exchangeRate: rate,
                        paymentMethod: payload.refundMethod,
                        paymentDirection: 'refund',
                        notes: `Qaytarish: ${payload.reason}`,
                        createdAt: nowIso,
                      },
                      ...s.payments,
                    ]
                  : s.payments,
            }
          : s,
      ),
    });
    setSnapshot(updated);

    updateExtState(snapshot.store.id, (prev) => {
      const nextStock = { ...prev.branchVariantStock };
      const nextPhoneMeta = { ...prev.phoneMetaByUnitId };
      const nextMovs = [...prev.branchMovements];
      for (const item of sale.items) {
        const vObj = snapshot.variants.find((vr) => vr.id === item.variantId);
        const curQty = vObj
          ? getBranchVariantQuantity(prev, targetBranchId, vObj)
          : nextStock[branchStockKey(targetBranchId, item.variantId)] ?? 0;
        nextStock[branchStockKey(targetBranchId, item.variantId)] = curQty + item.quantity;
        nextMovs.unshift({
          id: `rmov-${saleId}-${item.variantId}`,
          branchId: targetBranchId,
          variantId: item.variantId,
          actionType: 'kirim',
          quantityDelta: item.quantity,
          notes: `Qaytarish (${sale.invoiceNumber}): ${payload.reason}`,
          createdAt: nowIso,
        });
        for (const uid of item.phoneUnitIds) {
          const existing = nextPhoneMeta[String(uid)] ?? {
            serialNumber: `SN-${String(uid).slice(-6)}`,
            warrantyMonths: 12,
          };
          nextPhoneMeta[String(uid)] = {
            ...existing,
            returnReason: payload.reason,
            returnedAt: nowIso,
          };
        }
      }
      return {
        ...prev,
        branchVariantStock: nextStock,
        phoneMetaByUnitId: nextPhoneMeta,
        branchMovements: nextMovs.slice(0, 80),
      };
    });

    pushTelegramAlert(
      'return',
      `Qaytarish: ${sale.invoiceNumber}`,
      `Summa: ${formatUzs(refundConv.amountUzs)} · Sabab: ${payload.reason}`,
      updated,
    );
  };

  // Service & Trade-in handlers
  const handleCreateServiceOrder = (
    order: Omit<ServiceOrder, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (!snapshot) return;
    const nowIso = new Date().toISOString();
    const nextOrder: ServiceOrder = {
      ...order,
      id: `srv-${Date.now()}`,
      ticketNumber: `SRV-${String(Date.now()).slice(-4)}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    updateExtState(snapshot.store.id, (prev) => ({
      ...prev,
      serviceOrders: [nextOrder, ...prev.serviceOrders],
    }));
  };

  const handleUpdateServiceStatus = (orderId: string, status: ServiceTicketStatus) => {
    if (!snapshot) return;
    const nowIso = new Date().toISOString();
    updateExtState(snapshot.store.id, (prev) => ({
      ...prev,
      serviceOrders: prev.serviceOrders.map((o) =>
        o.id === orderId ? { ...o, status, updatedAt: nowIso } : o,
      ),
    }));
  };

  const handleCreateTradeIn = (
    record: Omit<TradeInRecord, 'id' | 'code' | 'status' | 'createdAt'>,
  ) => {
    if (!snapshot) return;
    const existingImeiSet = new Set(
      snapshot.phoneUnits.flatMap((u) => u.imeis.map((i) => i.imei.trim())),
    );
    if (existingImeiSet.has(record.imei1.trim())) {
      throw new Error(`Bu IMEI (${record.imei1}) omborda allaqachon ro‘yxatda mavjud.`);
    }
    const nextRecord: TradeInRecord = {
      ...record,
      id: `ti-${Date.now()}`,
      code: `TI-${String(Date.now()).slice(-4)}`,
      status: 'qabul_qilingan',
      createdAt: new Date().toISOString(),
    };
    updateExtState(snapshot.store.id, (prev) => ({
      ...prev,
      tradeIns: [nextRecord, ...prev.tradeIns],
    }));
  };

  const handleMoveTradeInToResale = async (tradeInId: string) => {
    if (!snapshot) return;
    const record = extState.tradeIns.find((t) => t.id === tradeInId);
    if (!record || record.status === 'sotuvga_chiqarilgan') return;

    const costBasisUzs = record.appraisedValueUzs + record.refurbishCostUzs;
    const matchedBrand =
      snapshot.brands.find((b) =>
        b.name.toLowerCase().includes(record.brandName.trim().toLowerCase()),
      ) ?? snapshot.brands[0];
    const phoneCategory =
      snapshot.categories.find(
        (c) =>
          c.name.toLowerCase().includes('smart') ||
          c.name.toLowerCase().includes('telefon'),
      ) ?? snapshot.categories[0];

    if (!matchedBrand || !phoneCategory) {
      throw new Error('Smartfon kategoriyasi yoki brend topilmadi.');
    }

    const existingVariant = snapshot.variants.find((v) => {
      const prod = snapshot.products.find((p) => p.id === v.productId);
      return (
        prod?.productType === 'phone' &&
        v.model.toLowerCase() === record.deviceModel.toLowerCase() &&
        v.storage.toLowerCase() === record.storage.toLowerCase() &&
        v.color.toLowerCase() === record.color.toLowerCase()
      );
    });

    let targetVariantId = existingVariant?.id;
    if (!targetVariantId) {
      const skuSuffix = String(Date.now()).slice(-4);
      targetVariantId = await createProductInternal({
        name: `${record.deviceModel} (Trade-in)`,
        categoryId: phoneCategory.id,
        brandId: matchedBrand.id,
        productType: 'phone',
        sku: `TI-${record.brandName.slice(0, 3).toUpperCase()}-${skuSuffix}`,
        color: record.color,
        model: record.deviceModel,
        storage: record.storage,
        compatibleModel: record.deviceModel,
        unit: 'dona',
        costPrice: String(costBasisUzs),
        sellingPrice: String(record.targetResalePriceUzs),
        priceCurrency: 'UZS',
        minStock: 1,
      });
    }

    let supplierId = snapshot.suppliers[0]?.id;
    if (!supplierId) {
      await handleCreateSupplier({
        name: 'Trade-in (Mijozlardan qabul)',
        phone: '+998 90 000 00 00',
        address: 'Do‘kon ichki Trade-in',
      });
      throw new Error("Ta'minotchi ro‘yxati yangilandi. Qayta urinib ko‘ring.");
    }

    await handleCreatePurchase({
      supplierId,
      branchId: record.branchId,
      currency: 'UZS',
      invoiceNumber: record.code,
      notes: `Trade-in orqali qayta sotuvga kirim (${record.customerName})`,
      sourceType: 'trade_in',
      items: [
        {
          variantId: targetVariantId,
          quantity: 1,
          unitCost: String(costBasisUzs),
          imeis: [
            {
              imei1: record.imei1,
              imei2: record.imei2,
              serialNumber: record.serialNumber,
              warrantyMonths: record.warrantyMonths,
              conditionNotes: `Trade-in (${record.cosmeticGrade}, Batareya ${record.batteryHealth}%) · ${record.conditionNotes}`,
            },
          ],
        },
      ],
    });

    updateExtState(snapshot.store.id, (prev) => ({
      ...prev,
      tradeIns: prev.tradeIns.map((t) =>
        t.id === tradeInId
          ? {
              ...t,
              status: 'sotuvga_chiqarilgan',
              linkedVariantId: targetVariantId,
            }
          : t,
      ),
    }));
  };

  // Expenses, FX & Settings
  const handleCreateExpense = async (payload: {
    title: string;
    category: string;
    amount: string;
    currency: CurrencyCode;
    expenseDate: string;
  }) => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/expenses`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Xarajatni saqlashda xatolik.');
      }
      await refreshActiveStore();
      return;
    }

    if (!snapshot) return;
    const rate = snapshot.exchangeRate.rate;
    const conv = convertCurrency(payload.amount, payload.currency, rate);
    setSnapshot(
      recomputeSnapshotSummary({
        ...snapshot,
        expenses: [
          {
            id: Date.now(),
            storeId: snapshot.store.id,
            title: payload.title,
            category: payload.category,
            originalAmount: conv.originalAmount,
            originalCurrency: payload.currency,
            exchangeRate: rate,
            amountUzs: conv.amountUzs,
            amountUsd: conv.amountUsd,
            expenseDate: payload.expenseDate,
            createdAt: new Date().toISOString(),
          },
          ...snapshot.expenses,
        ],
      }),
    );
  };

  const handleSyncCbuRate = async () => {
    if (!authUser) {
      setAuthModalOpen(true);
      throw new Error('CBU.uz kursini yangilash uchun avval tizimga kiring.');
    }
    setFxSyncing(true);
    try {
      const res = await authFetch('/api/v1/exchange-rates/sync-cbu', { method: 'POST' });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Kursni sinxronlab bo‘lmadi.');
      }
      await refreshActiveStore();
    } finally {
      setFxSyncing(false);
    }
  };

  const handleSetManualRate = async (rate: string) => {
    if (authUser) {
      const res = await authFetch('/api/v1/exchange-rates', {
        method: 'POST',
        body: JSON.stringify({ rate }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || "Kursni o'rnatishda xatolik.");
      }
      await refreshActiveStore();
      return;
    }
    if (!snapshot) return;
    const clean = new Decimal(rate);
    if (!clean.isFinite() || clean.lte(0)) throw new Error("Noto'g'ri kurs.");
    setSnapshot({
      ...snapshot,
      exchangeRate: {
        ...snapshot.exchangeRate,
        rate: clean.toFixed(2),
        source: 'Manual (Demo)',
        fetchedAt: new Date().toISOString(),
        isStale: false,
      },
    });
  };

  const handleUpdateStoreSettings = async (payload: {
    name: string;
    phone: string;
    address: string;
    telegramChatId: string;
    telegramNotifications: boolean;
  }) => {
    if (authUser && activeStoreId) {
      const res = await authFetch(`/api/v1/stores/${activeStoreId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error || 'Sozlamalarni saqlashda xatolik.');
      }
      await refreshActiveStore();
      return;
    }
    if (!snapshot) return;
    setSnapshot({
      ...snapshot,
      store: { ...snapshot.store, ...payload },
    });
  };

  const handleAddTeamMember = async (payload: {
    email: string;
    name: string;
    role: StoreRole;
  }) => {
    if (!authUser || !activeStoreId) {
      setAuthModalOpen(true);
      throw new Error("Xodim qo'shish uchun tizimga kiring.");
    }
    const res = await authFetch(`/api/v1/stores/${activeStoreId}/team`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(b.error || "Xodim qo'shishda xatolik.");
    }
    const data = (await res.json()) as { team: TeamMember[] };
    setTeam(data.team);
  };

  const handleUpdateTeamRole = async (memberId: number, role: StoreRole) => {
    if (!authUser || !activeStoreId) return;
    const res = await authFetch(`/api/v1/stores/${activeStoreId}/team/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(b.error || "Rolni o'zgartirishda xatolik.");
    }
    const data = (await res.json()) as { team: TeamMember[] };
    setTeam(data.team);
  };

  const buildTelegramSummary = useCallback(() => {
    if (!snapshot) return;
    const activeBranchName =
      extState.branches.find((b) => b.id === activeBranchId)?.name ?? 'Markaziy filial';
    const text = [
      `📊 MOBILESTORE PRO / StockFlow — ${snapshot.store.name} (${activeBranchName})`,
      `💱 Kurs: 1 USD = ${formatUzs(snapshot.exchangeRate.rate)}`,
      `🧾 Savdolar: ${snapshot.summary.salesCount} chek · Tushum: ${formatUzs(snapshot.summary.totalRevenueUzs)}`,
      `📈 Yalpi foyda: ${formatUzs(snapshot.summary.grossProfitUzs)} · Sof foyda: ${formatUzs(snapshot.summary.netProfitUzs)}`,
      `💳 Mijozlar qarzi: ${formatUzs(snapshot.summary.totalReceivablesUzs)}`,
      `📱 Ombordagi smartfonlar: ${snapshot.summary.phonesInStock} dona`,
      `🔧 Faol servis buyurtmalari: ${extState.serviceOrders.filter((s) => s.status !== 'topshirildi').length} ta`,
      `⚠️ Kam qoldiq: ${snapshot.summary.lowStockCount} ta variant`,
    ].join('\n');
    setTelegramPreview(text);
    pushTelegramAlert('summary', 'Kunlik Telegram xulosasi', text, snapshot);
  }, [snapshot, extState.branches, extState.serviceOrders, activeBranchId, pushTelegramAlert]);

  const activeNavMeta = useMemo(
    () => NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0],
    [activeTab],
  );

  const activeBranchObj = useMemo(
    () => extState.branches.find((b) => b.id === activeBranchId) ?? extState.branches[0],
    [extState.branches, activeBranchId],
  );

  const canAccessActiveTab = canWorkspaceAccess(workspaceRole, activeNavMeta);

  const activeServiceCount = useMemo(
    () => extState.serviceOrders.filter((s) => s.status !== 'topshirildi').length,
    [extState.serviceOrders],
  );

  const renderSidebarNav = (onSelect?: () => void) => (
    <nav aria-label="MOBILESTORE PRO asosiy menyu" className="space-y-5 px-3 py-4">
      {NAV_SECTIONS.map((section) => {
        const items = NAV_ITEMS.filter((i) => i.section === section);
        return (
          <div key={section}>
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {section}
            </div>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const allowed = canWorkspaceAccess(workspaceRole, item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      onSelect?.();
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-sky-600 text-white shadow-xs'
                        : allowed
                          ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                          : 'text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'phones' && snapshot && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-sky-100' : 'text-slate-400'
                        }`}
                      >
                        {snapshot.summary.phonesInStock}
                      </span>
                    )}
                    {item.id === 'service' && activeServiceCount > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-sky-100' : 'text-amber-700'
                        }`}
                      >
                        {activeServiceCount}
                      </span>
                    )}
                    {item.id === 'sales' && snapshot && Number(snapshot.summary.totalReceivablesUzs) > 0 && (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          active ? 'bg-amber-300' : 'bg-amber-500'
                        }`}
                        title="Qarzdorlik mavjud"
                      />
                    )}
                    {item.id === 'telegram' && telegramAlerts.length > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-sky-100' : 'text-sky-700'
                        }`}
                      >
                        {telegramAlerts.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:shrink-0">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white font-display text-sm font-bold shrink-0">
              MP
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-bold text-slate-900">
                MOBILESTORE PRO
              </div>
              <div className="truncate text-[11px] text-slate-500">
                StockFlow · {snapshot?.store.name ?? 'CosmoTech'}
              </div>
            </div>
          </div>
        </div>

        {/* Store Tenant & Branch Switcher */}
        <div className="border-b border-slate-200 px-3 py-3 bg-slate-50/70 space-y-2.5">
          <div>
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span className="flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                Do‘kon (store_id: <span className="font-mono tabular-nums">{snapshot?.store.id ?? '—'}</span>)
              </span>
              {authUser && (
                <button
                  type="button"
                  onClick={() => setNewStoreOpen(true)}
                  className="inline-flex items-center gap-0.5 text-sky-700 hover:underline font-semibold"
                >
                  <Plus className="h-3 w-3" />
                  Yangi
                </button>
              )}
            </div>
            {stores.length > 1 ? (
              <select
                aria-label="Faol do'konni tanlash"
                value={activeStoreId ?? ''}
                onChange={(e) => handleSwitchStore(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {stores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} (#{st.id})
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-1 flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                <span className="font-semibold text-slate-900 truncate">
                  {snapshot?.store.name ?? 'CosmoTech'}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {snapshot?.store.timezone ?? 'Asia/Tashkent'}
                </span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="sidebar-branch-select" className="block text-[11px] font-medium text-slate-500">
              Faol filial
            </label>
            <select
              id="sidebar-branch-select"
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
            >
              {extState.branches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">{renderSidebarNav()}</div>

        {/* Role & Auth Footer */}
        <div className="border-t border-slate-200 p-3 space-y-2 bg-slate-50/60">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-700 min-w-0">
              <Shield className="h-3.5 w-3.5 text-sky-600 shrink-0" />
              <span className="font-semibold truncate">{WORKSPACE_ROLE_LABELS[workspaceRole]}</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {authUser ? 'Baza' : 'Demo'}
            </span>
          </div>

          {!authUser && (
            <select
              aria-label="Demo rolini tanlash"
              value={workspaceRole}
              onChange={(e) => handleSelectWorkspaceRole(e.target.value as WorkspaceRole)}
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
            >
              {(Object.keys(WORKSPACE_ROLE_LABELS) as WorkspaceRole[]).map((r) => (
                <option key={r} value={r}>
                  Rol: {WORKSPACE_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          )}

          {authUser ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900">{authUser.name}</div>
                <div className="truncate text-[11px] text-slate-500">{authUser.email}</div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await logoutAccount();
                  await loadDemoOrUserStore(null);
                }}
                title="Chiqish"
                aria-label="Hisobdan chiqish"
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              Xodim kirishi / Baza
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Context Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menyuni ochish"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-700 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-bold text-slate-900">
                {activeNavMeta.label}
              </h1>
              <p className="truncate text-xs text-slate-500">
                {snapshot?.store.name ?? 'CosmoTech'} · {activeBranchObj?.name ?? 'Markaziy filial'} ·{' '}
                {WORKSPACE_ROLE_LABELS[workspaceRole]} ·{' '}
                <span className="font-mono">{snapshot?.store.timezone ?? 'Asia/Tashkent'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {snapshot && (
              <div
                className={`hidden sm:flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs ${
                  snapshot.exchangeRate.isStale
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <span className="font-mono font-semibold tabular-nums">
                  1 USD = {formatUzs(snapshot.exchangeRate.rate)}
                </span>
                {snapshot.exchangeRate.isStale && (
                  <button
                    type="button"
                    disabled={fxSyncing}
                    onClick={() => handleSyncCbuRate().catch(() => {})}
                    className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                  >
                    <RefreshCw className={`h-3 w-3 ${fxSyncing ? 'animate-spin' : ''}`} />
                    Yangilash
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Kassa (POS)</span>
            </button>
          </div>
        </header>

        {/* Stale FX & Error Banners */}
        <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 lg:px-6 space-y-2">
          {snapshot?.exchangeRate.isStale && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Valyuta kursi 24 soatdan eski (
                  <span className="font-mono tabular-nums">
                    1 USD = {formatUzs(snapshot.exchangeRate.rate)}
                  </span>
                  ). Yangi sotuv va kirimlar uchun CBU.uz kursini yangilang.
                </span>
              </div>
              <button
                type="button"
                disabled={fxSyncing}
                onClick={() =>
                  handleSyncCbuRate().catch((err) =>
                    setErrorBanner(err instanceof Error ? err.message : 'Kurs yangilanmadi.'),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                <RefreshCw className={`h-3 w-3 ${fxSyncing ? 'animate-spin' : ''}`} />
                CBU.uz dan yangilash
              </button>
            </div>
          )}

          {!authUser && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-2 text-xs text-sky-900">
              <span>
                <strong>CosmoTech Demo rejimidasiz:</strong> Barcha POS, IMEI, filial, servis va Trade-in amallarini sinab ko‘rishingiz mumkin. Bazada doimiy saqlash uchun tizimga kiring.
              </span>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="font-semibold text-sky-700 hover:underline whitespace-nowrap"
              >
                Xodim kirishi →
              </button>
            </div>
          )}

          {errorBanner && (
            <div
              role="alert"
              className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
            >
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-red-600 hover:text-red-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Workspace Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 lg:px-6">
          {loading || !snapshot ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-32 rounded-lg border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
          ) : !canAccessActiveTab ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-8 text-center space-y-2">
              <Shield className="mx-auto h-7 w-7 text-amber-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Ruxsat cheklangan ({WORKSPACE_ROLE_LABELS[workspaceRole]})
              </h2>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Sizning joriy rolingiz ushbu bo‘limni boshqarish uchun yetarli huquqqa ega emas.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="mt-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Dashboardga qaytish
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  snapshot={snapshot}
                  branches={extState.branches}
                  saleBranchOverrides={extState.saleBranchOverrides}
                  serviceOrders={extState.serviceOrders}
                  tradeIns={extState.tradeIns}
                  onNavigate={(tab) => setActiveTab(tab as ErpModuleTab)}
                  onSendTelegramTest={buildTelegramSummary}
                  telegramPreview={telegramPreview}
                />
              )}

              {activeTab === 'pos' && (
                <PosView
                  snapshot={snapshot}
                  branches={extState.branches}
                  activeBranchId={activeBranchId}
                  onSelectBranch={setActiveBranchId}
                  branchVariantStock={extState.branchVariantStock}
                  phoneMetaByUnitId={extState.phoneMetaByUnitId}
                  accessoryMetaByVariantId={extState.accessoryMetaByVariantId}
                  onCompleteSale={handleCompleteSale}
                  onCreateCustomer={handleCreateCustomer}
                />
              )}

              {(activeTab === 'products' || activeTab === 'warehouse') && (
                <CatalogInventoryView
                  snapshot={snapshot}
                  branches={extState.branches}
                  activeBranchId={activeBranchId}
                  branchVariantStock={extState.branchVariantStock}
                  accessoryMetaByVariantId={extState.accessoryMetaByVariantId}
                  phoneMetaByUnitId={extState.phoneMetaByUnitId}
                  branchMovements={extState.branchMovements}
                  initialSection={activeTab === 'warehouse' ? 'warehouse' : 'catalog'}
                  onCreateProduct={handleCreateProduct}
                  onWarehouseOperation={handleWarehouseOperation}
                  onCreateCategory={handleCreateCategory}
                  onCreateBrand={handleCreateBrand}
                />
              )}

              {activeTab === 'phones' && (
                <PhonesImeiView
                  snapshot={snapshot}
                  branches={extState.branches}
                  phoneMetaByUnitId={extState.phoneMetaByUnitId}
                />
              )}

              {activeTab === 'service' && (
                <ServiceTradeInView
                  snapshot={snapshot}
                  branches={extState.branches}
                  activeBranchId={activeBranchId}
                  serviceOrders={extState.serviceOrders}
                  tradeIns={extState.tradeIns}
                  phoneMetaByUnitId={extState.phoneMetaByUnitId}
                  onCreateServiceOrder={handleCreateServiceOrder}
                  onUpdateServiceStatus={handleUpdateServiceStatus}
                  onCreateTradeIn={handleCreateTradeIn}
                  onMoveTradeInToResale={handleMoveTradeInToResale}
                />
              )}

              {(activeTab === 'sales' || activeTab === 'customers') && (
                <SalesDebtView
                  snapshot={snapshot}
                  branches={extState.branches}
                  installmentsBySaleId={extState.installmentsBySaleId}
                  saleBranchOverrides={extState.saleBranchOverrides}
                  initialSection={activeTab === 'customers' ? 'customers' : 'sales'}
                  onRecordPayment={handleRecordPayment}
                  onProcessReturn={handleProcessReturn}
                  onCreateCustomer={handleCreateCustomer}
                />
              )}

              {activeTab === 'purchases' && (
                <PurchasesView
                  snapshot={snapshot}
                  branches={extState.branches}
                  activeBranchId={activeBranchId}
                  onCreatePurchase={handleCreatePurchase}
                  onCreateSupplier={handleCreateSupplier}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsExpensesView
                  snapshot={snapshot}
                  branches={extState.branches}
                  saleBranchOverrides={extState.saleBranchOverrides}
                  onCreateExpense={handleCreateExpense}
                />
              )}

              {activeTab === 'telegram' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
                    <div>
                      <div className="flex items-center gap-2">
                        <Send className="h-4 w-4 text-sky-600" />
                        <h2 className="font-display text-base font-semibold text-slate-900">
                          Telegram bildirishnomalar markazi
                        </h2>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Chat ID:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {snapshot.store.telegramChatId || 'Kiritilmagan'}
                        </span>{' '}
                        · Holati:{' '}
                        <span
                          className={
                            snapshot.store.telegramNotifications
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-amber-700'
                          }
                        >
                          {snapshot.store.telegramNotifications ? 'Yoqilgan' : "O'chirilgan"}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={buildTelegramSummary}
                        className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Kunlik hisobot yuborish
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('settings')}
                        className="rounded-md border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Chat ID sozlash
                      </button>
                    </div>
                  </div>

                  {telegramPreview && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-sky-900">
                        <CheckCircle2 className="h-4 w-4 text-sky-600" />
                        Oxirgi shakllantirilgan xabar matni
                      </div>
                      <pre className="mt-2 whitespace-pre-wrap rounded-md border border-sky-100 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-800">
                        {telegramPreview}
                      </pre>
                    </div>
                  )}

                  <div className="rounded-lg border border-slate-200 bg-white p-5">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Do‘kon voqealari va triggerlar jurnali
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Sotuv, tannarxdan past narx, yangi qarz, qarz to‘lovi, qaytarish, kirim va kam qoldiq voqealari avtomatik qayd etiladi.
                    </p>
                    {telegramAlerts.length === 0 ? (
                      <div className="mt-4 rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                        Hozircha voqealar yo‘q. Yuqoridagi tugma orqali hisobot yuboring yoki POS/Kirim amaliyotini bajaring.
                      </div>
                    ) : (
                      <ul className="mt-4 divide-y divide-slate-100">
                        {telegramAlerts.map((al) => (
                          <li key={al.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                            <div>
                              <div className="font-semibold text-slate-900">{al.title}</div>
                              <div className="mt-0.5 whitespace-pre-wrap font-mono text-[11px] text-slate-600">
                                {al.body}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                  al.delivered
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {al.delivered ? 'Yuborildi' : 'Logda saqlandi'}
                              </span>
                              <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                                {new Date(al.createdAt).toLocaleTimeString('uz-UZ')}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  snapshot={snapshot}
                  team={team}
                  branches={extState.branches}
                  activeRole={activeRole}
                  workspaceRole={workspaceRole}
                  onSelectWorkspaceRole={handleSelectWorkspaceRole}
                  isAuthenticated={Boolean(authUser)}
                  onSyncCbuRate={handleSyncCbuRate}
                  onSetManualRate={handleSetManualRate}
                  onUpdateStoreSettings={handleUpdateStoreSettings}
                  onAddTeamMember={handleAddTeamMember}
                  onUpdateTeamRole={handleUpdateTeamRole}
                  onCreateBranch={handleCreateBranch}
                  onCreateStore={handleCreateStore}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-full flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-display text-sm font-bold text-slate-900">
                MOBILESTORE PRO · {snapshot?.store.name ?? 'CosmoTech'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Menyuni yopish"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-slate-200 px-3 py-2.5 bg-slate-50">
              <label htmlFor="mobile-branch-select" className="block text-[11px] font-medium text-slate-500">
                Faol filial
              </label>
              <select
                id="mobile-branch-select"
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                {extState.branches.map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderSidebarNav(() => setMobileMenuOpen(false))}
            </div>
            <div className="border-t border-slate-200 p-3 space-y-2">
              {!authUser && (
                <select
                  aria-label="Demo rolini tanlash"
                  value={workspaceRole}
                  onChange={(e) => handleSelectWorkspaceRole(e.target.value as WorkspaceRole)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700"
                >
                  {(Object.keys(WORKSPACE_ROLE_LABELS) as WorkspaceRole[]).map((r) => (
                    <option key={r} value={r}>
                      Rol: {WORKSPACE_ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              )}
              {authUser ? (
                <button
                  type="button"
                  onClick={async () => {
                    await logoutAccount();
                    await loadDemoOrUserStore(null);
                    setMobileMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 py-2 text-xs font-semibold text-slate-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Chiqish ({authUser.name})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 py-2 text-xs font-semibold text-white"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Xodim kirishi
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create New Isolated Store Modal */}
      <Modal
        open={newStoreOpen}
        onClose={() => setNewStoreOpen(false)}
        title="Yangi do‘kon yaratish (Multi-tenant)"
        subtitle="Har bir do‘kon alohida store_id bilan ombor, IMEI, savdo va mijozlarni izolyatsiya qiladi."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newStoreName.trim()) return;
            setNewStoreBusy(true);
            try {
              await handleCreateStore({
                name: newStoreName.trim(),
                phone: newStorePhone.trim(),
                address: newStoreAddress.trim(),
              });
              setNewStoreName('');
              setNewStorePhone('');
              setNewStoreAddress('');
              setNewStoreOpen(false);
            } catch (err) {
              setErrorBanner(err instanceof Error ? err.message : "Do'kon yaratilmadi.");
            } finally {
              setNewStoreBusy(false);
            }
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="new-st-name" className="block text-xs font-medium text-slate-700">
              Do‘kon nomi *
            </label>
            <input
              id="new-st-name"
              required
              value={newStoreName}
              onChange={(e) => setNewStoreName(e.target.value)}
              placeholder="Masalan: CosmoTech Chilonzor"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-st-phone" className="block text-xs font-medium text-slate-700">
              Telefon
            </label>
            <input
              id="new-st-phone"
              value={newStorePhone}
              onChange={(e) => setNewStorePhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-st-addr" className="block text-xs font-medium text-slate-700">
              Manzil
            </label>
            <input
              id="new-st-addr"
              value={newStoreAddress}
              onChange={(e) => setNewStoreAddress(e.target.value)}
              placeholder="Toshkent sh., Chilonzor tumani"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewStoreOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={newStoreBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {newStoreBusy ? 'Yaratilmoqda...' : 'Do‘kon yaratish'}
            </button>
          </div>
        </form>
      </Modal>

      {/* PostgreSQL Auth Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={async (user) => {
          await loadDemoOrUserStore(user);
        }}
      />
    </div>
  );
}
