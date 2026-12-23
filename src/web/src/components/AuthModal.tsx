import React, { useState } from 'react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import { ALLERGENS, CITIES, type DietType, type UserProfile } from '../../../shared/types';
import { api } from '../lib/api';
import { HERO_POSTER } from '../lib/media';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/25 p-3 backdrop-blur-md md:p-6">
      <div
        className={`glass-panel-strong relative grid w-full overflow-hidden rounded-[32px] shadow-2xl ${
          mode === 'auth' ? 'max-w-4xl md:grid-cols-[1.08fr_0.92fr]' : 'max-w-md p-6'
        }`}
      >
        {/* Editorial Food Poster Side (Auth mode) */}
        {mode === 'auth' && (
          <div className="relative min-h-[210px] overflow-hidden md:min-h-[540px]">
            <img
              src={HERO_POSTER}
              alt="Indian feast spread featuring biryani, masala dosa, and paneer masala"
              className="h-full w-full object-cover object-right"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-900/42 to-slate-950/20 md:bg-gradient-to-tr md:from-slate-950/90 md:via-slate-900/45 md:to-transparent" />
            <div className="absolute inset-0 flex flex-col justify-between p-5 text-white md:p-8">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 text-[11px] font-bold backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                Twiggy Genie · Spatial MCP
              </div>
              <div>
                <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight md:text-3xl">
                  Crave it. Speak it.
                  <br />
                  <span className="text-amber-300">Ordered safely.</span>
                </h2>
                <p className="mt-2 max-w-xs text-xs leading-relaxed text-white/85 md:text-[13px]">
                  120 restaurants across 6 Indian cities with hard code-level allergen, diet, and single-use confirmation guardrails over Streamable HTTP MCP.
                </p>
                <div className="mt-4 hidden flex-wrap gap-2 sm:flex">
                  <span className="rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[10.5px] font-bold backdrop-blur-md">
                    3,000 Dishes
                  </span>
                  <span className="rounded-full border border-emerald-300/40 bg-emerald-500/25 px-3 py-1 text-[10.5px] font-bold backdrop-blur-md">
                    Zero Prompt-Only Safety
                  </span>
                  <span className="rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[10.5px] font-bold backdrop-blur-md">
                    Live Voice Ordering
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Form Side */}
        <div className={mode === 'auth' ? 'relative p-5 md:p-7' : 'relative'}>
          {mode === 'profile' && onClose && (
            <button
              type="button"
              aria-label="Close profile modal"
              onClick={onClose}
              className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/25">
              {mode === 'profile' ? <ShieldCheck className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                {mode === 'profile' ? 'Safety Profile & Address' : 'Sign in to Twiggy'}
              </h1>
              <p className="text-xs text-slate-500">
                {mode === 'profile'
                  ? 'Enforced in code on every MCP tool call'
                  : 'Use your account or jump into the live demo'}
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
                  className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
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
                    className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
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
                    className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-200"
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
                      className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400"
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
                      className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400"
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
                    className="w-full rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs outline-none focus:border-orange-400"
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
              className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-lg transition hover:bg-orange-600 disabled:opacity-60"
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
                className="w-full rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 py-2.5 text-xs font-bold text-orange-800 transition hover:from-orange-100 hover:to-amber-100"
              >
                Instant Demo · Veg · No Peanut · Bengaluru
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
