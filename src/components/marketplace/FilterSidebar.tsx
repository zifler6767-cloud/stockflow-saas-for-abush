import React from 'react';
import { Bookmark, RotateCcw } from 'lucide-react';
import { CONDITION_CATEGORIES, SELLER_TYPES } from '../../lib/marketplace-logic';
import type { ConditionCategory, MarketplaceFilterState, SellerType } from '../../types/stockflow';

interface FilterSidebarProps {
  filters: MarketplaceFilterState;
  savedCount?: number;
  activeFilterCount?: number;
  onChange: (next: MarketplaceFilterState) => void;
  onReset: () => void;
}

export const FilterSidebar: React.FC<FilterSidebarProps> = ({
  filters,
  savedCount = 0,
  activeFilterCount = 0,
  onChange,
  onReset,
}) => {
  const update = <K extends keyof MarketplaceFilterState>(key: K, val: MarketplaceFilterState[K]) => {
    onChange({ ...filters, [key]: val });
  };

  return (
    <aside className="space-y-5 rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-bold text-slate-900">Filtrlar</h2>
          {activeFilterCount > 0 && (
            <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-700 tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3" />
          Tozalash
        </button>
      </div>

      {/* Holati */}
      <div>
        <div className="text-xs font-semibold text-slate-800 mb-2">Qurilma holati</div>
        <div className="space-y-1.5">
          {(['Barchasi', ...CONDITION_CATEGORIES] as Array<ConditionCategory | 'Barchasi'>).map((cond) => (
            <label key={cond} className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
              <input
                type="radio"
                name="mp-condition"
                checked={filters.condition === cond}
                onChange={() => update('condition', cond)}
                className="h-3.5 w-3.5 accent-sky-600"
              />
              <span>{cond}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Sotuvchi turi */}
      <div className="border-t border-slate-100 pt-4">
        <div className="text-xs font-semibold text-slate-800 mb-2">Sotuvchi turi</div>
        <div className="space-y-1.5">
          {(['Barchasi', ...SELLER_TYPES] as Array<SellerType | 'Barchasi'>).map((st) => (
            <label key={st} className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
              <input
                type="radio"
                name="mp-seller-type"
                checked={filters.sellerType === st}
                onChange={() => update('sellerType', st)}
                className="h-3.5 w-3.5 accent-sky-600"
              />
              <span>{st}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Narx oralig'i */}
      <div className="border-t border-slate-100 pt-4">
        <div className="text-xs font-semibold text-slate-800 mb-2">Narx oralig‘i (so‘m)</div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="min-price" className="sr-only">Minimal narx</label>
            <input
              id="min-price"
              type="number"
              min="0"
              placeholder="Dan"
              value={filters.minPriceUzs}
              onChange={(e) => update('minPriceUzs', e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-sky-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="max-price" className="sr-only">Maksimal narx</label>
            <input
              id="max-price"
              type="number"
              min="0"
              placeholder="Gacha"
              value={filters.maxPriceUzs}
              onChange={(e) => update('maxPriceUzs', e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-sky-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Batareya sig'imi */}
      <div className="border-t border-slate-100 pt-4">
        <label htmlFor="min-battery" className="block text-xs font-semibold text-slate-800 mb-2">
          Minimal batareya holati
        </label>
        <select
          id="min-battery"
          value={filters.minBattery}
          onChange={(e) => update('minBattery', e.target.value)}
          className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-sky-600 focus:bg-white focus:outline-none"
        >
          <option value="">Barchasi</option>
          <option value="80">80% va undan yuqori</option>
          <option value="85">85% va undan yuqori</option>
          <option value="90">90% va undan yuqori</option>
          <option value="95">95% va undan yuqori</option>
        </select>
      </div>

      {/* Qo'shimcha shartlar */}
      <div className="border-t border-slate-100 pt-4 space-y-2.5">
        <div className="text-xs font-semibold text-slate-800">Qo‘shimcha shartlar</div>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.onlyImeiRegistered}
            onChange={(e) => update('onlyImeiRegistered', e.target.checked)}
            className="h-3.5 w-3.5 accent-sky-600"
          />
          <span>IMEI ro‘yxatdan o‘tgan</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.onlyAcceptsOffers}
            onChange={(e) => update('onlyAcceptsOffers', e.target.checked)}
            className="h-3.5 w-3.5 accent-sky-600"
          />
          <span>Taklif yuborish ochiq</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.onlyInstallment}
            onChange={(e) => update('onlyInstallment', e.target.checked)}
            className="h-3.5 w-3.5 accent-sky-600"
          />
          <span>Muddatli to‘lov mavjud</span>
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-slate-700">
          <span className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(filters.onlySaved)}
              onChange={(e) => update('onlySaved', e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span className="inline-flex items-center gap-1">
              <Bookmark className="h-3 w-3 text-sky-600" />
              Faqat saqlanganlar
            </span>
          </span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">{savedCount}</span>
        </label>
      </div>
    </aside>
  );
};
