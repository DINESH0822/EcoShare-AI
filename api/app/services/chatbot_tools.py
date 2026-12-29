"""Read-only, JWT role-scoped EcoBot data intelligence tools reusing active backend services."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import ForbiddenException, NotFoundException
from app.db.collections import COLLECTIONS
from app.ml import forecaster
from app.models.common import NGOVerificationStatus, UserRole, utc_now
from app.models.redistribution import DeliveryLifecycleStatus
from app.services import (
    admin_monitoring_service,
    admin_service,
    allocation_service,
    chatbot_actions,
    delivery_service,
    donation_service,
    stakeholder_service,
    tracking_service,
)

logger = logging.getLogger(__name__)

ToolExecutorFn = Callable[
    [AsyncIOMotorDatabase, Dict[str, Any], Dict[str, Any]],
    Awaitable[Dict[str, Any]],
]


@dataclass(frozen=True)
class ChatbotToolSpec:
    name: str
    description: str
    parameters: Dict[str, Any]
    allowed_roles: Set[str]
    executor: ToolExecutorFn

    def to_openai_schema(self) -> Dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            },
        }


async def _tool_propose_approve_request(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    proposal = await chatbot_actions.create_action_proposal(
        db, current_user, action_type="approve_ngo_request", raw_args=args
    )
    return {
        "confirmation_required": True,
        "action_proposal": proposal,
        "message": f"Created confirmation proposal: {proposal['summary']}",
    }


async def _tool_propose_reject_request(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    proposal = await chatbot_actions.create_action_proposal(
        db, current_user, action_type="reject_ngo_request", raw_args=args
    )
    return {
        "confirmation_required": True,
        "action_proposal": proposal,
        "message": f"Created confirmation proposal: {proposal['summary']}",
    }


async def _tool_propose_create_food_request(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    proposal = await chatbot_actions.create_action_proposal(
        db, current_user, action_type="create_food_request", raw_args=args
    )
    return {
        "confirmation_required": True,
        "action_proposal": proposal,
        "message": f"Created confirmation proposal: {proposal['summary']}",
    }


async def _tool_propose_set_volunteer_availability(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    proposal = await chatbot_actions.create_action_proposal(
        db, current_user, action_type="set_volunteer_availability", raw_args=args
    )
    return {
        "confirmation_required": True,
        "action_proposal": proposal,
        "message": f"Created confirmation proposal: {proposal['summary']}",
    }


async def _tool_propose_accept_volunteer_task(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    proposal = await chatbot_actions.create_action_proposal(
        db, current_user, action_type="accept_volunteer_task", raw_args=args
    )
    return {
        "confirmation_required": True,
        "action_proposal": proposal,
        "message": f"Created confirmation proposal: {proposal['summary']}",
    }


def _to_json_safe(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _to_json_safe(v) for k, v in value.items() if k != "password_hash"}
    if isinstance(value, list):
        return [_to_json_safe(item) for item in value]
    if hasattr(value, "model_dump"):
        return _to_json_safe(value.model_dump(mode="json"))
    return value


def _clamp_limit(raw_limit: Any, default: int = 8, max_val: int = 12) -> int:
    try:
        parsed = int(raw_limit)
        return max(1, min(max_val, parsed))
    except (TypeError, ValueError):
        return default


def _hours_until(dt_value: Any) -> Optional[float]:
    if not dt_value:
        return None
    if isinstance(dt_value, str):
        try:
            dt_value = datetime.fromisoformat(dt_value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(dt_value, datetime):
        return None
    if dt_value.tzinfo is None:
        dt_value = dt_value.replace(tzinfo=timezone.utc)
    now = utc_now()
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return round((dt_value - now).total_seconds() / 3600.0, 2)


# ---------------------------------------------------------------------------
# DONOR TOOLS
# ---------------------------------------------------------------------------


async def _tool_get_donor_profile_and_summary(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    prof = await stakeholder_service.get_donor_profile_response(db, current_user)
    dash = await stakeholder_service.get_donor_dashboard(db, current_user)
    profile_data = prof.get("profile") or {}
    return {
        "role": "DONOR",
        "organization_name": profile_data.get("organization_name"),
        "donor_type": profile_data.get("donor_type"),
        "city": profile_data.get("city"),
        "has_coordinates": profile_data.get("latitude") is not None and profile_data.get("longitude") is not None,
        "summary": _to_json_safe(dash.model_dump(mode="json")),
    }


async def _tool_list_my_donations(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    status_filter = str(args.get("status_filter") or "").strip().upper() or None
    urgent_only = bool(args.get("urgent_only", False))

    page_data = await donation_service.list_donor_donations(
        db, current_user, page=1, limit=25, status_filter=status_filter
    )
    items: List[Dict[str, Any]] = []
    urgent_count = 0
    for d in page_data.items:
        hrs = _hours_until(d.get("expires_at"))
        is_urgent = hrs is not None and 0 < hrs <= 6.0 and float(d.get("remaining_quantity") or 0) > 0
        if is_urgent:
            urgent_count += 1
        if urgent_only and not is_urgent:
            continue
        items.append(
            {
                "id": d.get("id"),
                "food_name": d.get("food_name"),
                "food_category": d.get("food_category"),
                "quantity": d.get("quantity"),
                "remaining_quantity": d.get("remaining_quantity"),
                "unit": d.get("unit"),
                "status": d.get("status"),
                "storage_requirement": d.get("storage_requirement"),
                "pickup_city": d.get("pickup_city"),
                "hours_until_expiry": hrs,
                "urgent_expiring_soon": is_urgent,
            }
        )
    return {
        "total_donations": page_data.total,
        "urgent_expiring_soon_count": urgent_count,
        "donations": _to_json_safe(items[:limit]),
    }


async def _tool_get_pending_ngo_requests_for_my_donations(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    donation_id = str(args.get("donation_id") or "").strip() or None
    if donation_id:
        reqs = await allocation_service.list_requests_for_donor_donation(db, current_user, donation_id)
        sanitized = [
            {
                "request_id": r.get("id"),
                "donation_id": donation_id,
                "ngo_name": (r.get("ngo_details") or {}).get("organization_name") or r.get("ngo_name"),
                "ngo_city": (r.get("ngo_details") or {}).get("city"),
                "requested_quantity": r.get("requested_quantity"),
                "beneficiaries_count": r.get("beneficiaries_count"),
                "urgency": r.get("urgency"),
                "status": r.get("status"),
                "match_score": (r.get("match_score") or {}).get("score"),
                "distance_km": (r.get("match_score") or {}).get("distance_km"),
            }
            for r in reqs[:10]
        ]
        return {"donation_id": donation_id, "requests_count": len(reqs), "requests": _to_json_safe(sanitized)}

    donor_donations = await donation_service.list_donor_donations(db, current_user, page=1, limit=25)
    donation_ids = [ObjectId(d["id"]) for d in donor_donations.items if ObjectId.is_valid(str(d.get("id")))]
    donation_map = {str(d["id"]): d for d in donor_donations.items}
    if not donation_ids:
        return {"pending_count": 0, "approved_count": 0, "pending_requests": []}

    pending_count = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
        {"donation_id": {"$in": donation_ids}, "status": "PENDING"}
    )
    approved_count = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
        {"donation_id": {"$in": donation_ids}, "status": "APPROVED"}
    )
    cursor = (
        db[COLLECTIONS["DONATION_REQUESTS"]]
        .find({"donation_id": {"$in": donation_ids}, "status": "PENDING"})
        .sort("created_at", -1)
        .limit(8)
    )
    pending_list = []
    async for req in cursor:
        don = donation_map.get(str(req["donation_id"]), {})
        pending_list.append(
            {
                "request_id": str(req["_id"]),
                "donation_id": str(req["donation_id"]),
                "food_name": don.get("food_name"),
                "unit": don.get("unit"),
                "ngo_name": req.get("ngo_name"),
                "requested_quantity": req.get("requested_quantity"),
                "urgency": req.get("urgency"),
                "beneficiaries_count": req.get("beneficiaries_count"),
            }
        )
    return {
        "pending_count": pending_count,
        "approved_count": approved_count,
        "pending_requests": _to_json_safe(pending_list),
    }


async def _tool_list_my_allocations_and_deliveries(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    donation_id = str(args.get("donation_id") or "").strip() or None
    allocs = await allocation_service.list_donor_allocations(db, current_user, donation_id=donation_id)
    summary = []
    for a in allocs[: _clamp_limit(args.get("limit"), default=8)]:
        rec = a.get("delivery_record") or {}
        summary.append(
            {
                "allocation_id": a.get("id"),
                "food_name": a.get("food_name"),
                "allocated_quantity": a.get("allocated_quantity"),
                "unit": a.get("unit"),
                "ngo_name": a.get("ngo_name"),
                "status": a.get("status"),
                "volunteer_name": a.get("volunteer_name"),
                "tracking_active": bool(rec.get("tracking_active")),
                "waiting_for_volunteer_claim": a.get("status") == DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
                "awaiting_ngo_receipt": a.get("status") == DeliveryLifecycleStatus.DELIVERED.value,
            }
        )
    return {"total_allocations": len(allocs), "allocations": _to_json_safe(summary)}


# ---------------------------------------------------------------------------
# NGO TOOLS
# ---------------------------------------------------------------------------


async def _tool_get_ngo_profile_and_verification(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    prof = await stakeholder_service.get_ngo_profile_response(db, current_user)
    verif = await stakeholder_service.get_ngo_verification_status(db, current_user)
    dash = await stakeholder_service.get_ngo_dashboard(db, current_user)
    p = prof.get("profile") or {}
    return {
        "organization_name": p.get("organization_name"),
        "city": p.get("city"),
        "daily_capacity_meals": p.get("daily_capacity_meals"),
        "storage_facilities": p.get("storage_facilities", []),
        "food_categories_required": p.get("food_categories_required", []),
        "has_coordinates": p.get("latitude") is not None and p.get("longitude") is not None,
        "verification": _to_json_safe(verif.model_dump(mode="json")),
        "dashboard": _to_json_safe(dash.model_dump(mode="json")),
    }


async def _tool_browse_available_food(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    verif = await stakeholder_service.get_ngo_verification_status(db, current_user)
    if verif.verification_status.value != NGOVerificationStatus.APPROVED.value:
        return {
            "approved": False,
            "verification_status": verif.verification_status.value,
            "message": "Your NGO must be APPROVED by an administrator before browsing or claiming surplus food.",
            "available_count": 0,
            "donations": [],
        }

    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    food_category = str(args.get("food_category") or "").strip().upper() or None
    city = str(args.get("city") or "").strip() or None
    search = str(args.get("search") or "").strip() or None

    res = await donation_service.browse_available_donations_for_ngo(
        db, current_user, page=1, limit=25, search=search, food_category=food_category, city=city
    )
    by_category: Dict[str, int] = {}
    urgent_count = 0
    items: List[Dict[str, Any]] = []
    for d in res.items:
        cat = str(d.get("food_category") or "OTHER")
        by_category[cat] = by_category.get(cat, 0) + 1
        hrs = _hours_until(d.get("expires_at"))
        is_urgent = hrs is not None and 0 < hrs <= 6.0
        if is_urgent:
            urgent_count += 1
        mp = d.get("match_preview") or {}
        items.append(
            {
                "id": d.get("id"),
                "food_name": d.get("food_name"),
                "food_category": cat,
                "remaining_quantity": d.get("remaining_quantity"),
                "unit": d.get("unit"),
                "pickup_city": d.get("pickup_city"),
                "storage_requirement": d.get("storage_requirement"),
                "hours_until_expiry": hrs,
                "urgent": is_urgent,
                "match_engine": mp.get("engine"),
                "match_score": mp.get("score"),
                "distance_km": mp.get("distance_km"),
                "match_reasons": mp.get("reasons", [])[:3],
            }
        )
    return {
        "approved": True,
        "available_count": res.total,
        "urgent_expiring_soon_count": urgent_count,
        "category_counts": by_category,
        "donations": _to_json_safe(items[:limit]),
    }


async def _tool_list_my_food_requests(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    status_filter = str(args.get("status_filter") or "").strip().upper() or None
    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    res = await allocation_service.list_ngo_requests(
        db, current_user, page=1, limit=limit, status_filter=status_filter
    )
    items = [
        {
            "request_id": r.get("id"),
            "status": r.get("status"),
            "requested_quantity": r.get("requested_quantity"),
            "urgency": r.get("urgency"),
            "beneficiaries_count": r.get("beneficiaries_count"),
            "food_name": (r.get("donation") or {}).get("food_name"),
            "unit": (r.get("donation") or {}).get("unit"),
            "pickup_city": (r.get("donation") or {}).get("pickup_city"),
            "waiting_on": "Donor approval" if r.get("status") == "PENDING" else r.get("status"),
        }
        for r in res.items
    ]
    return {"total_requests": res.total, "requests": _to_json_safe(items)}


async def _tool_list_ngo_deliveries(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    deliveries = await delivery_service.list_ngo_deliveries(db, current_user)
    items = []
    awaiting_receipt = 0
    for a in deliveries[:limit]:
        st = a.get("status")
        if st == DeliveryLifecycleStatus.DELIVERED.value:
            awaiting_receipt += 1
        rec = a.get("delivery_record") or {}
        items.append(
            {
                "allocation_id": a.get("id"),
                "food_name": a.get("food_name"),
                "allocated_quantity": a.get("allocated_quantity"),
                "unit": a.get("unit"),
                "status": st,
                "volunteer_name": a.get("volunteer_name"),
                "tracking_active": bool(rec.get("tracking_active")),
                "needs_receipt_confirmation": st == DeliveryLifecycleStatus.DELIVERED.value,
                "has_distribution_record": a.get("distribution_record") is not None,
            }
        )
    return {
        "total_deliveries": len(deliveries),
        "awaiting_receipt_confirmation": awaiting_receipt,
        "deliveries": _to_json_safe(items),
    }


async def _tool_get_ngo_demand_forecast(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    summary = await forecaster.forecast_summary(db, current_user)
    return _to_json_safe(summary)


# ---------------------------------------------------------------------------
# VOLUNTEER TOOLS
# ---------------------------------------------------------------------------


async def _tool_get_volunteer_profile_and_summary(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    prof = await stakeholder_service.get_volunteer_profile_response(db, current_user)
    dash = await stakeholder_service.get_volunteer_dashboard(db, current_user)
    p = prof.get("profile") or {}
    return {
        "city": p.get("city"),
        "transportation_type": p.get("transportation_type"),
        "availability_status": p.get("availability_status"),
        "service_radius_km": p.get("service_radius_km"),
        "has_coordinates": p.get("latitude") is not None and p.get("longitude") is not None,
        "dashboard": _to_json_safe(dash.model_dump(mode="json")),
    }


async def _tool_list_open_pickup_tasks(
    db: AsyncIOMotorDatabase, _current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    res = await delivery_service.list_available_tasks_for_volunteer(db, page=1, limit=limit)
    items = [
        {
            "allocation_id": a.get("id"),
            "food_name": a.get("food_name"),
            "allocated_quantity": a.get("allocated_quantity"),
            "unit": a.get("unit"),
            "ngo_name": a.get("ngo_name"),
            "pickup_address": a.get("pickup_address"),
            "pickup_city": a.get("pickup_city"),
            "delivery_address": a.get("delivery_address"),
            "storage_requirement": (a.get("donation") or {}).get("storage_requirement"),
            "hours_until_expiry": _hours_until((a.get("donation") or {}).get("expires_at")),
        }
        for a in res.items
    ]
    return {"open_tasks_count": res.total, "open_tasks": _to_json_safe(items)}


async def _tool_list_my_assigned_tasks(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    status_filter = str(args.get("status_filter") or "").strip().upper() or None
    tasks = await delivery_service.list_volunteer_tasks(db, current_user, status_filter=status_filter)
    limit = _clamp_limit(args.get("limit"), default=8, max_val=15)
    items = []
    for t in tasks[:limit]:
        rec = t.get("delivery_record") or {}
        items.append(
            {
                "task_id": t.get("id"),
                "allocation_id": t.get("allocation_id"),
                "food_name": t.get("food_name"),
                "ngo_name": t.get("ngo_name"),
                "allocated_quantity": t.get("allocated_quantity"),
                "unit": t.get("unit"),
                "status": t.get("status"),
                "pickup_address": t.get("pickup_address"),
                "delivery_address": t.get("delivery_address"),
                "tracking_active": bool(rec.get("tracking_active")),
            }
        )
    return {"assigned_tasks_count": len(tasks), "tasks": _to_json_safe(items)}


# ---------------------------------------------------------------------------
# ADMIN TOOLS (Strictly role == ADMIN)
# ---------------------------------------------------------------------------


async def _tool_get_admin_platform_overview(
    db: AsyncIOMotorDatabase, _current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    dash = await admin_service.get_admin_dashboard(db)
    data = dash.model_dump(mode="json")
    # Strip raw email/phone from registrations list before giving to LLM
    safe_regs = [
        {
            "full_name": u.get("full_name"),
            "role": u.get("role"),
            "account_status": u.get("account_status"),
            "created_at": u.get("created_at"),
        }
        for u in (data.get("recent_registrations") or [])[:5]
    ]
    data["recent_registrations"] = safe_regs
    data["recent_audit_logs"] = (data.get("recent_audit_logs") or [])[:5]
    return _to_json_safe(data)


async def _tool_list_ngo_verifications(
    db: AsyncIOMotorDatabase, _current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    raw_status = str(args.get("status_filter") or "PENDING").strip().upper()
    v_enum: Optional[NGOVerificationStatus] = None
    if raw_status in {"PENDING", "APPROVED", "REJECTED"}:
        v_enum = NGOVerificationStatus(raw_status)
    res = await admin_service.list_ngos_paginated(
        db, page=1, limit=_clamp_limit(args.get("limit"), default=8), verification_status=v_enum
    )
    items = [
        {
            "ngo_id": (row.get("ngo") or {}).get("id"),
            "organization_name": (row.get("ngo") or {}).get("organization_name"),
            "city": (row.get("ngo") or {}).get("city"),
            "verification_status": (row.get("ngo") or {}).get("verification_status"),
            "daily_capacity_meals": (row.get("ngo") or {}).get("daily_capacity_meals"),
            "account_status": (row.get("account") or {}).get("account_status"),
        }
        for row in res.items
    ]
    return {"total": res.total, "filter": raw_status, "ngos": _to_json_safe(items)}


async def _tool_get_platform_redistribution_summary(
    db: AsyncIOMotorDatabase, _current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    donations = await admin_monitoring_service.list_all_donations(db, page=1, limit=5)
    requests_res = await admin_monitoring_service.list_all_requests(db, page=1, limit=5)
    allocs = await admin_monitoring_service.list_all_allocations(db, page=1, limit=5)
    deliveries = await admin_monitoring_service.list_all_deliveries(db, page=1, limit=5)
    pending_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents({"status": "PENDING"})
    unclaimed_allocs = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
        {"status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value}
    )
    live_gps_count = await db[COLLECTIONS["DELIVERY_RECORDS"]].count_documents({"tracking_active": True})
    return {
        "total_donations": donations.total,
        "total_requests": requests_res.total,
        "pending_donor_approval_requests": pending_reqs,
        "total_allocations": allocs.total,
        "allocations_waiting_volunteer": unclaimed_allocs,
        "total_volunteer_tasks": deliveries.total,
        "live_gps_active_deliveries": live_gps_count,
        "latest_donations": _to_json_safe(
            [
                {
                    "food_name": d.get("food_name"),
                    "status": d.get("status"),
                    "remaining_quantity": d.get("remaining_quantity"),
                    "unit": d.get("unit"),
                    "pickup_city": d.get("pickup_city"),
                }
                for d in donations.items
            ]
        ),
    }


async def _tool_get_platform_demand_forecast_summary(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], _args: Dict[str, Any]
) -> Dict[str, Any]:
    summary = await forecaster.forecast_summary(db, current_user)
    summary["ngo_forecasts"] = (summary.get("ngo_forecasts") or [])[:6]
    return _to_json_safe(summary)


# ---------------------------------------------------------------------------
# SHARED SCOPED TOOLS
# ---------------------------------------------------------------------------


async def _tool_get_live_delivery_tracking(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    allocation_id = str(args.get("allocation_id") or "").strip() or None
    role = current_user.get("role")
    user_id = current_user["_id"]

    if allocation_id:
        try:
            status_data = await tracking_service.get_tracking_status(db, current_user, allocation_id)
            return _to_json_safe(status_data)
        except (ForbiddenException, NotFoundException) as exc:
            return {"authorized": False, "error": exc.message}
        except Exception as exc:
            return {"authorized": False, "error": str(exc)}

    active_statuses = [
        DeliveryLifecycleStatus.ASSIGNED.value,
        DeliveryLifecycleStatus.ACCEPTED.value,
        DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
        DeliveryLifecycleStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.IN_TRANSIT.value,
    ]
    role_filter: Dict[str, Any] = {}
    if role == UserRole.DONOR.value:
        role_filter = {"donor_user_id": user_id}
    elif role == UserRole.NGO.value:
        role_filter = {"ngo_user_id": user_id}
    elif role == UserRole.VOLUNTEER.value:
        role_filter = {"volunteer_user_id": user_id}

    active_allocs = (
        await db[COLLECTIONS["ALLOCATIONS"]]
        .find({**role_filter, "status": {"$in": active_statuses}})
        .sort("updated_at", -1)
        .limit(5)
        .to_list(5)
    )
    if not active_allocs:
        return {"active_deliveries_count": 0, "live_gps_count": 0, "active_allocations": []}

    alloc_ids = [a["_id"] for a in active_allocs]
    live_gps_count = await db[COLLECTIONS["DELIVERY_RECORDS"]].count_documents(
        {"allocation_id": {"$in": alloc_ids}, "tracking_active": True}
    )
    latest_status = await tracking_service.get_tracking_status(
        db, current_user, str(active_allocs[0]["_id"])
    )
    return {
        "active_deliveries_count": len(active_allocs),
        "live_gps_count": live_gps_count,
        "latest_tracking": _to_json_safe(latest_status),
    }


async def _tool_get_recommended_ngos_for_my_donation(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    donation_id = str(args.get("donation_id") or "").strip()
    if not donation_id:
        return {"error": "donation_id is required."}
    try:
        rec = await donation_service.get_recommended_ngos_for_donation(db, current_user, donation_id)
        return _to_json_safe(rec)
    except Exception as exc:
        return {"error": getattr(exc, "message", None) or getattr(exc, "detail", None) or str(exc)}


async def _tool_get_ecoshare_guidelines(
    _db: AsyncIOMotorDatabase, _current_user: Dict[str, Any], args: Dict[str, Any]
) -> Dict[str, Any]:
    topic = str(args.get("topic") or "workflow").strip().lower()
    report = forecaster.get_model_metrics_report()
    guides = {
        "workflow": (
            "1) Donor lists surplus food with quantity, expiry, storage, and pickup location. "
            "2) Approved NGOs browse open listings and submit requests. "
            "3) ONLY the Donor approves or rejects incoming NGO requests (creating an Allocation). "
            "4) Volunteers claim open allocations or accept assignments, pick up food, stream live GPS, and mark Delivered. "
            "5) NGO confirms receipt and records beneficiary distribution."
        ),
        "matching": (
            "EcoShare AI uses a transparent rule-based matching engine (rule_based_v1, not a trained ML model). "
            "It scores 0-100 using Haversine km distance when valid coordinates exist (or city match), "
            "food category fit, storage compatibility, NGO capacity, and urgency."
        ),
        "forecasting": (
            f"Stage 8 demand forecasting evaluates next-7-day NGO food demand using {report['selected_model']} "
            f"(Test MAE: {report['selected_model_test_metrics']['mae_kg_per_7d']} kg/7d). "
            "NGOs see their own organization's forecast; Admins see the platform-wide forecast summary."
        ),
        "food_safety": (
            "Donors record available_from, expires_at, dietary_type, and storage_requirement "
            "(AMBIENT, REFRIGERATED, FROZEN, HOT_HOLD). Expired donations are automatically blocked from NGO requests, "
            "and NGOs verify received condition upon delivery."
        ),
        "approvals": (
            "Food requests are approved ONLY by the Donor who created the donation. "
            "NGO organization registration verification is reviewed ONLY by Platform Administrators."
        ),
    }
    return {"topic": topic, "guidance": guides.get(topic, guides["workflow"])}


ALL_ROLES = {
    UserRole.DONOR.value,
    UserRole.NGO.value,
    UserRole.VOLUNTEER.value,
    UserRole.ADMIN.value,
}


TOOL_REGISTRY: Dict[str, ChatbotToolSpec] = {
    # Donor tools
    "get_donor_profile_and_summary": ChatbotToolSpec(
        name="get_donor_profile_and_summary",
        description="Get the authenticated Donor's organization profile summary, dashboard counts, and location readiness.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_get_donor_profile_and_summary,
    ),
    "list_my_donations": ChatbotToolSpec(
        name="list_my_donations",
        description="List the authenticated Donor's surplus food donations with remaining quantity, status, and expiry urgency.",
        parameters={
            "type": "object",
            "properties": {
                "status_filter": {"type": "string", "description": "Optional donation status (e.g. AVAILABLE, REQUESTED, COMPLETED)."},
                "urgent_only": {"type": "boolean", "description": "True to show only listings expiring within 6 hours."},
                "limit": {"type": "integer", "description": "Max items (1-15)."},
            },
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_list_my_donations,
    ),
    "get_pending_ngo_requests_for_my_donations": ChatbotToolSpec(
        name="get_pending_ngo_requests_for_my_donations",
        description="Retrieve NGO requests waiting on the authenticated Donor's approval.",
        parameters={
            "type": "object",
            "properties": {
                "donation_id": {"type": "string", "description": "Optional 24-char donation ID to inspect a specific listing."},
            },
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_get_pending_ngo_requests_for_my_donations,
    ),
    "list_my_allocations_and_deliveries": ChatbotToolSpec(
        name="list_my_allocations_and_deliveries",
        description="List approved allocations and volunteer delivery status for the Donor's donations.",
        parameters={
            "type": "object",
            "properties": {
                "donation_id": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_list_my_allocations_and_deliveries,
    ),
    "get_recommended_ngos_for_my_donation": ChatbotToolSpec(
        name="get_recommended_ngos_for_my_donation",
        description="Get rule-based (rule_based_v1) verified NGO recommendations for a Donor's donation.",
        parameters={
            "type": "object",
            "properties": {"donation_id": {"type": "string"}},
            "required": ["donation_id"],
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_get_recommended_ngos_for_my_donation,
    ),
    # NGO tools
    "get_ngo_profile_and_verification": ChatbotToolSpec(
        name="get_ngo_profile_and_verification",
        description="Get the authenticated NGO's verification status, profile details, and dashboard totals.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.NGO.value},
        executor=_tool_get_ngo_profile_and_verification,
    ),
    "browse_available_food": ChatbotToolSpec(
        name="browse_available_food",
        description="Browse non-expired surplus food donations with remaining quantity, category breakdown, and rule-based match scores.",
        parameters={
            "type": "object",
            "properties": {
                "food_category": {"type": "string"},
                "city": {"type": "string"},
                "search": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
        allowed_roles={UserRole.NGO.value},
        executor=_tool_browse_available_food,
    ),
    "list_my_food_requests": ChatbotToolSpec(
        name="list_my_food_requests",
        description="List food requests submitted by the authenticated NGO.",
        parameters={
            "type": "object",
            "properties": {
                "status_filter": {"type": "string", "description": "Optional status (PENDING, APPROVED, REJECTED, CANCELLED)."},
                "limit": {"type": "integer"},
            },
        },
        allowed_roles={UserRole.NGO.value},
        executor=_tool_list_my_food_requests,
    ),
    "list_ngo_deliveries": ChatbotToolSpec(
        name="list_ngo_deliveries",
        description="List incoming and delivered food shipments for the authenticated NGO, including items needing receipt confirmation.",
        parameters={"type": "object", "properties": {"limit": {"type": "integer"}}},
        allowed_roles={UserRole.NGO.value},
        executor=_tool_list_ngo_deliveries,
    ),
    "get_ngo_demand_forecast": ChatbotToolSpec(
        name="get_ngo_demand_forecast",
        description="Get Stage 8 ML 7-day food demand forecast for the authenticated NGO.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.NGO.value},
        executor=_tool_get_ngo_demand_forecast,
    ),
    # Volunteer tools
    "get_volunteer_profile_and_summary": ChatbotToolSpec(
        name="get_volunteer_profile_and_summary",
        description="Get the authenticated Volunteer's availability, vehicle type, and task counts.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.VOLUNTEER.value},
        executor=_tool_get_volunteer_profile_and_summary,
    ),
    "list_open_pickup_tasks": ChatbotToolSpec(
        name="list_open_pickup_tasks",
        description="List unclaimed pickup allocations ready for a Volunteer to accept.",
        parameters={"type": "object", "properties": {"limit": {"type": "integer"}}},
        allowed_roles={UserRole.VOLUNTEER.value},
        executor=_tool_list_open_pickup_tasks,
    ),
    "list_my_assigned_tasks": ChatbotToolSpec(
        name="list_my_assigned_tasks",
        description="List active and completed delivery tasks assigned to the authenticated Volunteer.",
        parameters={
            "type": "object",
            "properties": {
                "status_filter": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
        allowed_roles={UserRole.VOLUNTEER.value},
        executor=_tool_list_my_assigned_tasks,
    ),
    # Admin tools
    "get_admin_platform_overview": ChatbotToolSpec(
        name="get_admin_platform_overview",
        description="Admin only: get platform user totals, NGO verification breakdown, and recent activity counts.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.ADMIN.value},
        executor=_tool_get_admin_platform_overview,
    ),
    "list_ngo_verifications": ChatbotToolSpec(
        name="list_ngo_verifications",
        description="Admin only: inspect NGO verification applications filtered by PENDING, APPROVED, or REJECTED.",
        parameters={
            "type": "object",
            "properties": {
                "status_filter": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
        allowed_roles={UserRole.ADMIN.value},
        executor=_tool_list_ngo_verifications,
    ),
    "get_platform_redistribution_summary": ChatbotToolSpec(
        name="get_platform_redistribution_summary",
        description="Admin only: get platform-wide donations, requests, allocations, unclaimed tasks, and active GPS deliveries.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.ADMIN.value},
        executor=_tool_get_platform_redistribution_summary,
    ),
    "get_platform_demand_forecast_summary": ChatbotToolSpec(
        name="get_platform_demand_forecast_summary",
        description="Admin only: get Stage 8 ML 7-day demand forecast summary across platform NGOs.",
        parameters={"type": "object", "properties": {}},
        allowed_roles={UserRole.ADMIN.value},
        executor=_tool_get_platform_demand_forecast_summary,
    ),
    # Shared role-scoped tools
    "get_live_delivery_tracking": ChatbotToolSpec(
        name="get_live_delivery_tracking",
        description="Get live GPS delivery tracking state scoped strictly to the authenticated user's authorized deliveries.",
        parameters={
            "type": "object",
            "properties": {"allocation_id": {"type": "string", "description": "Optional specific allocation ID."}},
        },
        allowed_roles=ALL_ROLES,
        executor=_tool_get_live_delivery_tracking,
    ),
    "get_ecoshare_guidelines": ChatbotToolSpec(
        name="get_ecoshare_guidelines",
        description="Retrieve verified EcoShare platform rules for workflow, rule_based_v1 matching, Stage 8 forecasting, food safety, or approvals.",
        parameters={
            "type": "object",
            "properties": {
                "topic": {
                    "type": "string",
                    "enum": ["workflow", "matching", "forecasting", "food_safety", "approvals"],
                }
            },
        },
        allowed_roles=ALL_ROLES,
        executor=_tool_get_ecoshare_guidelines,
    ),
    # Confirmation-gated action proposal tools (never mutate until user clicks Confirm)
    "propose_approve_request": ChatbotToolSpec(
        name="propose_approve_request",
        description="Donor only: prepare a confirmation proposal to approve a pending NGO food request without executing yet.",
        parameters={
            "type": "object",
            "properties": {
                "request_id": {"type": "string", "description": "MongoDB ID of the pending donation request."},
                "allocated_quantity": {"type": "number", "description": "Optional partial or full quantity to allocate."},
                "notes": {"type": "string"},
            },
            "required": ["request_id"],
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_propose_approve_request,
    ),
    "propose_reject_request": ChatbotToolSpec(
        name="propose_reject_request",
        description="Donor only: prepare a confirmation proposal to reject a pending NGO food request.",
        parameters={
            "type": "object",
            "properties": {
                "request_id": {"type": "string"},
                "reason": {"type": "string"},
            },
            "required": ["request_id"],
        },
        allowed_roles={UserRole.DONOR.value},
        executor=_tool_propose_reject_request,
    ),
    "propose_create_food_request": ChatbotToolSpec(
        name="propose_create_food_request",
        description="Verified NGO only: prepare a confirmation proposal to submit a request for an available food donation.",
        parameters={
            "type": "object",
            "properties": {
                "donation_id": {"type": "string"},
                "requested_quantity": {"type": "number"},
                "urgency": {"type": "string", "enum": ["LOW", "MEDIUM", "HIGH", "CRITICAL"]},
                "beneficiaries_count": {"type": "integer"},
                "notes": {"type": "string"},
            },
            "required": ["donation_id"],
        },
        allowed_roles={UserRole.NGO.value},
        executor=_tool_propose_create_food_request,
    ),
    "propose_set_volunteer_availability": ChatbotToolSpec(
        name="propose_set_volunteer_availability",
        description="Volunteer only: prepare a confirmation proposal to change volunteer dispatch availability.",
        parameters={
            "type": "object",
            "properties": {
                "availability_status": {"type": "string", "enum": ["AVAILABLE", "BUSY", "UNAVAILABLE"]},
            },
            "required": ["availability_status"],
        },
        allowed_roles={UserRole.VOLUNTEER.value},
        executor=_tool_propose_set_volunteer_availability,
    ),
    "propose_accept_volunteer_task": ChatbotToolSpec(
        name="propose_accept_volunteer_task",
        description="Volunteer only: prepare a confirmation proposal to accept an open food rescue pickup allocation.",
        parameters={
            "type": "object",
            "properties": {
                "allocation_id": {"type": "string"},
            },
            "required": ["allocation_id"],
        },
        allowed_roles={UserRole.VOLUNTEER.value},
        executor=_tool_propose_accept_volunteer_task,
    ),
}


def get_openai_tools_for_role(role: str) -> List[Dict[str, Any]]:
    """Return ONLY OpenAI tool schemas authorized for the authenticated JWT role."""
    return [
        spec.to_openai_schema()
        for spec in TOOL_REGISTRY.values()
        if role in spec.allowed_roles
    ]


async def execute_tool_call(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    tool_name: str,
    raw_args: str | Dict[str, Any] | None,
) -> Dict[str, Any]:
    """Safely validate role, parse arguments, and run one read-only tool."""
    role = str(current_user.get("role") or "")
    spec = TOOL_REGISTRY.get(tool_name)
    if not spec:
        return {"error": f"Unknown tool '{tool_name}'."}
    if role not in spec.allowed_roles:
        return {"error": f"Access denied: tool '{tool_name}' is not permitted for role '{role}'."}

    parsed_args: Dict[str, Any] = {}
    if isinstance(raw_args, dict):
        parsed_args = raw_args
    elif isinstance(raw_args, str) and raw_args.strip():
        try:
            loaded = json.loads(raw_args)
            if isinstance(loaded, dict):
                parsed_args = loaded
        except ValueError:
            parsed_args = {}

    try:
        return await spec.executor(db, current_user, parsed_args)
    except Exception as exc:
        logger.warning("EcoBot tool %s failed for role %s: %s", tool_name, role, type(exc).__name__)
        return {
            "error": (
                getattr(exc, "message", None)
                or getattr(exc, "detail", None)
                or str(exc)
                or "Failed to fetch records."
            )
        }
