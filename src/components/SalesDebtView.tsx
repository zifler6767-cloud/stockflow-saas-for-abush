import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CreditCard, RotateCcw, Search, UserPlus, Users } from 'lucide-react';
import { formatUsd, formatUzs } from '../lib/currency';
import type { BranchItem, InstallmentPlanMeta } from '../lib/erp-extensions';
import { evaluateProfitStatus } from '../lib/stock-logic';
import type { CurrencyCode, Customer, Sale, StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';

interface SalesDebtViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  installmentsBySaleId: Record<string, InstallmentPlanMeta>;
  saleBranchOverrides: Record<string, number>;
  initialSection?: 'sales' | 'customers';
  onRecordPayment: (
    saleId: number,
    payload: { amount: string; currency: CurrencyCode; method: 'cash' | 'card'; notes?: string },
  ) => Promise<void>;
  onProcessReturn: (
    saleId: number,
    payload: { reason: string; refundMethod: 'cash' | 'card' },
  ) => Promise<void>;
  onCreateCustomer?: (payload: {
    name: string;
    phone: string;
    notes?: string;
  }) => Promise<{ id: number }>;
}

export const SalesDebtView: React.FC<SalesDebtViewProps> = ({
  snapshot,
  branches,
  installmentsBySaleId,
  saleBranchOverrides,
  initialSection = 'sales',
  onRecordPayment,
  onProcessReturn,
  onCreateCustomer,
}) => {
  const { sales, customers, variants, products } = snapshot;
  const [section, setSection] = useState<'sales' | 'customers'>(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [filter, setFilter] = useState<'all' | 'debt' | 'installment' | 'returned'>('all');
  const [custSearch, setCustSearch] = useState('');

  const [paySale, setPaySale] = useState<Sale | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>('UZS');
  const [payMethod, setPayMethod] = useState<'cash' | 'card'>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'card'>('cash');
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustNotes, setNewCustNotes] = useState('');
  const [custBusy, setCustBusy] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const branchNameById = useMemo(
    () => new Map(branches.map((b) => [b.id, b.name])),
    [branches],
  );

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const inst = installmentsBySaleId[String(s.id)];
      if (filter === 'debt') return Number(s.dueAmountUzs) > 0 && s.status !== 'returned';
      if (filter === 'installment')
        return Boolean(inst?.isInstallment) && Number(s.dueAmountUzs) > 0 && s.status !== 'returned';
      if (filter === 'returned') return s.status === 'returned';
      return true;
    });
  }, [sales, filter, installmentsBySaleId]);

  const customerStats = useMemo(() => {
    const stats = new Map<
      number,
      { orders: number; totalUzs: number; paidUzs: number; debtUzs: number }
    >();
    for (const s of sales) {
      if (!s.customerId || s.status === 'cancelled') continue;
      const cur = stats.get(s.customerId) ?? { orders: 0, totalUzs: 0, paidUzs: 0, debtUzs: 0 };
      cur.orders += 1;
      if (s.status !== 'returned') {
        cur.totalUzs += Number(s.totalAmountUzs);
        cur.paidUzs += Number(s.paidAmountUzs);
        cur.debtUzs += Number(s.dueAmountUzs);
      }
      stats.set(s.customerId, cur);
    }
    return stats;
  }, [sales]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.notes && c.notes.toLowerCase().includes(q)),
    );
  }, [customers, custSearch]);

  const selectedCustomerSales = useMemo(() => {
    if (!selectedCustomer) return [];
    return sales.filter((s) => s.customerId === selectedCustomer.id);
  }, [selectedCustomer, sales]);

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySale) return;
    setPayError(null);
    setPayBusy(true);
    try {
      await onRecordPayment(paySale.id, {
        amount: payAmount,
        currency: payCurrency,
        method: payMethod,
        notes: payNotes.trim() || "Qarz / muddatli to'lov",
      });
      setPaySale(null);
      setPayAmount('');
      setPayNotes('');
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "To'lovda xatolik.");
    } finally {
      setPayBusy(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnSale) return;
    setReturnError(null);
    setReturnBusy(true);
    try {
      await onProcessReturn(returnSale.id, {
        reason: returnReason.trim(),
        refundMethod,
      });
      setReturnSale(null);
      setReturnReason('');
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : 'Qaytarishda xatolik.');
    } finally {
      setReturnBusy(false);
    }
  };

  const handleCreateCustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateCustomer || !newCustName.trim() || !newCustPhone.trim()) return;
    setCustError(null);
    setCustBusy(true);
    try {
      await onCreateCustomer({
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
        notes: newCustNotes.trim(),
      });
      setNewCustName('');
      setNewCustPhone('');
      setNewCustNotes('');
      setNewCustOpen(false);
    } catch (err) {
      setCustError(err instanceof Error ? err.message : 'Mijozni saqlashda xatolik.');
    } finally {
      setCustBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSection('sales')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'sales'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sotuvlar va Qarzlar ({sales.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('customers')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'customers'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mijozlar daftari ({customers.length})
            </button>
          </div>

          <p className="text-xs text-slate-500 hidden md:block">
            To‘lovlar qo‘shilganda eski yozuvlar o‘chirilmaydi; har bir chek filial va foyda bilan saqlanadi
          </p>
        </div>

        {section === 'sales' ? (
          <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
            {(
              [
                ['all', 'Barcha savdolar'],
                ['debt', 'Qarzli savdolar'],
                ['installment', 'Muddatli to‘lov'],
                ['returned', 'Qaytarilganlar'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Mijoz ismi yoki telefon..."
                aria-label="Mijoz qidirish"
                className="rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>
            {onCreateCustomer && (
              <button
                type="button"
                onClick={() => {
                  setCustError(null);
                  setNewCustOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Yangi mijoz
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sales Table */}
      {section === 'sales' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Chek, filial va to‘lov tarixi</th>
                  <th className="px-4 py-3">Mijoz</th>
                  <th className="px-4 py-3 text-right">Jami / Tannarx</th>
                  <th className="px-4 py-3 text-right">Foyda / Zarar</th>
                  <th className="px-4 py-3 text-right">To‘langan</th>
                  <th className="px-4 py-3 text-right">Qarz / Muddat</th>
                  <th className="px-4 py-3 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((sale) => {
                  const cust = sale.customerId ? customerById.get(sale.customerId) : null;
                  const due = Number(sale.dueAmountUzs);
                  const saleCostUzs = sale.items.reduce(
                    (acc, si) => acc + Number(si.unitCostUzs) * si.quantity,
                    0,
                  );
                  const pnl = evaluateProfitStatus(sale.totalAmountUzs, saleCostUzs);
                  const inst = installmentsBySaleId[String(sale.id)];
                  const branchId = saleBranchOverrides[String(sale.id)] ?? sale.warehouseId;
                  const branchName = branchNameById.get(branchId) ?? `Filial #${branchId}`;
                  const itemNames = sale.items
                    .map((si) => {
                      const v = variantById.get(si.variantId);
                      const p = v ? productById.get(v.productId) : undefined;
                      return `${p?.name ?? 'Mahsulot'} ×${si.quantity}`;
                    })
                    .join(', ');

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {sale.invoiceNumber}{' '}
                          <span className="font-sans font-normal text-slate-500">
                            · {branchName}
                          </span>{' '}
                          <span className="font-normal text-slate-400">
                            · 1 USD = {formatUzs(sale.exchangeRate)}
                          </span>
                          {sale.status === 'returned' && (
                            <span className="ml-1.5 font-sans font-semibold text-red-700">
                              · Qaytarilgan
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 max-w-xs truncate">{itemNames}</div>
                        {sale.payments.length > 0 && (
                          <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
                            {sale.payments
                              .map(
                                (p) =>
                                  `${p.paymentDirection === 'refund' ? 'Qaytarish' : p.paymentMethod === 'cash' ? 'Naqd' : 'Karta'}: ${formatUzs(p.amountUzs)}`,
                              )
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {cust ? (
                          <button
                            type="button"
                            onClick={() => setSelectedCustomer(cust)}
                            className="text-left hover:underline"
                          >
                            <div className="font-medium text-slate-900">{cust.name}</div>
                            <div className="font-mono text-slate-500 tabular-nums">{cust.phone}</div>
                          </button>
                        ) : (
                          <span className="text-slate-400">Naqd mijoz</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatUzs(sale.totalAmountUzs)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Tannarx: {formatUzs(saleCostUzs)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {sale.status === 'returned' ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div>
                            <span
                              className={
                                pnl.isBelowCost
                                  ? 'font-semibold text-red-700'
                                  : pnl.status === 'break_even'
                                    ? 'text-slate-600'
                                    : 'font-semibold text-emerald-700'
                              }
                            >
                              {Number(pnl.profitUzs) > 0 ? '+' : ''}
                              {formatUzs(pnl.profitUzs)}
                            </span>
                            <div
                              className={`text-[11px] ${
                                pnl.isBelowCost ? 'font-semibold text-red-600' : 'text-slate-400'
                              }`}
                            >
                              {pnl.isBelowCost
                                ? `Zarar (${pnl.marginPct}%)`
                                : `${pnl.marginPct}% marja`}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                        <div>{formatUzs(sale.paidAmountUzs)}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatUsd(sale.paidAmountUsd)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {due > 0 ? (
                          <div>
                            <span className="font-semibold text-amber-700">{formatUzs(due)}</span>
                            {inst && (
                              <div className="mt-0.5 flex items-center justify-end gap-1 font-sans text-[11px] text-amber-800">
                                <CalendarClock className="h-3 w-3" />
                                <span className="font-mono tabular-nums">
                                  {inst.isInstallment ? `${inst.months} oy · ` : ''}
                                  {inst.dueDate}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">0 so‘m</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {due > 0 && sale.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaySale(sale);
                                setPayAmount(
                                  inst?.isInstallment && Number(inst.monthlyAmountUzs) < due
                                    ? String(Math.round(Number(inst.monthlyAmountUzs)))
                                    : String(Math.round(due)),
                                );
                                setPayError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100 whitespace-nowrap"
                            >
                              <CreditCard className="h-3 w-3" />
                              Qarz to‘lash
                            </button>
                          )}
                          {sale.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReturnSale(sale);
                                setReturnError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Qaytarish
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customers Directory */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Mijozlar va ularning qarz balansi
            </h3>
            <p className="text-xs text-slate-500">
              Mijoz qatorini bosib barcha cheklar va qarz to‘lov tarixini ko‘ring
            </p>
          </div>
          <Users className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 pr-4">Mijoz</th>
                <th className="pb-2 pr-4">Telefon</th>
                <th className="pb-2 pr-4">Izoh</th>
                <th className="pb-2 pr-4 text-right">Cheklar</th>
                <th className="pb-2 pr-4 text-right">Jami savdo</th>
                <th className="pb-2 pr-4 text-right">To‘langan</th>
                <th className="pb-2 text-right">Joriy qarz</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.map((c) => {
                const st = customerStats.get(c.id) ?? {
                  orders: 0,
                  totalUzs: 0,
                  paidUzs: 0,
                  debtUzs: 0,
                };
                return (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedCustomer(c)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{c.name}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600 tabular-nums">{c.phone}</td>
                    <td className="py-2.5 pr-4 text-slate-500 max-w-xs truncate">
                      {c.notes || '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{st.orders}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {formatUzs(st.totalUzs)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-emerald-700 tabular-nums">
                      {formatUzs(st.paidUzs)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                        st.debtUzs > 0 ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {formatUzs(st.debtUzs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Ledger Modal */}
      <Modal
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer ? `${selectedCustomer.name} — Mijoz kartochkasi` : ''}
        subtitle={selectedCustomer ? `${selectedCustomer.phone} · ${selectedCustomer.notes || 'Izohsiz'}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {selectedCustomer && (
          <div className="space-y-4">
            {selectedCustomerSales.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Ushbu mijozda hali savdolar mavjud emas.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {selectedCustomerSales.map((s) => {
                  const due = Number(s.dueAmountUzs);
                  const inst = installmentsBySaleId[String(s.id)];
                  return (
                    <div key={s.id} className="p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {s.invoiceNumber}
                          </span>
                          <span className="ml-2 font-mono text-slate-400 tabular-nums">
                            {new Date(s.createdAt).toLocaleDateString('uz-UZ')}
                          </span>
                          {inst && (
                            <span className="ml-2 font-mono text-[11px] text-amber-800">
                              ({inst.scheduleNote ?? inst.dueDate})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums">
                          <span>Jami: {formatUzs(s.totalAmountUzs)}</span>
                          <span className="text-emerald-700">To‘landi: {formatUzs(s.paidAmountUzs)}</span>
                          {due > 0 && s.status !== 'returned' && (
                            <>
                              <span className="font-semibold text-amber-700">
                                Qarz: {formatUzs(due)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCustomer(null);
                                  setPaySale(s);
                                  setPayAmount(String(Math.round(due)));
                                  setPayError(null);
                                }}
                                className="rounded bg-sky-600 px-2.5 py-1 font-sans text-[11px] font-semibold text-white hover:bg-sky-700"
                              >
                                To‘lash
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {s.payments.length > 0 && (
                        <div className="rounded bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 tabular-nums space-y-0.5">
                          {s.payments.map((p) => (
                            <div key={p.id} className="flex justify-between">
                              <span>
                                {p.paymentDirection === 'refund'
                                  ? 'Qaytarish'
                                  : p.paymentMethod === 'cash'
                                    ? 'Naqd'
                                    : 'Karta'}{' '}
                                ({p.notes})
                              </span>
                              <span>
                                {formatUzs(p.amountUzs)} ·{' '}
                                {new Date(p.createdAt).toLocaleDateString('uz-UZ')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* New Customer Modal */}
      <Modal
        open={newCustOpen}
        onClose={() => setNewCustOpen(false)}
        title="Yangi mijoz qo‘shish"
      >
        <form onSubmit={handleCreateCustSubmit} className="space-y-4">
          <div>
            <label htmlFor="sd-cust-name" className="block text-xs font-medium text-slate-700">
              Mijoz F.I.Sh. *
            </label>
            <input
              id="sd-cust-name"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="Masalan: Jasur Toshmatov"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sd-cust-phone" className="block text-xs font-medium text-slate-700">
              Telefon raqami *
            </label>
            <input
              id="sd-cust-phone"
              required
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sd-cust-notes" className="block text-xs font-medium text-slate-700">
              Izoh
            </label>
            <input
              id="sd-cust-notes"
              value={newCustNotes}
              onChange={(e) => setNewCustNotes(e.target.value)}
              placeholder="Doimiy mijoz / qarz limiti..."
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          {custError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {custError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewCustOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={custBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {custBusy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Debt Repayment Modal */}
      <Modal
        open={Boolean(paySale)}
        onClose={() => setPaySale(null)}
        title="Qarz / muddatli to‘lovni qabul qilish"
        subtitle={
          paySale
            ? `${paySale.invoiceNumber} · Qolgan qarz: ${formatUzs(paySale.dueAmountUzs)}`
            : ''
        }
      >
        <form onSubmit={handlePaySubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="debt-amt" className="block text-xs font-medium text-slate-700">
                To‘lov summasi
              </label>
              <input
                id="debt-amt"
                type="number"
                min="1"
                step="any"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="debt-curr" className="block text-xs font-medium text-slate-700">
                Valyuta
              </label>
              <select
                id="debt-curr"
                value={payCurrency}
                onChange={(e) => setPayCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="debt-method" className="block text-xs font-medium text-slate-700">
              To‘lov usuli
            </label>
            <select
              id="debt-method"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as 'cash' | 'card')}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              <option value="cash">Naqd</option>
              <option value="card">Karta</option>
            </select>
          </div>

          <div>
            <label htmlFor="debt-notes" className="block text-xs font-medium text-slate-700">
              Izoh
            </label>
            <input
              id="debt-notes"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Qarz qaytarish / navbatdagi oy to'lovi"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>

          {payError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {payError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPaySale(null)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={payBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {payBusy ? 'Saqlanmoqda...' : 'To‘lovni tasdiqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Sale Return Modal */}
      <Modal
        open={Boolean(returnSale)}
        onClose={() => setReturnSale(null)}
        title="Sotuvni qaytarish (Reversal)"
        subtitle={
          returnSale
            ? `${returnSale.invoiceNumber} · Qaytariladigan summa: ${formatUzs(returnSale.paidAmountUzs)}`
            : ''
        }
      >
        <form onSubmit={handleReturnSubmit} className="space-y-4">
          <div>
            <label htmlFor="ret-reason" className="block text-xs font-medium text-slate-700">
              Qaytarish sababi
            </label>
            <input
              id="ret-reason"
              required
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Masalan: Mijoz boshqa rangdagi modelga almashtirdi"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ret-method" className="block text-xs font-medium text-slate-700">
              Pulni qaytarish usuli
            </label>
            <select
              id="ret-method"
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as 'cash' | 'card')}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              <option value="cash">Naqd</option>
              <option value="card">Karta</option>
            </select>
          </div>
          {returnError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {returnError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReturnSale(null)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={returnBusy}
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {returnBusy ? 'Saqlanmoqda...' : 'Qaytarishni rasmiylashtirish'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
