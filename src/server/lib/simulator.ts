import type { Order, OrderEvent, OrderStatus } from '../../shared/types.js';
import { config } from '../config.js';
import { getDb } from '../db/index.js';

const LIFECYCLE_STEPS: Array<{ status: OrderStatus; note: string }> = [
  { status: 'ACCEPTED', note: 'Restaurant accepted your order and queued preparation.' },
  { status: 'PREPARING', note: 'Chef is freshly preparing your dishes.' },
  { status: 'OUT_FOR_DELIVERY', note: 'Delivery partner picked up your order and is on the way.' },
  { status: 'DELIVERED', note: 'Order delivered. Enjoy your meal!' },
];

type OrderListener = (order: Order) => void;

class OrderSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private listeners = new Map<string, Set<OrderListener>>();
  private userListeners = new Map<string, Set<OrderListener>>();

  subscribe(orderId: string, listener: OrderListener): () => void {
    if (!this.listeners.has(orderId)) this.listeners.set(orderId, new Set());
    this.listeners.get(orderId)!.add(listener);
    return () => {
      const set = this.listeners.get(orderId);
      if (set) {
        set.delete(listener);
        if (set.size === 0) this.listeners.delete(orderId);
      }
    };
  }

  subscribeUser(userId: string, listener: OrderListener): () => void {
    if (!this.userListeners.has(userId)) this.userListeners.set(userId, new Set());
    this.userListeners.get(userId)!.add(listener);
    return () => {
      const set = this.userListeners.get(userId);
      if (set) {
        set.delete(listener);
        if (set.size === 0) this.userListeners.delete(userId);
      }
    };
  }

  emit(order: Order): void {
    const orderSet = this.listeners.get(order.id);
    if (orderSet) {
      for (const fn of orderSet) {
        try {
          fn(order);
        } catch {
          // ignore listener error
        }
      }
    }
    const userSet = this.userListeners.get(order.user_id);
    if (userSet) {
      for (const fn of userSet) {
        try {
          fn(order);
        } catch {
          // ignore listener error
        }
      }
    }
  }

  start(orderId: string, stepMs = config.simulatorStepMs): void {
    this.stop(orderId);
    if (stepMs <= 0) return;

    const advance = async () => {
      try {
        const db = await getDb();
        const row = await db.queryOne<{
          id: string;
          user_id: string;
          status: OrderStatus;
          items: string;
          subtotal: number;
          delivery_fee: number;
          tax: number;
          total: number;
          eta_minutes: number;
          delivery_address: string;
          city: string;
          confirmation_id: string;
          events: string;
          created_at: string;
          updated_at: string;
        }>('SELECT * FROM orders WHERE id = ?', [orderId]);

        if (!row || row.status === 'CANCELLED' || row.status === 'DELIVERED') {
          this.stop(orderId);
          return;
        }

        const currentIndex = LIFECYCLE_STEPS.findIndex((s) => s.status === row.status);
        const nextStep = LIFECYCLE_STEPS[currentIndex + 1];
        if (!nextStep) {
          this.stop(orderId);
          return;
        }

        const now = new Date().toISOString();
        const events: OrderEvent[] = JSON.parse(row.events || '[]');
        events.push({ status: nextStep.status, note: nextStep.note, at: now });

        await db.execute(
          'UPDATE orders SET status = ?, events = ?, updated_at = ? WHERE id = ?',
          [nextStep.status, JSON.stringify(events), now, orderId],
        );

        const updatedOrder: Order = {
          id: row.id,
          user_id: row.user_id,
          status: nextStep.status,
          items: JSON.parse(row.items || '[]'),
          subtotal: Number(row.subtotal),
          delivery_fee: Number(row.delivery_fee),
          tax: Number(row.tax),
          total: Number(row.total),
          eta_minutes: Number(row.eta_minutes),
          delivery_address: row.delivery_address,
          city: row.city,
          confirmation_id: row.confirmation_id,
          events,
          created_at: row.created_at,
          updated_at: now,
        };

        this.emit(updatedOrder);

        if (nextStep.status === 'DELIVERED') {
          this.stop(orderId);
        } else {
          const timer = setTimeout(advance, stepMs);
          timer.unref?.();
          this.timers.set(orderId, timer);
        }
      } catch (err) {
        console.error('[Simulator] Error advancing order', orderId, err);
        this.stop(orderId);
      }
    };

    const timer = setTimeout(advance, stepMs);
    timer.unref?.();
    this.timers.set(orderId, timer);
  }

  stop(orderId: string): void {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  stopAll(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  /** Resume active order timers after a server restart so live orders never stall. */
  async resumeActiveOrders(stepMs = config.simulatorStepMs): Promise<number> {
    if (stepMs <= 0) return 0;
    const db = await getDb();
    const active = await db.query<{ id: string }>(
      `SELECT id FROM orders WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')`,
    );
    for (const row of active) {
      if (!this.timers.has(row.id)) {
        this.start(row.id, stepMs);
      }
    }
    return active.length;
  }
}

export const orderSimulator = new OrderSimulator();
