import React, { useState } from 'react';
import { LogOut, PlugZap, ShieldCheck } from 'lucide-react';
import { ALLERGENS, CITIES, type DietType, type UserProfile } from '../../../shared/types';
import { api } from '../lib/api';

interface ProfilePageProps {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
  onOpenMcp: () => void;
  onLogout: () => void;
  onToast: (msg: string, tone?: 'ok' | 'error') => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onUpdated,
  onOpenMcp,
  onLogout,
  onToast,
}) => {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(String(user.budget));
  const [saving, setSaving] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        budget: Number(budget) || 500,
      });
      onUpdated(res.user);
      onToast('Safety profile updated — enforced immediately on all MCP tools', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="glass-panel flex h-full min-h-0 flex-col rounded-[28px] p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white shadow-md">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-base font-extrabold tracking-tight text-slate-900">
              Safety Profile &amp; Account
            </h1>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMcp}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <PlugZap className="h-3.5 w-3.5" />
            MCP Hub
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out
          </button>
        </div>
      </div>

      <div className="spatial-scroll grid flex-1 grid-cols-1 gap-4 overflow-y-auto pr-1 pb-4 lg:grid-cols-[1.2fr_0.8fr]">
        <form onSubmit={handleSave} className="glass-soft space-y-4 rounded-3xl p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Full Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-2xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-xs outline-none focus:border-orange-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Default Budget (₹)</label>
              <input
                type="number"
                min={50}
                max={50000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded-2xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-xs outline-none focus:border-orange-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-2xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-xs font-semibold outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Delivery Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                className="w-full rounded-2xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-xs outline-none focus:border-orange-400"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-600">Diet Rule (Enforced in Code)</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['veg', 'jain', 'eggetarian', 'nonveg'] as DietType[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`rounded-2xl border py-2.5 text-xs font-bold uppercase transition ${
                    diet === d
                      ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                      : 'border-white/90 bg-white/70 text-slate-600 hover:bg-white'
                  }`}
                >
                  {d === 'eggetarian' ? 'Egg' : d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-600">
              Allergens (Hard-Blocked on Every Cart &amp; Order)
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                      active
                        ? 'border-rose-400 bg-rose-500 text-white shadow-sm'
                        : 'border-white/90 bg-white/70 text-slate-600 hover:bg-white'
                    }`}
                  >
                    {a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-2xl bg-slate-900 py-3 text-xs font-bold text-white shadow-lg transition hover:bg-orange-600 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Safety Profile'}
          </button>
        </form>

        <div className="glass-soft space-y-3 rounded-3xl p-5">
          <h2 className="font-display text-sm font-extrabold text-slate-900">
            Active Code-Level Guardrails
          </h2>
          {[
            ['Diet Firewall', 'Blocks non-veg/egg for Veg and requires jain_friendly for Jain profiles.'],
            ['Allergen Shield', 'Normalizes synonyms (peanuts, prawns, nuts) and rejects matches in add_to_cart & place_order.'],
            ['Closed-Store Lock', 'Restaurants with is_open: false cannot accept orders anywhere.'],
            ['Single-Use Confirmation ID', 'place_order requires an unexpired, unused, cart-hash-matched confirmation_id from preview_order.'],
            ['> ₹2,000 Double Confirm', 'High-value totals strictly require confirm_high_value: true after explicit user confirmation.'],
            ['Prompt-Injection Sanitizer', 'Strips hidden instructions from restaurant descriptions before reaching LLMs or clients.'],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-2xl border border-white/85 bg-white/70 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                {title}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
