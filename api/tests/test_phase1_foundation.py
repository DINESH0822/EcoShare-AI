"""Phase 1 foundation verification tests (MongoDB Atlas, auth, JWT, RBAC, security)."""

import uuid
from typing import List

import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.db.collections import ALL_COLLECTION_NAMES, COLLECTIONS
from app.db.mongodb import mongo_manager
from app.models.common import AccountStatus, UserRole, utc_now


def _unique_email(prefix: str = "phase1") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


@pytest.mark.asyncio
async def test_health_and_mongodb_atlas_collections(client: AsyncClient) -> None:
    """Verify /api/v1/health reports connected MongoDB Atlas and all 15 collections exist."""
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"

    db = mongo_manager.get_database()
    existing_collections = set(await db.list_collection_names())
    for name in ALL_COLLECTION_NAMES:
        assert name in existing_collections, f"Missing expected collection: {name}"

    cors_get = await client.get("/api/v1/health", headers={"Origin": "https://localhost"})
    assert cors_get.status_code == 200
    assert cors_get.headers.get("access-control-allow-origin") == "https://localhost"

    cors_preflight = await client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://localhost",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert cors_preflight.status_code == 200
    assert cors_preflight.headers.get("access-control-allow-origin") == "https://localhost"


@pytest.mark.asyncio
async def test_register_donor_hashes_password_and_creates_profile(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Registration stores bcrypt hash, creates separate donor_profiles doc, and hides secrets."""
    email = _unique_email("donor")
    raw_password = "StrongPassword123"
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Aarav Kitchens",
            "email": email,
            "phone": "+91 9876543210",
            "password": raw_password,
            "role": "DONOR",
            "organization_name": "Aarav Hospitality",
            "donor_type": "RESTAURANT",
            "city": "Bengaluru",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["token_type"] == "bearer"
    assert data["access_token"]
    assert data["user"]["email"] == email
    assert data["user"]["role"] == "DONOR"
    assert "password_hash" not in data["user"]
    assert "password" not in data["user"]

    user_oid = ObjectId(data["user"]["id"])
    cleanup_users.append(user_oid)

    db = mongo_manager.get_database()
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": user_oid})
    assert user_doc is not None
    assert user_doc["password_hash"] != raw_password
    assert user_doc["password_hash"].startswith("$2")

    donor_profile = await db[COLLECTIONS["DONOR_PROFILES"]].find_one({"user_id": user_oid})
    assert donor_profile is not None
    assert donor_profile["organization_name"] == "Aarav Hospitality"


@pytest.mark.asyncio
async def test_register_ngo_initializes_pending_verification(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """NGO registration creates pending verification state for future admin approval."""
    email = _unique_email("ngo")
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Hope Food Relief",
            "email": email,
            "phone": "+91 9123456780",
            "password": "NgoPassword123",
            "role": "NGO",
            "organization_name": "Hope Food Relief Trust",
            "registration_number": "NGO-KA-2026-001",
            "city": "Bengaluru",
        },
    )
    assert res.status_code == 201
    data = res.json()
    cleanup_users.append(ObjectId(data["user"]["id"]))

    assert data["user"]["role"] == "NGO"
    assert data["user"]["account_status"] == "PENDING_VERIFICATION"
    assert data["user"]["is_verified"] is False
    assert data["user"]["profile"]["verification_status"] == "PENDING"


@pytest.mark.asyncio
async def test_duplicate_email_registration_rejected(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Registering the same email twice returns 409 Conflict."""
    email = _unique_email("dup")
    payload = {
        "full_name": "Volunteer One",
        "email": email,
        "phone": "+91 9000000001",
        "password": "Volunteer123",
        "role": "VOLUNTEER",
        "vehicle_type": "SCOOTER",
    }
    first = await client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201
    cleanup_users.append(ObjectId(first.json()["user"]["id"]))

    second = await client.post("/api/v1/auth/register", json=payload)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "CONFLICT"


@pytest.mark.asyncio
async def test_admin_self_registration_is_rejected(client: AsyncClient) -> None:
    """Public registration must block ADMIN role self-assignment."""
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Unauthorized Admin",
            "email": _unique_email("admin_attempt"),
            "phone": "+91 9999999999",
            "password": "AdminAttempt123",
            "role": "ADMIN",
        },
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.asyncio
async def test_login_valid_and_invalid_credentials(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Valid login returns JWT; wrong password or unknown email returns 401."""
    email = _unique_email("login")
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Login Tester",
            "email": email,
            "phone": "+91 9888877777",
            "password": "ValidLogin123",
            "role": "DONOR",
        },
    )
    assert reg.status_code == 201
    cleanup_users.append(ObjectId(reg.json()["user"]["id"]))

    ok_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "ValidLogin123"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["access_token"]

    matching_role_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "ValidLogin123", "expected_role": "DONOR"},
    )
    assert matching_role_login.status_code == 200

    mismatch_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "ValidLogin123", "expected_role": "VOLUNTEER"},
    )
    assert mismatch_login.status_code == 401
    assert "access_token" not in mismatch_login.json()
    mismatch_msg = mismatch_login.json()["error"]["message"]
    assert mismatch_msg == "Invalid credentials."
    assert "DONOR" not in mismatch_msg and "VOLUNTEER" not in mismatch_msg

    bad_pw = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "WrongPassword999"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["error"]["message"] == "Invalid credentials."

    bad_email = await client.post(
        "/api/v1/auth/login",
        json={"email": _unique_email("missing"), "password": "ValidLogin123"},
    )
    assert bad_email.status_code == 401
    assert bad_email.json()["error"]["message"] == "Invalid credentials."


@pytest.mark.asyncio
async def test_jwt_protected_me_and_logout_endpoints(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Protected endpoints reject missing/invalid tokens and accept valid JWT."""
    no_auth = await client.get("/api/v1/auth/me")
    assert no_auth.status_code == 401

    bad_auth = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert bad_auth.status_code == 401

    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "JWT Holder",
            "email": _unique_email("jwt"),
            "phone": "+91 9777766666",
            "password": "JwtPassword123",
            "role": "VOLUNTEER",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    cleanup_users.append(ObjectId(reg.json()["user"]["id"]))

    me_res = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["role"] == "VOLUNTEER"
    assert "password_hash" not in me_res.json()

    logout_res = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert logout_res.status_code == 200
    assert logout_res.json()["strategy"] == "server_jwt_revocation"

    # Revoked token is rejected on subsequent protected calls
    me_after_logout = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_after_logout.status_code == 401


@pytest.mark.asyncio
async def test_role_based_access_control(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify RBAC dependencies block mismatched roles and allow matching roles."""
    ngo_reg = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "RBAC NGO",
            "email": _unique_email("rbac_ngo"),
            "phone": "+91 9666655555",
            "password": "RbacPassword123",
            "role": "NGO",
            "organization_name": "RBAC Relief Org",
        },
    )
    assert ngo_reg.status_code == 201
    ngo_token = ngo_reg.json()["access_token"]
    cleanup_users.append(ObjectId(ngo_reg.json()["user"]["id"]))

    ngo_ok = await client.get(
        "/api/v1/auth/rbac/ngo-check",
        headers={"Authorization": f"Bearer {ngo_token}"},
    )
    assert ngo_ok.status_code == 200
    assert ngo_ok.json()["authorized"] is True

    ngo_admin_denied = await client.get(
        "/api/v1/auth/rbac/admin-check",
        headers={"Authorization": f"Bearer {ngo_token}"},
    )
    assert ngo_admin_denied.status_code == 403

    # Insert a temporary provisioned ADMIN user directly in DB to verify ADMIN RBAC succeeds
    db = mongo_manager.get_database()
    now = utc_now()
    admin_insert = await db[COLLECTIONS["USERS"]].insert_one(
        {
            "full_name": "Provisioned Admin",
            "email": _unique_email("rbac_admin"),
            "phone": "+91 9555544444",
            "password_hash": hash_password("ProvisionedAdmin123"),
            "role": UserRole.ADMIN.value,
            "account_status": AccountStatus.ACTIVE.value,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cleanup_users.append(admin_insert.inserted_id)
    admin_token, _ = create_access_token(
        subject=str(admin_insert.inserted_id),
        role=UserRole.ADMIN.value,
    )

    admin_ok = await client.get(
        "/api/v1/auth/rbac/admin-check",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_ok.status_code == 200
    assert admin_ok.json()["collections_registered"] == 20


@pytest.mark.asyncio
async def test_auth_rate_limiting(client: AsyncClient) -> None:
    """Repeated login attempts beyond configured window trigger 429 Too Many Requests."""
    settings = get_settings()
    email = _unique_email("ratelimit")
    for _ in range(settings.AUTH_RATE_LIMIT_REQUESTS):
        resp = await client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "InvalidPassword123"},
        )
        assert resp.status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "InvalidPassword123"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
