"""Volunteer endpoint controllers orchestrating request-to-service calls."""

from typing import Any, Dict

from fastapi import Depends
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, get_db
from app.core.exceptions import ForbiddenException
from app.models.common import UserRole
from app.schemas.phase2 import (
    VolunteerDashboardResponse,
    VolunteerProfileUpdateRequest,
)
from app.services.volunteer_service import (
    get_volunteer_dashboard_service,
    get_volunteer_profile_service,
    update_volunteer_profile_service,
)


async def get_volunteer_profile_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Get the authenticated volunteer's profile."""
    if current_user.get("role") != UserRole.VOLUNTEER.value:
        raise ForbiddenException("Only volunteers can access volunteer profile endpoints.")

    return await get_volunteer_profile_service(db, current_user["_id"])


async def put_volunteer_profile_controller(
    payload: VolunteerProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Update the authenticated volunteer's profile."""
    if current_user.get("role") != UserRole.VOLUNTEER.value:
        raise ForbiddenException("Only volunteers can update volunteer profiles.")

    return await update_volunteer_profile_service(db, current_user["_id"], payload)


async def get_volunteer_dashboard_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> VolunteerDashboardResponse:
    """Get the authenticated volunteer's dashboard statistics."""
    if current_user.get("role") != UserRole.VOLUNTEER.value:
        raise ForbiddenException("Only volunteers can access volunteer dashboard.")

    return await get_volunteer_dashboard_service(db, current_user["_id"], current_user)