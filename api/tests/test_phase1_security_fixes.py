"""Phase 1 Security Corrections regression tests (unit + ASGI/WebSocket + MongoDB integration)."""

import uuid
from datetime import timedelta
from types import SimpleNamespace
from typing import List
from unittest.mock import patch

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from httpx import AsyncClient
from starlette.websockets import WebSocketDisconnect

from app.api.dependencies import _bound_ws_reason
from app.core.config import Settings, get_settings
from app.core.rate_limiter import (
    _MAX_TRACKED_BUCKETS,
    SlidingWindowRateLimiter,
    auth_rate_limiter,
    extract_client_ip,
)
from app.core.security import create_access_token
from app.db.collections import COLLECTIONS
from app.db.mongodb import mongo_manager
from app.main import app
from app.models.common import AccountStatus, UserRole, utc_now
from app.services import chatbot_tools
from app.services.storage_service import storage_service
from tests.test_phase2_stakeholders import VALID_PNG_BYTES
from tests.test_phase3_5_redistribution import (
    _cleanup_redistribution_records,
    _create_admin,
    _create_approved_ngo,
    _register_user,
)


def _fake_request(peer_host: str | None, headers: dict[str, str] | None = None) -> SimpleNamespace:
    return SimpleNamespace(
        client=SimpleNamespace(host=peer_host) if peer_host is not None else None,
        headers={k.lower(): v for k, v in (headers or {}).items()},
        url=SimpleNamespace(path="/api/v1/auth/login"),
    )


# ---------------------------------------------------------------------------
# 1. Rate Limiter X-Forwarded-For Spoofing Unit + Integration Tests
# ---------------------------------------------------------------------------


def test_extract_client_ip_ignores_untrusted_xff_and_parses_trusted_right_to_left() -> None:
    """Direct peers never get to spoof X-Forwarded-For; trusted proxies resolve rightmost untrusted IP."""
    dev_cfg = Settings(
        MONGODB_URI="mongodb://localhost:27017",
        JWT_SECRET_KEY="x" * 32,
        APP_ENV="development",
        TRUSTED_PROXY_CIDRS="",
    )
    # Untrusted peer cannot spoof XFF
    req_untrusted = _fake_request("203.0.113.10", {"x-forwarded-for": "1.2.3.4"})
    assert extract_client_ip(req_untrusted, dev_cfg) == "203.0.113.10"

    req_local_untrusted = _fake_request("127.0.0.1", {"x-forwarded-for": "8.8.8.8"})
    assert extract_client_ip(req_local_untrusted, dev_cfg) == "127.0.0.1"

    # Production auto-defaults private/loopback/CGNAT proxy CIDRs
    prod_cfg = Settings(
        MONGODB_URI="mongodb://localhost:27017",
        JWT_SECRET_KEY="x" * 32,
        APP_ENV="production",
        TRUSTED_PROXY_CIDRS="",
    )
    # Attacker injects spoofed left IP, Render proxy appends real client IP on the right
    req_spoofed = _fake_request(
        "10.0.1.5",
        {"x-forwarded-for": "1.1.1.1, 2.2.2.2, 198.51.100.77"},
    )
    assert extract_client_ip(req_spoofed, prod_cfg) == "198.51.100.77"

    # Trailing trusted internal hops are stripped right-to-left
    req_multi_hop = _fake_request(
        "127.0.0.1",
        {"x-forwarded-for": "9.9.9.9, 198.51.100.88, 10.2.3.4"},
    )
    assert extract_client_ip(req_multi_hop, prod_cfg) == "198.51.100.88"

    # Malformed rightmost XFF falls back safely to peer IP without trusting spoofed left hop
    req_malformed = _fake_request(
        "10.0.1.5",
        {"x-forwarded-for": "8.8.8.8, garbage-not-ip"},
    )
    assert extract_client_ip(req_malformed, prod_cfg) == "10.0.1.5"

    # Oversized XFF header is rejected safely
    req_oversized = _fake_request(
        "10.0.1.5",
        {"x-forwarded-for": "198.51.100.1," * 100},
    )
    assert extract_client_ip(req_oversized, prod_cfg) == "10.0.1.5"

    # IPv6 address normalization collapses alternate spellings to identical key
    req_v6_a = _fake_request("10.0.1.5", {"x-forwarded-for": "2001:0db8:0000:0000::1"})
    req_v6_b = _fake_request("10.0.1.5", {"x-forwarded-for": "2001:db8::1"})
    assert extract_client_ip(req_v6_a, prod_cfg) == "2001:db8::1"
    assert extract_client_ip(req_v6_a, prod_cfg) == extract_client_ip(req_v6_b, prod_cfg)


def test_rate_limiter_bounds_bucket_cardinality() -> None:
    """SlidingWindowRateLimiter evicts stale/overflow keys so memory remains bounded."""
    limiter = SlidingWindowRateLimiter()
    for idx in range(_MAX_TRACKED_BUCKETS + 50):
        limiter.check(key=f"ip_{idx}:/login", max_requests=5, window_seconds=60)
    assert len(limiter._requests) <= _MAX_TRACKED_BUCKETS


@pytest.mark.asyncio
async def test_auth_rate_limit_cannot_be_bypassed_by_xff_spoofing(client: AsyncClient) -> None:
    """Rotating X-Forwarded-For headers must not bypass /api/v1/auth/login rate limits."""
    settings = get_settings()
    email = f"xff_direct_{uuid.uuid4().hex[:8]}@example.com"

    # 1. Direct client (untrusted proxy) rotating XFF cannot evade limit
    auth_rate_limiter.reset()
    for i in range(settings.AUTH_RATE_LIMIT_REQUESTS):
        resp = await client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": f"203.0.113.{i + 1}"},
            json={"email": email, "password": "WrongPassword123"},
        )
        assert resp.status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login",
        headers={"X-Forwarded-For": "203.0.113.250"},
        json={"email": email, "password": "WrongPassword123"},
    )
    assert blocked.status_code == 429

    # 2. Behind trusted proxy (127.0.0.1), rotating leftmost spoofed IP still hits rightmost client bucket
    auth_rate_limiter.reset()
    proxy_cfg = Settings(
        MONGODB_URI=settings.MONGODB_URI,
        JWT_SECRET_KEY=settings.JWT_SECRET_KEY,
        AUTH_RATE_LIMIT_REQUESTS=settings.AUTH_RATE_LIMIT_REQUESTS,
        AUTH_RATE_LIMIT_WINDOW_SECONDS=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
        TRUSTED_PROXY_CIDRS="127.0.0.1/32",
    )
    with patch("app.core.rate_limiter.get_settings", return_value=proxy_cfg):
        for i in range(settings.AUTH_RATE_LIMIT_REQUESTS):
            resp = await client.post(
                "/api/v1/auth/login",
                headers={"X-Forwarded-For": f"192.0.2.{i + 1}, 198.51.100.42"},
                json={"email": email, "password": "WrongPassword123"},
            )
            assert resp.status_code == 401

        blocked_proxy = await client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "192.0.2.254, 198.51.100.42"},
            json={"email": email, "password": "WrongPassword123"},
        )
        assert blocked_proxy.status_code == 429

        # Distinct real downstream client behind same proxy is unaffected
        other_client = await client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "198.51.100.43"},
            json={"email": email, "password": "WrongPassword123"},
        )
        assert other_client.status_code == 401


# ---------------------------------------------------------------------------
# 2. Volunteer Donation Detail IDOR Authorization Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_donation_detail_idor_enforces_ownership_and_assignment(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify Donor ownership, Volunteer assignment-scoping, NGO open/linked rules, and Admin access."""
    admin_h = await _create_admin(cleanup_users)
    donor_owner = await _register_user(client, cleanup_users, "DONOR", "idor_donor_own")
    donor_other = await _register_user(client, cleanup_users, "DONOR", "idor_donor_oth")
    pending_ngo = await _register_user(client, cleanup_users, "NGO", "idor_ngo_pend")
    approved_ngo = await _create_approved_ngo(
        client, cleanup_users, admin_h, "idor_ngo_app", "IDOR Approved NGO"
    )
    unrelated_ngo = await _create_approved_ngo(
        client, cleanup_users, admin_h, "idor_ngo_unrel", "IDOR Unrelated NGO"
    )
    vol_assigned = await _register_user(client, cleanup_users, "VOLUNTEER", "idor_vol_ok")
    vol_unassigned = await _register_user(client, cleanup_users, "VOLUNTEER", "idor_vol_bad")
    vol_other_task = await _register_user(client, cleanup_users, "VOLUNTEER", "idor_vol_other")

    donor_h = {"Authorization": f"Bearer {donor_owner['access_token']}"}
    donor_other_h = {"Authorization": f"Bearer {donor_other['access_token']}"}
    pending_ngo_h = {"Authorization": f"Bearer {pending_ngo['access_token']}"}
    approved_ngo_h = {"Authorization": f"Bearer {approved_ngo['access_token']}"}
    unrelated_ngo_h = {"Authorization": f"Bearer {unrelated_ngo['access_token']}"}
    vol_assigned_h = {"Authorization": f"Bearer {vol_assigned['access_token']}"}
    vol_unassigned_h = {"Authorization": f"Bearer {vol_unassigned['access_token']}"}
    vol_other_h = {"Authorization": f"Bearer {vol_other_task['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        # Create target donation and secondary donation
        d1_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "IDOR Protected Meals",
                "food_category": "COOKED_MEALS",
                "quantity": 20,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "12 Private Kitchen Lane",
                "pickup_city": "Bengaluru",
                "latitude": 12.9716,
                "longitude": 77.5946,
            },
        )
        assert d1_res.status_code == 201
        don1_id = d1_res.json()["id"]
        donation_ids.append(ObjectId(don1_id))

        d2_res = await client.post(
            "/api/v1/donations",
            headers=donor_other_h,
            json={
                "food_name": "Other Kitchen Meals",
                "food_category": "COOKED_MEALS",
                "quantity": 10,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "99 Other Rd",
                "pickup_city": "Bengaluru",
            },
        )
        assert d2_res.status_code == 201
        don2_id = d2_res.json()["id"]
        donation_ids.append(ObjectId(don2_id))

        # Before assignment: owner Donor, approved NGO, Admin succeed; other Donor, pending NGO, all Volunteers get 403
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=donor_h)).status_code == 200
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=approved_ngo_h)).status_code == 200
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=admin_h)).status_code == 200
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=donor_other_h)).status_code == 403
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=pending_ngo_h)).status_code == 403
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=vol_unassigned_h)).status_code == 403
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=vol_assigned_h)).status_code == 403

        # Allocate don1 -> approved_ngo and accept as vol_assigned
        r1 = await client.post(
            f"/api/v1/donations/{don1_id}/requests",
            headers=approved_ngo_h,
            json={"requested_quantity": 20, "beneficiaries_count": 20, "urgency": "HIGH"},
        )
        assert r1.status_code == 201
        a1 = await client.post(
            f"/api/v1/requests/{r1.json()['id']}/approve",
            headers=donor_h,
            json={"allocated_quantity": 20},
        )
        assert a1.status_code == 200
        alloc1_id = a1.json()["allocation"]["id"]
        assert (
            await client.post(f"/api/v1/volunteers/tasks/{alloc1_id}/accept", headers=vol_assigned_h)
        ).status_code == 201

        # Also assign vol_other_task to don2 (a DIFFERENT donation)
        r2 = await client.post(
            f"/api/v1/donations/{don2_id}/requests",
            headers=unrelated_ngo_h,
            json={"requested_quantity": 10, "beneficiaries_count": 10, "urgency": "MEDIUM"},
        )
        assert r2.status_code == 201
        a2 = await client.post(
            f"/api/v1/requests/{r2.json()['id']}/approve",
            headers=donor_other_h,
            json={"allocated_quantity": 10},
        )
        assert a2.status_code == 200
        alloc2_id = a2.json()["allocation"]["id"]
        assert (
            await client.post(f"/api/v1/volunteers/tasks/{alloc2_id}/accept", headers=vol_other_h)
        ).status_code == 201

        # After assignment: vol_assigned can access don1, while unassigned & other-task volunteer get 403
        assigned_detail = await client.get(f"/api/v1/donations/{don1_id}", headers=vol_assigned_h)
        assert assigned_detail.status_code == 200
        assert assigned_detail.json()["pickup_address"] == "12 Private Kitchen Lane"

        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=vol_unassigned_h)).status_code == 403
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=vol_other_h)).status_code == 403
        assert (await client.get(f"/api/v1/donations/{don2_id}", headers=vol_assigned_h)).status_code == 403

        # Once don1 has remaining_quantity == 0 (or is closed), unrelated NGO cannot inspect it, while linked approved_ngo still can
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=approved_ngo_h)).status_code == 200
        assert (await client.get(f"/api/v1/donations/{don1_id}", headers=unrelated_ngo_h)).status_code == 403
    finally:
        await _cleanup_redistribution_records(donation_ids)


# ---------------------------------------------------------------------------
# 3. WebSocket Authentication & Close Handling Tests
# ---------------------------------------------------------------------------


def test_ws_close_reason_bounded_for_rfc6455() -> None:
    """WebSocket close reason strings must never exceed RFC 6455 123-byte limit."""
    long_reason = "Error: " + ("é" * 200)
    bounded = _bound_ws_reason(long_reason)
    assert len(bounded.encode("utf-8")) <= 120


@pytest.mark.asyncio
async def test_websocket_auth_close_handling_and_edge_cases(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify Origin guard, pre-accept invalid Authorization rejection, malformed frames, and role/suspended closes."""
    donor = await _register_user(client, cleanup_users, "DONOR", "ws_sec_donor")
    suspended_vol = await _register_user(client, cleanup_users, "VOLUNTEER", "ws_sec_susp")

    db = mongo_manager.get_database()
    await db[COLLECTIONS["USERS"]].update_one(
        {"_id": ObjectId(suspended_vol["user"]["id"])},
        {"$set": {"account_status": AccountStatus.SUSPENDED.value}},
    )

    mismatched_role_jwt, _ = create_access_token(
        subject=donor["user"]["id"],
        role=UserRole.ADMIN.value,
    )

    settings = get_settings()
    prev_client = mongo_manager.client
    prev_db = mongo_manager.db
    orig_timeout_ms = settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS
    try:
        settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS = max(orig_timeout_ms, 20000)
        with TestClient(app) as sync_client:
            # 1. Untrusted Origin rejected before accept()
            with pytest.raises(WebSocketDisconnect):
                with sync_client.websocket_connect(
                    "/api/v1/ws/notifications",
                    headers={"Origin": "https://evil-attacker.example"},
                ):
                    pass

            # 2. Invalid Authorization header rejected before accept()
            with pytest.raises(WebSocketDisconnect):
                with sync_client.websocket_connect(
                    "/api/v1/ws/notifications",
                    headers={"Authorization": "Bearer invalid.jwt.token"},
                ):
                    pass

            with pytest.raises(WebSocketDisconnect):
                with sync_client.websocket_connect(
                    "/api/v1/ws/notifications",
                    headers={"Authorization": "Basic abcdef"},
                ):
                    pass

            # 3. Valid Authorization header + trusted Capacitor Origin succeeds immediately
            with sync_client.websocket_connect(
                "/api/v1/ws/notifications",
                headers={
                    "Origin": "https://localhost",
                    "Authorization": f"Bearer {donor['access_token']}",
                },
            ) as ws_ok:
                snap = ws_ok.receive_json()
                assert snap["type"] == "snapshot"

            # 4. Malformed JSON / wrong frame type / empty token -> 4401 close
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_bad_json:
                ws_bad_json.send_text("not-json{")
                msg = ws_bad_json.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4401

            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_empty_tok:
                ws_empty_tok.send_json({"type": "auth", "token": "   "})
                msg = ws_empty_tok.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4401

            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_ping:
                ws_ping.send_json({"type": "ping"})
                msg = ws_ping.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4401

            # 5. Token role mismatch against DB -> 4401 close
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_role_tamper:
                ws_role_tamper.send_json({"type": "auth", "token": mismatched_role_jwt})
                msg = ws_role_tamper.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4401

            # 6. Suspended account -> 4403 close
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_susp:
                ws_susp.send_json({"type": "auth", "token": suspended_vol["access_token"]})
                msg = ws_susp.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4403

            # 7. Tracking WS invalid/nonexistent allocation ID -> 4404 close
            with sync_client.websocket_connect("/api/v1/ws/tracking/not_an_oid") as ws_bad_oid:
                ws_bad_oid.send_json({"type": "auth", "token": donor["access_token"]})
                msg = ws_bad_oid.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4404
    finally:
        settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS = orig_timeout_ms
        if mongo_manager.client is not None and mongo_manager.client is not prev_client:
            mongo_manager.client.close()
        mongo_manager.client = prev_client
        mongo_manager.db = prev_db
        if mongo_manager.db is None:
            await mongo_manager.connect()


# ---------------------------------------------------------------------------
# 4. JWT Revocation (Logout & Password Change) Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_jwt_revocation_on_logout_and_password_change(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Logout revokes current JWT server-side (HTTP + WS); password change revokes all prior tokens."""
    donor = await _register_user(client, cleanup_users, "DONOR", "jwt_rev_donor")
    token1 = donor["access_token"]
    h1 = {"Authorization": f"Bearer {token1}"}

    assert (await client.get("/api/v1/auth/me", headers=h1)).status_code == 200

    # Logout revokes token1 across HTTP and WebSocket
    logout_res = await client.post("/api/v1/auth/logout", headers=h1)
    assert logout_res.status_code == 200
    assert logout_res.json()["strategy"] == "server_jwt_revocation"
    assert (await client.get("/api/v1/auth/me", headers=h1)).status_code == 401

    settings = get_settings()
    prev_client, prev_db = mongo_manager.client, mongo_manager.db
    orig_timeout_ms = settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS
    try:
        settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS = max(orig_timeout_ms, 20000)
        with TestClient(app) as sync_client:
            with sync_client.websocket_connect("/api/v1/ws/notifications") as ws_revoked:
                ws_revoked.send_json({"type": "auth", "token": token1})
                msg = ws_revoked.receive()
                assert msg["type"] == "websocket.close"
                assert msg["code"] == 4401
    finally:
        settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS = orig_timeout_ms
        if mongo_manager.client is not None and mongo_manager.client is not prev_client:
            mongo_manager.client.close()
        mongo_manager.client = prev_client
        mongo_manager.db = prev_db
        if mongo_manager.db is None:
            await mongo_manager.connect()

    # Re-login mints token2; password change increments token_version and invalidates token2
    login2 = await client.post(
        "/api/v1/auth/login",
        json={"email": donor["user"]["email"], "password": "Password123"},
    )
    assert login2.status_code == 200
    token2 = login2.json()["access_token"]
    h2 = {"Authorization": f"Bearer {token2}"}

    pw_res = await client.patch(
        "/api/v1/users/me/password",
        headers=h2,
        json={"current_password": "Password123", "new_password": "NewStrongPassword456"},
    )
    assert pw_res.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=h2)).status_code == 401

    # Fresh login after password change works seamlessly
    login3 = await client.post(
        "/api/v1/auth/login",
        json={"email": donor["user"]["email"], "password": "NewStrongPassword456"},
    )
    assert login3.status_code == 200
    token3 = login3.json()["access_token"]
    assert (
        await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token3}"})
    ).status_code == 200


# ---------------------------------------------------------------------------
# 5. EcoBot Fallback Request-ID & AppException Error-Handling Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_ecobot_fallback_approve_request_and_tracking_error_handling(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify Donor fallback 'approve request' finds request_id and tracking tool catches AppException cleanly."""
    admin_h = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "bot_fix_donor")
    ngo = await _create_approved_ngo(client, cleanup_users, admin_h, "bot_fix_ngo", "Bot Fix NGO")
    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        d_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "Fallback Bot Biryani",
                "food_category": "COOKED_MEALS",
                "quantity": 12,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=5)).isoformat(),
                "pickup_address": "10 MG Road",
                "pickup_city": "Bengaluru",
            },
        )
        assert d_res.status_code == 201
        don_id = d_res.json()["id"]
        donation_ids.append(ObjectId(don_id))

        req_res = await client.post(
            f"/api/v1/donations/{don_id}/requests",
            headers=ngo_h,
            json={"requested_quantity": 6, "beneficiaries_count": 6, "urgency": "HIGH"},
        )
        assert req_res.status_code == 201
        req_id = req_res.json()["id"]

        # Force fallback path so regex action proposal queries pending_requests without an explicit ObjectId
        with patch("app.services.llm_client.is_llm_configured", return_value=False):
            bot_res = await client.post(
                "/api/v1/chatbot/query",
                headers=donor_h,
                json={"message": "Approve the latest NGO request"},
            )
        assert bot_res.status_code == 200
        proposal = bot_res.json().get("action_proposal")
        assert proposal is not None
        assert proposal["action_type"] == "approve_ngo_request"
        assert proposal["status"] == "PENDING_CONFIRMATION"

        # Confirm the generated proposal actually resolves the pending request
        conf = await client.post(
            f"/api/v1/chatbot/actions/{proposal['id']}/confirm",
            headers=donor_h,
        )
        assert conf.status_code == 200
        assert conf.json()["proposal"]["status"] == "EXECUTED"
        db = mongo_manager.get_database()
        updated_req = await db[COLLECTIONS["DONATION_REQUESTS"]].find_one({"_id": ObjectId(req_id)})
        assert updated_req["status"] == "APPROVED"

        # AppException on unauthorized/missing tracking returns clean dict without AttributeError
        donor_user = await db[COLLECTIONS["USERS"]].find_one({"_id": ObjectId(donor["user"]["id"])})
        err_result = await chatbot_tools._tool_get_live_delivery_tracking(
            db, donor_user, {"allocation_id": str(ObjectId())}
        )
        assert err_result["authorized"] is False
        assert isinstance(err_result["error"], str) and err_result["error"]
    finally:
        await _cleanup_redistribution_records(donation_ids)


# ---------------------------------------------------------------------------
# 6. GridFS Durable Storage & HTTP Security Headers Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_gridfs_durable_storage_and_security_headers(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify GridFS uploads persist independently of local disk and carry anti-XSS file headers."""
    donor = await _register_user(client, cleanup_users, "DONOR", "gridfs_donor")
    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    settings = get_settings()
    uploaded_keys: List[str] = []

    try:
        with patch.object(settings, "STORAGE_BACKEND", "gridfs"):
            up_res = await client.post(
                "/api/v1/users/me/profile-image",
                headers=donor_h,
                files={"file": ("durable.png", VALID_PNG_BYTES, "image/png")},
            )
            assert up_res.status_code == 200
            img_meta = up_res.json()["profile_image"]
            assert img_meta["storage_backend"] == "gridfs"
            uploaded_keys.append(img_meta["storage_key"])

            # Verify no local file is needed to serve the persisted GridFS asset
            local_candidate = storage_service.base_dir / img_meta["storage_key"]
            assert not local_candidate.exists()

            fetched = await client.get(img_meta["url"])
            assert fetched.status_code == 200
            assert fetched.content == VALID_PNG_BYTES
            assert fetched.headers.get("x-content-type-options") == "nosniff"
            assert fetched.headers.get("content-security-policy") == "default-src 'none'; sandbox"
            assert fetched.headers.get("x-frame-options") == "DENY"
    finally:
        for key in uploaded_keys:
            await storage_service.delete_by_key_async(key)
