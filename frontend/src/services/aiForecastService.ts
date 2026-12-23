import { apiClient } from "./apiClient";
import type {
  ForecastSummaryData,
  ModelMetricsData,
  NGODemandForecastData,
} from "../types/forecast";

export const aiForecastService = {
  async getNgoForecast(ngoId: string): Promise<NGODemandForecastData> {
    const { data } = await apiClient.get<NGODemandForecastData>(`/ai/forecast/ngo/${ngoId}`);
    return data;
  },

  async getSummary(): Promise<ForecastSummaryData> {
    const { data } = await apiClient.get<ForecastSummaryData>("/ai/forecast/summary");
    return data;
  },

  async getModelMetrics(): Promise<ModelMetricsData> {
    const { data } = await apiClient.get<ModelMetricsData>("/ai/model/metrics");
    return data;
  },
};
