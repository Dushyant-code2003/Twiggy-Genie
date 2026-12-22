import React, { useState } from 'react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import { ALLERGENS, CITIES, type DietType, type UserProfile } from '../../../shared/types';
import { api } from '../lib/api';

interface AuthModalProps {
  mode: 'auth' | 'profile';
  initialUser?: UserProfile | null;
  onSuccess: (user: UserProfile, token?: string) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  mode,
  initialUser,
  onSuccess,
  onClose,
}) => {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(initialUser?.email || '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(initialUser?.name || '');
  const [city, setCity] = useState(initialUser?.city || 'Bengaluru');
  const [address, setAddress] = useState(initialUser?.address || '');
  const [diet, setDiet] = useState<DietType>(initialUser?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(initialUser?.allergens || []);
  const [budget, setBudget] = useState(String(initialUser?.budget ?? 500));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleDemo = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.demoLogin();
      onSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'profile') {
        const res = await api.updateProfile({
          name,
          city,
          address: address || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onSuccess(res.user);
      } else if (tab === 'login') {
        const res = await api.login(email, password);
        onSuccess(res.user, res.token);
      } else {
        const res = await api.signup({
          email,
          password,
          name: name || email.split('@')[0],
          city,
          address: address || undefined,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onSuccess(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-md">
      <div className="glass-panel-strong relative w-full max-w-md rounded-[30px] p-6 shadow-2xl">
        {mode === 'profile' && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-slate-500 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/25">
            {mode === 'profile' ? <ShieldCheck className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              {mode === 'profile' ? 'Safety Profile & Address' : 'Welcome to Twiggy Genie'}
            </h1>
            <p className="text-xs text-slate-500">
              {mode === 'profile'
                ? 'Enforced in code on every MCP tool call'
                : 'AI food ordering over Streamable HTTP MCP'}
            </p>
          </div>
        </div>

        {mode === 'auth' && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-slate-900/5 p-1">
            {(['login', 'signup'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setError('');
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                {t === 'login' ? 'Log In' : 'Create Account'}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {(mode === 'profile' || tab === 'signup') && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
              />
            </div>
          )}

          {mode === 'auth' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
                />
              </div>
            </>
          )}

          {(mode === 'profile' || tab === 'signup') && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Default Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Delivery Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Leave blank for city center default"
                  className="w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2 text-xs outline-none focus:border-orange-400"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Diet</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as DietType[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`rounded-xl border px-2 py-1.5 text-[10.5px] font-bold uppercase transition ${
                        diet === d
                          ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                          : 'border-white/80 bg-white/60 text-slate-600 hover:bg-white'
                      }`}
                    >
                      {d === 'eggetarian' ? 'Egg' : d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Allergens (hard-blocked in code)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold capitalize transition ${
                          active
                            ? 'border-rose-400 bg-rose-500 text-white'
                            : 'border-white/80 bg-white/60 text-slate-600 hover:bg-white'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-lg transition hover:bg-slate-800 disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'profile'
                ? 'Save Safety Profile'
                : tab === 'login'
                  ? 'Log In'
                  : 'Create Account'}
          </button>
        </form>

        {mode === 'auth' && (
          <div className="mt-3 border-t border-slate-200/60 pt-3">
            <button
              type="button"
              onClick={handleDemo}
              disabled={loading}
              className="w-full rounded-2xl border border-orange-200 bg-orange-50/90 py-2.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100"
            >
              Instant Demo (Veg · No Peanut · Bengaluru)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
