"""Volunteer profile and dashboard business logic services."""

import logging
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import BadRequestException, NotFoundException
from app.db.collections import COLLECTIONS
from app.models.common import AccountStatus, VolunteerAvailability, utc_now
from app.schemas.phase2 import (
    ActivityItem,
    ProfileCompletionSummary,
    VolunteerDashboardResponse,
    VolunteerProfileUpdateRequest,
)

logger = logging.getLogger(__name__)


def _serialize_object_id(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, list):
        return [_serialize_object_id(item) for item in value]
    if isinstance(value, dict):
        return {k: _serialize_object_id(v) for k, v in value.items()}
    return value


def _compute_volunteer_profile_completion(profile: Optional[Dict[str, Any]]) -> ProfileCompletionSummary:
    """Calculate volunteer profile completion percentage based on filled fields."""
    if not profile:
        return ProfileCompletionSummary(
            percentage=0,
            completed_fields=0,
            total_fields=10,
            missing_fields=[
                "full_name",
                "phone",
                "address",
                "city",
                "state",
                "pin_code",
                "areas_of_service",
                "availability_status",
                "transportation_type",
                "profile_image",
            ],
        )

    fields = [
        ("full_name", bool(profile.get("full_name"))),
        ("phone", bool(profile.get("phone"))),
        ("address", bool(profile.get("address"))),
        ("city", bool(profile.get("city"))),
        ("state", bool(profile.get("state"))),
        ("pin_code", bool(profile.get("pin_code"))),
        ("areas_of_service", bool(profile.get("areas_of_service"))),
        ("availability_status", bool(profile.get("availability_status"))),
        ("transportation_type", bool(profile.get("transportation_type"))),
        ("profile_image", bool(profile.get("profile_image"))),
    ]
    completed = sum(1 for _, filled in fields if filled)
    missing = [name for name, filled in fields if not filled]
    percentage = int(round((completed / len(fields)) * 100)) if fields else 0

    return ProfileCompletionSummary(
        percentage=percentage,
        completed_fields=completed,
        total_fields=len(fields),
        missing_fields=missing,
    )


async def get_volunteer_profile_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId
) -> Dict[str, Any]:
    """Fetch the volunteer profile document linked to a user, or raise 404."""
    profile = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("Volunteer profile not found.")
    return _serialize_object_id(profile)


async def update_volunteer_profile_service(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    payload: VolunteerProfileUpdateRequest,
) -> Dict[str, Any]:
    """Update an existing volunteer profile with validated fields."""
    profile = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("Volunteer profile not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return _serialize_object_id(profile)

    update_data["updated_at"] = utc_now()

    await db[COLLECTIONS["VOLUNTEER_PROFILES"]].update_one(
        {"user_id": user_id},
        {"$set": update_data},
    )

    updated = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": user_id})
    return _serialize_object_id(updated)


async def get_volunteer_dashboard_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId, user_doc: Dict[str, Any]
) -> VolunteerDashboardResponse:
    """Compute volunteer dashboard statistics from real MongoDB data."""
    profile = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": user_id})
    profile_completion = _compute_volunteer_profile_completion(profile)

    volunteer_filter = {"volunteer_user_id": user_id}
    total_assigned_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(volunteer_filter)
    active_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {**volunteer_filter, "status": "ASSIGNED"}
    )
    completed_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {**volunteer_filter, "status": "COMPLETED"}
    )
    cancelled_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {**volunteer_filter, "status": "CANCELLED"}
    )

    # Build recent activity from volunteer tasks
    recent_tasks = (
        await db[COLLECTIONS["VOLUNTEER_TASKS"]]
        .find(volunteer_filter)
        .sort("created_at", -1)
        .limit(10)
        .to_list(length=10)
    )
    recent_activity: List[ActivityItem] = []
    for task in recent_tasks:
        recent_activity.append(
            ActivityItem(
                id=str(task.get("_id", "")),
                action="Task assigned",
                description=f"Allocation {str(task.get('allocation_id', ''))[:8]} - {task.get('status', 'unknown')}",
                created_at=task.get("created_at", utc_now()),
            )
        )

    availability_status = VolunteerAvailability.AVAILABLE
    if profile and profile.get("availability_status"):
        try:
            availability_status = VolunteerAvailability(profile.get("availability_status"))
        except ValueError:
            availability_status = VolunteerAvailability.AVAILABLE

    return VolunteerDashboardResponse(
        total_assigned_tasks=total_assigned_tasks,
        active_tasks=active_tasks,
        completed_tasks=completed_tasks,
        cancelled_tasks=cancelled_tasks,
        availability_status=availability_status,
        account_status=AccountStatus(user_doc.get("account_status", AccountStatus.ACTIVE.value)),
        profile_completion=profile_completion,
        recent_activity=recent_activity,
    )