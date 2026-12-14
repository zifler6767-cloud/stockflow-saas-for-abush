import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Download,
  FileText,
  Plus,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { formatUsd, formatUzs } from '../lib/currency';
import {
  buildSalesCsv,
  computeFinancialAnalytics,
  type BranchItem,
} from '../lib/erp-extensions';
import { evaluateProfitStatus } from '../lib/stock-logic';
import type { CurrencyCode, StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';

interface ReportsExpensesViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  saleBranchOverrides: Record<string, number>;
  onCreateExpense: (payload: {
    title: string;
    category: string;
    amount: string;
    currency: CurrencyCode;
    expenseDate: string;
  }) => Promise<void>;
}

export const ReportsExpensesView: React.FC<ReportsExpensesViewProps> = ({
  snapshot,
  branches,
  saleBranchOverrides,
  onCreateExpense,
}) => {
  const { summary, expenses, auditLogs, sales, products, variants, store } = snapshot;

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Ijara');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('UZS');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expSubmitting, setExpSubmitting] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount) return;
    setExpError(null);
    setExpSubmitting(true);
    try {
      await onCreateExpense({
        title: title.trim(),
        category,
        amount,
        currency,
        expenseDate,
      });
      setTitle('');
      setAmount('');
      setExpenseModalOpen(false);
    } catch (err) {
      setExpError(err instanceof Error ? err.message : 'Xarajatni saqlashda xatolik.');
    } finally {
      setExpSubmitting(false);
    }
  };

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

  // Distinguish Revenue, COGS, Profit, Cash Collected, and Receivables
  const { cashTotal, cardTotal, cashCollectedTotal, belowCostSales } = useMemo(() => {
    let cash = 0;
    let card = 0;
    const flagged: Array<{
      invoiceNumber: string;
      totalUzs: string;
      costUzs: number;
      profitUzs: string;
      marginPct: number;
    }> = [];

    for (const s of sales) {
      for (const p of s.payments) {
        if (p.paymentDirection === 'incoming') {
          if (p.paymentMethod === 'cash') cash += Number(p.amountUzs);
          else card += Number(p.amountUzs);
        }
      }
      if (s.status !== 'cancelled' && s.status !== 'returned') {
        const costUzs = s.items.reduce((acc, i) => acc + Number(i.unitCostUzs) * i.quantity, 0);
        const evalRes = evaluateProfitStatus(s.totalAmountUzs, costUzs);
        if (evalRes.isBelowCost || evalRes.isLowMargin) {
          flagged.push({
            invoiceNumber: s.invoiceNumber,
            totalUzs: s.totalAmountUzs,
            costUzs,
            profitUzs: evalRes.profitUzs,
            marginPct: evalRes.marginPct,
          });
        }
      }
    }
    return {
      cashTotal: cash,
      cardTotal: card,
      cashCollectedTotal: cash + card,
      belowCostSales: flagged,
    };
  }, [sales]);

  const handleExportCsv = () => {
    const csv = buildSalesCsv(sales, branches, saleBranchOverrides);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${store.slug || 'cosmotech'}-hisobot-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const reportPayload = {
      exportedAt: new Date().toISOString(),
      store: { id: store.id, name: store.name, timezone: store.timezone },
      summary: {
        ...summary,
        cogsUzs: analytics.cogsUzs,
        cashCollectedUzs: cashCollectedTotal,
      },
      branchBreakdown: analytics.branchBreakdown,
      topItems: analytics.topItems,
      expenses,
    };
    const blob = new Blob([JSON.stringify(reportPayload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${store.slug || 'cosmotech'}-hisobot-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Moliyaviy tahlil, COGS va Filiallar hisoboti
          </h2>
          <p className="text-xs text-slate-500">
            Tushum, sotilgan tovarlar tannarxi (COGS), xarajatlar, yalpi va sof foyda hamda eksport
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV eksport
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            JSON hisobot
          </button>
        </div>
      </div>

      {/* Financial P&L vs COGS vs Cash Collected Overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Jami tushum (Revenue)</div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {formatUzs(summary.totalRevenueUzs)}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {formatUsd(summary.totalRevenueUsd)} ({summary.salesCount} chek)
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Sotilgan tovar tannarxi (COGS)</div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-slate-800 tabular-nums">
            {formatUzs(analytics.cogsUzs)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Tarixiy unit_cost yig‘indisi</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Yalpi foyda (Gross)</div>
          <div
            className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${
              Number(summary.grossProfitUzs) >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatUzs(summary.grossProfitUzs)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Tushum - COGS</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Sof foyda (Net)</div>
          <div
            className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${
              Number(summary.netProfitUzs) >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatUzs(summary.netProfitUzs)}
          </div>
          <div className="mt-1 text-xs text-red-700 font-mono tabular-nums">
            Xarajat: -{formatUzs(summary.totalExpensesUzs)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Kassaga tushgan pul</div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-sky-700 tabular-nums">
            {formatUzs(cashCollectedTotal)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
            Naqd: {formatUzs(cashTotal)} · Karta: {formatUzs(cardTotal)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Mijozlar qarzi (Due)</div>
          <div className="mt-1.5 font-mono text-lg font-semibold text-amber-700 tabular-nums">
            {formatUzs(summary.totalReceivablesUzs)}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {formatUsd(summary.totalReceivablesUsd)}
          </div>
        </div>
      </div>

      {belowCostSales.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-red-900">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <span>Tannarxdan past yoki past marjali sotuvlar ({belowCostSales.length} ta)</span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {belowCostSales.map((b) => (
              <div
                key={b.invoiceNumber}
                className="rounded border border-red-200 bg-white px-3 py-2 text-xs font-mono tabular-nums"
              >
                <div className="font-semibold text-slate-900">{b.invoiceNumber}</div>
                <div className="text-slate-600">
                  Sotuv: {formatUzs(b.totalUzs)} · Tannarx: {formatUzs(b.costUzs)}
                </div>
                <div className="font-semibold text-red-700">
                  Natija: {formatUzs(b.profitUzs)} ({b.marginPct}%)
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Branch Breakdown & Top Items */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building2 className="h-4 w-4 text-slate-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Filiallar kesimida moliyaviy ko‘rsatkichlar
            </h3>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 pr-3">Filial</th>
                  <th className="pb-2 pr-3 text-right">Chek</th>
                  <th className="pb-2 pr-3 text-right">Tushum</th>
                  <th className="pb-2 pr-3 text-right">COGS</th>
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
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-500 tabular-nums">
                      {formatUzs(b.cogsUzs)}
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
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <TrendingUp className="h-4 w-4 text-slate-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Top sotilgan mahsulotlar (Tushum va Foyda)
            </h3>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 pr-3">Mahsulot</th>
                  <th className="pb-2 pr-3 text-right">Miqdor</th>
                  <th className="pb-2 pr-3 text-right">Tushum</th>
                  <th className="pb-2 text-right">Foyda</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.topItems.slice(0, 8).map((item) => (
                  <tr key={item.variantId}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{item.productName}</div>
                      <div className="font-mono text-[11px] text-slate-400">{item.sku}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{item.unitsSold}</td>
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
        </div>
      </div>

      {/* Expenses & Audit Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Xarajatlar ({expenses.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setExpError(null);
                setExpenseModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Xarajat qo‘shish
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 pr-3">Nomi</th>
                  <th className="pb-2 pr-3">Sana</th>
                  <th className="pb-2 text-right">Summa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{ex.title}</div>
                      <div className="text-[11px] text-slate-500">{ex.category}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500 tabular-nums">
                      {ex.expenseDate}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      <div className="font-medium text-slate-900">{formatUzs(ex.amountUzs)}</div>
                      <div className="text-[11px] text-slate-400">{formatUsd(ex.amountUsd)}</div>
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
              <ShieldCheck className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Audit jurnali (Xavfsizlik va harakatlar)
              </h3>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {auditLogs.map((log) => (
              <li key={log.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-700">{log.action}</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString('uz-UZ')}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-600">{log.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Add Expense Modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Yangi xarajat kiritish"
      >
        <form onSubmit={handleSubmitExpense} className="space-y-4">
          <div>
            <label htmlFor="exp-title" className="block text-xs font-medium text-slate-700">
              Xarajat nomi
            </label>
            <input
              id="exp-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: Kuryer yetkazib berish xizmati"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-700">
                Kategoriya
              </label>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="Ijara">Ijara</option>
                <option value="Ish haqi">Ish haqi</option>
                <option value="Logistika">Logistika</option>
                <option value="Marketing">Marketing</option>
                <option value="Kommunal">Kommunal</option>
                <option value="Boshqa">Boshqa</option>
              </select>
            </div>
            <div>
              <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700">
                Sana
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="exp-amt" className="block text-xs font-medium text-slate-700">
                Summa
              </label>
              <input
                id="exp-amt"
                type="number"
                min="1"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="exp-curr" className="block text-xs font-medium text-slate-700">
                Valyuta
              </label>
              <select
                id="exp-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>
          {expError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {expError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={expSubmitting}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {expSubmitting ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
