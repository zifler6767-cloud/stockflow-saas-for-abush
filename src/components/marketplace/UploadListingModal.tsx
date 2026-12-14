import React, { useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { convertCurrency, formatUsd, formatUzs } from '../../lib/currency';
import {
  CONDITION_CATEGORIES,
  DEVICE_TYPES,
  maskImei,
  SELLER_TYPES,
} from '../../lib/marketplace-logic';
import { marketplaceFetch, setMarketplaceDisplayName } from '../../lib/marketplace-session';
import type {
  ConditionCategory,
  ConditionTier,
  CurrencyCode,
  DeviceType,
  MarketplaceListing,
  SellerType,
} from '../../types/stockflow';
import { Modal } from '../ui/Modal';

interface UploadListingModalProps {
  open: boolean;
  onClose: () => void;
  exchangeRate: string;
  defaultSellerName?: string;
  onCreated: (listing: MarketplaceListing) => Promise<void> | void;
}

const IMAGE_PRESETS = [
  { label: 'iPhone Pro', url: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg' },
  { label: 'Galaxy Ultra', url: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg' },
  { label: 'MacBook Air', url: '/src/assets/images/product_macbook_air_1797238232440.jpg' },
  { label: 'iPad Pro', url: '/src/assets/images/product_ipad_pro_1797238229258.jpg' },
  { label: 'AirPods Pro', url: '/src/assets/images/product_airpods_pro_1797238229691.jpg' },
  { label: 'GaN Quvvatlagich', url: '/src/assets/images/product_gan_charger_1797012056892.jpg' },
];

export const UploadListingModal: React.FC<UploadListingModalProps> = ({
  open,
  onClose,
  exchangeRate,
  defaultSellerName = '',
  onCreated,
}) => {
  const [sellerType, setSellerType] = useState<SellerType>('Shaxsiy sotuvchi');
  const [sellerName, setSellerName] = useState(defaultSellerName || 'Behruzbek Normatov');
  const [sellerCity, setSellerCity] = useState('Toshkent');
  const [deviceType, setDeviceType] = useState<DeviceType>('Smartfon');
  const [conditionCategory, setConditionCategory] = useState<ConditionCategory>('Ishlatilgan');
  const [conditionTier, setConditionTier] = useState<ConditionTier>('A’lo');
  const [brand, setBrand] = useState('Apple');
  const [model, setModel] = useState('');
  const [title, setTitle] = useState('');
  const [storage, setStorage] = useState('256 GB');
  const [color, setColor] = useState('');
  const [batteryHealth, setBatteryHealth] = useState('92');
  const [defectNotes, setDefectNotes] = useState('');
  const [priceAmount, setPriceAmount] = useState('');
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>('UZS');
  const [imeiFull, setImeiFull] = useState('');
  const [isImeiRegistered, setIsImeiRegistered] = useState(true);
  const [acceptsOffers, setAcceptsOffers] = useState(true);
  const [installmentAvailable, setInstallmentAvailable] = useState(false);
  const [submitForReview, setSubmitForReview] = useState(false);
  const [image, setImage] = useState(IMAGE_PRESETS[0].url);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maskedPreview = useMemo(() => maskImei(imeiFull), [imeiFull]);
  const convertedPreview = useMemo(() => {
    if (!priceAmount || Number(priceAmount) <= 0) return null;
    try {
      return convertCurrency(priceAmount, priceCurrency, exchangeRate);
    } catch {
      return null;
    }
  }, [priceAmount, priceCurrency, exchangeRate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim() || !model.trim() || !sellerName.trim()) {
      setErrorMsg('E’lon sarlavhasi, qurilma modeli va sotuvchi ismi majburiy.');
      return;
    }
    if (!priceAmount || Number(priceAmount) <= 0) {
      setErrorMsg('Narx 0 dan katta bo‘lishi kerak.');
      return;
    }
    if (deviceType === 'Smartfon' && imeiFull.trim() && imeiFull.replace(/\s+/g, '').length < 8) {
      setErrorMsg('Smartfon IMEI raqami kamida 8 ta belgidan iborat bo‘lishi kerak.');
      return;
    }

    setSubmitting(true);
    try {
      setMarketplaceDisplayName(sellerName.trim());
      const res = await marketplaceFetch('/api/v1/marketplace/listings', {
        method: 'POST',
        body: JSON.stringify({
          sellerType,
          sellerName: sellerName.trim(),
          sellerCity: sellerCity.trim() || 'Toshkent',
          title: title.trim(),
          deviceType,
          brand: brand.trim() || 'Boshqa',
          model: model.trim(),
          storage: storage.trim(),
          color: color.trim(),
          conditionCategory,
          conditionTier: conditionCategory === 'Yangi' ? 'A’lo' : conditionTier,
          batteryHealth: batteryHealth ? Number(batteryHealth) : null,
          defectNotes: defectNotes.trim(),
          priceAmount,
          priceCurrency,
          installmentAvailable,
          acceptsOffers,
          imeiFull: imeiFull.trim(),
          isImeiRegistered,
          image: image.trim() || IMAGE_PRESETS[0].url,
          submitForReview,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'E’lonni saqlashda xatolik yuz berdi.');
      }

      const data = (await res.json()) as { listing: MarketplaceListing };
      await onCreated(data.listing);
      setTitle('');
      setModel('');
      setColor('');
      setDefectNotes('');
      setPriceAmount('');
      setImeiFull('');
      setSubmitForReview(false);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Yangi e’lon joylashtirish"
      subtitle="Do‘kon yoki shaxsiy egasi sifatida telefon va elektronika e’lonini qo‘shing. To‘liq IMEI ommaviy sahifada avtomatik yashiriladi."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="up-seller-type" className="block text-xs font-medium text-slate-700">
              Sotuvchi turi
            </label>
            <select
              id="up-seller-type"
              value={sellerType}
              onChange={(e) => setSellerType(e.target.value as SellerType)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              {SELLER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="up-seller-name" className="block text-xs font-medium text-slate-700">
              Ism yoki do‘kon nomi
            </label>
            <input
              id="up-seller-name"
              required
              value={sellerName}
              onChange={(e) => setSellerName(e.target.value)}
              placeholder="Masalan: Jasur Alimov"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="up-city" className="block text-xs font-medium text-slate-700">
              Shahar / hudud
            </label>
            <input
              id="up-city"
              required
              value={sellerCity}
              onChange={(e) => setSellerCity(e.target.value)}
              placeholder="Toshkent"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="up-device" className="block text-xs font-medium text-slate-700">
              Qurilma turi
            </label>
            <select
              id="up-device"
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value as DeviceType)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              {DEVICE_TYPES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="up-cond" className="block text-xs font-medium text-slate-700">
              Holati
            </label>
            <select
              id="up-cond"
              value={conditionCategory}
              onChange={(e) => setConditionCategory(e.target.value as ConditionCategory)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              {CONDITION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="up-tier" className="block text-xs font-medium text-slate-700">
              Holat darajasi
            </label>
            <select
              id="up-tier"
              value={conditionTier}
              onChange={(e) => setConditionTier(e.target.value as ConditionTier)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              <option value="A’lo">A’lo (ideal)</option>
              <option value="Yaxshi">Yaxshi (kichik izlar)</option>
              <option value="Qoniqarli">Qoniqarli (ishlatilgan izlar)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="up-title" className="block text-xs font-medium text-slate-700">
            E’lon sarlavhasi
          </label>
          <input
            id="up-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Masalan: iPhone 15 Pro 256 GB — Ideal holatda, qutisi bor"
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="up-brand" className="block text-xs font-medium text-slate-700">
              Brend
            </label>
            <input
              id="up-brand"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Apple"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="up-model" className="block text-xs font-medium text-slate-700">
              Model
            </label>
            <input
              id="up-model"
              required
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="iPhone 15 Pro"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="up-storage" className="block text-xs font-medium text-slate-700">
              Xotira
            </label>
            <input
              id="up-storage"
              value={storage}
              onChange={(e) => setStorage(e.target.value)}
              placeholder="256 GB"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="up-color" className="block text-xs font-medium text-slate-700">
              Rang
            </label>
            <input
              id="up-color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="Qora titan"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="up-price" className="block text-xs font-medium text-slate-700">
              Narxi
            </label>
            <input
              id="up-price"
              type="number"
              min="1"
              step="any"
              required
              value={priceAmount}
              onChange={(e) => setPriceAmount(e.target.value)}
              placeholder="9500000"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="up-curr" className="block text-xs font-medium text-slate-700">
              Valyuta
            </label>
            <select
              id="up-curr"
              value={priceCurrency}
              onChange={(e) => setPriceCurrency(e.target.value as CurrencyCode)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              <option value="UZS">UZS (so‘m)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
          <div>
            <label htmlFor="up-bat" className="block text-xs font-medium text-slate-700">
              Batareya sig‘imi (%)
            </label>
            <input
              id="up-bat"
              type="number"
              min="1"
              max="100"
              value={batteryHealth}
              onChange={(e) => setBatteryHealth(e.target.value)}
              placeholder="92"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        {convertedPreview && (
          <div className="rounded-md bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 tabular-nums">
            Konvertatsiya: {formatUzs(convertedPreview.amountUzs)} · {formatUsd(convertedPreview.amountUsd)}
          </div>
        )}

        {/* IMEI with Live Privacy Masking Preview */}
        <div className="rounded-md border border-sky-200 bg-sky-50/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="up-imei" className="text-xs font-semibold text-slate-800">
              To‘liq IMEI yoki seriya raqami (maxfiy saqlanadi)
            </label>
            {maskedPreview && (
              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-sky-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Ommaviy ko‘rinishi: {maskedPreview}
              </span>
            )}
          </div>
          <input
            id="up-imei"
            value={imeiFull}
            onChange={(e) => setImeiFull(e.target.value)}
            placeholder="Masalan: 356812345679012 (ommaviy sahifada 3568****9012 ko‘rinadi)"
            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-sky-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="up-notes" className="block text-xs font-medium text-slate-700">
            Qurilma holati va nuqsonlar haqida izoh
          </label>
          <textarea
            id="up-notes"
            rows={2}
            value={defectNotes}
            onChange={(e) => setDefectNotes(e.target.value)}
            placeholder="Masalan: Qutisi bor, ochilmagan, yon ramkada sezilarsiz iz bor..."
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
          />
        </div>

        {/* Photo selection */}
        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">Qurilma surati</span>
          <div className="flex flex-wrap gap-2">
            {IMAGE_PRESETS.map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => setImage(preset.url)}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  image === preset.url
                    ? 'border-sky-600 bg-sky-50 text-sky-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isImeiRegistered}
              onChange={(e) => setIsImeiRegistered(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span>UZIMEI ro‘yxatidan o‘tgan</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptsOffers}
              onChange={(e) => setAcceptsOffers(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span>Narx takliflarini qabul qilaman</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={installmentAvailable}
              onChange={(e) => setInstallmentAvailable(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span>Muddatli to‘lov mavjud</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={submitForReview}
              onChange={(e) => setSubmitForReview(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span>Moderatsiya navbatiga yuborish (Tekshiruvda)</span>
          </label>
        </div>

        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
          >
            {submitting ? 'Saqlanmoqda...' : 'E’lonni joylashtirish'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
