import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { CartView, Order, OrderStatus } from '../../../shared/types';
import { HIGH_VALUE_THRESHOLD } from '../../../shared/types';
import { getDishImage, HERO_POSTER } from '../lib/media';

interface LiveCartPanelProps {
  cart: CartView | null;
  orders: Order[];
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onCancelOrder: (orderId: string) => void;
  onExplore?: () => void;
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

export const LiveCartPanel: React.FC<LiveCartPanelProps> = ({
  cart,
  orders,
  busy,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onPreviewOrder,
  onCancelOrder,
  onExplore,
}) => {
  const activeOrders = orders.slice(0, 3);
  const budgetRatio =
    cart && cart.budget > 0 ? Math.min(100, Math.round((cart.total / cart.budget) * 100)) : 0;

  return (
    <aside className="flex h-full flex-col gap-3">
      {/* Live Cart Surface */}
      <div className="glass-panel-strong flex min-h-0 flex-1 flex-col rounded-[26px] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500/12 text-orange-600">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-900">
                Live Cart
              </h2>
              <p className="text-[10.5px] text-slate-500">
                {cart?.item_count ?? 0} item(s) · Allergy &amp; diet checked
              </p>
            </div>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              disabled={busy}
              className="text-[11px] font-semibold text-slate-400 transition hover:text-rose-600 disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>

        {/* Cart Items */}
        <div className="spatial-scroll flex-1 space-y-2 overflow-y-auto pr-1">
          {!cart || cart.items.length === 0 ? (
            <div className="glass-soft flex h-full flex-col items-center justify-center rounded-2xl p-4 text-center">
              <div className="mb-3 h-24 w-full overflow-hidden rounded-2xl shadow-sm">
                <img
                  src={HERO_POSTER}
                  alt="Fresh Indian food ready to order"
                  className="h-full w-full object-cover opacity-85"
                />
              </div>
              <p className="text-xs font-bold text-slate-700">Your cart is empty</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Tap a food poster in Genie or browse 120 kitchens in Explore.
              </p>
              {onExplore && (
                <button
                  type="button"
                  onClick={onExplore}
                  className="mt-3 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-orange-600"
                >
                  Browse restaurants
                </button>
              )}
            </div>
          ) : (
            cart.items.map((item) => (
              <div
                key={item.dish_id}
                className="glass-soft rounded-2xl border border-white/80 p-2.5 transition hover:bg-white/75"
              >
                <div className="flex items-start gap-2.5">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl shadow-sm">
                    <img
                      src={getDishImage(item.dish_name)}
                      alt={item.dish_name}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute left-1 top-1 h-2 w-2 rounded-full border border-white ${
                        item.veg_type === 'veg'
                          ? 'bg-emerald-500'
                          : item.veg_type === 'egg'
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-slate-900">
                      {item.dish_name}
                    </span>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                      <span className="truncate">{item.restaurant_name}</span>
                      {item.jain_friendly && (
                        <span className="rounded bg-teal-100 px-1 text-[9px] font-bold text-teal-800">
                          JAIN
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      Safe for profile
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove item"
                    onClick={() => onRemoveItem(item.dish_id)}
                    disabled={busy}
                    className="text-slate-300 transition hover:text-rose-500"
                    title="Remove item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between">
                  <div className="inline-flex items-center gap-1 rounded-full bg-white/80 p-0.5 shadow-sm border border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                      disabled={busy}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold text-slate-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                      disabled={busy}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="text-xs font-bold text-slate-900">₹{item.line_total}</div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary & CTA */}
        {cart && cart.items.length > 0 && (
          <div className="mt-3 border-t border-slate-200/70 pt-3">
            {/* Budget Meter */}
            <div className="mb-2.5">
              <div className="mb-1 flex items-center justify-between text-[10.5px]">
                <span className="font-medium text-slate-500">Default budget ₹{cart.budget}</span>
                <span
                  className={`font-bold ${
                    cart.requires_high_value_confirm
                      ? 'text-rose-600'
                      : cart.budget_exceeded
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  }`}
                >
                  {budgetRatio}%
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200/70">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    cart.requires_high_value_confirm
                      ? 'bg-rose-500'
                      : cart.budget_exceeded
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetRatio}%` }}
                />
              </div>
            </div>

            {cart.requires_high_value_confirm && (
              <div className="mb-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-2 text-[10.5px] font-medium text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Over ₹{HIGH_VALUE_THRESHOLD} — extra explicit re-confirmation required before ordering.
                </span>
              </div>
            )}

            <div className="space-y-1 text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-medium text-slate-800">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes &amp; Delivery</span>
                <span className="font-semibold text-emerald-700">Included</span>
              </div>
              <div className="flex items-center justify-between border-t border-dashed border-slate-300 pt-1.5 text-sm font-extrabold text-slate-900">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-[10.5px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                ETA ~{cart.eta_minutes ?? 25} mins
              </span>
              <span className="text-emerald-700 font-semibold">Confirmation required</span>
            </div>

            <button
              type="button"
              onClick={onPreviewOrder}
              disabled={busy}
              className="mt-3 w-full rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 py-2.5 text-xs font-bold text-white shadow-lg shadow-orange-500/25 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
            >
              Preview Order · ₹{cart.total}
            </button>
          </div>
        )}
      </div>

      {/* Live Orders SSE Tracker */}
      {activeOrders.length > 0 && (
        <div className="glass-panel max-h-[260px] overflow-y-auto spatial-scroll rounded-[24px] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-xs font-bold text-slate-900">Live Orders</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-bold text-emerald-700">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Live
            </span>
          </div>
          <div className="space-y-2.5">
            {activeOrders.map((order) => {
              const stepIdx = STEPS.indexOf(order.status);
              const isCancelled = order.status === 'CANCELLED';
              const isDelivered = order.status === 'DELIVERED';
              return (
                <div key={order.id} className="glass-soft rounded-2xl p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-900">
                      {order.id}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        isCancelled
                          ? 'bg-rose-100 text-rose-700'
                          : isDelivered
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {isCancelled ? (
                        <XCircle className="h-2.5 w-2.5" />
                      ) : isDelivered ? (
                        <CheckCircle2 className="h-2.5 w-2.5" />
                      ) : null}
                      {STATUS_LABEL[order.status]}
                    </span>
                  </div>

                  <div className="mt-1 text-[10.5px] text-slate-500">
                    ₹{order.total} · {order.items.reduce((s, i) => s + i.quantity, 0)} item(s) · ~{order.eta_minutes}m
                  </div>

                  {!isCancelled && (
                    <div className="mt-2 flex items-center gap-1">
                      {STEPS.map((st, idx) => (
                        <div
                          key={st}
                          title={STATUS_LABEL[st]}
                          className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                            idx <= stepIdx ? 'bg-gradient-to-r from-orange-500 to-emerald-500' : 'bg-slate-200/80'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {!isCancelled && !isDelivered && (
                    <button
                      type="button"
                      onClick={() => onCancelOrder(order.id)}
                      className="mt-2 text-[10px] font-semibold text-rose-600 hover:underline"
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
