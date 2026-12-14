import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Send,
  ShoppingBag,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { formatUsd, formatUzs } from '../lib/currency';
import {
  computeFinancialAnalytics,
  type BranchItem,
  type ServiceOrder,
  type TradeInRecord,
} from '../lib/erp-extensions';
import { evaluateProfitStatus } from '../lib/stock-logic';
import type { StoreSnapshot } from '../types/stockflow';

interface DashboardViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  saleBranchOverrides: Record<string, number>;
  serviceOrders: ServiceOrder[];
  tradeIns: TradeInRecord[];
  onNavigate: (tab: string) => void;
  onSendTelegramTest: () => void;
  telegramPreview: string | null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  snapshot,
  branches,
  saleBranchOverrides,
  serviceOrders,
  tradeIns,
  onNavigate,
  onSendTelegramTest,
  telegramPreview,
}) => {
  const { summary, sales, stockMovements, variants, products, customers, exchangeRate } = snapshot;

  const productById = new Map(products.map((p) => [p.id, p]));
  const variantById = new Map(variants.map((v) => [v.id, v]));
  const customerById = new Map(customers.map((c) => [c.id, c]));

  const rate = Number(exchangeRate.rate) || 12850;
  const grossProfitUsd = Number(summary.grossProfitUzs) / rate;
  const netProfitUsd = Number(summary.netProfitUzs) / rate;

  const analytics = useMemo(
    () =>
      computeFinancialAnalytics({
        sales,
        products,
        variants,
        branches,
        saleBranchOverrides,
      }),
    [sales, products, variants, branches, saleBranchOverrides],
  );

  // Distinguish Revenue vs Cash Collected & Product Mix
  let phoneSalesUzs = 0;
  let accessorySalesUzs = 0;
  let cashCollectedUzs = 0;
  for (const s of sales) {
    for (const p of s.payments) {
      if (p.paymentDirection === 'incoming') {
        cashCollectedUzs += Number(p.amountUzs);
      }
    }
    if (s.status === 'cancelled' || s.status === 'returned') continue;
    for (const item of s.items) {
      const v = variantById.get(item.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      if (p?.productType === 'phone') {
        phoneSalesUzs += Number(item.subtotalUzs);
      } else {
        accessorySalesUzs += Number(item.subtotalUzs);
      }
    }
  }
  const totalCatSales = Math.max(1, phoneSalesUzs + accessorySalesUzs);
  const phoneSharePct = Math.round((phoneSalesUzs / totalCatSales) * 100);
  const accSharePct = 100 - phoneSharePct;

  const activeServiceCount = serviceOrders.filter((s) => s.status !== 'topshirildi').length;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Umumiy tushum ({summary.salesCount} chek)</span>
            <ShoppingBag className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatUzs(summary.totalRevenueUzs)}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            Tannarx (COGS): {formatUzs(analytics.cogsUzs)} · {formatUsd(summary.totalRevenueUsd)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Sof foyda (Xarajatlardan keyin)</span>
            <ArrowUpRight
              className={`h-4 w-4 ${
                Number(summary.netProfitUzs) >= 0 ? 'text-emerald-600' : 'text-red-600'
              }`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
              Number(summary.netProfitUzs) >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatUzs(summary.netProfitUzs)}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            Yalpi: {formatUzs(summary.grossProfitUzs)} ({formatUsd(netProfitUsd)} sof)
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Kassaga tushgan / Qarzlar</span>
            <ArrowDownRight className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-amber-700 tabular-nums">
            {formatUzs(summary.totalReceivablesUzs)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span className="font-mono tabular-nums">Tushgan: {formatUzs(cashCollectedUzs)}</span>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="font-medium text-sky-700 hover:underline"
            >
              Qarzlarni ko‘rish
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>IMEI · Servis · Trade-in</span>
            <Smartphone className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {summary.phonesInStock} dona
          </div>
          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="font-mono text-slate-500 tabular-nums">
              Ta’mir: {activeServiceCount} · Trade-in: {tradeIns.length}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('service')}
              className="font-medium text-sky-700 hover:underline"
            >
              Servis
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Recent Sales + Low Stock & Telegram */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                So‘nggi sotuvlar va cheklar
              </h2>
              <p className="text-xs text-slate-500">
                Har bir chek o‘sha vaqtdagi tarixiy kurs va tannarx nusxasi bilan saqlanadi
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="rounded-md bg-sky-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0"
            >
              Kassani ochish
            </button>
          </div>

          {sales.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Hozircha sotuvlar mavjud emas. Yangi sotuv yaratish uchun kassaga o‘ting.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="pb-2.5 pr-4">Chek №</th>
                    <th className="pb-2.5 pr-4">Mijoz</th>
                    <th className="pb-2.5 pr-4 text-right">Jami (UZS)</th>
                    <th className="pb-2.5 pr-4 text-right">Foyda / Zarar</th>
                    <th className="pb-2.5 pr-4 text-right">Qarz</th>
                    <th className="pb-2.5 text-right">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.slice(0, 6).map((sale) => {
                    const cust = sale.customerId ? customerById.get(sale.customerId) : null;
                    const dueNum = Number(sale.dueAmountUzs);
                    const costUzs = sale.items.reduce(
                      (acc, si) => acc + Number(si.unitCostUzs) * si.quantity,
                      0,
                    );
                    const pnl = evaluateProfitStatus(sale.totalAmountUzs, costUzs);

                    return (
                      <tr key={sale.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-mono text-xs font-medium text-slate-900 tabular-nums">
                          {sale.invoiceNumber}
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {cust ? cust.name : 'Naqd mijoz'}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                          {formatUzs(sale.totalAmountUzs)}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                          {sale.status === 'returned' ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={
                                pnl.isBelowCost
                                  ? 'font-semibold text-red-700'
                                  : 'font-medium text-emerald-700'
                              }
                            >
                              {Number(pnl.profitUzs) > 0 ? '+' : ''}
                              {formatUzs(pnl.profitUzs)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                          {dueNum > 0 ? (
                            <span className="font-medium text-amber-700">{formatUzs(dueNum)}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 text-right text-xs font-medium">
                          {sale.status === 'returned' ? (
                            <span className="text-red-700">Qaytarilgan</span>
                          ) : dueNum > 0 ? (
                            <span className="text-amber-700">Qisman qarz</span>
                          ) : (
                            <span className="text-emerald-700">To‘langan</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Sales Mix Progress */}
          <div className="mt-6 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Savdo tarkibi: Smartfonlar ({phoneSharePct}%) · Aksessuarlar ({accSharePct}%)
              </span>
              <span className="font-mono tabular-nums">Yalpi foyda: {formatUsd(grossProfitUsd)}</span>
            </div>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-sm bg-slate-100">
              <div className="bg-sky-600 transition-all" style={{ width: `${phoneSharePct}%` }} />
              <div className="bg-slate-400 transition-all" style={{ width: `${accSharePct}%` }} />
            </div>
          </div>
        </div>

        {/* Right Column: Low Stock + Service/Telegram */}
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Kam qolgan mahsulotlar
              </h2>
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </div>
            {summary.lowStockVariants.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Barcha mahsulotlar minimal qoldiq me’yoridan yuqori.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {summary.lowStockVariants.map((item) => (
                  <li key={item.variantId} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-slate-900">{item.productName}</div>
                      <div className="truncate text-slate-500 font-mono tabular-nums">
                        {item.sku} · min {item.minStock} ta
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-red-700 tabular-nums shrink-0">
                      {item.quantity} ta
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="mt-3 w-full rounded-md border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              Yangi kirim yaratish
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Telegram hisobot xabarnomasi
              </h2>
              <Send className="h-4 w-4 text-sky-600" />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
              Kunlik savdo, kassa tushumi va kam qolgan IMEI/aksessuarlar bo‘yicha Telegram botga tezkor xulosa yuborish.
            </p>
            <button
              type="button"
              onClick={onSendTelegramTest}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-sky-200 bg-sky-50 py-2 text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100"
            >
              <Send className="h-3.5 w-3.5" />
              Telegram xabarnomani shakllantirish
            </button>
            {telegramPreview && (
              <pre className="mt-3 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
                {telegramPreview}
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* Branch Breakdown & Top Selling Items */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Filiallar kesimida natijalar
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              Batafsil hisobot
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 pr-3">Filial</th>
                  <th className="pb-2 pr-3 text-right">Chek</th>
                  <th className="pb-2 pr-3 text-right">Tushum</th>
                  <th className="pb-2 text-right">Yalpi foyda</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.branchBreakdown.map((b) => (
                  <tr key={b.branchId}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{b.branchName}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{b.salesCount}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatUzs(b.revenueUzs)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                      {formatUzs(b.grossProfitUzs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Eng ko‘p sotilgan mahsulotlar (Top)
              </h2>
            </div>
          </div>
          {analytics.topItems.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">Hali sotuvlar qayd etilmagan.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="pb-2 pr-3">Mahsulot</th>
                    <th className="pb-2 pr-3 text-right">Soni</th>
                    <th className="pb-2 pr-3 text-right">Tushum</th>
                    <th className="pb-2 text-right">Foyda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.topItems.slice(0, 5).map((item) => (
                    <tr key={item.variantId}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{item.productName}</div>
                        <div className="font-mono text-[11px] text-slate-400">{item.sku}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {item.unitsSold}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {formatUzs(item.revenueUzs)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatUzs(item.profitUzs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent Stock Movements */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Oxirgi ombor harakatlari jurnali
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('warehouse')}
            className="text-xs font-medium text-sky-700 hover:underline"
          >
            Barcha harakatlar
          </button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 pr-4">Mahsulot</th>
                <th className="pb-2 pr-4">Harakat turi</th>
                <th className="pb-2 pr-4">Izoh</th>
                <th className="pb-2 text-right">Miqdor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockMovements.slice(0, 6).map((m) => {
                const variant = variantById.get(m.variantId);
                const prod = variant ? productById.get(variant.productId) : undefined;
                const typeLabel =
                  m.movementType === 'purchase_in'
                    ? 'Kirim'
                    : m.movementType === 'sale_out'
                      ? 'Sotuv'
                      : m.movementType === 'return_in'
                        ? 'Qaytarish'
                        : 'Tuzatish';
                return (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      {prod?.name ?? 'Mahsulot'} ·{' '}
                      <span className="font-mono font-normal text-slate-500">{variant?.sku}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{typeLabel}</td>
                    <td className="py-2.5 pr-4 text-slate-500">{m.notes}</td>
                    <td
                      className={`py-2.5 text-right font-mono font-medium tabular-nums ${
                        m.quantityDelta > 0 ? 'text-emerald-700' : 'text-slate-800'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
