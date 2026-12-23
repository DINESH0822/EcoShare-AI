export interface DailyHistoryPoint {
  date: string;
  distributed_kg: number;
  requested_kg: number;
  received_kg: number;
}

export interface DailyForecastPoint {
  date: string;
  day_label: string;
  predicted_demand_kg: number;
  predicted_meals: number;
}

export interface CategoryDemandForecast {
  food_category: string;
  label: string;
  predicted_7d_kg: number;
  predicted_7d_meals: number;
  share_pct: number;
  recent_30d_distributed_kg: number;
  recent_30d_requested_kg: number;
  is_preferred: boolean;
}

export interface DataAvailabilityInfo {
  status: "INSUFFICIENT_REAL_HISTORY" | "LIMITED_REAL_HISTORY" | "SUFFICIENT_REAL_HISTORY" | string;
  label: string;
  message: string;
  has_real_distributions: boolean;
  total_requests: number;
  total_allocations: number;
  total_distributions: number;
  unique_active_days: number;
  recent_30d_requested_kg: number;
  recent_30d_received_kg: number;
  recent_30d_distributed_kg: number;
  recent_7d_distributed_kg: number;
}

export interface ForecastModelSummary {
  model_version: string;
  selected_model: string;
  dataset_source: string;
  is_synthetic_training_data: boolean;
  mae_kg_per_7d: number;
  rmse_kg_per_7d: number;
  trained_at: string;
}

export interface NGODemandForecastData {
  ngo_id: string;
  organization_name: string;
  city: string;
  verification_status: string;
  forecast_horizon_days: number;
  forecast_window_start: string;
  forecast_window_end: string;
  predicted_7d_total_kg: number;
  predicted_7d_total_meals: number;
  daily_capacity_meals: number;
  daily_capacity_kg: number;
  capacity_utilization_pct: number;
  priority_tier: "HIGH" | "MEDIUM" | "STANDARD" | string;
  priority_score: number;
  estimation_mode: string;
  last_updated: string;
  data_availability: DataAvailabilityInfo;
  model_info: ForecastModelSummary;
  historical_14d: DailyHistoryPoint[];
  daily_forecast_7d: DailyForecastPoint[];
  category_breakdown: CategoryDemandForecast[];
}

export interface NGOForecastSummaryItem {
  ngo_id: string;
  organization_name: string;
  city: string;
  verification_status: string;
  predicted_7d_total_kg: number;
  predicted_7d_total_meals: number;
  recent_30d_distributed_kg: number;
  top_category: string;
  priority_tier: string;
  priority_score: number;
  data_availability_status: string;
}

export interface CategoryTotalSummary {
  food_category: string;
  label: string;
  predicted_7d_kg: number;
  share_pct: number;
}

export interface ForecastSummaryData {
  scope: string;
  generated_at: string;
  total_ngos_evaluated: number;
  platform_predicted_7d_total_kg: number;
  platform_predicted_7d_total_meals: number;
  high_priority_ngos_count: number;
  insufficient_history_ngos_count: number;
  top_needed_categories: CategoryTotalSummary[];
  ngo_forecasts: NGOForecastSummaryItem[];
  model_info: ForecastModelSummary;
}

export interface ModelMetricValues {
  mae: number;
  rmse: number;
  median_abs_error: number;
  p90_abs_error: number;
  mean_bias: number;
}

export interface ModelMetricsData {
  model_version: string;
  selected_model: string;
  selection_criterion: string;
  trained_at: string;
  dataset: {
    source: string;
    is_synthetic_training_data: boolean;
    disclosure: string;
    raw_daily_rows: number;
    supervised_rows: number;
    target: string;
    target_description: string;
    features_count: number;
    features: string[];
  };
  splits: {
    strategy: string;
    train: { rows: number; start_date: string; end_date: string };
    validation: { rows: number; start_date: string; end_date: string };
    test: { rows: number; start_date: string; end_date: string };
  };
  benchmarks: Record<
    string,
    {
      validation: ModelMetricValues;
      test: ModelMetricValues;
    }
  >;
  selected_model_test_metrics: {
    mae_kg_per_7d: number;
    rmse_kg_per_7d: number;
    median_abs_error_kg: number;
    p90_abs_error_kg: number;
    mean_bias_kg: number;
    baseline_mae_kg_per_7d: number;
    baseline_rmse_kg_per_7d: number;
    mae_improvement_vs_baseline_pct: number;
    rmse_improvement_vs_baseline_pct: number;
  };
  limitations: string[];
  artifact_available: boolean;
  artifact_size_bytes: number | null;
}
