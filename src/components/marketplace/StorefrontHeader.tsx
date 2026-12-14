import React from 'react';
import {
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { CONDITION_CATEGORIES } from '../../lib/marketplace-logic';
import type { ConditionCategory } from '../../types/stockflow';

export type MarketplaceTab = 'bozor' | 'xabarlar' | 'kabinet';

interface StorefrontHeaderProps {
  activeTab: MarketplaceTab;
  onChangeTab: (tab: MarketplaceTab) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  selectedCondition: ConditionCategory | 'Barchasi';
  onConditionChange: (val: ConditionCategory | 'Barchasi') => void;
  onOpenUpload: () => void;
  unreadThreadCount: number;
  pendingModerationCount: number;
  userDisplayName: string | null;
  userRoleLabel?: string | null;
  userPhotoUrl: string | null;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const StorefrontHeader: React.FC<StorefrontHeaderProps> = ({
  activeTab,
  onChangeTab,
  searchQuery,
  onSearchChange,
  selectedCondition,
  onConditionChange,
  onOpenUpload,
  unreadThreadCount,
  pendingModerationCount,
  userDisplayName,
  userRoleLabel,
  userPhotoUrl,
  isAuthenticated,
  onSignIn,
  onSignOut,
}) => {
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab !== 'bozor') {
      onChangeTab('bozor');
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-[1400px] px-4 lg:px-6">
        {/* Top Row: Brand, Nav & Primary Actions */}
        <div className="flex h-14 items-center justify-between gap-3">
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => onChangeTab('bozor')}
              className="flex items-center gap-2 text-left shrink-0 focus-visible:outline-2 focus-visible:outline-sky-600 rounded"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-sky-600 text-white">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                StockFlow Bozor
              </span>
            </button>

            <nav className="hidden md:flex items-center gap-1" aria-label="Asosiy bo‘limlar">
              <button
                type="button"
                onClick={() => onChangeTab('bozor')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'bozor'
                    ? 'bg-sky-50 text-sky-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                Bozor
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('xabarlar')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'xabarlar'
                    ? 'bg-sky-50 text-sky-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Xabarlar
                {unreadThreadCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-sky-700">
                    ({unreadThreadCount})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('kabinet')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'kabinet'
                    ? 'bg-sky-50 text-sky-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Store className="h-3.5 w-3.5" />
                Sotuvchi kabineti
                {pendingModerationCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-amber-700">
                    ({pendingModerationCount})
                  </span>
                )}
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              E’lon joylashtirish
            </button>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1">
                  {userPhotoUrl && (
                    <img
                      src={userPhotoUrl}
                      alt={userDisplayName || 'Profil'}
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded object-cover"
                    />
                  )}
                  <div className="leading-tight">
                    <div className="text-xs font-semibold text-slate-900 max-w-[120px] truncate">
                      {userDisplayName || 'Foydalanuvchi'}
                    </div>
                    {userRoleLabel && (
                      <div className="text-[10px] font-medium text-sky-700">{userRoleLabel}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Hisobdan chiqish"
                  title="Chiqish"
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chiqish</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                aria-label="Kirish yoki ro‘yxatdan o‘tish"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 text-sky-600" />
                <span className="hidden sm:inline">Kirish / Ro‘yxatdan o‘tish</span>
                <span className="sm:hidden">Kirish</span>
              </button>
            )}
          </div>
        </div>

        {/* eBay-style Search Bar Row + Mobile Nav Switcher */}
        <div className="flex flex-col gap-2.5 border-t border-slate-100 py-2.5 sm:flex-row sm:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 items-center gap-0 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  if (activeTab !== 'bozor') onChangeTab('bozor');
                }}
                placeholder="Qurilma, model, rang yoki shahar bo‘yicha qidirish..."
                aria-label="Bozordan qidirish"
                className="h-10 w-full rounded-l-md border border-r-0 border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              aria-label="Holat bo‘yicha tanlash"
              value={selectedCondition}
              onChange={(e) => {
                onConditionChange(e.target.value as ConditionCategory | 'Barchasi');
                if (activeTab !== 'bozor') onChangeTab('bozor');
              }}
              className="hidden sm:block h-10 border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none shrink-0"
            >
              <option value="Barchasi">Barcha holatlar</option>
              {CONDITION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="h-10 rounded-r-md bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Qidirish
            </button>
          </form>

          {/* Mobile Tabs */}
          <div className="flex md:hidden items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                ['bozor', 'Bozor'],
                ['xabarlar', unreadThreadCount > 0 ? `Xabarlar (${unreadThreadCount})` : 'Xabarlar'],
                ['kabinet', 'Sotuvchi kabineti'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeTab(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
};
