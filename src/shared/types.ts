export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type CityName = 'Bengaluru' | 'Mumbai' | 'Delhi' | 'Hyderabad' | 'Chennai' | 'Pune';

export const CITIES: CityName[] = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

export const ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

export const HIGH_VALUE_THRESHOLD = 2000;
// Menu prices are all-inclusive (taxes & delivery included) so "under ₹300" checks match dish prices directly.
export const DELIVERY_FEE = 0;
export const FREE_DELIVERY_THRESHOLD = 0;
export const TAX_RATE = 0;

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval?: boolean;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  raw_description?: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  currently_within_hours_ist?: boolean;
  price_band: number;
  distance_km?: number;
  eta_minutes?: number;
  injection_detected?: boolean;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes?: number;
  diet_compatible?: boolean;
  allergen_safe?: boolean;
  blocked_reason?: string | null;
}

export interface CartItem {
  id: string;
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
}

export interface CartView {
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number | null;
  budget: number;
  budget_exceeded: boolean;
  requires_high_value_confirm: boolean;
  guardrail_warnings: string[];
}

export interface OrderPreview extends CartView {
  confirmation_id: string;
  expires_at: string;
  delivery_address: string;
  city: string;
  requires_extra_confirmation: boolean;
  high_value_threshold: number;
  confirmation_prompt: string;
}

export interface OrderEvent {
  status: OrderStatus;
  note: string;
  at: string;
}

export interface OrderItem {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface Order {
  id: string;
  user_id: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  city: string;
  confirmation_id: string;
  events: OrderEvent[];
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  status: 'running' | 'ok' | 'blocked' | 'error';
  duration_ms?: number;
  summary?: string;
  error_code?: string;
  injection_blocked?: boolean;
  result_preview?: unknown;
  at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_traces?: ToolTraceEntry[];
  preview?: OrderPreview | null;
  order?: Order | null;
  created_at: string;
}
