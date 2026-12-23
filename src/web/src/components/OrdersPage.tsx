import React from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  PackageCheck,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { Order, OrderStatus } from '../../../shared/types';
import { getDishImage, HERO_POSTER } from '../lib/media';
import type { PreferenceSummary } from '../lib/types';

interface OrdersPageProps {
  orders: Order[];
  preferences: PreferenceSummary | null;
  onCancelOrder: (orderId: string) => void;
  onReorderDish: (dishId: string, dishName: string) => void;
  onExplore: () => void;
}

const STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const OrdersPage: React.FC<OrdersPageProps> = ({
  orders,
  preferences,
  onCancelOrder,
  onReorderDish,
  onExplore,
}) => {
  return (
    <section className="glass-panel flex h-full min-h-0 flex-col rounded-[28px] p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
            <PackageCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-base font-extrabold tracking-tight text-slate-900">
              Orders &amp; Live Tracking
            </h1>
            <p className="text-xs text-slate-500">
              Real-time updates streamed over SSE · {orders.length} order(s)
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
          SSE Live Feed
        </span>
      </div>

      <div className="spatial-scroll flex-1 space-y-4 overflow-y-auto pr-1 pb-2">
        {/* G2 Preference Memory Card */}
        {preferences && preferences.usual_dishes.length > 0 && (
          <div className="glass-soft rounded-3xl border border-orange-200/70 bg-orange-50/45 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-orange-900">
              <Sparkles className="h-3.5 w-3.5 text-orange-600" />
              Your Usuals (Preference Memory)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {preferences.usual_dishes.map((d) => (
                <button
                  key={d.dish_id}
                  type="button"
                  onClick={() => onReorderDish(d.dish_id, d.dish_name)}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-white/90 bg-white/80 px-3 py-2.5 text-left transition hover:bg-white"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900">{d.dish_name}</div>
                    <div className="truncate text-[10.5px] text-slate-500">
                      {d.restaurant_name} · {d.count}× ordered
                    </div>
                  </div>
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                </button>
              ))}
            </div>
          </div>
        )}

        {orders.length === 0 ? (
          <div className="glass-soft overflow-hidden rounded-3xl">
            <div className="relative h-44 w-full overflow-hidden">
              <img
                src={HERO_POSTER}
                alt="Fresh Indian feast"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
              <div className="absolute inset-x-5 bottom-4 text-white">
                <h2 className="font-display text-lg font-extrabold">No orders yet</h2>
                <p className="mt-0.5 max-w-sm text-xs text-white/85">
                  Place your first safe order to watch live SSE status updates glide from kitchen to doorstep.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="text-xs font-medium text-slate-600">
                Ready to explore 120 kitchens &amp; 3,000 dishes?
              </span>
              <button
                type="button"
                onClick={onExplore}
                className="rounded-full bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-orange-600"
              >
                Browse Restaurants
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {orders.map((order) => {
              const stepIdx = STEPS.indexOf(order.status);
              const isCancelled = order.status === 'CANCELLED';
              const isDelivered = order.status === 'DELIVERED';
              const latestEvent = order.events[order.events.length - 1];

              return (
                <div
                  key={order.id}
                  className="glass-panel-strong rounded-3xl p-4 transition hover:bg-white/85"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <code className="font-mono text-xs font-extrabold text-slate-900">
                        {order.id}
                      </code>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        <span>ETA ~{order.eta_minutes}m</span>
                        <span>·</span>
                        <span>{new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                        isCancelled
                          ? 'bg-rose-100 text-rose-700'
                          : isDelivered
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-orange-100 text-orange-800'
                      }`}
                    >
                      {isCancelled ? (
                        <XCircle className="h-3 w-3" />
                      ) : isDelivered ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : null}
                      {STATUS_LABEL[order.status]}
                    </span>
                  </div>

                  {/* 5-Stage Progress Bar */}
                  {!isCancelled && (
                    <div className="mt-3">
                      <div className="flex gap-1.5">
                        {STEPS.map((st, idx) => (
                          <div key={st} className="flex-1">
                            <div
                              className={`h-1.5 rounded-full transition-all duration-500 ${
                                idx <= stepIdx
                                  ? 'bg-gradient-to-r from-orange-500 to-emerald-500'
                                  : 'bg-slate-200/80'
                              }`}
                            />
                            <div
                              className={`mt-1 hidden text-center text-[9px] font-semibold sm:block ${
                                idx <= stepIdx ? 'text-slate-700' : 'text-slate-400'
                              }`}
                            >
                              {STATUS_LABEL[st]}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {latestEvent && (
                    <p className="mt-2.5 rounded-xl bg-slate-900/5 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                      {latestEvent.note}
                    </p>
                  )}

                  <div className="mt-3 space-y-1.5 text-xs text-slate-700">
                    {order.items.map((item) => (
                      <div key={`${order.id}-${item.dish_id}`} className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <img
                            src={getDishImage(item.dish_name)}
                            alt={item.dish_name}
                            className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-sm"
                          />
                          <span className="truncate">
                            {item.quantity}× {item.dish_name}{' '}
                            <span className="text-[10.5px] text-slate-400">({item.restaurant_name})</span>
                          </span>
                        </div>
                        <span className="shrink-0 font-semibold">₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                    <div className="flex min-w-0 items-center gap-1 text-[10.5px] text-slate-500">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{order.delivery_address}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-extrabold text-slate-900">₹{order.total}</span>
                      {!isCancelled && !isDelivered && (
                        <button
                          type="button"
                          onClick={() => onCancelOrder(order.id)}
                          className="rounded-full bg-rose-50 px-3 py-1 text-[10.5px] font-bold text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
