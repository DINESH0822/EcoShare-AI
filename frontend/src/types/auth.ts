export type UserRole = "DONOR" | "NGO" | "VOLUNTEER" | "ADMIN";
export type PublicRegisterRole = "DONOR" | "NGO" | "VOLUNTEER";
export type AccountStatus = "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED";

export interface UserProfileData {
  id: string;
  user_id: string;
  organization_name?: string;
  donor_type?: string;
  registration_number?: string | null;
  verification_status?: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  vehicle_type?: string;
  availability_status?: string;
  city?: string;
  address?: string;
}

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  profile_image?: {
    id: string;
    url: string;
    content_type: string;
    size_bytes: number;
    original_name: string;
  } | null;
  role: UserRole;
  account_status: AccountStatus;
  is_verified: boolean;
  profile: UserProfileData | null;
  created_at: string;
  updated_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  role: PublicRegisterRole;
  organization_name?: string;
  registration_number?: string;
  donor_type?: string;
  vehicle_type?: string;
  city?: string;
  address?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  expected_role?: UserRole;
}

export interface HealthResponse {
  status: "healthy" | "degraded";
  service: string;
  version: string;
  environment: string;
  database: "connected" | "disconnected";
  timestamp: string;
}
