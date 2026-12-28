"""Health check response schema."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthCheckResponse(BaseModel):
    """Health check status returned by GET /api/v1/health."""

    status: Literal["healthy", "degraded"]
    service: str
    version: str
    environment: str
    database: Literal["connected", "disconnected"]
    timestamp: datetime


class ReadinessCheckResponse(BaseModel):
    """Dependency readiness status returned by GET /api/v1/health/ready."""

    status: Literal["ready", "degraded"]
    service: str
    version: str
    environment: str
    database: Literal["connected", "disconnected"]
    ml_model_ready: bool
    llm_configured: bool
    timestamp: datetime
