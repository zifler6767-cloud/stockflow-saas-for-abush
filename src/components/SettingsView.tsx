import React, { useEffect, useState } from 'react';
import { Building2, RefreshCw, Shield, Store, UserPlus } from 'lucide-react';
import { formatUzs } from '../lib/currency';
import {
  WORKSPACE_ROLE_LABELS,
  type BranchItem,
  type WorkspaceRole,
} from '../lib/erp-extensions';
import { canPerformAction, type Permission } from '../lib/stock-logic';
import type { StoreRole, StoreSnapshot, TeamMember } from '../types/stockflow';

interface SettingsViewProps {
  snapshot: StoreSnapshot;
  team: TeamMember[];
  branches: BranchItem[];
  activeRole?: StoreRole;
  workspaceRole: WorkspaceRole;
  onSelectWorkspaceRole?: (role: WorkspaceRole) => void;
  isAuthenticated: boolean;
  onSyncCbuRate: () => Promise<void>;
  onSetManualRate: (rate: string) => Promise<void>;
  onUpdateStoreSettings: (payload: {
    name: string;
    phone: string;
    address: string;
    telegramChatId: string;
    telegramNotifications: boolean;
  }) => Promise<void>;
  onAddTeamMember: (payload: { email: string; name: string; role: StoreRole }) => Promise<void>;
  onUpdateTeamRole: (memberId: number, role: StoreRole) => Promise<void>;
  onCreateBranch?: (payload: { name: string; address: string }) => void;
  onCreateStore?: (payload: { name: string; phone?: string; address?: string }) => Promise<void>;
}

const ROLE_LABELS: Record<StoreRole, string> = {
  owner: 'Direktor (Owner)',
  admin: 'Administrator',
  manager: 'Menejer',
  cashier: 'Kassir',
  warehouse: 'Omborchi',
};

const PERMISSION_LABELS: Array<{ key: Permission; label: string }> = [
  { key: 'create_sale', label: 'POS / Sotuv' },
  { key: 'record_payment', label: 'Qarz to‘lovi' },
  { key: 'process_return', label: 'Qaytarish' },
  { key: 'manage_catalog', label: 'Katalog' },
  { key: 'manage_purchases', label: 'Xarid / IMEI kirim' },
  { key: 'manage_stock', label: 'Ombor / Filial' },
  { key: 'manage_expenses', label: 'Xarajatlar' },
  { key: 'view_reports', label: 'Moliyaviy hisobot' },
  { key: 'manage_team', label: 'Jamoa / RBAC' },
  { key: 'manage_settings', label: 'Do‘kon sozlamalari' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  snapshot,
  team,
  branches,
  activeRole = 'owner',
  workspaceRole,
  onSelectWorkspaceRole,
  isAuthenticated,
  onSyncCbuRate,
  onSetManualRate,
  onUpdateStoreSettings,
  onAddTeamMember,
  onUpdateTeamRole,
  onCreateBranch,
  onCreateStore,
}) => {
  const { store, exchangeRate, subscription } = snapshot;

  const [storeName, setStoreName] = useState(store.name);
  const [storePhone, setStorePhone] = useState(store.phone);
  const [storeAddress, setStoreAddress] = useState(store.address);
  const [tgChatId, setTgChatId] = useState(store.telegramChatId);
  const [tgEnabled, setTgEnabled] = useState(store.telegramNotifications);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [manualRate, setManualRate] = useState(exchangeRate.rate);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxMsg, setFxMsg] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<StoreRole>('cashier');
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);

  const [newFilialName, setNewFilialName] = useState('');
  const [newFilialAddr, setNewFilialAddr] = useState('');
  const [filialMsg, setFilialMsg] = useState<string | null>(null);

  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantAddr, setNewTenantAddr] = useState('');
  const [tenantBusy, setTenantBusy] = useState(false);
  const [tenantMsg, setTenantMsg] = useState<string | null>(null);

  // Sync local form fields when user switches active store or rate updates
  useEffect(() => {
    setStoreName(store.name);
    setStorePhone(store.phone);
    setStoreAddress(store.address);
    setTgChatId(store.telegramChatId);
    setTgEnabled(store.telegramNotifications);
  }, [store.id, store.name, store.phone, store.address, store.telegramChatId, store.telegramNotifications]);

  useEffect(() => {
    setManualRate(exchangeRate.rate);
  }, [exchangeRate.rate]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError(null);
    setSettingsBusy(true);
    try {
      await onUpdateStoreSettings({
        name: storeName,
        phone: storePhone,
        address: storeAddress,
        telegramChatId: tgChatId,
        telegramNotifications: tgEnabled,
      });
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Sozlamalarni saqlashda xatolik.');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleCbuSync = async () => {
    setFxBusy(true);
    setFxMsg(null);
    try {
      await onSyncCbuRate();
      setFxMsg('Markaziy bank kursi yangilandi.');
    } catch (err) {
      setFxMsg(err instanceof Error ? err.message : 'Kursni yangilab bo‘lmadi.');
    } finally {
      setFxBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFxBusy(true);
    setFxMsg(null);
    try {
      await onSetManualRate(manualRate);
      setFxMsg('Yangi valyuta kursi saqlandi.');
    } catch (err) {
      setFxMsg(err instanceof Error ? err.message : 'Kursni saqlashda xatolik.');
    } finally {
      setFxBusy(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setTeamError(null);
    setTeamBusy(true);
    try {
      await onAddTeamMember({
        email: inviteEmail.trim(),
        name: inviteName.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      setInviteName('');
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : "Xodim qo'shishda xatolik.");
    } finally {
      setTeamBusy(false);
    }
  };

  const handleCreateFilial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateBranch || !newFilialName.trim()) return;
    onCreateBranch({ name: newFilialName.trim(), address: newFilialAddr.trim() });
    setNewFilialName('');
    setNewFilialAddr('');
    setFilialMsg('Yangi filial muvaffaqiyatli qo‘shildi.');
  };

  const handleCreateTenantStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateStore || !newTenantName.trim()) return;
    setTenantMsg(null);
    setTenantBusy(true);
    try {
      await onCreateStore({ name: newTenantName.trim(), address: newTenantAddr.trim() });
      setNewTenantName('');
      setNewTenantAddr('');
      setTenantMsg("Yangi izolyatsiyalangan do'kon yaratildi va faollashtirildi.");
    } catch (err) {
      setTenantMsg(err instanceof Error ? err.message : "Do'kon yaratib bo'lmadi.");
    } finally {
      setTenantBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Store Profile & Telegram */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-lg border border-slate-200 bg-white p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Store className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Do‘kon va Telegram sozlamalari
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500">
            store_id: #{store.id} · {store.slug}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="st-name" className="block text-xs font-medium text-slate-700">
              Do‘kon nomi
            </label>
            <input
              id="st-name"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="st-phone" className="block text-xs font-medium text-slate-700">
              Telefon raqami
            </label>
            <input
              id="st-phone"
              value={storePhone}
              onChange={(e) => setStorePhone(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="st-addr" className="block text-xs font-medium text-slate-700">
            Manzil
          </label>
          <input
            id="st-addr"
            value={storeAddress}
            onChange={(e) => setStoreAddress(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="st-tg" className="block text-xs font-medium text-slate-700">
              Telegram Chat ID (Bildirishnomalar)
            </label>
            <input
              id="st-tg"
              value={tgChatId}
              onChange={(e) => setTgChatId(e.target.value)}
              placeholder="@cosmotech_alerts"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={tgEnabled}
                onChange={(e) => setTgEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              Sotuv va qoldiq xabarlarini Telegramga yuborish
            </label>
          </div>
        </div>

        {settingsError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {settingsError}
          </div>
        )}

        {settingsSaved && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            Sozlamalar muvaffaqiyatli saqlandi.
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-slate-500">
            Tarif: <span className="font-semibold text-slate-800">{subscription?.planName ?? 'Pro'}</span> ·{' '}
            {subscription?.status === 'active' ? 'Faol' : 'Sinov'} · {store.timezone}
          </div>
          <button
            type="submit"
            disabled={settingsBusy}
            className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
          >
            {settingsBusy ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>

      {/* USD / UZS Exchange Rate Control */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Valyuta kursi (USD / UZS)
            </h2>
            <p className="text-xs text-slate-500">
              Manba: {exchangeRate.source} · Yangilangan:{' '}
              {new Date(exchangeRate.fetchedAt).toLocaleString('uz-UZ')}
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              exchangeRate.isStale ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {exchangeRate.isStale ? 'Eskirgan (>24 soat)' : 'Dolzarb'}
          </span>
        </div>

        <div className="rounded-md bg-slate-50 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Joriy tizim kursi</div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              1 USD = {formatUzs(exchangeRate.rate)}
            </div>
          </div>
          <button
            type="button"
            disabled={fxBusy}
            onClick={handleCbuSync}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${fxBusy ? 'animate-spin' : ''}`} />
            CBU.uz dan yangilash
          </button>
        </div>

        <form onSubmit={handleManualSubmit} className="flex items-end gap-3">
          <div className="flex-1">
            <label htmlFor="manual-rate" className="block text-xs font-medium text-slate-700">
              Qo‘lda kurs o‘rnatish (1 USD uchun UZS)
            </label>
            <input
              id="manual-rate"
              type="number"
              min="1000"
              step="any"
              required
              value={manualRate}
              onChange={(e) => setManualRate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-sky-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={fxBusy}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Kursni qo‘llash
          </button>
        </form>

        {fxMsg && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            {fxMsg}
          </div>
        )}
      </div>

      {/* Branches (Filiallar) Inside Active Store */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-2 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Do‘kon filiallari va ombor nuqtalari ({branches.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">{store.name} tarkibidagi filiallar</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {branches.map((b) => (
            <div key={b.id} className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{b.name}</span>
                {b.isMain && (
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                    Asosiy
                  </span>
                )}
              </div>
              <div className="mt-1 text-slate-500">{b.address || 'Manzil kiritilmagan'}</div>
              <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                Filial ID: #{b.id}
              </div>
            </div>
          ))}
        </div>

        {onCreateBranch && (
          <form onSubmit={handleCreateFilial} className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newFilialName}
              onChange={(e) => setNewFilialName(e.target.value)}
              placeholder="Yangi filial nomi (masalan: Sergeli filiali)"
              className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
            />
            <input
              type="text"
              value={newFilialAddr}
              onChange={(e) => setNewFilialAddr(e.target.value)}
              placeholder="Filial manzili"
              className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              + Filial qo‘shish
            </button>
          </form>
        )}
        {filialMsg && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {filialMsg}
          </div>
        )}
      </div>

      {/* Team & RBAC Permissions */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-2 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Xodimlar va rollar (RBAC)
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Faol ishchi rol:</span>
            {onSelectWorkspaceRole ? (
              <select
                aria-label="Ishchi rolini almashtirish"
                value={workspaceRole}
                onChange={(e) => onSelectWorkspaceRole(e.target.value as WorkspaceRole)}
                className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900"
              >
                {(Object.keys(WORKSPACE_ROLE_LABELS) as WorkspaceRole[]).map((rk) => (
                  <option key={rk} value={rk}>
                    {WORKSPACE_ROLE_LABELS[rk]}
                  </option>
                ))}
              </select>
            ) : (
              <strong className="text-slate-900">{WORKSPACE_ROLE_LABELS[workspaceRole]}</strong>
            )}
          </div>
        </div>

        {/* Active Role Permission Matrix */}
        <div className="flex flex-wrap gap-1.5">
          {PERMISSION_LABELS.map((perm) => {
            const effectiveRole: StoreRole =
              workspaceRole === 'service' ? 'cashier' : activeRole;
            const granted =
              workspaceRole === 'service'
                ? perm.key === 'create_sale' || perm.key === 'manage_catalog'
                : canPerformAction(effectiveRole, perm.key);
            return (
              <span
                key={perm.key}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  granted
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                {granted ? '✓ ' : '× '}
                {perm.label}
              </span>
            );
          })}
          {workspaceRole === 'service' && (
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
              ✓ Kafolat / Ta’mirlash / Trade-in
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 pr-4">Xodim</th>
                <th className="pb-2 pr-4">Email</th>
                <th className="pb-2 pr-4">Holati</th>
                <th className="pb-2 text-right">Rol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {team.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">
                    Jamoa a’zolarini ko‘rish va boshqarish uchun hisobga kiring.
                  </td>
                </tr>
              ) : (
                team.map((member) => (
                  <tr key={member.membershipId}>
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {member.user.name || member.user.email}
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-600">{member.user.email}</td>
                    <td className="py-3 pr-4 text-emerald-700 font-medium">
                      {member.status === 'active' ? 'Faol' : member.status}
                    </td>
                    <td className="py-3 text-right">
                      <select
                        aria-label={`${member.user.name} roli`}
                        value={member.role}
                        disabled={!isAuthenticated}
                        onChange={(e) =>
                          onUpdateTeamRole(member.membershipId, e.target.value as StoreRole)
                        }
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-sky-600 focus:outline-none"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {teamError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {teamError}
          </div>
        )}

        <form
          onSubmit={handleInviteSubmit}
          className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4"
        >
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Xodim emaili"
            aria-label="Yangi xodim emaili"
            className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
          />
          <input
            type="text"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            placeholder="Ismi"
            aria-label="Yangi xodim ismi"
            className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
          />
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as StoreRole)}
            aria-label="Yangi xodim roli"
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
          >
            <option value="admin">Administrator</option>
            <option value="manager">Menejer</option>
            <option value="cashier">Kassir</option>
            <option value="warehouse">Omborchi</option>
          </select>
          <button
            type="submit"
            disabled={teamBusy}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <UserPlus className="h-3.5 w-3.5" />
            {teamBusy ? 'Qo‘shilmoqda...' : 'Xodim qo‘shish'}
          </button>
        </form>
      </div>

      {/* Multi-tenant Additional Store Provisioning */}
      {onCreateStore && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-2 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Store className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Yangi izolyatsiyalangan do‘kon ochish (Multi-tenant)
            </h2>
          </div>
          <form onSubmit={handleCreateTenantStore} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newTenantName}
              onChange={(e) => setNewTenantName(e.target.value)}
              placeholder="Yangi do‘kon nomi (masalan: CosmoTech Samarkand)"
              aria-label="Yangi do'kon nomi"
              className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
            />
            <input
              type="text"
              value={newTenantAddr}
              onChange={(e) => setNewTenantAddr(e.target.value)}
              placeholder="Do‘kon manzili"
              aria-label="Yangi do'kon manzili"
              className="rounded-md border border-slate-200 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={tenantBusy}
              className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {tenantBusy ? 'Yaratilmoqda...' : '+ Yangi do‘kon yaratish'}
            </button>
          </form>
          {tenantMsg && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {tenantMsg}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
