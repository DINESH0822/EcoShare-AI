"""Real MongoDB Atlas integration tests for Phase 1 GPS delivery tracking."""

from datetime import timedelta
from typing import List

import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.db.mongodb import mongo_manager
from app.models.common import utc_now
from app.services.tracking_service import MAX_HISTORY_POINTS, tracking_rate_limiter
from tests.test_phase3_5_redistribution import (
    _cleanup_redistribution_records,
    _create_admin,
    _create_approved_ngo,
    _register_user,
)


@pytest.mark.asyncio
async def test_phase1_gps_tracking_permissions_validation_and_persistence(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Exercise all 17 Phase 1 GPS tracking requirements against MongoDB Atlas."""
    tracking_rate_limiter.reset()

    admin_h = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "trk_donor")
    other_donor = await _register_user(client, cleanup_users, "DONOR", "trk_other_donor")
    ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "trk_ngo", "Tracking Relief NGO")
    other_ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "trk_other_ngo", "Other Relief NGO")
    vol = await _register_user(client, cleanup_users, "VOLUNTEER", "trk_vol")
    other_vol = await _register_user(client, cleanup_users, "VOLUNTEER", "trk_other_vol")

    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    other_donor_h = {"Authorization": f"Bearer {other_donor['access_token']}"}
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}
    other_ngo_h = {"Authorization": f"Bearer {other_ngo['access_token']}"}
    vol_h = {"Authorization": f"Bearer {vol['access_token']}"}
    other_vol_h = {"Authorization": f"Bearer {other_vol['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        # Setup: Donation -> NGO Request -> Donor Approval -> Volunteer Acceptance
        d_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "Tracking Test Meals",
                "food_category": "COOKED_MEALS",
                "quantity": 20,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "100ft Rd Indiranagar",
                "pickup_city": "Bengaluru",
                "latitude": 12.9784,
                "longitude": 77.6408,
            },
        )
        assert d_res.status_code == 201
        donation_id = d_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        req_res = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo_h,
            json={"requested_quantity": 20, "beneficiaries_count": 20, "urgency": "HIGH"},
        )
        assert req_res.status_code == 201

        app_res = await client.post(
            f"/api/v1/requests/{req_res.json()['id']}/approve",
            headers=donor_h,
            json={"allocated_quantity": 20},
        )
        assert app_res.status_code == 200
        alloc_id = app_res.json()["allocation"]["id"]

        acc_res = await client.post(f"/api/v1/volunteers/tasks/{alloc_id}/accept", headers=vol_h)
        assert acc_res.status_code == 201
        task_id = acc_res.json()["id"]

        # Verify tracking endpoints appear in OpenAPI schema (/docs)
        openapi_res = await client.get("/api/v1/openapi.json")
        assert openapi_res.status_code == 200
        paths = openapi_res.json().get("paths", {})
        assert "/api/v1/tracking/{allocation_id}/start" in paths
        assert "/api/v1/tracking/{allocation_id}/location" in paths

        # 2. Unassigned volunteer cannot start tracking
        assert (await client.post(f"/api/v1/tracking/{alloc_id}/start", headers=other_vol_h)).status_code == 403

        # 1. Assigned volunteer starts tracking
        start_res = await client.post(f"/api/v1/tracking/{alloc_id}/start", headers=vol_h)
        assert start_res.status_code == 200
        assert start_res.json()["tracking_active"] is True

        # 4. Invalid latitude and longitude are rejected
        assert (
            await client.post(
                f"/api/v1/tracking/{alloc_id}/location",
                headers=vol_h,
                json={"latitude": 95.0, "longitude": 77.6},
            )
        ).status_code == 422
        assert (
            await client.post(
                f"/api/v1/tracking/{alloc_id}/location",
                headers=vol_h,
                json={"latitude": 12.9, "longitude": -185.0},
            )
        ).status_code == 422

        # 5. Stale location (> 15 min old) is rejected
        stale_ts = (utc_now() - timedelta(minutes=20)).isoformat()
        assert (
            await client.post(
                f"/api/v1/tracking/{alloc_id}/location",
                headers=vol_h,
                json={"latitude": 12.9716, "longitude": 77.5946, "recorded_at": stale_ts},
            )
        ).status_code == 400

        # 3. Valid GPS update is saved
        t1 = utc_now()
        loc_res = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={
                "latitude": 12.9716,
                "longitude": 77.5946,
                "accuracy_m": 12.5,
                "heading": 90.0,
                "speed_mps": 6.5,
                "recorded_at": t1.isoformat(),
            },
        )
        assert loc_res.status_code == 200
        assert loc_res.json()["duplicate_ignored"] is False
        assert loc_res.json()["latest_location"]["latitude"] == 12.9716

        # 7. Duplicate update is handled safely without adding a duplicate breadcrumb
        dup_res = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={
                "latitude": 12.9716,
                "longitude": 77.5946,
                "recorded_at": t1.isoformat(),
            },
        )
        assert dup_res.status_code == 200
        assert dup_res.json()["duplicate_ignored"] is True

        # 8. Latest location is retrieved correctly + 10/11/15 Authorized viewers + enriched snapshot
        for hdr in (vol_h, donor_h, ngo_h, admin_h):
            g_res = await client.get(f"/api/v1/tracking/{alloc_id}", headers=hdr)
            assert g_res.status_code == 200
            snap = g_res.json()
            assert snap["latest_location"]["latitude"] == 12.9716
            assert snap["pickup_coords"]["lat"] == pytest.approx(12.9784)
            assert snap["quantity_kg"] == pytest.approx(8.0)
            assert snap["gps_pings_count"] >= 1

        # 12/13/14 Unauthorized donor, NGO, and other volunteer are rejected
        assert (await client.get(f"/api/v1/tracking/{alloc_id}", headers=other_donor_h)).status_code == 403
        assert (await client.get(f"/api/v1/tracking/{alloc_id}", headers=other_ngo_h)).status_code == 403
        assert (await client.get(f"/api/v1/tracking/{alloc_id}", headers=other_vol_h)).status_code == 403

        # 6. Rate limiting works (30 req/min limit; 31st request returns 429)
        tracking_rate_limiter.reset()
        for i in range(30):
            r_ok = await client.post(
                f"/api/v1/tracking/{alloc_id}/location",
                headers=vol_h,
                json={"latitude": 12.97 + i * 0.0001, "longitude": 77.59},
            )
            assert r_ok.status_code == 200
        r_limited = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={"latitude": 12.99, "longitude": 77.60},
        )
        assert r_limited.status_code == 429
        tracking_rate_limiter.reset()

        # 9. Location history is bounded (<= MAX_HISTORY_POINTS = 200)
        hist_res = await client.get(f"/api/v1/tracking/{alloc_id}/history", headers=donor_h)
        assert hist_res.status_code == 200
        assert hist_res.json()["max_retained_points"] == MAX_HISTORY_POINTS
        assert 1 <= hist_res.json()["count"] <= MAX_HISTORY_POINTS

        # 16. Tracking stops correctly
        stop_res = await client.post(
            f"/api/v1/tracking/{alloc_id}/stop",
            headers=vol_h,
            json={"reason": "Arrived at NGO"},
        )
        assert stop_res.status_code == 200
        assert stop_res.json()["tracking_active"] is False

        # 17. Existing delivery lifecycle + NGO receipt remains intact
        for st in ("PICKED_UP", "DELIVERED"):
            assert (
                await client.patch(
                    f"/api/v1/volunteers/tasks/{task_id}/status",
                    headers=vol_h,
                    json={"status": st},
                )
            ).status_code == 200

        rec_res = await client.post(
            f"/api/v1/ngos/deliveries/{alloc_id}/confirm-receipt",
            headers=ngo_h,
            json={"received_quantity": 20, "damaged_quantity": 0},
        )
        assert rec_res.status_code == 200
    finally:
        db = mongo_manager.get_database()
        if donation_ids:
            await db["delivery_locations"].delete_many({"task_id": {"$exists": True}})
        await _cleanup_redistribution_records(donation_ids)
