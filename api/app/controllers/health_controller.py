"""Health endpoint controller."""

from app.schemas.health import HealthCheckResponse
from app.services.health_service import get_health_status


async def health_check_controller() -> HealthCheckResponse:
    return await get_health_status()
