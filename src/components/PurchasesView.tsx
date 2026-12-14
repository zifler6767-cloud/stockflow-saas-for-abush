import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Truck } from 'lucide-react';
import { convertCurrency, formatUsd, formatUzs } from '../lib/currency';
import type { BranchItem } from '../lib/erp-extensions';
import { checkDuplicateImeis, validateImeiFormat } from '../lib/stock-logic';
import type { CurrencyCode, StoreSnapshot } from '../types/stockflow';
import { Modal } from './ui/Modal';

interface PurchasesViewProps {
  snapshot: StoreSnapshot;
  branches: BranchItem[];
  activeBranchId: number;
  onCreatePurchase: (payload: {
    supplierId: number;
    branchId: number;
    currency: CurrencyCode;
    invoiceNumber?: string;
    notes?: string;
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
  }) => Promise<void>;
  onCreateSupplier: (payload: { name: string; phone: string; address: string }) => Promise<void>;
}

interface ImeiDraftRow {
  imei1: string;
  imei2: string;
  serialNumber: string;
  warrantyMonths: string;
  conditionNotes: string;
}

const DEFAULT_IMEI_ROW: ImeiDraftRow = {
  imei1: '',
  imei2: '',
  serialNumber: '',
  warrantyMonths: '12',
  conditionNotes: 'Yangi · Qutida',
};

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  snapshot,
  branches,
  activeBranchId,
  onCreatePurchase,
  onCreateSupplier,
}) => {
  const { purchases, suppliers, variants, products, phoneUnits, exchangeRate } = snapshot;
  const rate = Number(exchangeRate.rate) || 12850;

  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);

  // Purchase form
  const [branchId, setBranchId] = useState<number>(activeBranchId);
  const [supplierId, setSupplierId] = useState<string>(String(suppliers[0]?.id ?? ''));
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [variantId, setVariantId] = useState<string>(String(variants[0]?.id ?? ''));
  const [quantity, setQuantity] = useState(1);
  const [unitCost, setUnitCost] = useState('980');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [imeis, setImeis] = useState<ImeiDraftRow[]>([{ ...DEFAULT_IMEI_ROW }]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddr, setSupAddr] = useState('');
  const [supBusy, setSupBusy] = useState(false);
  const [supError, setSupError] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const supplierById = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  const existingImeiMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of phoneUnits) {
      for (const im of u.imeis) {
        map.set(im.imei.trim(), u.status);
      }
    }
    return map;
  }, [phoneUnits]);

  const supplierStats = useMemo(() => {
    const map = new Map<number, { count: number; totalUzs: number }>();
    for (const p of purchases) {
      const cur = map.get(p.supplierId) ?? { count: 0, totalUzs: 0 };
      cur.count += 1;
      cur.totalUzs += Number(p.totalAmountUzs);
      map.set(p.supplierId, cur);
    }
    return map;
  }, [purchases]);

  const selectedVariant = variants.find((v) => String(v.id) === variantId) ?? variants[0];
  const selectedProduct = selectedVariant ? productById.get(selectedVariant.productId) : undefined;
  const isPhone = selectedProduct?.productType === 'phone';

  const handleQtyChange = (nextQty: number) => {
    const clean = Math.max(1, Math.min(20, nextQty));
    setQuantity(clean);
    setImeis((prev) => {
      const arr = [...prev];
      while (arr.length < clean) {
        arr.push({ ...DEFAULT_IMEI_ROW });
      }
      return arr.slice(0, clean);
    });
  };

  const totalPreview = useMemo(() => {
    const num = (Number(unitCost) || 0) * quantity;
    try {
      return convertCurrency(num, currency, rate);
    } catch {
      return null;
    }
  }, [unitCost, quantity, currency, rate]);

  const handleCreatePurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedVariant) return;

    if (isPhone) {
      const allBatchImeis: string[] = [];
      for (let idx = 0; idx < imeis.length; idx += 1) {
        const i1 = imeis[idx].imei1.trim();
        const i2 = imeis[idx].imei2.trim();
        if (!validateImeiFormat(i1)) {
          setErrorMsg(`#${idx + 1} qurilma IMEI1 noto'g'ri: aniq 15 ta raqam kiriting.`);
          return;
        }
        allBatchImeis.push(i1);
        if (i2) {
          if (!validateImeiFormat(i2)) {
            setErrorMsg(`#${idx + 1} qurilma IMEI2 noto'g'ri: aniq 15 ta raqam kiriting.`);
            return;
          }
          if (i1 === i2) {
            setErrorMsg(`#${idx + 1} qurilmada IMEI1 va IMEI2 bir xil bo'lishi mumkin emas.`);
            return;
          }
          allBatchImeis.push(i2);
        }
      }

      const dup = checkDuplicateImeis(allBatchImeis);
      if (!dup.valid) {
        setErrorMsg(`Ro'yxatda takroriy IMEI aniqlandi: ${dup.duplicates.join(', ')}`);
        return;
      }

      const existingHits = allBatchImeis.filter((im) => existingImeiMap.has(im));
      if (existingHits.length > 0) {
        setErrorMsg(`Ushbu IMEI bazada allaqachon mavjud: ${existingHits.join(', ')}`);
        return;
      }
    }

    setSubmitting(true);
    try {
      await onCreatePurchase({
        supplierId: Number(supplierId || suppliers[0]?.id),
        branchId,
        currency,
        invoiceNumber: invoiceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        items: [
          {
            variantId: selectedVariant.id,
            quantity,
            unitCost,
            imeis: isPhone
              ? imeis.map((i) => ({
                  imei1: i.imei1.trim(),
                  imei2: i.imei2.trim() || undefined,
                  serialNumber: i.serialNumber.trim() || undefined,
                  warrantyMonths: Math.max(0, Number(i.warrantyMonths) || 12),
                  conditionNotes: i.conditionNotes.trim() || 'Yangi · Qutida',
                }))
              : undefined,
          },
        ],
      });
      setPurchaseModalOpen(false);
      setInvoiceNumber('');
      setNotes('');
      setImeis([{ ...DEFAULT_IMEI_ROW }]);
      setQuantity(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Xaridni saqlashda xatolik.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    setSupError(null);
    setSupBusy(true);
    try {
      await onCreateSupplier({
        name: supName.trim(),
        phone: supPhone.trim(),
        address: supAddr.trim(),
      });
      setSupName('');
      setSupPhone('');
      setSupAddr('');
      setSupplierModalOpen(false);
    } catch (err) {
      setSupError(err instanceof Error ? err.message : "Ta'minotchini saqlashda xatolik.");
    } finally {
      setSupBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Xaridlar va ombor kirimi (Kirim)
          </h2>
          <p className="text-xs text-slate-500">
            Kirim tasdiqlanganda filial qoldig‘i, IMEI1/IMEI2, seriya raqami va kafolat muddati birga saqlanadi
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSupError(null);
              setSupplierModalOpen(true);
            }}
            className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            + Yetkazib beruvchi
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setBranchId(activeBranchId);
              setPurchaseModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Yangi kirim (Xarid)
          </button>
        </div>
      </div>

      {/* Purchase History & Suppliers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">Xarid hujjatlari</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2.5 pr-4">Hujjat №</th>
                  <th className="pb-2.5 pr-4">Ta’minotchi</th>
                  <th className="pb-2.5 pr-4 text-right">Kurs</th>
                  <th className="pb-2.5 pr-4 text-right">Jami (UZS)</th>
                  <th className="pb-2.5 text-right">Jami (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchases.map((p) => {
                  const sup = supplierById.get(p.supplierId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="py-3 pr-4 font-mono font-semibold text-slate-900 tabular-nums">
                        {p.invoiceNumber}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        <div>{sup?.name ?? 'Ta’minotchi'}</div>
                        <div className="text-[11px] text-slate-400">{p.notes}</div>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-500 tabular-nums">
                        {formatUzs(p.exchangeRate)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                        {formatUzs(p.totalAmountUzs)}
                      </td>
                      <td className="py-3 text-right font-mono text-slate-600 tabular-nums">
                        {formatUsd(p.totalAmountUsd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Yetkazib beruvchilar ({suppliers.length})
            </h3>
            <Truck className="h-4 w-4 text-slate-400" />
          </div>
          <ul className="mt-3 divide-y divide-slate-100">
            {suppliers.map((s) => {
              const st = supplierStats.get(s.id) ?? { count: 0, totalUzs: 0 };
              return (
                <li key={s.id} className="py-2.5 text-xs flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{s.name}</div>
                    <div className="mt-0.5 text-slate-500 truncate">
                      {[s.phone, s.address].filter(Boolean).join(' · ') || 'Aloqa kiritilmagan'}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="font-semibold text-slate-800">{formatUzs(st.totalUzs)}</div>
                    <div className="text-[11px] text-slate-400">{st.count} ta kirim</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* New Purchase + IMEI / Serial / Warranty Intake Modal */}
      <Modal
        open={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        title="Yangi xarid va omborga kirim"
        subtitle="Smartfon kirimida IMEI1, ixtiyoriy IMEI2, seriya raqami (S/N) va kafolat muddati kiritiladi."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreatePurchaseSubmit} className="space-y-4">
          {exchangeRate.isStale && (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Valyuta kursi 24 soatdan eski. USD kirimdan avval kursni yangilash tavsiya etiladi.</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="pur-branch" className="block text-xs font-medium text-slate-700">
                Qabul qiluvchi filial
              </label>
              <select
                id="pur-branch"
                value={branchId}
                onChange={(e) => setBranchId(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pur-sup" className="block text-xs font-medium text-slate-700">
                Yetkazib beruvchi
              </label>
              <select
                id="pur-sup"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pur-inv" className="block text-xs font-medium text-slate-700">
                Nakladnoy / Invoys №
              </label>
              <input
                id="pur-inv"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Avtomatik yaratiladi"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pur-var" className="block text-xs font-medium text-slate-700">
              Mahsulot varianti
            </label>
            <select
              id="pur-var"
              value={variantId}
              onChange={(e) => setVariantId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              {variants.map((v) => {
                const p = productById.get(v.productId);
                return (
                  <option key={v.id} value={v.id}>
                    {p?.name} — {[v.storage, v.color, v.sku].filter(Boolean).join(' · ')} (
                    {p?.productType === 'phone' ? 'IMEI' : 'Miqdor'})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="pur-qty" className="block text-xs font-medium text-slate-700">
                Miqdor (dona)
              </label>
              <input
                id="pur-qty"
                type="number"
                min="1"
                max="20"
                required
                value={quantity}
                onChange={(e) => handleQtyChange(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pur-cost" className="block text-xs font-medium text-slate-700">
                1 dona xarid narxi
              </label>
              <input
                id="pur-cost"
                type="number"
                min="0"
                step="any"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pur-curr" className="block text-xs font-medium text-slate-700">
                Valyuta
              </label>
              <select
                id="pur-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="USD">USD</option>
                <option value="UZS">UZS</option>
              </select>
            </div>
          </div>

          {isPhone && (
            <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-xs font-semibold text-slate-800">
                Smartfon IMEI, Seriya raqami (S/N) va Kafolat ({quantity} dona)
              </div>
              {imeis.map((row, idx) => {
                const i1 = row.imei1.trim();
                const i2 = row.imei2.trim();
                const sameWarn = Boolean(i1 && i2 && i1 === i2);
                const exists1 = i1.length === 15 && existingImeiMap.has(i1);
                const exists2 = i2.length === 15 && existingImeiMap.has(i2);
                return (
                  <div key={idx} className="space-y-1.5 rounded border border-slate-200 bg-white p-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                      <input
                        required
                        value={row.imei1}
                        onChange={(e) => {
                          const next = [...imeis];
                          next[idx] = { ...next[idx], imei1: e.target.value };
                          setImeis(next);
                        }}
                        placeholder={`#${idx + 1} IMEI1 (15 raqam)`}
                        aria-label={`${idx + 1}-qurilma IMEI1`}
                        className={`rounded-md border bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums focus:outline-none ${
                          exists1 || sameWarn
                            ? 'border-red-400 focus:border-red-600'
                            : 'border-slate-200 focus:border-sky-600'
                        }`}
                      />
                      <input
                        value={row.imei2}
                        onChange={(e) => {
                          const next = [...imeis];
                          next[idx] = { ...next[idx], imei2: e.target.value };
                          setImeis(next);
                        }}
                        placeholder={`IMEI2 (ixtiyoriy)`}
                        aria-label={`${idx + 1}-qurilma IMEI2`}
                        className={`rounded-md border bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums focus:outline-none ${
                          exists2 || sameWarn
                            ? 'border-red-400 focus:border-red-600'
                            : 'border-slate-200 focus:border-sky-600'
                        }`}
                      />
                      <input
                        value={row.serialNumber}
                        onChange={(e) => {
                          const next = [...imeis];
                          next[idx] = { ...next[idx], serialNumber: e.target.value };
                          setImeis(next);
                        }}
                        placeholder="Seriya № (S/N)"
                        aria-label={`${idx + 1}-qurilma seriya raqami`}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-sky-600 focus:outline-none"
                      />
                      <select
                        value={row.warrantyMonths}
                        onChange={(e) => {
                          const next = [...imeis];
                          next[idx] = { ...next[idx], warrantyMonths: e.target.value };
                          setImeis(next);
                        }}
                        aria-label={`${idx + 1}-qurilma kafolati`}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-sky-600 focus:outline-none"
                      >
                        <option value="0">Kafolatsiz</option>
                        <option value="3">3 oy kafolat</option>
                        <option value="6">6 oy kafolat</option>
                        <option value="12">12 oy kafolat</option>
                        <option value="24">24 oy kafolat</option>
                      </select>
                      <input
                        value={row.conditionNotes}
                        onChange={(e) => {
                          const next = [...imeis];
                          next[idx] = { ...next[idx], conditionNotes: e.target.value };
                          setImeis(next);
                        }}
                        placeholder="Holati"
                        aria-label={`${idx + 1}-qurilma holati`}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    {(sameWarn || exists1 || exists2) && (
                      <div className="text-[11px] font-medium text-red-700">
                        {sameWarn
                          ? 'IMEI1 va IMEI2 bir xil bo‘lishi mumkin emas.'
                          : `Kiritilgan IMEI bazada allaqachon mavjud (${exists1 ? i1 : i2}).`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {totalPreview && (
            <div className="rounded-md bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 tabular-nums">
              Jami xarid: {formatUzs(totalPreview.amountUzs)} · {formatUsd(totalPreview.amountUsd)} (Kurs:{' '}
              {formatUzs(rate)})
            </div>
          )}

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Kirim izohi..."
            className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
          />

          {errorMsg && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPurchaseModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting ? 'Qabul qilinmoqda...' : 'Kirimni tasdiqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Supplier Modal */}
      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title="Yangi yetkazib beruvchi"
      >
        <form onSubmit={handleCreateSupplierSubmit} className="space-y-4">
          <div>
            <label htmlFor="sup-name" className="block text-xs font-medium text-slate-700">
              Kompaniya / Ta’minotchi nomi
            </label>
            <input
              id="sup-name"
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sup-phone" className="block text-xs font-medium text-slate-700">
              Telefon
            </label>
            <input
              id="sup-phone"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sup-addr" className="block text-xs font-medium text-slate-700">
              Manzil
            </label>
            <input
              id="sup-addr"
              value={supAddr}
              onChange={(e) => setSupAddr(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          {supError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {supError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSupplierModalOpen(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={supBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {supBusy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
