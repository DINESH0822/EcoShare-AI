"""EcoShare AI FastAPI application entry point."""

import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging_config import setup_logging
from app.db.mongodb import mongo_manager
from app.ml.forecaster import ensure_model_loaded

settings = get_settings()
setup_logging(settings.LOG_LEVEL)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Manage MongoDB Atlas connection startup and clean shutdown."""
    logger.info("Starting %s (%s)...", settings.APP_NAME, settings.APP_ENV)
    await mongo_manager.connect()
    try:
        ensure_model_loaded()
        logger.info("Stage 8 demand forecasting model artifact loaded.")
    except Exception as exc:
        logger.warning("Demand forecasting model warmup deferred: %s", exc)
    try:
        yield
    finally:
        await mongo_manager.disconnect()
        logger.info("%s shutdown complete.", settings.APP_NAME)


def create_application() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    expose_docs = not (
        settings.APP_ENV.strip().lower() == "production" and not settings.DEBUG
    )
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "Phase 1 Foundation API for EcoShare AI — AI-Powered Food Waste Management "
            "and Redistribution System."
        ),
        docs_url="/docs" if expose_docs else None,
        redoc_url="/redoc" if expose_docs else None,
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json" if expose_docs else None,
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=(self)"
        )
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    register_exception_handlers(application)
    application.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    return application


app = create_application()
