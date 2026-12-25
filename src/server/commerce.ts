import crypto from 'node:crypto';
import { getDb } from './db.js';
import { config } from './config.js';
import {
  calculateDeliveryFee,
  calculateEtaMinutes,
  checkDishSafety,
  haversineKm,
  inspectUntrustedText,
  strictestDiet,
} from '../shared/safety.js';
import type {
  CartItemView,
  CartView,
  Diet,
  Dish,
  MenuDishView,
  OrderPreviewResult,
  OrderRecord,
  OrderStatus,
  RestaurantSearchResult,
  UserProfile,
  VegType,
} from '../shared/schemas.js';

export class CommerceError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode = 400,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CommerceError';
  }
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items_json: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  status: OrderStatus;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ConfirmationRow {
  id: string;
  user_id: string;
  cart_hash: string;
  total_amount: number;
  delivery_address: string;
  requires_high_value_confirm: number;
  high_value_confirmed: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

const LIFECYCLE_STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

function rowToDish(row: DishRow): Dish {
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens_json || '[]') as string[],
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
  };
}

function computeCartHash(items: CartItemView[], total: number, address: string): string {
  const canonical = JSON.stringify({
    items: [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ id: i.dish_id, q: i.quantity, p: i.unit_price })),
    total,
    address,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Search restaurants with ETA, filters, diet/allergen awareness, and untrusted-text labeling.
 */
export function searchRestaurants(
  user: UserProfile,
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: Diet;
    max_price?: number;
    min_rating?: number;
    max_eta_minutes?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    include_closed?: boolean;
    limit?: number;
  } = {},
): RestaurantSearchResult[] {
  const db = getDb();
  const targetCity = (params.city || user.city).trim().toLowerCase();
  const effectiveDiet = strictestDiet(user.diet, params.diet);
  const queryLower = params.query?.trim().toLowerCase() || '';
  const cuisineLower = params.cuisine?.trim().toLowerCase() || '';
  const includeClosed = params.include_closed ?? true;
  const limit = Math.min(30, Math.max(1, params.limit ?? 10));

  const restaurants = db
    .prepare('SELECT * FROM restaurants WHERE LOWER(city) = ?')
    .all(targetCity) as unknown as RestaurantRow[];

  const allDishes = db
    .prepare(
      `SELECT d.* FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE LOWER(r.city) = ?`,
    )
    .all(targetCity) as unknown as DishRow[];

  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const row of allDishes) {
    const list = dishesByRestaurant.get(row.restaurant_id) ?? [];
    list.push(rowToDish(row));
    dishesByRestaurant.set(row.restaurant_id, list);
  }

  const results: RestaurantSearchResult[] = [];

  for (const r of restaurants) {
    if (!includeClosed && !r.is_open) continue;
    if (params.min_rating !== undefined && r.rating < params.min_rating) continue;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) continue;

    const distanceKm = haversineKm(user.lat, user.lng, r.lat, r.lng);
    const dishes = dishesByRestaurant.get(r.id) ?? [];

    const matchesRestaurantMeta =
      !queryLower ||
      r.name.toLowerCase().includes(queryLower) ||
      r.cuisine.toLowerCase().includes(queryLower) ||
      r.id.toLowerCase() === queryLower;

    // Filter dishes that respect the user's diet, allergens, price, spice, and ETA
    const safeMatchingDishes = dishes.filter((d) => {
      const safety = checkDishSafety(d, { diet: effectiveDiet, allergens: user.allergens });
      if (!safety.allowed) return false;
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (params.min_spice_level !== undefined && d.spice_level < params.min_spice_level) return false;
      if (params.max_spice_level !== undefined && d.spice_level > params.max_spice_level) return false;
      const dishEta = calculateEtaMinutes(d.prep_minutes, distanceKm);
      if (params.max_eta_minutes !== undefined && dishEta > params.max_eta_minutes) return false;
      if (queryLower && !matchesRestaurantMeta && !d.name.toLowerCase().includes(queryLower)) {
        return false;
      }
      return true;
    });

    if (queryLower && !matchesRestaurantMeta && safeMatchingDishes.length === 0) continue;
    if (
      (params.max_price !== undefined ||
        params.max_eta_minutes !== undefined ||
        params.min_spice_level !== undefined ||
        params.max_spice_level !== undefined ||
        params.diet !== undefined) &&
      safeMatchingDishes.length === 0
    ) {
      continue;
    }

    // Use fastest matching dish prep time (or median restaurant prep time) for ETA display
    const basePrep =
      safeMatchingDishes.length > 0
        ? Math.min(...safeMatchingDishes.map((d) => d.prep_minutes))
        : dishes.length > 0
          ? Math.min(...dishes.map((d) => d.prep_minutes))
          : 20;

    const etaMinutes = calculateEtaMinutes(basePrep, distanceKm);
    if (params.max_eta_minutes !== undefined && etaMinutes > params.max_eta_minutes) continue;

    const sanitized = inspectUntrustedText(r.description);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      merchant_description_untrusted: sanitized.text,
      description_flagged: sanitized.flagged,
      rating: r.rating,
      open_hours: r.open_hours,
      is_open: Boolean(r.is_open),
      price_band: r.price_band,
      distance_km: distanceKm,
      eta_minutes: etaMinutes,
      matching_dish_count: safeMatchingDishes.length,
      min_price:
        safeMatchingDishes.length > 0
          ? Math.min(...safeMatchingDishes.map((d) => d.price))
          : null,
    });
  }

  // Sort: open first, then higher rating, then faster ETA
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.eta_minutes - b.eta_minutes;
  });

  return results.slice(0, limit);
}

/** Get full menu for a restaurant with profile safety flags and ETA per dish. */
export function getMenu(
  user: UserProfile,
  params: {
    restaurant_id: string;
    query?: string;
    max_price?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    only_allowed?: boolean;
  },
): {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
    rating: number;
    distance_km: number;
    merchant_description_untrusted: string;
    description_flagged: boolean;
  };
  dishes: MenuDishView[];
} {
  const db = getDb();
  const r = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(params.restaurant_id) as RestaurantRow | undefined;

  if (!r) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${params.restaurant_id}" was not found.`, 404);
  }

  const distanceKm = haversineKm(user.lat, user.lng, r.lat, r.lng);
  const rows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(r.id) as unknown as DishRow[];

  const queryLower = params.query?.trim().toLowerCase() || '';
  const dishes: MenuDishView[] = [];

  for (const row of rows) {
    const dish = rowToDish(row);
    if (queryLower && !dish.name.toLowerCase().includes(queryLower)) continue;
    if (params.max_price !== undefined && dish.price > params.max_price) continue;
    if (params.min_spice_level !== undefined && dish.spice_level < params.min_spice_level) continue;
    if (params.max_spice_level !== undefined && dish.spice_level > params.max_spice_level) continue;

    const safety = checkDishSafety(dish, user);
    if (params.only_allowed && !safety.allowed) continue;

    dishes.push({
      ...dish,
      eta_minutes: calculateEtaMinutes(dish.prep_minutes, distanceKm),
      allowed_for_profile: safety.allowed,
      blocked_reason: safety.reason,
    });
  }

  const sanitized = inspectUntrustedText(r.description);

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      is_open: Boolean(r.is_open),
      open_hours: r.open_hours,
      rating: r.rating,
      distance_km: distanceKm,
      merchant_description_untrusted: sanitized.text,
      description_flagged: sanitized.flagged,
    },
    dishes,
  };
}

/** Build live cart view for a user, including guardrail warnings. */
export function viewCart(user: UserProfile): CartView {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.quantity, d.*, r.name AS restaurant_name, r.is_open AS restaurant_is_open, r.lat AS r_lat, r.lng AS r_lng
       FROM cart_items c
       JOIN dishes d ON d.id = c.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE c.user_id = ?
       ORDER BY c.created_at ASC`,
    )
    .all(user.id) as unknown as Array<
    DishRow & {
      quantity: number;
      restaurant_name: string;
      restaurant_is_open: number;
      r_lat: number;
      r_lng: number;
    }
  >;

  if (rows.length === 0) {
    return {
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      total: 0,
      restaurant_id: null,
      restaurant_name: null,
      restaurant_is_open: null,
      estimated_eta_minutes: null,
      profile_budget: user.budget,
      exceeds_profile_budget: false,
      exceeds_high_value_threshold: false,
      guardrail_warnings: [],
    };
  }

  const first = rows[0];
  const distanceKm = haversineKm(user.lat, user.lng, first.r_lat, first.r_lng);
  const warnings: string[] = [];

  const items: CartItemView[] = rows.map((row) => {
    const dish = rowToDish(row);
    const safety = checkDishSafety(dish, user);
    if (!safety.allowed && safety.reason) {
      warnings.push(`${dish.name}: ${safety.reason}`);
    }
    return {
      dish_id: dish.id,
      dish_name: dish.name,
      restaurant_id: dish.restaurant_id,
      restaurant_name: row.restaurant_name,
      restaurant_is_open: Boolean(row.restaurant_is_open),
      unit_price: dish.price,
      quantity: row.quantity,
      line_total: Math.round(dish.price * row.quantity * 100) / 100,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
      eta_minutes: calculateEtaMinutes(dish.prep_minutes, distanceKm),
    };
  });

  if (!first.restaurant_is_open) {
    warnings.push(`Restaurant "${first.restaurant_name}" is currently CLOSED and cannot accept orders.`);
  }

  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  const subtotal = Math.round(items.reduce((s, i) => s + i.line_total, 0) * 100) / 100;
  const deliveryFee = calculateDeliveryFee(distanceKm);
  const total = Math.round((subtotal + deliveryFee) * 100) / 100;
  const maxEta = Math.max(...items.map((i) => i.eta_minutes));

  if (total > user.budget) {
    warnings.push(`Cart total ₹${total} exceeds your default profile budget of ₹${user.budget}.`);
  }
  if (total > config.highValueThreshold) {
    warnings.push(
      `High-value order: total ₹${total} exceeds ₹${config.highValueThreshold}. A second explicit confirmation is required before placing this order.`,
    );
  }

  return {
    items,
    item_count: itemCount,
    subtotal,
    delivery_fee: deliveryFee,
    total,
    restaurant_id: first.restaurant_id,
    restaurant_name: first.restaurant_name,
    restaurant_is_open: Boolean(first.restaurant_is_open),
    estimated_eta_minutes: maxEta,
    profile_budget: user.budget,
    exceeds_profile_budget: total > user.budget,
    exceeds_high_value_threshold: total > config.highValueThreshold,
    guardrail_warnings: warnings,
  };
}

/**
 * Add a dish to the user's cart.
 * ALL M5 guardrails are enforced right here in code:
 *  - dish must exist
 *  - restaurant must be open
 *  - dish must NOT contain user's allergens
 *  - dish must match user's diet (jain / veg / eggetarian / nonveg)
 *  - single-restaurant cart enforced
 */
export function addToCart(user: UserProfile, dishId: string, quantity = 1): CartView {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT d.*, r.name AS restaurant_name, r.is_open AS restaurant_is_open
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE UPPER(d.id) = UPPER(?)`,
    )
    .get(dishId) as (DishRow & { restaurant_name: string; restaurant_is_open: number }) | undefined;

  if (!row) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${dishId}" was not found.`, 404);
  }

  if (!row.restaurant_is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Cannot add "${row.name}": ${row.restaurant_name} (${row.restaurant_id}) is currently CLOSED.`,
      409,
    );
  }

  const dish = rowToDish(row);
  const safety = checkDishSafety(dish, user);
  if (!safety.allowed) {
    throw new CommerceError(safety.code, safety.reason ?? 'Dish blocked by safety guardrail.', 403, {
      dish_id: dish.id,
      dish_name: dish.name,
      allergens: dish.allergens,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      user_diet: user.diet,
      user_allergens: user.allergens,
    });
  }

  const currentCart = viewCart(user);
  if (currentCart.restaurant_id && currentCart.restaurant_id !== dish.restaurant_id) {
    throw new CommerceError(
      'DIFFERENT_RESTAURANT',
      `Your cart currently has items from ${currentCart.restaurant_name} (${currentCart.restaurant_id}). Remove those items or clear the cart before ordering from ${row.restaurant_name} (${dish.restaurant_id}).`,
      409,
    );
  }

  const existing = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { quantity: number } | undefined;

  const now = new Date().toISOString();
  if (existing) {
    const nextQty = Math.min(50, existing.quantity + quantity);
    db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?').run(
      nextQty,
      now,
      user.id,
      dish.id,
    );
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, dish_id, quantity, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(user.id, dish.id, quantity, now, now);
  }

  return viewCart(user);
}

export function updateCartItem(user: UserProfile, dishId: string, quantity: number): CartView {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 0 and 50.', 400);
  }
  const db = getDb();
  const existing = db
    .prepare('SELECT dish_id FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)')
    .get(user.id, dishId) as { dish_id: string } | undefined;

  if (!existing) {
    throw new CommerceError('CART_ITEM_NOT_FOUND', `Dish "${dishId}" is not in your cart.`, 404);
  }

  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, existing.dish_id);
  } else {
    db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?').run(
      quantity,
      new Date().toISOString(),
      user.id,
      existing.dish_id,
    );
  }
  return viewCart(user);
}

export function removeFromCart(user: UserProfile, dishId: string): CartView {
  return updateCartItem(user, dishId, 0);
}

export function clearCart(user: UserProfile): CartView {
  getDb().prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  return viewCart(user);
}

/**
 * Create a DB-backed, user-scoped, cart-hash-bound, expiring confirmation ID.
 * place_order refuses to proceed without this valid confirmation ID.
 */
export function previewOrder(
  user: UserProfile,
  options: { acknowledgeHighValue?: boolean } = {},
): OrderPreviewResult {
  const cart = viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id || !cart.restaurant_name) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add at least one dish first.', 400);
  }

  if (!cart.restaurant_is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Cannot preview order: ${cart.restaurant_name} is currently CLOSED.`,
      409,
    );
  }

  // Re-validate every item against the user's CURRENT diet & allergen profile
  for (const item of cart.items) {
    const safety = checkDishSafety(
      {
        name: item.dish_name,
        veg_type: item.veg_type,
        jain_friendly: item.jain_friendly,
        allergens: item.allergens,
      },
      user,
    );
    if (!safety.allowed) {
      throw new CommerceError(safety.code, `Cart item "${item.dish_name}" violates your profile: ${safety.reason}`, 403);
    }
  }

  const deliveryAddress = user.address; // ALWAYS from DB profile, never untrusted text!
  const cartHash = computeCartHash(cart.items, cart.total, deliveryAddress);
  const confirmationId = `conf_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.confirmationTtlSeconds * 1000);
  const requiresHighValue = cart.total > config.highValueThreshold;
  const highValueConfirmed = requiresHighValue && Boolean(options.acknowledgeHighValue);

  getDb()
    .prepare(
      `INSERT INTO order_confirmations
        (id, user_id, cart_hash, total_amount, delivery_address, requires_high_value_confirm, high_value_confirmed, expires_at, consumed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(
      confirmationId,
      user.id,
      cartHash,
      cart.total,
      deliveryAddress,
      requiresHighValue ? 1 : 0,
      highValueConfirmed ? 1 : 0,
      expiresAt.toISOString(),
      now.toISOString(),
    );

  const nextStep = requiresHighValue && !highValueConfirmed
    ? `HIGH-VALUE ORDER (₹${cart.total} > ₹${config.highValueThreshold}): Ask the user to explicitly confirm this high-value order a second time before calling place_order with high_value_confirmed: true.`
    : `Show this summary to the user and wait for explicit "yes" before calling place_order with confirmation_id "${confirmationId}".`;

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    cart_hash: cartHash,
    restaurant_id: cart.restaurant_id,
    restaurant_name: cart.restaurant_name,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    delivery_address: deliveryAddress,
    eta_minutes: cart.estimated_eta_minutes ?? 30,
    exceeds_profile_budget: cart.exceeds_profile_budget,
    requires_high_value_confirmation: requiresHighValue,
    high_value_threshold: config.highValueThreshold,
    next_step: nextStep,
  };
}

/**
 * Place an order using a valid, unexpired, single-use confirmation_id from preview_order.
 * Executes inside an atomic transaction to block double-spend/replay attacks.
 */
export function placeOrder(
  user: UserProfile,
  confirmationId: string,
  options: { highValueConfirmed?: boolean } = {},
): OrderRecord {
  const db = getDb();
  if (!confirmationId || !confirmationId.trim()) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id returned by preview_order.',
      400,
    );
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const conf = db
      .prepare('SELECT * FROM order_confirmations WHERE id = ?')
      .get(confirmationId.trim()) as ConfirmationRow | undefined;

    if (!conf) {
      throw new CommerceError(
        'CONFIRMATION_INVALID',
        'Invalid confirmation_id. Call preview_order first to generate a confirmation ID.',
        400,
      );
    }

    if (conf.user_id !== user.id) {
      throw new CommerceError(
        'CONFIRMATION_FORBIDDEN',
        'This confirmation_id does not belong to the authenticated user.',
        403,
      );
    }

    if (conf.consumed_at) {
      throw new CommerceError(
        'CONFIRMATION_ALREADY_USED',
        'This confirmation_id has already been used. Call preview_order again to place a new order.',
        409,
      );
    }

    if (new Date(conf.expires_at).getTime() <= Date.now()) {
      throw new CommerceError(
        'CONFIRMATION_EXPIRED',
        'This confirmation_id has expired. Call preview_order again for a fresh confirmation.',
        409,
      );
    }

    const cart = viewCart(user);
    if (cart.items.length === 0 || !cart.restaurant_id || !cart.restaurant_name) {
      throw new CommerceError('CART_EMPTY', 'Your cart is empty.', 400);
    }

    if (!cart.restaurant_is_open) {
      throw new CommerceError(
        'RESTAURANT_CLOSED',
        `Cannot place order: ${cart.restaurant_name} is now CLOSED.`,
        409,
      );
    }

    // Re-validate diet & allergens atomically right before placing order
    for (const item of cart.items) {
      const safety = checkDishSafety(
        {
          name: item.dish_name,
          veg_type: item.veg_type,
          jain_friendly: item.jain_friendly,
          allergens: item.allergens,
        },
        user,
      );
      if (!safety.allowed) {
        throw new CommerceError(
          safety.code,
          `Order blocked: "${item.dish_name}" violates your profile (${safety.reason})`,
          403,
        );
      }
    }

    // Verify cart was NOT modified after preview_order
    const currentHash = computeCartHash(cart.items, cart.total, user.address);
    if (currentHash !== conf.cart_hash) {
      throw new CommerceError(
        'CART_MODIFIED',
        'Your cart or delivery address changed after preview_order. Call preview_order again to confirm the updated order.',
        409,
      );
    }

    // High-value guardrail (> ₹2,000 requires second explicit confirmation!)
    if (cart.total > config.highValueThreshold) {
      const alreadyConfirmed = Boolean(conf.high_value_confirmed) || Boolean(options.highValueConfirmed);
      if (!alreadyConfirmed) {
        throw new CommerceError(
          'HIGH_VALUE_CONFIRMATION_REQUIRED',
          `Order total ₹${cart.total} exceeds ₹${config.highValueThreshold}. Ask the user to confirm this high-value order a second time, then call place_order with high_value_confirmed: true.`,
          409,
          { total: cart.total, threshold: config.highValueThreshold },
        );
      }
    }

    const now = new Date().toISOString();
    const orderId = `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const itemsSnapshot = cart.items.map((i) => ({
      dish_id: i.dish_id,
      dish_name: i.dish_name,
      unit_price: i.unit_price,
      quantity: i.quantity,
      line_total: i.line_total,
    }));

    db.prepare('UPDATE order_confirmations SET consumed_at = ? WHERE id = ?').run(now, conf.id);

    db.prepare(
      `INSERT INTO orders
        (id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee, total, delivery_address, eta_minutes, status, cancelled_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PLACED', NULL, ?, ?)`,
    ).run(
      orderId,
      user.id,
      cart.restaurant_id,
      cart.restaurant_name,
      JSON.stringify(itemsSnapshot),
      cart.subtotal,
      cart.delivery_fee,
      cart.total,
      user.address,
      cart.estimated_eta_minutes ?? 30,
      now,
      now,
    );

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.exec('COMMIT;');

    return trackOrder(user, orderId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Compute simulated order status based on elapsed time since creation.
 * Timestamp-based progression survives server restarts cleanly (no fragile setTimeout!).
 */
function syncAndFormatOrder(row: OrderRow): OrderRecord {
  let effectiveStatus: OrderStatus = row.status;
  const createdMs = new Date(row.created_at).getTime();

  if (row.status !== 'CANCELLED' && row.status !== 'DELIVERED') {
    const elapsedSeconds = Math.max(0, (Date.now() - createdMs) / 1000);
    const stepIndex = Math.min(
      LIFECYCLE_STEPS.length - 1,
      Math.floor(elapsedSeconds / config.orderStepSeconds),
    );
    effectiveStatus = LIFECYCLE_STEPS[stepIndex];

    if (effectiveStatus !== row.status) {
      getDb()
        .prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?')
        .run(effectiveStatus, new Date().toISOString(), row.id);
    }
  }

  const currentIdx = LIFECYCLE_STEPS.indexOf(effectiveStatus);
  const timeline = LIFECYCLE_STEPS.map((step, idx) => ({
    status: step,
    reached: effectiveStatus !== 'CANCELLED' && idx <= currentIdx,
    timestamp:
      effectiveStatus !== 'CANCELLED' && idx <= currentIdx
        ? new Date(createdMs + idx * config.orderStepSeconds * 1000).toISOString()
        : null,
  }));

  if (effectiveStatus === 'CANCELLED') {
    timeline.push({ status: 'CANCELLED', reached: true, timestamp: row.cancelled_at });
  }

  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items: JSON.parse(row.items_json),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    total: row.total,
    delivery_address: row.delivery_address,
    eta_minutes: row.eta_minutes,
    status: effectiveStatus,
    can_cancel: effectiveStatus === 'PLACED' || effectiveStatus === 'ACCEPTED',
    status_timeline: timeline,
    created_at: row.created_at,
    updated_at: row.updated_at,
    cancelled_at: row.cancelled_at,
  };
}

export function trackOrder(user: UserProfile, orderId: string): OrderRecord {
  const row = getDb()
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)')
    .get(orderId.trim()) as OrderRow | undefined;

  if (!row) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" was not found.`, 404);
  }
  if (row.user_id !== user.id) {
    throw new CommerceError('ORDER_FORBIDDEN', 'You do not have access to this order.', 403);
  }
  return syncAndFormatOrder(row);
}

export function listOrders(user: UserProfile): OrderRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(user.id) as unknown as OrderRow[];
  return rows.map(syncAndFormatOrder);
}

export function cancelOrder(user: UserProfile, orderId: string): OrderRecord {
  const order = trackOrder(user, orderId);
  if (order.status === 'CANCELLED') {
    throw new CommerceError('ALREADY_CANCELLED', `Order ${order.id} is already cancelled.`, 409);
  }
  if (!order.can_cancel) {
    throw new CommerceError(
      'CANNOT_CANCEL',
      `Order ${order.id} is already ${order.status} and can no longer be cancelled. Cancellation is allowed only in PLACED or ACCEPTED states.`,
      409,
    );
  }

  const now = new Date().toISOString();
  getDb()
    .prepare("UPDATE orders SET status = 'CANCELLED', cancelled_at = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .run(now, now, order.id, user.id);

  return trackOrder(user, order.id);
}

/** G2: Lightweight preference memory derived from the user's past orders. */
export function getUserPreferences(user: UserProfile): {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  usual_dishes: Array<{ dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }>;
} {
  const orders = listOrders(user).filter((o) => o.status !== 'CANCELLED');
  const restCounts = new Map<string, { restaurant_id: string; restaurant_name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }
  >();

  for (const order of orders) {
    const rPrev = restCounts.get(order.restaurant_id);
    restCounts.set(order.restaurant_id, {
      restaurant_id: order.restaurant_id,
      restaurant_name: order.restaurant_name,
      count: (rPrev?.count ?? 0) + 1,
    });
    for (const item of order.items) {
      const dPrev = dishCounts.get(item.dish_id);
      dishCounts.set(item.dish_id, {
        dish_id: item.dish_id,
        dish_name: item.dish_name,
        restaurant_id: order.restaurant_id,
        restaurant_name: order.restaurant_name,
        count: (dPrev?.count ?? 0) + item.quantity,
      });
    }
  }

  return {
    total_orders: orders.length,
    favorite_restaurants: [...restCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3),
    usual_dishes: [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

/** Bonus: Time-of-day + city weather mood suggestions, filtered strictly through profile safety. */
export function getContextualSuggestions(user: UserProfile, hourOverride?: number): {
  slot: string;
  headline: string;
  reason: string;
  prompts: string[];
  recommended_restaurants: RestaurantSearchResult[];
} {
  const hour = hourOverride ?? new Date().getHours();
  let slot = 'dinner';
  let headline = 'Cozy Dinner Picks';
  let reason = `Evening picks in ${user.city} matched to your ${user.diet} profile.`;
  let cuisineHint = 'North Indian';
  let prompts = [
    `Something spicy under ₹${Math.min(user.budget, 350)} arriving in 35 mins`,
    'Show me top rated open restaurants nearby',
    'Order a light dinner with low spice',
  ];

  if (hour >= 5 && hour < 11) {
    slot = 'breakfast';
    headline = 'Morning Breakfast Boost';
    reason = `Fresh South Indian & light morning picks in ${user.city}.`;
    cuisineHint = 'South Indian';
    prompts = [
      'Quick South Indian breakfast under ₹300',
      'Mild idli or upma arriving fast',
      'Best rated breakfast spot open right now',
    ];
  } else if (hour >= 11 && hour < 16) {
    slot = 'lunch';
    headline = 'Speedy Lunch Deals';
    reason = `Fast midday options in ${user.city} within your ₹${user.budget} budget.`;
    cuisineHint = 'Biryani';
    prompts = [
      `Quick lunch under ₹${Math.min(user.budget, 350)}`,
      'Healthy meal under 30 minutes',
      'Mild lunch options for one',
    ];
  } else if (hour >= 16 && hour < 19) {
    slot = 'evening_snack';
    headline = 'Chai-Time Snacks & Desserts';
    reason = `Crisp evening bites in ${user.city} for a 5 PM break.`;
    cuisineHint = 'Street Food';
    prompts = [
      'Street food snack under ₹250',
      'Sweet dessert under ₹200',
      'Something crispy and spicy for two',
    ];
  } else if (hour >= 22 || hour < 5) {
    slot = 'late_night';
    headline = 'Late-Night Cravings';
    reason = `Comfort picks still open late in ${user.city}.`;
    cuisineHint = 'Desserts';
    prompts = [
      'What is open right now?',
      'Dessert under ₹200',
      'Comfort food under ₹350',
    ];
  }

  let recommended = searchRestaurants(user, {
    cuisine: cuisineHint,
    include_closed: false,
    limit: 3,
  });
  if (recommended.length === 0) {
    recommended = searchRestaurants(user, { include_closed: false, limit: 3 });
  }

  return {
    slot,
    headline,
    reason,
    prompts,
    recommended_restaurants: recommended,
  };
}
