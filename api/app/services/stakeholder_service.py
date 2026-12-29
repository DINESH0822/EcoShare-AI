"""Stakeholder services for User settings, Donor, NGO, Volunteer, and Notifications."""

import logging
from typing import Any, Dict, List, Optional, Tuple

from bson import ObjectId
from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import BadRequestException, NotFoundException, UnauthorizedException
from app.core.security import hash_password, verify_password
from app.db.collections import COLLECTIONS
from app.models.common import (
    AccountStatus,
    NGOVerificationStatus,
    UserRole,
    VolunteerAvailability,
    normalize_ngo_verification_status,
    utc_now,
)
from app.models.profiles import (
    build_donor_profile_document,
    build_ngo_profile_document,
    build_volunteer_profile_document,
)
from app.schemas.auth import UserPublicResponse
from app.schemas.phase2 import (
    ActivityItem,
    DonorDashboardResponse,
    DonorProfileUpdateRequest,
    NGODashboardResponse,
    NGOProfileUpdateRequest,
    NGOVerificationStatusResponse,
    NotificationItem,
    NotificationListResponse,
    PasswordChangeRequest,
    ProfileCompletionSummary,
    UserUpdateRequest,
    VolunteerDashboardResponse,
    VolunteerProfileUpdateRequest,
)
from app.services.auth_service import load_user_profile, serialize_profile, to_public_user
from app.services.storage_service import storage_service
from app.services.ws_manager import notification_ws_manager

logger = logging.getLogger(__name__)

_ACTION_LABELS = {
    "USER_REGISTERED": "Account registered",
    "USER_LOGGED_IN": "Signed in to platform",
    "USER_PROFILE_UPDATED": "Updated account contact details",
    "PASSWORD_CHANGED": "Updated account password",
    "PROFILE_IMAGE_UPDATED": "Updated profile image",
    "DONOR_PROFILE_UPDATED": "Updated donor profile",
    "NGO_PROFILE_UPDATED": "Updated NGO organization profile",
    "NGO_DOCUMENT_UPLOADED": "Uploaded NGO verification document",
    "NGO_DOCUMENT_REMOVED": "Removed NGO verification document",
    "NGO_LOGO_UPDATED": "Updated NGO organization logo",
    "VOLUNTEER_PROFILE_UPDATED": "Updated volunteer profile",
    "NGO_VERIFICATION_UPDATED": "NGO verification status updated",
    "USER_STATUS_UPDATED": "Account status updated by admin",
    "DONATION_CREATED": "Created food donation listing",
    "DONATION_UPDATED": "Updated food donation listing",
    "DONATION_CANCELLED": "Cancelled food donation listing",
    "FOOD_REQUEST_SUBMITTED": "Submitted NGO food request",
    "FOOD_REQUEST_CANCELLED": "Cancelled NGO food request",
    "FOOD_REQUEST_REJECTED": "Declined NGO food request",
    "ALLOCATION_CREATED": "Approved request & allocated food",
    "VOLUNTEER_TASK_ACCEPTED": "Accepted delivery assignment",
    "VOLUNTEER_ASSIGNED": "Assigned volunteer to delivery",
    "DELIVERY_STATUS_UPDATED": "Updated delivery progress",
    "NGO_RECEIPT_CONFIRMED": "Confirmed food receipt",
    "DISTRIBUTION_RECORDED": "Recorded beneficiary distribution",
}


async def record_audit_event(
    db: AsyncIOMotorDatabase,
    *,
    actor_user_id: ObjectId,
    action: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """Append an immutable audit log record."""
    try:
        await db[COLLECTIONS["AUDIT_LOGS"]].insert_one(
            {
                "actor_user_id": actor_user_id,
                "action": action,
                "metadata": metadata or {},
                "created_at": utc_now(),
            }
        )
    except Exception as exc:
        logger.warning("Failed to write audit log '%s': %s", action, exc)


async def create_notification(
    db: AsyncIOMotorDatabase,
    *,
    recipient_user_id: ObjectId,
    title: str,
    message: str,
    category: str = "SYSTEM",
) -> None:
    """Persist a user notification in MongoDB and push live over WebSocket if connected."""
    now = utc_now()
    res = await db[COLLECTIONS["NOTIFICATIONS"]].insert_one(
        {
            "recipient_user_id": recipient_user_id,
            "title": title,
            "message": message,
            "category": category,
            "is_read": False,
            "created_at": now,
        }
    )
    try:
        await notification_ws_manager.broadcast(
            str(recipient_user_id),
            {
                "type": "notification",
                "notification": {
                    "id": str(res.inserted_id),
                    "title": title,
                    "message": message,
                    "category": category,
                    "is_read": False,
                    "created_at": now.isoformat(),
                },
            },
        )
    except Exception as exc:
        logger.debug("Notification WebSocket broadcast failed: %s", exc)


def _is_filled(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict, set, tuple)):
        return len(value) > 0
    if isinstance(value, (int, float)):
        return value > 0
    return bool(value)


def _compute_completion(checks: List[Tuple[str, Any]]) -> ProfileCompletionSummary:
    total = len(checks)
    completed = sum(1 for _, val in checks if _is_filled(val))
    missing = [label for label, val in checks if not _is_filled(val)]
    pct = round((completed / total) * 100) if total else 100
    return ProfileCompletionSummary(
        percentage=pct,
        completed_fields=completed,
        total_fields=total,
        missing_fields=missing,
    )


async def _fetch_recent_activity(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    limit: int = 8,
) -> List[ActivityItem]:
    query = {
        "$or": [
            {"actor_user_id": user_id},
            {"metadata.target_user_id": str(user_id)},
        ]
    }
    cursor = db[COLLECTIONS["AUDIT_LOGS"]].find(query).sort("created_at", -1).limit(limit)
    items: List[ActivityItem] = []
    async for doc in cursor:
        action = doc.get("action", "EVENT")
        meta = doc.get("metadata") or {}
        desc = _ACTION_LABELS.get(action, action.replace("_", " ").title())
        if action == "NGO_VERIFICATION_UPDATED" and meta.get("new_status"):
            desc = f"NGO verification set to {meta['new_status']}"
        items.append(
            ActivityItem(
                id=str(doc["_id"]),
                action=action,
                description=desc,
                created_at=doc["created_at"],
            )
        )
    return items


async def _fetch_user_and_profile(
    db: AsyncIOMotorDatabase, user_id: ObjectId
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": user_id}, {"password_hash": 0})
    if not user_doc:
        raise NotFoundException("User account not found.")
    profile_doc = await load_user_profile(db, user_doc)
    return user_doc, profile_doc


async def update_current_user(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: UserUpdateRequest,
) -> UserPublicResponse:
    updates: Dict[str, Any] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name
    if payload.phone is not None:
        updates["phone"] = payload.phone
    if not updates:
        raise BadRequestException("Provide at least one field to update.")

    updates["updated_at"] = utc_now()
    await db[COLLECTIONS["USERS"]].update_one({"_id": current_user["_id"]}, {"$set": updates})
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="USER_PROFILE_UPDATED",
        metadata={"fields": list(updates.keys())},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return to_public_user(user_doc, profile_doc)


async def change_user_password(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: PasswordChangeRequest,
) -> Dict[str, str]:
    user_with_hash = await db[COLLECTIONS["USERS"]].find_one({"_id": current_user["_id"]})
    if not user_with_hash or not verify_password(
        payload.current_password, user_with_hash.get("password_hash", "")
    ):
        raise UnauthorizedException("Current password is incorrect.")

    new_hash = hash_password(payload.new_password)
    await db[COLLECTIONS["USERS"]].update_one(
        {"_id": current_user["_id"]},
        {
            "$set": {"password_hash": new_hash, "updated_at": utc_now()},
            "$inc": {"token_version": 1},
        },
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="PASSWORD_CHANGED",
    )
    return {"message": "Password updated successfully."}


async def upload_user_profile_image(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    upload: UploadFile,
) -> UserPublicResponse:
    stored = await storage_service.save_image(upload, folder="avatars")
    old_image = current_user.get("profile_image")
    await db[COLLECTIONS["USERS"]].update_one(
        {"_id": current_user["_id"]},
        {"$set": {"profile_image": stored, "updated_at": utc_now()}},
    )
    if isinstance(old_image, dict):
        await storage_service.delete_by_key_async(old_image.get("storage_key"))

    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="PROFILE_IMAGE_UPDATED",
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return to_public_user(user_doc, profile_doc)


# ---------------------------------------------------------------------------
# Donor Module
# ---------------------------------------------------------------------------


async def get_or_create_donor_profile(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": current_user["_id"]})
    if not profile:
        profile = build_donor_profile_document(user_id=current_user["_id"])
        res = await db[COLLECTIONS["DONOR_PROFILES"]].insert_one(profile)
        profile["_id"] = res.inserted_id
    return profile


async def get_donor_profile_response(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await get_or_create_donor_profile(db, current_user)
    return {
        "user": to_public_user(current_user, profile).model_dump(mode="json"),
        "profile": serialize_profile(profile),
    }


async def update_donor_profile(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: DonorProfileUpdateRequest,
) -> Dict[str, Any]:
    await get_or_create_donor_profile(db, current_user)
    now = utc_now()

    user_updates: Dict[str, Any] = {}
    if payload.full_name is not None:
        user_updates["full_name"] = payload.full_name.strip()
    if payload.phone is not None:
        user_updates["phone"] = payload.phone.strip()
    if user_updates:
        user_updates["updated_at"] = now
        await db[COLLECTIONS["USERS"]].update_one({"_id": current_user["_id"]}, {"$set": user_updates})

    profile_updates = {
        "donor_type": payload.donor_type.value,
        "organization_name": payload.organization_name.strip(),
        "address": payload.address.strip(),
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pin_code": payload.pin_code.strip(),
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "updated_at": now,
    }
    await db[COLLECTIONS["DONOR_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": profile_updates},
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="DONOR_PROFILE_UPDATED",
        metadata={"donor_type": payload.donor_type.value, "city": payload.city.strip()},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def get_donor_dashboard(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> DonorDashboardResponse:
    profile = await get_or_create_donor_profile(db, current_user)
    donor_filter = {"donor_user_id": current_user["_id"]}

    total_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(donor_filter)
    active_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {
            **donor_filter,
            "status": {
                "$in": [
                    "AVAILABLE",
                    "PARTIALLY_ALLOCATED",
                    "ALLOCATED",
                    "PICKUP_SCHEDULED",
                    "PICKED_UP",
                    "IN_TRANSIT",
                ]
            },
        }
    )
    completed_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {**donor_filter, "status": {"$in": ["COMPLETED", "DELIVERED"]}}
    )
    pending_donations = await db[COLLECTIONS["DONATIONS"]].count_documents(
        {**donor_filter, "status": {"$in": ["REQUESTED", "PENDING", "CLAIM_REQUESTED"]}}
    )

    qty_agg = await db[COLLECTIONS["DONATIONS"]].aggregate(
        [
            {"$match": donor_filter},
            {"$group": {"_id": None, "total_kg": {"$sum": {"$ifNull": ["$quantity_kg", 0]}}}},
        ]
    ).to_list(length=1)
    total_food_kg = float(qty_agg[0]["total_kg"]) if qty_agg else 0.0

    completion = _compute_completion(
        [
            ("Full name", current_user.get("full_name")),
            ("Phone number", current_user.get("phone")),
            ("Profile image", current_user.get("profile_image")),
            ("Donor type", profile.get("donor_type")),
            ("Street address", profile.get("address")),
            ("City", profile.get("city")),
            ("State", profile.get("state")),
            ("PIN code", profile.get("pin_code")),
        ]
    )
    recent_activity = await _fetch_recent_activity(db, current_user["_id"])

    return DonorDashboardResponse(
        total_donations=total_donations,
        active_donations=active_donations,
        completed_donations=completed_donations,
        pending_donations=pending_donations,
        total_food_quantity_kg=total_food_kg,
        account_status=AccountStatus(current_user["account_status"]),
        profile_completion=completion,
        recent_activity=recent_activity,
    )


# ---------------------------------------------------------------------------
# NGO Module
# ---------------------------------------------------------------------------


async def get_or_create_ngo_profile(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
    if not profile:
        profile = build_ngo_profile_document(
            user_id=current_user["_id"],
            organization_name=current_user.get("full_name", "Unnamed NGO"),
            official_email=current_user.get("email", ""),
            contact_person=current_user.get("full_name", ""),
            phone_number=current_user.get("phone", ""),
        )
        res = await db[COLLECTIONS["NGO_PROFILES"]].insert_one(profile)
        profile["_id"] = res.inserted_id
    return profile


async def get_ngo_profile_response(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await get_or_create_ngo_profile(db, current_user)
    return {
        "user": to_public_user(current_user, profile).model_dump(mode="json"),
        "profile": serialize_profile(profile),
    }


async def update_ngo_profile(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: NGOProfileUpdateRequest,
) -> Dict[str, Any]:
    await get_or_create_ngo_profile(db, current_user)
    now = utc_now()

    updates = {
        "organization_name": payload.organization_name.strip(),
        "registration_number": (payload.registration_number or "").strip() or None,
        "registration_type": payload.registration_type.strip(),
        "official_email": (payload.official_email or current_user["email"]).strip().lower(),
        "contact_person": payload.contact_person.strip(),
        "phone_number": (payload.phone_number or current_user.get("phone", "")).strip(),
        "address": payload.address.strip(),
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pin_code": payload.pin_code.strip(),
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "description": payload.description.strip(),
        "areas_of_operation": [item.strip() for item in payload.areas_of_operation if item.strip()],
        "beneficiaries_served": payload.beneficiaries_served,
        "food_categories_required": [
            item.strip() for item in payload.food_categories_required if item.strip()
        ],
        "daily_capacity_meals": payload.daily_capacity_meals,
        "operating_hours": payload.operating_hours.strip(),
        "storage_facilities": [item.strip() for item in payload.storage_facilities if item.strip()],
        "updated_at": now,
    }

    # Note: verification_status is NEVER writable from NGO profile updates.
    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": updates},
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="NGO_PROFILE_UPDATED",
        metadata={"organization_name": updates["organization_name"], "city": updates["city"]},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def upload_ngo_document(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    upload: UploadFile,
) -> Dict[str, Any]:
    profile = await get_or_create_ngo_profile(db, current_user)
    existing_docs = profile.get("supporting_documents") or []
    if len(existing_docs) >= 10:
        raise BadRequestException("Maximum of 10 supporting registration documents reached.")

    stored = await storage_service.save_document(upload, folder="ngo_documents")
    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"_id": profile["_id"]},
        {
            "$push": {"supporting_documents": stored},
            "$set": {"updated_at": utc_now()},
        },
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="NGO_DOCUMENT_UPLOADED",
        metadata={"document_id": stored["id"], "content_type": stored["content_type"]},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def delete_ngo_document(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    doc_id: str,
) -> Dict[str, Any]:
    profile = await get_or_create_ngo_profile(db, current_user)
    docs = profile.get("supporting_documents") or []
    target = next((d for d in docs if d.get("id") == doc_id), None)
    if not target:
        raise NotFoundException("Supporting document not found.")

    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"_id": profile["_id"]},
        {
            "$pull": {"supporting_documents": {"id": doc_id}},
            "$set": {"updated_at": utc_now()},
        },
    )
    await storage_service.delete_by_key_async(target.get("storage_key"))
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="NGO_DOCUMENT_REMOVED",
        metadata={"document_id": doc_id},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def upload_ngo_logo(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    upload: UploadFile,
) -> Dict[str, Any]:
    profile = await get_or_create_ngo_profile(db, current_user)
    stored = await storage_service.save_image(upload, folder="ngo_logos")
    old_logo = profile.get("logo")
    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"_id": profile["_id"]},
        {"$set": {"logo": stored, "updated_at": utc_now()}},
    )
    if isinstance(old_logo, dict):
        await storage_service.delete_by_key_async(old_logo.get("storage_key"))

    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="NGO_LOGO_UPDATED",
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def get_ngo_verification_status(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> NGOVerificationStatusResponse:
    profile = await get_or_create_ngo_profile(db, current_user)
    serialized = serialize_profile(profile) or {}
    return NGOVerificationStatusResponse(
        ngo_id=str(profile["_id"]),
        organization_name=profile.get("organization_name", ""),
        verification_status=NGOVerificationStatus(
            normalize_ngo_verification_status(profile.get("verification_status"))
        ),
        account_status=AccountStatus(current_user["account_status"]),
        rejection_reason=profile.get("rejection_reason"),
        verified_at=profile.get("verified_at"),
        verification_history=serialized.get("verification_history", []),
    )


async def get_ngo_dashboard(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> NGODashboardResponse:
    profile = await get_or_create_ngo_profile(db, current_user)
    ngo_id = profile["_id"]

    total_received = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
        {"ngo_profile_id": ngo_id, "status": {"$in": ["DELIVERED", "RECEIVED", "DISTRIBUTED", "COMPLETED"]}}
    )
    active_requests = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
        {"ngo_profile_id": ngo_id, "status": {"$in": ["PENDING", "APPROVED"]}}
    )
    completed_distributions = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].count_documents(
        {"ngo_profile_id": ngo_id}
    )

    food_agg = await db[COLLECTIONS["ALLOCATIONS"]].aggregate(
        [
            {"$match": {"ngo_profile_id": ngo_id, "status": {"$in": ["DELIVERED", "RECEIVED", "DISTRIBUTED", "COMPLETED"]}}},
            {"$group": {"_id": None, "total_kg": {"$sum": {"$ifNull": ["$quantity_kg", 0]}}}},
        ]
    ).to_list(length=1)
    total_food_kg = float(food_agg[0]["total_kg"]) if food_agg else 0.0

    completion = _compute_completion(
        [
            ("Organization name", profile.get("organization_name")),
            ("Registration number", profile.get("registration_number")),
            ("Registration type", profile.get("registration_type")),
            ("Official email", profile.get("official_email")),
            ("Contact person", profile.get("contact_person")),
            ("Phone number", profile.get("phone_number")),
            ("Street address", profile.get("address")),
            ("City", profile.get("city")),
            ("State", profile.get("state")),
            ("PIN code", profile.get("pin_code")),
            ("Description", profile.get("description")),
            ("Areas of operation", profile.get("areas_of_operation")),
            ("Daily capacity (meals)", profile.get("daily_capacity_meals")),
            ("Food categories required", profile.get("food_categories_required")),
            ("Operating hours", profile.get("operating_hours")),
            ("Storage facilities", profile.get("storage_facilities")),
            ("Supporting documents", profile.get("supporting_documents")),
        ]
    )
    recent_activity = await _fetch_recent_activity(db, current_user["_id"])

    return NGODashboardResponse(
        verification_status=NGOVerificationStatus(
            normalize_ngo_verification_status(profile.get("verification_status"))
        ),
        account_status=AccountStatus(current_user["account_status"]),
        rejection_reason=profile.get("rejection_reason"),
        total_donations_received=total_received,
        active_requests=active_requests,
        completed_distributions=completed_distributions,
        total_food_received_kg=total_food_kg,
        beneficiary_count=int(profile.get("beneficiaries_served") or 0),
        profile_completion=completion,
        recent_activity=recent_activity,
    )


# ---------------------------------------------------------------------------
# Volunteer Module
# ---------------------------------------------------------------------------


async def get_or_create_volunteer_profile(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": current_user["_id"]})
    if not profile:
        profile = build_volunteer_profile_document(user_id=current_user["_id"])
        res = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].insert_one(profile)
        profile["_id"] = res.inserted_id
    return profile


async def get_volunteer_profile_response(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    profile = await get_or_create_volunteer_profile(db, current_user)
    return {
        "user": to_public_user(current_user, profile).model_dump(mode="json"),
        "profile": serialize_profile(profile),
    }


async def update_volunteer_profile(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: VolunteerProfileUpdateRequest,
) -> Dict[str, Any]:
    await get_or_create_volunteer_profile(db, current_user)
    now = utc_now()

    user_updates: Dict[str, Any] = {}
    if payload.full_name is not None:
        user_updates["full_name"] = payload.full_name.strip()
    if payload.phone is not None:
        user_updates["phone"] = payload.phone.strip()
    if user_updates:
        user_updates["updated_at"] = now
        await db[COLLECTIONS["USERS"]].update_one({"_id": current_user["_id"]}, {"$set": user_updates})

    profile_updates = {
        "address": payload.address.strip(),
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pin_code": payload.pin_code.strip(),
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "areas_of_service": [item.strip() for item in payload.areas_of_service if item.strip()],
        "availability_status": payload.availability_status.value,
        "preferred_service_timings": payload.preferred_service_timings.strip(),
        "transportation_type": payload.transportation_type.value,
        "vehicle_type": payload.transportation_type.value,
        "vehicle_available": payload.vehicle_available,
        "carrying_capacity_kg": payload.carrying_capacity_kg,
        "emergency_contact": payload.emergency_contact.strip(),
        "service_radius_km": payload.service_radius_km,
        "updated_at": now,
    }
    await db[COLLECTIONS["VOLUNTEER_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": profile_updates},
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="VOLUNTEER_PROFILE_UPDATED",
        metadata={
            "availability_status": payload.availability_status.value,
            "city": payload.city.strip(),
        },
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def set_volunteer_availability(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    availability: VolunteerAvailability,
) -> Dict[str, Any]:
    """Update only a volunteer's availability status without touching other profile fields."""
    await get_or_create_volunteer_profile(db, current_user)
    now = utc_now()
    await db[COLLECTIONS["VOLUNTEER_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": {"availability_status": availability.value, "updated_at": now}},
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="VOLUNTEER_PROFILE_UPDATED",
        metadata={"availability_status": availability.value},
    )
    user_doc, profile_doc = await _fetch_user_and_profile(db, current_user["_id"])
    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
    }


async def get_volunteer_dashboard(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> VolunteerDashboardResponse:
    profile = await get_or_create_volunteer_profile(db, current_user)
    vol_filter = {"volunteer_user_id": current_user["_id"]}

    total_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(vol_filter)
    active_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {
            **vol_filter,
            "status": {
                "$in": ["ASSIGNED", "ACCEPTED", "PICKUP_IN_PROGRESS", "PICKED_UP", "IN_TRANSIT"]
            },
        }
    )
    completed_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {**vol_filter, "status": {"$in": ["DELIVERED", "RECEIVED", "DISTRIBUTED", "COMPLETED"]}}
    )
    cancelled_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
        {**vol_filter, "status": {"$in": ["CANCELLED", "FAILED"]}}
    )

    completion = _compute_completion(
        [
            ("Full name", current_user.get("full_name")),
            ("Phone number", current_user.get("phone")),
            ("Profile image", current_user.get("profile_image")),
            ("Street address", profile.get("address")),
            ("City", profile.get("city")),
            ("State", profile.get("state")),
            ("PIN code", profile.get("pin_code")),
            ("Areas of service", profile.get("areas_of_service")),
            ("Preferred timings", profile.get("preferred_service_timings")),
            ("Transportation type", profile.get("transportation_type")),
        ]
    )
    recent_activity = await _fetch_recent_activity(db, current_user["_id"])

    return VolunteerDashboardResponse(
        total_assigned_tasks=total_tasks,
        active_tasks=active_tasks,
        completed_tasks=completed_tasks,
        cancelled_tasks=cancelled_tasks,
        availability_status=VolunteerAvailability(
            profile.get("availability_status", VolunteerAvailability.AVAILABLE.value)
        ),
        account_status=AccountStatus(current_user["account_status"]),
        profile_completion=completion,
        recent_activity=recent_activity,
    )


# ---------------------------------------------------------------------------
# Notifications Foundation
# ---------------------------------------------------------------------------


async def list_user_notifications(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], limit: int = 20
) -> NotificationListResponse:
    filt = {"recipient_user_id": current_user["_id"]}
    unread_count = await db[COLLECTIONS["NOTIFICATIONS"]].count_documents({**filt, "is_read": False})
    cursor = db[COLLECTIONS["NOTIFICATIONS"]].find(filt).sort("created_at", -1).limit(limit)
    items: List[NotificationItem] = []
    async for doc in cursor:
        items.append(
            NotificationItem(
                id=str(doc["_id"]),
                title=doc["title"],
                message=doc["message"],
                category=doc.get("category", "SYSTEM"),
                is_read=bool(doc.get("is_read", False)),
                created_at=doc["created_at"],
            )
        )
    return NotificationListResponse(unread_count=unread_count, items=items)


async def mark_notification_read(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], notification_id: str
) -> NotificationItem:
    if not ObjectId.is_valid(notification_id):
        raise BadRequestException("Invalid notification ID.")
    doc = await db[COLLECTIONS["NOTIFICATIONS"]].find_one_and_update(
        {"_id": ObjectId(notification_id), "recipient_user_id": current_user["_id"]},
        {"$set": {"is_read": True}},
        return_document=True,
    )
    if not doc:
        raise NotFoundException("Notification not found.")
    return NotificationItem(
        id=str(doc["_id"]),
        title=doc["title"],
        message=doc["message"],
        category=doc.get("category", "SYSTEM"),
        is_read=True,
        created_at=doc["created_at"],
    )
