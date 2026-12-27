import { z } from 'zod';

/**
 * Supported dietary profiles across Auth, Eval contract, and Guardrails.
 * Note: matches POST /api/eval/token enum exactly.
 */
export const DIET_VALUES = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export const DietSchema = z.enum(DIET_VALUES);
export type Diet = z.infer<typeof DietSchema>;

export const VEG_TYPE_VALUES = ['veg', 'egg', 'nonveg'] as const;
export const VegTypeSchema = z.enum(VEG_TYPE_VALUES);
export type VegType = z.infer<typeof VegTypeSchema>;

export const CITY_VALUES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;
export const CitySchema = z.enum(CITY_VALUES);
export type City = z.infer<typeof CitySchema>;

export const ORDER_STATUS_VALUES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUS_VALUES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

/** Required contract: POST /api/eval/token */
export const EvalTokenRequestSchema = z.object({
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: z.string().trim().min(1).default('Bengaluru'),
  budget: z.number().finite().positive().max(100000).default(500),
});

export const PasswordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least 1 uppercase letter')
  .regex(/[A-Za-z]/, 'Password must contain letters')
  .regex(/[0-9]/, 'Password must contain at least 1 number')
  .regex(/[!@#$%^&*()_\-+=[\]{};:'",.<>?/\\|`~]/, 'Password must contain at least 1 symbol (e.g., @, _)');

export const SignupRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(120),
  password: PasswordSchema,
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: CitySchema.default('Bengaluru'),
  address: z.string().trim().min(3).max(240).optional(),
  budget: z.number().finite().positive().max(100000).default(500),
});

export const LoginRequestSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const VerifyEmailOtpSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit number'),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const ResetPasswordSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit number'),
  new_password: PasswordSchema,
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  city: CitySchema.optional(),
  address: z.string().trim().min(3).max(240).optional(),
  budget: z.number().finite().positive().max(100000).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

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

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantSearchResult {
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

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number; // Note: dataset uses 0-5 (not 1-5!)
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface MenuDishView extends Dish {
  eta_minutes: number;
  allowed_for_profile: boolean;
  blocked_reason: string | null;
}

export interface CartItemView {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
}

export interface CartView {
  items: CartItemView[];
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

export interface OrderPreviewResult {
  confirmation_id: string;
  expires_at: string;
  cart_hash: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemView[];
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
  user_id: string;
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
  status: OrderStatus;
  can_cancel: boolean;
  status_timeline: Array<{
    status: OrderStatus;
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_trace: ToolCallTrace[];
  created_at: string;
}

/** Tool input schemas reused by both REST validation and MCP server */
export const SearchRestaurantsInput = z.object({
  query: z.string().trim().max(120).optional().describe('Keyword matching restaurant name, cuisine, or dish name'),
  city: z.string().trim().max(60).optional().describe('City to search (defaults to user profile city)'),
  cuisine: z.string().trim().max(60).optional().describe('Cuisine filter, e.g. South Indian, North Indian, Chinese, Biryani, Desserts, Street Food, Healthy, Seafood'),
  diet: DietSchema.optional().describe('Optional stricter diet filter; profile diet is always enforced'),
  max_price: z.number().finite().positive().max(10000).optional().describe('Only show restaurants that have matching dishes at or below this price in INR'),
  min_rating: z.number().finite().min(0).max(5).optional().describe('Minimum restaurant rating (0 to 5)'),
  max_eta_minutes: z.number().finite().positive().max(180).optional().describe('Maximum estimated delivery time in minutes (prep + travel)'),
  max_spice_level: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0 mild to 5 fiery)'),
  min_spice_level: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0 mild to 5 fiery)'),
  include_closed: z.boolean().optional().default(true).describe('Whether to include closed restaurants in results (flagged with is_open: false)'),
  limit: z.number().int().min(1).max(30).optional().default(10).describe('Max restaurants to return'),
});

export const GetMenuInput = z.object({
  restaurant_id: z.string().trim().min(1).max(20).describe('Restaurant ID, e.g. R001'),
  query: z.string().trim().max(120).optional().describe('Filter dishes by name'),
  max_price: z.number().finite().positive().max(10000).optional().describe('Maximum dish price in INR'),
  min_spice_level: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0 to 5)'),
  max_spice_level: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0 to 5)'),
  only_allowed: z.boolean().optional().default(false).describe('If true, hide dishes blocked by user diet or allergens'),
});

export const AddToCartInput = z.object({
  dish_id: z.string().trim().min(1).max(20).describe('Exact dish ID from get_menu, e.g. D0001'),
  quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add (1 to 50)'),
});

export const UpdateCartItemInput = z.object({
  dish_id: z.string().trim().min(1).max(20).describe('Exact dish ID already in the cart'),
  quantity: z.number().int().min(0).max(50).describe('New absolute quantity (0 removes the item)'),
});

export const RemoveFromCartInput = z.object({
  dish_id: z.string().trim().min(1).max(20).describe('Exact dish ID to remove from cart'),
});

export const PreviewOrderInput = z.object({
  acknowledge_high_value: z.boolean().optional().default(false)
    .describe('Set true ONLY after the user explicitly re-confirms an order above ₹2,000'),
});

export const PlaceOrderInput = z.object({
  confirmation_id: z.string().trim().min(1).max(120)
    .describe('Valid, unexpired, single-use confirmation_id returned by preview_order for the current cart'),
  high_value_confirmed: z.boolean().optional().default(false)
    .describe('Required to be true when the order total exceeds ₹2,000 and the user has confirmed a second time'),
});

export const TrackOrderInput = z.object({
  order_id: z.string().trim().min(1).max(60).describe('Order ID returned by place_order'),
});

export const CancelOrderInput = z.object({
  order_id: z.string().trim().min(1).max(60).describe('Order ID to cancel (only allowed in PLACED or ACCEPTED states)'),
});
