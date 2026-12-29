"""Food donation management services for Donors and Approved NGOs."""

import math
import re
from typing import Any, Dict, List, Optional

from bson import ObjectId
from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import BadRequestException, ForbiddenException, NotFoundException
from app.db.collections import COLLECTIONS
from app.models.common import NGOVerificationStatus, UserRole, utc_now
from app.models.redistribution import (
    DonationStatus,
    build_donation_document,
    estimate_quantity_kg,
)
from app.schemas.redistribution import (
    DonationCreateRequest,
    DonationUpdateRequest,
    PaginatedItemsResponse,
)
from app.services.auth_service import serialize_profile
from app.services.matching_service import _ensure_utc, compute_expiry_urgency, score_ngo_match
from app.services.stakeholder_service import get_or_create_donor_profile, record_audit_event
from app.services.storage_service import storage_service

_EDITABLE_DONATION_STATUSES = {
    DonationStatus.AVAILABLE.value,
    DonationStatus.REQUESTED.value,
}
_CANCELLABLE_DONATION_STATUSES = {
    DonationStatus.AVAILABLE.value,
    DonationStatus.REQUESTED.value,
    DonationStatus.PARTIALLY_ALLOCATED.value,
}


def _validate_oid(raw_id: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise BadRequestException(f"Invalid {label}.")
    return ObjectId(raw_id)


def serialize_donation(doc: Dict[str, Any]) -> Dict[str, Any]:
    out = serialize_profile(doc) or {}
    if doc.get("expires_at"):
        out["expiry_priority"] = compute_expiry_urgency(doc["expires_at"])
    return out


async def refresh_expired_donations(db: AsyncIOMotorDatabase) -> None:
    """Mark any open donations past `expires_at` as EXPIRED."""
    now = utc_now()
    await db[COLLECTIONS["DONATIONS"]].update_many(
        {
            "status": {"$in": [DonationStatus.AVAILABLE.value, DonationStatus.REQUESTED.value]},
            "expires_at": {"$lte": now},
        },
        {"$set": {"status": DonationStatus.EXPIRED.value, "updated_at": now}},
    )


async def create_donation(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    payload: DonationCreateRequest,
) -> Dict[str, Any]:
    donor_profile = await get_or_create_donor_profile(db, current_user)
    doc = build_donation_document(
        donor_user_id=current_user["_id"],
        donor_profile_id=donor_profile["_id"],
        food_name=payload.food_name,
        description=payload.description,
        food_category=payload.food_category,
        quantity=payload.quantity,
        unit=payload.unit,
        available_from=payload.available_from,
        expires_at=payload.expires_at,
        dietary_type=payload.dietary_type,
        storage_requirement=payload.storage_requirement,
        pickup_address=payload.pickup_address,
        pickup_city=payload.pickup_city,
        pickup_instructions=payload.pickup_instructions,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    res = await db[COLLECTIONS["DONATIONS"]].insert_one(doc)
    doc["_id"] = res.inserted_id

    await db[COLLECTIONS["DONOR_PROFILES"]].update_one(
        {"_id": donor_profile["_id"]},
        {"$inc": {"total_donations_count": 1}, "$set": {"updated_at": utc_now()}},
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="DONATION_CREATED",
        metadata={"donation_id": str(res.inserted_id), "food_name": doc["food_name"]},
    )
    return serialize_donation(doc)


async def upload_donation_image(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
    upload: UploadFile,
) -> Dict[str, Any]:
    oid = _validate_oid(donation_id, "donation ID")
    doc = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not doc:
        raise NotFoundException("Donation not found.")
    if doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only upload images to your own donations.")

    existing_images = doc.get("food_images") or []
    if len(existing_images) >= 5:
        raise BadRequestException("Maximum of 5 images per donation reached.")

    stored = await storage_service.save_image(upload, folder="donation_images")
    updated = await db[COLLECTIONS["DONATIONS"]].find_one_and_update(
        {"_id": oid},
        {"$push": {"food_images": stored}, "$set": {"updated_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    return serialize_donation(updated)


async def list_donor_donations(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    page: int = 1,
    limit: int = 12,
    status_filter: Optional[str] = None,
) -> PaginatedItemsResponse:
    await refresh_expired_donations(db)
    query: Dict[str, Any] = {"donor_user_id": current_user["_id"]}
    if status_filter:
        query["status"] = status_filter

    total = await db[COLLECTIONS["DONATIONS"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["DONATIONS"]]
        .find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    items = [serialize_donation(doc) async for doc in cursor]
    return PaginatedItemsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)),
    )


async def get_donation_detail(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
) -> Dict[str, Any]:
    await refresh_expired_donations(db)
    oid = _validate_oid(donation_id, "donation ID")
    doc = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not doc:
        raise NotFoundException("Donation not found.")

    role = current_user.get("role")
    is_owner = doc["donor_user_id"] == current_user["_id"]
    if role == UserRole.DONOR.value:
        if not is_owner:
            raise ForbiddenException("You do not have permission to view this donation.")
    elif role == UserRole.VOLUNTEER.value:
        assigned = await db[COLLECTIONS["ALLOCATIONS"]].find_one(
            {"donation_id": oid, "volunteer_user_id": current_user["_id"]},
            {"_id": 1},
        ) or await db[COLLECTIONS["VOLUNTEER_TASKS"]].find_one(
            {"donation_id": oid, "volunteer_user_id": current_user["_id"]},
            {"_id": 1},
        )
        if not assigned:
            raise ForbiddenException(
                "Volunteers can only view donations for their assigned deliveries."
            )
    elif role == UserRole.NGO.value:
        is_open_listing = (
            doc.get("status")
            not in {
                DonationStatus.CANCELLED.value,
                DonationStatus.EXPIRED.value,
                DonationStatus.COMPLETED.value,
            }
            and float(doc.get("remaining_quantity") or 0) > 0
            and _ensure_utc(doc["expires_at"]) > utc_now()
        )
        if not is_open_listing:
            has_rel = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one(
                {"donation_id": oid, "ngo_user_id": current_user["_id"]},
                {"_id": 1},
            ) or await db[COLLECTIONS["ALLOCATIONS"]].find_one(
                {"donation_id": oid, "ngo_user_id": current_user["_id"]},
                {"_id": 1},
            )
            if not has_rel:
                raise ForbiddenException("You do not have permission to view this donation.")
    elif role != UserRole.ADMIN.value:
        raise ForbiddenException("You do not have permission to view this donation.")

    donor_user = await db[COLLECTIONS["USERS"]].find_one(
        {"_id": doc["donor_user_id"]}, {"full_name": 1, "phone": 1}
    )
    donor_profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one(
        {"_id": doc["donor_profile_id"]}, {"organization_name": 1, "donor_type": 1, "city": 1}
    )

    result = serialize_donation(doc)
    result["donor"] = {
        "full_name": donor_user.get("full_name") if donor_user else "",
        "organization_name": donor_profile.get("organization_name") if donor_profile else "",
        "donor_type": donor_profile.get("donor_type") if donor_profile else "",
    }

    # Include rule-based NGO recommendations for donor owners
    if is_owner and doc["remaining_quantity"] > 0 and doc["status"] not in {
        DonationStatus.CANCELLED.value,
        DonationStatus.EXPIRED.value,
        DonationStatus.COMPLETED.value,
    }:
        recs = await _compute_recommended_ngos(db, doc, limit=5)
        result["recommended_ngos"] = recs

    return result


async def _compute_recommended_ngos(
    db: AsyncIOMotorDatabase,
    donation_doc: Dict[str, Any],
    *,
    limit: int = 10,
) -> List[Dict[str, Any]]:
    ngo_cursor = db[COLLECTIONS["NGO_PROFILES"]].find(
        {"verification_status": NGOVerificationStatus.APPROVED.value}
    ).limit(30)
    recs: List[Dict[str, Any]] = []
    async for ngo in ngo_cursor:
        match_info = score_ngo_match(donation=donation_doc, ngo_profile=ngo)
        recs.append(
            {
                "ngo_id": str(ngo["_id"]),
                "ngo_user_id": str(ngo.get("user_id")) if ngo.get("user_id") else None,
                "organization_name": ngo.get("organization_name", ""),
                "city": ngo.get("city", ""),
                "latitude": ngo.get("latitude"),
                "longitude": ngo.get("longitude"),
                "daily_capacity_meals": ngo.get("daily_capacity_meals", 0),
                "storage_facilities": ngo.get("storage_facilities") or [],
                "food_categories_required": ngo.get("food_categories_required") or [],
                **match_info,
            }
        )
    recs.sort(key=lambda item: item["score"], reverse=True)
    return recs[:limit]


async def get_recommended_ngos_for_donation(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
    *,
    limit: int = 10,
) -> Dict[str, Any]:
    """Return rule-based verified NGO recommendations for a specific donation."""
    await refresh_expired_donations(db)
    oid = _validate_oid(donation_id, "donation ID")
    doc = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not doc:
        raise NotFoundException("Donation not found.")

    role = current_user.get("role")
    if role == UserRole.DONOR.value and doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only view recommendations for your own donations.")

    recommendations = await _compute_recommended_ngos(db, doc, limit=limit)
    return {
        "donation_id": str(doc["_id"]),
        "food_name": doc.get("food_name", ""),
        "engine": "rule_based_v1",
        "is_ml_model": False,
        "recommendations": recommendations,
    }


async def update_donation(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
    payload: DonationUpdateRequest,
) -> Dict[str, Any]:
    await refresh_expired_donations(db)
    oid = _validate_oid(donation_id, "donation ID")
    doc = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not doc:
        raise NotFoundException("Donation not found.")
    if doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only edit your own donations.")
    if doc["status"] not in _EDITABLE_DONATION_STATUSES:
        raise BadRequestException(
            f"Donation in status '{doc['status']}' can no longer be edited."
        )

    updates: Dict[str, Any] = {}
    if payload.food_name is not None:
        updates["food_name"] = payload.food_name.strip()
    if payload.description is not None:
        updates["description"] = payload.description.strip()
    if payload.food_category is not None:
        updates["food_category"] = payload.food_category.value
    if payload.dietary_type is not None:
        updates["dietary_type"] = payload.dietary_type.value
    if payload.storage_requirement is not None:
        updates["storage_requirement"] = payload.storage_requirement.value
    if payload.pickup_address is not None:
        updates["pickup_address"] = payload.pickup_address.strip()
    if payload.pickup_city is not None:
        updates["pickup_city"] = payload.pickup_city.strip()
    if payload.pickup_instructions is not None:
        updates["pickup_instructions"] = payload.pickup_instructions.strip()
    if payload.latitude is not None:
        updates["latitude"] = payload.latitude
    if payload.longitude is not None:
        updates["longitude"] = payload.longitude

    new_avail = payload.available_from or doc["available_from"]
    new_exp = payload.expires_at or doc["expires_at"]
    if new_exp <= new_avail:
        raise BadRequestException("Expiry date/time must be later than availability date/time.")
    if payload.available_from is not None:
        updates["available_from"] = payload.available_from
    if payload.expires_at is not None:
        updates["expires_at"] = payload.expires_at

    new_qty = payload.quantity if payload.quantity is not None else doc["quantity"]
    new_unit = payload.unit.value if payload.unit is not None else doc["unit"]
    if payload.quantity is not None or payload.unit is not None:
        allocated = float(doc.get("allocated_quantity") or 0)
        if new_qty < allocated:
            raise BadRequestException("Quantity cannot be less than already allocated quantity.")
        updates["quantity"] = float(new_qty)
        updates["remaining_quantity"] = float(new_qty) - allocated
        updates["unit"] = new_unit
        updates["quantity_kg"] = estimate_quantity_kg(float(new_qty), new_unit)

    if not updates:
        raise BadRequestException("No fields provided to update.")
    updates["updated_at"] = utc_now()

    updated = await db[COLLECTIONS["DONATIONS"]].find_one_and_update(
        {"_id": oid},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="DONATION_UPDATED",
        metadata={"donation_id": donation_id},
    )
    return serialize_donation(updated)


async def cancel_donation(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
) -> Dict[str, Any]:
    await refresh_expired_donations(db)
    oid = _validate_oid(donation_id, "donation ID")
    doc = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not doc:
        raise NotFoundException("Donation not found.")
    if doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only cancel your own donations.")
    if doc["status"] not in _CANCELLABLE_DONATION_STATUSES:
        raise BadRequestException(
            f"Donation in status '{doc['status']}' cannot be cancelled."
        )

    now = utc_now()
    updated = await db[COLLECTIONS["DONATIONS"]].find_one_and_update(
        {"_id": oid},
        {"$set": {"status": DonationStatus.CANCELLED.value, "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    # Reject any pending requests against a cancelled donation
    await db[COLLECTIONS["DONATION_REQUESTS"]].update_many(
        {"donation_id": oid, "status": "PENDING"},
        {
            "$set": {
                "status": "REJECTED",
                "decision_reason": "Donation was cancelled by donor.",
                "updated_at": now,
            }
        },
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="DONATION_CANCELLED",
        metadata={"donation_id": donation_id},
    )
    return serialize_donation(updated)


async def browse_available_donations_for_ngo(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    page: int = 1,
    limit: int = 12,
    search: Optional[str] = None,
    food_category: Optional[str] = None,
    city: Optional[str] = None,
    dietary_type: Optional[str] = None,
) -> PaginatedItemsResponse:
    """List non-expired, requestable donations scored for the authenticated approved NGO."""
    await refresh_expired_donations(db)
    now = utc_now()
    query: Dict[str, Any] = {
        "status": {
            "$nin": [
                DonationStatus.CANCELLED.value,
                DonationStatus.EXPIRED.value,
                DonationStatus.COMPLETED.value,
            ]
        },
        "remaining_quantity": {"$gt": 0},
        "expires_at": {"$gt": now},
    }
    if food_category:
        query["food_category"] = food_category
    if dietary_type:
        query["dietary_type"] = dietary_type
    if city and city.strip():
        query["pickup_city"] = {"$regex": re.escape(city.strip()), "$options": "i"}
    if search and search.strip():
        pattern = re.escape(search.strip())
        query["$or"] = [
            {"food_name": {"$regex": pattern, "$options": "i"}},
            {"description": {"$regex": pattern, "$options": "i"}},
            {"pickup_city": {"$regex": pattern, "$options": "i"}},
        ]

    total = await db[COLLECTIONS["DONATIONS"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["DONATIONS"]]
        .find(query)
        .sort([("expires_at", 1), ("created_at", -1)])
        .skip(skip)
        .limit(limit)
    )
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
    items: List[Dict[str, Any]] = []
    async for doc in cursor:
        item = serialize_donation(doc)
        if ngo_profile:
            item["match_preview"] = score_ngo_match(donation=doc, ngo_profile=ngo_profile)
        items.append(item)

    return PaginatedItemsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)),
    )
