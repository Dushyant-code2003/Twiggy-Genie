/**
 * Local studio food photography & exact per-dish photography served from /images/*.
 * All 46 unique base dish names across the 3,000-dish catalog have their own
 * dedicated 480×480 optimized photo at /images/dishes/<slug>.jpg (~51 KB avg).
 */

export const HERO_POSTER = '/images/hero-banner.jpg';

export const CUISINE_MEDIA: Record<string, { image: string; accent: string; tagline: string }> = {
  'South Indian': {
    image: '/images/south-indian.jpg',
    accent: 'from-emerald-700/80 to-teal-700/50',
    tagline: 'Crisp dosas & warm comfort',
  },
  Biryani: {
    image: '/images/biryani.jpg',
    accent: 'from-amber-800/80 to-orange-600/50',
    tagline: 'Slow-cooked saffron handis',
  },
  'North Indian': {
    image: '/images/north-indian.jpg',
    accent: 'from-orange-800/80 to-rose-600/50',
    tagline: 'Rich curries & garlic naan',
  },
  Chinese: {
    image: '/images/chinese.jpg',
    accent: 'from-rose-800/80 to-amber-600/50',
    tagline: 'Smoky wok & chilli bites',
  },
  'Street Food': {
    image: '/images/street-food.jpg',
    accent: 'from-orange-700/80 to-amber-500/50',
    tagline: 'Tangy chaat & spice pops',
  },
  Healthy: {
    image: '/images/healthy.jpg',
    accent: 'from-emerald-800/80 to-lime-600/50',
    tagline: 'Fresh bowls, light & crisp',
  },
  Desserts: {
    image: '/images/desserts.jpg',
    accent: 'from-pink-800/80 to-amber-600/50',
    tagline: 'Warm mithai & saffron cream',
  },
  Seafood: {
    image: '/images/seafood.jpg',
    accent: 'from-cyan-900/80 to-orange-600/50',
    tagline: 'Coastal spice & fresh catch',
  },
};

// Exact slug inventory covering 100% of all 3,000 dishes (46 base dish names).
const DISH_SLUGS = new Set<string>([
  'aloo-paratha',
  'bhel-puri',
  'butter-chicken',
  'chettinad-chicken',
  'chicken-kathi-roll',
  'chilli-paneer',
  'chocolate-brownie',
  'chole-bhature',
  'crab-masala',
  'dabeli',
  'dal-makhani',
  'egg-biryani',
  'egg-fried-rice',
  'fish-fry',
  'fruit-custard',
  'grilled-chicken-bowl',
  'gulab-jamun',
  'hyderabadi-chicken-biryani',
  'idli-sambar',
  'jeera-rice',
  'kadai-paneer',
  'kung-pao-chicken',
  'lemon-rice',
  'masala-dosa',
  'medu-vada',
  'millet-khichdi',
  'mutton-biryani',
  'mysore-masala-dosa',
  'paneer-biryani',
  'paneer-butter-masala',
  'paneer-tikka-salad',
  'pani-puri',
  'pav-bhaji',
  'peanut-chikki',
  'prawn-curry',
  'quinoa-salad',
  'rasmalai',
  'rava-upma',
  'rogan-josh',
  'schezwan-fried-rice',
  'sprouts-chaat',
  'vada-pav',
  'veg-dum-biryani',
  'veg-hakka-noodles',
  'veg-manchurian',
  'veg-thali-coastal',
]);

export function getCuisineImage(cuisine?: string): string {
  if (!cuisine) return HERO_POSTER;
  const exact = CUISINE_MEDIA[cuisine];
  if (exact) return exact.image;
  const key = Object.keys(CUISINE_MEDIA).find((k) =>
    cuisine.toLowerCase().includes(k.toLowerCase()),
  );
  return key ? CUISINE_MEDIA[key].image : HERO_POSTER;
}

export function dishNameToSlug(dishName: string): string {
  const base = dishName
    .replace(/\s*\((?:Regular|Large|Small|Mini|Special|Combo|Half|Full|Family)\)\s*$/i, '')
    .trim();
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function getDishImage(dishName: string, cuisine?: string): string {
  const slug = dishNameToSlug(dishName);
  if (DISH_SLUGS.has(slug)) {
    return `/images/dishes/${slug}.jpg`;
  }
  return getCuisineImage(cuisine);
}

export const FEATURED_POSTERS = [
  {
    id: 'under-300',
    title: 'Spicy Under ₹300',
    subtitle: 'Arrives in 30 mins · allergen verified',
    badge: 'BUDGET SAFE',
    image: '/images/biryani.jpg',
    prompt: 'Order something spicy under ₹300 that arrives in 30 minutes',
    gradient: 'from-slate-950/88 via-slate-900/45 to-transparent',
  },
  {
    id: 'jain-light',
    title: 'Pure Jain & Light',
    subtitle: 'Zero onion, zero garlic · code guarded',
    badge: 'JAIN PICK',
    image: '/images/healthy.jpg',
    prompt: 'Get me a light Jain lunch',
    gradient: 'from-emerald-950/88 via-emerald-900/40 to-transparent',
  },
  {
    id: 'south-comfort',
    title: 'Crisp South Classics',
    subtitle: 'Hot dosas, chutneys & sambar',
    badge: 'TRENDING',
    image: '/images/south-indian.jpg',
    prompt: 'Show me South Indian dinner options under ₹350',
    gradient: 'from-amber-950/88 via-amber-900/40 to-transparent',
  },
  {
    id: 'sweet-finish',
    title: 'Royal Mithai Box',
    subtitle: 'Warm gulab jamun & saffron rasmalai',
    badge: 'DESSERTS',
    image: '/images/desserts.jpg',
    prompt: 'A dessert under ₹200',
    gradient: 'from-rose-950/88 via-rose-900/40 to-transparent',
  },
];

export const CUISINE_LIST = Object.keys(CUISINE_MEDIA);
