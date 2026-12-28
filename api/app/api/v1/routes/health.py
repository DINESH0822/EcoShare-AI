"""Health and readiness check endpoints."""

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.controllers.health_controller import health_check_controller, readiness_check_controller
from app.schemas.health import HealthCheckResponse, ReadinessCheckResponse

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthCheckResponse,
    summary="Service & Database Health Check",
)
async def get_health() -> JSONResponse | HealthCheckResponse:
    """Verify API liveness and MongoDB Atlas connectivity."""
    result = await health_check_controller()
    if result.database != "connected":
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=result.model_dump(mode="json"),
        )
    return result


@router.get(
    "/health/ready",
    response_model=ReadinessCheckResponse,
    summary="ML, LLM & Database Readiness Check",
)
async def get_readiness() -> JSONResponse | ReadinessCheckResponse:
    """Verify database connectivity, Stage 8 ML model artifact readiness, and LLM configuration."""
    result = await readiness_check_controller()
    if result.database != "connected":
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=result.model_dump(mode="json"),
        )
    return result
