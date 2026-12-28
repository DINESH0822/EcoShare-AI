import { API_BASE_URL, TOKEN_STORAGE_KEY, apiClient } from "./apiClient";
import type { PaginatedResponse } from "../types/phase2";
import type {
  ActiveVolunteerOption,
  AllocationRecord,
  ChatbotActionProposal,
  ChatbotQueryResponse,
  ChatbotSessionState,
  DeliveryTrackingSnapshot,
  DonationRecord,
  FoodRequestRecord,
  RecommendedNGOsResponse,
  TrackingHistoryResponse,
  TrackingLocationPoint,
  TrackingRouteResponse,
  VolunteerTaskRecord,
} from "../types/redistribution";

export const donationService = {
  async create(payload: Record<string, unknown>): Promise<DonationRecord> {
    const { data } = await apiClient.post<DonationRecord>("/donations", payload);
    return data;
  },

  async listMy(params: { page?: number; limit?: number; status?: string }): Promise<PaginatedResponse<DonationRecord>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<DonationRecord>>("/donations/my", {
      params: clean,
    });
    return data;
  },

  async browseAvailable(params: {
    page?: number;
    limit?: number;
    search?: string;
    food_category?: string;
    city?: string;
    dietary_type?: string;
  }): Promise<PaginatedResponse<DonationRecord>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<DonationRecord>>(
      "/donations/available",
      { params: clean }
    );
    return data;
  },

  async getDetail(donationId: string): Promise<DonationRecord> {
    const { data } = await apiClient.get<DonationRecord>(`/donations/${donationId}`);
    return data;
  },

  async getRecommendedNGOs(donationId: string, limit = 10): Promise<RecommendedNGOsResponse> {
    const { data } = await apiClient.get<RecommendedNGOsResponse>(
      `/donations/${donationId}/recommended-ngos`,
      { params: { limit } }
    );
    return data;
  },

  async update(donationId: string, payload: Record<string, unknown>): Promise<DonationRecord> {
    const { data } = await apiClient.patch<DonationRecord>(`/donations/${donationId}`, payload);
    return data;
  },

  async cancel(donationId: string): Promise<DonationRecord> {
    const { data } = await apiClient.post<DonationRecord>(`/donations/${donationId}/cancel`);
    return data;
  },

  async uploadImage(donationId: string, file: File): Promise<DonationRecord> {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<DonationRecord>(
      `/donations/${donationId}/images`,
      formData,
      { headers: { "Content-Type": "multipart/form-data" } }
    );
    return data;
  },

  async listRequestsForDonation(donationId: string): Promise<FoodRequestRecord[]> {
    const { data } = await apiClient.get<FoodRequestRecord[]>(`/donations/${donationId}/requests`);
    return data;
  },

  async submitRequest(
    donationId: string,
    payload: { requested_quantity: number; beneficiaries_count: number; urgency: string; notes: string }
  ): Promise<FoodRequestRecord> {
    const { data } = await apiClient.post<FoodRequestRecord>(
      `/donations/${donationId}/requests`,
      payload
    );
    return data;
  },
};

export const requestAllocationService = {
  async listMyRequests(params: { page?: number; limit?: number; status?: string }): Promise<PaginatedResponse<FoodRequestRecord>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== "" && v !== undefined)
    );
    const { data } = await apiClient.get<PaginatedResponse<FoodRequestRecord>>("/requests/my", {
      params: clean,
    });
    return data;
  },

  async cancelMyRequest(requestId: string): Promise<FoodRequestRecord> {
    const { data } = await apiClient.post<FoodRequestRecord>(`/requests/${requestId}/cancel`);
    return data;
  },

  async approveRequest(
    requestId: string,
    payload: { allocated_quantity?: number; notes?: string }
  ): Promise<{ allocation: AllocationRecord; remaining_quantity: number; donation_status: string }> {
    const { data } = await apiClient.post(`/requests/${requestId}/approve`, payload);
    return data;
  },

  async rejectRequest(requestId: string, reason: string): Promise<FoodRequestRecord> {
    const { data } = await apiClient.post<FoodRequestRecord>(`/requests/${requestId}/reject`, {
      reason,
    });
    return data;
  },

  async listMyAllocations(donationId?: string): Promise<AllocationRecord[]> {
    const { data } = await apiClient.get<AllocationRecord[]>("/allocations/my", {
      params: donationId ? { donation_id: donationId } : undefined,
    });
    return data;
  },

  async listAvailableVolunteers(): Promise<ActiveVolunteerOption[]> {
    const { data } = await apiClient.get<ActiveVolunteerOption[]>(
      "/allocations/volunteers/available"
    );
    return data;
  },

  async assignVolunteer(
    allocationId: string,
    payload: { volunteer_user_id: string; notes?: string }
  ): Promise<VolunteerTaskRecord> {
    const { data } = await apiClient.post<VolunteerTaskRecord>(
      `/allocations/${allocationId}/assign-volunteer`,
      payload
    );
    return data;
  },
};

export const deliveryTrackingService = {
  async listAvailableTasks(page = 1): Promise<PaginatedResponse<AllocationRecord>> {
    const { data } = await apiClient.get<PaginatedResponse<AllocationRecord>>(
      "/volunteers/tasks/available",
      { params: { page, limit: 12 } }
    );
    return data;
  },

  async acceptTask(allocationId: string): Promise<VolunteerTaskRecord> {
    const { data } = await apiClient.post<VolunteerTaskRecord>(
      `/volunteers/tasks/${allocationId}/accept`
    );
    return data;
  },

  async listMyTasks(status?: string): Promise<VolunteerTaskRecord[]> {
    const { data } = await apiClient.get<VolunteerTaskRecord[]>("/volunteers/tasks/my", {
      params: status ? { status } : undefined,
    });
    return data;
  },

  async updateTaskStatus(
    taskId: string,
    payload: { status: string; notes?: string; failure_reason?: string }
  ): Promise<VolunteerTaskRecord> {
    const { data } = await apiClient.patch<VolunteerTaskRecord>(
      `/volunteers/tasks/${taskId}/status`,
      payload
    );
    return data;
  },

  async listNGODeliveries(): Promise<AllocationRecord[]> {
    const { data } = await apiClient.get<AllocationRecord[]>("/ngos/deliveries");
    return data;
  },

  async confirmNGOReceipt(
    allocationId: string,
    payload: { received_quantity: number; damaged_quantity: number; discrepancy_notes: string }
  ): Promise<AllocationRecord> {
    const { data } = await apiClient.post<AllocationRecord>(
      `/ngos/deliveries/${allocationId}/confirm-receipt`,
      payload
    );
    return data;
  },

  async recordNGODistribution(
    allocationId: string,
    payload: {
      distributed_quantity: number;
      beneficiaries_served: number;
      beneficiary_group_name: string;
      distribution_notes: string;
    }
  ): Promise<Record<string, unknown>> {
    const { data } = await apiClient.post(
      `/ngos/deliveries/${allocationId}/distribute`,
      payload
    );
    return data;
  },
};

export const adminMonitoringService = {
  async listDonations(page = 1, status?: string): Promise<PaginatedResponse<Record<string, unknown>>> {
    const { data } = await apiClient.get("/admin/donations", {
      params: { page, limit: 12, ...(status ? { status } : {}) },
    });
    return data;
  },
  async listRequests(page = 1, status?: string): Promise<PaginatedResponse<Record<string, unknown>>> {
    const { data } = await apiClient.get("/admin/requests", {
      params: { page, limit: 12, ...(status ? { status } : {}) },
    });
    return data;
  },
  async listAllocations(page = 1, status?: string): Promise<PaginatedResponse<Record<string, unknown>>> {
    const { data } = await apiClient.get("/admin/allocations", {
      params: { page, limit: 12, ...(status ? { status } : {}) },
    });
    return data;
  },
  async listDeliveries(page = 1, status?: string): Promise<PaginatedResponse<Record<string, unknown>>> {
    const { data } = await apiClient.get("/admin/deliveries", {
      params: { page, limit: 12, ...(status ? { status } : {}) },
    });
    return data;
  },
};

function processSseBlock(
  block: string,
  callbacks: {
    onStatus?: (label: string) => void;
    onToken?: (delta: string) => void;
    onDone?: (payload: ChatbotQueryResponse) => void;
  }
) {
  let eventName = "message";
  const dataLines: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (rawLine.startsWith("event:")) {
      eventName = rawLine.slice(6).trim();
    } else if (rawLine.startsWith("data:")) {
      dataLines.push(rawLine.slice(5).trim());
    }
  }
  if (!dataLines.length) return;
  try {
    const parsed = JSON.parse(dataLines.join("\n"));
    if (eventName === "status" && typeof parsed?.label === "string") {
      callbacks.onStatus?.(parsed.label);
    } else if (eventName === "token" && typeof parsed?.delta === "string") {
      callbacks.onToken?.(parsed.delta);
    } else if (eventName === "done") {
      callbacks.onDone?.(parsed as ChatbotQueryResponse);
    }
  } catch {
    // Ignore malformed SSE chunks gracefully
  }
}

export const chatbotService = {
  async getSession(): Promise<ChatbotSessionState> {
    const { data } = await apiClient.get<ChatbotSessionState>("/chatbot/session");
    return data;
  },

  async resetSession(): Promise<ChatbotSessionState> {
    const { data } = await apiClient.post<ChatbotSessionState>("/chatbot/session/reset");
    return data;
  },

  async query(
    message: string,
    previousIntent?: string,
    sessionId?: string
  ): Promise<ChatbotQueryResponse> {
    const { data } = await apiClient.post<ChatbotQueryResponse>("/chatbot/query", {
      message,
      previous_intent: previousIntent,
      ...(sessionId ? { session_id: sessionId } : {}),
    });
    return data;
  },

  async stream(
    payload: { message: string; previousIntent?: string; sessionId?: string },
    callbacks: {
      onStatus?: (label: string) => void;
      onToken?: (delta: string) => void;
      onDone?: (result: ChatbotQueryResponse) => void;
    }
  ): Promise<ChatbotQueryResponse> {
    const token =
      sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
    let finalResult: ChatbotQueryResponse | null = null;

    try {
      const response = await fetch(`${API_BASE_URL}/chatbot/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: payload.message,
          previous_intent: payload.previousIntent,
          ...(payload.sessionId ? { session_id: payload.sessionId } : {}),
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const wrappedDone = (res: ChatbotQueryResponse) => {
        finalResult = res;
        callbacks.onDone?.(res);
      };

      if (response.body && typeof response.body.getReader === "function") {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            if (block.trim()) {
              processSseBlock(block, { ...callbacks, onDone: wrappedDone });
            }
          }
        }
        if (buffer.trim()) {
          processSseBlock(buffer, { ...callbacks, onDone: wrappedDone });
        }
      } else {
        const text = await response.text();
        for (const block of text.split(/\r?\n\r?\n/)) {
          if (block.trim()) {
            processSseBlock(block, { ...callbacks, onDone: wrappedDone });
          }
        }
      }

      if (finalResult) {
        return finalResult;
      }
    } catch {
      // Fall back cleanly to standard Axios endpoint (handles CapacitorHttp / CORS quirks)
    }

    const fallback = await chatbotService.query(
      payload.message,
      payload.previousIntent,
      payload.sessionId
    );
    callbacks.onDone?.(fallback);
    return fallback;
  },

  async confirmAction(
    proposalId: string
  ): Promise<{ proposal: ChatbotActionProposal; idempotent?: boolean }> {
    const { data } = await apiClient.post<{ proposal: ChatbotActionProposal; idempotent?: boolean }>(
      `/chatbot/actions/${proposalId}/confirm`
    );
    return data;
  },

  async cancelAction(proposalId: string): Promise<{ proposal: ChatbotActionProposal }> {
    const { data } = await apiClient.post<{ proposal: ChatbotActionProposal }>(
      `/chatbot/actions/${proposalId}/cancel`
    );
    return data;
  },
};

export const trackingService = {
  async start(allocationId: string): Promise<Record<string, unknown>> {
    const { data } = await apiClient.post<Record<string, unknown>>(
      `/tracking/${allocationId}/start`
    );
    return data;
  },

  async submitLocation(
    allocationId: string,
    payload: {
      latitude: number;
      longitude: number;
      accuracy_m?: number | null;
      heading?: number | null;
      speed_mps?: number | null;
      recorded_at?: string;
    }
  ): Promise<{
    allocation_id: string;
    tracking_active: boolean;
    duplicate_ignored: boolean;
    latest_location: TrackingLocationPoint;
  }> {
    const { data } = await apiClient.post(`/tracking/${allocationId}/location`, payload);
    return data;
  },

  async stop(allocationId: string, reason = "Delivery tracking stopped"): Promise<Record<string, unknown>> {
    const { data } = await apiClient.post<Record<string, unknown>>(
      `/tracking/${allocationId}/stop`,
      { reason }
    );
    return data;
  },

  async getStatus(allocationId: string): Promise<DeliveryTrackingSnapshot> {
    const { data } = await apiClient.get<DeliveryTrackingSnapshot>(`/tracking/${allocationId}`);
    return data;
  },

  async getHistory(allocationId: string, limit = 100): Promise<TrackingHistoryResponse> {
    const { data } = await apiClient.get<TrackingHistoryResponse>(
      `/tracking/${allocationId}/history`,
      { params: { limit } }
    );
    return data;
  },

  async getRoute(allocationId: string): Promise<TrackingRouteResponse> {
    const { data } = await apiClient.get<TrackingRouteResponse>(
      `/tracking/${allocationId}/route`
    );
    return data;
  },
};
