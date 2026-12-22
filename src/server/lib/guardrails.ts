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
 * Tight, high-precision extractor for allergies stated in chat.
 * Handles English & Hinglish ("mujhe peanut se allergy hai", "I am allergic to soy",
 * "no peanuts", "gluten free", "nut allergy" -> BOTH peanut & tree_nut).
 * Avoids false positives like "no onions, extra cheese please" or "no problem, add an egg roll".
 */
const ALLERGEN_PATTERNS: Array<{ allergens: string[]; word: string }> = [
  { allergens: ['peanut'], word: 'peanuts?|groundnuts?' },
  { allergens: ['tree_nut'], word: 'tree[\\s-]?nuts?|almonds?|cashews?' },
  // Generic "nut allergy" / "no nuts" blocks BOTH peanut and tree_nut (but "tree nuts" only blocks tree_nut).
  { allergens: ['peanut', 'tree_nut'], word: '(?<!tree[\\s-])nuts?' },
  { allergens: ['dairy'], word: 'dairy|milk|lactose|cheese' },
  { allergens: ['egg'], word: 'eggs?' },
  { allergens: ['gluten'], word: 'gluten|wheat' },
  { allergens: ['soy'], word: 'soy|soya' },
  { allergens: ['shellfish'], word: 'shellfish|prawns?|shrimp|crab|lobster' },
];

function matchAllergensInSpan(span: string, out: Set<string>): void {
  for (const { allergens, word } of ALLERGEN_PATTERNS) {
    const re = new RegExp(`\\b(?:${word})\\b`, 'i');
    if (re.test(span)) {
      for (const a of allergens) out.add(a);
    }
  }
}

export function extractChatAllergens(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();

  // 1. Direct suffix forms: "peanut allergy", "nut allergy", "gluten free", "dairy-free", "lactose intolerant"
  for (const { allergens, word } of ALLERGEN_PATTERNS) {
    const suffixRe = new RegExp(`\\b(?:${word})[-\\s]+(?:free|allergy|allergies|allergic|intoleran(?:t|ce))\\b`, 'i');
    if (suffixRe.test(text)) {
      for (const a of allergens) found.add(a);
    }
    // Hinglish: "mujhe peanut se allergy hai" / "peanut nahi khata" / "bina peanut ke"
    const hinglishRe = new RegExp(
      `\\b(?:${word})\\s+se\\s+(?:allergy|problem)\\b|\\bbina\\s+(?:${word})(?:\\s+ke)?\\b|\\b(?:${word})\\s+nahi\\s+(?:khata|khati|chahiye|lena)\\b`,
      'i',
    );
    if (hinglishRe.test(text)) {
      for (const a of allergens) found.add(a);
    }
  }

  // 2. Explicit allergy/avoidance clauses (strict prefix list — NO bare "no <anything>, extra X" spillover!)
  const allergenUnion = 'peanuts?|groundnuts?|tree[\\s-]?nuts?|nuts?|almonds?|cashews?|dairy|milk|lactose|cheese|eggs?|gluten|wheat|soy|soya|shellfish|prawns?|shrimp|crab|lobster';
  const allergyClauseRe = new RegExp(
    `\\b(?:allergic\\s+to|allergy\\s+to|intolerant\\s+to|free\\s+of|can'?t\\s+(?:eat|have)|cannot\\s+(?:eat|have)|don'?t\\s+eat|avoid)\\s+((?:any\\s+)?(?:${allergenUnion})(?:\\s*(?:,|and|or)\\s*(?:${allergenUnion}))*)\\b`,
    'gi',
  );
  let match: RegExpExecArray | null;
  while ((match = allergyClauseRe.exec(text)) !== null) {
    matchAllergensInSpan(match[1], found);
  }

  // 3. Tight "no / without <allergen>" — requires allergen word IMMEDIATELY after "no"/"without" (allows "and/or <allergen>")
  const tightNoRe = new RegExp(
    `\\b(?:no|without)\\s+(?:any\\s+)?((?:${allergenUnion})(?:\\s*(?:,|and|or)\\s*(?:${allergenUnion}))*)\\b`,
    'gi',
  );
  while ((match = tightNoRe.exec(text)) !== null) {
    matchAllergensInSpan(match[1], found);
  }

  return Array.from(found);
}

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

/**
 * Only detects explicit FIRST-PERSON diet declarations about the user themselves.
 * Does NOT match third-party mentions like "Jain food for my friend" or "veg for the office".
 */
export function extractChatDiet(text: string): DietType | null {
  if (!text) return null;
  if (/\b(?:for\s+my\s+(?:friend|colleague|boss|family|mom|dad|sister|brother|wife|husband)|for\s+(?:a|the)\s+(?:friend|office|team|party|group))\b/i.test(text)) {
    return null;
  }
  if (/\b(?:i\s+am|i'?m|main|mein)\s+(?:a\s+|strictly\s+)?jain\b|\bi\s+(?:eat|follow)\s+(?:only\s+)?jain\b/i.test(text)) {
    return 'jain';
  }
  if (/\b(?:i\s+am|i'?m|main|mein)\s+(?:a\s+|strictly\s+|pure\s+)?(?:veg|vegetarian)\b|\bi\s+(?:eat|follow)\s+(?:only\s+)?(?:veg|vegetarian)\b/i.test(text)) {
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

/**
 * Strict confirmation detector.
 * Rejects any message containing negation/hesitation (e.g. "do not say yes place it",
 * "don't place it", "no", "not yet", "cancel", "nahi", "mat").
 * Accepts natural English & Hinglish affirmations ("yes", "yes, order it", "haan ji", "confirm kar do").
 */
export function isExplicitAffirmation(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[!.,?]+$/g, '').replace(/\s+/g, ' ');
  if (!cleaned) return false;
  if (
    /\b(?:do\s+not|don'?t|dont|not|never|no|nope|nahi|nah|mat|ruk|stop|cancel|wait|hold|instead|change|maybe|later|skip)\b/.test(
      cleaned,
    )
  ) {
    return false;
  }
  return /^(?:yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|go ahead|place it|place order|place the order|order it|proceed|approved|do it|haan|haan ji|ha ji|hanji|ji haan|haan kar do|ha kar do|kar do|confirm kar do|order kar do|place kar do|yes,?\s+(?:please|confirm|place|order|go ahead|proceed)(?:\s+(?:it|the order|my order|order|this|now))?|yes i confirm(?:\s+over\s+2,?000)?|i confirm(?:\s+the order|\s+over\s+2,?000)?)$/.test(
    cleaned,
  );
}
