import { Router } from 'express';
import { orderSimulator } from '../lib/simulator.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../services/commerce.js';
import { getUserPreferences } from '../services/preferences.js';
import { requireAuth, type AuthenticatedRequest } from './middleware.js';

export const commerceRouter = Router();

function paramStr(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] || '' : v || '';
}

commerceRouter.use(requireAuth);

commerceRouter.get('/restaurants', async (req: AuthenticatedRequest, res, next) => {
  try {
    const q = req.query;
    const data = await searchRestaurants(req.user!, {
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice_level: q.min_spice_level ? Number(q.min_spice_level) : undefined,
      max_spice_level: q.max_spice_level ? Number(q.max_spice_level) : undefined,
      open_only: q.open_only === 'true',
      limit: q.limit ? Number(q.limit) : 20,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req: AuthenticatedRequest, res, next) => {
  try {
    const q = req.query;
    const data = await getMenu(req.user!, paramStr(req.params.id), {
      safe_only: q.safe_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await viewCart(req.user!));
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/cart/items', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { dish_id, quantity, replace_cart } = req.body ?? {};
    const result = await addToCart(req.user!, String(dish_id || ''), Number(quantity ?? 1), {
      replace_cart: Boolean(replace_cart),
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/session-constraints', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { getDb } = await import('../db/index.js');
    const db = await getDb();
    await db.execute('DELETE FROM user_session_constraints WHERE user_id = ?', [req.user!.id]);
    res.json({ ok: true, message: 'Temporary chat-stated allergies and diet overrides cleared.' });
  } catch (err) {
    next(err);
  }
});

commerceRouter.patch('/cart/items/:dishId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await updateCartItemQuantity(req.user!, paramStr(req.params.dishId), Number(req.body?.quantity));
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart/items/:dishId', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await removeFromCart(req.user!, paramStr(req.params.dishId)));
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await clearCart(req.user!));
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await previewOrder(req.user!));
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { confirmation_id, confirm_high_value } = req.body ?? {};
    const order = await placeOrder(req.user!, String(confirmation_id || ''), {
      confirm_high_value: Boolean(confirm_high_value),
    });
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ orders: await listOrders(req.user!) });
  } catch (err) {
    next(err);
  }
});

/** G3: Live order status updates pushed over Server-Sent Events (all user orders). */
commerceRouter.get('/orders/stream', async (req: AuthenticatedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let closed = false;
  const send = (event: string, data: unknown) => {
    if (closed || res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send('connected', { user_id: req.user!.id, at: new Date().toISOString() });

  const unsubscribe = orderSimulator.subscribeUser(req.user!.id, (order) => {
    send('order_update', order);
  });

  const keepAlive = setInterval(() => {
    if (closed || res.writableEnded || res.destroyed) return;
    res.write(': keepalive\n\n');
  }, 15000);

  req.on('close', () => {
    closed = true;
    clearInterval(keepAlive);
    unsubscribe();
  });
});

commerceRouter.get('/orders/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await trackOrder(req.user!, paramStr(req.params.id)));
  } catch (err) {
    next(err);
  }
});

/** G3: Live SSE stream for a single order. */
commerceRouter.get('/orders/:id/stream', async (req: AuthenticatedRequest, res, next) => {
  try {
    const order = await trackOrder(req.user!, paramStr(req.params.id));
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    let closed = false;
    const send = (event: string, data: unknown) => {
      if (closed || res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send('order_update', order);

    const unsubscribe = orderSimulator.subscribe(order.id, (updated) => {
      send('order_update', updated);
    });

    const keepAlive = setInterval(() => {
      if (closed || res.writableEnded || res.destroyed) return;
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      closed = true;
      clearInterval(keepAlive);
      unsubscribe();
    });
  } catch (err) {
    if (err instanceof CommerceError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    next(err);
  }
});

commerceRouter.post('/orders/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await cancelOrder(req.user!, paramStr(req.params.id)));
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/preferences', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await getUserPreferences(req.user!));
  } catch (err) {
    next(err);
  }
});
