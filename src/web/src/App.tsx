import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  CartView,
  ChatMessage,
  Order,
  OrderPreview,
  ToolTraceEntry,
  UserProfile,
} from '../../shared/types';
import { AmbientNav } from './components/AmbientNav';
import { AuthModal } from './components/AuthModal';
import { BottomTabBar } from './components/BottomTabBar';
import { ChatPane } from './components/ChatPane';
import { ExploreDrawer } from './components/ExploreDrawer';
import { LiveCartPanel } from './components/LiveCartPanel';
import { McpPage } from './components/McpPage';
import { OrdersPage } from './components/OrdersPage';
import { ProfilePage } from './components/ProfilePage';
import { ToolTraceRail } from './components/ToolTraceRail';
import {
  api,
  ApiError,
  getStoredToken,
  setStoredToken,
  streamGenieChat,
  subscribeOrderStream,
} from './lib/api';
import { useAppRouter } from './lib/router';
import type { PreferenceSummary } from './lib/types';
import { speakText, stopSpeaking } from './lib/voice';

export function App() {
  const [route, navigate] = useAppRouter();
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<PreferenceSummary | null>(null);
  const [llmConfigured, setLlmConfigured] = useState(true);

  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cartBusy, setCartBusy] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [traces, setTraces] = useState<ToolTraceEntry[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [voiceOutEnabled, setVoiceOutEnabled] = useState(false);
  const [mobileTracesOpen, setMobileTracesOpen] = useState(false);

  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'error' } | null>(null);

  const showToast = (msg: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4200);
  };

  const refreshWorkspace = async () => {
    const [cartData, orderData, meData] = await Promise.all([
      api.getCart(),
      api.listOrders(),
      api.me(),
    ]);
    setCart(cartData);
    setOrders(orderData.orders);
    setUser(meData.user);
    setPreferences(meData.preferences);
  };

  useEffect(() => {
    (async () => {
      try {
        const health = await api.health();
        setLlmConfigured(health.llm_configured);
      } catch {
        // Keep booting gracefully if /api/health has a transient blip during cold start.
      }
      try {
        if (getStoredToken()) {
          await refreshWorkspace();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setStoredToken(null);
          setUser(null);
        } else {
          showToast('Connection hiccup while loading your workspace. Please refresh.', 'error');
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  // G3: Live order status pushed via SSE into Genie chat, cart, orders page, and toasts.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeOrderStream((updated) => {
      setOrders((prev) => {
        const exists = prev.some((o) => o.id === updated.id);
        if (exists) return prev.map((o) => (o.id === updated.id ? updated : o));
        return [updated, ...prev];
      });

      // Push status transitions as live updates inside Genie chat (skip initial PLACED duplicate).
      if (updated.status !== 'PLACED') {
        const statusMsgId = `order_status_${updated.id}_${updated.status}`;
        const labelMap: Record<Order['status'], string> = {
          PLACED: 'Order placed',
          ACCEPTED: 'Restaurant accepted your order',
          PREPARING: 'Kitchen is preparing your food',
          OUT_FOR_DELIVERY: 'Your order is out for delivery',
          DELIVERED: 'Order delivered — enjoy your meal!',
          CANCELLED: 'Order cancelled',
        };
        const latestEvent = updated.events[updated.events.length - 1];
        setMessages((prev) => {
          if (prev.some((m) => m.id === statusMsgId)) return prev;
          return [
            ...prev,
            {
              id: statusMsgId,
              role: 'assistant',
              content: `**Order ${updated.id} update:** ${labelMap[updated.status]}.${latestEvent?.note ? ` ${latestEvent.note}` : ''}`,
              order: updated,
              created_at: updated.updated_at || new Date().toISOString(),
            },
          ];
        });
      }

      if (
        updated.status === 'ACCEPTED' ||
        updated.status === 'OUT_FOR_DELIVERY' ||
        updated.status === 'DELIVERED'
      ) {
        showToast(`Order ${updated.id} is now ${updated.status.replace(/_/g, ' ')}`, 'ok');
      }
    });
    return unsubscribe;
  }, [user?.id]);

  const handleAuthSuccess = async (loggedInUser: UserProfile, token?: string) => {
    if (token) setStoredToken(token);
    setUser(loggedInUser);
    await refreshWorkspace();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    stopSpeaking();
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setTraces([]);
    navigate('/');
  };

  const handleSendChat = async (text: string) => {
    if (streaming) return;
    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    const assistantId = `m_${Date.now()}_a`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    };

    // Pending preview & confirmation_id live server-side in pending_previews (never trusted from client history).
    const history = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, placeholder]);
    setStreaming(true);

    let fullReply = '';

    try {
      await streamGenieChat(text, history, {
        onToolStart: (trace) => {
          setTraces((prev) => [trace, ...prev].slice(0, 60));
        },
        onToolEnd: (trace) => {
          setTraces((prev) => prev.map((t) => (t.id === trace.id ? trace : t)));
        },
        onToken: (tok) => {
          fullReply += tok;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: fullReply } : m)),
          );
        },
        onPreview: (preview) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, preview } : m)),
          );
        },
        onOrder: (order) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, order } : m)),
          );
          setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        },
        onCart: (nextCart) => {
          setCart(nextCart);
        },
        onDone: (payload) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: payload.reply || fullReply,
                    preview: payload.preview ?? m.preview,
                    order: payload.order ?? m.order,
                  }
                : m,
            ),
          );
          if (voiceOutEnabled && payload.reply) {
            speakText(payload.reply);
          }
          setStreaming(false);
        },
        onError: (msg) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: `⚠️ ${msg}` } : m)),
          );
          setStreaming(false);
        },
      });
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: '⚠️ Could not reach Genie right now. Please check your connection and try again.' }
            : m,
        ),
      );
      setStreaming(false);
    }
  };

  const handleConfirmPreview = async (preview: OrderPreview) => {
    setCartBusy(true);
    try {
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_extra_confirmation,
      );
      setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
      const nextCart = await api.getCart();
      setCart(nextCart);
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_ord`,
          role: 'assistant',
          content: `Confirmed! Your order **${order.id}** is placed for **₹${order.total}**. Live status updates are streaming right now.`,
          order,
          created_at: new Date().toISOString(),
        },
      ]);
      setTraces((prev) => [
        {
          id: `tr_${Date.now()}`,
          tool: 'place_order',
          args: {
            confirmation_id: preview.confirmation_id,
            confirm_high_value: preview.requires_extra_confirmation,
          },
          status: 'ok',
          duration_ms: 42,
          summary: `Order ${order.id} placed (PLACED) • ₹${order.total}`,
          result_preview: order,
          at: new Date().toISOString(),
        },
        ...prev,
      ]);
      showToast(`Order ${order.id} placed!`, 'ok');
      navigate('/orders');
    } catch (err) {
      const msg = err instanceof ApiError ? `${err.code}: ${err.message}` : 'Failed to place order';
      showToast(msg, 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewFromCart = async () => {
    setCartBusy(true);
    try {
      const preview = await api.previewOrder();
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_prev`,
          role: 'assistant',
          content: preview.confirmation_prompt,
          preview,
          created_at: new Date().toISOString(),
        },
      ]);
      setTraces((prev) => [
        {
          id: `tr_${Date.now()}`,
          tool: 'preview_order',
          args: {},
          status: 'ok',
          duration_ms: 28,
          summary: `Preview ready: ₹${preview.total} • ${preview.confirmation_id}`,
          result_preview: preview,
          at: new Date().toISOString(),
        },
        ...prev,
      ]);
      navigate('/');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Preview failed', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setCartBusy(true);
    try {
      setCart(await api.updateCartQty(dishId, qty));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleRemoveItem = async (dishId: string) => {
    setCartBusy(true);
    try {
      setCart(await api.removeCartItem(dishId));
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      setCart(await api.clearCart());
    } finally {
      setCartBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const updated = await api.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      showToast(`Cancelled order ${orderId}`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order', 'error');
    }
  };

  const handleReorderDish = async (dishId: string, dishName: string) => {
    try {
      const res = await api.addToCart(dishId, 1);
      setCart(res.cart);
      showToast(`Added ${dishName} to cart`, 'ok');
      navigate('/cart');
    } catch (err) {
      showToast(
        err instanceof ApiError ? `🛡️ ${err.code}: ${err.message}` : 'Could not reorder dish',
        'error',
      );
    }
  };

  const hasActiveOrder = orders.some(
    (o) => !['DELIVERED', 'CANCELLED'].includes(o.status),
  );
  const cartCount = cart?.item_count ?? 0;

  return (
    <div className="spatial-canvas flex h-[100dvh] flex-col overflow-hidden">
      {/* Ambient floating light-field orbs */}
      <div
        className="spatial-aura h-[420px] w-[420px] bg-orange-200/70"
        style={{ top: '-120px', left: '-80px' }}
      />
      <div
        className="spatial-aura h-[380px] w-[380px] bg-emerald-200/60"
        style={{ top: '24%', right: '-100px', animationDelay: '-6s' }}
      />
      <div
        className="spatial-aura h-[340px] w-[340px] bg-indigo-200/60"
        style={{ bottom: '-90px', left: '35%', animationDelay: '-11s' }}
      />

      {booting ? (
        <div className="relative z-10 flex flex-1 items-center justify-center text-sm font-semibold text-slate-600">
          Initializing Twiggy Genie spatial workspace…
        </div>
      ) : !user ? (
        <AuthModal mode="auth" onSuccess={handleAuthSuccess} />
      ) : (
        <>
          <AmbientNav
            user={user}
            route={route}
            onNavigate={navigate}
            cartCount={cartCount}
            hasActiveOrder={hasActiveOrder}
            voiceOutEnabled={voiceOutEnabled}
            onToggleVoiceOut={() => {
              if (voiceOutEnabled) stopSpeaking();
              setVoiceOutEnabled((v) => !v);
            }}
            onLogout={handleLogout}
            llmConfigured={llmConfigured}
          />

          {/* Main Route Viewport — single-screen app on mobile, multi-pane spatial desktop */}
          <main className="relative z-10 mx-auto flex w-full max-w-[1520px] flex-1 min-h-0 overflow-hidden px-3 pb-[84px] pt-1 md:px-6 lg:pb-5 lg:pt-2">
            {route === '/' && (
              <div className="grid h-full w-full min-h-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(250px,0.72fr)_minmax(290px,0.8fr)]">
                <div className="h-full min-h-0">
                  <ChatPane
                    user={user}
                    messages={messages}
                    streaming={streaming}
                    llmConfigured={llmConfigured}
                    preferences={preferences}
                    traceCount={traces.length}
                    onOpenMobileTraces={() => setMobileTracesOpen(true)}
                    onSend={handleSendChat}
                    onConfirmPreview={handleConfirmPreview}
                    onOpenExplore={() => navigate('/explore')}
                  />
                </div>
                <div className="hidden h-full min-h-0 lg:block">
                  <ToolTraceRail traces={traces} onClear={() => setTraces([])} />
                </div>
                <div className="hidden h-full min-h-0 lg:block">
                  <LiveCartPanel
                    cart={cart}
                    orders={orders}
                    busy={cartBusy}
                    onUpdateQty={handleUpdateQty}
                    onRemoveItem={handleRemoveItem}
                    onClearCart={handleClearCart}
                    onPreviewOrder={handlePreviewFromCart}
                    onCancelOrder={handleCancelOrder}
                    onExplore={() => navigate('/explore')}
                  />
                </div>
              </div>
            )}

            {route === '/explore' && (
              <div className="grid h-full w-full min-h-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="h-full min-h-0">
                  <ExploreDrawer
                    user={user}
                    onCartUpdated={async () => setCart(await api.getCart())}
                    onTrace={(trace) => setTraces((prev) => [trace, ...prev].slice(0, 60))}
                    onToast={showToast}
                  />
                </div>
                <div className="hidden h-full min-h-0 lg:block">
                  <LiveCartPanel
                    cart={cart}
                    orders={orders}
                    busy={cartBusy}
                    onUpdateQty={handleUpdateQty}
                    onRemoveItem={handleRemoveItem}
                    onClearCart={handleClearCart}
                    onPreviewOrder={handlePreviewFromCart}
                    onCancelOrder={handleCancelOrder}
                    onExplore={() => navigate('/explore')}
                  />
                </div>
              </div>
            )}

            {route === '/cart' && (
              <div className="mx-auto h-full w-full max-w-2xl min-h-0">
                <LiveCartPanel
                  cart={cart}
                  orders={orders}
                  busy={cartBusy}
                  onUpdateQty={handleUpdateQty}
                  onRemoveItem={handleRemoveItem}
                  onClearCart={handleClearCart}
                  onPreviewOrder={handlePreviewFromCart}
                  onCancelOrder={handleCancelOrder}
                  onExplore={() => navigate('/explore')}
                />
              </div>
            )}

            {route === '/orders' && (
              <div className="h-full w-full min-h-0">
                <OrdersPage
                  orders={orders}
                  preferences={preferences}
                  onCancelOrder={handleCancelOrder}
                  onReorderDish={handleReorderDish}
                  onExplore={() => navigate('/explore')}
                />
              </div>
            )}

            {route === '/mcp-hub' && (
              <div className="h-full w-full min-h-0">
                <McpPage />
              </div>
            )}

            {route === '/profile' && (
              <div className="h-full w-full min-h-0">
                <ProfilePage
                  user={user}
                  onUpdated={(u) => setUser(u)}
                  onOpenMcp={() => navigate('/mcp-hub')}
                  onLogout={handleLogout}
                  onToast={showToast}
                />
              </div>
            )}
          </main>

          {/* Mobile App-Like Floating Bottom Tab Bar */}
          <BottomTabBar
            route={route}
            onNavigate={navigate}
            cartCount={cartCount}
            hasActiveOrder={hasActiveOrder}
          />

          {/* Mobile MCP Tool Trace Bottom Sheet */}
          {mobileTracesOpen && (
            <div className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-900/30 backdrop-blur-sm lg:hidden">
              <div className="glass-panel-strong relative flex h-[74vh] flex-col rounded-t-[30px] p-3">
                <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-slate-300" />
                <button
                  type="button"
                  aria-label="Close traces"
                  onClick={() => setMobileTracesOpen(false)}
                  className="absolute right-4 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="min-h-0 flex-1">
                  <ToolTraceRail traces={traces} onClear={() => setTraces([])} />
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Floating Spatial Toast */}
      {toast && (
        <div className="fixed bottom-[90px] left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 text-center lg:bottom-5 lg:w-auto">
          <div
            className={`inline-block rounded-full border px-4 py-2 text-xs font-bold shadow-2xl backdrop-blur-xl ${
              toast.tone === 'error'
                ? 'border-rose-300 bg-rose-50/95 text-rose-900'
                : 'border-emerald-300 bg-emerald-50/95 text-emerald-900'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
