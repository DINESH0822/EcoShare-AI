"""Health check service verifying API and MongoDB Atlas readiness."""

from app.core.config import get_settings
from app.db.mongodb import mongo_manager
from app.models.common import utc_now
from app.schemas.health import HealthCheckResponse


async def get_health_status() -> HealthCheckResponse:
    """Return service status and live MongoDB connectivity state."""
    settings = get_settings()
    db_ok = await mongo_manager.ping()
    return HealthCheckResponse(
        status="healthy" if db_ok else "degraded",
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        database="connected" if db_ok else "disconnected",
        timestamp=utc_now(),
    )
