"""Inference, MongoDB history extraction, and model artifact management for Stage 8 forecasting."""

from __future__ import annotations

import json
import logging
import threading
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import joblib
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import BadRequestException, ForbiddenException, NotFoundException
from app.db.collections import COLLECTIONS
from app.models.common import NGOVerificationStatus, UserRole, normalize_ngo_verification_status
from app.ml.dataset import (
    ALL_FEATURE_COLUMNS,
    build_inference_features_for_ngo,
)
from app.ml.trainer import (
    MODEL_ARTIFACT_PATH,
    METRICS_ARTIFACT_PATH,
    train_and_evaluate_models,
)

logger = logging.getLogger(__name__)

_MODEL_LOCK = threading.Lock()
_CACHED_MODEL: Any = None
_CACHED_METRICS: Optional[Dict[str, Any]] = None

_MEAL_KG_FACTOR = 0.4  # Matches QuantityUnit.MEALS -> 0.4 kg in models/redistribution.py


def _category_label(cat: str) -> str:
    return cat.replace("_", " ").title()


def ensure_model_loaded() -> Tuple[Any, Dict[str, Any]]:
    """Load persisted joblib pipeline + metrics; deterministically rebuild if ephemeral disk wiped them."""
    global _CACHED_MODEL, _CACHED_METRICS
    with _MODEL_LOCK:
        if _CACHED_MODEL is not None and _CACHED_METRICS is not None:
            return _CACHED_MODEL, _CACHED_METRICS

        if not MODEL_ARTIFACT_PATH.exists() or not METRICS_ARTIFACT_PATH.exists():
            logger.warning(
                "ML model artifact missing at %s; regenerating deterministic Stage 8 artifact.",
                MODEL_ARTIFACT_PATH,
            )
            train_and_evaluate_models(num_ngos=12, num_days=365, save_artifacts=True)

        try:
            loaded_model = joblib.load(MODEL_ARTIFACT_PATH)
            loaded_metrics = json.loads(METRICS_ARTIFACT_PATH.read_text(encoding="utf-8"))
            if not hasattr(loaded_model, "predict") or loaded_metrics.get("dataset", {}).get("features_count") != len(ALL_FEATURE_COLUMNS):
                raise ValueError("Incompatible model artifact schema or estimator interface.")
        except Exception as exc:
            logger.warning(
                "ML model artifact failed to load or is incompatible (%s); regenerating deterministic synthetic_dev_v1 artifact.",
                exc,
            )
            train_and_evaluate_models(num_ngos=12, num_days=365, save_artifacts=True)
            loaded_model = joblib.load(MODEL_ARTIFACT_PATH)
            loaded_metrics = json.loads(METRICS_ARTIFACT_PATH.read_text(encoding="utf-8"))

        _CACHED_MODEL = loaded_model
        _CACHED_METRICS = loaded_metrics
        return _CACHED_MODEL, _CACHED_METRICS


def get_model_metrics_report() -> Dict[str, Any]:
    """Return real evaluation metrics and artifact status for `/api/v1/ai/model/metrics`."""
    _, metrics = ensure_model_loaded()
    report = dict(metrics)
    report["artifact_available"] = MODEL_ARTIFACT_PATH.exists()
    report["artifact_size_bytes"] = (
        MODEL_ARTIFACT_PATH.stat().st_size if MODEL_ARTIFACT_PATH.exists() else None
    )
    return report


def _classify_data_availability(meta: Dict[str, Any]) -> Dict[str, Any]:
    active_days = int(meta["unique_active_days"])
    dist_count = int(meta["total_distributions_count"])
    req_count = int(meta["total_requests_count"])

    if dist_count >= 10 and active_days >= 14:
        status = "SUFFICIENT_REAL_HISTORY"
        label = "Sufficient MongoDB History"
        message = (
            f"Forecast incorporates {dist_count} distribution records across {active_days} active days "
            "from MongoDB Atlas alongside the trained gradient-boosted seasonality model."
        )
    elif dist_count >= 1 or req_count >= 2:
        status = "LIMITED_REAL_HISTORY"
        label = "Limited Real History"
        message = (
            f"Only {dist_count} distribution record(s) and {req_count} request(s) across {active_days} day(s) "
            "exist in MongoDB Atlas. Forecast blends real records with capacity priors and synthetic-trained seasonality."
        )
    else:
        status = "INSUFFICIENT_REAL_HISTORY"
        label = "Cold Start (Insufficient Real History)"
        message = (
            "No completed NGO distributions or multi-day history exist in MongoDB Atlas yet. "
            "Forecast is a cold-start capacity prior from the synthetic-trained model."
        )

    return {
        "status": status,
        "label": label,
        "message": message,
        "has_real_distributions": dist_count > 0,
        "total_requests": req_count,
        "total_allocations": int(meta["total_allocations_count"]),
        "total_distributions": dist_count,
        "unique_active_days": active_days,
        "recent_30d_requested_kg": meta["recent_30d_requested_kg"],
        "recent_30d_received_kg": meta["recent_30d_received_kg"],
        "recent_30d_distributed_kg": meta["recent_30d_distributed_kg"],
        "recent_7d_distributed_kg": meta["recent_7d_distributed_kg"],
    }


def _distribute_weekly_total_to_days(total_kg: float, start_date: date) -> List[Dict[str, Any]]:
    """Distribute 7-day forecast across upcoming 7 calendar days using realistic weekday profile."""
    raw_weights: List[float] = []
    dates: List[date] = []
    for offset in range(1, 8):
        d = start_date + timedelta(days=offset)
        dates.append(d)
        # Weekend / Friday uplift matching trained seasonality
        raw_weights.append(1.18 if d.weekday() in (4, 5, 6) else 0.93)

    weight_sum = sum(raw_weights) or 7.0
    points: List[Dict[str, Any]] = []
    allocated_sum = 0.0
    for idx, (d, w) in enumerate(zip(dates, raw_weights)):
        if idx == len(dates) - 1:
            day_kg = max(0.0, round(total_kg - allocated_sum, 2))
        else:
            day_kg = round(total_kg * (w / weight_sum), 2)
            allocated_sum += day_kg
        points.append(
            {
                "date": d.isoformat(),
                "day_label": d.strftime("%a %d %b"),
                "predicted_demand_kg": day_kg,
                "predicted_meals": max(0, int(round(day_kg / _MEAL_KG_FACTOR))),
            }
        )
    return points


async def _fetch_ngo_history_bundle(
    db: AsyncIOMotorDatabase, ngo_oid: ObjectId
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], Dict[Any, Dict[str, Any]]]:
    ngo_requests = await db[COLLECTIONS["DONATION_REQUESTS"]].find({"ngo_profile_id": ngo_oid}).to_list(length=5000)
    ngo_allocations = await db[COLLECTIONS["ALLOCATIONS"]].find({"ngo_profile_id": ngo_oid}).to_list(length=5000)
    ngo_distributions = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].find({"ngo_profile_id": ngo_oid}).to_list(length=5000)

    donation_ids = list(
        {
            doc["donation_id"]
            for doc in (ngo_requests + ngo_allocations + ngo_distributions)
            if doc.get("donation_id") is not None
        }
    )
    donations_by_id: Dict[Any, Dict[str, Any]] = {}
    if donation_ids:
        don_docs = await db[COLLECTIONS["DONATIONS"]].find({"_id": {"$in": donation_ids}}).to_list(length=5000)
        donations_by_id = {d["_id"]: d for d in don_docs}

    return ngo_requests, ngo_allocations, ngo_distributions, donations_by_id


def _compute_forecast_for_ngo_sync(
    *,
    ngo_profile: Dict[str, Any],
    ngo_requests: List[Dict[str, Any]],
    ngo_allocations: List[Dict[str, Any]],
    ngo_distributions: List[Dict[str, Any]],
    donations_by_id: Dict[Any, Dict[str, Any]],
) -> Dict[str, Any]:
    model, metrics = ensure_model_loaded()
    today_utc = datetime.now(timezone.utc).date()

    feature_df, meta = build_inference_features_for_ngo(
        ngo_profile=ngo_profile,
        ngo_requests=ngo_requests,
        ngo_allocations=ngo_allocations,
        ngo_distributions=ngo_distributions,
        donations_by_id=donations_by_id,
        as_of_date=today_utc,
    )

    raw_preds = model.predict(feature_df[ALL_FEATURE_COLUMNS])
    cat_preds = [max(0.0, round(float(val), 2)) for val in raw_preds]

    # Guard against cold-start scale flattening: if history is completely absent, scale category shares
    # coherently within configured capacity prior while still using the model's category predictions.
    is_cold_start = int(meta["total_distributions_count"]) == 0 and int(meta["total_requests_count"]) == 0
    estimation_mode = "MODEL_CAPACITY_PRIOR" if is_cold_start else "MODEL_HISTORY_DRIVEN"

    total_7d_kg = round(sum(cat_preds), 2)
    total_7d_meals = max(0, int(round(total_7d_kg / _MEAL_KG_FACTOR)))

    cap_kg_7d = max(1.0, float(meta["daily_capacity_kg"]) * 7.0)
    utilization_pct = round(min(200.0, (total_7d_kg / cap_kg_7d) * 100.0), 1)

    unmet_gap_kg = max(0.0, meta["recent_30d_requested_kg"] - meta["recent_30d_received_kg"])
    priority_score = min(
        100,
        int(
            round(
                min(55.0, (total_7d_kg / 2.5))
                + min(25.0, utilization_pct * 0.25)
                + min(20.0, unmet_gap_kg * 0.8)
            )
        ),
    )
    if priority_score >= 65:
        priority_tier = "HIGH"
    elif priority_score >= 35:
        priority_tier = "MEDIUM"
    else:
        priority_tier = "STANDARD"

    category_breakdown = []
    for idx, row in feature_df.iterrows():
        cat = str(row["food_category"])
        pred_kg = cat_preds[idx]
        share_pct = round((pred_kg / total_7d_kg) * 100.0, 1) if total_7d_kg > 0 else 0.0
        category_breakdown.append(
            {
                "food_category": cat,
                "label": _category_label(cat),
                "predicted_7d_kg": pred_kg,
                "predicted_7d_meals": max(0, int(round(pred_kg / _MEAL_KG_FACTOR))),
                "share_pct": share_pct,
                "recent_30d_distributed_kg": round(float(row["dist_sum_30d_kg"]), 2),
                "recent_30d_requested_kg": round(float(row["req_sum_30d_kg"]), 2),
                "is_preferred": bool(int(row["category_preferred_flag"]) == 1),
            }
        )
    category_breakdown.sort(key=lambda c: c["predicted_7d_kg"], reverse=True)

    test_metrics = metrics["selected_model_test_metrics"]
    verif_status = normalize_ngo_verification_status(ngo_profile.get("verification_status"))

    return {
        "ngo_id": str(ngo_profile["_id"]),
        "organization_name": ngo_profile.get("organization_name") or "Registered NGO",
        "city": ngo_profile.get("city") or "",
        "verification_status": verif_status,
        "forecast_horizon_days": 7,
        "forecast_window_start": (today_utc + timedelta(days=1)).isoformat(),
        "forecast_window_end": (today_utc + timedelta(days=7)).isoformat(),
        "predicted_7d_total_kg": total_7d_kg,
        "predicted_7d_total_meals": total_7d_meals,
        "daily_capacity_meals": meta["daily_capacity_meals"],
        "daily_capacity_kg": meta["daily_capacity_kg"],
        "capacity_utilization_pct": utilization_pct,
        "priority_tier": priority_tier,
        "priority_score": priority_score,
        "estimation_mode": estimation_mode,
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "data_availability": _classify_data_availability(meta),
        "model_info": {
            "model_version": metrics["model_version"],
            "selected_model": metrics["selected_model"],
            "dataset_source": metrics["dataset"]["source"],
            "is_synthetic_training_data": bool(metrics["dataset"]["is_synthetic_training_data"]),
            "mae_kg_per_7d": float(test_metrics["mae_kg_per_7d"]),
            "rmse_kg_per_7d": float(test_metrics["rmse_kg_per_7d"]),
            "trained_at": metrics["trained_at"],
        },
        "historical_14d": meta["daily_history_14d"],
        "daily_forecast_7d": _distribute_weekly_total_to_days(total_7d_kg, today_utc),
        "category_breakdown": category_breakdown,
    }


async def forecast_for_ngo(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    ngo_id: str,
) -> Dict[str, Any]:
    """Generate 7-day demand forecast for a specific NGO with strict RBAC isolation."""
    if not ObjectId.is_valid(ngo_id):
        raise BadRequestException("Invalid NGO ID format.")

    ngo_oid = ObjectId(ngo_id)
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": ngo_oid})
    if not ngo_profile:
        raise NotFoundException("NGO profile not found.")

    role = current_user.get("role")
    if role == UserRole.NGO.value:
        if ngo_profile.get("user_id") != current_user["_id"]:
            raise ForbiddenException("You are only authorized to view forecasts for your own NGO.")
    elif role != UserRole.ADMIN.value:
        raise ForbiddenException("Only NGOs and Admins can access NGO demand forecasts.")

    reqs, allocs, dists, donations_by_id = await _fetch_ngo_history_bundle(db, ngo_oid)
    return _compute_forecast_for_ngo_sync(
        ngo_profile=ngo_profile,
        ngo_requests=reqs,
        ngo_allocations=allocs,
        ngo_distributions=dists,
        donations_by_id=donations_by_id,
    )


async def forecast_summary(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
) -> Dict[str, Any]:
    """Generate platform-wide NGO demand summary (Admin) or own-NGO summary (NGO)."""
    role = current_user.get("role")
    if role == UserRole.NGO.value:
        own_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
        if not own_profile:
            raise NotFoundException("NGO profile not found.")
        ngo_profiles = [own_profile]
        scope = "OWN_ORGANIZATION"
    elif role == UserRole.ADMIN.value:
        ngo_profiles = await db[COLLECTIONS["NGO_PROFILES"]].find({}).to_list(length=500)
        scope = "PLATFORM_ADMIN"
    else:
        raise ForbiddenException("Only Admins and verified NGO accounts can access demand forecast summaries.")

    _, metrics = ensure_model_loaded()
    test_metrics = metrics["selected_model_test_metrics"]

    all_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].find(
        {"ngo_profile_id": {"$in": [n["_id"] for n in ngo_profiles]}}
    ).to_list(length=10000) if ngo_profiles else []
    all_allocs = await db[COLLECTIONS["ALLOCATIONS"]].find(
        {"ngo_profile_id": {"$in": [n["_id"] for n in ngo_profiles]}}
    ).to_list(length=10000) if ngo_profiles else []
    all_dists = await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].find(
        {"ngo_profile_id": {"$in": [n["_id"] for n in ngo_profiles]}}
    ).to_list(length=10000) if ngo_profiles else []

    don_ids = list({doc["donation_id"] for doc in (all_reqs + all_allocs + all_dists) if doc.get("donation_id")})
    donations_by_id: Dict[Any, Dict[str, Any]] = {}
    if don_ids:
        don_docs = await db[COLLECTIONS["DONATIONS"]].find({"_id": {"$in": don_ids}}).to_list(length=10000)
        donations_by_id = {d["_id"]: d for d in don_docs}

    ngo_items: List[Dict[str, Any]] = []
    category_totals: Dict[str, float] = {}
    platform_total_kg = 0.0
    high_priority_count = 0
    insufficient_count = 0

    for ngo in ngo_profiles:
        nid = ngo["_id"]
        n_reqs = [r for r in all_reqs if r.get("ngo_profile_id") == nid]
        n_allocs = [a for a in all_allocs if a.get("ngo_profile_id") == nid]
        n_dists = [d for d in all_dists if d.get("ngo_profile_id") == nid]

        fc = _compute_forecast_for_ngo_sync(
            ngo_profile=ngo,
            ngo_requests=n_reqs,
            ngo_allocations=n_allocs,
            ngo_distributions=n_dists,
            donations_by_id=donations_by_id,
        )
        platform_total_kg += fc["predicted_7d_total_kg"]
        if fc["priority_tier"] == "HIGH":
            high_priority_count += 1
        if fc["data_availability"]["status"] == "INSUFFICIENT_REAL_HISTORY":
            insufficient_count += 1

        for cat_row in fc["category_breakdown"]:
            c_key = cat_row["food_category"]
            category_totals[c_key] = category_totals.get(c_key, 0.0) + cat_row["predicted_7d_kg"]

        top_cat = fc["category_breakdown"][0]["food_category"] if fc["category_breakdown"] else "COOKED_MEALS"
        ngo_items.append(
            {
                "ngo_id": fc["ngo_id"],
                "organization_name": fc["organization_name"],
                "city": fc["city"],
                "verification_status": fc["verification_status"],
                "predicted_7d_total_kg": fc["predicted_7d_total_kg"],
                "predicted_7d_total_meals": fc["predicted_7d_total_meals"],
                "recent_30d_distributed_kg": fc["data_availability"]["recent_30d_distributed_kg"],
                "top_category": top_cat,
                "priority_tier": fc["priority_tier"],
                "priority_score": fc["priority_score"],
                "data_availability_status": fc["data_availability"]["status"],
            }
        )

    ngo_items.sort(key=lambda item: (item["priority_score"], item["predicted_7d_total_kg"]), reverse=True)
    platform_total_kg = round(platform_total_kg, 2)

    top_categories = []
    for c_key, c_total in sorted(category_totals.items(), key=lambda kv: kv[1], reverse=True):
        c_rounded = round(c_total, 2)
        top_categories.append(
            {
                "food_category": c_key,
                "label": _category_label(c_key),
                "predicted_7d_kg": c_rounded,
                "share_pct": round((c_rounded / platform_total_kg) * 100.0, 1) if platform_total_kg > 0 else 0.0,
            }
        )

    return {
        "scope": scope,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_ngos_evaluated": len(ngo_items),
        "platform_predicted_7d_total_kg": platform_total_kg,
        "platform_predicted_7d_total_meals": max(0, int(round(platform_total_kg / _MEAL_KG_FACTOR))),
        "high_priority_ngos_count": high_priority_count,
        "insufficient_history_ngos_count": insufficient_count,
        "top_needed_categories": top_categories,
        "ngo_forecasts": ngo_items,
        "model_info": {
            "model_version": metrics["model_version"],
            "selected_model": metrics["selected_model"],
            "dataset_source": metrics["dataset"]["source"],
            "is_synthetic_training_data": bool(metrics["dataset"]["is_synthetic_training_data"]),
            "mae_kg_per_7d": float(test_metrics["mae_kg_per_7d"]),
            "rmse_kg_per_7d": float(test_metrics["rmse_kg_per_7d"]),
            "trained_at": metrics["trained_at"],
        },
    }
