"""Health endpoint controller."""

from app.schemas.health import HealthCheckResponse, ReadinessCheckResponse
from app.services.health_service import get_health_status, get_readiness_status


async def health_check_controller() -> HealthCheckResponse:
    return await get_health_status()


async def readiness_check_controller() -> ReadinessCheckResponse:
    return await get_readiness_status()
