"""Transparent rule-based matching and prioritization service (Phase 3-5).

Note: This is an explainable rule-based scoring engine (not a trained ML model).
It is isolated behind this service boundary so a trained scikit-learn model can
replace or augment `score_ngo_match` in a later phase without changing callers.
"""

import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_expiry_urgency(expires_at: datetime, now: Optional[datetime] = None) -> Dict[str, Any]:
    """Classify food expiry urgency for prioritization."""
    ref = now or datetime.now(timezone.utc)
    hours_left = (_ensure_utc(expires_at) - ref).total_seconds() / 3600.0
    if hours_left <= 0:
        return {"hours_remaining": 0.0, "priority_tier": "EXPIRED", "urgency_points": 0}
    if hours_left <= 6:
        return {"hours_remaining": round(hours_left, 1), "priority_tier": "CRITICAL", "urgency_points": 20}
    if hours_left <= 24:
        return {"hours_remaining": round(hours_left, 1), "priority_tier": "HIGH", "urgency_points": 14}
    if hours_left <= 72:
        return {"hours_remaining": round(hours_left, 1), "priority_tier": "MEDIUM", "urgency_points": 8}
    return {"hours_remaining": round(hours_left, 1), "priority_tier": "STANDARD", "urgency_points": 4}


def score_ngo_match(
    *,
    donation: Dict[str, Any],
    ngo_profile: Dict[str, Any],
    request_doc: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute a deterministic 0-100 rule-based compatibility score and reasons."""
    score = 0
    reasons: List[str] = []

    # 1. Geographic proximity / city match (up to 30 pts)
    d_lat, d_lon = donation.get("latitude"), donation.get("longitude")
    n_lat, n_lon = ngo_profile.get("latitude"), ngo_profile.get("longitude")
    d_city = (donation.get("pickup_city") or "").strip().lower()
    n_city = (ngo_profile.get("city") or "").strip().lower()
    dist_km: Optional[float] = None

    if d_lat is not None and d_lon is not None and n_lat is not None and n_lon is not None:
        dist_km = _haversine_km(float(d_lat), float(d_lon), float(n_lat), float(n_lon))
        if dist_km <= 5:
            score += 30
            reasons.append(f"Very close pickup distance ({dist_km:.1f} km)")
        elif dist_km <= 15:
            score += 22
            reasons.append(f"Nearby pickup distance ({dist_km:.1f} km)")
        elif dist_km <= 35:
            score += 12
            reasons.append(f"Moderate pickup distance ({dist_km:.1f} km)")
        else:
            score += 4
            reasons.append(f"Longer pickup distance ({dist_km:.1f} km)")
    elif d_city and n_city and d_city == n_city:
        score += 25
        reasons.append(f"Same city match ({ngo_profile.get('city')})")
    elif n_city:
        score += 6
        reasons.append("Cross-city coordination required")

    # 2. Food category compatibility (up to 20 pts)
    category = (donation.get("food_category") or "").upper()
    ngo_cats = [str(c).upper() for c in (ngo_profile.get("food_categories_required") or [])]
    if any(category == c or category.replace("_", " ") in c for c in ngo_cats):
        score += 20
        reasons.append(f"NGO actively requests {category.replace('_', ' ').lower()}")
    elif ngo_cats:
        score += 6
    else:
        score += 10

    # 3. Storage capability compatibility (up to 15 pts)
    storage_req = (donation.get("storage_requirement") or "AMBIENT").upper()
    ngo_storage = [str(s).upper() for s in (ngo_profile.get("storage_facilities") or [])]
    if storage_req == "AMBIENT":
        score += 15
        reasons.append("Ambient storage supported")
    elif any(storage_req in s or ("COLD" in s and storage_req in {"REFRIGERATED", "FROZEN"}) for s in ngo_storage):
        score += 15
        reasons.append(f"NGO has {storage_req.lower().replace('_', ' ')} storage")
    elif ngo_storage:
        score += 5
    else:
        score += 5

    # 4. Capacity & beneficiary fit (up to 15 pts)
    daily_cap = int(ngo_profile.get("daily_capacity_meals") or 0)
    req_qty = float((request_doc or {}).get("requested_quantity") or donation.get("remaining_quantity") or 0)
    if daily_cap >= req_qty and daily_cap > 0:
        score += 15
        reasons.append(f"Daily handling capacity ({daily_cap} meals) covers request")
    elif daily_cap > 0:
        score += 8
    else:
        score += 5

    # 5. Expiry & request urgency prioritization (up to 20 pts)
    expiry_info = compute_expiry_urgency(donation["expires_at"])
    urgency_pts = expiry_info["urgency_points"]
    if request_doc:
        req_urg = (request_doc.get("urgency") or "MEDIUM").upper()
        if req_urg == "CRITICAL":
            urgency_pts = min(20, urgency_pts + 6)
            reasons.append("Critical NGO request urgency")
        elif req_urg == "HIGH":
            urgency_pts = min(20, urgency_pts + 3)
            reasons.append("High NGO request urgency")
    if expiry_info["priority_tier"] in {"CRITICAL", "HIGH"}:
        reasons.append(f"Time-sensitive expiry ({expiry_info['hours_remaining']}h remaining)")
    score += urgency_pts

    return {
        "engine": "rule_based_v1",
        "is_ml_model": False,
        "score": min(100, int(score)),
        "distance_km": round(dist_km, 2) if dist_km is not None else None,
        "priority_tier": expiry_info["priority_tier"],
        "hours_until_expiry": expiry_info["hours_remaining"],
        "reasons": reasons,
    }
