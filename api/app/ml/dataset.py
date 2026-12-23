"""Dataset preparation & non-leakage causal feature engineering for NGO demand forecasting."""

from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from app.db.collections import COLLECTIONS
from app.models.redistribution import FoodCategory, estimate_quantity_kg

FOOD_CATEGORIES: tuple[str, ...] = tuple(cat.value for cat in FoodCategory)

NUMERIC_FEATURE_COLUMNS: list[str] = [
    "req_sum_7d_kg",
    "req_sum_30d_kg",
    "rec_sum_7d_kg",
    "rec_sum_30d_kg",
    "dist_sum_7d_kg",
    "dist_sum_14d_kg",
    "dist_sum_30d_kg",
    "dist_mean_daily_30d_kg",
    "ngo_total_dist_7d_kg",
    "ngo_total_req_7d_kg",
    "ngo_total_rec_7d_kg",
    "ngo_total_dist_30d_kg",
    "category_share_30d",
    "fulfillment_ratio_30d",
    "trend_ratio_7d_30d",
    "active_dist_days_30d",
    "ngo_daily_capacity_kg",
    "category_preferred_flag",
    "day_of_week",
    "is_weekend",
    "dow_sin",
    "dow_cos",
    "month",
    "month_sin",
    "month_cos",
    "is_festive_season",
]

CATEGORICAL_FEATURE_COLUMNS: list[str] = ["food_category"]
ALL_FEATURE_COLUMNS: list[str] = NUMERIC_FEATURE_COLUMNS + CATEGORICAL_FEATURE_COLUMNS
TARGET_COLUMN = "target_next_7d_demand_kg"


def _to_utc_date(value: Any) -> Optional[date]:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            return parsed.astimezone(timezone.utc).date()
        except ValueError:
            return None
    return None


def generate_synthetic_dev_panel(
    *,
    num_ngos: int = 12,
    num_days: int = 365,
    start_date: date = date(2025, 11, 1),
    seed: int = 42,
) -> pd.DataFrame:
    """Generate a clearly labelled synthetic NGO daily activity panel for ML dev/benchmarking.

    NOTE: This dataset is strictly synthetic (`dataset_source = 'synthetic_dev_v1'`) created because
    the live MongoDB Atlas database currently contains insufficient historical records (1 active day).
    Requested, received, and distributed quantities are modeled as separate funnel metrics.
    """
    rng = np.random.default_rng(seed)

    ngo_archetypes = [
        ("Urban Relief Shelter", 140.0, {"COOKED_MEALS", "PRODUCE", "DAIRY"}),
        ("Community Kitchen Trust", 220.0, {"COOKED_MEALS", "DRY_GRAINS", "PRODUCE"}),
        ("Senior Care Welfare Home", 85.0, {"COOKED_MEALS", "BAKERY", "BEVERAGES"}),
        ("Youth Hostel Pantry", 110.0, {"BAKERY", "DAIRY", "BEVERAGES", "COOKED_MEALS"}),
        ("Neighborhood Food Bank", 190.0, {"DRY_GRAINS", "PRODUCE", "OTHER"}),
        ("Metro Night Shelter", 130.0, {"COOKED_MEALS", "BAKERY"}),
    ]

    cat_weights_base = {
        FoodCategory.COOKED_MEALS.value: 0.42,
        FoodCategory.PRODUCE.value: 0.16,
        FoodCategory.BAKERY.value: 0.13,
        FoodCategory.DRY_GRAINS.value: 0.12,
        FoodCategory.DAIRY.value: 0.08,
        FoodCategory.BEVERAGES.value: 0.05,
        FoodCategory.OTHER.value: 0.04,
    }

    records: list[dict[str, Any]] = []
    dates = [start_date + timedelta(days=i) for i in range(num_days)]

    for ngo_idx in range(num_ngos):
        archetype_name, cap_meals, preferred_cats = ngo_archetypes[ngo_idx % len(ngo_archetypes)]
        # Vary scale slightly per NGO instance (1 meal ~= 0.4 kg)
        ngo_scale = float(rng.uniform(0.75, 1.35))
        daily_capacity_kg = round(cap_meals * ngo_scale * 0.4, 2)
        ngo_id = f"synthetic_ngo_{ngo_idx + 1:02d}"
        growth_slope = float(rng.uniform(-0.08, 0.25))

        for day_idx, current_date in enumerate(dates):
            dow = current_date.weekday()
            month = current_date.month
            # Weekend + seasonal + slow trend multipliers
            weekend_boost = 1.22 if dow in (4, 5, 6) else 0.94
            seasonal = 1.0 + 0.16 * math.sin(2.0 * math.pi * (month - 1) / 12.0)
            festive = 1.18 if month in (10, 11, 12) else 1.0
            trend = 1.0 + growth_slope * (day_idx / max(num_days - 1, 1))

            # Mild NGO-specific auto-correlated pulse wave
            pulse = 1.0 + 0.12 * math.sin(2.0 * math.pi * day_idx / 21.0 + ngo_idx)

            for cat in FOOD_CATEGORIES:
                pref_flag = 1 if cat in preferred_cats else 0
                pref_mult = 1.55 if pref_flag else 0.45
                base_cat_kg = daily_capacity_kg * cat_weights_base[cat] * pref_mult

                # Requested quantity reflects demand intent
                mean_req = max(0.2, base_cat_kg * weekend_boost * seasonal * festive * trend * pulse)
                requested_kg = round(float(rng.gamma(shape=3.2, scale=mean_req / 3.2)), 2)

                # Received quantity depends on supply fulfillment (typically 65% to 98% of requested)
                fulfillment_rate = float(np.clip(rng.normal(loc=0.83, scale=0.09), 0.45, 1.02))
                received_kg = round(min(daily_capacity_kg * 1.15, requested_kg * fulfillment_rate), 2)

                # Distributed quantity tracks real consumption (90% to 100% of received + rare storage loss)
                dist_efficiency = float(np.clip(rng.normal(loc=0.96, scale=0.03), 0.80, 1.0))
                distributed_kg = round(received_kg * dist_efficiency, 2)

                records.append(
                    {
                        "dataset_source": "synthetic_dev_v1",
                        "ngo_id": ngo_id,
                        "ngo_name": f"{archetype_name} #{ngo_idx + 1}",
                        "date": current_date,
                        "food_category": cat,
                        "requested_qty_kg": requested_kg,
                        "received_qty_kg": received_kg,
                        "distributed_qty_kg": distributed_kg,
                        "ngo_daily_capacity_kg": daily_capacity_kg,
                        "category_preferred_flag": pref_flag,
                    }
                )

    return pd.DataFrame(records)


def build_supervised_dataset(
    daily_df: pd.DataFrame,
    *,
    min_history_days: int = 30,
    horizon_days: int = 7,
) -> pd.DataFrame:
    """Transform daily (ngo_id, date, food_category) activity rows into leak-free ML features & 7d target.

    At snapshot date `t`:
    - Features strictly aggregate days <= `t` (no future values).
    - Target strictly sums `distributed_qty_kg` across `(t+1 .. t+horizon_days)`.
    """
    if daily_df.empty:
        return pd.DataFrame(columns=["ngo_id", "date"] + ALL_FEATURE_COLUMNS + [TARGET_COLUMN])

    df = daily_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.normalize()
    df = df.sort_values(["ngo_id", "food_category", "date"]).reset_index(drop=True)

    # NGO-level daily totals across all categories (strictly <= t)
    ngo_daily = (
        df.groupby(["ngo_id", "date"], as_index=False)[
            ["requested_qty_kg", "received_qty_kg", "distributed_qty_kg"]
        ]
        .sum()
        .rename(
            columns={
                "requested_qty_kg": "ngo_req_day",
                "received_qty_kg": "ngo_rec_day",
                "distributed_qty_kg": "ngo_dist_day",
            }
        )
        .sort_values(["ngo_id", "date"])
    )
    ngo_grp = ngo_daily.groupby("ngo_id", group_keys=False)
    ngo_daily["ngo_total_dist_7d_kg"] = ngo_grp["ngo_dist_day"].transform(
        lambda s: s.rolling(7, min_periods=1).sum()
    )
    ngo_daily["ngo_total_req_7d_kg"] = ngo_grp["ngo_req_day"].transform(
        lambda s: s.rolling(7, min_periods=1).sum()
    )
    ngo_daily["ngo_total_rec_7d_kg"] = ngo_grp["ngo_rec_day"].transform(
        lambda s: s.rolling(7, min_periods=1).sum()
    )
    ngo_daily["ngo_total_dist_30d_kg"] = ngo_grp["ngo_dist_day"].transform(
        lambda s: s.rolling(30, min_periods=1).sum()
    )

    df = df.merge(
        ngo_daily[
            [
                "ngo_id",
                "date",
                "ngo_total_dist_7d_kg",
                "ngo_total_req_7d_kg",
                "ngo_total_rec_7d_kg",
                "ngo_total_dist_30d_kg",
            ]
        ],
        on=["ngo_id", "date"],
        how="left",
    )

    cat_grp = df.groupby(["ngo_id", "food_category"], group_keys=False)

    # Causal rolling windows ending at snapshot date t (inclusive of <= t)
    df["req_sum_7d_kg"] = cat_grp["requested_qty_kg"].transform(lambda s: s.rolling(7, min_periods=1).sum())
    df["req_sum_30d_kg"] = cat_grp["requested_qty_kg"].transform(lambda s: s.rolling(30, min_periods=1).sum())
    df["rec_sum_7d_kg"] = cat_grp["received_qty_kg"].transform(lambda s: s.rolling(7, min_periods=1).sum())
    df["rec_sum_30d_kg"] = cat_grp["received_qty_kg"].transform(lambda s: s.rolling(30, min_periods=1).sum())
    df["dist_sum_7d_kg"] = cat_grp["distributed_qty_kg"].transform(lambda s: s.rolling(7, min_periods=1).sum())
    df["dist_sum_14d_kg"] = cat_grp["distributed_qty_kg"].transform(lambda s: s.rolling(14, min_periods=1).sum())
    df["dist_sum_30d_kg"] = cat_grp["distributed_qty_kg"].transform(lambda s: s.rolling(30, min_periods=1).sum())
    df["dist_mean_daily_30d_kg"] = cat_grp["distributed_qty_kg"].transform(
        lambda s: s.rolling(30, min_periods=1).mean()
    )
    df["active_dist_days_30d"] = cat_grp["distributed_qty_kg"].transform(
        lambda s: (s > 0).astype(float).rolling(30, min_periods=1).sum()
    )

    # Derived ratios
    df["category_share_30d"] = np.where(
        df["ngo_total_dist_30d_kg"] > 0,
        df["dist_sum_30d_kg"] / df["ngo_total_dist_30d_kg"],
        0.0,
    )
    df["fulfillment_ratio_30d"] = np.clip(
        df["rec_sum_30d_kg"] / np.maximum(df["req_sum_30d_kg"], 1.0),
        0.0,
        2.0,
    )
    df["trend_ratio_7d_30d"] = np.clip(
        (df["dist_sum_7d_kg"] / 7.0) / np.maximum(df["dist_sum_30d_kg"] / 30.0, 0.25),
        0.0,
        4.0,
    )

    # Calendar / seasonal features anchored at prediction date t
    df["day_of_week"] = df["date"].dt.day_of_week.astype(int)
    df["is_weekend"] = df["day_of_week"].isin([4, 5, 6]).astype(int)
    df["dow_sin"] = np.sin(2.0 * math.pi * df["day_of_week"] / 7.0)
    df["dow_cos"] = np.cos(2.0 * math.pi * df["day_of_week"] / 7.0)
    df["month"] = df["date"].dt.month.astype(int)
    df["month_sin"] = np.sin(2.0 * math.pi * (df["month"] - 1) / 12.0)
    df["month_cos"] = np.cos(2.0 * math.pi * (df["month"] - 1) / 12.0)
    df["is_festive_season"] = df["month"].isin([10, 11, 12]).astype(int)

    # Strictly future target: sum(distributed_qty_kg for t+1 .. t+horizon_days)
    # Computed per group using forward shifts 1..horizon_days so zero day-t value leaks into y[t].
    future_cols = [
        cat_grp["distributed_qty_kg"].shift(-step) for step in range(1, horizon_days + 1)
    ]
    future_frame = pd.concat(future_cols, axis=1)
    valid_future_mask = future_frame.notna().all(axis=1)
    df[TARGET_COLUMN] = future_frame.sum(axis=1)

    # Require sufficient causal warmup history and complete future 7-day target window
    history_idx = cat_grp.cumcount()
    supervised = df.loc[(history_idx >= (min_history_days - 1)) & valid_future_mask].copy()
    supervised["date"] = supervised["date"].dt.date
    return supervised.reset_index(drop=True)


def build_inference_features_for_ngo(
    *,
    ngo_profile: Dict[str, Any],
    ngo_requests: List[Dict[str, Any]],
    ngo_allocations: List[Dict[str, Any]],
    ngo_distributions: List[Dict[str, Any]],
    donations_by_id: Dict[Any, Dict[str, Any]],
    as_of_date: Optional[date] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Build exact leak-free inference features per FoodCategory from live MongoDB Atlas NGO data."""
    ref_date = as_of_date or datetime.now(timezone.utc).date()
    win_start_30 = ref_date - timedelta(days=29)

    cap_meals = float(ngo_profile.get("daily_capacity_meals") or 0)
    daily_capacity_kg = round(cap_meals * 0.4, 2) if cap_meals > 0 else 20.0
    preferred_raw = {
        str(c).strip().upper().replace(" ", "_")
        for c in (ngo_profile.get("food_categories_required") or [])
    }

    # Accumulate requested, received, and distributed quantities separately per (date, category)
    daily_req: Dict[Tuple[date, str], float] = {}
    daily_rec: Dict[Tuple[date, str], float] = {}
    daily_dist: Dict[Tuple[date, str], float] = {}
    all_active_dates: set[date] = set()

    def _category_for_donation(don_id: Any) -> str:
        don = donations_by_id.get(don_id) or {}
        cat = str(don.get("food_category") or FoodCategory.OTHER.value).upper()
        return cat if cat in FOOD_CATEGORIES else FoodCategory.OTHER.value

    for req in ngo_requests:
        d = _to_utc_date(req.get("created_at"))
        if d is None or d > ref_date:
            continue
        all_active_dates.add(d)
        if d < win_start_30:
            continue
        don = donations_by_id.get(req.get("donation_id")) or {}
        unit = str(don.get("unit") or "MEALS")
        cat = _category_for_donation(req.get("donation_id"))
        qty_kg = estimate_quantity_kg(float(req.get("requested_quantity") or 0.0), unit)
        daily_req[(d, cat)] = daily_req.get((d, cat), 0.0) + qty_kg

    for alloc in ngo_allocations:
        if alloc.get("received_quantity") is None and alloc.get("status") not in ("RECEIVED", "DISTRIBUTED"):
            continue
        d = _to_utc_date(alloc.get("received_at") or alloc.get("updated_at") or alloc.get("created_at"))
        if d is None or d > ref_date:
            continue
        all_active_dates.add(d)
        if d < win_start_30:
            continue
        unit = str(alloc.get("unit") or "MEALS")
        cat = _category_for_donation(alloc.get("donation_id"))
        raw_rec = alloc.get("received_quantity")
        qty_val = float(raw_rec if raw_rec is not None else (alloc.get("allocated_quantity") or 0.0))
        qty_kg = estimate_quantity_kg(qty_val, unit)
        daily_rec[(d, cat)] = daily_rec.get((d, cat), 0.0) + qty_kg

    for dist in ngo_distributions:
        d = _to_utc_date(dist.get("distributed_at") or dist.get("created_at"))
        if d is None or d > ref_date:
            continue
        all_active_dates.add(d)
        if d < win_start_30:
            continue
        unit = str(dist.get("unit") or "MEALS")
        cat = _category_for_donation(dist.get("donation_id"))
        qty_kg = estimate_quantity_kg(float(dist.get("distributed_quantity") or 0.0), unit)
        daily_dist[(d, cat)] = daily_dist.get((d, cat), 0.0) + qty_kg

    win_start_7 = ref_date - timedelta(days=6)
    win_start_14 = ref_date - timedelta(days=13)

    ngo_total_req_7d = sum(v for (d, _), v in daily_req.items() if d >= win_start_7)
    ngo_total_rec_7d = sum(v for (d, _), v in daily_rec.items() if d >= win_start_7)
    ngo_total_dist_7d = sum(v for (d, _), v in daily_dist.items() if d >= win_start_7)
    ngo_total_dist_30d = sum(daily_dist.values())
    ngo_total_req_30d = sum(daily_req.values())
    ngo_total_rec_30d = sum(daily_rec.values())

    dow = ref_date.weekday()
    is_weekend = 1 if dow in (4, 5, 6) else 0
    month = ref_date.month

    rows: list[dict[str, Any]] = []
    for cat in FOOD_CATEGORIES:
        req_7d = sum(v for (d, c), v in daily_req.items() if c == cat and d >= win_start_7)
        req_30d = sum(v for (_, c), v in daily_req.items() if c == cat)
        rec_7d = sum(v for (d, c), v in daily_rec.items() if c == cat and d >= win_start_7)
        rec_30d = sum(v for (_, c), v in daily_rec.items() if c == cat)
        dist_7d = sum(v for (d, c), v in daily_dist.items() if c == cat and d >= win_start_7)
        dist_14d = sum(v for (d, c), v in daily_dist.items() if c == cat and d >= win_start_14)
        dist_30d = sum(v for (_, c), v in daily_dist.items() if c == cat)
        active_days_cat = len({d for (d, c), v in daily_dist.items() if c == cat and v > 0})

        cat_share = (dist_30d / ngo_total_dist_30d) if ngo_total_dist_30d > 0 else 0.0
        fulfillment_ratio = min(2.0, max(0.0, rec_30d / max(req_30d, 1.0)))
        trend_ratio = min(4.0, max(0.0, (dist_7d / 7.0) / max(dist_30d / 30.0, 0.25)))
        pref_flag = 1 if (cat in preferred_raw or cat.replace("_", " ") in preferred_raw) else 0

        rows.append(
            {
                "food_category": cat,
                "req_sum_7d_kg": round(req_7d, 4),
                "req_sum_30d_kg": round(req_30d, 4),
                "rec_sum_7d_kg": round(rec_7d, 4),
                "rec_sum_30d_kg": round(rec_30d, 4),
                "dist_sum_7d_kg": round(dist_7d, 4),
                "dist_sum_14d_kg": round(dist_14d, 4),
                "dist_sum_30d_kg": round(dist_30d, 4),
                "dist_mean_daily_30d_kg": round(dist_30d / 30.0, 4),
                "ngo_total_dist_7d_kg": round(ngo_total_dist_7d, 4),
                "ngo_total_req_7d_kg": round(ngo_total_req_7d, 4),
                "ngo_total_rec_7d_kg": round(ngo_total_rec_7d, 4),
                "ngo_total_dist_30d_kg": round(ngo_total_dist_30d, 4),
                "category_share_30d": round(cat_share, 4),
                "fulfillment_ratio_30d": round(fulfillment_ratio, 4),
                "trend_ratio_7d_30d": round(trend_ratio, 4),
                "active_dist_days_30d": float(active_days_cat),
                "ngo_daily_capacity_kg": float(daily_capacity_kg),
                "category_preferred_flag": int(pref_flag),
                "day_of_week": int(dow),
                "is_weekend": int(is_weekend),
                "dow_sin": math.sin(2.0 * math.pi * dow / 7.0),
                "dow_cos": math.cos(2.0 * math.pi * dow / 7.0),
                "month": int(month),
                "month_sin": math.sin(2.0 * math.pi * (month - 1) / 12.0),
                "month_cos": math.cos(2.0 * math.pi * (month - 1) / 12.0),
                "is_festive_season": 1 if month in (10, 11, 12) else 0,
            }
        )

    # Last 14 daily historical points (strictly <= ref_date) for UI historical vs predicted chart
    daily_history_points = []
    for offset in range(13, -1, -1):
        d = ref_date - timedelta(days=offset)
        day_dist = sum(v for (dt, _), v in daily_dist.items() if dt == d)
        day_req = sum(v for (dt, _), v in daily_req.items() if dt == d)
        day_rec = sum(v for (dt, _), v in daily_rec.items() if dt == d)
        daily_history_points.append(
            {
                "date": d.isoformat(),
                "distributed_kg": round(day_dist, 2),
                "requested_kg": round(day_req, 2),
                "received_kg": round(day_rec, 2),
            }
        )

    meta = {
        "as_of_date": ref_date.isoformat(),
        "total_requests_count": len(ngo_requests),
        "total_allocations_count": len(ngo_allocations),
        "total_distributions_count": len(ngo_distributions),
        "unique_active_days": len(all_active_dates),
        "recent_30d_requested_kg": round(ngo_total_req_30d, 2),
        "recent_30d_received_kg": round(ngo_total_rec_30d, 2),
        "recent_30d_distributed_kg": round(ngo_total_dist_30d, 2),
        "recent_7d_distributed_kg": round(ngo_total_dist_7d, 2),
        "daily_capacity_meals": int(ngo_profile.get("daily_capacity_meals") or 0),
        "daily_capacity_kg": float(daily_capacity_kg),
        "daily_history_14d": daily_history_points,
    }
    return pd.DataFrame(rows), meta
