"""Stage 8 integration & unit tests: ML dataset non-leakage, model metrics, RBAC isolation, and cold-start handling."""

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List

import pandas as pd
import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.core.security import create_access_token, hash_password
from app.db.collections import COLLECTIONS
from app.db.mongodb import mongo_manager
from app.ml.dataset import (
    TARGET_COLUMN,
    build_inference_features_for_ngo,
    build_supervised_dataset,
)
from app.ml.trainer import chronological_purged_split
from app.models.common import AccountStatus, UserRole, utc_now


def _unique_email(prefix: str = "s8") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


async def _register_user(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
    *,
    role: str,
    prefix: str,
    org_name: str = "Stage 8 Relief Trust",
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "full_name": f"{prefix} User",
        "email": _unique_email(prefix),
        "phone": "+91 9876543210",
        "password": "Password123",
        "role": role,
    }
    if role == "NGO":
        payload["organization_name"] = org_name
        payload["city"] = "Bengaluru"
    res = await client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201, res.text
    body = res.json()
    cleanup_users.append(ObjectId(body["user"]["id"]))
    return body


async def _create_admin(cleanup_users: List[ObjectId]) -> Dict[str, str]:
    db = mongo_manager.get_database()
    now = utc_now()
    res = await db[COLLECTIONS["USERS"]].insert_one(
        {
            "full_name": "Stage 8 Admin",
            "email": _unique_email("s8_admin"),
            "phone": "+91 9999999999",
            "password_hash": hash_password("AdminPass123"),
            "role": UserRole.ADMIN.value,
            "account_status": AccountStatus.ACTIVE.value,
            "profile_image": None,
            "created_at": now,
            "updated_at": now,
        }
    )
    uid = res.inserted_id
    cleanup_users.append(uid)
    token, _ = create_access_token(subject=str(uid), role=UserRole.ADMIN.value)
    return {"Authorization": f"Bearer {token}"}


def test_dataset_preparation_has_no_future_leakage() -> None:
    """Verify causal trailing windows and strictly future 7d targets plus purged splits."""
    rows = []
    start = date(2026, 1, 1)
    for idx in range(90):
        d = start + timedelta(days=idx)
        rows.append(
            {
                "ngo_id": "ngo_test_1",
                "date": d,
                "food_category": "COOKED_MEALS",
                "requested_qty_kg": float(idx + 100),
                "received_qty_kg": float(idx + 50),
                "distributed_qty_kg": float(idx + 1),
                "ngo_daily_capacity_kg": 200.0,
                "category_preferred_flag": 1,
            }
        )
    df = pd.DataFrame(rows)
    supervised = build_supervised_dataset(df, min_history_days=30, horizon_days=7)
    assert len(supervised) == 90 - 29 - 7  # 54 valid snapshots

    # First row is day index 29 (day 30, value 30.0)
    first = supervised.iloc[0]
    expected_hist_7d = sum(range(24, 31))  # indices 23..29 -> values 24..30
    expected_future_7d = sum(range(31, 38))  # indices 30..36 -> values 31..37
    assert first["dist_sum_7d_kg"] == pytest.approx(expected_hist_7d)
    assert first[TARGET_COLUMN] == pytest.approx(expected_future_7d)

    train_df, val_df, test_df = chronological_purged_split(supervised, purge_days=7)
    assert (val_df["date"].min() - train_df["date"].max()).days >= 7
    assert (test_df["date"].min() - val_df["date"].max()).days >= 7

    # Also verify inference extractor separates requested, received, and distributed strictly
    don_id = ObjectId()
    now_dt = datetime(2026, 5, 10, 10, 0, tzinfo=timezone.utc)
    feat_df, meta = build_inference_features_for_ngo(
        ngo_profile={"daily_capacity_meals": 100, "food_categories_required": ["COOKED_MEALS"]},
        ngo_requests=[
            {"donation_id": don_id, "requested_quantity": 50, "created_at": now_dt},
        ],
        ngo_allocations=[
            {"donation_id": don_id, "received_quantity": 30, "unit": "KG", "received_at": now_dt},
        ],
        ngo_distributions=[
            {"donation_id": don_id, "distributed_quantity": 20, "unit": "KG", "distributed_at": now_dt},
        ],
        donations_by_id={don_id: {"food_category": "COOKED_MEALS", "unit": "KG"}},
        as_of_date=now_dt.date(),
    )
    cooked_row = feat_df[feat_df["food_category"] == "COOKED_MEALS"].iloc[0]
    assert cooked_row["req_sum_7d_kg"] == pytest.approx(50.0)
    assert cooked_row["rec_sum_7d_kg"] == pytest.approx(30.0)
    assert cooked_row["dist_sum_7d_kg"] == pytest.approx(20.0)
    assert meta["recent_30d_requested_kg"] == pytest.approx(50.0)
    assert meta["recent_30d_received_kg"] == pytest.approx(30.0)
    assert meta["recent_30d_distributed_kg"] == pytest.approx(20.0)


@pytest.mark.asyncio
async def test_trained_model_artifact_and_metrics_endpoint(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    unauth = await client.get("/api/v1/ai/model/metrics")
    assert unauth.status_code == 401

    donor = await _register_user(client, cleanup_users, role="DONOR", prefix="s8_donor")
    headers = {"Authorization": f"Bearer {donor['access_token']}"}
    res = await client.get("/api/v1/ai/model/metrics", headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()

    assert body["artifact_available"] is True
    assert body["selected_model"] in {"GradientBoostingRegressor", "RandomForestRegressor"}
    assert body["dataset"]["is_synthetic_training_data"] is True
    assert "HistoricalAverageBaseline" in body["benchmarks"]
    assert "RandomForestRegressor" in body["benchmarks"]
    assert "GradientBoostingRegressor" in body["benchmarks"]
    assert body["selected_model_test_metrics"]["mae_kg_per_7d"] > 0
    assert body["selected_model_test_metrics"]["rmse_kg_per_7d"] > 0


@pytest.mark.asyncio
async def test_ngo_forecast_rbac_cold_start_and_admin_summary(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    admin_headers = await _create_admin(cleanup_users)
    ngo_a = await _register_user(
        client, cleanup_users, role="NGO", prefix="s8_ngo_a", org_name="Stage8 Alpha Relief"
    )
    ngo_b = await _register_user(
        client, cleanup_users, role="NGO", prefix="s8_ngo_b", org_name="Stage8 Beta Care"
    )
    donor = await _register_user(client, cleanup_users, role="DONOR", prefix="s8_donor_b")

    ngo_a_id = ngo_a["user"]["profile"]["id"]
    ngo_b_id = ngo_b["user"]["profile"]["id"]
    ngo_a_headers = {"Authorization": f"Bearer {ngo_a['access_token']}"}
    ngo_b_headers = {"Authorization": f"Bearer {ngo_b['access_token']}"}
    donor_headers = {"Authorization": f"Bearer {donor['access_token']}"}

    # Unauthenticated & role authorization gates
    assert (await client.get(f"/api/v1/ai/forecast/ngo/{ngo_a_id}")).status_code == 401
    assert (await client.get(f"/api/v1/ai/forecast/ngo/{ngo_a_id}", headers=donor_headers)).status_code == 403
    assert (await client.get("/api/v1/ai/forecast/summary", headers=donor_headers)).status_code == 403

    # Cross-NGO privacy isolation
    assert (await client.get(f"/api/v1/ai/forecast/ngo/{ngo_a_id}", headers=ngo_b_headers)).status_code == 403

    # Invalid & nonexistent NGO IDs
    assert (await client.get("/api/v1/ai/forecast/ngo/not-a-valid-oid", headers=admin_headers)).status_code == 400
    assert (
        await client.get("/api/v1/ai/forecast/ngo/000000000000000000000000", headers=admin_headers)
    ).status_code == 404

    # Cold-start own NGO forecast
    own_res = await client.get(f"/api/v1/ai/forecast/ngo/{ngo_a_id}", headers=ngo_a_headers)
    assert own_res.status_code == 200, own_res.text
    fc = own_res.json()
    assert fc["ngo_id"] == ngo_a_id
    assert fc["forecast_horizon_days"] == 7
    assert fc["predicted_7d_total_kg"] >= 0
    assert len(fc["daily_forecast_7d"]) == 7
    assert len(fc["historical_14d"]) == 14
    assert len(fc["category_breakdown"]) == 7
    assert fc["data_availability"]["status"] == "INSUFFICIENT_REAL_HISTORY"
    assert fc["estimation_mode"] == "MODEL_CAPACITY_PRIOR"
    assert fc["model_info"]["is_synthetic_training_data"] is True

    # NGO calling summary receives ONLY its own NGO
    ngo_sum_res = await client.get("/api/v1/ai/forecast/summary", headers=ngo_a_headers)
    assert ngo_sum_res.status_code == 200, ngo_sum_res.text
    ngo_sum = ngo_sum_res.json()
    assert ngo_sum["scope"] == "OWN_ORGANIZATION"
    assert ngo_sum["total_ngos_evaluated"] == 1
    assert ngo_sum["ngo_forecasts"][0]["ngo_id"] == ngo_a_id

    # Admin calling summary & specific NGO forecast succeeds
    adm_sum_res = await client.get("/api/v1/ai/forecast/summary", headers=admin_headers)
    assert adm_sum_res.status_code == 200, adm_sum_res.text
    adm_sum = adm_sum_res.json()
    assert adm_sum["scope"] == "PLATFORM_ADMIN"
    returned_ids = {item["ngo_id"] for item in adm_sum["ngo_forecasts"]}
    assert ngo_a_id in returned_ids
    assert ngo_b_id in returned_ids

    adm_ngo_res = await client.get(f"/api/v1/ai/forecast/ngo/{ngo_b_id}", headers=admin_headers)
    assert adm_ngo_res.status_code == 200
    assert adm_ngo_res.json()["ngo_id"] == ngo_b_id
