import { apiClient } from "./apiClient";
import type {
  AuthTokenResponse,
  HealthResponse,
  LoginPayload,
  RegisterPayload,
  User,
} from "../types/auth";

export const authService = {
  async checkHealth(): Promise<HealthResponse> {
    const { data } = await apiClient.get<HealthResponse>("/health");
    return data;
  },

  async register(payload: RegisterPayload): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>("/auth/register", payload);
    return data;
  },

  async login(payload: LoginPayload): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>("/auth/login", payload);
    return data;
  },

  async getMe(): Promise<User> {
    const { data } = await apiClient.get<User>("/auth/me");
    return data;
  },

  async logout(): Promise<void> {
    await apiClient.post("/auth/logout");
  },
};
