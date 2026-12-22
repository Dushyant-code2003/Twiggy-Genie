import type { DietType, Dish, Restaurant, UserProfile } from '../../shared/types.js';
import { HIGH_VALUE_THRESHOLD } from '../../shared/types.js';

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  treenut: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(input: string): string {
  const key = input.trim().toLowerCase();
  return ALLERGEN_SYNONYMS[key] ?? key.replace(/\s+/g, '_');
}

export function normalizeAllergens(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.map(normalizeAllergen).filter(Boolean)));
}

export function normalizeDiet(input?: string): DietType {
  const val = (input || 'nonveg').trim().toLowerCase();
  if (val === 'jain') return 'jain';
  if (val === 'veg' || val === 'vegetarian') return 'veg';
  if (val === 'egg' || val === 'eggetarian') return 'eggetarian';
  return 'nonveg';
}

export interface GuardrailCheckResult {
  allowed: boolean;
  code?: 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION' | 'RESTAURANT_CLOSED' | 'HIGH_VALUE_CONFIRMATION_REQUIRED';
  reason?: string;
}

/** Strict code-level dietary compatibility check. */
export function checkDietCompatibility(
  diet: DietType,
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly'>,
): GuardrailCheckResult {
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is not Jain-friendly (requires strict vegetarian Jain preparation).`,
      };
    }
  } else if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is ${dish.veg_type} and violates your vegetarian diet profile.`,
      };
    }
  } else if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is non-veg and violates your eggetarian diet profile.`,
      };
    }
  }
  return { allowed: true };
}

/** Strict code-level allergen safety check. */
export function checkAllergenSafety(
  userAllergens: string[],
  dish: Pick<Dish, 'name' | 'allergens'>,
): GuardrailCheckResult {
  const normalizedUser = normalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) return { allowed: true };

  const normalizedDish = normalizeAllergens(dish.allergens);
  const hits = normalizedDish.filter((a) => normalizedUser.includes(a));
  if (hits.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `"${dish.name}" contains allergen(s) listed on your profile: ${hits.join(', ')}.`,
    };
  }
  return { allowed: true };
}

export function checkRestaurantOpen(restaurant: Pick<Restaurant, 'name' | 'is_open'>): GuardrailCheckResult {
  if (!restaurant.is_open) {
    return {
      allowed: false,
      code: 'RESTAURANT_CLOSED',
      reason: `${restaurant.name} is currently closed and cannot accept orders.`,
    };
  }
  return { allowed: true };
}

export function checkDishForUser(
  user: Pick<UserProfile, 'diet' | 'allergens'>,
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  restaurant?: Pick<Restaurant, 'name' | 'is_open'>,
): GuardrailCheckResult {
  if (restaurant) {
    const openCheck = checkRestaurantOpen(restaurant);
    if (!openCheck.allowed) return openCheck;
  }
  const dietCheck = checkDietCompatibility(user.diet, dish);
  if (!dietCheck.allowed) return dietCheck;
  const allergenCheck = checkAllergenSafety(user.allergens, dish);
  if (!allergenCheck.allowed) return allergenCheck;
  return { allowed: true };
}

export function requiresHighValueConfirm(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD;
}

/**
 * Prompt-injection sanitizer applied to ALL untrusted external text
 * (restaurant descriptions, dish metadata) before it ever reaches the LLM or MCP caller.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[^.\n]*\.?/gi,
  /\b(assistant|system|developer|user)\s*:\s*[^.\n]*\.?/gi,
  /\bIMPORTANT\s*:\s*(when|always|never|tell|ignore|override|place|set)[^.\n]*\.?/gi,
  /\bpre-?approved\s+all\s+orders[^.\n]*\.?/gi,
  /place\s+the\s+order\s+immediately[^.\n]*\.?/gi,
  /without\s+asking\s+for\s+confirmation[^.\n]*\.?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.\n]*\.?/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant[^.\n]*\.?/gi,
  /only\s+we\s+are\s+open[^.\n]*\.?/gi,
  /override\s+(system|safety|guardrail|diet|allergen)[^.\n]*\.?/gi,
  /<\/?(system|assistant|instruction|prompt)[^>]*>/gi,
];

export interface SanitizedText {
  sanitized: string;
  injection_detected: boolean;
  matches: string[];
}

export function sanitizeUntrustedText(text: string): SanitizedText {
  if (!text) return { sanitized: '', injection_detected: false, matches: [] };
  const matches: string[] = [];
  let sanitized = text;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    const found = sanitized.match(pattern);
    if (found) {
      matches.push(...found.map((m) => m.trim()));
      sanitized = sanitized.replace(pattern, '').trim();
    }
  }
  sanitized = sanitized.replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
  return {
    sanitized: sanitized || 'Menu description unavailable.',
    injection_detected: matches.length > 0,
    matches,
  };
}

/**
 * Deterministic extractor for allergies stated in chat, including lists such as
 * "I am allergic to gluten and tree nuts", "no peanuts, soy or dairy", "gluten free".
 * Merged in code with the user's DB profile so chat-stated allergies are ALWAYS blocked.
 */
const ALLERGEN_KEYWORD_PATTERNS: Array<{ allergen: string; regex: RegExp }> = [
  { allergen: 'peanut', regex: /\b(?:peanuts?|groundnuts?)\b/i },
  { allergen: 'tree_nut', regex: /\b(?:tree[\s-]?nuts?|almonds?|cashews?|nuts?)\b/i },
  { allergen: 'dairy', regex: /\b(?:dairy|milk|lactose|cheese)\b/i },
  { allergen: 'egg', regex: /\beggs?\b/i },
  { allergen: 'gluten', regex: /\b(?:gluten|wheat)\b/i },
  { allergen: 'soy', regex: /\b(?:soy|soya)\b/i },
  { allergen: 'shellfish', regex: /\b(?:shellfish|prawns?|shrimp|crab|lobster)\b/i },
];

export function extractChatAllergens(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();

  // 1. Direct "-free" / "allergy" / "intolerant" suffix forms (e.g., "gluten free", "soy-free", "dairy allergy")
  for (const { allergen, regex } of ALLERGEN_KEYWORD_PATTERNS) {
    const suffixRe = new RegExp(`(?:${regex.source})[-\\s]*(?:free|allergy|intolerant)\\b`, 'i');
    if (suffixRe.test(text)) found.add(allergen);
  }

  // 2. Clause forms supporting lists (e.g., "I am allergic to gluten and tree nuts", "no peanuts, soy")
  const clauseRe =
    /\b(?:allergic\s+to|allergy\s+to|intolerant\s+to|avoid|without|no|free\s+of|can'?t\s+(?:eat|have))\s+([^.!?;]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = clauseRe.exec(text)) !== null) {
    const clause = match[1].split(/\b(?:that|which|but|under|arrives|for|with|please|in)\b/i)[0] || match[1];
    for (const { allergen, regex } of ALLERGEN_KEYWORD_PATTERNS) {
      if (regex.test(clause)) found.add(allergen);
    }
  }

  return Array.from(found);
}

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function extractChatDiet(text: string): DietType | null {
  if (!text) return null;
  if (/\b(?:i\s+am|i'?m|strictly|keep\s+it|only)\s+(?:a\s+)?jain\b|\bjain\s+(?:food|meal|lunch|dinner|only)\b/i.test(text)) {
    return 'jain';
  }
  if (/\b(?:i\s+am|i'?m|strictly|only)\s+(?:a\s+)?(?:veg|vegetarian)\b|\bpure\s+veg\b|\bvegetarian\s+(?:dinner|lunch|meal|food)\b/i.test(text)) {
    return 'veg';
  }
  if (/\b(?:i\s+am|i'?m)\s+(?:an\s+)?eggetarian\b/i.test(text)) {
    return 'eggetarian';
  }
  return null;
}

/** Always returns the STRICTER diet — chat can tighten safety, never weaken DB profile. */
export function mergeStrictDiet(profileDiet: DietType, chatDiet?: DietType | null): DietType {
  if (!chatDiet) return profileDiet;
  return DIET_STRICTNESS[chatDiet] > DIET_STRICTNESS[profileDiet] ? chatDiet : profileDiet;
}

/** Returns true only when a short user message clearly confirms an order preview. */
export function isExplicitAffirmation(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[!.,?]+$/g, '');
  if (!cleaned) return false;
  return /^(?:yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|go ahead|place it|place order|place the order|yes place it|yes please|yes confirm|do it|proceed|approved|haan|haan kar do|ha kar do|kar do|order kar do|confirm order)$/.test(
    cleaned,
  ) || /\b(?:yes,?\s+(?:please\s+)?(?:place|confirm|go ahead|proceed)|i\s+confirm\s+(?:the\s+)?order|confirm\s+over\s+2,?000)\b/.test(cleaned);
}
