"""NGO food requests and atomic Donor approval / allocation services (Phases 3-4)."""

import math
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import (
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.db.collections import COLLECTIONS
from app.models.common import utc_now
from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DonationStatus,
    RequestStatus,
    estimate_quantity_kg,
)
from app.schemas.redistribution import (
    DonationRequestApprovePayload,
    DonationRequestCreate,
    DonationRequestRejectPayload,
    PaginatedItemsResponse,
)
from app.services.auth_service import serialize_profile
from app.services.demand_history_service import record_demand_signal
from app.services.donation_service import refresh_expired_donations
from app.services.matching_service import score_ngo_match
from app.services.stakeholder_service import create_notification, record_audit_event

_REQUESTABLE_STATUSES = {
    DonationStatus.AVAILABLE.value,
    DonationStatus.REQUESTED.value,
    DonationStatus.PARTIALLY_ALLOCATED.value,
    DonationStatus.PICKUP_SCHEDULED.value,
    DonationStatus.PICKED_UP.value,
    DonationStatus.IN_TRANSIT.value,
    DonationStatus.DELIVERED.value,
}


def _validate_oid(raw_id: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise BadRequestException(f"Invalid {label}.")
    return ObjectId(raw_id)


async def submit_food_request(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
    payload: DonationRequestCreate,
) -> Dict[str, Any]:
    await refresh_expired_donations(db)
    oid = _validate_oid(donation_id, "donation ID")
    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not donation:
        raise NotFoundException("Donation not found.")
    if donation["status"] not in _REQUESTABLE_STATUSES or float(donation.get("remaining_quantity") or 0) <= 0:
        raise BadRequestException(
            f"Donation is not available for requests (status: {donation['status']})."
        )
    if payload.requested_quantity > float(donation["remaining_quantity"]):
        raise BadRequestException(
            f"Requested quantity ({payload.requested_quantity}) exceeds available quantity ({donation['remaining_quantity']})."
        )

    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
    if not ngo_profile:
        raise NotFoundException("NGO profile not found.")

    # Prevent duplicate active PENDING request for the same NGO + donation
    duplicate = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one(
        {
            "donation_id": oid,
            "ngo_profile_id": ngo_profile["_id"],
            "status": RequestStatus.PENDING.value,
        }
    )
    if duplicate:
        raise ConflictException("You already have a pending request for this donation.")

    now = utc_now()
    req_doc = {
        "donation_id": oid,
        "donor_user_id": donation["donor_user_id"],
        "ngo_user_id": current_user["_id"],
        "ngo_profile_id": ngo_profile["_id"],
        "ngo_name": ngo_profile.get("organization_name", current_user["full_name"]),
        "requested_quantity": float(payload.requested_quantity),
        "allocated_quantity": 0.0,
        "beneficiaries_count": payload.beneficiaries_count,
        "urgency": payload.urgency.value,
        "notes": payload.notes.strip(),
        "status": RequestStatus.PENDING.value,
        "decision_reason": None,
        "decided_at": None,
        "created_at": now,
        "updated_at": now,
    }
    res = await db[COLLECTIONS["DONATION_REQUESTS"]].insert_one(req_doc)
    req_doc["_id"] = res.inserted_id

    if donation["status"] == DonationStatus.AVAILABLE.value:
        await db[COLLECTIONS["DONATIONS"]].update_one(
            {"_id": oid, "status": DonationStatus.AVAILABLE.value},
            {"$set": {"status": DonationStatus.REQUESTED.value, "updated_at": now}},
        )

    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="FOOD_REQUEST_SUBMITTED",
        metadata={"request_id": str(res.inserted_id), "donation_id": donation_id},
    )
    await create_notification(
        db,
        recipient_user_id=donation["donor_user_id"],
        title="New NGO food request",
        message=f"{req_doc['ngo_name']} requested {payload.requested_quantity} {donation['unit']} of {donation['food_name']}.",
        category="REQUEST",
    )
    await record_demand_signal(
        db,
        ngo_profile_id=ngo_profile["_id"],
        ngo_user_id=current_user["_id"],
        region=ngo_profile.get("city") or donation.get("pickup_city", ""),
        food_category=donation.get("food_category", "OTHER"),
        inc_fields={
            "requested_qty_kg": estimate_quantity_kg(payload.requested_quantity, donation["unit"]),
            "request_count": 1,
        },
        occurred_at=now,
    )
    return serialize_profile(req_doc) or {}


async def list_ngo_requests(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    page: int = 1,
    limit: int = 12,
    status_filter: Optional[str] = None,
) -> PaginatedItemsResponse:
    query: Dict[str, Any] = {"ngo_user_id": current_user["_id"]}
    if status_filter:
        query["status"] = status_filter

    total = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["DONATION_REQUESTS"]]
        .find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    items: List[Dict[str, Any]] = []
    async for doc in cursor:
        donation = await db[COLLECTIONS["DONATIONS"]].find_one(
            {"_id": doc["donation_id"]},
            {"food_name": 1, "unit": 1, "food_category": 1, "pickup_city": 1, "status": 1, "expires_at": 1},
        )
        item = serialize_profile(doc) or {}
        item["donation"] = serialize_profile(donation)
        items.append(item)

    return PaginatedItemsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)),
    )


async def cancel_ngo_request(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    request_id: str,
) -> Dict[str, Any]:
    oid = _validate_oid(request_id, "request ID")
    req_doc = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": oid})
    if not req_doc:
        raise NotFoundException("Food request not found.")
    if req_doc["ngo_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only cancel your own food requests.")
    if req_doc["status"] != RequestStatus.PENDING.value:
        raise BadRequestException(f"Request in status '{req_doc['status']}' cannot be cancelled.")

    updated = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one_and_update(
        {"_id": oid, "status": RequestStatus.PENDING.value},
        {"$set": {"status": RequestStatus.CANCELLED.value, "updated_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="FOOD_REQUEST_CANCELLED",
        metadata={"request_id": request_id},
    )
    return serialize_profile(updated) or {}


async def list_requests_for_donor_donation(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: str,
) -> List[Dict[str, Any]]:
    oid = _validate_oid(donation_id, "donation ID")
    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": oid})
    if not donation:
        raise NotFoundException("Donation not found.")
    if donation["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("You can only view requests for your own donations.")

    cursor = db[COLLECTIONS["DONATION_REQUESTS"]].find({"donation_id": oid}).sort("created_at", -1)
    items: List[Dict[str, Any]] = []
    async for req_doc in cursor:
        ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": req_doc["ngo_profile_id"]})
        item = serialize_profile(req_doc) or {}
        if ngo_profile:
            item["ngo_details"] = {
                "organization_name": ngo_profile.get("organization_name"),
                "city": ngo_profile.get("city"),
                "address": ngo_profile.get("address"),
                "daily_capacity_meals": ngo_profile.get("daily_capacity_meals"),
                "storage_facilities": ngo_profile.get("storage_facilities", []),
                "verification_status": ngo_profile.get("verification_status"),
            }
            item["match_score"] = score_ngo_match(
                donation=donation, ngo_profile=ngo_profile, request_doc=req_doc
            )
        items.append(item)
    return items


async def approve_request_and_allocate(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    request_id: str,
    payload: DonationRequestApprovePayload,
) -> Dict[str, Any]:
    """Atomically reserve donation quantity and create an allocation record."""
    await refresh_expired_donations(db)
    req_oid = _validate_oid(request_id, "request ID")
    req_doc = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": req_oid})
    if not req_doc:
        raise NotFoundException("Food request not found.")
    if req_doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("Only the donation owner can approve this request.")
    if req_doc["status"] != RequestStatus.PENDING.value:
        raise ConflictException(f"Request has already been processed ({req_doc['status']}).")

    alloc_qty = float(payload.allocated_quantity or req_doc["requested_quantity"])
    if alloc_qty <= 0 or alloc_qty > float(req_doc["requested_quantity"]):
        raise BadRequestException(
            "Allocated quantity must be positive and cannot exceed requested quantity."
        )

    # Guard against duplicate allocation for the same request
    existing_alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"request_id": req_oid})
    if existing_alloc:
        raise ConflictException("An allocation already exists for this request.")

    now = utc_now()
    donation_oid = req_doc["donation_id"]

    # Atomic conditional decrement prevents concurrent over-allocation or negative quantity
    updated_donation = await db[COLLECTIONS["DONATIONS"]].find_one_and_update(
        {
            "_id": donation_oid,
            "donor_user_id": current_user["_id"],
            "status": {"$in": list(_REQUESTABLE_STATUSES)},
            "remaining_quantity": {"$gte": alloc_qty},
            "expires_at": {"$gt": now},
        },
        {
            "$inc": {"remaining_quantity": -alloc_qty, "allocated_quantity": alloc_qty},
            "$set": {"updated_at": now},
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated_donation:
        raise ConflictException(
            "Insufficient remaining quantity or donation is no longer eligible for allocation."
        )

    new_remaining = float(updated_donation["remaining_quantity"])
    new_donation_status = (
        DonationStatus.ALLOCATED.value
        if new_remaining <= 0
        else DonationStatus.PARTIALLY_ALLOCATED.value
    )
    await db[COLLECTIONS["DONATIONS"]].update_one(
        {"_id": donation_oid},
        {"$set": {"status": new_donation_status, "updated_at": now}},
    )

    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": req_doc["ngo_profile_id"]})
    allocation_doc = {
        "donation_id": donation_oid,
        "request_id": req_oid,
        "donor_user_id": current_user["_id"],
        "ngo_user_id": req_doc["ngo_user_id"],
        "ngo_profile_id": req_doc["ngo_profile_id"],
        "ngo_name": req_doc.get("ngo_name", ""),
        "food_name": updated_donation["food_name"],
        "food_category": updated_donation.get("food_category", "OTHER"),
        "allocated_quantity": alloc_qty,
        "unit": updated_donation["unit"],
        "quantity_kg": estimate_quantity_kg(alloc_qty, updated_donation["unit"]),
        "pickup_address": updated_donation["pickup_address"],
        "pickup_city": updated_donation["pickup_city"],
        "delivery_address": (ngo_profile or {}).get("address", ""),
        "delivery_city": (ngo_profile or {}).get("city", ""),
        "volunteer_user_id": None,
        "volunteer_name": None,
        "status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
        "notes": payload.notes.strip(),
        "created_at": now,
        "updated_at": now,
    }
    alloc_res = await db[COLLECTIONS["ALLOCATIONS"]].insert_one(allocation_doc)
    allocation_doc["_id"] = alloc_res.inserted_id

    await db[COLLECTIONS["DONATION_REQUESTS"]].update_one(
        {"_id": req_oid},
        {
            "$set": {
                "status": RequestStatus.APPROVED.value,
                "allocated_quantity": alloc_qty,
                "decision_reason": payload.notes.strip() or "Approved by donor.",
                "decided_at": now,
                "updated_at": now,
            }
        },
    )

    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="ALLOCATION_CREATED",
        metadata={
            "allocation_id": str(alloc_res.inserted_id),
            "donation_id": str(donation_oid),
            "allocated_quantity": alloc_qty,
        },
    )
    await create_notification(
        db,
        recipient_user_id=req_doc["ngo_user_id"],
        title="Food request approved",
        message=f"Your request for {updated_donation['food_name']} was approved ({alloc_qty} {updated_donation['unit']} allocated).",
        category="ALLOCATION",
    )
    await record_demand_signal(
        db,
        ngo_profile_id=req_doc["ngo_profile_id"],
        ngo_user_id=req_doc["ngo_user_id"],
        region=(ngo_profile or {}).get("city") or updated_donation.get("pickup_city", ""),
        food_category=updated_donation.get("food_category", "OTHER"),
        inc_fields={
            "allocated_qty_kg": float(allocation_doc["quantity_kg"]),
            "allocation_count": 1,
        },
        occurred_at=now,
    )

    return {
        "allocation": serialize_profile(allocation_doc),
        "remaining_quantity": new_remaining,
        "donation_status": new_donation_status,
    }


async def reject_food_request(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    request_id: str,
    payload: DonationRequestRejectPayload,
) -> Dict[str, Any]:
    req_oid = _validate_oid(request_id, "request ID")
    req_doc = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": req_oid})
    if not req_doc:
        raise NotFoundException("Food request not found.")
    if req_doc["donor_user_id"] != current_user["_id"]:
        raise ForbiddenException("Only the donation owner can reject this request.")
    if req_doc["status"] != RequestStatus.PENDING.value:
        raise ConflictException(f"Request has already been processed ({req_doc['status']}).")

    now = utc_now()
    reason = payload.reason.strip() or "Declined by donor."
    updated = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one_and_update(
        {"_id": req_oid, "status": RequestStatus.PENDING.value},
        {
            "$set": {
                "status": RequestStatus.REJECTED.value,
                "decision_reason": reason,
                "decided_at": now,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )

    await record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="FOOD_REQUEST_REJECTED",
        metadata={"request_id": request_id, "reason": reason},
    )
    await create_notification(
        db,
        recipient_user_id=req_doc["ngo_user_id"],
        title="Food request declined",
        message=f"Your food request was declined: {reason}",
        category="REQUEST",
    )
    return serialize_profile(updated) or {}


async def list_donor_allocations(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    donation_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query: Dict[str, Any] = {"donor_user_id": current_user["_id"]}
    if donation_id:
        query["donation_id"] = _validate_oid(donation_id, "donation ID")

    cursor = db[COLLECTIONS["ALLOCATIONS"]].find(query).sort("created_at", -1)
    items: List[Dict[str, Any]] = []
    async for alloc in cursor:
        item = serialize_profile(alloc) or {}
        delivery = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"allocation_id": alloc["_id"]})
        if delivery:
            item["delivery_record"] = serialize_profile(delivery)
        items.append(item)
    return items
