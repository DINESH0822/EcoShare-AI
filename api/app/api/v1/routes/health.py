"""Health check endpoint."""

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.controllers.health_controller import health_check_controller
from app.schemas.health import HealthCheckResponse

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthCheckResponse,
    summary="Service & Database Health Check",
)
async def get_health() -> JSONResponse | HealthCheckResponse:
    """Verify API readiness and live MongoDB Atlas connectivity."""
    result = await health_check_controller()
    if result.database != "connected":
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=result.model_dump(mode="json"),
        )
    return result
