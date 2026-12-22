export interface HealthInfo {
  status: string;
  db_dialect: string;
  restaurants: number;
  dishes: number;
  llm_configured: boolean;
  llm_provider: string;
  llm_model: string;
  mcp_endpoint: string;
}

export interface PreferenceSummary {
  order_count: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  usual_dishes: Array<{ dish_id: string; dish_name: string; restaurant_name: string; count: number }>;
  suggestion_text: string | null;
}

export interface SearchResponse {
  city: string;
  total_found: number;
  injection_blocked: boolean;
  restaurants: Array<
    import('../../../shared/types').Restaurant & {
      matching_dish_count: number;
      min_dish_price: number;
      sample_dishes: import('../../../shared/types').Dish[];
    }
  >;
}

export interface MenuResponse {
  restaurant: import('../../../shared/types').Restaurant;
  injection_blocked?: boolean;
  can_order: boolean;
  closed_notice: string | null;
  dish_count: number;
  dishes: import('../../../shared/types').Dish[];
}
