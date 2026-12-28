"""Server-side routing cache (OSRM + Haversine fallback), geofence detection, and SLA evaluation."""

from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.services.matching_service import _haversine_km

logger = logging.getLogger(__name__)

_ROUTE_CACHE_TTL_SECONDS = 45.0
_MAX_CACHE_ENTRIES = 256
_SCOOTER_AVG_KMH = 24.0
_ROAD_DETOUR_FACTOR = 1.25
GEOFENCE_ARRIVAL_RADIUS_M = 150.0
SLA_MAX_TRANSIT_MINUTES = 90.0

PRE_PICKUP_STATUSES = {
    "ASSIGNMENT_PENDING",
    "ASSIGNED",
    "ACCEPTED",
    "PICKUP_IN_PROGRESS",
}

ACTIVE_IN_TRANSIT_STATUSES = {
    "PICKED_UP",
    "IN_TRANSIT",
}

# In-process TTL cache: key -> (expires_monotonic, route_payload)
_route_cache: Dict[Tuple[float, float, float, float], Tuple[float, Dict[str, Any]]] = {}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def clear_route_cache() -> None:
    """Clear in-process route cache (useful in automated tests)."""
    _route_cache.clear()


def compute_haversine_fallback_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> Dict[str, Any]:
    """Compute straight-line detour-adjusted route metrics when OSRM is unavailable."""
    straight_km = _haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    road_km = round(straight_km * _ROAD_DETOUR_FACTOR, 2)
    eta_minutes = max(1, round((road_km / _SCOOTER_AVG_KMH) * 60.0)) if road_km > 0 else 1
    return {
        "distance_km": road_km,
        "eta_minutes": int(eta_minutes),
        "route_source": "haversine_fallback",
        "geometry": [
            [float(origin_lat), float(origin_lng)],
            [float(dest_lat), float(dest_lng)],
        ],
    }


async def _fetch_osrm_route(url: str) -> Dict[str, Any]:
    async with httpx.AsyncClient(timeout=httpx.Timeout(4.5, connect=2.5)) as client:
        resp = await client.get(url)
    if resp.status_code != 200:
        raise RuntimeError(f"OSRM HTTP {resp.status_code}")
    return resp.json()


async def compute_leg_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> Dict[str, Any]:
    """Fetch road route from OSRM with short-TTL cache and Haversine fallback."""
    cache_key = (
        round(float(origin_lat), 4),
        round(float(origin_lng), 4),
        round(float(dest_lat), 4),
        round(float(dest_lng), 4),
    )
    now_mono = time.monotonic()
    cached = _route_cache.get(cache_key)
    if cached and cached[0] > now_mono:
        return dict(cached[1])

    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{origin_lng},{origin_lat};{dest_lng},{dest_lat}"
        f"?overview=full&geometries=geojson"
    )
    result: Optional[Dict[str, Any]] = None
    try:
        data = await _fetch_osrm_route(url)
        routes = data.get("routes") if isinstance(data, dict) else None
        if isinstance(routes, list) and routes:
            best = routes[0] or {}
            coords = (best.get("geometry") or {}).get("coordinates")
            dist_m = best.get("distance")
            dur_s = best.get("duration")
            if isinstance(coords, list) and len(coords) >= 2 and dist_m is not None and dur_s is not None:
                latlngs: List[List[float]] = [
                    [float(pt[1]), float(pt[0])]
                    for pt in coords
                    if isinstance(pt, (list, tuple)) and len(pt) >= 2
                ]
                if len(latlngs) >= 2:
                    result = {
                        "distance_km": round(float(dist_m) / 1000.0, 2),
                        "eta_minutes": max(1, round(float(dur_s) / 60.0)),
                        "route_source": "osrm",
                        "geometry": latlngs,
                    }
    except Exception as exc:
        logger.debug("OSRM route lookup fell back to Haversine (%s).", type(exc).__name__)

    if result is None:
        result = compute_haversine_fallback_route(origin_lat, origin_lng, dest_lat, dest_lng)

    if len(_route_cache) >= _MAX_CACHE_ENTRIES:
        _route_cache.clear()
    _route_cache[cache_key] = (now_mono + _ROUTE_CACHE_TTL_SECONDS, result)
    return dict(result)


def evaluate_geofence_and_sla(
    *,
    delivery_status: str,
    volunteer_loc: Optional[Dict[str, Any]],
    pickup_coords: Optional[Dict[str, float]],
    destination_coords: Optional[Dict[str, float]],
    tracking_started_at: Optional[datetime],
    expires_at: Optional[datetime],
    eta_minutes: Optional[int] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Evaluate pickup/NGO geofence proximity (<=150m) and food-spoilage/transit SLA."""
    ref_now = _ensure_utc(now) if now else datetime.now(timezone.utc)
    pickup_dist_m: Optional[float] = None
    dest_dist_m: Optional[float] = None
    geofence_status = "EN_ROUTE"

    if volunteer_loc and volunteer_loc.get("latitude") is not None and volunteer_loc.get("longitude") is not None:
        v_lat = float(volunteer_loc["latitude"])
        v_lng = float(volunteer_loc["longitude"])
        if pickup_coords:
            pickup_dist_m = round(
                _haversine_km(v_lat, v_lng, float(pickup_coords["lat"]), float(pickup_coords["lng"])) * 1000.0,
                1,
            )
        if destination_coords:
            dest_dist_m = round(
                _haversine_km(
                    v_lat, v_lng, float(destination_coords["lat"]), float(destination_coords["lng"])
                )
                * 1000.0,
                1,
            )

        if delivery_status in PRE_PICKUP_STATUSES and pickup_dist_m is not None and pickup_dist_m <= GEOFENCE_ARRIVAL_RADIUS_M:
            geofence_status = "AT_PICKUP"
        elif (
            delivery_status in ACTIVE_IN_TRANSIT_STATUSES
            and dest_dist_m is not None
            and dest_dist_m <= GEOFENCE_ARRIVAL_RADIUS_M
        ):
            geofence_status = "AT_NGO"
    elif delivery_status in {"DELIVERED", "RECEIVED", "DISTRIBUTED"}:
        geofence_status = "AT_NGO"

    sla_status = "ON_TIME"
    delay_alert = False
    delay_reason: Optional[str] = None

    if expires_at is not None and delivery_status not in {"DELIVERED", "RECEIVED", "DISTRIBUTED", "CANCELLED", "FAILED"}:
        exp_utc = _ensure_utc(expires_at)
        projected_arrival = ref_now + timedelta(minutes=int(eta_minutes or 0))
        if ref_now > exp_utc:
            sla_status = "OVERDUE"
            delay_alert = True
            delay_reason = "Donation freshness window has elapsed while delivery is still active."
        elif eta_minutes is not None and projected_arrival > exp_utc:
            sla_status = "EXPIRING_RISK"
            delay_alert = True
            delay_reason = "Estimated arrival exceeds donation expiry window."

    if not delay_alert and tracking_started_at is not None and delivery_status not in {
        "DELIVERED",
        "RECEIVED",
        "DISTRIBUTED",
        "CANCELLED",
        "FAILED",
    }:
        elapsed_min = (ref_now - _ensure_utc(tracking_started_at)).total_seconds() / 60.0
        if elapsed_min > SLA_MAX_TRANSIT_MINUTES:
            sla_status = "DELAYED"
            delay_alert = True
            delay_reason = f"Active transit exceeded {int(SLA_MAX_TRANSIT_MINUTES)} minutes."

    return {
        "geofence_status": geofence_status,
        "pickup_distance_m": pickup_dist_m,
        "destination_distance_m": dest_dist_m,
        "sla_status": sla_status,
        "delay_alert": delay_alert,
        "delay_reason": delay_reason,
    }
