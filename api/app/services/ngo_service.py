"""NGO profile, verification, and dashboard business logic services."""

import logging
from datetime import datetime
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import (
    BadRequestException,
    ForbiddenException,
    NotFoundException,
)
from app.db.collections import COLLECTIONS
from app.models.common import (
    AccountStatus,
    NGOVerificationStatus,
    normalize_ngo_verification_status,
    utc_now,
)
from app.schemas.phase2 import (
    ActivityItem,
    AdminNGOVerificationActionRequest,
    NGODashboardResponse,
    NGOProfileUpdateRequest,
    NGOVerificationStatusResponse,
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


def _compute_ngo_profile_completion(profile: Optional[Dict[str, Any]]) -> ProfileCompletionSummary:
    """Calculate NGO profile completion percentage based on filled fields."""
    if not profile:
        return ProfileCompletionSummary(
            percentage=0,
            completed_fields=0,
            total_fields=13,
            missing_fields=[
                "organization_name",
                "registration_number",
                "registration_type",
                "official_email",
                "contact_person",
                "phone_number",
                "address",
                "city",
                "state",
                "pin_code",
                "description",
                "areas_of_operation",
                "food_categories_required",
            ],
        )

    fields = [
        ("organization_name", bool(profile.get("organization_name"))),
        ("registration_number", bool(profile.get("registration_number"))),
        ("registration_type", bool(profile.get("registration_type"))),
        ("official_email", bool(profile.get("official_email"))),
        ("contact_person", bool(profile.get("contact_person"))),
        ("phone_number", bool(profile.get("phone_number"))),
        ("address", bool(profile.get("address"))),
        ("city", bool(profile.get("city"))),
        ("state", bool(profile.get("state"))),
        ("pin_code", bool(profile.get("pin_code"))),
        ("description", bool(profile.get("description"))),
        ("areas_of_operation", bool(profile.get("areas_of_operation"))),
        ("food_categories_required", bool(profile.get("food_categories_required"))),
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


async def get_ngo_profile_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId
) -> Dict[str, Any]:
    """Fetch the NGO profile document linked to a user, or raise 404."""
    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("NGO profile not found.")
    return _serialize_object_id(profile)


async def update_ngo_profile_service(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    payload: NGOProfileUpdateRequest,
) -> Dict[str, Any]:
    """Update an existing NGO profile with validated fields."""
    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("NGO profile not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return _serialize_object_id(profile)

    update_data["updated_at"] = utc_now()

    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"user_id": user_id},
        {"$set": update_data},
    )

    updated = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
    return _serialize_object_id(updated)


async def get_ngo_verification_status_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId, user_doc: Dict[str, Any]
) -> NGOVerificationStatusResponse:
    """Return the NGO's verification status, history, and rejection reason."""
    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
    if not profile:
        raise NotFoundException("NGO profile not found.")

    status_val = normalize_ngo_verification_status(profile.get("verification_status"))

    return NGOVerificationStatusResponse(
        ngo_id=str(profile.get("_id", "")),
        organization_name=profile.get("organization_name", ""),
        verification_status=NGOVerificationStatus(status_val),
        account_status=AccountStatus(user_doc.get("account_status", AccountStatus.ACTIVE.value)),
        rejection_reason=profile.get("rejection_reason"),
        verified_at=profile.get("verified_at"),
        verification_history=profile.get("verification_history", []),
    )


async def get_ngo_dashboard_service(
    db: AsyncIOMotorDatabase, user_id: ObjectId, user_doc: Dict[str, Any]
) -> NGODashboardResponse:
    """Compute NGO dashboard statistics from real MongoDB data."""
    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
    profile_completion = _compute_ngo_profile_completion(profile)

    status_val = normalize_ngo_verification_status(profile.get("verification_status")) if profile else NGOVerificationStatus.PENDING.value

    # Query real donation request counts
    ngo_filter = {"ngo_profile_id": str(profile.get("_id", ""))} if profile else {}
    total_donations_received = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(ngo_filter) if profile else 0
    active_requests = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
        {**ngo_filter, "status": "PENDING"}
    ) if profile else 0
    completed_distributions = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].count_documents(
        {"ngo_profile_id": str(profile.get("_id", ""))}
    ) if profile else 0

    # Aggregate total food received
    total_food_received_kg = 0.0
    if profile:
        pipeline = [
            {"$match": ngo_filter},
            {"$group": {"_id": None, "total_qty": {"$sum": "$quantity_kg"}}},
        ]
        qty_result = await db[COLLECTIONS["DONATION_REQUESTS"]].aggregate(pipeline).to_list(length=1)
        total_food_received_kg = float(qty_result[0]["total_qty"]) if qty_result else 0.0

    beneficiary_count = await db[COLLECTIONS["BENEFICIARIES"]].count_documents(
        {"ngo_profile_id": str(profile.get("_id", "")), "is_active": True}
    ) if profile else 0

    # Build recent activity
    recent_activity: List[ActivityItem] = []
    if profile:
        recent_requests = (
            await db[COLLECTIONS["DONATION_REQUESTS"]]
            .find(ngo_filter)
            .sort("created_at", -1)
            .limit(5)
            .to_list(length=5)
        )
        for req in recent_requests:
            recent_activity.append(
                ActivityItem(
                    id=str(req.get("_id", "")),
                    action="Donation request",
                    description=f"Request for {req.get('food_category', 'food')} - status: {req.get('status', 'unknown')}",
                    created_at=req.get("created_at", utc_now()),
                )
            )

    return NGODashboardResponse(
        verification_status=NGOVerificationStatus(status_val),
        account_status=AccountStatus(user_doc.get("account_status", AccountStatus.ACTIVE.value)),
        rejection_reason=profile.get("rejection_reason") if profile else None,
        total_donations_received=total_donations_received,
        active_requests=active_requests,
        completed_distributions=completed_distributions,
        total_food_received_kg=total_food_received_kg,
        beneficiary_count=beneficiary_count,
        profile_completion=profile_completion,
        recent_activity=recent_activity,
    )


async def admin_ngo_verification_action_service(
    db: AsyncIOMotorDatabase,
    ngo_id: str,
    actor_user_id: ObjectId,
    actor_user_doc: Dict[str, Any],
    payload: AdminNGOVerificationActionRequest,
) -> Dict[str, Any]:
    """Admin action to approve, reject, or suspend an NGO with audit logging."""
    # Verify actor is ADMIN
    if actor_user_doc.get("role") != "ADMIN":
        raise ForbiddenException("Only administrators can modify NGO verification status.")

    # Fetch the NGO profile
    try:
        ngo_oid = ObjectId(ngo_id)
    except Exception:
        raise BadRequestException("Invalid NGO ID format.")

    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": ngo_oid})
    if not profile:
        raise NotFoundException("NGO profile not found.")

    user_id = profile.get("user_id")
    if not user_id:
        raise NotFoundException("NGO profile has no linked user account.")

    # Fetch the linked user document
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": user_id})
    if not user_doc:
        raise NotFoundException("Linked user account not found.")

    # Protect the last active administrator from suspension
    if payload.action == "SUSPEND" and user_doc.get("role") == "ADMIN":
        admin_count = await db[COLLECTIONS["USERS"]].count_documents(
            {"role": "ADMIN", "account_status": "ACTIVE"}
        )
        if admin_count <= 1:
            raise BadRequestException("Cannot suspend the last active administrator.")

    now = utc_now()
    previous_status = normalize_ngo_verification_status(profile.get("verification_status"))

    # Determine new status and account status
    new_verification_status = previous_status
    new_account_status = user_doc.get("account_status", AccountStatus.ACTIVE.value)
    reason = payload.reason or ""
    history_reason = reason

    if payload.action == "APPROVE":
        new_verification_status = NGOVerificationStatus.APPROVED.value
        new_account_status = AccountStatus.ACTIVE.value
        history_reason = reason or "NGO application approved by administrator."
    elif payload.action == "REJECT":
        if not payload.reason or not payload.reason.strip():
            raise BadRequestException("A rejection reason is mandatory when rejecting an NGO application.")
        new_verification_status = NGOVerificationStatus.REJECTED.value
        new_account_status = AccountStatus.SUSPENDED.value
        history_reason = payload.reason.strip()
    elif payload.action == "SUSPEND":
        new_verification_status = NGOVerificationStatus.SUSPENDED.value
        new_account_status = AccountStatus.SUSPENDED.value
        history_reason = reason or "NGO account suspended by administrator."

    # Use a session for atomic update of both NGO profile and user account
    async with await db.client.start_session() as session:
        async with session.start_transaction():
            # Update NGO profile
            await db[COLLECTIONS["NGO_PROFILES"]].find_one_and_update(
                {"_id": ngo_oid},
                {
                    "$set": {
                        "verification_status": new_verification_status,
                        "verified_by": actor_user_id if payload.action == "APPROVE" else profile.get("verified_by"),
                        "verified_at": now if payload.action == "APPROVE" else profile.get("verified_at"),
                        "rejection_reason": payload.reason.strip() if payload.action == "REJECT" else profile.get("rejection_reason"),
                        "updated_at": now,
                    },
                    "$push": {
                        "verification_history": {
                            "status": new_verification_status,
                            "reason": history_reason,
                            "changed_by": actor_user_id,
                            "changed_by_name": actor_user_doc.get("full_name", "Administrator"),
                            "changed_at": now,
                        }
                    },
                    "$inc": {"version": 1},
                },
                return_document=ReturnDocument.AFTER,
                session=session,
            )

            # Update linked user account status
            await db[COLLECTIONS["USERS"]].find_one_and_update(
                {"_id": user_id},
                {
                    "$set": {
                        "account_status": new_account_status,
                        "is_verified": payload.action == "APPROVE",
                        "updated_at": now,
                    }
                },
                session=session,
            )

            # Record audit log
            await db[COLLECTIONS["AUDIT_LOGS"]].insert_one(
                {
                    "actor_user_id": actor_user_id,
                    "action": f"NGO_{payload.action}",
                    "metadata": {
                        "ngo_id": ngo_id,
                        "ngo_name": profile.get("organization_name", ""),
                        "previous_status": previous_status,
                        "new_status": new_verification_status,
                        "reason": history_reason,
                    },
                    "created_at": now,
                },
                session=session,
            )

    updated_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": ngo_oid})
    return _serialize_object_id(updated_profile)


async def get_all_ngos_service(
    db: AsyncIOMotorDatabase,
    page: int,
    limit: int,
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """Fetch paginated list of all NGO profiles with optional search and status filter."""
    skip = (page - 1) * limit
    match_stage: Dict[str, Any] = {}

    if search:
        match_stage["$or"] = [
            {"organization_name": {"$regex": search, "$options": "i"}},
            {"contact_person": {"$regex": search, "$options": "i"}},
            {"registration_number": {"$regex": search, "$options": "i"}},
            {"city": {"$regex": search, "$options": "i"}},
        ]

    if status_filter:
        match_stage["verification_status"] = status_filter

    pipeline = [
        {"$match": match_stage},
        {"$sort": {"created_at": -1}},
        {"$skip": skip},
        {"$limit": limit},
    ]

    items = await db[COLLECTIONS["NGO_PROFILES"]].aggregate(pipeline).to_list(length=limit)
    total = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(match_stage)

    return {
        "items": [_serialize_object_id(item) for item in items],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": (total + limit - 1) // limit if total > 0 else 0,
    }


async def get_pending_ngos_service(
    db: AsyncIOMotorDatabase,
    page: int,
    limit: int,
) -> Dict[str, Any]:
    """Fetch paginated list of NGOs with PENDING verification status."""
    skip = (page - 1) * limit
    match_stage = {"verification_status": "PENDING"}

    pipeline = [
        {"$match": match_stage},
        {"$sort": {"created_at": 1}},
        {"$skip": skip},
        {"$limit": limit},
    ]

    items = await db[COLLECTIONS["NGO_PROFILES"]].aggregate(pipeline).to_list(length=limit)
    total = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(match_stage)

    return {
        "items": [_serialize_object_id(item) for item in items],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": (total + limit - 1) // limit if total > 0 else 0,
    }


async def get_ngo_by_id_service(
    db: AsyncIOMotorDatabase, ngo_id: str
) -> Dict[str, Any]:
    """Fetch a single NGO profile by its ID for admin review."""
    try:
        ngo_oid = ObjectId(ngo_id)
    except Exception:
        raise BadRequestException("Invalid NGO ID format.")

    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": ngo_oid})
    if not profile:
        raise NotFoundException("NGO profile not found.")

    # Also fetch the linked user for account status
    user_doc = await db[COLLECTIONS["USERS"]].find_one(
        {"_id": profile.get("user_id")}, {"password_hash": 0}
    )

    result = _serialize_object_id(profile)
    result["user"] = _serialize_object_id(user_doc) if user_doc else None
    return result