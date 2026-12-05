import type { AccountStatus, User, UserRole } from "./auth";

export type NGOVerificationStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type DonorType =
  | "INDIVIDUAL"
  | "RESTAURANT"
  | "HOTEL"
  | "CATERING_SERVICE"
  | "ORGANIZATION"
  | "OTHER";
export type VolunteerAvailability = "AVAILABLE" | "BUSY" | "UNAVAILABLE";
export type TransportationType =
  | "NONE"
  | "BICYCLE"
  | "TWO_WHEELER"
  | "CAR"
  | "VAN"
  | "OTHER";

export interface StoredFileRef {
  id: string;
  storage_backend: string;
  storage_key: string;
  url: string;
  content_type: string;
  size_bytes: number;
  original_name: string;
  uploaded_at: string;
}

export interface ProfileCompletionSummary {
  percentage: number;
  completed_fields: number;
  total_fields: number;
  missing_fields: string[];
}

export interface ActivityItem {
  id: string;
  action: string;
  description: string;
  created_at: string;
}

export interface DonorProfile {
  id: string;
  user_id: string;
  donor_type: DonorType;
  organization_name: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  latitude: number | null;
  longitude: number | null;
  total_donations_count: number;
  created_at: string;
  updated_at: string;
}

export interface DonorDashboardData {
  total_donations: number;
  active_donations: number;
  completed_donations: number;
  pending_donations: number;
  total_food_quantity_kg: number;
  account_status: AccountStatus;
  profile_completion: ProfileCompletionSummary;
  recent_activity: ActivityItem[];
}

export interface NGOVerificationHistoryEntry {
  status: NGOVerificationStatus;
  reason: string;
  changed_by: string;
  changed_by_name: string;
  changed_at: string;
}

export interface NGOProfile {
  id: string;
  user_id: string;
  organization_name: string;
  registration_number: string | null;
  registration_type: string;
  official_email: string;
  contact_person: string;
  phone_number: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  areas_of_operation: string[];
  beneficiaries_served: number;
  food_categories_required: string[];
  daily_capacity_meals: number;
  operating_hours: string;
  storage_facilities: string[];
  supporting_documents: StoredFileRef[];
  logo: StoredFileRef | null;
  verification_status: NGOVerificationStatus;
  verified_by: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  verification_history: NGOVerificationHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface NGODashboardData {
  verification_status: NGOVerificationStatus;
  account_status: AccountStatus;
  rejection_reason: string | null;
  total_donations_received: number;
  active_requests: number;
  completed_distributions: number;
  total_food_received_kg: number;
  beneficiary_count: number;
  profile_completion: ProfileCompletionSummary;
  recent_activity: ActivityItem[];
}

export interface NGOVerificationStatusData {
  ngo_id: string;
  organization_name: string;
  verification_status: NGOVerificationStatus;
  account_status: AccountStatus;
  rejection_reason: string | null;
  verified_at: string | null;
  verification_history: NGOVerificationHistoryEntry[];
}

export interface VolunteerProfile {
  id: string;
  user_id: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  latitude: number | null;
  longitude: number | null;
  areas_of_service: string[];
  availability_status: VolunteerAvailability;
  preferred_service_timings: string;
  transportation_type: TransportationType;
  vehicle_available: boolean;
  carrying_capacity_kg: number | null;
  emergency_contact: string;
  service_radius_km: number;
  completed_deliveries_count: number;
  created_at: string;
  updated_at: string;
}

export interface VolunteerDashboardData {
  total_assigned_tasks: number;
  active_tasks: number;
  completed_tasks: number;
  cancelled_tasks: number;
  availability_status: VolunteerAvailability;
  account_status: AccountStatus;
  profile_completion: ProfileCompletionSummary;
  recent_activity: ActivityItem[];
}

export interface AdminAuditEntry {
  id: string;
  actor_user_id: string;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AdminDashboardData {
  total_users: number;
  total_donors: number;
  total_ngos: number;
  total_volunteers: number;
  total_admins: number;
  pending_ngo_verifications: number;
  approved_ngos: number;
  rejected_ngos: number;
  suspended_accounts: number;
  recent_registrations: User[];
  recent_audit_logs: AdminAuditEntry[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface AdminNGORecord {
  ngo: NGOProfile;
  account: User | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListData {
  unread_count: number;
  items: NotificationItem[];
}

export interface UserQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  role?: UserRole | "";
  account_status?: AccountStatus | "";
}

export interface NGOQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  verification_status?: NGOVerificationStatus | "";
  city?: string;
}
