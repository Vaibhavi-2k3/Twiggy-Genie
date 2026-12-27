export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  email_verified?: boolean;
  created_at: string;
}

export interface CartItem {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
}

export interface CartView {
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  estimated_eta_minutes: number | null;
  profile_budget: number;
  exceeds_profile_budget: boolean;
  exceeds_high_value_threshold: boolean;
  guardrail_warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  cart_hash: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  exceeds_profile_budget: boolean;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
  next_step: string;
}

export interface OrderRecord {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  can_cancel: boolean;
  status_timeline: Array<{
    status: string;
    reached: boolean;
    timestamp: string | null;
  }>;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
}

export interface ToolCallTrace {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  isError: boolean;
  durationMs: number;
}

export interface ChatConversation {
  id: string;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_trace: ToolCallTrace[];
  created_at: string;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  merchant_description_untrusted: string;
  description_flagged: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  matching_dish_count: number;
  min_price: number | null;
}

export interface SuggestionsResponse {
  slot: string;
  headline: string;
  reason: string;
  prompts: string[];
  recommended_restaurants: RestaurantItem[];
}

export interface UserPreferences {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  usual_dishes: Array<{ dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }>;
}

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'] as const;
export const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const DIET_OPTIONS: Array<{ value: Diet; label: string }> = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];
