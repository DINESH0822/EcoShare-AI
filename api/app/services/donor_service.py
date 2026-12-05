"""Donor profile and dashboard business logic services."""

import logging
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import (
    BadRequestException,
    ForbiddenException,
    NotFoundException,
)
from app.db.collections import COLLECTIONS
from app.models.common import AccountStatus, DonorType, utc_now
from app.schemas.phase2 import (
    ActivityItem,
    DonorDashboardResponse,
    DonorProfileUpdateRequest,
    ProfileCompletionSummary,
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


def _compute_donor_profile_completion(profile: Optional[Dict[str, Any]]) -> ProfileCompletionSummary:
    """Calculate donor profile completion percentage based on filled fields."""
    if not profile:
        return ProfileCompletionSummary(
            percentage=0,
            completed_fields=0,
            total_fields=8,
            missing_fields=[
                "donor_type",
                "organization_name",
                "address",
                "city",
                "state",
                "pin_code",
                "phone",
                "profile_image",
            ],
        )

    fields = [
        ("donor_type", bool(profile.get("donor_type"))),
        ("organization_name", bool(profile.get("organization_name"))),
        ("address", bool(profile.get("address"))),
        ("city", bool(profile.get("city"))),
        ("state", bool(profile.get("state"))),
        ("pin_code", bool(profile.get("pin_code"))),
        ("phone", bool(profile.get("phone"))),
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


async def get_donor_profile_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId
) -> Dict[str, Any]:
    """Fetch the donor profile document linked to a user, or raise 404."""
    profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("Donor profile not found.")
    return _serialize_object_id(profile)


async def update_donor_profile_service(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    payload: DonorProfileUpdateRequest,
) -> Dict[str, Any]:
    """Update an existing donor profile with validated fields."""
    profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("Donor profile not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return _serialize_object_id(profile)

    # Validate donor_type if provided
    if "donor_type" in update_data and update_data["donor_type"]:
        try:
            DonorType(update_data["donor_type"])
        except ValueError:
            raise BadRequestException(f"Invalid donor type: {update_data['donor_type']}")

    update_data["updated_at"] = utc_now()

    await db[COLLECTIONS["DONOR_PROFILES"]].update_one(
        {"user_id": user_id},
        {"$set": update_data},
    )

    updated = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": user_id})
    return _serialize_object_id(updated)


async def get_donor_dashboard_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId, user_doc: Dict[str, Any]
) -> DonorDashboardResponse:
    """Compute donor dashboard statistics from real MongoDB data."""
    profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": user_id})
    profile_completion = _compute_donor_profile_completion(profile)

    # Query real donation counts from the donations collection
    donor_filter = {"donor_user_id": user_id}
    total_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(donor_filter)
    active_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {**donor_filter, "status": "ACTIVE"}
    )
    completed_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {**donor_filter, "status": "COMPLETED"}
    )
    pending_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {**donor_filter, "status": "PENDING"}
    )

    # Aggregate total food quantity donated
    pipeline = [
        {"$match": donor_filter},
        {"$group": {"_id": None, "total_qty": {"$sum": "$quantity_kg"}}},
    ]
    qty_result = await db[COLLECTIONS["DONATIONS"]].aggregate(pipeline).to_list(length=1)
    total_food_quantity_kg = float(qty_result[0]["total_qty"]) if qty_result else 0.0

    # Build recent activity from donations
    recent_donations = (
        await db[COLLECTIONS["DONATIONS"]]
        .find(donor_filter)
        .sort("created_at", -1)
        .limit(10)
        .to_list(length=10)
    )
    recent_activity: List[ActivityItem] = []
    for donation in recent_donations:
        recent_activity.append(
            ActivityItem(
                id=str(donation.get("_id", "")),
                action="Donation listed",
                description=f"{donation.get('food_category', 'Food item')} - {donation.get('quantity_kg', 0)} kg",
                created_at=donation.get("created_at", utc_now()),
            )
        )

    return DonorDashboardResponse(
        total_donations=total_donations,
        active_donations=active_donations,
        completed_donations=completed_donations,
        pending_donations=pending_donations,
        total_food_quantity_kg=total_food_quantity_kg,
        account_status=AccountStatus(user_doc.get("account_status", AccountStatus.ACTIVE.value)),
        profile_completion=profile_completion,
        recent_activity=recent_activity,
    )


async def update_user_contact_service(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    full_name: Optional[str] = None,
    phone: Optional[str] = None,
) -> Dict[str, Any]:
    """Update core user contact fields (full_name, phone)."""
    update_data: Dict[str, Any] = {}
    if full_name is not None:
        update_data["full_name"] = full_name.strip()
    if phone is not None:
        update_data["phone"] = phone.strip()
    if not update_data:
        raise BadRequestException("No contact fields provided for update.")

    update_data["updated_at"] = utc_now()

    result = await db[COLLECTIONS["USERS"]].update_one(
        {"_id": user_id},
        {"$set": update_data},
    )
    if result.matched_count == 0:
        raise NotFoundException("User not found.")

    updated = await db[COLLECTIONS["USERS"]].find_one({"_id": user_id}, {"password_hash": 0})
    return _serialize_object_id(updated) if updated else {}