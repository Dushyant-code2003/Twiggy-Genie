import type {
  CartView,
  Order,
  OrderPreview,
  ToolTraceEntry,
  UserProfile,
} from '../../../shared/types';
import type { HealthInfo, MenuResponse, PreferenceSummary, SearchResponse } from './types';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || 'REQUEST_FAILED',
      data.message || `Request failed (${res.status})`,
      res.status,
    );
  }
  return data as T;
}

export const api = {
  health: () => apiFetch<HealthInfo>('/api/health'),
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: string;
    allergens: string[];
    budget: number;
  }) => apiFetch<{ user: UserProfile; token: string }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (email: string, password: string) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  demoLogin: () => apiFetch<{ user: UserProfile; token: string }>('/api/auth/demo', { method: 'POST' }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => apiFetch<{ user: UserProfile; preferences: PreferenceSummary }>('/api/auth/me'),
  updateProfile: (updates: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
  generateMcpToken: () => apiFetch<{ token: string }>('/api/auth/mcp-token', { method: 'POST' }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<SearchResponse>(`/api/restaurants?${qs.toString()}`);
  },
  getMenu: (restaurantId: string, params?: { safe_only?: boolean; query?: string }) => {
    const qs = new URLSearchParams();
    if (params?.safe_only) qs.set('safe_only', 'true');
    if (params?.query) qs.set('query', params.query);
    return apiFetch<MenuResponse>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${qs.toString()}`);
  },

  getCart: () => apiFetch<CartView>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1) =>
    apiFetch<{ cart: CartView; added_item: { dish_id: string; dish_name: string; quantity: number } }>(
      '/api/cart/items',
      { method: 'POST', body: JSON.stringify({ dish_id, quantity }) },
    ),
  updateCartQty: (dishId: string, quantity: number) =>
    apiFetch<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  removeCartItem: (dishId: string) =>
    apiFetch<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, { method: 'DELETE' }),
  clearCart: () => apiFetch<CartView>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<Order>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
  listOrders: () => apiFetch<{ orders: Order[] }>('/api/orders'),
  cancelOrder: (orderId: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }),
};

export interface ChatStreamHandlers {
  onToolStart: (trace: ToolTraceEntry) => void;
  onToolEnd: (trace: ToolTraceEntry) => void;
  onToken: (text: string) => void;
  onPreview: (preview: OrderPreview) => void;
  onOrder: (order: Order) => void;
  onCart: (cart: CartView) => void;
  onDone: (payload: {
    reply: string;
    tool_traces: ToolTraceEntry[];
    preview: OrderPreview | null;
    order: Order | null;
    metrics: { tool_call_count: number; latency_ms: number; estimated_cost_usd: number; model: string };
  }) => void;
  onError: (message: string, code?: string) => void;
}

export async function streamGenieChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  handlers: ChatStreamHandlers,
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, history }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    handlers.onError(err.message || 'Failed to reach Genie', err.error);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let sawTerminalEvent = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      const lines = part.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      let data: unknown;
      try {
        data = JSON.parse(dataStr);
      } catch {
        continue;
      }

      switch (event) {
        case 'tool_start':
          handlers.onToolStart(data as ToolTraceEntry);
          break;
        case 'tool_end':
          handlers.onToolEnd(data as ToolTraceEntry);
          break;
        case 'token':
          handlers.onToken((data as { text: string }).text);
          break;
        case 'preview':
          handlers.onPreview(data as OrderPreview);
          break;
        case 'order':
          handlers.onOrder(data as Order);
          break;
        case 'cart':
          handlers.onCart(data as CartView);
          break;
        case 'done':
          sawTerminalEvent = true;
          handlers.onDone(data as Parameters<ChatStreamHandlers['onDone']>[0]);
          break;
        case 'error': {
          sawTerminalEvent = true;
          const e = data as { message: string; code?: string };
          handlers.onError(e.message, e.code);
          break;
        }
      }
    }
  }

  if (!sawTerminalEvent) {
    handlers.onError('The connection dropped before Genie finished responding. Please try again.', 'STREAM_INTERRUPTED');
  }
}

/**
 * Streams live order updates over SSE using fetch + Authorization header
 * (never leaks bearer tokens into query strings). Includes automatic reconnect
 * with exponential backoff and stops cleanly on unsubscribe or 401/403.
 */
export function subscribeOrderStream(onOrderUpdate: (order: Order) => void): () => void {
  const token = getStoredToken();
  if (!token) return () => {};

  let closed = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  const scheduleReconnect = () => {
    if (closed) return;
    attempt += 1;
    const delayMs = Math.min(30_000, 1500 * Math.pow(2, attempt - 1));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (closed) return;
    const currentToken = getStoredToken();
    if (!currentToken) return;

    controller = new AbortController();
    try {
      const res = await fetch('/api/orders/stream', {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${currentToken}`,
        },
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        closed = true;
        return;
      }
      if (!res.ok || !res.body) {
        scheduleReconnect();
        return;
      }

      attempt = 0;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Support both \n\n and \r\n\r\n SSE block separators
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          let event = 'message';
          const dataLines: string[] = [];
          for (const rawLine of block.split(/\r?\n/)) {
            if (rawLine.startsWith(':') || !rawLine.trim()) continue;
            if (rawLine.startsWith('event:')) {
              event = rawLine.slice(6).trim();
            } else if (rawLine.startsWith('data:')) {
              dataLines.push(rawLine.slice(5).trimStart());
            }
          }
          if (event !== 'order_update' || dataLines.length === 0) continue;
          try {
            const order = JSON.parse(dataLines.join('\n')) as Order;
            onOrderUpdate(order);
          } catch {
            // ignore malformed event
          }
        }
      }

      if (!closed) {
        scheduleReconnect();
      }
    } catch {
      if (!closed) {
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    controller?.abort();
  };
}
