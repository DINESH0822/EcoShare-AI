"""Integration tests for EcoShare 2.0 readiness, NGO doc RBAC, demand capture, routing/geofence/SLA, notifications WS, and confirmation-gated EcoBot actions."""

from datetime import timedelta
from typing import List
from unittest.mock import AsyncMock, patch

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from httpx import AsyncClient

from app.core.config import Settings
from app.db.collections import COLLECTIONS
from app.db.mongodb import mongo_manager
from app.main import app
from app.models.common import utc_now
from app.services import llm_client, routing_service
from app.services.storage_service import storage_service
from app.services.tracking_service import tracking_rate_limiter
from tests.test_phase2_stakeholders import VALID_PDF_BYTES
from tests.test_phase3_5_redistribution import (
    _cleanup_redistribution_records,
    _create_admin,
    _create_approved_ngo,
    _register_user,
)


@pytest.mark.asyncio
async def test_health_ready_and_protected_ngo_documents(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify /health/ready and owner/Admin RBAC enforcement on private ngo_documents."""
    ready = await client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    rbody = ready.json()
    assert rbody["database"] == "connected"
    assert rbody["ml_model_ready"] is True
    assert isinstance(rbody["llm_configured"], bool)

    admin_h = await _create_admin(cleanup_users)
    ngo_owner = await _create_approved_ngo(client, cleanup_users, admin_h, "doc_own", "Doc Owner NGO")
    ngo_other = await _create_approved_ngo(client, cleanup_users, admin_h, "doc_oth", "Doc Other NGO")
    donor = await _register_user(client, cleanup_users, "DONOR", "doc_donor")

    ngo_owner_h = {"Authorization": f"Bearer {ngo_owner['access_token']}"}
    ngo_other_h = {"Authorization": f"Bearer {ngo_other['access_token']}"}
    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}

    uploaded_keys: List[str] = []
    try:
        up_res = await client.post(
            "/api/v1/ngos/documents",
            headers=ngo_owner_h,
            files={"file": ("secret_reg.pdf", VALID_PDF_BYTES, "application/pdf")},
        )
        assert up_res.status_code == 201
        doc_meta = up_res.json()["profile"]["supporting_documents"][0]
        uploaded_keys.append(doc_meta["storage_key"])
        doc_url = doc_meta["url"]

        # Unauthenticated request rejected (401)
        anon_get = await client.get(doc_url)
        assert anon_get.status_code == 401

        # Donor and another NGO rejected (403)
        assert (await client.get(doc_url, headers=donor_h)).status_code == 403
        assert (await client.get(doc_url, headers=ngo_other_h)).status_code == 403

        # Owning NGO and Admin succeed (200)
        owner_get = await client.get(doc_url, headers=ngo_owner_h)
        assert owner_get.status_code == 200
        assert owner_get.content == VALID_PDF_BYTES

        admin_get = await client.get(doc_url, headers=admin_h)
        assert admin_get.status_code == 200
        assert admin_get.content == VALID_PDF_BYTES
    finally:
        for key in uploaded_keys:
            await storage_service.delete_by_key_async(key)


@pytest.mark.asyncio
async def test_demand_history_capture_routing_geofence_sla_and_ecobot_actions(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify automatic demand_history funnel capture, server routing + geofence/SLA alerts, and EcoBot action proposals."""
    tracking_rate_limiter.reset()
    routing_service.clear_route_cache()

    admin_h = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "v2_donor")
    ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "v2_ngo", "V2 Relief NGO")
    ngo2 = await _create_approved_ngo(client, cleanup_users, admin_h, "v2_ngo2", "V2 Bystander NGO")
    vol = await _register_user(client, cleanup_users, "VOLUNTEER", "v2_vol")

    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}
    ngo2_h = {"Authorization": f"Bearer {ngo2['access_token']}"}
    vol_h = {"Authorization": f"Bearer {vol['access_token']}"}

    db = mongo_manager.get_database()
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one(
        {"user_id": ObjectId(ngo["user"]["id"])}
    )
    assert ngo_profile is not None

    # Set valid coordinates on NGO destination
    await client.put(
        "/api/v1/ngos/profile",
        headers=ngo_h,
        json={
            "organization_name": "V2 Relief NGO",
            "city": "Bengaluru",
            "address": "Koramangala NGO Hub",
            "latitude": 12.9352,
            "longitude": 77.6245,
        },
    )

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        # 1. Create donation near Indiranagar (12.9716, 77.5946)
        d_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "V2 Millet Meals",
                "food_category": "COOKED_MEALS",
                "quantity": 20,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=5)).isoformat(),
                "pickup_address": "MG Road Kitchen",
                "pickup_city": "Bengaluru",
                "latitude": 12.9716,
                "longitude": 77.5946,
            },
        )
        assert d_res.status_code == 201
        donation_id = d_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        # 2. NGO submits request -> captures demand_history requested_qty_kg
        req_res = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo_h,
            json={"requested_quantity": 20, "beneficiaries_count": 20, "urgency": "HIGH"},
        )
        assert req_res.status_code == 201
        req_id = req_res.json()["id"]

        # 3. Donor asks EcoBot to propose approving the pending request
        bot_prop_res = await client.post(
            "/api/v1/chatbot/query",
            headers=donor_h,
            json={"message": f"Approve pending request {req_id}"},
        )
        assert bot_prop_res.status_code == 200
        bot_body = bot_prop_res.json()
        proposal = bot_body.get("action_proposal")
        assert proposal is not None
        assert proposal["status"] == "PENDING_CONFIRMATION"
        assert proposal["action_type"] == "approve_ngo_request"

        # Before confirmation, DB request must remain PENDING (no unauthorized mutation!)
        req_before = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": ObjectId(req_id)})
        assert req_before is not None and req_before["status"] == "PENDING"

        # Cross-user confirmation MUST be forbidden (403)
        wrong_confirm = await client.post(
            f"/api/v1/chatbot/actions/{proposal['id']}/confirm", headers=ngo2_h
        )
        assert wrong_confirm.status_code == 403

        # Donor confirms -> executes allocation and logs AGENT_ACTION_CONFIRMED
        ok_confirm = await client.post(
            f"/api/v1/chatbot/actions/{proposal['id']}/confirm", headers=donor_h
        )
        assert ok_confirm.status_code == 200
        assert ok_confirm.json()["idempotent"] is False
        assert ok_confirm.json()["proposal"]["status"] == "EXECUTED"

        # Re-confirming is idempotent and does not fail or double-allocate
        re_confirm = await client.post(
            f"/api/v1/chatbot/actions/{proposal['id']}/confirm", headers=donor_h
        )
        assert re_confirm.status_code == 200
        assert re_confirm.json()["idempotent"] is True

        alloc_doc = await db[COLLECTIONS["ALLOCATIONS"]].find_one({"request_id": ObjectId(req_id)})
        assert alloc_doc is not None
        alloc_id = str(alloc_doc["_id"])

        audit_confirm = await db[COLLECTIONS["AUDIT_LOGS"]].find_one(
            {"actor_user_id": ObjectId(donor["user"]["id"]), "action": "AGENT_ACTION_CONFIRMED"}
        )
        assert audit_confirm is not None

        # 4. Volunteer proposes availability change and CANCELS -> profile unchanged
        vol_cancel_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=vol_h,
            json={"message": "Set my availability to BUSY"},
        )
        assert vol_cancel_bot.status_code == 200
        vol_prop = vol_cancel_bot.json().get("action_proposal")
        assert vol_prop is not None and vol_prop["action_type"] == "set_volunteer_availability"

        cancel_res = await client.post(
            f"/api/v1/chatbot/actions/{vol_prop['id']}/cancel", headers=vol_h
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["proposal"]["status"] == "CANCELLED"
        vol_prof = await db[COLLECTIONS["VOLUNTEER_PROFILES"]].find_one(
            {"user_id": ObjectId(vol["user"]["id"])}
        )
        assert vol_prof is not None and vol_prof["availability_status"] == "AVAILABLE"

        # 5. Volunteer accepts open pickup task & tests route fallback + geofence + SLA
        acc_res = await client.post(f"/api/v1/volunteers/tasks/{alloc_id}/accept", headers=vol_h)
        assert acc_res.status_code == 201
        task_id = acc_res.json()["id"]

        assert (await client.post(f"/api/v1/tracking/{alloc_id}/start", headers=vol_h)).status_code == 200

        # Ping en-route to pickup (1.4 km away) -> server /route falls back cleanly when OSRM fails
        ping_enroute = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={"latitude": 12.9600, "longitude": 77.6000, "accuracy_m": 8.0},
        )
        assert ping_enroute.status_code == 200
        assert ping_enroute.json()["geofence_status"] == "EN_ROUTE"

        with patch("app.services.routing_service._fetch_osrm_route", new_callable=AsyncMock) as mock_osrm:
            mock_osrm.side_effect = RuntimeError("OSRM offline")
            route_res = await client.get(f"/api/v1/tracking/{alloc_id}/route", headers=donor_h)
            assert route_res.status_code == 200
            rb = route_res.json()
            assert rb["available"] is True
            assert rb["route_source"] == "haversine_fallback"
            assert rb["distance_km"] > 0

        # Ping right at Pickup coords -> AT_PICKUP geofence
        ping_pickup = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={"latitude": 12.9716, "longitude": 77.5946, "accuracy_m": 5.0},
        )
        assert ping_pickup.status_code == 200
        assert ping_pickup.json()["geofence_status"] == "AT_PICKUP"

        # Unauthorized bystander NGO cannot view route
        assert (await client.get(f"/api/v1/tracking/{alloc_id}/route", headers=ngo2_h)).status_code == 403

        # Transition task to PICKED_UP and ping at NGO drop -> AT_NGO geofence
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task_id}/status",
                headers=vol_h,
                json={"status": "PICKED_UP", "notes": "Picked up batch"},
            )
        ).status_code == 200

        ping_ngo = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={"latitude": 12.9352, "longitude": 77.6245, "accuracy_m": 6.0},
        )
        assert ping_ngo.status_code == 200
        assert ping_ngo.json()["geofence_status"] == "AT_NGO"

        # Force donation expiry into past and ping -> triggers OVERDUE SLA alert
        await db[COLLECTIONS["DONATIONS"]].update_one(
            {"_id": ObjectId(donation_id)},
            {"$set": {"expires_at": now - timedelta(minutes=15)}},
        )
        ping_late = await client.post(
            f"/api/v1/tracking/{alloc_id}/location",
            headers=vol_h,
            json={"latitude": 12.9354, "longitude": 77.6246, "accuracy_m": 6.0},
        )
        assert ping_late.status_code == 200
        assert ping_late.json()["delay_alert"] is True
        assert ping_late.json()["sla_status"] == "OVERDUE"

        # 6. Deliver, NGO confirm receipt, and distribute -> check demand_history accumulated all funnel steps
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task_id}/status",
                headers=vol_h,
                json={"status": "DELIVERED", "notes": "Delivered cleanly"},
            )
        ).status_code == 200
        assert (
            await client.post(
                f"/api/v1/ngos/deliveries/{alloc_id}/confirm-receipt",
                headers=ngo_h,
                json={"received_quantity": 20, "damaged_quantity": 0},
            )
        ).status_code == 200
        assert (
            await client.post(
                f"/api/v1/ngos/deliveries/{alloc_id}/distribute",
                headers=ngo_h,
                json={
                    "beneficiary_group_name": "Night Shelter",
                    "distributed_quantity": 20,
                    "beneficiaries_served": 20,
                },
            )
        ).status_code == 201

        dh_doc = await db[COLLECTIONS["DEMAND_HISTORY"]].find_one(
            {"ngo_profile_id": ngo_profile["_id"], "food_category": "COOKED_MEALS"}
        )
        assert dh_doc is not None
        assert float(dh_doc.get("requested_qty_kg") or 0) == pytest.approx(8.0)
        assert float(dh_doc.get("allocated_qty_kg") or 0) == pytest.approx(8.0)
        assert float(dh_doc.get("received_qty_kg") or 0) == pytest.approx(8.0)
        assert float(dh_doc.get("distributed_qty_kg") or 0) == pytest.approx(8.0)
        assert int(dh_doc.get("beneficiaries_served") or 0) == 20

        # Also test mocked LLM calling propose_set_volunteer_availability tool + reload persistence
        tool_call_resp = llm_client.LLMCompletionResult(
            content="",
            tool_calls=[
                llm_client.LLMToolCall(
                    id="call_prop_1",
                    name="propose_set_volunteer_availability",
                    arguments_json='{"availability_status": "UNAVAILABLE"}',
                )
            ],
            model="mock-small-llm",
        )
        final_resp = llm_client.LLMCompletionResult(
            content="I've prepared the availability update to UNAVAILABLE. Click Confirm Action to proceed.",
            tool_calls=[],
            model="mock-small-llm",
        )
        with (
            patch("app.services.llm_client.is_llm_configured", return_value=True),
            patch(
                "app.services.llm_client.create_chat_completion",
                new=AsyncMock(side_effect=[tool_call_resp, final_resp]),
            ),
        ):
            llm_prop = await client.post(
                "/api/v1/chatbot/query",
                headers=vol_h,
                json={"message": "Mark me unavailable for dispatch"},
            )
            assert llm_prop.status_code == 200
            lbody = llm_prop.json()
            assert lbody["mode"] == "llm"
            assert lbody["action_proposal"] is not None
            assert lbody["action_proposal"]["status"] == "PENDING_CONFIRMATION"
            assert "propose_set_volunteer_availability" in lbody["tools_used"]

        sess = await client.get("/api/v1/chatbot/session", headers=vol_h)
        assert sess.status_code == 200
        bot_msgs = [m for m in sess.json()["messages"] if m.get("action_proposal")]
        assert len(bot_msgs) >= 1
    finally:
        await db[COLLECTIONS["DEMAND_HISTORY"]].delete_many({"ngo_profile_id": ngo_profile["_id"]})
        await db[COLLECTIONS["DELIVERY_LOCATIONS"]].delete_many({"volunteer_user_id": ObjectId(vol["user"]["id"])})
        await db[COLLECTIONS["CHAT_MESSAGES"]].delete_many(
            {"user_id": {"$in": [ObjectId(donor["user"]["id"]), ObjectId(vol["user"]["id"])]}}
        )
        await db[COLLECTIONS["CHAT_SESSIONS"]].delete_many(
            {"user_id": {"$in": [ObjectId(donor["user"]["id"]), ObjectId(vol["user"]["id"])]}}
        )
        await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].delete_many(
            {"user_id": {"$in": [ObjectId(donor["user"]["id"]), ObjectId(vol["user"]["id"])]}}
        )
        await _cleanup_redistribution_records(donation_ids)


@pytest.mark.asyncio
async def test_notifications_websocket_realtime_push_and_auth(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify WS /api/v1/ws/notifications rejects bad auth and pushes live notifications to authenticated recipient."""
    admin_h = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "ws_notif_donor")
    ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "ws_notif_ngo", "WS Notif NGO")
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}
    now = utc_now()
    donation_ids: List[ObjectId] = []

    try:
        d_res = await client.post(
            "/api/v1/donations",
            headers={"Authorization": f"Bearer {donor['access_token']}"},
            json={
                "food_name": "WS Notif Pasta",
                "food_category": "COOKED_MEALS",
                "quantity": 10,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "Indiranagar",
                "pickup_city": "Bengaluru",
            },
        )
        assert d_res.status_code == 201
        donation_id = d_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        with TestClient(app) as sync_client:
            # Bad token fails with 4401
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_bad:
                ws_bad.send_json({"type": "auth", "token": "bad.jwt.token"})
                close_msg = ws_bad.receive()
                assert close_msg["type"] == "websocket.close"
                assert close_msg["code"] == 4401

            # Authenticated Donor receives snapshot, ping/pong, and live NGO request notification
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_donor:
                ws_donor.send_json({"type": "auth", "token": donor["access_token"]})
                snap = ws_donor.receive_json()
                assert snap["type"] == "snapshot"
                assert isinstance(snap["items"], list)

                ws_donor.send_json({"type": "ping"})
                assert ws_donor.receive_json()["type"] == "pong"

                # Trigger notification via NGO submitting request
                req_res = sync_client.post(
                    f"/api/v1/donations/{donation_id}/requests",
                    headers=ngo_h,
                    json={"requested_quantity": 5, "beneficiaries_count": 5, "urgency": "HIGH"},
                )
                assert req_res.status_code == 201

                pushed = ws_donor.receive_json()
                assert pushed["type"] == "notification"
                assert pushed["notification"]["category"] == "REQUEST"
                assert "WS Notif Pasta" in pushed["notification"]["message"]
    finally:
        if mongo_manager.db is None:
            await mongo_manager.connect()
        db = mongo_manager.get_database()
        await db[COLLECTIONS["DEMAND_HISTORY"]].delete_many({"ngo_user_id": ObjectId(ngo["user"]["id"])})
        await _cleanup_redistribution_records(donation_ids)


@pytest.mark.asyncio
async def test_llm_multi_key_rotation_and_backup_failover(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify multiple LLM API keys rotate on HTTP 429 and fail over cleanly without crashing."""
    import httpx

    llm_client.clear_llm_cooldowns()
    donor = await _register_user(client, cleanup_users, "DONOR", "llmmk_donor")
    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}

    cfg = Settings(
        LLM_ENABLED=True,
        LLM_API_BASE_URL="https://api.groq.com/openai/v1",
        LLM_API_KEY="gsk_test_primary_11111111",
        LLM_API_KEYS="gsk_test_secondary_22222222",
        LLM_MODEL="llama-3.3-70b-versatile",
        LLM_FALLBACK_API_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai/",
        LLM_FALLBACK_API_KEY="AIza_backup_key_33333333",
        LLM_FALLBACK_MODEL="gemini-2.5-flash",
    )
    assert len(cfg.llm_provider_targets) == 3

    seen_auth_headers: List[str] = []

    async def fake_post(_client, url, headers=None, json=None):  # type: ignore[no-untyped-def]
        auth = str((headers or {}).get("Authorization") or "")
        seen_auth_headers.append(auth)
        req = httpx.Request("POST", str(url))
        if "gsk_test_primary_11111111" in auth:
            return httpx.Response(429, request=req, json={"error": "rate limit"})
        return httpx.Response(
            200,
            request=req,
            json={
                "model": "llama-3.3-70b-versatile",
                "choices": [{"message": {"content": "Rotated smoothly to healthy key!"}, "finish_reason": "stop"}],
            },
        )

    with patch("app.services.llm_client._post_completion_http", new=fake_post):
        res = await llm_client.create_chat_completion(
            [{"role": "user", "content": "hi"}], settings=cfg
        )
        assert res.content == "Rotated smoothly to healthy key!"
        assert len(seen_auth_headers) == 2
        assert "gsk_test_primary_11111111" in seen_auth_headers[0]
        assert "gsk_test_secondary_22222222" in seen_auth_headers[1]

    # Even if ALL keys fail with 429, EcoBot falls back to deterministic rule mode without crashing
    async def all_fail_post(_client, url, headers=None, json=None):  # type: ignore[no-untyped-def]
        return httpx.Response(429, request=httpx.Request("POST", str(url)), json={"error": "exhausted"})

    try:
        with (
            patch("app.core.config.get_settings", return_value=cfg),
            patch("app.services.llm_client.get_settings", return_value=cfg),
            patch("app.services.llm_client._post_completion_http", new=all_fail_post),
        ):
            bot_res = await client.post(
                "/api/v1/chatbot/query",
                headers=donor_h,
                json={"message": "Show my donations"},
            )
            assert bot_res.status_code == 200
            assert bot_res.json()["mode"] == "fallback"
    finally:
        db = mongo_manager.get_database()
        await db[COLLECTIONS["CHAT_MESSAGES"]].delete_many({"user_id": ObjectId(donor["user"]["id"])})
        await db[COLLECTIONS["CHAT_SESSIONS"]].delete_many({"user_id": ObjectId(donor["user"]["id"])})

