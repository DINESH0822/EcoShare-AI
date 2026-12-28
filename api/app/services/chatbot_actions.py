"""Confirmation-gated EcoBot action proposals and execution engine."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import (
    AppException,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.db.collections import COLLECTIONS
from app.models.common import (
    NGOVerificationStatus,
    UserRole,
    VolunteerAvailability,
    normalize_ngo_verification_status,
    utc_now,
)
from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DonationStatus,
    RequestStatus,
    RequestUrgency,
)
from app.schemas.redistribution import (
    DonationRequestApprovePayload,
    DonationRequestCreate,
    DonationRequestRejectPayload,
)
from app.services import allocation_service, delivery_service, stakeholder_service

logger = logging.getLogger(__name__)

_PROPOSAL_TTL_MINUTES = 10

PROPOSAL_ALLOWED_ROLES: Dict[str, str] = {
    "approve_ngo_request": UserRole.DONOR.value,
    "reject_ngo_request": UserRole.DONOR.value,
    "create_food_request": UserRole.NGO.value,
    "set_volunteer_availability": UserRole.VOLUNTEER.value,
    "accept_volunteer_task": UserRole.VOLUNTEER.value,
}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def serialize_proposal(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not doc:
        return None
    exp = doc.get("expires_at")
    created = doc.get("created_at")
    executed = doc.get("executed_at")
    return {
        "id": str(doc["_id"]),
        "action_type": doc["action_type"],
        "title": doc["title"],
        "summary": doc["summary"],
        "details": list(doc.get("details") or []),
        "status": doc["status"],
        "result_message": doc.get("result_message"),
        "expires_at": _ensure_utc(exp).isoformat() if isinstance(exp, datetime) else str(exp or ""),
        "created_at": _ensure_utc(created).isoformat() if isinstance(created, datetime) else str(created or ""),
        "executed_at": _ensure_utc(executed).isoformat() if isinstance(executed, datetime) else None,
    }


async def _prepare_proposal_spec(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    action_type: str,
    raw_args: Dict[str, Any],
) -> Dict[str, Any]:
    role = str(current_user.get("role") or "")
    expected_role = PROPOSAL_ALLOWED_ROLES.get(action_type)
    if not expected_role:
        raise BadRequestException(f"Unsupported action proposal '{action_type}'.")
    if role != expected_role:
        raise ForbiddenException(f"Action '{action_type}' is only permitted for {expected_role} users.")

    if action_type == "approve_ngo_request":
        req_id = str(raw_args.get("request_id") or "").strip()
        if not ObjectId.is_valid(req_id):
            raise BadRequestException("Valid request_id is required to propose request approval.")
        req_doc = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": ObjectId(req_id)})
        if not req_doc:
            raise NotFoundException("Food request not found.")
        if req_doc.get("donor_user_id") != current_user["_id"]:
            raise ForbiddenException("Only the donation owner can approve this request.")
        if req_doc.get("status") != RequestStatus.PENDING.value:
            raise ConflictException(f"Request is already {req_doc.get('status')}.")

        donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": req_doc["donation_id"]})
        if not donation:
            raise NotFoundException("Linked donation not found.")
        raw_qty = raw_args.get("allocated_quantity")
        alloc_qty = float(raw_qty) if raw_qty is not None else float(req_doc["requested_quantity"])
        rem = float(donation.get("remaining_quantity") or 0)
        if alloc_qty <= 0 or alloc_qty > float(req_doc["requested_quantity"]) or alloc_qty > rem:
            raise BadRequestException(
                f"Cannot allocate {alloc_qty}; requested={req_doc['requested_quantity']}, remaining={rem}."
            )
        notes = str(raw_args.get("notes") or "Approved via EcoBot confirmation").strip()
        return {
            "action_type": action_type,
            "title": "Confirm NGO Request Approval",
            "summary": f"Approve {alloc_qty} {donation['unit']} of {donation['food_name']} for {req_doc.get('ngo_name', 'NGO')}.",
            "details": [
                {"label": "NGO", "value": str(req_doc.get("ngo_name") or "Verified NGO")},
                {"label": "Food Batch", "value": str(donation["food_name"])},
                {"label": "Allocate Quantity", "value": f"{alloc_qty} {donation['unit']}"},
                {"label": "Urgency", "value": str(req_doc.get("urgency") or "MEDIUM")},
            ],
            "arguments": {"request_id": req_id, "allocated_quantity": alloc_qty, "notes": notes},
        }

    if action_type == "reject_ngo_request":
        req_id = str(raw_args.get("request_id") or "").strip()
        if not ObjectId.is_valid(req_id):
            raise BadRequestException("Valid request_id is required to propose request rejection.")
        req_doc = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": ObjectId(req_id)})
        if not req_doc:
            raise NotFoundException("Food request not found.")
        if req_doc.get("donor_user_id") != current_user["_id"]:
            raise ForbiddenException("Only the donation owner can reject this request.")
        if req_doc.get("status") != RequestStatus.PENDING.value:
            raise ConflictException(f"Request is already {req_doc.get('status')}.")
        donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": req_doc["donation_id"]})
        reason = str(raw_args.get("reason") or "Declined by donor via EcoBot.").strip()
        return {
            "action_type": action_type,
            "title": "Confirm Request Rejection",
            "summary": f"Decline {req_doc.get('ngo_name', 'NGO')}'s request for {(donation or {}).get('food_name', 'food batch')}.",
            "details": [
                {"label": "NGO", "value": str(req_doc.get("ngo_name") or "Verified NGO")},
                {"label": "Requested", "value": f"{req_doc.get('requested_quantity')} {(donation or {}).get('unit', '')}".strip()},
                {"label": "Reason", "value": reason},
            ],
            "arguments": {"request_id": req_id, "reason": reason},
        }

    if action_type == "create_food_request":
        ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
        if not ngo_profile:
            raise NotFoundException("NGO profile not found.")
        if normalize_ngo_verification_status(ngo_profile.get("verification_status")) != NGOVerificationStatus.APPROVED.value:
            raise ForbiddenException("Admin NGO verification approval is required before requesting food.")

        donation_id = str(raw_args.get("donation_id") or "").strip()
        if not ObjectId.is_valid(donation_id):
            raise BadRequestException("Valid donation_id is required to propose a food request.")
        donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": ObjectId(donation_id)})
        if not donation:
            raise NotFoundException("Donation not found.")
        rem = float(donation.get("remaining_quantity") or 0)
        if rem <= 0 or donation.get("status") == DonationStatus.EXPIRED.value:
            raise BadRequestException("This donation is no longer available for requests.")
        raw_qty = raw_args.get("requested_quantity")
        req_qty = float(raw_qty) if raw_qty is not None else rem
        if req_qty <= 0 or req_qty > rem:
            raise BadRequestException(f"Requested quantity ({req_qty}) must be between 0 and {rem}.")

        dup = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one(
            {
                "donation_id": donation["_id"],
                "ngo_profile_id": ngo_profile["_id"],
                "status": RequestStatus.PENDING.value,
            }
        )
        if dup:
            raise ConflictException("Your NGO already has a pending request for this donation.")

        urgency = str(raw_args.get("urgency") or RequestUrgency.MEDIUM.value).strip().upper()
        if urgency not in {u.value for u in RequestUrgency}:
            urgency = RequestUrgency.MEDIUM.value
        beneficiaries_count = max(1, int(raw_args.get("beneficiaries_count") or 15))
        notes = str(raw_args.get("notes") or "Requested via EcoBot confirmation").strip()
        return {
            "action_type": action_type,
            "title": "Confirm Surplus Food Request",
            "summary": f"Submit request for {req_qty} {donation['unit']} of {donation['food_name']}.",
            "details": [
                {"label": "Food Batch", "value": str(donation["food_name"])},
                {"label": "Quantity", "value": f"{req_qty} {donation['unit']}"},
                {"label": "Urgency", "value": urgency},
                {"label": "Beneficiaries", "value": str(beneficiaries_count)},
                {"label": "City", "value": str(donation.get("pickup_city") or "-")},
            ],
            "arguments": {
                "donation_id": donation_id,
                "requested_quantity": req_qty,
                "urgency": urgency,
                "beneficiaries_count": beneficiaries_count,
                "notes": notes,
            },
        }

    if action_type == "set_volunteer_availability":
        raw_status = str(raw_args.get("availability_status") or "").strip().upper()
        if raw_status not in {v.value for v in VolunteerAvailability}:
            raise BadRequestException("availability_status must be AVAILABLE, BUSY, or UNAVAILABLE.")
        return {
            "action_type": action_type,
            "title": "Confirm Availability Change",
            "summary": f"Update your volunteer dispatch availability status to {raw_status}.",
            "details": [
                {"label": "Volunteer", "value": str(current_user.get("full_name") or "Volunteer")},
                {"label": "New Status", "value": raw_status},
            ],
            "arguments": {"availability_status": raw_status},
        }

    if action_type == "accept_volunteer_task":
        allocation_id = str(raw_args.get("allocation_id") or "").strip()
        if not ObjectId.is_valid(allocation_id):
            raise BadRequestException("Valid allocation_id is required to propose accepting a pickup task.")
        alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"_id": ObjectId(allocation_id)})
        if not alloc:
            raise NotFoundException("Allocation task not found.")
        if alloc.get("volunteer_user_id") is not None or alloc.get("status") != DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value:
            raise ConflictException("This pickup task is already assigned or no longer open.")
        return {
            "action_type": action_type,
            "title": "Confirm Pickup Task Acceptance",
            "summary": f"Accept pickup for {alloc.get('allocated_quantity')} {alloc.get('unit')} of {alloc.get('food_name')} ({alloc.get('ngo_name')}).",
            "details": [
                {"label": "Food Batch", "value": str(alloc.get("food_name") or "Food rescue")},
                {"label": "Quantity", "value": f"{alloc.get('allocated_quantity')} {alloc.get('unit')}"},
                {"label": "Pickup", "value": str(alloc.get("pickup_address") or alloc.get("pickup_city") or "-")},
                {"label": "Deliver To", "value": str(alloc.get("ngo_name") or "NGO")},
            ],
            "arguments": {"allocation_id": allocation_id},
        }

    raise BadRequestException(f"Unsupported action proposal '{action_type}'.")


async def create_action_proposal(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    action_type: str,
    raw_args: Dict[str, Any],
    session_id: Optional[ObjectId] = None,
) -> Dict[str, Any]:
    """Create a persistent PENDING_CONFIRMATION proposal without mutating domain collections."""
    spec = await _prepare_proposal_spec(db, current_user, action_type, raw_args)
    now = utc_now()
    doc = {
        "user_id": current_user["_id"],
        "role": str(current_user.get("role") or ""),
        "session_id": session_id,
        "action_type": spec["action_type"],
        "title": spec["title"],
        "summary": spec["summary"],
        "details": spec["details"],
        "arguments": spec["arguments"],
        "status": "PENDING_CONFIRMATION",
        "result_message": None,
        "executed_at": None,
        "expires_at": now + timedelta(minutes=_PROPOSAL_TTL_MINUTES),
        "created_at": now,
        "updated_at": now,
    }
    res = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].insert_one(doc)
    doc["_id"] = res.inserted_id
    return serialize_proposal(doc) or {}


async def _run_confirmed_action(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    action_type: str,
    args: Dict[str, Any],
) -> str:
    if action_type == "approve_ngo_request":
        res = await allocation_service.approve_request_and_allocate(
            db,
            current_user,
            args["request_id"],
            DonationRequestApprovePayload(
                allocated_quantity=args.get("allocated_quantity"),
                notes=args.get("notes", ""),
            ),
        )
        alloc = res.get("allocation") or {}
        return f"Approved and allocated {alloc.get('allocated_quantity')} {alloc.get('unit', '')} to {alloc.get('ngo_name', 'NGO')}."

    if action_type == "reject_ngo_request":
        await allocation_service.reject_food_request(
            db,
            current_user,
            args["request_id"],
            DonationRequestRejectPayload(reason=args.get("reason", "Declined via EcoBot.")),
        )
        return "NGO food request rejected cleanly."

    if action_type == "create_food_request":
        res = await allocation_service.submit_food_request(
            db,
            current_user,
            args["donation_id"],
            DonationRequestCreate(
                requested_quantity=float(args["requested_quantity"]),
                beneficiaries_count=int(args.get("beneficiaries_count") or 10),
                urgency=RequestUrgency(args.get("urgency") or RequestUrgency.MEDIUM.value),
                notes=args.get("notes", ""),
            ),
        )
        return f"Submitted food request ({res.get('requested_quantity')} units) for donor approval."

    if action_type == "set_volunteer_availability":
        avail = VolunteerAvailability(args["availability_status"])
        await stakeholder_service.set_volunteer_availability(db, current_user, avail)
        return f"Volunteer availability updated to {avail.value}."

    if action_type == "accept_volunteer_task":
        task = await delivery_service.accept_available_task(
            db, current_user, args["allocation_id"]
        )
        return f"Accepted delivery task for {task.get('food_name', 'food batch')}."

    raise BadRequestException(f"Unsupported action type '{action_type}'.")


async def confirm_action_proposal(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    proposal_id: str,
) -> Dict[str, Any]:
    """Validate ownership/expiry and execute a proposed action idempotently once confirmed."""
    if not ObjectId.is_valid(proposal_id):
        raise BadRequestException("Invalid action proposal ID.")
    prop_oid = ObjectId(proposal_id)
    doc = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one({"_id": prop_oid})
    if not doc:
        raise NotFoundException("Action proposal not found.")
    if doc.get("user_id") != current_user["_id"] or doc.get("role") != current_user.get("role"):
        raise ForbiddenException("You are not authorized to confirm this action proposal.")

    if doc.get("status") == "EXECUTED":
        return {"proposal": serialize_proposal(doc), "idempotent": True}
    if doc.get("status") == "CANCELLED":
        raise ConflictException("This action proposal was already cancelled.")

    now = utc_now()
    if _ensure_utc(doc["expires_at"]) < _ensure_utc(now):
        await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].update_one(
            {"_id": prop_oid},
            {"$set": {"status": "EXPIRED", "updated_at": now}},
        )
        raise BadRequestException("Action proposal expired. Please ask EcoBot to propose it again.")

    claimed = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one_and_update(
        {"_id": prop_oid, "user_id": current_user["_id"], "status": "PENDING_CONFIRMATION"},
        {"$set": {"status": "EXECUTING", "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    if not claimed:
        latest = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one({"_id": prop_oid})
        if latest and latest.get("status") == "EXECUTED":
            return {"proposal": serialize_proposal(latest), "idempotent": True}
        raise ConflictException("This action proposal is no longer pending confirmation.")

    try:
        result_msg = await _run_confirmed_action(
            db, current_user, claimed["action_type"], claimed.get("arguments") or {}
        )
    except AppException as exc:
        await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].update_one(
            {"_id": prop_oid},
            {"$set": {"status": "PENDING_CONFIRMATION", "updated_at": utc_now()}},
        )
        raise exc

    done_at = utc_now()
    updated = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one_and_update(
        {"_id": prop_oid},
        {
            "$set": {
                "status": "EXECUTED",
                "result_message": result_msg,
                "executed_at": done_at,
                "updated_at": done_at,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    await stakeholder_service.record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="AGENT_ACTION_CONFIRMED",
        metadata={"proposal_id": proposal_id, "action_type": claimed["action_type"]},
    )
    return {"proposal": serialize_proposal(updated), "idempotent": False}


async def cancel_action_proposal(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    proposal_id: str,
) -> Dict[str, Any]:
    """Cancel a pending action proposal without modifying domain records."""
    if not ObjectId.is_valid(proposal_id):
        raise BadRequestException("Invalid action proposal ID.")
    prop_oid = ObjectId(proposal_id)
    doc = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one({"_id": prop_oid})
    if not doc:
        raise NotFoundException("Action proposal not found.")
    if doc.get("user_id") != current_user["_id"]:
        raise ForbiddenException("You are not authorized to cancel this action proposal.")
    if doc.get("status") == "EXECUTED":
        raise ConflictException("Executed actions cannot be cancelled from EcoBot.")
    if doc.get("status") == "CANCELLED":
        return {"proposal": serialize_proposal(doc)}

    now = utc_now()
    updated = await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find_one_and_update(
        {"_id": prop_oid},
        {"$set": {"status": "CANCELLED", "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    await stakeholder_service.record_audit_event(
        db,
        actor_user_id=current_user["_id"],
        action="AGENT_ACTION_CANCELLED",
        metadata={"proposal_id": proposal_id, "action_type": doc["action_type"]},
    )
    return {"proposal": serialize_proposal(updated)}
