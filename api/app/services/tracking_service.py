"""Real-time GPS delivery tracking service (Phase 1 — REST & MongoDB persistence)."""

from datetime import datetime, timezone
from typing import Any, Dict, List

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import (
    BadRequestException,
    ForbiddenException,
    NotFoundException,
)
from app.core.rate_limiter import SlidingWindowRateLimiter
from app.db.collections import COLLECTIONS
from app.models.common import UserRole, utc_now
from app.models.redistribution import DeliveryLifecycleStatus
from app.schemas.redistribution import TrackingLocationPayload
from app.services import routing_service
from app.services.auth_service import serialize_profile
from app.services.stakeholder_service import create_notification
from app.services.ws_manager import ws_manager

MAX_HISTORY_POINTS = 200
MAX_STALE_SECONDS = 900  # 15 minutes
MAX_FUTURE_SKEW_SECONDS = 120  # 2 minutes
TRACKING_RATE_LIMIT_REQUESTS = 30
TRACKING_RATE_LIMIT_WINDOW_SECONDS = 60

tracking_rate_limiter = SlidingWindowRateLimiter()

_ACTIVE_TRACKABLE_STATUSES = {
    DeliveryLifecycleStatus.ASSIGNED.value,
    DeliveryLifecycleStatus.ACCEPTED.value,
    DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
    DeliveryLifecycleStatus.PICKED_UP.value,
    DeliveryLifecycleStatus.IN_TRANSIT.value,
}


def _validate_oid(raw_id: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise BadRequestException(f"Invalid {label}.")
    return ObjectId(raw_id)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


async def _get_allocation_and_task(
    db: AsyncIOMotorDatabase, allocation_id: str
) -> tuple[Dict[str, Any], Dict[str, Any]]:
    alloc_oid = _validate_oid(allocation_id, "allocation ID")
    alloc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"_id": alloc_oid})
    if not alloc:
        raise NotFoundException("Allocation not found.")
    task = await db[COLLECTIONS["VOLUNTEER_TASKS"]].find_one({"allocation_id": alloc_oid})
    if not task:
        raise NotFoundException("Volunteer delivery task not found for this allocation.")
    return alloc, task


def _authorize_viewer(actor_user: Dict[str, Any], alloc: Dict[str, Any]) -> None:
    role = actor_user.get("role")
    uid = actor_user["_id"]
    if role == UserRole.ADMIN.value:
        return
    if role == UserRole.VOLUNTEER.value and alloc.get("volunteer_user_id") == uid:
        return
    if role == UserRole.DONOR.value and alloc.get("donor_user_id") == uid:
        return
    if role == UserRole.NGO.value and alloc.get("ngo_user_id") == uid:
        return
    raise ForbiddenException("You are not authorized to view tracking for this delivery.")


async def start_tracking(
    db: AsyncIOMotorDatabase,
    volunteer_user: Dict[str, Any],
    allocation_id: str,
) -> Dict[str, Any]:
    alloc, task = await _get_allocation_and_task(db, allocation_id)
    if alloc.get("volunteer_user_id") != volunteer_user["_id"]:
        raise ForbiddenException("Only the assigned volunteer can start delivery tracking.")
    if alloc.get("status") not in _ACTIVE_TRACKABLE_STATUSES:
        raise BadRequestException(
            f"Tracking cannot start for delivery in status '{alloc.get('status')}'."
        )

    now = utc_now()
    existing = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"task_id": task["_id"]})
    if existing and existing.get("tracking_active") is True:
        return serialize_profile(existing) or {}

    updated = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one_and_update(
        {"task_id": task["_id"]},
        {
            "$set": {
                "allocation_id": alloc["_id"],
                "donation_id": alloc["donation_id"],
                "volunteer_user_id": volunteer_user["_id"],
                "ngo_profile_id": alloc["ngo_profile_id"],
                "tracking_active": True,
                "tracking_started_at": now,
                "tracking_stopped_at": None,
                "tracking_stop_reason": None,
                "updated_at": now,
            },
            "$setOnInsert": {
                "task_id": task["_id"],
                "status": task.get("status"),
                "created_at": now,
            },
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    serialized = serialize_profile(updated) or {}
    await ws_manager.broadcast(
        allocation_id,
        {
            "type": "tracking_started",
            "allocation_id": allocation_id,
            "tracking_active": True,
            "tracking_started_at": now.isoformat(),
        },
    )
    return serialized


async def submit_location(
    db: AsyncIOMotorDatabase,
    volunteer_user: Dict[str, Any],
    allocation_id: str,
    payload: TrackingLocationPayload,
) -> Dict[str, Any]:
    alloc, task = await _get_allocation_and_task(db, allocation_id)
    if alloc.get("volunteer_user_id") != volunteer_user["_id"]:
        raise ForbiddenException("Only the assigned volunteer can submit GPS locations.")
    if alloc.get("status") not in _ACTIVE_TRACKABLE_STATUSES:
        raise BadRequestException(
            f"Location updates are not allowed in delivery status '{alloc.get('status')}'."
        )

    rate_key = f"{volunteer_user['_id']}:{allocation_id}"
    tracking_rate_limiter.check(
        key=rate_key,
        max_requests=TRACKING_RATE_LIMIT_REQUESTS,
        window_seconds=TRACKING_RATE_LIMIT_WINDOW_SECONDS,
    )

    delivery_rec = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"task_id": task["_id"]})
    if not delivery_rec or not delivery_rec.get("tracking_active"):
        raise BadRequestException("Tracking session is not active. Start tracking first.")

    now = utc_now()
    recorded_at = _ensure_utc(payload.recorded_at) if payload.recorded_at else now
    age_seconds = (now - recorded_at).total_seconds()
    if age_seconds > MAX_STALE_SECONDS:
        raise BadRequestException("GPS location update is too stale (older than 15 minutes).")
    if age_seconds < -MAX_FUTURE_SKEW_SECONDS:
        raise BadRequestException("GPS recorded_at timestamp cannot be far in the future.")

    latest = delivery_rec.get("latest_location")
    if latest:
        prev_lat = float(latest.get("latitude", 0.0))
        prev_lon = float(latest.get("longitude", 0.0))
        prev_rec = latest.get("recorded_at")
        same_coords = abs(prev_lat - payload.latitude) < 1e-6 and abs(prev_lon - payload.longitude) < 1e-6
        if same_coords and prev_rec:
            prev_utc = _ensure_utc(prev_rec)
            if prev_utc >= recorded_at or abs((recorded_at - prev_utc).total_seconds()) < 1.0:
                return {
                    "allocation_id": allocation_id,
                    "tracking_active": True,
                    "duplicate_ignored": True,
                    "latest_location": latest,
                }

    location_point = {
        "latitude": float(payload.latitude),
        "longitude": float(payload.longitude),
        "accuracy_m": payload.accuracy_m,
        "heading": payload.heading,
        "speed_mps": payload.speed_mps,
        "recorded_at": recorded_at,
        "server_received_at": now,
    }

    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": alloc["donation_id"]})
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": alloc["ngo_profile_id"]})
    pickup_coords = (
        {"lat": float(donation["latitude"]), "lng": float(donation["longitude"])}
        if donation and donation.get("latitude") is not None and donation.get("longitude") is not None
        else None
    )
    dest_coords = (
        {"lat": float(ngo_profile["latitude"]), "lng": float(ngo_profile["longitude"])}
        if ngo_profile and ngo_profile.get("latitude") is not None and ngo_profile.get("longitude") is not None
        else None
    )
    geo_sla = routing_service.evaluate_geofence_and_sla(
        delivery_status=str(alloc.get("status") or ""),
        volunteer_loc=location_point,
        pickup_coords=pickup_coords,
        destination_coords=dest_coords,
        tracking_started_at=delivery_rec.get("tracking_started_at"),
        expires_at=donation.get("expires_at") if donation else None,
        eta_minutes=delivery_rec.get("route_eta_minutes"),
        now=now,
    )

    update_fields: Dict[str, Any] = {
        "latest_location": location_point,
        "geofence_status": geo_sla["geofence_status"],
        "sla_status": geo_sla["sla_status"],
        "delay_alert": geo_sla["delay_alert"],
        "delay_reason": geo_sla["delay_reason"],
        "updated_at": now,
    }
    prev_geofence = delivery_rec.get("geofence_status")
    if geo_sla["geofence_status"] == "AT_PICKUP" and not delivery_rec.get("arrived_pickup_at"):
        update_fields["arrived_pickup_at"] = now
    if geo_sla["geofence_status"] == "AT_NGO" and not delivery_rec.get("arrived_drop_at"):
        update_fields["arrived_drop_at"] = now

    await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
        {"task_id": task["_id"]},
        {"$set": update_fields},
    )

    history_doc = {
        "allocation_id": alloc["_id"],
        "task_id": task["_id"],
        "volunteer_user_id": volunteer_user["_id"],
        **location_point,
    }
    await db[COLLECTIONS["DELIVERY_LOCATIONS"]].insert_one(history_doc)

    # Enforce bounded retention (keep at most MAX_HISTORY_POINTS newest points per delivery)
    overflow_cursor = (
        db[COLLECTIONS["DELIVERY_LOCATIONS"]]
        .find({"allocation_id": alloc["_id"]}, {"_id": 1})
        .sort("recorded_at", -1)
        .skip(MAX_HISTORY_POINTS)
    )
    overflow_ids = [doc["_id"] async for doc in overflow_cursor]
    if overflow_ids:
        await db[COLLECTIONS["DELIVERY_LOCATIONS"]].delete_many({"_id": {"$in": overflow_ids}})

    response_payload = {
        "allocation_id": allocation_id,
        "tracking_active": True,
        "duplicate_ignored": False,
        "geofence_status": geo_sla["geofence_status"],
        "sla_status": geo_sla["sla_status"],
        "delay_alert": geo_sla["delay_alert"],
        "delay_reason": geo_sla["delay_reason"],
        "latest_location": {
            **location_point,
            "recorded_at": recorded_at.isoformat(),
            "server_received_at": now.isoformat(),
        },
    }
    await ws_manager.broadcast(
        allocation_id,
        {
            "type": "location_update",
            "allocation_id": allocation_id,
            "latest_location": response_payload["latest_location"],
            "geofence_status": geo_sla["geofence_status"],
            "sla_status": geo_sla["sla_status"],
            "delay_alert": geo_sla["delay_alert"],
            "delay_reason": geo_sla["delay_reason"],
        },
    )
    if geo_sla["geofence_status"] in {"AT_PICKUP", "AT_NGO"} and geo_sla["geofence_status"] != prev_geofence:
        await ws_manager.broadcast(
            allocation_id,
            {
                "type": "geofence_event",
                "allocation_id": allocation_id,
                "geofence_status": geo_sla["geofence_status"],
                "arrived_at": now.isoformat(),
            },
        )
        if geo_sla["geofence_status"] == "AT_PICKUP" and not delivery_rec.get("arrived_pickup_notified"):
            await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
                {"task_id": task["_id"]}, {"$set": {"arrived_pickup_notified": True}}
            )
            await create_notification(
                db,
                recipient_user_id=alloc["donor_user_id"],
                title="Volunteer arrived at pickup",
                message=f"Volunteer arrived near pickup for {alloc.get('food_name', 'donation')}.",
                category="DELIVERY",
            )
        elif geo_sla["geofence_status"] == "AT_NGO" and not delivery_rec.get("arrived_drop_notified"):
            await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
                {"task_id": task["_id"]}, {"$set": {"arrived_drop_notified": True}}
            )
            await create_notification(
                db,
                recipient_user_id=alloc["ngo_user_id"],
                title="Volunteer arriving at NGO",
                message=f"Delivery for {alloc.get('food_name', 'donation')} arrived within 150m of your NGO.",
                category="DELIVERY",
            )

    if geo_sla["delay_alert"] and not delivery_rec.get("delay_alert_sent"):
        await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
            {"task_id": task["_id"]}, {"$set": {"delay_alert_sent": True}}
        )
        await ws_manager.broadcast(
            allocation_id,
            {
                "type": "delay_alert",
                "allocation_id": allocation_id,
                "sla_status": geo_sla["sla_status"],
                "delay_reason": geo_sla["delay_reason"],
            },
        )
    return response_payload


async def stop_tracking(
    db: AsyncIOMotorDatabase,
    actor_user: Dict[str, Any],
    allocation_id: str,
    reason: str = "Delivery tracking stopped",
) -> Dict[str, Any]:
    alloc, task = await _get_allocation_and_task(db, allocation_id)
    is_admin = actor_user.get("role") == UserRole.ADMIN.value
    is_assigned_vol = (
        actor_user.get("role") == UserRole.VOLUNTEER.value
        and alloc.get("volunteer_user_id") == actor_user["_id"]
    )
    if not (is_admin or is_assigned_vol):
        raise ForbiddenException("Only the assigned volunteer or an admin can stop tracking.")

    now = utc_now()
    reason_text = reason.strip() or "Delivery tracking stopped"
    updated = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one_and_update(
        {"task_id": task["_id"]},
        {
            "$set": {
                "tracking_active": False,
                "tracking_stopped_at": now,
                "tracking_stop_reason": reason_text,
                "updated_at": now,
            },
            "$setOnInsert": {
                "allocation_id": alloc["_id"],
                "donation_id": alloc["donation_id"],
                "volunteer_user_id": alloc.get("volunteer_user_id"),
                "ngo_profile_id": alloc["ngo_profile_id"],
                "task_id": task["_id"],
                "created_at": now,
            },
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    serialized = serialize_profile(updated) or {}
    await ws_manager.broadcast(
        allocation_id,
        {
            "type": "tracking_stopped",
            "allocation_id": allocation_id,
            "tracking_active": False,
            "tracking_stopped_at": now.isoformat(),
            "reason": reason_text,
        },
    )
    return serialized


async def get_tracking_status(
    db: AsyncIOMotorDatabase,
    actor_user: Dict[str, Any],
    allocation_id: str,
) -> Dict[str, Any]:
    alloc, task = await _get_allocation_and_task(db, allocation_id)
    _authorize_viewer(actor_user, alloc)

    delivery_rec = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"task_id": task["_id"]})
    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": alloc["donation_id"]})
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": alloc["ngo_profile_id"]})
    vol_profile = (
        await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one({"user_id": alloc["volunteer_user_id"]})
        if alloc.get("volunteer_user_id")
        else None
    )
    gps_pings_count = await db[COLLECTIONS["DELIVERY_LOCATIONS"]].count_documents(
        {"allocation_id": alloc["_id"]}
    )

    pickup_coords = None
    if donation and donation.get("latitude") is not None and donation.get("longitude") is not None:
        pickup_coords = {
            "lat": float(donation["latitude"]),
            "lng": float(donation["longitude"]),
            "label": f"Pickup: {alloc.get('pickup_address') or alloc.get('pickup_city') or 'Donor'}",
        }

    destination_coords = None
    if ngo_profile and ngo_profile.get("latitude") is not None and ngo_profile.get("longitude") is not None:
        destination_coords = {
            "lat": float(ngo_profile["latitude"]),
            "lng": float(ngo_profile["longitude"]),
            "label": f"Drop: {alloc.get('ngo_name') or ngo_profile.get('organization_name') or 'NGO'}",
        }

    return {
        "allocation_id": str(alloc["_id"]),
        "task_id": str(task["_id"]),
        "donation_id": str(alloc["donation_id"]),
        "delivery_status": alloc.get("status"),
        "food_name": alloc.get("food_name"),
        "allocated_quantity": alloc.get("allocated_quantity"),
        "unit": alloc.get("unit"),
        "quantity_kg": alloc.get("quantity_kg"),
        "ngo_name": alloc.get("ngo_name"),
        "pickup_address": alloc.get("pickup_address"),
        "delivery_address": alloc.get("delivery_address") or (ngo_profile.get("address") if ngo_profile else None),
        "pickup_coords": pickup_coords,
        "destination_coords": destination_coords,
        "volunteer_user_id": str(alloc["volunteer_user_id"]) if alloc.get("volunteer_user_id") else None,
        "volunteer_name": alloc.get("volunteer_name"),
        "volunteer_vehicle": vol_profile.get("transportation_type") if vol_profile else None,
        "gps_pings_count": int(gps_pings_count),
        "picked_up_at": delivery_rec.get("picked_up_at") if delivery_rec else None,
        "delivered_at": delivery_rec.get("delivered_at") if delivery_rec else None,
        "tracking_active": bool(delivery_rec.get("tracking_active")) if delivery_rec else False,
        "tracking_started_at": delivery_rec.get("tracking_started_at") if delivery_rec else None,
        "tracking_stopped_at": delivery_rec.get("tracking_stopped_at") if delivery_rec else None,
        "tracking_stop_reason": delivery_rec.get("tracking_stop_reason") if delivery_rec else None,
        "latest_location": delivery_rec.get("latest_location") if delivery_rec else None,
        "geofence_status": delivery_rec.get("geofence_status", "EN_ROUTE") if delivery_rec else "EN_ROUTE",
        "arrived_pickup_at": delivery_rec.get("arrived_pickup_at") if delivery_rec else None,
        "arrived_drop_at": delivery_rec.get("arrived_drop_at") if delivery_rec else None,
        "sla_status": delivery_rec.get("sla_status", "ON_TIME") if delivery_rec else "ON_TIME",
        "delay_alert": bool(delivery_rec.get("delay_alert")) if delivery_rec else False,
        "delay_reason": delivery_rec.get("delay_reason") if delivery_rec else None,
    }


async def get_delivery_route(
    db: AsyncIOMotorDatabase,
    actor_user: Dict[str, Any],
    allocation_id: str,
) -> Dict[str, Any]:
    """Compute leg-aware OSRM route (or Haversine fallback), geofence state, and SLA status."""
    alloc, task = await _get_allocation_and_task(db, allocation_id)
    _authorize_viewer(actor_user, alloc)

    delivery_rec = await db[COLLECTIONS["DELIVERY_RECORDS"]].find_one({"task_id": task["_id"]})
    donation = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": alloc["donation_id"]})
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": alloc["ngo_profile_id"]})

    pickup_coords = (
        {"lat": float(donation["latitude"]), "lng": float(donation["longitude"])}
        if donation and donation.get("latitude") is not None and donation.get("longitude") is not None
        else None
    )
    dest_coords = (
        {"lat": float(ngo_profile["latitude"]), "lng": float(ngo_profile["longitude"])}
        if ngo_profile and ngo_profile.get("latitude") is not None and ngo_profile.get("longitude") is not None
        else None
    )
    latest_loc = delivery_rec.get("latest_location") if delivery_rec else None
    delivery_status = str(alloc.get("status") or "")
    is_pre_pickup = delivery_status in routing_service.PRE_PICKUP_STATUSES

    origin = (
        {"lat": float(latest_loc["latitude"]), "lng": float(latest_loc["longitude"])}
        if latest_loc and latest_loc.get("latitude") is not None and latest_loc.get("longitude") is not None
        else pickup_coords
    )
    target = (
        pickup_coords
        if is_pre_pickup and latest_loc and pickup_coords
        else (dest_coords or pickup_coords)
    )
    leg_label = (
        "to Pickup"
        if is_pre_pickup and pickup_coords and latest_loc
        else ("to NGO" if dest_coords else "to Target")
    )

    if not origin or not target:
        geo_sla = routing_service.evaluate_geofence_and_sla(
            delivery_status=delivery_status,
            volunteer_loc=latest_loc,
            pickup_coords=pickup_coords,
            destination_coords=dest_coords,
            tracking_started_at=delivery_rec.get("tracking_started_at") if delivery_rec else None,
            expires_at=donation.get("expires_at") if donation else None,
            eta_minutes=None,
        )
        return {
            "allocation_id": str(alloc["_id"]),
            "available": False,
            "leg_label": leg_label,
            "distance_km": None,
            "eta_minutes": None,
            "route_source": None,
            "geometry": [],
            **geo_sla,
        }

    route = await routing_service.compute_leg_route(
        origin["lat"], origin["lng"], target["lat"], target["lng"]
    )
    now = utc_now()
    geo_sla = routing_service.evaluate_geofence_and_sla(
        delivery_status=delivery_status,
        volunteer_loc=latest_loc,
        pickup_coords=pickup_coords,
        destination_coords=dest_coords,
        tracking_started_at=delivery_rec.get("tracking_started_at") if delivery_rec else None,
        expires_at=donation.get("expires_at") if donation else None,
        eta_minutes=route["eta_minutes"],
        now=now,
    )

    if delivery_rec:
        await db[COLLECTIONS["DELIVERY_RECORDS"]].update_one(
            {"task_id": task["_id"]},
            {
                "$set": {
                    "route_distance_km": route["distance_km"],
                    "route_eta_minutes": route["eta_minutes"],
                    "route_source": route["route_source"],
                    "geofence_status": geo_sla["geofence_status"],
                    "sla_status": geo_sla["sla_status"],
                    "delay_alert": geo_sla["delay_alert"],
                    "delay_reason": geo_sla["delay_reason"],
                    "updated_at": now,
                }
            },
        )

    return {
        "allocation_id": str(alloc["_id"]),
        "available": True,
        "leg_label": leg_label,
        **route,
        **geo_sla,
    }


async def get_tracking_history(
    db: AsyncIOMotorDatabase,
    actor_user: Dict[str, Any],
    allocation_id: str,
    *,
    limit: int = 100,
) -> Dict[str, Any]:
    alloc, _task = await _get_allocation_and_task(db, allocation_id)
    _authorize_viewer(actor_user, alloc)

    safe_limit = max(1, min(limit, MAX_HISTORY_POINTS))
    cursor = (
        db[COLLECTIONS["DELIVERY_LOCATIONS"]]
        .find({"allocation_id": alloc["_id"]})
        .sort("recorded_at", -1)
        .limit(safe_limit)
    )
    points: List[Dict[str, Any]] = [serialize_profile(doc) or {} async for doc in cursor]
    return {
        "allocation_id": str(alloc["_id"]),
        "count": len(points),
        "max_retained_points": MAX_HISTORY_POINTS,
        "points": points,
    }
