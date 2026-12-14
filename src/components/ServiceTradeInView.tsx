import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { formatUzs } from '../lib/currency';
import {
  evaluateTradeInResale,
  type BranchItem,
  type PhoneUnitMeta,
  type ServiceOrder,
  type ServiceTicketStatus,
  type TradeInRecord,
} from '../lib/erp-extensions';
import type { StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';

interface ServiceTradeInViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  activeBranchId: number;
  serviceOrders: ServiceOrder[];
  tradeIns: TradeInRecord[];
  phoneMetaByUnitId: Record<string, PhoneUnitMeta>;
  onCreateServiceOrder: (
    order: Omit<ServiceOrder, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>,
  ) => void;
  onUpdateServiceStatus: (orderId: string, status: ServiceTicketStatus) => void;
  onCreateTradeIn: (record: Omit<TradeInRecord, 'id' | 'code' | 'status' | 'createdAt'>) => void;
  onMoveTradeInToResale: (tradeInId: string) => Promise<void>;
}

const SERVICE_STATUS_META: Record<
  ServiceTicketStatus,
  { label: string; badgeClass: string; next?: ServiceTicketStatus; nextLabel?: string }
> = {
  qabul_qilindi: {
    label: 'Qabul qilindi',
    badgeClass: 'bg-slate-100 text-slate-700',
    next: 'diagnostika',
    nextLabel: 'Diagnostikaga o‘tkazish',
  },
  diagnostika: {
    label: 'Diagnostika',
    badgeClass: 'bg-sky-50 text-sky-700',
    next: 'tamirda',
    nextLabel: 'Ta’mirni boshlash',
  },
  tamirda: {
    label: 'Ta’mirda',
    badgeClass: 'bg-amber-50 text-amber-800',
    next: 'tayyor',
    nextLabel: 'Tayyor deb belgilash',
  },
  tayyor: {
    label: 'Tayyor',
    badgeClass: 'bg-emerald-50 text-emerald-700',
    next: 'topshirildi',
    nextLabel: 'Mijozga topshirish',
  },
  topshirildi: {
    label: 'Topshirildi',
    badgeClass: 'bg-slate-900 text-white',
  },
};

export const ServiceTradeInView: React.FC<ServiceTradeInViewProps> = ({
  snapshot,
  branches,
  activeBranchId,
  serviceOrders,
  tradeIns,
  phoneMetaByUnitId,
  onCreateServiceOrder,
  onUpdateServiceStatus,
  onCreateTradeIn,
  onMoveTradeInToResale,
}) => {
  const { phoneUnits, variants, products } = snapshot;
  const [section, setSection] = useState<'service' | 'tradein'>('service');

  // Service modal state
  const [srvModalOpen, setSrvModalOpen] = useState(false);
  const [srvBranchId, setSrvBranchId] = useState<number>(activeBranchId);
  const [srvCustName, setSrvCustName] = useState('');
  const [srvCustPhone, setSrvCustPhone] = useState('');
  const [srvModel, setSrvModel] = useState('');
  const [srvImei, setSrvImei] = useState('');
  const [srvSerial, setSrvSerial] = useState('');
  const [srvIssue, setSrvIssue] = useState('');
  const [srvWarranty, setSrvWarranty] = useState(true);
  const [srvInvoice, setSrvInvoice] = useState('');
  const [srvTech, setSrvTech] = useState('Javohir (Servis xodimi)');
  const [srvCost, setSrvCost] = useState('0');
  const [srvPrice, setSrvPrice] = useState('0');

  // Trade-in modal state
  const [tiModalOpen, setTiModalOpen] = useState(false);
  const [tiBranchId, setTiBranchId] = useState<number>(activeBranchId);
  const [tiCustName, setTiCustName] = useState('');
  const [tiCustPhone, setTiCustPhone] = useState('');
  const [tiBrand, setTiBrand] = useState('Apple');
  const [tiModel, setTiModel] = useState('');
  const [tiStorage, setTiStorage] = useState('256 GB');
  const [tiColor, setTiColor] = useState('Natural Titanium');
  const [tiImei1, setTiImei1] = useState('');
  const [tiSerial, setTiSerial] = useState('');
  const [tiBattery, setTiBattery] = useState('90');
  const [tiGrade, setTiGrade] = useState<'A’lo' | 'Yaxshi' | 'Qoniqarli'>('A’lo');
  const [tiNotes, setTiNotes] = useState('Korpus toza, Face ID/True Tone ishlaydi');
  const [tiAppraised, setTiAppraised] = useState('8500000');
  const [tiRefurb, setTiRefurb] = useState('150000');
  const [tiResale, setTiResale] = useState('10200000');
  const [tiWarrantyMonths, setTiWarrantyMonths] = useState('3');
  const [tiError, setTiError] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const branchNameById = useMemo(
    () => new Map(branches.map((b) => [b.id, b.name])),
    [branches],
  );
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Autofill device details when IMEI matches store's unit
  const handleLookupImeiForService = (val: string) => {
    setSrvImei(val);
    const clean = val.trim();
    if (clean.length < 10) return;
    const found = phoneUnits.find((u) => u.imeis.some((im) => im.imei === clean));
    if (found) {
      const v = variantById.get(found.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      const meta = phoneMetaByUnitId[String(found.id)];
      if (p) setSrvModel(`${p.name} ${v?.storage ?? ''}`.trim());
      if (meta?.serialNumber) setSrvSerial(meta.serialNumber);
      if (meta && meta.warrantyMonths > 0) setSrvWarranty(true);
    }
  };

  const tradeInValuation = useMemo(
    () =>
      evaluateTradeInResale(
        Number(tiAppraised) || 0,
        Number(tiRefurb) || 0,
        Number(tiResale) || 0,
      ),
    [tiAppraised, tiRefurb, tiResale],
  );

  const handleServiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvCustName.trim() || !srvModel.trim() || !srvIssue.trim()) return;
    onCreateServiceOrder({
      branchId: srvBranchId,
      customerName: srvCustName.trim(),
      customerPhone: srvCustPhone.trim() || '+998',
      deviceModel: srvModel.trim(),
      imei: srvImei.trim(),
      serialNumber: srvSerial.trim(),
      issueDescription: srvIssue.trim(),
      isWarrantyClaim: srvWarranty,
      linkedSaleInvoice: srvInvoice.trim() || undefined,
      technicianName: srvTech.trim() || 'Servis xodimi',
      estimatedCostUzs: Number(srvCost) || 0,
      servicePriceUzs: srvWarranty ? 0 : Number(srvPrice) || 0,
      status: 'qabul_qilindi',
    });
    setSrvModalOpen(false);
    setSrvCustName('');
    setSrvCustPhone('');
    setSrvModel('');
    setSrvImei('');
    setSrvSerial('');
    setSrvIssue('');
    setSrvInvoice('');
  };

  const handleTradeInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTiError(null);
    const cleanImei = tiImei1.trim();
    if (!/^\d{15}$/.test(cleanImei)) {
      setTiError('Trade-in qurilmasi uchun aniq 15 xonali IMEI1 raqami majburiy.');
      return;
    }
    const duplicateInDb = phoneUnits.some((u) => u.imeis.some((im) => im.imei === cleanImei));
    const duplicateInTi = tradeIns.some((t) => t.imei1 === cleanImei);
    if (duplicateInDb || duplicateInTi) {
      setTiError('Bu IMEI raqami ombor yoki Trade-in bazasida allaqachon mavjud.');
      return;
    }

    onCreateTradeIn({
      branchId: tiBranchId,
      customerName: tiCustName.trim(),
      customerPhone: tiCustPhone.trim(),
      deviceModel: tiModel.trim(),
      brandName: tiBrand.trim() || 'Apple',
      storage: tiStorage.trim(),
      color: tiColor.trim(),
      imei1: cleanImei,
      serialNumber: tiSerial.trim() || `SN-TI-${cleanImei.slice(-5)}`,
      batteryHealth: Math.max(1, Math.min(100, Number(tiBattery) || 85)),
      cosmeticGrade: tiGrade,
      conditionNotes: tiNotes.trim(),
      appraisedValueUzs: Number(tiAppraised) || 0,
      refurbishCostUzs: Number(tiRefurb) || 0,
      targetResalePriceUzs: Number(tiResale) || 0,
      warrantyMonths: Number(tiWarrantyMonths) || 3,
    });
    setTiModalOpen(false);
    setTiCustName('');
    setTiCustPhone('');
    setTiModel('');
    setTiImei1('');
    setTiSerial('');
  };

  const activeRepairsCount = serviceOrders.filter((o) => o.status !== 'topshirildi').length;
  const warrantyClaimsCount = serviceOrders.filter((o) => o.isWarrantyClaim).length;
  const readyResaleCount = tradeIns.filter((t) => t.status === 'sotuvga_chiqarilgan').length;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Faol ta’mir buyurtmalari</span>
            <Wrench className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {activeRepairsCount} ta
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Jami servis yozuvlari: <span className="font-mono tabular-nums">{serviceOrders.length}</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kafolat murojaatlari</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {warrantyClaimsCount} ta
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">IMEI va chek kafolat nazorati</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Trade-in baholashlar</span>
            <RefreshCw className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {tradeIns.length} ta
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Qayta sotuvga chiqarildi: <span className="font-mono tabular-nums">{readyResaleCount}</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Servis tushumi (pullik)</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatUzs(serviceOrders.reduce((acc, s) => acc + s.servicePriceUzs, 0))}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Servis xodimi nazoratida</div>
        </div>
      </div>

      {/* Section Switch & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSection('service')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              section === 'service'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kafolat va Ta’mirlash ({serviceOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('tradein')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              section === 'tradein'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Trade-in baholash va Qayta sotuv ({tradeIns.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {section === 'service' ? (
            <button
              type="button"
              onClick={() => {
                setSrvBranchId(activeBranchId);
                setSrvModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" />
              Yangi ta’mir / kafolat
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTiBranchId(activeBranchId);
                setTiError(null);
                setTiModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" />
              Trade-in qabul qilish
            </button>
          )}
        </div>
      </div>

      {actionBanner && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {actionBanner}
          </span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-emerald-700 hover:underline"
          >
            Yopish
          </button>
        </div>
      )}

      {/* Service Orders Table */}
      {section === 'service' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                  <th className="px-4 py-3">Chipta / Filial</th>
                  <th className="px-4 py-3">Qurilma / IMEI / S/N</th>
                  <th className="px-4 py-3">Mijoz</th>
                  <th className="px-4 py-3">Nosozlik / Tur</th>
                  <th className="px-4 py-3">Servis xodimi</th>
                  <th className="px-4 py-3 text-right">Xarajat / Narx</th>
                  <th className="px-4 py-3 text-right">Holati va keyingi bosqich</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {serviceOrders.map((ord) => {
                  const st = SERVICE_STATUS_META[ord.status];
                  return (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {ord.ticketNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {branchNameById.get(ord.branchId) ?? 'Markaziy filial'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ord.deviceModel}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {ord.imei ? `IMEI: ${ord.imei}` : 'IMEI kiritilmagan'}
                          {ord.serialNumber ? ` · S/N: ${ord.serialNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ord.customerName}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {ord.customerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-700">{ord.issueDescription}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
                              ord.isWarrantyClaim
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {ord.isWarrantyClaim ? 'Kafolat bo‘yicha (bepul)' : 'Pullik ta’mir'}
                          </span>
                          {ord.linkedSaleInvoice && (
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                              Chek: {ord.linkedSaleInvoice}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{ord.technicianName}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatUzs(ord.servicePriceUzs)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Tannarx: {formatUzs(ord.estimatedCostUzs)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          <span
                            className={`inline-block rounded px-2.5 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                          {st.next && (
                            <button
                              type="button"
                              onClick={() => onUpdateServiceStatus(ord.id, st.next!)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              {st.nextLabel}
                              <ArrowRight className="h-3 w-3" />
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

      {/* Trade-In Valuation & Resale Table */}
      {section === 'tradein' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                  <th className="px-4 py-3">Kod / Filial</th>
                  <th className="px-4 py-3">Qurilma / IMEI / S/N</th>
                  <th className="px-4 py-3">Holat / Batareya</th>
                  <th className="px-4 py-3">Topshirgan mijoz</th>
                  <th className="px-4 py-3 text-right">Baholash + Ta’mir</th>
                  <th className="px-4 py-3 text-right">Sotuv narxi / Foyda</th>
                  <th className="px-4 py-3 text-right">Holat / Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tradeIns.map((ti) => {
                  const resEval = evaluateTradeInResale(
                    ti.appraisedValueUzs,
                    ti.refurbishCostUzs,
                    ti.targetResalePriceUzs,
                  );
                  return (
                    <tr key={ti.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {ti.code}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {branchNameById.get(ti.branchId) ?? 'Markaziy filial'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Smartphone className="h-4 w-4 text-slate-400 shrink-0" />
                          <div>
                            <div className="font-medium text-slate-900">
                              {ti.brandName} {ti.deviceModel} ({ti.storage})
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              IMEI: {ti.imei1} · S/N: {ti.serialNumber}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {ti.cosmeticGrade} ·{' '}
                          <span className="font-mono tabular-nums">{ti.batteryHealth}%</span> batareya
                        </div>
                        <div className="text-[11px] text-slate-500">{ti.conditionNotes}</div>
                        <div className="font-mono text-[11px] text-sky-700 tabular-nums">
                          Kafolat: {ti.warrantyMonths} oy
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ti.customerName}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {ti.customerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900">
                          {formatUzs(ti.appraisedValueUzs)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          +Ta’mir: {formatUzs(ti.refurbishCostUzs)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatUzs(ti.targetResalePriceUzs)}
                        </div>
                        <div
                          className={`text-[11px] font-semibold ${
                            resEval.isBelowCost ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {Number(resEval.projectedProfitUzs) > 0 ? '+' : ''}
                          {formatUzs(resEval.projectedProfitUzs)} ({resEval.projectedMarginPct}%)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {ti.status === 'sotuvga_chiqarilgan' ? (
                          <span className="inline-block rounded bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                            Omborda (Sotuvga tayyor)
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={movingId === ti.id}
                            onClick={async () => {
                              setMovingId(ti.id);
                              try {
                                await onMoveTradeInToResale(ti.id);
                                setActionBanner(
                                  `${ti.deviceModel} (IMEI: ${ti.imei1}) omborga qo‘shildi va POS orqali qayta sotuvga tayyor.`,
                                );
                              } finally {
                                setMovingId(null);
                              }
                            }}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                          >
                            {movingId === ti.id ? 'Yuklanmoqda...' : 'Sotuvga chiqarish'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Service / Warranty Order Modal */}
      <Modal
        open={srvModalOpen}
        onClose={() => setSrvModalOpen(false)}
        title="Yangi servis / kafolat buyurtmasi"
        subtitle="IMEI ni kiriting — agar qurilma do‘kon bazasida bo‘lsa ma’lumotlari avtomatik yuklanadi."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleServiceSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="srv-branch" className="block text-xs font-medium text-slate-700">
                Filial
              </label>
              <select
                id="srv-branch"
                value={srvBranchId}
                onChange={(e) => setSrvBranchId(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="srv-tech" className="block text-xs font-medium text-slate-700">
                Servis xodimi
              </label>
              <input
                id="srv-tech"
                value={srvTech}
                onChange={(e) => setSrvTech(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="srv-imei" className="block text-xs font-medium text-slate-700">
                IMEI raqami
              </label>
              <input
                id="srv-imei"
                value={srvImei}
                onChange={(e) => handleLookupImeiForService(e.target.value)}
                placeholder="15 xonali IMEI"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="srv-sn" className="block text-xs font-medium text-slate-700">
                Seriya raqami (S/N)
              </label>
              <input
                id="srv-sn"
                value={srvSerial}
                onChange={(e) => setSrvSerial(e.target.value)}
                placeholder="SN-..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="srv-model" className="block text-xs font-medium text-slate-700">
                Qurilma modeli *
              </label>
              <input
                id="srv-model"
                required
                value={srvModel}
                onChange={(e) => setSrvModel(e.target.value)}
                placeholder="Masalan: iPhone 16 Pro 256GB"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="srv-inv" className="block text-xs font-medium text-slate-700">
                Sotuv cheki №
              </label>
              <input
                id="srv-inv"
                value={srvInvoice}
                onChange={(e) => setSrvInvoice(e.target.value)}
                placeholder="SF-1001"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="srv-cname" className="block text-xs font-medium text-slate-700">
                Mijoz F.I.Sh. *
              </label>
              <input
                id="srv-cname"
                required
                value={srvCustName}
                onChange={(e) => setSrvCustName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="srv-cphone" className="block text-xs font-medium text-slate-700">
                Telefon raqami
              </label>
              <input
                id="srv-cphone"
                value={srvCustPhone}
                onChange={(e) => setSrvCustPhone(e.target.value)}
                placeholder="+998 90 ..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="srv-issue" className="block text-xs font-medium text-slate-700">
              Nosozlik tavsifi *
            </label>
            <input
              id="srv-issue"
              required
              value={srvIssue}
              onChange={(e) => setSrvIssue(e.target.value)}
              placeholder="Mikrofon, displey yoki akkumulyator tekshiruvi..."
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
              <input
                type="checkbox"
                checked={srvWarranty}
                onChange={(e) => setSrvWarranty(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              Kafolat murojaati (Bepul)
            </label>
            <div>
              <label htmlFor="srv-cost" className="block text-xs font-medium text-slate-700">
                Ehtiyot qism tannarxi (UZS)
              </label>
              <input
                id="srv-cost"
                type="number"
                min="0"
                value={srvCost}
                onChange={(e) => setSrvCost(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="srv-price" className="block text-xs font-medium text-slate-700">
                Mijoz to‘lovi (UZS)
              </label>
              <input
                id="srv-price"
                type="number"
                min="0"
                disabled={srvWarranty}
                value={srvWarranty ? '0' : srvPrice}
                onChange={(e) => setSrvPrice(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSrvModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Qabul qilish
            </button>
          </div>
        </form>
      </Modal>

      {/* New Trade-In Appraisal Modal */}
      <Modal
        open={tiModalOpen}
        onClose={() => setTiModalOpen(false)}
        title="Ishlatilgan telefonni Trade-in baholash"
        subtitle="Baholangan qurilma keyinchalik bir tugma bilan qayta sotuvga (omborga) chiqariladi."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleTradeInSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ti-branch" className="block text-xs font-medium text-slate-700">
                Filial
              </label>
              <select
                id="ti-branch"
                value={tiBranchId}
                onChange={(e) => setTiBranchId(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ti-cust" className="block text-xs font-medium text-slate-700">
                Mijoz ismi *
              </label>
              <input
                id="ti-cust"
                required
                value={tiCustName}
                onChange={(e) => setTiCustName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ti-phone" className="block text-xs font-medium text-slate-700">
                Telefon *
              </label>
              <input
                id="ti-phone"
                required
                value={tiCustPhone}
                onChange={(e) => setTiCustPhone(e.target.value)}
                placeholder="+998 90 ..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="ti-brand" className="block text-xs font-medium text-slate-700">
                Brend
              </label>
              <input
                id="ti-brand"
                value={tiBrand}
                onChange={(e) => setTiBrand(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ti-model" className="block text-xs font-medium text-slate-700">
                Model *
              </label>
              <input
                id="ti-model"
                required
                value={tiModel}
                onChange={(e) => setTiModel(e.target.value)}
                placeholder="iPhone 15 Pro"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ti-storage" className="block text-xs font-medium text-slate-700">
                Xotira
              </label>
              <input
                id="ti-storage"
                value={tiStorage}
                onChange={(e) => setTiStorage(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ti-imei" className="block text-xs font-medium text-slate-700">
                IMEI1 (15 raqam) *
              </label>
              <input
                id="ti-imei"
                required
                value={tiImei1}
                onChange={(e) => setTiImei1(e.target.value)}
                placeholder="35..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ti-sn" className="block text-xs font-medium text-slate-700">
                Seriya raqami (S/N)
              </label>
              <input
                id="ti-sn"
                value={tiSerial}
                onChange={(e) => setTiSerial(e.target.value)}
                placeholder="SN-..."
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="ti-color" className="block text-xs font-medium text-slate-700">
                Rang
              </label>
              <input
                id="ti-color"
                value={tiColor}
                onChange={(e) => setTiColor(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ti-bat" className="block text-xs font-medium text-slate-700">
                Batareya holati (%)
              </label>
              <input
                id="ti-bat"
                type="number"
                min="1"
                max="100"
                value={tiBattery}
                onChange={(e) => setTiBattery(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ti-grade" className="block text-xs font-medium text-slate-700">
                Tashqi holat
              </label>
              <select
                id="ti-grade"
                value={tiGrade}
                onChange={(e) => setTiGrade(e.target.value as 'A’lo' | 'Yaxshi' | 'Qoniqarli')}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
              >
                <option value="A’lo">A’lo</option>
                <option value="Yaxshi">Yaxshi</option>
                <option value="Qoniqarli">Qoniqarli</option>
              </select>
            </div>
            <div>
              <label htmlFor="ti-war" className="block text-xs font-medium text-slate-700">
                Kafolat (oy)
              </label>
              <input
                id="ti-war"
                type="number"
                min="0"
                max="36"
                value={tiWarrantyMonths}
                onChange={(e) => setTiWarrantyMonths(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ti-app" className="block text-xs font-medium text-slate-700">
                Trade-in bahosi (UZS)
              </label>
              <input
                id="ti-app"
                type="number"
                min="0"
                value={tiAppraised}
                onChange={(e) => setTiAppraised(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ti-ref" className="block text-xs font-medium text-slate-700">
                Tayyorlash xarajati (UZS)
              </label>
              <input
                id="ti-ref"
                type="number"
                min="0"
                value={tiRefurb}
                onChange={(e) => setTiRefurb(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ti-resale" className="block text-xs font-medium text-slate-700">
                Qayta sotuv narxi (UZS)
              </label>
              <input
                id="ti-resale"
                type="number"
                min="0"
                value={tiResale}
                onChange={(e) => setTiResale(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div
            className={`rounded-md border px-3 py-2 font-mono text-xs tabular-nums flex items-center justify-between ${
              tradeInValuation.isBelowCost
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span>Umumiy tannarx: {formatUzs(tradeInValuation.totalCostBasisUzs)}</span>
            <span className="font-bold">
              Kutilayotgan foyda: {Number(tradeInValuation.projectedProfitUzs) > 0 ? '+' : ''}
              {formatUzs(tradeInValuation.projectedProfitUzs)} ({tradeInValuation.projectedMarginPct}%)
            </span>
          </div>

          <input
            value={tiNotes}
            onChange={(e) => setTiNotes(e.target.value)}
            placeholder="Texnik holat izohi..."
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs"
          />

          {tiError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {tiError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTiModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Trade-in saqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
