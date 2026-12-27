import { useEffect, useState } from 'react';
import {
  Compass,
  LogOut,
  Package,
  ShieldCheck,
  ShoppingBag,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken } from './api';
import { AuthView } from './components/AuthView';
import { CartPanel } from './components/CartPanel';
import { ChatPanel } from './components/ChatPanel';
import { ExplorePanel } from './components/ExplorePanel';
import { OrdersPanel } from './components/OrdersPanel';
import { ProfileModal } from './components/ProfileModal';
import type {
  CartView,
  ChatMessage,
  OrderRecord,
  SuggestionsResponse,
  ToolCallTrace,
  UserPreferences,
  UserProfile,
} from './types';

type RightTab = 'cart' | 'orders' | 'explore';

export function App() {
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [llmConfigured, setLlmConfigured] = useState(true);
  const [booting, setBooting] = useState(Boolean(getStoredToken()));

  const [rightTab, setRightTab] = useState<RightTab>('cart');
  const [showProfile, setShowProfile] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveTools, setLiveTools] = useState<
    Array<{ name: string; args: Record<string, unknown>; done?: boolean; isError?: boolean; durationMs?: number }>
  >([]);

  async function hydrateWorkspace() {
    try {
      const [health, profileRes, cartRes, ordersRes, historyRes, suggRes] = await Promise.all([
        api.health(),
        api.getProfile(),
        api.getCart(),
        api.getOrders(),
        api.getChatHistory(),
        api.getSuggestions(),
      ]);
      setLlmConfigured(health.llm_configured);
      setUser(profileRes.user);
      setPreferences(profileRes.preferences);
      setCart(cartRes);
      setOrders(ordersRes.orders);
      setMessages(historyRes.messages);
      setSuggestions(suggRes);
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    if (token) {
      void hydrateWorkspace();
    } else {
      setBooting(false);
    }
  }, [token]);

  async function handleSendMessage(text: string) {
    if (streaming) return;
    const optimisticUserMsg: ChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: text,
      tool_trace: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setStreaming(true);
    setStreamingText('');
    setLiveTools([]);

    let accText = '';
    const collectedTraces: ToolCallTrace[] = [];

    await api.streamChat(text, {
      onToolStart: (name, args) => {
        setLiveTools((prev) => [...prev, { name, args, done: false }]);
      },
      onToolResult: (trace) => {
        collectedTraces.push(trace);
        setLiveTools((prev) =>
          prev.map((item) =>
            !item.done && item.name === trace.name
              ? { ...item, done: true, isError: trace.isError, durationMs: trace.durationMs }
              : item,
          ),
        );
      },
      onToken: (chunk) => {
        accText += chunk;
        setStreamingText(accText);
      },
      onCart: (nextCart) => {
        setCart(nextCart);
      },
      onOrders: (nextOrders) => {
        setOrders(nextOrders);
      },
      onDone: ({ message }) => {
        setMessages((prev) => [...prev, message]);
        setStreaming(false);
        setStreamingText('');
        setLiveTools([]);
      },
      onUnauthorized: () => {
        setStoredToken(null);
        setToken(null);
        setUser(null);
        setMessages([]);
        setCart(null);
        setOrders([]);
        setStreaming(false);
        setStreamingText('');
        setLiveTools([]);
        setSessionNotice('Your session expired (server restarted). Please log in or start a new demo session.');
      },
      onError: (err) => {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `Sorry, something went wrong: ${err}`,
            tool_trace: collectedTraces,
            created_at: new Date().toISOString(),
          },
        ]);
        setStreaming(false);
        setStreamingText('');
        setLiveTools([]);
      },
    });
  }

  async function handleClearChat() {
    await api.clearChatHistory();
    setMessages([]);
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center text-stone-500 text-sm">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthView
        notice={sessionNotice}
        onAuthenticated={(newUser, newToken) => {
          setSessionNotice(null);
          setUser(newUser);
          setToken(newToken);
        }}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#fffaf5]">
      {/* Top Navbar */}
      <header className="h-14 shrink-0 bg-white border-b border-stone-200/80 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-stone-900 tracking-tight truncate">Twiggy Genie</span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            <ShieldCheck className="w-3 h-3" /> MCP Guardrails ON
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200/70 text-stone-800 transition cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-orange-600" />
            <span className="hidden md:inline">{user.city} ·</span>
            <span className="capitalize font-semibold">{user.diet}</span>
            {user.allergens.length > 0 && (
              <span className="hidden sm:inline text-red-600">
                (no {user.allergens.join(', ')})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 2-column workspace */}
      <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto p-3 md:p-4 grid lg:grid-cols-12 gap-3 md:gap-4">
        {/* Left: Genie Chat */}
        <section className="lg:col-span-7 xl:col-span-8 min-h-0 h-full">
          <ChatPanel
            user={user}
            messages={messages}
            suggestions={suggestions}
            preferences={preferences}
            streaming={streaming}
            streamingText={streamingText}
            liveTools={liveTools}
            llmConfigured={llmConfigured}
            onSend={handleSendMessage}
            onClearChat={handleClearChat}
          />
        </section>

        {/* Right: Tabbed Cart / Orders / Explore */}
        <aside className="lg:col-span-5 xl:col-span-4 min-h-0 h-full flex flex-col bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
          <div className="grid grid-cols-3 border-b border-stone-100 bg-stone-50/70 p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('cart')}
              className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                rightTab === 'cart' ? 'bg-white shadow-sm text-orange-600' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Cart {cart && cart.item_count > 0 ? `(${cart.item_count})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setRightTab('orders')}
              className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                rightTab === 'orders' ? 'bg-white shadow-sm text-orange-600' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Orders {orders.length > 0 ? `(${orders.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setRightTab('explore')}
              className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                rightTab === 'explore' ? 'bg-white shadow-sm text-orange-600' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              Explore
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {rightTab === 'cart' && (
              <CartPanel
                cart={cart}
                onCartChange={setCart}
                onOrderPlaced={(newOrder) => {
                  setOrders((prev) => [newOrder, ...prev]);
                  setRightTab('orders');
                }}
              />
            )}
            {rightTab === 'orders' && (
              <OrdersPanel
                orders={orders}
                onOrdersUpdate={setOrders}
                onReorderAsk={(prompt) => void handleSendMessage(prompt)}
              />
            )}
            {rightTab === 'explore' && (
              <ExplorePanel
                onCartChange={(nextCart) => {
                  setCart(nextCart);
                }}
              />
            )}
          </div>
        </aside>
      </main>

      {showProfile && (
        <ProfileModal
          user={user}
          token={token}
          onClose={() => setShowProfile(false)}
          onSaved={(updated) => {
            setUser(updated);
            void hydrateWorkspace();
          }}
        />
      )}
    </div>
  );
}
