"""Phase 3-5 integration tests: Donations, Requests, Allocations, Deliveries, Matching & Monitoring."""

import asyncio
import uuid
from datetime import timedelta
from typing import Any, Dict, List

import pytest
from bson import ObjectId
from httpx import AsyncClient

from app.core.security import create_access_token, hash_password
from app.db.collections import COLLECTIONS
from app.db.mongodb import mongo_manager
from app.models.common import AccountStatus, UserRole, utc_now


def _unique_email(prefix: str = "p3") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


async def _create_approved_ngo(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
    admin_headers: Dict[str, str],
    prefix: str,
    org_name: str,
) -> Dict[str, Any]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": f"{org_name} Lead",
            "email": _unique_email(prefix),
            "phone": "+91 9876543210",
            "password": "Password123",
            "role": "NGO",
            "organization_name": org_name,
            "city": "Bengaluru",
        },
    )
    assert reg.status_code == 201
    body = reg.json()
    cleanup_users.append(ObjectId(body["user"]["id"]))
    ngo_id = body["user"]["profile"]["id"]
    app_res = await client.patch(
        f"/api/v1/admin/ngos/{ngo_id}/verification",
        headers=admin_headers,
        json={"action": "APPROVE", "reason": "Verified for integration test."},
    )
    assert app_res.status_code == 200
    return body


async def _create_admin(cleanup_users: List[ObjectId]) -> Dict[str, str]:
    db = mongo_manager.get_database()
    now = utc_now()
    res = await db[COLLECTIONS["USERS"]].insert_one(
        {
            "full_name": "P3 Admin",
            "email": _unique_email("p3_admin"),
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
    token, _ = create_access_token(subject=str(res.inserted_id), role=UserRole.ADMIN.value)
    return {"Authorization": f"Bearer {token}"}


async def _register_user(
    client: AsyncClient, cleanup_users: List[ObjectId], role: str, prefix: str
) -> Dict[str, Any]:
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": f"{prefix.title()} Tester",
            "email": _unique_email(prefix),
            "phone": "+91 9876509876",
            "password": "Password123",
            "role": role,
            "city": "Bengaluru",
            **({"organization_name": f"{prefix} Org"} if role == "NGO" else {}),
        },
    )
    assert res.status_code == 201
    body = res.json()
    cleanup_users.append(ObjectId(body["user"]["id"]))
    return body


async def _cleanup_redistribution_records(donation_ids: List[ObjectId]) -> None:
    if not donation_ids:
        return
    db = mongo_manager.get_database()
    await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].delete_many({"donation_id": {"$in": donation_ids}})
    await db[COLLECTIONS["DELIVERY_RECORDS"]].delete_many({"donation_id": {"$in": donation_ids}})
    await db[COLLECTIONS["VOLUNTEER_TASKS"]].delete_many({"donation_id": {"$in": donation_ids}})
    await db[COLLECTIONS["ALLOCATIONS"]].delete_many({"donation_id": {"$in": donation_ids}})
    await db[COLLECTIONS["DONATION_REQUESTS"]].delete_many({"donation_id": {"$in": donation_ids}})
    await db[COLLECTIONS["DONATIONS"]].delete_many({"_id": {"$in": donation_ids}})


@pytest.mark.asyncio
async def test_donation_crud_ownership_and_ngo_browsing_gates(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Donors manage only own donations; pending NGOs cannot browse or request; expired/cancelled blocked."""
    admin_headers = await _create_admin(cleanup_users)
    donor_a = await _register_user(client, cleanup_users, "DONOR", "donor_a")
    donor_b = await _register_user(client, cleanup_users, "DONOR", "donor_b")
    pending_ngo = await _register_user(client, cleanup_users, "NGO", "pending_ngo")
    approved_ngo = await _create_approved_ngo(
        client, cleanup_users, admin_headers, "appr_ngo", "Approved Care NGO"
    )

    headers_a = {"Authorization": f"Bearer {donor_a['access_token']}"}
    headers_b = {"Authorization": f"Bearer {donor_b['access_token']}"}
    headers_pending = {"Authorization": f"Bearer {pending_ngo['access_token']}"}
    headers_approved = {"Authorization": f"Bearer {approved_ngo['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        create_res = await client.post(
            "/api/v1/donations",
            headers=headers_a,
            json={
                "food_name": "Fresh Vegetable Biryani",
                "description": "Packed hot in insulated trays.",
                "food_category": "COOKED_MEALS",
                "quantity": 50,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=12)).isoformat(),
                "dietary_type": "VEG",
                "storage_requirement": "HOT_HOLD",
                "pickup_address": "100 Indiranagar Main Rd",
                "pickup_city": "Bengaluru",
                "pickup_instructions": "Ask for kitchen manager",
            },
        )
        assert create_res.status_code == 201
        donation_id = create_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        # Donor B cannot edit or cancel Donor A's donation
        assert (
            await client.patch(
                f"/api/v1/donations/{donation_id}",
                headers=headers_b,
                json={"food_name": "Tampered"},
            )
        ).status_code == 403
        assert (
            await client.post(f"/api/v1/donations/{donation_id}/cancel", headers=headers_b)
        ).status_code == 403

        # Donor A edits own donation
        edit_res = await client.patch(
            f"/api/v1/donations/{donation_id}",
            headers=headers_a,
            json={"quantity": 60},
        )
        assert edit_res.status_code == 200
        assert edit_res.json()["remaining_quantity"] == 60.0

        # Pending NGO cannot browse or request
        assert (
            await client.get("/api/v1/donations/available", headers=headers_pending)
        ).status_code == 403
        assert (
            await client.post(
                f"/api/v1/donations/{donation_id}/requests",
                headers=headers_pending,
                json={"requested_quantity": 10, "beneficiaries_count": 10, "urgency": "HIGH"},
            )
        ).status_code == 403

        # Approved NGO browses and sees match_preview
        browse = await client.get(
            "/api/v1/donations/available?food_category=COOKED_MEALS&city=Bengaluru",
            headers=headers_approved,
        )
        assert browse.status_code == 200
        matched = [d for d in browse.json()["items"] if d["id"] == donation_id]
        assert len(matched) == 1
        assert matched[0]["match_preview"]["engine"] == "rule_based_v1"

        # Donor A cancels donation -> Approved NGO cannot request cancelled donation
        cancel_res = await client.post(
            f"/api/v1/donations/{donation_id}/cancel", headers=headers_a
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["status"] == "CANCELLED"

        req_cancelled = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=headers_approved,
            json={"requested_quantity": 10, "beneficiaries_count": 10},
        )
        assert req_cancelled.status_code == 400
    finally:
        await _cleanup_redistribution_records(donation_ids)


@pytest.mark.asyncio
async def test_partial_allocation_concurrency_and_full_e2e_redistribution(
    client: AsyncClient, cleanup_users: List[ObjectId]
) -> None:
    """Full end-to-end flow: Donation -> Request -> Partial/Full Allocation -> Volunteer -> Delivery -> Receipt -> Distribution."""
    admin_headers = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "e2e_donor")
    ngo_1 = await _create_approved_ngo(
        client, cleanup_users, admin_headers, "ngo_one", "First Shelter Trust"
    )
    ngo_2 = await _create_approved_ngo(
        client, cleanup_users, admin_headers, "ngo_two", "Second Community Kitchen"
    )
    vol_1 = await _register_user(client, cleanup_users, "VOLUNTEER", "vol_one")
    vol_2 = await _register_user(client, cleanup_users, "VOLUNTEER", "vol_two")

    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    ngo1_h = {"Authorization": f"Bearer {ngo_1['access_token']}"}
    ngo2_h = {"Authorization": f"Bearer {ngo_2['access_token']}"}
    vol1_h = {"Authorization": f"Bearer {vol_1['access_token']}"}
    vol2_h = {"Authorization": f"Bearer {vol_2['access_token']}"}

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        # 1. Donor creates 100-meal donation
        d_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "Chapati & Dal Combo",
                "description": "Hygienically packed community meals.",
                "food_category": "COOKED_MEALS",
                "quantity": 100,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=8)).isoformat(),
                "dietary_type": "VEG",
                "storage_requirement": "HOT_HOLD",
                "pickup_address": "22 Koramangala 4th Block",
                "pickup_city": "Bengaluru",
            },
        )
        assert d_res.status_code == 201
        donation_id = d_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))

        # 2. NGO 1 requests 60 meals; duplicate pending request rejected
        r1 = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo1_h,
            json={"requested_quantity": 60, "beneficiaries_count": 60, "urgency": "HIGH"},
        )
        assert r1.status_code == 201
        req1_id = r1.json()["id"]

        dup_r1 = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo1_h,
            json={"requested_quantity": 20, "beneficiaries_count": 20},
        )
        assert dup_r1.status_code == 409

        # NGO 2 requests 60 meals (will be partially allocated 40 meals)
        r2 = await client.post(
            f"/api/v1/donations/{donation_id}/requests",
            headers=ngo2_h,
            json={"requested_quantity": 60, "beneficiaries_count": 60, "urgency": "CRITICAL"},
        )
        assert r2.status_code == 201
        req2_id = r2.json()["id"]

        # 3. Donor views incoming requests with rule-based match scores
        incoming = await client.get(f"/api/v1/donations/{donation_id}/requests", headers=donor_h)
        assert incoming.status_code == 200
        assert len(incoming.json()) == 2
        assert incoming.json()[0]["match_score"]["engine"] == "rule_based_v1"

        # 4. Donor approves NGO 1 for 60 meals -> PARTIALLY_ALLOCATED (40 remaining)
        app1 = await client.post(
            f"/api/v1/requests/{req1_id}/approve",
            headers=donor_h,
            json={"allocated_quantity": 60, "notes": "Confirmed first batch."},
        )
        assert app1.status_code == 200
        assert app1.json()["remaining_quantity"] == 40.0
        assert app1.json()["donation_status"] == "PARTIALLY_ALLOCATED"
        alloc1_id = app1.json()["allocation"]["id"]

        # Attempt to over-allocate NGO 2 (60 > 40 remaining) fails with 409
        over_alloc = await client.post(
            f"/api/v1/requests/{req2_id}/approve",
            headers=donor_h,
            json={"allocated_quantity": 60},
        )
        assert over_alloc.status_code == 409

        # 5. Concurrent-style check: approve NGO 2 for remaining 40 meals -> ALLOCATED (0 remaining)
        app2 = await client.post(
            f"/api/v1/requests/{req2_id}/approve",
            headers=donor_h,
            json={"allocated_quantity": 40, "notes": "Remaining batch allocated."},
        )
        assert app2.status_code == 200
        assert app2.json()["remaining_quantity"] == 0.0
        assert app2.json()["donation_status"] == "ALLOCATED"
        alloc2_id = app2.json()["allocation"]["id"]

        # 6. Volunteer 1 sees available tasks & accepts Allocation 1; Volunteer 2 concurrent accept fails (409)
        avail_tasks = await client.get("/api/v1/volunteers/tasks/available", headers=vol1_h)
        assert avail_tasks.status_code == 200
        assert any(t["id"] == alloc1_id for t in avail_tasks.json()["items"])

        acc_results = await asyncio.gather(
            client.post(f"/api/v1/volunteers/tasks/{alloc1_id}/accept", headers=vol1_h),
            client.post(f"/api/v1/volunteers/tasks/{alloc1_id}/accept", headers=vol2_h),
        )
        codes = sorted([res.status_code for res in acc_results])
        assert codes == [201, 409]
        accepted_vol_h = vol1_h if acc_results[0].status_code == 201 else vol2_h
        other_vol_h = vol2_h if acc_results[0].status_code == 201 else vol1_h
        task1_id = next(r.json()["id"] for r in acc_results if r.status_code == 201)

        # Donor assigns Volunteer 2 to Allocation 2
        assign2 = await client.post(
            f"/api/v1/allocations/{alloc2_id}/assign-volunteer",
            headers=donor_h,
            json={"volunteer_user_id": vol_2["user"]["id"], "notes": "Please use thermal bags."},
        )
        assert assign2.status_code == 200
        task2_id = assign2.json()["id"]

        # Unauthorized volunteer cannot update task1
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task1_id}/status",
                headers=other_vol_h,
                json={"status": "PICKED_UP"},
            )
        ).status_code == 403

        # Invalid status transition (ACCEPTED -> DELIVERED directly) rejected
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task1_id}/status",
                headers=accepted_vol_h,
                json={"status": "DELIVERED"},
            )
        ).status_code == 400

        # 7. Volunteer records PICKED_UP -> IN_TRANSIT -> DELIVERED for task 1
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task1_id}/status",
                headers=accepted_vol_h,
                json={"status": "PICKED_UP", "notes": "Collected hot trays."},
            )
        ).status_code == 200
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task1_id}/status",
                headers=accepted_vol_h,
                json={"status": "IN_TRANSIT", "notes": "On the way to NGO."},
            )
        ).status_code == 200
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task1_id}/status",
                headers=accepted_vol_h,
                json={"status": "DELIVERED", "notes": "Handed over at shelter gate."},
            )
        ).status_code == 200

        # 8. NGO 1 confirms receipt and records beneficiary distribution
        rcpt1 = await client.post(
            f"/api/v1/ngos/deliveries/{alloc1_id}/confirm-receipt",
            headers=ngo1_h,
            json={"received_quantity": 60, "damaged_quantity": 0, "discrepancy_notes": ""},
        )
        assert rcpt1.status_code == 200
        assert rcpt1.json()["status"] == "RECEIVED"

        dist1 = await client.post(
            f"/api/v1/ngos/deliveries/{alloc1_id}/distribute",
            headers=ngo1_h,
            json={
                "distributed_quantity": 60,
                "beneficiaries_served": 58,
                "beneficiary_group_name": "Indiranagar Night Shelter",
                "distribution_notes": "Served warm dinner.",
            },
        )
        assert dist1.status_code == 201

        # Complete task 2 as well so parent donation becomes COMPLETED
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task2_id}/status",
                headers=vol2_h,
                json={"status": "ACCEPTED"},
            )
        ).status_code == 200
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task2_id}/status",
                headers=vol2_h,
                json={"status": "PICKED_UP"},
            )
        ).status_code == 200
        assert (
            await client.patch(
                f"/api/v1/volunteers/tasks/{task2_id}/status",
                headers=vol2_h,
                json={"status": "DELIVERED"},
            )
        ).status_code == 200
        assert (
            await client.post(
                f"/api/v1/ngos/deliveries/{alloc2_id}/confirm-receipt",
                headers=ngo2_h,
                json={"received_quantity": 40, "damaged_quantity": 0},
            )
        ).status_code == 200
        assert (
            await client.post(
                f"/api/v1/ngos/deliveries/{alloc2_id}/distribute",
                headers=ngo2_h,
                json={
                    "distributed_quantity": 40,
                    "beneficiaries_served": 40,
                    "beneficiary_group_name": "Koramangala Youth Home",
                },
            )
        ).status_code == 201

        # Verify parent donation is COMPLETED and Admin monitoring sees records
        final_d = await client.get(f"/api/v1/donations/{donation_id}", headers=donor_h)
        assert final_d.status_code == 200
        assert final_d.json()["status"] == "COMPLETED"

        admin_d = await client.get("/api/v1/admin/donations?status=COMPLETED", headers=admin_headers)
        assert admin_d.status_code == 200
        assert any(d["id"] == donation_id for d in admin_d.json()["items"])

        donor_dash = await client.get("/api/v1/donors/dashboard", headers=donor_h)
        assert donor_dash.json()["completed_donations"] >= 1
    finally:
        await _cleanup_redistribution_records(donation_ids)


@pytest.mark.asyncio
async def test_donation_coordinates_recommendations_and_chatbot(
    client: AsyncClient,
    cleanup_users: List[ObjectId],
) -> None:
    """Verify donation lat/lng updates, rule-based NGO recommendations, and role-aware chatbot."""
    admin_headers = await _create_admin(cleanup_users)
    donor = await _register_user(client, cleanup_users, "DONOR", "geo_donor")
    other_donor = await _register_user(client, cleanup_users, "DONOR", "other_geo_donor")
    ngo = await _create_approved_ngo(
        client, cleanup_users, admin_headers, "geo_ngo", "Bengaluru Relief Trust"
    )
    volunteer = await _register_user(client, cleanup_users, "VOLUNTEER", "geo_vol")

    donor_h = {"Authorization": f"Bearer {donor['access_token']}"}
    other_donor_h = {"Authorization": f"Bearer {other_donor['access_token']}"}
    ngo_h = {"Authorization": f"Bearer {ngo['access_token']}"}
    vol_h = {"Authorization": f"Bearer {volunteer['access_token']}"}

    # Save coordinates on approved NGO profile
    ngo_prof_res = await client.put(
        "/api/v1/ngos/profile",
        headers=ngo_h,
        json={
            "organization_name": "Bengaluru Relief Trust",
            "city": "Bengaluru",
            "latitude": 12.9352,
            "longitude": 77.6245,
            "daily_capacity_meals": 200,
            "food_categories_required": ["COOKED_MEALS"],
        },
    )
    assert ngo_prof_res.status_code == 200

    now = utc_now()
    donation_ids: List[ObjectId] = []
    try:
        # 1. Create donation with coordinates and update coordinates via PATCH
        create_res = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "Pulao & Raita",
                "food_category": "COOKED_MEALS",
                "quantity": 50,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "Indiranagar 100ft Rd",
                "pickup_city": "Bengaluru",
                "latitude": 12.9716,
                "longitude": 77.5946,
            },
        )
        assert create_res.status_code == 201
        donation_id = create_res.json()["id"]
        donation_ids.append(ObjectId(donation_id))
        assert create_res.json()["latitude"] == 12.9716

        patch_res = await client.patch(
            f"/api/v1/donations/{donation_id}",
            headers=donor_h,
            json={"latitude": 12.9380, "longitude": 77.6200},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["latitude"] == 12.9380
        assert patch_res.json()["longitude"] == 77.6200

        # 2. Recommended NGOs endpoint (Donor owner succeeds, non-owner 403)
        rec_res = await client.get(
            f"/api/v1/donations/{donation_id}/recommended-ngos",
            headers=donor_h,
        )
        assert rec_res.status_code == 200
        rec_data = rec_res.json()
        assert rec_data["engine"] == "rule_based_v1"
        assert rec_data["is_ml_model"] is False
        assert len(rec_data["recommendations"]) >= 1
        matched = next(
            (r for r in rec_data["recommendations"] if r["organization_name"] == "Bengaluru Relief Trust"),
            None,
        )
        assert matched is not None
        assert matched["distance_km"] is not None
        assert matched["distance_km"] < 5.0
        assert matched["is_ml_model"] is False

        forb_rec = await client.get(
            f"/api/v1/donations/{donation_id}/recommended-ngos",
            headers=other_donor_h,
        )
        assert forb_rec.status_code == 403

        # 3. Chatbot endpoint: requires auth (401), returns role-aware real MongoDB data
        unauth_bot = await client.post("/api/v1/chatbot/query", json={"message": "hello"})
        assert unauth_bot.status_code == 401

        donor_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=donor_h,
            json={"message": "Show my donations"},
        )
        assert donor_bot.status_code == 200
        assert "1 total donation" in donor_bot.json()["reply"]
        assert donor_bot.json()["role"] == "DONOR"

        ngo_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=ngo_h,
            json={"message": "Browse available food"},
        )
        assert ngo_bot.status_code == 200
        assert ngo_bot.json()["role"] == "NGO"
        assert "open food donation" in ngo_bot.json()["reply"]

        vol_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=vol_h,
            json={"message": "Show open pickup tasks"},
        )
        assert vol_bot.status_code == 200
        assert vol_bot.json()["role"] == "VOLUNTEER"

        match_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=donor_h,
            json={"message": "How does AI matching work?"},
        )
        assert match_bot.status_code == 200
        assert "rule_based_v1" in match_bot.json()["reply"]
        assert "not a trained ML model" in match_bot.json()["reply"]

        admin_bot = await client.post(
            "/api/v1/chatbot/query",
            headers=admin_headers,
            json={"message": "Show platform summary"},
        )
        assert admin_bot.status_code == 200
        assert admin_bot.json()["role"] == "ADMIN"
        assert "registered user(s)" in admin_bot.json()["reply"]

        # 4. Partial delivery (5 of 10 meals) keeps remaining 5 meals visible to NGOs
        part_don = await client.post(
            "/api/v1/donations",
            headers=donor_h,
            json={
                "food_name": "Leftover Biryani Check",
                "food_category": "COOKED_MEALS",
                "quantity": 10,
                "unit": "MEALS",
                "available_from": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
                "pickup_address": "MG Road",
                "pickup_city": "Bengaluru",
            },
        )
        assert part_don.status_code == 201
        part_id = part_don.json()["id"]
        donation_ids.append(ObjectId(part_id))

        req_5 = await client.post(
            f"/api/v1/donations/{part_id}/requests",
            headers=ngo_h,
            json={"requested_quantity": 5, "beneficiaries_count": 5, "urgency": "HIGH"},
        )
        assert req_5.status_code == 201
        app_5 = await client.post(
            f"/api/v1/requests/{req_5.json()['id']}/approve",
            headers=donor_h,
            json={"allocated_quantity": 5},
        )
        assert app_5.status_code == 200
        alloc_5_id = app_5.json()["allocation"]["id"]
        acc_5 = await client.post(f"/api/v1/volunteers/tasks/{alloc_5_id}/accept", headers=vol_h)
        assert acc_5.status_code in (200, 201)
        task_5_id = acc_5.json()["id"]
        for st in ["PICKED_UP", "DELIVERED"]:
            assert (
                await client.patch(
                    f"/api/v1/volunteers/tasks/{task_5_id}/status",
                    headers=vol_h,
                    json={"status": st},
                )
            ).status_code == 200

        avail_after = await client.get("/api/v1/donations/available?city=Bengaluru", headers=ngo_h)
        assert avail_after.status_code == 200
        leftover = next((d for d in avail_after.json()["items"] if d["id"] == part_id), None)
        assert leftover is not None
        assert leftover["remaining_quantity"] == 5.0
    finally:
        await _cleanup_redistribution_records(donation_ids)
