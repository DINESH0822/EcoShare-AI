import { apiClient } from "./apiClient";
import type { User } from "../types/auth";
import type {
  AdminDashboardData,
  AdminNGORecord,
  DonorDashboardData,
  DonorProfile,
  NGODashboardData,
  NGOProfile,
  NGOQueryParams,
  NGOVerificationStatusData,
  NotificationItem,
  NotificationListData,
  PaginatedResponse,
  UserQueryParams,
  VolunteerDashboardData,
  VolunteerProfile,
} from "../types/phase2";

const API_ORIGIN = (() => {
  const base =
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
    "http://localhost:8000/api/v1";
  return base.replace(/\/api\/v1\/?$/, "");
})();

export function resolveUploadedAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_ORIGIN}${url}`;
}

export async function openProtectedDocument(url?: string | null, fileName?: string): Promise<void> {
  const targetUrl = resolveUploadedAssetUrl(url);
  if (!targetUrl) {
    throw new Error("Document link is unavailable.");
  }
  const { data, headers } = await apiClient.get<Blob>(targetUrl, { responseType: "blob" });
  const mimeType =
    data.type || (typeof headers["content-type"] === "string" ? headers["content-type"] : "application/octet-stream");
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);

  const popup = window.open(blobUrl, "_blank", "noopener,noreferrer");
  if (!popup) {
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = fileName || "document";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export const userService = {
  async updateAccount(payload: { full_name?: string; phone?: string }): Promise<User> {
    const { data } = await apiClient.patch<User>("/users/me", payload);
    return data;
  },

  async changePassword(payload: {
    current_password: string;
    new_password: string;
  }): Promise<{ message: string }> {
    const { data } = await apiClient.patch<{ message: string }>("/users/me/password", payload);
    return data;
  },

  async uploadProfileImage(file: File): Promise<User> {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<User>("/users/me/profile-image", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },

  async getNotifications(): Promise<NotificationListData> {
    const { data } = await apiClient.get<NotificationListData>("/notifications");
    return data;
  },

  async markNotificationRead(notificationId: string): Promise<NotificationItem> {
    const { data } = await apiClient.patch<NotificationItem>(
      `/notifications/${notificationId}/read`
    );
    return data;
  },
};

export const donorService = {
  async getDashboard(): Promise<DonorDashboardData> {
    const { data } = await apiClient.get<DonorDashboardData>("/donors/dashboard");
    return data;
  },

  async getProfile(): Promise<{ user: User; profile: DonorProfile }> {
    const { data } = await apiClient.get<{ user: User; profile: DonorProfile }>("/donors/profile");
    return data;
  },

  async updateProfile(payload: Record<string, unknown>): Promise<{ user: User; profile: DonorProfile }> {
    const { data } = await apiClient.put<{ user: User; profile: DonorProfile }>(
      "/donors/profile",
      payload
    );
    return data;
  },
};

export const ngoService = {
  async getDashboard(): Promise<NGODashboardData> {
    const { data } = await apiClient.get<NGODashboardData>("/ngos/dashboard");
    return data;
  },

  async getProfile(): Promise<{ user: User; profile: NGOProfile }> {
    const { data } = await apiClient.get<{ user: User; profile: NGOProfile }>("/ngos/profile");
    return data;
  },

  async updateProfile(payload: Record<string, unknown>): Promise<{ user: User; profile: NGOProfile }> {
    const { data } = await apiClient.put<{ user: User; profile: NGOProfile }>(
      "/ngos/profile",
      payload
    );
    return data;
  },

  async getVerificationStatus(): Promise<NGOVerificationStatusData> {
    const { data } = await apiClient.get<NGOVerificationStatusData>("/ngos/verification-status");
    return data;
  },

  async uploadDocument(file: File): Promise<{ user: User; profile: NGOProfile }> {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<{ user: User; profile: NGOProfile }>(
      "/ngos/documents",
      formData,
      { headers: { "Content-Type": "multipart/form-data" } }
    );
    return data;
  },

  async deleteDocument(docId: string): Promise<{ user: User; profile: NGOProfile }> {
    const { data } = await apiClient.delete<{ user: User; profile: NGOProfile }>(
      `/ngos/documents/${docId}`
    );
    return data;
  },

  async uploadLogo(file: File): Promise<{ user: User; profile: NGOProfile }> {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<{ user: User; profile: NGOProfile }>(
      "/ngos/logo",
      formData,
      { headers: { "Content-Type": "multipart/form-data" } }
    );
    return data;
  },
};

export const volunteerService = {
  async getDashboard(): Promise<VolunteerDashboardData> {
    const { data } = await apiClient.get<VolunteerDashboardData>("/volunteers/dashboard");
    return data;
  },

  async getProfile(): Promise<{ user: User; profile: VolunteerProfile }> {
    const { data } = await apiClient.get<{ user: User; profile: VolunteerProfile }>(
      "/volunteers/profile"
    );
    return data;
  },

  async updateProfile(
    payload: Record<string, unknown>
  ): Promise<{ user: User; profile: VolunteerProfile }> {
    const { data } = await apiClient.put<{ user: User; profile: VolunteerProfile }>(
      "/volunteers/profile",
      payload
    );
    return data;
  },
};

export const adminService = {
  async getDashboard(): Promise<AdminDashboardData> {
    const { data } = await apiClient.get<AdminDashboardData>("/admin/dashboard");
    return data;
  },

  async listUsers(params: UserQueryParams): Promise<PaginatedResponse<User>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<User>>("/admin/users", {
      params: clean,
    });
    return data;
  },

  async getUserDetail(
    userId: string
  ): Promise<{ user: User; profile: Record<string, unknown> | null; history: Array<Record<string, unknown>> }> {
    const { data } = await apiClient.get(`/admin/users/${userId}`);
    return data;
  },

  async updateUserStatus(
    userId: string,
    payload: { account_status: "ACTIVE" | "SUSPENDED"; reason?: string }
  ): Promise<User> {
    const { data } = await apiClient.patch<User>(`/admin/users/${userId}/status`, payload);
    return data;
  },

  async listNGOs(params: NGOQueryParams): Promise<PaginatedResponse<AdminNGORecord>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<AdminNGORecord>>("/admin/ngos", {
      params: clean,
    });
    return data;
  },

  async listPendingNGOs(params: NGOQueryParams): Promise<PaginatedResponse<AdminNGORecord>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<AdminNGORecord>>(
      "/admin/ngos/pending",
      { params: clean }
    );
    return data;
  },

  async getNGODetail(ngoId: string): Promise<AdminNGORecord> {
    const { data } = await apiClient.get<AdminNGORecord>(`/admin/ngos/${ngoId}`);
    return data;
  },

  async verifyNGO(
    ngoId: string,
    payload: { action: "APPROVE" | "REJECT" | "SUSPEND"; reason?: string }
  ): Promise<AdminNGORecord> {
    const { data } = await apiClient.patch<AdminNGORecord>(
      `/admin/ngos/${ngoId}/verification`,
      payload
    );
    return data;
  },
};
