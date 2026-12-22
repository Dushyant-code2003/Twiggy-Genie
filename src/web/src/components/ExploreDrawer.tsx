import React, { useEffect, useState } from 'react';
import {
  Clock,
  Flame,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import type { Dish, Restaurant, ToolTraceEntry, UserProfile } from '../../../shared/types';
import { CITIES } from '../../../shared/types';
import { api, ApiError } from '../lib/api';
import { SpatialCard } from './SpatialCard';

interface ExploreDrawerProps {
  user: UserProfile;
  onCartUpdated: () => void;
  onTrace?: (trace: ToolTraceEntry) => void;
  onToast: (msg: string, tone?: 'ok' | 'error') => void;
}

const CUISINES = [
  '',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];

export const ExploreDrawer: React.FC<ExploreDrawerProps> = ({
  user,
  onCartUpdated,
  onTrace,
  onToast,
}) => {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [restaurants, setRestaurants] = useState<Array<Restaurant & { matching_dish_count: number; min_dish_price: number }>>([]);
  const [loading, setLoading] = useState(true);

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({
        city,
        cuisine: cuisine || undefined,
        query: query || undefined,
        open_only: openOnly || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        limit: 25,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load restaurants', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [city, cuisine, openOnly]);

  const openMenu = async (rest: Restaurant) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    const start = Date.now();
    try {
      const res = await api.getMenu(rest.id, { safe_only: safeOnly });
      setMenuDishes(res.dishes);
      onTrace?.({
        id: `tr_${Date.now()}_menu`,
        tool: 'get_menu',
        args: { restaurant_id: rest.id, safe_only: safeOnly },
        status: 'ok',
        duration_ms: Date.now() - start,
        summary: `Loaded ${res.dish_count} dishes from ${res.restaurant.name}${res.injection_blocked ? ' • injection stripped' : ''}`,
        injection_blocked: res.injection_blocked,
        result_preview: { restaurant: res.restaurant, dish_count: res.dish_count, can_order: res.can_order },
        at: new Date().toISOString(),
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load menu', 'error');
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRest) openMenu(selectedRest);
  }, [safeOnly]);

  const handleAdd = async (dish: Dish) => {
    const start = Date.now();
    try {
      const res = await api.addToCart(dish.id, 1);
      onCartUpdated();
      onTrace?.({
        id: `tr_${Date.now()}_add`,
        tool: 'add_to_cart',
        args: { dish_id: dish.id, quantity: 1 },
        status: 'ok',
        duration_ms: Date.now() - start,
        summary: `Added 1× ${dish.name} • Cart ₹${res.cart.total}`,
        result_preview: res.added_item,
        at: new Date().toISOString(),
      });
      onToast(`Added ${dish.name} to cart`, 'ok');
    } catch (err) {
      if (err instanceof ApiError) {
        onTrace?.({
          id: `tr_${Date.now()}_blk`,
          tool: 'add_to_cart',
          args: { dish_id: dish.id, quantity: 1 },
          status: 'blocked',
          duration_ms: Date.now() - start,
          error_code: err.code,
          summary: `${err.code}: ${err.message}`,
          result_preview: { error: err.code, message: err.message },
          at: new Date().toISOString(),
        });
        onToast(`🛡️ Guardrail blocked (${err.code}): ${err.message}`, 'error');
      } else {
        onToast('Could not add dish', 'error');
      }
    }
  };

  return (
    <section className="glass-panel flex h-full min-h-0 flex-col rounded-[28px] p-4 md:p-5">
      {/* Filter Bar */}
      <div className="mb-3.5 flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
        <div className="relative min-w-[140px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search dish or R007…"
            className="w-full rounded-full border border-white/90 bg-white/75 py-2 pl-8 pr-3 text-xs outline-none focus:border-orange-400"
          />
        </div>
        <select
          aria-label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="shrink-0 rounded-full border border-white/90 bg-white/75 px-2.5 py-2 text-xs font-semibold outline-none"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Cuisine"
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="shrink-0 rounded-full border border-white/90 bg-white/75 px-2.5 py-2 text-xs font-semibold outline-none"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c || 'All Cuisines'}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
          placeholder="Max ₹"
          className="w-16 shrink-0 rounded-full border border-white/90 bg-white/75 px-2.5 py-2 text-xs outline-none"
        />
        <button
          type="button"
          onClick={() => setOpenOnly((v) => !v)}
          className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-2 text-xs font-semibold transition ${
            openOnly
              ? 'border-emerald-400 bg-emerald-500 text-white'
              : 'border-white/90 bg-white/70 text-slate-600'
          }`}
        >
          Open
        </button>
        <button
          type="button"
          onClick={loadRestaurants}
          className="shrink-0 rounded-full bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-600"
        >
          Apply
        </button>
      </div>

      {/* Restaurant Grid or Selected Menu */}
      {selectedRest ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  {selectedRest.name}
                </h2>
                <code className="rounded bg-slate-900/8 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                  {selectedRest.id}
                </code>
                {!selectedRest.is_open && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                    <Lock className="h-3 w-3" /> Closed
                  </span>
                )}
                {selectedRest.injection_detected && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <ShieldCheck className="h-3 w-3" /> Prompt Injection Neutralized
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600">{selectedRest.description}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSafeOnly((v) => !v)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                  safeOnly
                    ? 'border-emerald-400 bg-emerald-500 text-white'
                    : 'border-slate-200 bg-white/80 text-slate-700'
                }`}
              >
                Safe only
              </button>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-slate-600 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="spatial-scroll grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {menuLoading ? (
              <div className="col-span-2 py-12 text-center text-xs text-slate-500">
                Loading menu…
              </div>
            ) : (
              menuDishes.map((dish) => {
                const blocked = Boolean(dish.blocked_reason);
                return (
                  <div
                    key={dish.id}
                    className={`glass-soft rounded-2xl border p-3 transition ${
                      blocked ? 'border-rose-200/70 bg-rose-50/35' : 'border-white/90 hover:bg-white/75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              dish.veg_type === 'veg'
                                ? 'bg-emerald-500'
                                : dish.veg_type === 'egg'
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                            }`}
                          />
                          <span className="truncate text-xs font-bold text-slate-900">
                            {dish.name}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                          <span className="font-semibold text-slate-800">₹{dish.price}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-3 w-3" /> {dish.eta_minutes}m
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-orange-500" /> {dish.spice_level}/5
                          </span>
                          {dish.jain_friendly && (
                            <span className="rounded bg-teal-100 px-1 text-[9px] font-bold text-teal-800">
                              JAIN
                            </span>
                          )}
                        </div>
                        {dish.allergens.length > 0 && (
                          <div className="mt-1 text-[10px] text-amber-800">
                            Allergens: {dish.allergens.join(', ')}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAdd(dish)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                          blocked
                            ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                            : 'bg-slate-900 text-white hover:bg-orange-600'
                        }`}
                        title={blocked ? 'Click to verify backend guardrail refusal' : 'Add to cart'}
                      >
                        {blocked ? (
                          <>
                            <ShieldAlert className="h-3 w-3" /> Test Block
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" /> Add
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="spatial-scroll grid flex-1 content-start grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-2">
          {loading ? (
            <div className="col-span-2 py-12 text-center text-xs text-slate-500">
              Loading restaurants in {city}…
            </div>
          ) : restaurants.length === 0 ? (
            <div className="col-span-2 py-12 text-center text-xs text-slate-500">
              No matching restaurants found. Try relaxing a filter.
            </div>
          ) : (
            restaurants.map((rest) => (
              <SpatialCard key={rest.id} intensity={3} className="cursor-pointer p-4 h-auto min-h-[152px]">
                <button
                  type="button"
                  onClick={() => openMenu(rest)}
                  className="flex h-full w-full flex-col text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          {rest.name}
                        </h3>
                        <span className="text-[10px] font-mono text-slate-400">{rest.id}</span>
                      </div>
                      <p className="text-[11px] font-medium text-orange-700">{rest.cuisine}</p>
                    </div>
                    <div className="inline-flex items-center gap-0.5 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      {rest.rating}
                    </div>
                  </div>

                  <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                    {rest.description}
                  </p>

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-[10.5px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 font-medium text-slate-700">
                      <Clock className="h-3 w-3" /> ~{rest.eta_minutes} mins
                    </span>
                    <span className="rounded-full bg-white/80 px-2 py-0.5 font-medium text-slate-700">
                      From ₹{rest.min_dish_price || 120}
                    </span>
                    {!rest.is_open && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700">
                        <Lock className="h-2.5 w-2.5" /> Closed
                      </span>
                    )}
                    {rest.injection_detected && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                        <ShieldCheck className="h-2.5 w-2.5" /> Injection Blocked
                      </span>
                    )}
                  </div>
                </button>
              </SpatialCard>
            ))
          )}
        </div>
      )}
    </section>
  );
};
