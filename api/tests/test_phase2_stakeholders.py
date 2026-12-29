"""Phase 2 verification tests: role dashboards, profiles, uploads, NGO verification, and Admin governance."""

import uuid
from typing import Dict, List

import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.core.security import create_access_token, hash_password
from app.db.collections import COLLECTIONS
from app.db.mongodb import mongo_manager
from app.models.common import AccountStatus, UserRole, utc_now
from app.services.storage_service import storage_service

# Minimal valid binary headers for magic-byte upload tests
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"


def _unique_email(prefix: str = "p2") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


async def _register_stakeholder(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
    *,
    role: str,
    prefix: str,
    organization_name: str | None = None,
) -> Dict[str, object]:
    payload: Dict[str, object] = {
        "full_name": f"{prefix.title()} User",
        "email": _unique_email(prefix),
        "phone": "+91 9876501234",
        "password": "Password123",
        "role": role,
        "city": "Bengaluru",
    }
    if organization_name:
        payload["organization_name"] = organization_name
    res = await client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201, res.text
    body = res.json()
    cleanup_users.append(ObjectId(body["user"]["id"]))
    return body


async def _create_admin(cleanup_users: List[ObjectId]) -> tuple[ObjectId, str]:
    db = mongo_manager.get_database()
    now = utc_now()
    res = await db[COLLECTIONS["USERS"]].insert_one(
        {
            "full_name": "Phase2 Admin",
            "email": _unique_email("admin"),
            "phone": "+91 9000011111",
            "password_hash": hash_password("AdminPass123"),
            "role": UserRole.ADMIN.value,
            "account_status": AccountStatus.ACTIVE.value,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    cleanup_users.append(res.inserted_id)
    token, _ = create_access_token(subject=str(res.inserted_id), role=UserRole.ADMIN.value)
    return res.inserted_id, token


@pytest.mark.asyncio
async def test_role_dashboard_access_matrix(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Each role accesses only its own dashboard; cross-role and unauthenticated access fail."""
    donor = await _register_stakeholder(client, cleanup_users, role="DONOR", prefix="donor_ax")
    ngo = await _register_stakeholder(
        client, cleanup_users, role="NGO", prefix="ngo_ax", organization_name="Access NGO"
    )
    vol = await _register_stakeholder(client, cleanup_users, role="VOLUNTEER", prefix="vol_ax")
    _, admin_token = await _create_admin(cleanup_users)

    # Unauthenticated blocked
    assert (await client.get("/api/v1/donors/dashboard")).status_code == 401
    assert (await client.get("/api/v1/ngos/dashboard")).status_code == 401
    assert (await client.get("/api/v1/volunteers/dashboard")).status_code == 401
    assert (await client.get("/api/v1/admin/dashboard")).status_code == 401

    # Allowed role access
    assert (
        await client.get(
            "/api/v1/donors/dashboard",
            headers={"Authorization": f"Bearer {donor['access_token']}"},
        )
    ).status_code == 200
    assert (
        await client.get(
            "/api/v1/ngos/dashboard",
            headers={"Authorization": f"Bearer {ngo['access_token']}"},
        )
    ).status_code == 200
    assert (
        await client.get(
            "/api/v1/volunteers/dashboard",
            headers={"Authorization": f"Bearer {vol['access_token']}"},
        )
    ).status_code == 200
    assert (
        await client.get(
            "/api/v1/admin/dashboard",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
    ).status_code == 200

    # Cross-role access strictly forbidden
    assert (
        await client.get(
            "/api/v1/ngos/dashboard",
            headers={"Authorization": f"Bearer {donor['access_token']}"},
        )
    ).status_code == 403
    assert (
        await client.get(
            "/api/v1/admin/dashboard",
            headers={"Authorization": f"Bearer {ngo['access_token']}"},
        )
    ).status_code == 403
    assert (
        await client.get(
            "/api/v1/donors/dashboard",
            headers={"Authorization": f"Bearer {vol['access_token']}"},
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_profile_updates_validation_and_password_change(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Users update their own profiles & password; invalid phone/PIN/missing fields are rejected."""
    donor = await _register_stakeholder(client, cleanup_users, role="DONOR", prefix="donor_prof")
    donor_headers = {"Authorization": f"Bearer {donor['access_token']}"}

    # Invalid phone rejected
    bad_phone = await client.put(
        "/api/v1/donors/profile",
        headers=donor_headers,
        json={"phone": "abc", "donor_type": "RESTAURANT"},
    )
    assert bad_phone.status_code == 422

    # Valid donor update
    ok_donor = await client.put(
        "/api/v1/donors/profile",
        headers=donor_headers,
        json={
            "full_name": "Green Plate Bistro",
            "phone": "+91 9988776655",
            "donor_type": "RESTAURANT",
            "organization_name": "Green Plate",
            "address": "12 MG Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pin_code": "560001",
            "latitude": 12.9716,
            "longitude": 77.5946,
        },
    )
    assert ok_donor.status_code == 200
    assert ok_donor.json()["profile"]["pin_code"] == "560001"
    assert ok_donor.json()["user"]["full_name"] == "Green Plate Bistro"

    # Volunteer update
    vol = await _register_stakeholder(client, cleanup_users, role="VOLUNTEER", prefix="vol_prof")
    vol_headers = {"Authorization": f"Bearer {vol['access_token']}"}
    ok_vol = await client.put(
        "/api/v1/volunteers/profile",
        headers=vol_headers,
        json={
            "address": "45 Indiranagar",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pin_code": "560038",
            "areas_of_service": ["Indiranagar", "Koramangala"],
            "availability_status": "BUSY",
            "preferred_service_timings": "Evenings 6PM - 10PM",
            "transportation_type": "TWO_WHEELER",
            "vehicle_available": True,
            "carrying_capacity_kg": 25.0,
            "emergency_contact": "+91 9111122222",
            "service_radius_km": 15,
        },
    )
    assert ok_vol.status_code == 200
    assert ok_vol.json()["profile"]["availability_status"] == "BUSY"
    assert ok_vol.json()["profile"]["areas_of_service"] == ["Indiranagar", "Koramangala"]

    # Password change flow
    bad_pw_change = await client.patch(
        "/api/v1/users/me/password",
        headers=vol_headers,
        json={"current_password": "WrongPassword1", "new_password": "NewPassword123"},
    )
    assert bad_pw_change.status_code == 401

    ok_pw_change = await client.patch(
        "/api/v1/users/me/password",
        headers=vol_headers,
        json={"current_password": "Password123", "new_password": "NewPassword123"},
    )
    assert ok_pw_change.status_code == 200

    # Login works with new password and fails with old password
    old_login = await client.post(
        "/api/v1/auth/login",
        json={"email": vol["user"]["email"], "password": "Password123"},
    )
    assert old_login.status_code == 401
    new_login = await client.post(
        "/api/v1/auth/login",
        json={"email": vol["user"]["email"], "password": "NewPassword123"},
    )
    assert new_login.status_code == 200


@pytest.mark.asyncio
async def test_file_upload_magic_byte_and_size_validation(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Uploads validate magic bytes and size; spoofed MIME/extension and oversized files fail."""
    ngo = await _register_stakeholder(
        client, cleanup_users, role="NGO", prefix="ngo_upload", organization_name="Upload Care NGO"
    )
    ngo_headers = {"Authorization": f"Bearer {ngo['access_token']}"}
    uploaded_keys: List[str] = []

    try:
        # Spoofed PNG containing HTML/script is rejected even with image/png MIME
        spoofed = await client.post(
            "/api/v1/users/me/profile-image",
            headers=ngo_headers,
            files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
        )
        assert spoofed.status_code == 400

        # Valid PNG avatar succeeds and is retrievable via /api/v1/files/...
        ok_avatar = await client.post(
            "/api/v1/users/me/profile-image",
            headers=ngo_headers,
            files={"file": ("avatar.png", VALID_PNG_BYTES, "image/png")},
        )
        assert ok_avatar.status_code == 200
        avatar_meta = ok_avatar.json()["profile_image"]
        assert avatar_meta["content_type"] == "image/png"
        uploaded_keys.append(avatar_meta["storage_key"])

        fetch_avatar = await client.get(avatar_meta["url"])
        assert fetch_avatar.status_code == 200

        # Valid PDF supporting document succeeds for NGO
        ok_doc = await client.post(
            "/api/v1/ngos/documents",
            headers=ngo_headers,
            files={"file": ("registration.pdf", VALID_PDF_BYTES, "application/pdf")},
        )
        assert ok_doc.status_code == 201
        docs = ok_doc.json()["profile"]["supporting_documents"]
        assert len(docs) == 1
        assert docs[0]["content_type"] == "application/pdf"
        uploaded_keys.append(docs[0]["storage_key"])

        # Oversized image (>2 MB) rejected
        oversized = await client.post(
            "/api/v1/users/me/profile-image",
            headers=ngo_headers,
            files={"file": ("huge.png", VALID_PNG_BYTES + b"\x00" * (2 * 1024 * 1024 + 100), "image/png")},
        )
        assert oversized.status_code == 400
    finally:
        for key in uploaded_keys:
            await storage_service.delete_by_key_async(key)


@pytest.mark.asyncio
async def test_multiple_ngos_and_verification_workflow(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Multiple NGOs register independently as PENDING; only Admin can approve/reject/suspend."""
    ngo_a = await _register_stakeholder(
        client, cleanup_users, role="NGO", prefix="ngo_alpha", organization_name="Alpha Relief Trust"
    )
    ngo_b = await _register_stakeholder(
        client, cleanup_users, role="NGO", prefix="ngo_beta", organization_name="Beta Food Network"
    )
    donor = await _register_stakeholder(client, cleanup_users, role="DONOR", prefix="donor_nonadmin")
    _, admin_token = await _create_admin(cleanup_users)

    ngo_a_headers = {"Authorization": f"Bearer {ngo_a['access_token']}"}
    ngo_b_headers = {"Authorization": f"Bearer {ngo_b['access_token']}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    ngo_a_id = ngo_a["user"]["profile"]["id"]
    ngo_b_id = ngo_b["user"]["profile"]["id"]

    # Both start PENDING and cannot access approved-only NGO operations
    assert ngo_a["user"]["profile"]["verification_status"] == "PENDING"
    assert ngo_b["user"]["profile"]["verification_status"] == "PENDING"
    assert (await client.get("/api/v1/ngos/operational-access", headers=ngo_a_headers)).status_code == 403

    # NGO cannot self-approve via profile PUT (field ignored) or via admin endpoint (403)
    await client.put(
        "/api/v1/ngos/profile",
        headers=ngo_a_headers,
        json={
            "organization_name": "Alpha Relief Trust",
            "city": "Bengaluru",
            "daily_capacity_meals": 350,
            "verification_status": "APPROVED",
        },
    )
    ver_check = await client.get("/api/v1/ngos/verification-status", headers=ngo_a_headers)
    assert ver_check.json()["verification_status"] == "PENDING"

    non_admin_approve = await client.patch(
        f"/api/v1/admin/ngos/{ngo_a_id}/verification",
        headers={"Authorization": f"Bearer {donor['access_token']}"},
        json={"action": "APPROVE"},
    )
    assert non_admin_approve.status_code == 403

    # Rejection without mandatory reason fails validation
    missing_reason = await client.patch(
        f"/api/v1/admin/ngos/{ngo_b_id}/verification",
        headers=admin_headers,
        json={"action": "REJECT", "reason": "   "},
    )
    assert missing_reason.status_code == 422

    # Admin approves NGO A -> operational access granted
    approve_res = await client.patch(
        f"/api/v1/admin/ngos/{ngo_a_id}/verification",
        headers=admin_headers,
        json={"action": "APPROVE", "reason": "Verified charity certificate."},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["ngo"]["verification_status"] == "APPROVED"
    assert approve_res.json()["account"]["account_status"] == "ACTIVE"
    assert (await client.get("/api/v1/ngos/operational-access", headers=ngo_a_headers)).status_code == 200

    # Admin rejects NGO B with reason -> operational access remains blocked, reason visible
    reject_res = await client.patch(
        f"/api/v1/admin/ngos/{ngo_b_id}/verification",
        headers=admin_headers,
        json={"action": "REJECT", "reason": "Missing signed 80G certificate."},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["ngo"]["verification_status"] == "REJECTED"
    assert (await client.get("/api/v1/ngos/operational-access", headers=ngo_b_headers)).status_code == 403
    ngo_b_status = await client.get("/api/v1/ngos/verification-status", headers=ngo_b_headers)
    assert ngo_b_status.json()["rejection_reason"] == "Missing signed 80G certificate."

    # Admin suspends NGO A -> blocked from login and operational access
    suspend_res = await client.patch(
        f"/api/v1/admin/ngos/{ngo_a_id}/verification",
        headers=admin_headers,
        json={"action": "SUSPEND", "reason": "Compliance review."},
    )
    assert suspend_res.status_code == 200
    assert suspend_res.json()["ngo"]["verification_status"] == "SUSPENDED"
    assert (await client.get("/api/v1/ngos/operational-access", headers=ngo_a_headers)).status_code == 403
    suspended_login = await client.post(
        "/api/v1/auth/login",
        json={"email": ngo_a["user"]["email"], "password": "Password123"},
    )
    assert suspended_login.status_code == 403


@pytest.mark.asyncio
async def test_admin_dashboard_search_filters_and_audit_logs(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Admin stats match MongoDB counts; user search/filters, suspension, and audit logs work."""
    donor = await _register_stakeholder(client, cleanup_users, role="DONOR", prefix="search_donor")
    ngo = await _register_stakeholder(
        client, cleanup_users, role="NGO", prefix="search_ngo", organization_name="Searchable Relief"
    )
    admin_oid, admin_token = await _create_admin(cleanup_users)
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Real DB counts reflected in admin dashboard
    db = mongo_manager.get_database()
    expected_total = await db[COLLECTIONS["USERS"]].count_documents({})
    dash = await client.get("/api/v1/admin/dashboard", headers=admin_headers)
    assert dash.status_code == 200
    assert dash.json()["total_users"] == expected_total

    # Search and role filter
    search_res = await client.get(
        f"/api/v1/admin/users?search={donor['user']['email']}&role=DONOR",
        headers=admin_headers,
    )
    assert search_res.status_code == 200
    assert search_res.json()["total"] == 1
    assert search_res.json()["items"][0]["id"] == donor["user"]["id"]

    # Pending NGO queue includes newly registered NGO
    pending_res = await client.get(
        "/api/v1/admin/ngos/pending?search=Searchable%20Relief",
        headers=admin_headers,
    )
    assert pending_res.status_code == 200
    assert pending_res.json()["total"] >= 1

    # Suspend & reactivate donor user
    donor_id = donor["user"]["id"]
    susp = await client.patch(
        f"/api/v1/admin/users/{donor_id}/status",
        headers=admin_headers,
        json={"account_status": "SUSPENDED", "reason": "Test suspension"},
    )
    assert susp.status_code == 200
    assert susp.json()["account_status"] == "SUSPENDED"

    reactivate = await client.patch(
        f"/api/v1/admin/users/{donor_id}/status",
        headers=admin_headers,
        json={"account_status": "ACTIVE", "reason": "Verified OK"},
    )
    assert reactivate.status_code == 200
    assert reactivate.json()["account_status"] == "ACTIVE"

    # Admin cannot suspend self
    self_susp = await client.patch(
        f"/api/v1/admin/users/{admin_oid}/status",
        headers=admin_headers,
        json={"account_status": "SUSPENDED"},
    )
    assert self_susp.status_code == 400

    # Notification & audit log created for target user
    notifs = await client.get(
        "/api/v1/notifications",
        headers={"Authorization": f"Bearer {donor['access_token']}"},
    )
    assert notifs.status_code == 200
    assert notifs.json()["unread_count"] >= 2

    audit_count = await db[COLLECTIONS["AUDIT_LOGS"]].count_documents(
        {"actor_user_id": admin_oid, "action": "USER_STATUS_UPDATED"}
    )
    assert audit_count >= 2
    assert ngo["user"]["id"]
