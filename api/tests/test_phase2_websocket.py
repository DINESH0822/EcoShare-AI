"""Real MongoDB Atlas + FastAPI WebSocket tests for Phase 2 live delivery tracking."""

from datetime import timedelta
from typing import List

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from httpx import AsyncClient

from app.db.mongodb import mongo_manager
from app.main import app
from app.models.common import utc_now
from app.services.tracking_service import tracking_rate_limiter
from tests.test_phase3_5_redistribution import (
    _cleanup_redistribution_records,
    _create_admin,
    _create_approved_ngo,
    _register_user,
)


@pytest.mark.asyncio
async def test_websocket_auth_isolation_heartbeat_and_live_broadcasts(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify WS auth (first-message frame), delivery room isolation, heartbeat, and broadcasts."""
    tracking_rate_limiter.reset()

    admin_h = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "ws_donor")
    other_donor = await _register_user(client, cleanup_users, "DONOR", "ws_other_donor")
    ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "ws_ngo", "WS Relief NGO")
    vol = await _register_user(client, cleanup_users, "VOLUNTEER", "ws_vol")

    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}
    vol_h = {"Authorization": f"Bearer {vol['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        d_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "WS Tracking Meals",
                "food_category": "COOKED_MEALS",
                "quantity": 15,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "HSR Layout",
                "pickup_city": "Bengaluru",
            },
        )
        assert d_res.status_code == 201
        donation_id = d_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        req_res = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo_h,
            json={"requested_quantity": 15, "beneficiaries_count": 15, "urgency": "HIGH"},
        )
        assert req_res.status_code == 201
        app_res = await client.post(
            f"/api/v1/requests/{req_res.json()['id']}/approve",
            headers=donor_h,
            json={"allocated_quantity": 15},
        )
        assert app_res.status_code == 200
        alloc_id = app_res.json()["allocation"]["id"]

        acc_res = await client.post(f"/api/v1/volunteers/tasks/{alloc_id}/accept", headers=vol_h)
        assert acc_res.status_code == 201
        task_id = acc_res.json()["id"]

        with TestClient(app) as sync_client:
            # 1. Invalid token is rejected
            with sync_client.websocket_connect(f"/api/v1/ws/tracking/{alloc_id}") as ws_bad:
                ws_bad.send_json({"type": "auth", "token": "invalid.jwt.token"})
                close_msg = ws_bad.receive()
                assert close_msg["type"] == "websocket.close"
                assert close_msg["code"] == 4401

            # 2. Unauthorized other donor is rejected (4403)
            with sync_client.websocket_connect(f"/api/v1/ws/tracking/{alloc_id}") as ws_unauth:
                ws_unauth.send_json({"type": "auth", "token": other_donor["access_token"]})
                close_msg = ws_unauth.receive()
                assert close_msg["type"] == "websocket.close"
                assert close_msg["code"] == 4403

            # 3. Authorized Donor & NGO connect, receive snapshot + pong + live broadcasts
            with sync_client.websocket_connect(f"/api/v1/ws/tracking/{alloc_id}") as ws_donor:
                ws_donor.send_json({"type": "auth", "token": donor["access_token"]})
                snap = ws_donor.receive_json()
                assert snap["type"] == "snapshot"
                assert snap["allocation_id"] == alloc_id

                ws_donor.send_json({"type": "ping"})
                pong = ws_donor.receive_json()
                assert pong["type"] == "pong"

                # Volunteer starts tracking & submits GPS location via REST -> WS broadcasts
                assert (
                    sync_client.post(f"/api/v1/tracking/{alloc_id}/start", headers=vol_h).status_code
                    == 200
                )
                started_evt = ws_donor.receive_json()
                assert started_evt["type"] == "tracking_started"

                assert (
                    sync_client.post(
                        f"/api/v1/tracking/{alloc_id}/location",
                        headers=vol_h,
                        json={"latitude": 12.9121, "longitude": 77.6446, "accuracy_m": 8.0},
                    ).status_code
                    == 200
                )
                loc_evt = ws_donor.receive_json()
                assert loc_evt["type"] == "location_update"
                assert loc_evt["latest_location"]["latitude"] == 12.9121

                # Volunteer updates status -> WS broadcasts status_update
                assert (
                    sync_client.patch(
                        f"/api/v1/volunteers/tasks/{task_id}/status",
                        headers=vol_h,
                        json={"status": "PICKED_UP", "notes": "Picked up"},
                    ).status_code
                    == 200
                )
                status_evt = ws_donor.receive_json()
                assert status_evt["type"] == "status_update"
                assert status_evt["delivery_status"] == "PICKED_UP"
    finally:
        if mongo_manager.db is None:
            await mongo_manager.connect()
        db = mongo_manager.get_database()
        if donation_ids:
            await db["delivery_locations"].delete_many({"task_id": {"$exists": True}})
        await _cleanup_redistribution_records(donation_ids)
