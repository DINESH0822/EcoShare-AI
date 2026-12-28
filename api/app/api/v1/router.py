"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1.routes import (
    admin,
    ai_forecast,
    allocations,
    auth,
    chatbot,
    donations,
    donors,
    files,
    health,
    ngos,
    notifications,
    requests,
    tracking,
    users,
    volunteers,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(donors.router)
api_v1_router.include_router(ngos.router)
api_v1_router.include_router(volunteers.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(donations.router)
api_v1_router.include_router(requests.router)
api_v1_router.include_router(allocations.router)
api_v1_router.include_router(notifications.router)
api_v1_router.include_router(notifications.ws_router)
api_v1_router.include_router(files.router)
api_v1_router.include_router(chatbot.router)
api_v1_router.include_router(ai_forecast.router)
api_v1_router.include_router(tracking.router)
api_v1_router.include_router(tracking.ws_router)
