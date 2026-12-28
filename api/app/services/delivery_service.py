"""Volunteer assignment, pickup/delivery lifecycle, NGO receipt & distribution services (Phase 5)."""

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
from app.models.common import AccountStatus, UserRole, utc_now
from app.models.redistribution import (
    VALID_DELIVERY_TRANSITIONS,
    DeliveryLifecycleStatus,
    DonationStatus,
    estimate_quantity_kg,
)
from app.schemas.redistribution import (
    DeliveryStatusUpdatePayload,
    NGODistributionCreatePayload,
    NGOReceiptConfirmPayload,
    PaginatedItemsResponse,
    VolunteerAssignPayload,
)
from app.services.auth_service import serialize_profile
from app.services.demand_history_service import record_demand_signal
from app.services.stakeholder_service import create_notification, record_audit_event
from app.services.ws_manager import ws_manager


def _validate_oid(raw_id: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise BadRequestException(f"Invalid {label}.")
    return ObjectId(raw_id)


async def list_available_tasks_for_volunteer(
    db: AsyncIOMotorDatabase,
    *,
    page: int = 1,
    limit: int = 12,
) -> PaginatedItemsResponse:
    query = {
        "status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
        "volunteer_user_id": None,
    }
    total = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["ALLOCATIONS"]]
        .find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    items: List[Dict[str, Any]] = []
    async for alloc in cursor:
        donation = await db[COLLECTIONS["DONATIONS"]].find_one(
            {"_id": alloc["donation_id"]},
            {"food_category": 1, "dietary_type": 1, "storage_requirement": 1, "expires_at": 1, "pickup_instructions": 1},
        )
        item = serialize_profile(alloc) or {}
        item["donation"] = serialize_profile(donation)
        items.append(item)

    return PaginatedItemsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)),
    )


async def list_active_volunteers(db: AsyncIOMotorDatabase) -> List[Dict[str, Any]]:
    """Return active volunteer accounts for donor/admin assignment dropdowns."""
    cursor = db[COLLECTIONS["USERS"]].find(
        {"role": UserRole.VOLUNTEER.value, "account_status": AccountStatus.ACTIVE.value},
        {"full_name": 1, "phone": 1, "email": 1},
    ).limit(50)
    results: List[Dict[str, Any]] = []
    async for user_doc in cursor:
        profile = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one(
            {"user_id": user_doc["_id"]},
            {"city": 1, "transportation_type": 1, "availability_status": 1},
        )
        results.append(
            {
                "id": str(user_doc["_id"]),
                "full_name": user_doc["full_name"],
                "phone": user_doc.get("phone", ""),
                "city": (profile or {}).get("city", ""),
                "transportation_type": (profile or {}).get("transportation_type", "NONE"),
                "availability_status": (profile or {}).get("availability_status", "AVAILABLE"),
            }
        )
    return results


async def _create_volunteer_task_record(
    db: AsyncIOMotorDatabase,
    *,
    allocation: Dict[str, Any],
    volunteer_user: Dict[str, Any],
    initial_status: str,
    notes: str = "",
) -> Dict[str, Any]:
    now = utc_now()
    task_doc = {
        "allocation_id": allocation["_id"],
        "donation_id": allocation["donation_id"],
        "donor_user_id": allocation["donor_user_id"],
        "ngo_user_id": allocation["ngo_user_id"],
        "ngo_profile_id": allocation["ngo_profile_id"],
        "ngo_name": allocation.get("ngo_name", ""),
        "volunteer_user_id": volunteer_user["_id"],
        "volunteer_name": volunteer_user["full_name"],
        "food_name": allocation.get("food_name", ""),
        "allocated_quantity": allocation.get("allocated_quantity", 0),
        "unit": allocation.get("unit", ""),
        "pickup_address": allocation.get("pickup_address", ""),
        "pickup_city": allocation.get("pickup_city", ""),
        "delivery_address": allocation.get("delivery_address", ""),
        "delivery_city": allocation.get("delivery_city", ""),
        "status": initial_status,
        "notes": notes.strip(),
        "failure_reason": None,
        "created_at": now,
        "updated_at": now,
    }
    res = await db[COLLECTIONS["VOLUNTEER_TASKS"]].insert_one(task_doc)
    task_doc["_id"] = res.inserted_id
    return task_doc


async def accept_available_task(
    db: AsyncIOMotorDatabase,
    volunteer_user: Dict[str, Any],
    allocation_id: str,
) -> Dict[str, Any]:
    alloc_oid = _validate_oid(allocation_id, "allocation ID")
    now = utc_now()

    updated_alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one_and_update(
        {
            "_id": alloc_oid,
            "status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
            "volunteer_user_id": None,
        },
        {
            "$set": {
                "volunteer_user_id": volunteer_user["_id"],
                "volunteer_name": volunteer_user["full_name"],
                "status": DeliveryLifecycleStatus.ACCEPTED.value,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated_alloc:
        raise ConflictException("Task is no longer available or already assigned.")

    task_doc = await _create_volunteer_task_record(
        db,
        allocation=updated_alloc,
        volunteer_user=volunteer_user,
        initial_status=DeliveryLifecycleStatus.ACCEPTED.value,
    )

    await db[COLLECTIONS["DONATIONS"]].update_one(
        {
            "_id": updated_alloc["donation_id"],
            "status": {"$in": [DonationStatus.PARTIALLY_ALLOCATED.value, DonationStatus.ALLOCATED.value]},
            "remaining_quantity": {"$lte": 0},
        },
        {"$set": {"status": DonationStatus.PICKUP_SCHEDULED.value, "updated_at": now}},
    )

    await record_audit_event(
        db,
        actor_user_id=volunteer_user["_id"],
        action="VOLUNTEER_TASK_ACCEPTED",
        metadata={"task_id": str(task_doc["_id"]), "allocation_id": allocation_id},
    )
    await create_notification(
        db,
        recipient_user_id=updated_alloc["donor_user_id"],
        title="Volunteer accepted pickup",
        message=f"{volunteer_user['full_name']} accepted pickup for {updated_alloc['food_name']}.",
        category="DELIVERY",
    )
    await create_notification(
        db,
        recipient_user_id=updated_alloc["ngo_user_id"],
        title="Volunteer assigned to delivery",
        message=f"{volunteer_user['full_name']} will deliver {updated_alloc['food_name']} to your organization.",
        category="DELIVERY",
    )
    return serialize_profile(task_doc) or {}


async def assign_volunteer_to_allocation(
    db: AsyncIOMotorDatabase,
    actor_user: Dict[str, Any],
    allocation_id: str,
    payload: VolunteerAssignPayload,
) -> Dict[str, Any]:
    alloc_oid = _validate_oid(allocation_id, "allocation ID")
    vol_oid = _validate_oid(payload.volunteer_user_id, "volunteer user ID")

    alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"_id": alloc_oid})
    if not alloc:
        raise NotFoundException("Allocation not found.")
    if actor_user.get("role") != UserRole.ADMIN.value and alloc["donor_user_id"] != actor_user["_id"]:
        raise ForbiddenException("Only the donation owner or an admin can assign a volunteer.")

    volunteer_user = await db[COLLECTIONS["USERS"]].find_one(
        {
            "_id": vol_oid,
            "role": UserRole.VOLUNTEER.value,
            "account_status": AccountStatus.ACTIVE.value,
        },
        {"password_hash": 0},
    )
    if not volunteer_user:
        raise NotFoundException("Active volunteer account not found.")

    now = utc_now()
    updated_alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one_and_update(
        {
            "_id": alloc_oid,
            "status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
            "volunteer_user_id": None,
        },
        {
            "$set": {
                "volunteer_user_id": volunteer_user["_id"],
                "volunteer_name": volunteer_user["full_name"],
                "status": DeliveryLifecycleStatus.ASSIGNED.value,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated_alloc:
        raise ConflictException("Allocation is already assigned or no longer pending assignment.")

    task_doc = await _create_volunteer_task_record(
        db,
        allocation=updated_alloc,
        volunteer_user=volunteer_user,
        initial_status=DeliveryLifecycleStatus.ASSIGNED.value,
        notes=payload.notes,
    )

    await db[COLLECTIONS["DONATIONS"]].update_one(
        {
            "_id": updated_alloc["donation_id"],
            "status": {"$in": [DonationStatus.PARTIALLY_ALLOCATED.value, DonationStatus.ALLOCATED.value]},
            "remaining_quantity": {"$lte": 0},
        },
        {"$set": {"status": DonationStatus.PICKUP_SCHEDULED.value, "updated_at": now}},
    )

    await record_audit_event(
        db,
        actor_user_id=actor_user["_id"],
        action="VOLUNTEER_ASSIGNED",
        metadata={
            "task_id": str(task_doc["_id"]),
            "allocation_id": allocation_id,
            "volunteer_user_id": payload.volunteer_user_id,
        },
    )
    await create_notification(
        db,
        recipient_user_id=volunteer_user["_id"],
        title="New delivery assignment",
        message=f"You have been assigned to deliver {updated_alloc['food_name']} to {updated_alloc['ngo_name']}.",
        category="DELIVERY",
    )
    return serialize_profile(task_doc) or {}


async def list_volunteer_tasks(
    db: AsyncIOMotorDatabase,
    volunteer_user: Dict[str, Any],
    *,
    status_filter: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query: Dict[str, Any] = {"volunteer_user_id": volunteer_user["_id"]}
    if status_filter:
        query["status"] = status_filter
    cursor = db[COLLECTIONS["VOLUNTEER_TASKS"]].find(query).sort("created_at", -1)
    items: List[Dict[str, Any]] = []
    async for task in cursor:
        item = serialize_profile(task) or {}
        delivery = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"task_id": task["_id"]})
        if delivery:
            item["delivery_record"] = serialize_profile(delivery)
        items.append(item)
    return items


async def update_volunteer_task_status(
    db: AsyncIOMotorDatabase,
    volunteer_user: Dict[str, Any],
    task_id: str,
    payload: DeliveryStatusUpdatePayload,
) -> Dict[str, Any]:
    task_oid = _validate_oid(task_id, "task ID")
    task = await db[COLLECTIONS["VOLUNTEER_TASKS"]].find_one({"_id": task_oid})
    if not task:
        raise NotFoundException("Volunteer task not found.")
    if task["volunteer_user_id"] != volunteer_user["_id"]:
        raise ForbiddenException("You can only update your own assigned tasks.")

    current_status = task["status"]
    next_status = payload.status.value
    allowed_next = VALID_DELIVERY_TRANSITIONS.get(current_status, set())
    if next_status not in allowed_next:
        raise BadRequestException(
            f"Invalid status transition from '{current_status}' to '{next_status}'."
        )

    now = utc_now()
    task_updates: Dict[str, Any] = {
        "status": next_status,
        "notes": payload.notes.strip() or task.get("notes", ""),
        "updated_at": now,
    }
    if payload.failure_reason:
        task_updates["failure_reason"] = payload.failure_reason.strip()

    updated_task = await db[COLLECTIONS["VOLUNTEER_TASKS"]].find_one_and_update(
        {"_id": task_oid},
        {"$set": task_updates},
        return_document=ReturnDocument.AFTER,
    )
    await db[COLLECTIONS["ALLOCATIONS"]].update_one(
        {"_id": task["allocation_id"]},
        {"$set": {"status": next_status, "updated_at": now}},
    )

    # Sync donation lifecycle status cleanly
    donation_status_map = {
        DeliveryLifecycleStatus.ACCEPTED.value: DonationStatus.PICKUP_SCHEDULED.value,
        DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value: DonationStatus.PICKUP_SCHEDULED.value,
        DeliveryLifecycleStatus.PICKED_UP.value: DonationStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.IN_TRANSIT.value: DonationStatus.IN_TRANSIT.value,
        DeliveryLifecycleStatus.DELIVERED.value: DonationStatus.DELIVERED.value,
    }
    if next_status in donation_status_map:
        await db[COLLECTIONS["DONATIONS"]].update_one(
            {"_id": task["donation_id"], "remaining_quantity": {"$lte": 0}},
            {"$set": {"status": donation_status_map[next_status], "updated_at": now}},
        )

    # Maintain delivery_records document
    if next_status in {
        DeliveryLifecycleStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.IN_TRANSIT.value,
        DeliveryLifecycleStatus.DELIVERED.value,
        DeliveryLifecycleStatus.FAILED.value,
    }:
        record_set: Dict[str, Any] = {
            "allocation_id": task["allocation_id"],
            "donation_id": task["donation_id"],
            "volunteer_user_id": volunteer_user["_id"],
            "ngo_profile_id": task["ngo_profile_id"],
            "status": next_status,
            "delivery_notes": payload.notes.strip(),
            "failure_reason": (payload.failure_reason or "").strip() or None,
            "updated_at": now,
        }
        if next_status == DeliveryLifecycleStatus.PICKED_UP.value:
            record_set["picked_up_at"] = now
        if next_status == DeliveryLifecycleStatus.DELIVERED.value:
            record_set["delivered_at"] = now
            record_set["tracking_active"] = False
            record_set["tracking_stopped_at"] = now
            record_set["tracking_stop_reason"] = "Delivery completed"
            await db[COLLECTIONS["VOLUNTEER_PROFILES"]].update_one(
                {"user_id": volunteer_user["_id"]},
                {"$inc": {"completed_deliveries_count": 1}, "$set": {"updated_at": now}},
            )
        if next_status == DeliveryLifecycleStatus.FAILED.value:
            record_set["tracking_active"] = False
            record_set["tracking_stopped_at"] = now
            record_set["tracking_stop_reason"] = "Delivery failed"
        await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
            {"task_id": task_oid},
            {"$set": record_set, "$setOnInsert": {"task_id": task_oid, "created_at": now}},
            upsert=True,
        )
    elif next_status == DeliveryLifecycleStatus.CANCELLED.value:
        await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
            {"task_id": task_oid},
            {
                "$set": {
                    "tracking_active": False,
                    "tracking_stopped_at": now,
                    "tracking_stop_reason": "Delivery cancelled",
                    "updated_at": now,
                }
            },
        )

    await record_audit_event(
        db,
        actor_user_id=volunteer_user["_id"],
        action="DELIVERY_STATUS_UPDATED",
        metadata={"task_id": task_id, "from": current_status, "to": next_status},
    )

    if next_status in {
        DeliveryLifecycleStatus.ACCEPTED.value,
        DeliveryLifecycleStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.DELIVERED.value,
        DeliveryLifecycleStatus.FAILED.value,
    }:
        title = f"Delivery update: {next_status.replace('_', ' ').title()}"
        msg = f"{task['food_name']} delivery status changed to {next_status}."
        await create_notification(
            db, recipient_user_id=task["donor_user_id"], title=title, message=msg, category="DELIVERY"
        )
        await create_notification(
            db, recipient_user_id=task["ngo_user_id"], title=title, message=msg, category="DELIVERY"
        )

    await ws_manager.broadcast(
        str(task["allocation_id"]),
        {
            "type": "status_update",
            "allocation_id": str(task["allocation_id"]),
            "delivery_status": next_status,
            "notes": payload.notes.strip(),
            "updated_at": now.isoformat(),
        },
    )
    return serialize_profile(updated_task) or {}


async def list_ngo_deliveries(
    db: AsyncIOMotorDatabase,
    ngo_user: Dict[str, Any],
) -> List[Dict[str, Any]]:
    cursor = db[COLLECTIONS["ALLOCATIONS"]].find({"ngo_user_id": ngo_user["_id"]}).sort("created_at", -1)
    items: List[Dict[str, Any]] = []
    async for alloc in cursor:
        item = serialize_profile(alloc) or {}
        delivery = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"allocation_id": alloc["_id"]})
        dist = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].find_one({"allocation_id": alloc["_id"]})
        if delivery:
            item["delivery_record"] = serialize_profile(delivery)
        if dist:
            item["distribution_record"] = serialize_profile(dist)
        items.append(item)
    return items


async def confirm_ngo_receipt(
    db: AsyncIOMotorDatabase,
    ngo_user: Dict[str, Any],
    allocation_id: str,
    payload: NGOReceiptConfirmPayload,
) -> Dict[str, Any]:
    alloc_oid = _validate_oid(allocation_id, "allocation ID")
    alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"_id": alloc_oid})
    if not alloc:
        raise NotFoundException("Allocation not found.")
    if alloc["ngo_user_id"] != ngo_user["_id"]:
        raise ForbiddenException("You can only confirm receipt for your own NGO deliveries.")
    if alloc["status"] != DeliveryLifecycleStatus.DELIVERED.value:
        raise BadRequestException(
            f"Delivery must be in 'DELIVERED' state before confirming receipt (current: '{alloc['status']}')."
        )

    now = utc_now()
    updated_alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one_and_update(
        {"_id": alloc_oid, "status": DeliveryLifecycleStatus.DELIVERED.value},
        {
            "$set": {
                "status": DeliveryLifecycleStatus.RECEIVED.value,
                "received_quantity": float(payload.received_quantity),
                "damaged_quantity": float(payload.damaged_quantity),
                "discrepancy_notes": payload.discrepancy_notes.strip(),
                "received_at": now,
                "updated_at": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    await db[COLLECTIONS["VOLUNTEER_TASKS"]].update_one(
        {"allocation_id": alloc_oid},
        {"$set": {"status": DeliveryLifecycleStatus.RECEIVED.value, "updated_at": now}},
    )
    await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
        {"allocation_id": alloc_oid},
        {
            "$set": {
                "status": DeliveryLifecycleStatus.RECEIVED.value,
                "received_quantity": float(payload.received_quantity),
                "damaged_quantity": float(payload.damaged_quantity),
                "discrepancy_notes": payload.discrepancy_notes.strip(),
                "received_at": now,
                "updated_at": now,
            }
        },
    )

    await record_audit_event(
        db,
        actor_user_id=ngo_user["_id"],
        action="NGO_RECEIPT_CONFIRMED",
        metadata={"allocation_id": allocation_id, "received_quantity": payload.received_quantity},
    )
    await create_notification(
        db,
        recipient_user_id=alloc["donor_user_id"],
        title="NGO confirmed food receipt",
        message=f"{alloc['ngo_name']} confirmed receipt of {payload.received_quantity} {alloc['unit']} of {alloc['food_name']}.",
        category="DELIVERY",
    )
    if alloc.get("volunteer_user_id"):
        await create_notification(
            db,
            recipient_user_id=alloc["volunteer_user_id"],
            title="Delivery receipt confirmed",
            message=f"{alloc['ngo_name']} confirmed receipt of {alloc['food_name']}.",
            category="DELIVERY",
        )
    rec_cat = alloc.get("food_category")
    if not rec_cat and alloc.get("donation_id"):
        don_meta = await db[COLLECTIONS["DONATIONS"]].find_one(
            {"_id": alloc["donation_id"]}, {"food_category": 1}
        )
        rec_cat = (don_meta or {}).get("food_category", "OTHER")
    await record_demand_signal(
        db,
        ngo_profile_id=alloc.get("ngo_profile_id"),
        ngo_user_id=ngo_user["_id"],
        region=alloc.get("delivery_city") or alloc.get("pickup_city", ""),
        food_category=rec_cat or "OTHER",
        inc_fields={
            "received_qty_kg": estimate_quantity_kg(payload.received_quantity, alloc.get("unit", "MEALS")),
            "receipt_count": 1,
        },
        occurred_at=now,
    )
    return serialize_profile(updated_alloc) or {}


async def record_ngo_distribution(
    db: AsyncIOMotorDatabase,
    ngo_user: Dict[str, Any],
    allocation_id: str,
    payload: NGODistributionCreatePayload,
) -> Dict[str, Any]:
    alloc_oid = _validate_oid(allocation_id, "allocation ID")
    alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"_id": alloc_oid})
    if not alloc:
        raise NotFoundException("Allocation not found.")
    if alloc["ngo_user_id"] != ngo_user["_id"]:
        raise ForbiddenException("You can only record distributions for your own NGO allocations.")
    if alloc["status"] != DeliveryLifecycleStatus.RECEIVED.value:
        raise BadRequestException(
            f"Food receipt must be confirmed ('RECEIVED') before recording distribution (current: '{alloc['status']}')."
        )

    delivery_record = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"allocation_id": alloc_oid})
    now = utc_now()

    dist_doc = {
        "allocation_id": alloc_oid,
        "delivery_id": delivery_record["_id"] if delivery_record else None,
        "donation_id": alloc["donation_id"],
        "ngo_user_id": ngo_user["_id"],
        "ngo_profile_id": alloc["ngo_profile_id"],
        "beneficiary_group_name": payload.beneficiary_group_name.strip(),
        "distributed_quantity": float(payload.distributed_quantity),
        "unit": alloc["unit"],
        "beneficiaries_served": payload.beneficiaries_served,
        "distribution_notes": payload.distribution_notes.strip(),
        "distributed_at": now,
        "created_at": now,
    }
    dist_res = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].insert_one(dist_doc)
    dist_doc["_id"] = dist_res.inserted_id

    await db[COLLECTIONS["ALLOCATIONS"]].update_one(
        {"_id": alloc_oid},
        {"$set": {"status": DeliveryLifecycleStatus.DISTRIBUTED.value, "updated_at": now}},
    )
    await db[COLLECTIONS["VOLUNTEER_TASKS"]].update_one(
        {"allocation_id": alloc_oid},
        {"$set": {"status": DeliveryLifecycleStatus.DISTRIBUTED.value, "updated_at": now}},
    )

    # Mark parent donation COMPLETED if fully allocated and all allocations distributed
    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": alloc["donation_id"]})
    if donation and float(donation.get("remaining_quantity") or 0) <= 0:
        open_allocs = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
            {
                "donation_id": alloc["donation_id"],
                "status": {"$nin": [DeliveryLifecycleStatus.DISTRIBUTED.value, DeliveryLifecycleStatus.CANCELLED.value]},
            }
        )
        if open_allocs == 0:
            await db[COLLECTIONS["DONATIONS"]].update_one(
                {"_id": alloc["donation_id"]},
                {"$set": {"status": DonationStatus.COMPLETED.value, "updated_at": now}},
            )

    await record_audit_event(
        db,
        actor_user_id=ngo_user["_id"],
        action="DISTRIBUTION_RECORDED",
        metadata={
            "distribution_id": str(dist_res.inserted_id),
            "allocation_id": allocation_id,
            "beneficiaries_served": payload.beneficiaries_served,
        },
    )
    await create_notification(
        db,
        recipient_user_id=alloc["donor_user_id"],
        title="Food distributed to beneficiaries",
        message=f"{alloc['ngo_name']} distributed {payload.distributed_quantity} {alloc['unit']} of {alloc['food_name']} to {payload.beneficiaries_served} beneficiaries.",
        category="DISTRIBUTION",
    )
    dist_cat = alloc.get("food_category") or (donation.get("food_category") if donation else None) or "OTHER"
    await record_demand_signal(
        db,
        ngo_profile_id=alloc.get("ngo_profile_id"),
        ngo_user_id=ngo_user["_id"],
        region=alloc.get("delivery_city") or alloc.get("pickup_city", ""),
        food_category=dist_cat,
        inc_fields={
            "distributed_qty_kg": estimate_quantity_kg(payload.distributed_quantity, alloc.get("unit", "MEALS")),
            "distribution_count": 1,
            "beneficiaries_served": int(payload.beneficiaries_served),
        },
        occurred_at=now,
    )
    return serialize_profile(dist_doc) or {}
