"""Pydantic v2 schemas for Stage 8 AI Food Demand Forecasting endpoints."""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class DailyHistoryPoint(BaseModel):
    date: str
    distributed_kg: float
    requested_kg: float
    received_kg: float


class DailyForecastPoint(BaseModel):
    date: str
    day_label: str
    predicted_demand_kg: float
    predicted_meals: int


class CategoryDemandForecast(BaseModel):
    food_category: str
    label: str
    predicted_7d_kg: float
    predicted_7d_meals: int
    share_pct: float
    recent_30d_distributed_kg: float
    recent_30d_requested_kg: float
    is_preferred: bool


class DataAvailabilityInfo(BaseModel):
    status: str  # INSUFFICIENT_REAL_HISTORY | LIMITED_REAL_HISTORY | SUFFICIENT_REAL_HISTORY
    label: str
    message: str
    has_real_distributions: bool
    total_requests: int
    total_allocations: int
    total_distributions: int
    unique_active_days: int
    recent_30d_requested_kg: float
    recent_30d_received_kg: float
    recent_30d_distributed_kg: float
    recent_7d_distributed_kg: float


class ForecastModelSummary(BaseModel):
    model_version: str
    selected_model: str
    dataset_source: str
    is_synthetic_training_data: bool
    mae_kg_per_7d: float
    rmse_kg_per_7d: float
    trained_at: str


class NGODemandForecastResponse(BaseModel):
    ngo_id: str
    organization_name: str
    city: str
    verification_status: str
    forecast_horizon_days: int
    forecast_window_start: str
    forecast_window_end: str
    predicted_7d_total_kg: float
    predicted_7d_total_meals: int
    daily_capacity_meals: int
    daily_capacity_kg: float
    capacity_utilization_pct: float
    priority_tier: str
    priority_score: int
    estimation_mode: str  # MODEL_HISTORY_DRIVEN | MODEL_CAPACITY_PRIOR
    last_updated: str
    data_availability: DataAvailabilityInfo
    model_info: ForecastModelSummary
    historical_14d: List[DailyHistoryPoint]
    daily_forecast_7d: List[DailyForecastPoint]
    category_breakdown: List[CategoryDemandForecast]


class NGOForecastSummaryItem(BaseModel):
    ngo_id: str
    organization_name: str
    city: str
    verification_status: str
    predicted_7d_total_kg: float
    predicted_7d_total_meals: int
    recent_30d_distributed_kg: float
    top_category: str
    priority_tier: str
    priority_score: int
    data_availability_status: str


class CategoryTotalSummary(BaseModel):
    food_category: str
    label: str
    predicted_7d_kg: float
    share_pct: float


class ForecastSummaryResponse(BaseModel):
    scope: str  # PLATFORM_ADMIN | OWN_ORGANIZATION
    generated_at: str
    total_ngos_evaluated: int
    platform_predicted_7d_total_kg: float
    platform_predicted_7d_total_meals: int
    high_priority_ngos_count: int
    insufficient_history_ngos_count: int
    top_needed_categories: List[CategoryTotalSummary]
    ngo_forecasts: List[NGOForecastSummaryItem]
    model_info: ForecastModelSummary


class ModelMetricsResponse(BaseModel):
    model_version: str
    selected_model: str
    selection_criterion: str
    trained_at: str
    dataset: Dict[str, Any]
    splits: Dict[str, Any]
    benchmarks: Dict[str, Any]
    selected_model_test_metrics: Dict[str, Any]
    limitations: List[str]
    artifact_available: bool
    artifact_size_bytes: Optional[int] = None
