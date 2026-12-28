"""Health and readiness check services verifying MongoDB Atlas, ML, and LLM config."""

import logging

from app.core.config import get_settings
from app.db.mongodb import mongo_manager
from app.ml import forecaster
from app.models.common import utc_now
from app.schemas.health import HealthCheckResponse, ReadinessCheckResponse
from app.services import llm_client

logger = logging.getLogger(__name__)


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


async def get_readiness_status() -> ReadinessCheckResponse:
    """Verify MongoDB, Stage 8 ML model artifact, and backend LLM readiness."""
    settings = get_settings()
    db_ok = await mongo_manager.ping()

    ml_ready = False
    try:
        forecaster.ensure_model_loaded()
        ml_ready = True
    except Exception as exc:
        logger.warning("ML readiness check failed: %s", exc)

    llm_ready = llm_client.is_llm_configured(settings)
    return ReadinessCheckResponse(
        status="ready" if (db_ok and ml_ready) else "degraded",
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        database="connected" if db_ok else "disconnected",
        ml_model_ready=ml_ready,
        llm_configured=llm_ready,
        timestamp=utc_now(),
    )
