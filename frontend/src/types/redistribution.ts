import type { StoredFileRef } from "./phase2";

export type FoodCategory =
  | "COOKED_MEALS"
  | "BAKERY"
  | "PRODUCE"
  | "DAIRY"
  | "DRY_GRAINS"
  | "BEVERAGES"
  | "OTHER";

export type QuantityUnit = "KG" | "MEALS" | "TRAYS" | "BOXES" | "LITERS";
export type DietaryType = "VEG" | "NON_VEG" | "VEGAN" | "MIXED";
export type StorageRequirement = "AMBIENT" | "REFRIGERATED" | "FROZEN" | "HOT_HOLD";
export type RequestUrgency = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface MatchScoreInfo {
  engine: string;
  is_ml_model?: boolean;
  score: number;
  distance_km?: number | null;
  priority_tier: string;
  hours_until_expiry: number;
  reasons: string[];
}

export interface RecommendedNGORecord {
  ngo_id: string;
  ngo_user_id?: string | null;
  organization_name: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  daily_capacity_meals: number;
  storage_facilities: string[];
  food_categories_required: string[];
  engine: string;
  is_ml_model: boolean;
  score: number;
  distance_km: number | null;
  priority_tier: string;
  hours_until_expiry: number;
  reasons: string[];
}

export interface RecommendedNGOsResponse {
  donation_id: string;
  food_name: string;
  engine: string;
  is_ml_model: boolean;
  recommendations: RecommendedNGORecord[];
}

export interface ChatbotQuickAction {
  label: string;
  path: string;
}

export interface ChatbotActionDetail {
  label: string;
  value: string;
}

export interface ChatbotActionProposal {
  id: string;
  action_type: string;
  title: string;
  summary: string;
  details: ChatbotActionDetail[];
  status: "PENDING_CONFIRMATION" | "EXECUTING" | "EXECUTED" | "CANCELLED" | "EXPIRED" | string;
  result_message?: string | null;
  expires_at: string;
  created_at: string;
  executed_at?: string | null;
}

export interface ChatbotQueryResponse {
  reply: string;
  intent: string;
  role: string;
  session_id?: string;
  mode?: "llm" | "fallback";
  model?: string | null;
  tools_used?: string[];
  suggestions: string[];
  quick_actions: ChatbotQuickAction[];
  action_proposal?: ChatbotActionProposal | null;
  timestamp: string;
}

export interface ChatbotSessionMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  intent?: string | null;
  mode?: "llm" | "fallback" | null;
  model?: string | null;
  tools_used?: string[];
  suggestions?: string[];
  quick_actions?: ChatbotQuickAction[];
  action_proposal?: ChatbotActionProposal | null;
  timestamp: string;
}

export interface ChatbotSessionState {
  session_id: string;
  role: string;
  llm_configured: boolean;
  messages: ChatbotSessionMessage[];
}

export interface TrackingLocationPoint {
  latitude: number;
  longitude: number;
  accuracy_m?: number | null;
  heading?: number | null;
  speed_mps?: number | null;
  recorded_at: string;
  server_received_at: string;
}

export interface TrackingCoord {
  lat: number;
  lng: number;
  label?: string;
}

export interface DeliveryTrackingSnapshot {
  allocation_id: string;
  task_id: string;
  donation_id: string;
  delivery_status: string;
  food_name?: string | null;
  allocated_quantity?: number | null;
  unit?: string | null;
  quantity_kg?: number | null;
  ngo_name?: string | null;
  pickup_address?: string | null;
  delivery_address?: string | null;
  pickup_coords?: TrackingCoord | null;
  destination_coords?: TrackingCoord | null;
  volunteer_user_id: string | null;
  volunteer_name: string | null;
  volunteer_vehicle?: string | null;
  gps_pings_count?: number;
  picked_up_at?: string | null;
  delivered_at?: string | null;
  tracking_active: boolean;
  tracking_started_at: string | null;
  tracking_stopped_at: string | null;
  tracking_stop_reason: string | null;
  latest_location: TrackingLocationPoint | null;
  geofence_status?: "EN_ROUTE" | "AT_PICKUP" | "AT_NGO" | string;
  arrived_pickup_at?: string | null;
  arrived_drop_at?: string | null;
  sla_status?: "ON_TIME" | "EXPIRING_RISK" | "OVERDUE" | "DELAYED" | string;
  delay_alert?: boolean;
  delay_reason?: string | null;
}

export interface TrackingRouteResponse {
  allocation_id: string;
  available: boolean;
  leg_label: string;
  distance_km: number | null;
  eta_minutes: number | null;
  route_source: "osrm" | "haversine_fallback" | null;
  geometry: [number, number][];
  geofence_status: string;
  pickup_distance_m?: number | null;
  destination_distance_m?: number | null;
  sla_status: string;
  delay_alert: boolean;
  delay_reason?: string | null;
}

export interface TrackingHistoryResponse {
  allocation_id: string;
  count: number;
  max_retained_points: number;
  points: TrackingLocationPoint[];
}

export interface DonationRecord {
  id: string;
  donor_user_id: string;
  donor_profile_id: string;
  food_name: string;
  description: string;
  food_category: FoodCategory;
  quantity: number;
  remaining_quantity: number;
  allocated_quantity: number;
  unit: QuantityUnit;
  quantity_kg: number;
  available_from: string;
  expires_at: string;
  dietary_type: DietaryType;
  storage_requirement: StorageRequirement;
  pickup_address: string;
  pickup_city: string;
  pickup_instructions: string;
  latitude?: number | null;
  longitude?: number | null;
  food_images: StoredFileRef[];
  status: string;
  created_at: string;
  updated_at: string;
  expiry_priority?: {
    hours_remaining: number;
    priority_tier: string;
    urgency_points: number;
  };
  match_preview?: MatchScoreInfo;
  donor?: {
    full_name: string;
    organization_name: string;
    donor_type: string;
  };
  recommended_ngos?: Array<{
    ngo_id: string;
    organization_name: string;
    city: string;
    daily_capacity_meals: number;
    score: number;
    reasons: string[];
    priority_tier: string;
  }>;
}

export interface FoodRequestRecord {
  id: string;
  donation_id: string;
  donor_user_id: string;
  ngo_user_id: string;
  ngo_profile_id: string;
  ngo_name: string;
  requested_quantity: number;
  allocated_quantity: number;
  beneficiaries_count: number;
  urgency: RequestUrgency;
  notes: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  decision_reason: string | null;
  decided_at: string | null;
  created_at: string;
  ngo_details?: {
    organization_name: string;
    city: string;
    address: string;
    daily_capacity_meals: number;
    storage_facilities: string[];
    verification_status: string;
  };
  match_score?: MatchScoreInfo;
  donation?: {
    id: string;
    food_name: string;
    unit: string;
    food_category: string;
    pickup_city: string;
    status: string;
    expires_at: string;
  } | null;
}

export interface AllocationRecord {
  id: string;
  donation_id: string;
  request_id: string;
  donor_user_id: string;
  ngo_user_id: string;
  ngo_profile_id: string;
  ngo_name: string;
  food_name: string;
  allocated_quantity: number;
  unit: string;
  quantity_kg: number;
  pickup_address: string;
  pickup_city: string;
  delivery_address: string;
  delivery_city: string;
  volunteer_user_id: string | null;
  volunteer_name: string | null;
  status: string;
  notes: string;
  received_quantity?: number;
  damaged_quantity?: number;
  discrepancy_notes?: string;
  created_at: string;
  updated_at: string;
  delivery_record?: Record<string, unknown> | null;
  distribution_record?: Record<string, unknown> | null;
  donation?: Record<string, unknown> | null;
}

export interface VolunteerTaskRecord {
  id: string;
  allocation_id: string;
  donation_id: string;
  ngo_name: string;
  volunteer_user_id: string;
  volunteer_name: string;
  food_name: string;
  allocated_quantity: number;
  unit: string;
  pickup_address: string;
  pickup_city: string;
  delivery_address: string;
  delivery_city: string;
  status: string;
  notes: string;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActiveVolunteerOption {
  id: string;
  full_name: string;
  phone: string;
  city: string;
  transportation_type: string;
  availability_status: string;
}
