import type {
  CartView,
  ChatConversation,
  ChatMessage,
  Diet,
  OrderPreview,
  OrderRecord,
  RestaurantItem,
  SuggestionsResponse,
  ToolCallTrace,
  UserPreferences,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.code);
  }
  return data as T;
}

export const api = {
  health: () => apiFetch<{ ok: boolean; llm_configured: boolean; llm_model: string }>('/api/health'),

  signup: (payload: {
    name: string;
    email: string;
    password: string;
    diet: Diet;
    allergens: string[];
    city: string;
    address?: string;
    budget: number;
  }) =>
    apiFetch<{
      token: string;
      user: UserProfile;
      verification_required?: boolean;
      otp_delivery?: 'resend' | 'demo_preview';
      dev_otp?: string;
    }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  sendVerificationOtp: () =>
    apiFetch<{
      ok: boolean;
      otp_delivery: 'resend' | 'demo_preview';
      dev_otp?: string;
    }>('/api/auth/send-verification-otp', { method: 'POST' }),

  verifyEmailOtp: (payload: { email: string; otp: string }) =>
    apiFetch<{ ok: boolean; user: UserProfile }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (payload: { email: string }) =>
    apiFetch<{
      ok: boolean;
      message: string;
      otp_delivery?: 'resend' | 'demo_preview';
      dev_otp?: string;
    }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify(payload) }),

  resetPassword: (payload: { email: string; otp: string; new_password: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),

  createDemoToken: (payload: { diet: Diet; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; user_id: string }>('/api/eval/token', { method: 'POST', body: JSON.stringify(payload) }),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getProfile: () => apiFetch<{ user: UserProfile; preferences: UserPreferences }>('/api/profile'),

  updateProfile: (payload: Partial<Pick<UserProfile, 'name' | 'diet' | 'allergens' | 'city' | 'address' | 'budget'>>) =>
    apiFetch<{ user: UserProfile }>('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) }),

  getSuggestions: () => apiFetch<SuggestionsResponse>('/api/suggestions'),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') q.set(k, String(v));
    }
    return apiFetch<{ restaurants: RestaurantItem[] }>(`/api/restaurants?${q.toString()}`);
  },

  getMenu: (restaurantId: string) =>
    apiFetch<{
      restaurant: {
        id: string;
        name: string;
        cuisine: string;
        is_open: boolean;
        rating: number;
        distance_km: number;
        description_flagged: boolean;
        merchant_description_untrusted: string;
      };
      dishes: Array<{
        id: string;
        name: string;
        veg_type: 'veg' | 'egg' | 'nonveg';
        jain_friendly: boolean;
        spice_level: number;
        allergens: string[];
        price: number;
        prep_minutes: number;
        eta_minutes: number;
        rating: number;
        allowed_for_profile: boolean;
        blocked_reason: string | null;
      }>;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  getCart: () => apiFetch<CartView>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1) =>
    apiFetch<CartView>('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id, quantity }) }),

  updateCartItem: (dishId: string, quantity: number) =>
    apiFetch<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => apiFetch<CartView>('/api/cart', { method: 'DELETE' }),

  previewOrder: (acknowledge_high_value = false) =>
    apiFetch<OrderPreview>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify({ acknowledge_high_value }),
    }),

  placeOrder: (confirmation_id: string, high_value_confirmed = false) =>
    apiFetch<OrderRecord>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    }),

  getOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),

  cancelOrder: (orderId: string) =>
    apiFetch<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }),

  listChats: () => apiFetch<{ conversations: ChatConversation[] }>('/api/chats'),

  createChat: (title?: string) =>
    apiFetch<{ conversation: ChatConversation }>('/api/chats', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  getChatMessages: (conversationId: string) =>
    apiFetch<{ conversation: ChatConversation; messages: ChatMessage[] }>(
      `/api/chats/${encodeURIComponent(conversationId)}/messages`,
    ),

  deleteChat: (conversationId: string) =>
    apiFetch<{ ok: boolean }>(`/api/chats/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    }),

  getChatHistory: (conversationId?: string) =>
    apiFetch<{ messages: ChatMessage[] }>(
      conversationId ? `/api/chat/history?conversation_id=${encodeURIComponent(conversationId)}` : '/api/chat/history',
    ),

  clearChatHistory: (conversationId?: string) =>
    apiFetch<{ ok: boolean }>(
      conversationId ? `/api/chat/history?conversation_id=${encodeURIComponent(conversationId)}` : '/api/chat/history',
      { method: 'DELETE' },
    ),

  async streamChat(
    message: string,
    conversationId: string | null,
    handlers: {
      onConversation?: (conv: { id: string; title: string; created_at: string; updated_at: string }) => void;
      onToolStart?: (name: string, args: Record<string, unknown>) => void;
      onToolResult?: (trace: ToolCallTrace) => void;
      onToken?: (chunk: string) => void;
      onCart?: (cart: CartView) => void;
      onOrders?: (orders: OrderRecord[]) => void;
      onDone?: (payload: { conversation_id: string; message: ChatMessage; latency_ms: number }) => void;
      onError?: (err: string) => void;
      onUnauthorized?: () => void;
    },
  ): Promise<void> {
    const token = getStoredToken();
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, conversation_id: conversationId ?? undefined }),
    });

    if (res.status === 401) {
      handlers.onUnauthorized?.();
      return;
    }

    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => null);
      handlers.onError?.(data?.error || `Request failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const lines = frame.split('\n');
        let eventName = 'message';
        let dataRaw = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
        }
        if (!dataRaw) continue;
        const parsed = JSON.parse(dataRaw);
        if (eventName === 'conversation') handlers.onConversation?.(parsed);
        else if (eventName === 'tool_start') handlers.onToolStart?.(parsed.name, parsed.args);
        else if (eventName === 'tool_result') handlers.onToolResult?.(parsed);
        else if (eventName === 'token') handlers.onToken?.(parsed.chunk);
        else if (eventName === 'cart') handlers.onCart?.(parsed);
        else if (eventName === 'orders') handlers.onOrders?.(parsed.orders);
        else if (eventName === 'done') handlers.onDone?.(parsed);
        else if (eventName === 'error') handlers.onError?.(parsed.message);
      }
    }
  },
};
