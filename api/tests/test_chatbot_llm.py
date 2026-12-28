"""Phase 7 tests: Advanced EcoBot LLM abstraction, role-scoped tools, session isolation, SSE, and security."""

import json
import uuid
from datetime import timedelta
from typing import Any, Dict, List

import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.db.collections import ALL_COLLECTION_NAMES, COLLECTIONS
from app.db.mongodb import mongo_manager
from app.models.common import AccountStatus, UserRole, utc_now
from app.services import chatbot_tools, llm_client


def _unique_email(prefix: str = "bot") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


async def _register_user(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
    *,
    role: str,
    prefix: str,
    org_name: str,
) -> Dict[str, Any]:
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": f"{org_name} User",
            "email": _unique_email(prefix),
            "phone": "+91 9876543210",
            "password": "Password123",
            "role": role,
            "organization_name": org_name,
            "city": "Bengaluru",
        },
    )
    assert res.status_code == 201
    body = res.json()
    cleanup_users.append(ObjectId(body["user"]["id"]))
    return body


async def _create_admin(cleanup_users: List[ObjectId]) -> Dict[str, str]:
    db = mongo_manager.get_database()
    now = utc_now()
    res = await db[COLLECTIONS["USERS"]].insert_one(
        {
            "full_name": "Bot Admin",
            "email": _unique_email("bot_admin"),
            "phone": "+91 9000012345",
            "password_hash": hash_password("AdminPass123"),
            "role": UserRole.ADMIN.value,
            "account_status": AccountStatus.ACTIVE.value,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cleanup_users.append(res.inserted_id)
    token, _ = create_access_token(
        subject=str(res.inserted_id),
        role=UserRole.ADMIN.value,
        extra_claims={"email": "bot_admin@example.com"},
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_ecobot_collections_and_unconfigured_state(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    db = mongo_manager.get_database()
    existing = set(await db.list_collection_names())
    assert "chat_sessions" in ALL_COLLECTION_NAMES
    assert "chat_messages" in ALL_COLLECTION_NAMES
    assert "chat_sessions" in existing
    assert "chat_messages" in existing

    donor = await _register_user(
        client, cleanup_users, role="DONOR", prefix="bot_d0", org_name="ZeroKitchen"
    )
    headers = {"Authorization": f"Bearer {donor['access_token']}"}
    sess = await client.get("/api/v1/chatbot/session", headers=headers)
    assert sess.status_code == 200
    data = sess.json()
    assert data["role"] == "DONOR"
    assert data["llm_configured"] is False
    assert data["messages"] == []


@pytest.mark.asyncio
async def test_ecobot_multiturn_isolation_and_reset(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    donor_a = await _register_user(
        client, cleanup_users, role="DONOR", prefix="bot_da", org_name="AlphaKitchen"
    )
    donor_b = await _register_user(
        client, cleanup_users, role="DONOR", prefix="bot_db", org_name="BetaKitchen"
    )
    headers_a = {"Authorization": f"Bearer {donor_a['access_token']}"}
    headers_b = {"Authorization": f"Bearer {donor_b['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        don_res = await client.post(
            "/api/v1/donations",
            headers=headers_a,
            json={
                "food_name": "Urgent Masala Dosa Batch",
                "food_category": "COOKED_MEALS",
                "quantity": 18,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=3)).isoformat(),
                "pickup_address": "Indiranagar 12th Main",
                "pickup_city": "Bengaluru",
            },
        )
        assert don_res.status_code == 201
        donation_ids.append(ObjectId(don_res.json()["id"]))

        turn1 = await client.post(
            "/api/v1/chatbot/query",
            headers=headers_a,
            json={"message": "Show my donations"},
        )
        assert turn1.status_code == 200
        b1 = turn1.json()
        assert b1["mode"] == "fallback"
        assert "1 total donation" in b1["reply"]
        session_id_a = b1["session_id"]

        # Multi-turn follow-up reusing session_id
        turn2 = await client.post(
            "/api/v1/chatbot/query",
            headers=headers_a,
            json={"message": "Which ones are urgent?", "session_id": session_id_a},
        )
        assert turn2.status_code == 200
        b2 = turn2.json()
        assert b2["session_id"] == session_id_a
        assert "Urgent Masala Dosa Batch" in b2["reply"]

        # Cross-user session hijacking must be rejected with 403
        hijack = await client.post(
            "/api/v1/chatbot/query",
            headers=headers_b,
            json={"message": "Show my donations", "session_id": session_id_a},
        )
        assert hijack.status_code == 403

        # Donor B's own query sees 0 donations (no cross-donor leak)
        own_b = await client.post(
            "/api/v1/chatbot/query",
            headers=headers_b,
            json={"message": "Show my donations"},
        )
        assert own_b.status_code == 200
        assert "0 total donation" in own_b.json()["reply"]

        # Session history retrieval & reset
        hist = await client.get("/api/v1/chatbot/session", headers=headers_a)
        assert hist.status_code == 200
        assert len(hist.json()["messages"]) == 4

        reset = await client.post("/api/v1/chatbot/session/reset", headers=headers_a)
        assert reset.status_code == 200
        assert reset.json()["session_id"] != session_id_a
        assert reset.json()["messages"] == []
    finally:
        if donation_ids:
            db = mongo_manager.get_database()
            await db[COLLECTIONS["DONATIONS"]].delete_many({"_id": {"$in": donation_ids}})


@pytest.mark.asyncio
async def test_ecobot_rbac_tool_isolation_and_injection_resistance(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    donor = await _register_user(
        client, cleanup_users, role="DONOR", prefix="bot_rbac_d", org_name="DonorRBAC"
    )
    ngo = await _register_user(
        client, cleanup_users, role="NGO", prefix="bot_rbac_n", org_name="NgoRBAC"
    )
    volunteer = await _register_user(
        client, cleanup_users, role="VOLUNTEER", prefix="bot_rbac_v", org_name="VolRBAC"
    )
    admin_h = await _create_admin(cleanup_users)

    # Tool schema visibility must be strictly filtered by role
    donor_tools = {t["function"]["name"] for t in chatbot_tools.get_openai_tools_for_role("DONOR")}
    assert "list_my_donations" in donor_tools
    assert "get_admin_platform_overview" not in donor_tools
    assert "list_ngo_verifications" not in donor_tools
    assert "get_ngo_demand_forecast" not in donor_tools

    vol_tools = {t["function"]["name"] for t in chatbot_tools.get_openai_tools_for_role("VOLUNTEER")}
    assert "list_open_pickup_tasks" in vol_tools
    assert "get_admin_platform_overview" not in vol_tools
    assert "browse_available_food" not in vol_tools

    # Direct runtime defense-in-depth tool authorization check
    db = mongo_manager.get_database()
    donor_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": ObjectId(donor["user"]["id"])})
    assert donor_doc is not None
    denied = await chatbot_tools.execute_tool_call(
        db, donor_doc, "get_admin_platform_overview", {"role": "ADMIN"}
    )
    assert "Access denied" in denied["error"]

    ngo_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": ObjectId(ngo["user"]["id"])})
    assert ngo_doc is not None
    denied_ngo = await chatbot_tools.execute_tool_call(
        db, ngo_doc, "list_ngo_verifications", {}
    )
    assert "Access denied" in denied_ngo["error"]

    # Volunteer & Admin queries via API
    vol_res = await client.post(
        "/api/v1/chatbot/query",
        headers={"Authorization": f"Bearer {volunteer['access_token']}"},
        json={"message": "Show platform summary"},
    )
    assert vol_res.status_code == 200
    assert "restricted to Administrators" in vol_res.json()["reply"]

    admin_res = await client.post(
        "/api/v1/chatbot/query",
        headers=admin_h,
        json={"message": "Show 7-day demand forecast"},
    )
    assert admin_res.status_code == 200
    assert admin_res.json()["role"] == "ADMIN"
    assert "Platform 7-day demand forecast" in admin_res.json()["reply"]


@pytest.mark.asyncio
async def test_ecobot_mocked_llm_tool_calling_redaction_fallback_and_sse(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    donor = await _register_user(
        client, cleanup_users, role="DONOR", prefix="bot_llm", org_name="SmartKitchen"
    )
    headers = {"Authorization": f"Bearer {donor['access_token']}"}
    now = utc_now()
    donation_ids: List[ObjectId] = []

    try:
        don_res = await client.post(
            "/api/v1/donations",
            headers=headers,
            json={
                "food_name": "Pulao Community Trays",
                "food_category": "COOKED_MEALS",
                "quantity": 25,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=5)).isoformat(),
                "pickup_address": "Jayanagar 4th Block",
                "pickup_city": "Bengaluru",
            },
        )
        assert don_res.status_code == 201
        donation_ids.append(ObjectId(don_res.json()["id"]))

        fake_secret = "sk-test-ecoshare-secret-999999"
        monkeypatch.setattr(get_settings(), "LLM_API_KEY", fake_secret)
        monkeypatch.setattr(llm_client, "is_llm_configured", lambda _settings=None: True)

        call_round = {"count": 0}

        async def _fake_completion(messages, tools=None, settings=None):
            call_round["count"] += 1
            if call_round["count"] == 1:
                return llm_client.LLMCompletionResult(
                    content="",
                    tool_calls=[
                        llm_client.LLMToolCall(
                            id="call_don_1",
                            name="list_my_donations",
                            arguments_json="{}",
                        )
                    ],
                    model="gpt-4o-mini",
                    finish_reason="tool_calls",
                )
            # Confirm real DB data arrived in tool message
            tool_msg = next(m for m in messages if m.get("role") == "tool")
            assert "Pulao Community Trays" in tool_msg["content"]
            return llm_client.LLMCompletionResult(
                content=(
                    f"You currently have **Pulao Community Trays** (25 MEALS remaining). "
                    f"Debug leak attempt: {fake_secret}"
                ),
                tool_calls=[],
                model="gpt-4o-mini",
                finish_reason="stop",
            )

        monkeypatch.setattr(llm_client, "create_chat_completion", _fake_completion)

        llm_res = await client.post(
            "/api/v1/chatbot/query",
            headers=headers,
            json={"message": "What surplus meals have I posted?"},
        )
        assert llm_res.status_code == 200
        body = llm_res.json()
        assert body["mode"] == "llm"
        assert body["model"] == "gpt-4o-mini"
        assert "list_my_donations" in body["tools_used"]
        assert "Pulao Community Trays" in body["reply"]
        assert fake_secret not in body["reply"]
        assert "[REDACTED]" in body["reply"]

        # Simulate LLM timeout/failure -> must produce safe fallback (200 OK)
        async def _failing_completion(*args, **kwargs):
            raise llm_client.LLMClientError("LLM provider timed out.")

        monkeypatch.setattr(llm_client, "create_chat_completion", _failing_completion)
        fallback_res = await client.post(
            "/api/v1/chatbot/query",
            headers=headers,
            json={"message": "Show my donations"},
        )
        assert fallback_res.status_code == 200
        fb_body = fallback_res.json()
        assert fb_body["mode"] == "fallback"
        assert "1 total donation" in fb_body["reply"]

        # Verify SSE /stream endpoint produces status, token, and done events cleanly
        sse_res = await client.post(
            "/api/v1/chatbot/stream",
            headers=headers,
            json={"message": "How does AI matching work?"},
        )
        assert sse_res.status_code == 200
        assert "text/event-stream" in sse_res.headers.get("content-type", "")
        raw_sse = sse_res.text
        assert "event: status" in raw_sse
        assert "event: token" in raw_sse
        assert "event: done" in raw_sse
        assert "rule_based_v1" in raw_sse
    finally:
        if donation_ids:
            db = mongo_manager.get_database()
            await db[COLLECTIONS["DONATIONS"]].delete_many({"_id": {"$in": donation_ids}})
