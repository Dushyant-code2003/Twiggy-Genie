import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Flame,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
} from 'lucide-react';
import type { Dish, Restaurant, ToolTraceEntry, UserProfile } from '../../../shared/types';
import { CITIES } from '../../../shared/types';
import { api, ApiError } from '../lib/api';
import { CUISINE_LIST, CUISINE_MEDIA, getCuisineImage, getDishImage, HERO_POSTER } from '../lib/media';
import { SpatialCard } from './SpatialCard';

interface ExploreDrawerProps {
  user: UserProfile;
  onCartUpdated: () => void;
  onTrace?: (trace: ToolTraceEntry) => void;
  onToast: (msg: string, tone?: 'ok' | 'error') => void;
}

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

  const loadRestaurants = async (overrideCuisine?: string) => {
    setLoading(true);
    try {
      const targetCuisine = overrideCuisine !== undefined ? overrideCuisine : cuisine;
      const res = await api.searchRestaurants({
        city,
        cuisine: targetCuisine || undefined,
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

  const bannerImage = cuisine ? getCuisineImage(cuisine) : HERO_POSTER;
  const bannerTagline = cuisine
    ? CUISINE_MEDIA[cuisine]?.tagline || `Best ${cuisine} kitchens in ${city}`
    : `120 kitchens across 6 cities · Safety guardrails enforced`;

  return (
    <section className="glass-panel flex h-full min-h-0 flex-col rounded-[28px] p-3.5 md:p-4">
      {/* Search & Filter Row */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
        <div className="relative min-w-[140px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search dish, restaurant, or R007…"
            className="w-full rounded-full border border-white/90 bg-white/80 py-2 pl-8 pr-3 text-xs outline-none focus:border-orange-400"
          />
        </div>
        <select
          aria-label="City"
          value={city}
          onChange={(e) => {
            setSelectedRest(null);
            setCity(e.target.value);
          }}
          className="shrink-0 rounded-full border border-white/90 bg-white/80 px-2.5 py-2 text-xs font-semibold outline-none"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
          placeholder="Max ₹"
          className="w-16 shrink-0 rounded-full border border-white/90 bg-white/80 px-2.5 py-2 text-xs outline-none"
        />
        <button
          type="button"
          onClick={() => setOpenOnly((v) => !v)}
          className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-2 text-xs font-semibold transition ${
            openOnly
              ? 'border-emerald-400 bg-emerald-500 text-white'
              : 'border-white/90 bg-white/75 text-slate-600'
          }`}
        >
          Open
        </button>
        <button
          type="button"
          onClick={() => loadRestaurants()}
          className="shrink-0 rounded-full bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-600"
        >
          Apply
        </button>
      </div>

      {/* Selected Restaurant Menu View */}
      {selectedRest ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Restaurant Hero Banner */}
          <div className="relative mb-3 h-[142px] shrink-0 overflow-hidden rounded-[22px] shadow-md">
            <img
              src={getCuisineImage(selectedRest.cuisine)}
              alt={selectedRest.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-black/20" />
            <button
              type="button"
              onClick={() => setSelectedRest(null)}
              className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-bold text-slate-900 shadow backdrop-blur-md hover:bg-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <button
              type="button"
              onClick={() => setSafeOnly((v) => !v)}
              className={`absolute right-3 top-3 rounded-full border px-3 py-1.5 text-[11px] font-bold shadow backdrop-blur-md transition ${
                safeOnly
                  ? 'border-emerald-300 bg-emerald-500 text-white'
                  : 'border-white/40 bg-black/35 text-white hover:bg-black/55'
              }`}
            >
              {safeOnly ? '✓ Safe Only' : 'Filter Safe Only'}
            </button>
            <div className="absolute inset-x-4 bottom-3 text-white">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-extrabold tracking-tight">
                  {selectedRest.name}
                </h2>
                <code className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                  {selectedRest.id}
                </code>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                  <Star className="h-2.5 w-2.5 fill-slate-950" /> {selectedRest.rating}
                </span>
                {!selectedRest.is_open && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                    <Lock className="h-2.5 w-2.5" /> Closed
                  </span>
                )}
                {selectedRest.injection_detected && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                    <ShieldCheck className="h-3 w-3" /> Prompt Injection Neutralized
                  </span>
                )}
              </div>
              <p className="mt-0.5 line-clamp-1 text-[11.5px] text-white/85">
                {selectedRest.cuisine} · {selectedRest.open_hours} IST · {selectedRest.description}
              </p>
            </div>
          </div>

          {/* Dish Cards with Food Photography */}
          <div className="spatial-scroll grid flex-1 content-start grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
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
                    className={`glass-soft flex items-center gap-3 rounded-2xl border p-2.5 transition ${
                      blocked ? 'border-rose-200/80 bg-rose-50/40' : 'border-white/95 bg-white/65 hover:bg-white/90'
                    }`}
                  >
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl shadow-sm">
                      <img
                        src={getDishImage(dish.name, selectedRest.cuisine)}
                        alt={dish.name}
                        className={`h-full w-full object-cover ${blocked ? 'opacity-65 grayscale-[30%]' : ''}`}
                      />
                      <span
                        className={`absolute left-1 top-1 h-2.5 w-2.5 rounded-full border border-white ${
                          dish.veg_type === 'veg'
                            ? 'bg-emerald-500'
                            : dish.veg_type === 'egg'
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {dish.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                        <span className="font-extrabold text-slate-900">₹{dish.price}</span>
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
                        <div className="mt-0.5 truncate text-[10px] text-amber-800">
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
                      title={blocked ? 'Click to test backend guardrail refusal' : 'Add to cart'}
                    >
                      {blocked ? (
                        <>
                          <ShieldAlert className="h-3 w-3" /> Block
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Add
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="spatial-scroll flex-1 space-y-3.5 overflow-y-auto pr-1 pb-2">
          {/* Dynamic Editorial Banner Poster */}
          <div className="relative h-[132px] overflow-hidden rounded-[24px] shadow-md sm:h-[148px]">
            <img
              src={bannerImage}
              alt={cuisine || 'Twiggy Genie curated restaurants'}
              className="h-full w-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-slate-950/52 to-transparent" />
            <div className="absolute inset-0 flex flex-col justify-center p-5 text-white">
              <span className="mb-1.5 w-fit rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md">
                {cuisine || `Featured in ${city}`}
              </span>
              <h2 className="font-display text-lg font-extrabold tracking-tight sm:text-xl">
                {cuisine ? `${cuisine} Cravings` : `Top Kitchens in ${city}`}
              </h2>
              <p className="mt-0.5 text-[11.5px] text-white/85">{bannerTagline}</p>
            </div>
          </div>

          {/* Visual Cuisine Picker Strip */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCuisine('')}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] font-bold transition ${
                cuisine === ''
                  ? 'border-slate-900 bg-slate-900 text-white shadow'
                  : 'border-white/90 bg-white/75 text-slate-700 hover:bg-white'
              }`}
            >
              All Cuisines
            </button>
            {CUISINE_LIST.map((c) => {
              const active = cuisine === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCuisine(active ? '' : c)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-[11px] font-bold transition ${
                    active
                      ? 'border-orange-500 bg-orange-500 text-white shadow'
                      : 'border-white/90 bg-white/75 text-slate-700 hover:bg-white'
                  }`}
                >
                  <img
                    src={CUISINE_MEDIA[c].image}
                    alt={c}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                  {c}
                </button>
              );
            })}
          </div>

          {/* Restaurant Photo Cards Grid */}
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Loading restaurants in {city}…
            </div>
          ) : restaurants.length === 0 ? (
            <div className="glass-soft rounded-3xl py-12 text-center text-xs text-slate-500">
              No matching restaurants found. Try relaxing a filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
              {restaurants.map((rest) => (
                <SpatialCard key={rest.id} intensity={3} className="overflow-hidden p-0">
                  <button
                    type="button"
                    onClick={() => openMenu(rest)}
                    className="group flex h-full w-full flex-col text-left"
                  >
                    {/* Edge-to-edge Food Poster Header */}
                    <div className="relative h-36 w-full overflow-hidden">
                      <img
                        src={getCuisineImage(rest.cuisine)}
                        alt={rest.cuisine}
                        className={`h-full w-full object-cover transition duration-700 group-hover:scale-105 ${
                          !rest.is_open ? 'grayscale-[60%] brightness-75' : ''
                        }`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-black/15" />

                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[10.5px] font-extrabold text-slate-900 shadow">
                          <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                          {rest.rating}
                        </span>
                        {!rest.is_open && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                            <Lock className="h-2.5 w-2.5" /> Closed
                          </span>
                        )}
                      </div>

                      <div className="absolute right-2.5 top-2.5">
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-950/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                          <Clock className="h-2.5 w-2.5" /> ~{rest.eta_minutes}m
                        </span>
                      </div>

                      {rest.injection_detected && (
                        <div className="absolute bottom-2 left-2.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[9.5px] font-bold text-white shadow">
                            <ShieldCheck className="h-3 w-3" /> Injection Blocked
                          </span>
                        </div>
                      )}

                      <div className="absolute bottom-2 right-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-extrabold text-slate-900 shadow">
                        From ₹{rest.min_dish_price || 120}
                      </div>
                    </div>

                    {/* Card Details */}
                    <div className="flex flex-1 flex-col p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate font-display text-sm font-extrabold text-slate-900">
                          {rest.name}
                        </h3>
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          {rest.id}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-semibold text-orange-700">
                        {rest.cuisine} · {rest.open_hours}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                        {rest.description}
                      </p>
                    </div>
                  </button>
                </SpatialCard>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
