"""Authenticated AI/ML food demand forecasting API routes (Stage 8)."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, require_roles
from app.db.mongodb import get_db
from app.ml import forecaster
from app.models.common import UserRole
from app.schemas.forecast import (
    ForecastSummaryResponse,
    ModelMetricsResponse,
    NGODemandForecastResponse,
)

router = APIRouter(prefix="/ai", tags=["AI Demand Forecasting"])


@router.get(
    "/forecast/ngo/{ngo_id}",
    response_model=NGODemandForecastResponse,
    status_code=status.HTTP_200_OK,
)
async def get_ngo_demand_forecast(
    ngo_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Predict next 7-day food demand for a specific NGO (own NGO or Admin only)."""
    return await forecaster.forecast_for_ngo(db, current_user, ngo_id)


@router.get(
    "/forecast/summary",
    response_model=ForecastSummaryResponse,
    status_code=status.HTTP_200_OK,
)
async def get_forecast_summary(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Return platform-wide NGO demand prioritization (Admin) or own-NGO summary (NGO)."""
    return await forecaster.forecast_summary(db, current_user)


@router.get(
    "/model/metrics",
    response_model=ModelMetricsResponse,
    status_code=status.HTTP_200_OK,
)
async def get_ai_model_metrics(
    _current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Return trained forecasting model metrics, benchmark comparison, and dataset provenance."""
    return forecaster.get_model_metrics_report()
