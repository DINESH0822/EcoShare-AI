import axios, { AxiosError } from "axios";

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  "http://localhost:8000/api/v1";

export const TOKEN_STORAGE_KEY = "ecoshare_access_token";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface ApiErrorShape {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ field?: string; message?: string }>;
  };
  detail?: string;
}

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<ApiErrorShape>;
    const apiErr = axiosErr.response?.data?.error;
    if (apiErr?.details && Array.isArray(apiErr.details) && apiErr.details.length > 0) {
      return apiErr.details
        .map((item) => (item.field ? `${item.field}: ${item.message}` : item.message))
        .filter(Boolean)
        .join(" | ");
    }
    if (apiErr?.message) {
      return apiErr.message;
    }
    if (axiosErr.response?.data?.detail) {
      return axiosErr.response.data.detail;
    }
    if (axiosErr.code === "ERR_NETWORK") {
      return "Unable to reach the EcoShare AI backend server. Ensure FastAPI is running.";
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "An unexpected error occurred. Please try again.";
}
