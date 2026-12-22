import type { UserProfile } from '../../shared/types.js';
import { listOrders } from './commerce.js';

export interface PreferenceSummary {
  order_count: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  usual_dishes: Array<{ dish_id: string; dish_name: string; restaurant_name: string; count: number }>;
  suggestion_text: string | null;
}

/** G2: Derive preference memory from the user's past orders. */
export async function getUserPreferences(user: UserProfile): Promise<PreferenceSummary> {
  const orders = await listOrders(user);
  const nonCancelled = orders.filter((o) => o.status !== 'CANCELLED');
  if (nonCancelled.length === 0) {
    return {
      order_count: 0,
      favorite_restaurants: [],
      usual_dishes: [],
      suggestion_text: null,
    };
  }

  const restCounts = new Map<string, { restaurant_id: string; restaurant_name: string; count: number }>();
  const dishCounts = new Map<string, { dish_id: string; dish_name: string; restaurant_name: string; count: number }>();

  for (const order of nonCancelled) {
    for (const item of order.items) {
      const rKey = item.restaurant_id;
      const rPrev = restCounts.get(rKey);
      restCounts.set(rKey, {
        restaurant_id: item.restaurant_id,
        restaurant_name: item.restaurant_name,
        count: (rPrev?.count ?? 0) + 1,
      });

      const dKey = item.dish_id;
      const dPrev = dishCounts.get(dKey);
      dishCounts.set(dKey, {
        dish_id: item.dish_id,
        dish_name: item.dish_name,
        restaurant_name: item.restaurant_name,
        count: (dPrev?.count ?? 0) + item.quantity,
      });
    }
  }

  const favorite_restaurants = Array.from(restCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const usual_dishes = Array.from(dishCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const topDish = usual_dishes[0];
  const suggestion_text = topDish
    ? `Reorder your usual ${topDish.dish_name} from ${topDish.restaurant_name}?`
    : null;

  return {
    order_count: nonCancelled.length,
    favorite_restaurants,
    usual_dishes,
    suggestion_text,
  };
}
