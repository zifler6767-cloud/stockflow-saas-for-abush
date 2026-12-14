import React, { useState } from 'react';
import { Lock, LogIn, Store, User, UserPlus } from 'lucide-react';
import { loginAccount, registerAccount } from '../../lib/auth-client';
import type { AuthUser, UserMarketplaceRole } from '../../types/stockflow';
import { Modal } from '../ui/Modal';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => Promise<void> | void;
}

const ROLE_OPTIONS: Array<{ value: UserMarketplaceRole; label: string; desc: string }> = [
  {
    value: 'Do‘kon',
    label: 'Direktor / Do‘kon egasi',
    desc: 'Ko‘p filialli ombor, IMEI nazorati, kassa, qarz va moliyaviy tahlilni boshqarish',
  },
  {
    value: 'Shaxsiy sotuvchi',
    label: 'Menejer / Filial rahbari',
    desc: 'Savdo, xaridlar, ombor ko‘chirish va servis buyurtmalarini yuritish',
  },
  {
    value: 'Xaridor',
    label: 'Kassir / Ombor / Servis xodimi',
    desc: 'POS kassa, mijoz qarzlari, IMEI tekshiruvi va ta’mirlash jarayonlari',
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [login, setLogin] = useState('');
  const [city, setCity] = useState('Toshkent');
  const [role, setRole] = useState<UserMarketplaceRole>('Do‘kon');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        mode === 'login'
          ? await loginAccount({ identifier, password })
          : await registerAccount({ email, login: login || undefined, password, name, role, city });
      await onAuthenticated(user);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'login' ? 'MOBILESTORE PRO — Xodim kirishi' : 'Yangi do‘kon hisobini ochish'}
      subtitle="Ko‘p filialli telefon va aksessuar do‘koni ERP, POS va ombor tizimiga kirish"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold transition-colors ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Kirish
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold transition-colors ${
              mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Ro‘yxatdan o‘tish
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'login' ? (
            <>
              <div>
                <label htmlFor="auth-identifier" className="block text-xs font-medium text-slate-700">
                  Email yoki login
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="masalan: aziz@example.uz"
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-login-pass" className="block text-xs font-medium text-slate-700">
                  Parol
                </label>
                <input
                  id="auth-login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kamida 6 ta belgi"
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                  Ism yoki do‘kon nomi *
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Jasur Alimov"
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                    Email *
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ism@example.uz"
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="auth-login" className="block text-xs font-medium text-slate-700">
                    Login (ixtiyoriy)
                  </label>
                  <input
                    id="auth-login"
                    type="text"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder="jasur_uz"
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="auth-city" className="block text-xs font-medium text-slate-700">
                    Shahar
                  </label>
                  <input
                    id="auth-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Toshkent"
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="auth-reg-pass" className="block text-xs font-medium text-slate-700">
                    Parol *
                  </label>
                  <input
                    id="auth-reg-pass"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Kamida 6 ta belgi"
                    className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-slate-700">Hisob turi</div>
                <div className="grid grid-cols-1 gap-2">
                  {ROLE_OPTIONS.map((opt) => {
                    const active = role === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRole(opt.value)}
                        aria-pressed={active}
                        className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-sky-600 bg-sky-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span className="mt-0.5 text-sky-600 shrink-0">
                          {opt.value === 'Do‘kon' ? (
                            <Store className="h-4 w-4" />
                          ) : (
                            <User className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900">{opt.label}</span>
                          <span className="block text-[11px] text-slate-500">{opt.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-sky-600 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-60"
          >
            {busy
              ? 'Tekshirilmoqda...'
              : mode === 'login'
                ? 'Kirish'
                : 'Hisob yaratish'}
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="h-3 w-3 text-slate-400" />
            <span>Ma’lumotlar himoyalangan sessiya orqali saqlanadi</span>
          </div>
        </form>
      </div>
    </Modal>
  );
};
