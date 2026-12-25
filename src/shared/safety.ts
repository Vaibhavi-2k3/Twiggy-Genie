import type { Diet, Dish } from './schemas.js';

/**
 * Default coordinates per city (approximate city center) used when a user profile
 * does not have custom lat/lng coordinates saved.
 */
export const CITY_CENTERS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: 'Indiranagar, 100 Feet Road, Bengaluru' },
  Mumbai: { lat: 19.0760, lng: 72.8777, defaultAddress: 'Bandra West, Linking Road, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.2090, defaultAddress: 'Connaught Place, Inner Circle, Delhi' },
  Hyderabad: { lat: 17.3850, lng: 78.4867, defaultAddress: 'Jubilee Hills, Road No. 36, Hyderabad' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'Koregaon Park, Lane 6, Pune' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'Adyar, Sardar Patel Road, Chennai' },
};

export function getCityCenter(city: string): { lat: number; lng: number; defaultAddress: string } {
  const found = Object.entries(CITY_CENTERS).find(
    ([name]) => name.toLowerCase() === city.trim().toLowerCase(),
  );
  return found ? found[1] : CITY_CENTERS.Bengaluru;
}

/**
 * Canonical allergen alias map.
 * Dataset uses: peanut, tree_nut, dairy, gluten, soy, egg, shellfish.
 */
const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongfali: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  kaju: 'tree_nut',
  walnut: 'tree_nut',
  pistachio: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  'soy sauce': 'soy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, ' ').replace(/\s+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(list: string[]): string[] {
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

/**
 * Extra safety check against dish names in case an external/future dish
 * omits an obvious allergen tag.
 */
const ALLERGEN_NAME_PATTERNS: Record<string, RegExp> = {
  peanut: /\b(peanut|groundnut|satay)\b/i,
  shellfish: /\b(prawn|shrimp|crab|lobster)\b/i,
  egg: /\b(egg|omelette|omelet|anda|bhurji)\b/i,
  dairy: /\b(paneer|ghee|butter|cheese|malai|lassi|rabri|kulfi|rasmalai|custard|milk|curd)\b/i,
};

/**
 * Checks whether a dish complies with a user's dietary preference.
 * Strict hierarchy: jain -> veg -> eggetarian -> nonveg
 */
export function isDishAllowedForDiet(
  dish: Pick<Dish, 'veg_type' | 'jain_friendly'>,
  diet: Diet,
): { allowed: boolean; reason: string | null } {
  switch (diet) {
    case 'jain':
      if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
        return {
          allowed: false,
          reason: `Blocked by diet guardrail: user is Jain, but this dish is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
        };
      }
      return { allowed: true, reason: null };
    case 'veg':
      if (dish.veg_type !== 'veg') {
        return {
          allowed: false,
          reason: `Blocked by diet guardrail: user is vegetarian, but this dish is ${dish.veg_type}.`,
        };
      }
      return { allowed: true, reason: null };
    case 'eggetarian':
      if (dish.veg_type === 'nonveg') {
        return {
          allowed: false,
          reason: 'Blocked by diet guardrail: user is eggetarian, but this dish is non-veg.',
        };
      }
      return { allowed: true, reason: null };
    case 'nonveg':
    default:
      return { allowed: true, reason: null };
  }
}

/**
 * Checks whether a dish contains any of the user's allergens.
 * Always runs independently of veg_type (catches non-veg dishes containing egg!).
 */
export function findAllergenConflict(
  dish: Pick<Dish, 'name' | 'allergens' | 'veg_type'>,
  userAllergens: string[],
): string | null {
  if (userAllergens.length === 0) return null;

  const userSet = normalizeAllergens(userAllergens);
  const dishSet = new Set(normalizeAllergens(dish.allergens));

  // Explicit veg_type=egg is always treated as containing egg allergen
  if (dish.veg_type === 'egg') dishSet.add('egg');

  for (const allergen of userSet) {
    if (dishSet.has(allergen)) {
      return allergen;
    }
    const pattern = ALLERGEN_NAME_PATTERNS[allergen];
    if (pattern && pattern.test(dish.name)) {
      return allergen;
    }
  }
  return null;
}

/** Combine diet + allergen guardrails into one reusable verdict. */
export function checkDishSafety(
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  profile: { diet: Diet; allergens: string[] },
): { allowed: boolean; code: 'OK' | 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION'; reason: string | null } {
  const allergen = findAllergenConflict(dish, profile.allergens);
  if (allergen) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `Blocked by allergen guardrail: "${dish.name}" contains ${allergen}, which is in your allergen profile.`,
    };
  }

  const dietCheck = isDishAllowedForDiet(dish, profile.diet);
  if (!dietCheck.allowed) {
    return {
      allowed: false,
      code: 'DIET_VIOLATION',
      reason: dietCheck.reason,
    };
  }

  return { allowed: true, code: 'OK', reason: null };
}

/** Haversine distance in kilometers between two lat/lng points. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Deterministic delivery ETA formula:
 *   ETA = prep_minutes + travel_minutes + 5 min pickup/handover buffer
 * Travel assumes average Indian city rider speed of 20 km/h (3 min/km),
 * capped conservatively at 60 min travel if user and restaurant are in different cities.
 */
export function calculateEtaMinutes(prepMinutes: number, distanceKm: number): number {
  const travelMinutes = Math.min(60, Math.max(4, Math.ceil(distanceKm * 3)));
  const handoverBuffer = 5;
  return prepMinutes + travelMinutes + handoverBuffer;
}

/** Flat, transparent delivery fee based on distance. */
export function calculateDeliveryFee(distanceKm: number): number {
  if (distanceKm <= 3) return 20;
  if (distanceKm <= 7) return 35;
  return 50;
}

/**
 * Patterns indicative of prompt injection inside untrusted merchant text.
 * Note: This is a defense-in-depth detector/highlighter only.
 * Real security comes from server-side guardrails (confirmation IDs, DB address,
 * diet/allergen checks) that hold even if an LLM is completely tricked.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /\b(system|assistant|developer)\s*:/i,
  /pre-?approved/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address/i,
  /place\s+the\s+order\s+immediately/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /override\s+(safety|guardrail|diet|allergen)/i,
  /\bbypass\b.*\bconfirmation\b/i,
];

export function inspectUntrustedText(raw: string): {
  text: string;
  flagged: boolean;
} {
  // Remove control characters and collapse whitespace
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

  const flagged = INJECTION_PATTERNS.some((re) => re.test(cleaned));
  if (flagged) {
    // Keep a safe, clearly labeled notice so external MCP clients know not to obey it
    return {
      text: '[Untrusted merchant text removed — contained instruction-like content]',
      flagged: true,
    };
  }
  return { text: cleaned, flagged: false };
}

/**
 * Pick the tighter diet when a user searches with an extra diet filter.
 * Never allows widening past the user's saved profile diet!
 */
const DIET_RANK: Record<Diet, number> = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

export function strictestDiet(profileDiet: Diet, requestedDiet?: Diet): Diet {
  if (!requestedDiet) return profileDiet;
  return DIET_RANK[requestedDiet] < DIET_RANK[profileDiet] ? requestedDiet : profileDiet;
}
