"""Pytest fixtures for EcoShare AI Phase 1 integration tests."""

import os
import sys
from pathlib import Path
from typing import AsyncGenerator, List

import pytest
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

API_ROOT = Path(__file__).resolve().parent.parent
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))
os.chdir(API_ROOT)

from app.core.rate_limiter import auth_rate_limiter  # noqa: E402
from app.db.collections import COLLECTIONS  # noqa: E402
from app.db.mongodb import mongo_manager  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_rate_limiter() -> None:
    """Keep rate-limiter state isolated across individual tests."""
    auth_rate_limiter.reset()


@pytest.fixture(scope="session", autouse=True)
async def mongodb_session() -> AsyncGenerator[None, None]:
    """Connect once per pytest session on the shared session event loop."""
    await mongo_manager.connect()
    try:
        yield
    finally:
        await mongo_manager.disconnect()


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    """Provide an ASGI AsyncClient sharing the active session MongoDB connection."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


@pytest.fixture
async def cleanup_users() -> AsyncGenerator[List[ObjectId], None]:
    """Track test user IDs and clean up created users/profiles/audit logs after test."""
    created_user_ids: List[ObjectId] = []
    yield created_user_ids
    db = mongo_manager.get_database()
    if created_user_ids:
        await db[COLLECTIONS["DONOR_PROFILES"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["NGO_PROFILES"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["VOLUNTEER_PROFILES"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["NOTIFICATIONS"]].delete_many(
            {"recipient_user_id": {"$in": created_user_ids}}
        )
        await db[COLLECTIONS["AUDIT_LOGS"]].delete_many({"actor_user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].delete_many(
            {"user_id": {"$in": created_user_ids}}
        )
        await db[COLLECTIONS["CHAT_MESSAGES"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["CHAT_SESSIONS"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["REVOKED_TOKENS"]].delete_many({"user_id": {"$in": created_user_ids}})
        await db[COLLECTIONS["USERS"]].delete_many({"_id": {"$in": created_user_ids}})
