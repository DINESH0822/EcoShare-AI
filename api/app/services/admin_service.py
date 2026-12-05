"""Admin management services: aggregations, user governance, and NGO verification."""

import math
import re
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from app.core.exceptions import (
    BadRequestException,
    ConflictException,
    NotFoundException,
)
from app.db.collections import COLLECTIONS
from app.models.common import (
    AccountStatus,
    NGOVerificationStatus,
    UserRole,
    normalize_ngo_verification_status,
    utc_now,
)
from app.schemas.phase2 import (
    AdminDashboardResponse,
    AdminNGOVerificationActionRequest,
    AdminUserStatusUpdateRequest,
    PaginatedNGOsResponse,
    PaginatedUsersResponse,
)
from app.services.auth_service import load_user_profile, serialize_profile, to_public_user
from app.services.stakeholder_service import create_notification, record_audit_event


def _validate_oid(raw_id: str, label: str) -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise BadRequestException(f"Invalid {label}.")
    return ObjectId(raw_id)


async def get_admin_dashboard(db: AsyncIOMotorDatabase) -> AdminDashboardResponse:
    """Compute real-time platform statistics from MongoDB collections."""
    users_col = db[COLLECTIONS["USERS"]]
    ngos_col = db[COLLECTIONS["NGO_PROFILES"]]

    total_users = await users_col.count_documents({})
    total_donors = await users_col.count_documents({"role": UserRole.DONOR.value})
    total_ngos = await users_col.count_documents({"role": UserRole.NGO.value})
    total_volunteers = await users_col.count_documents({"role": UserRole.VOLUNTEER.value})
    total_admins = await users_col.count_documents({"role": UserRole.ADMIN.value})
    suspended_accounts = await users_col.count_documents(
        {"account_status": AccountStatus.SUSPENDED.value}
    )

    pending_ngos = await ngos_col.count_documents(
        {"verification_status": {"$in": [NGOVerificationStatus.PENDING.value, "PENDING_REVIEW"]}}
    )
    approved_ngos = await ngos_col.count_documents(
        {"verification_status": NGOVerificationStatus.APPROVED.value}
    )
    rejected_ngos = await ngos_col.count_documents(
        {"verification_status": NGOVerificationStatus.REJECTED.value}
    )

    recent_users_cursor = (
        users_col.find({}, {"password_hash": 0}).sort("created_at", -1).limit(6)
    )
    recent_registrations: List[Dict[str, Any]] = []
    async for user_doc in recent_users_cursor:
        recent_registrations.append(to_public_user(user_doc).model_dump(mode="json"))

    audit_cursor = db[COLLECTIONS["AUDIT_LOGS"]].find({}).sort("created_at", -1).limit(8)
    recent_audit_logs: List[Dict[str, Any]] = []
    async for log_doc in audit_cursor:
        recent_audit_logs.append(
            {
                "id": str(log_doc["_id"]),
                "actor_user_id": str(log_doc.get("actor_user_id", "")),
                "action": log_doc.get("action", ""),
                "metadata": log_doc.get("metadata", {}),
                "created_at": log_doc["created_at"],
            }
        )

    return AdminDashboardResponse(
        total_users=total_users,
        total_donors=total_donors,
        total_ngos=total_ngos,
        total_volunteers=total_volunteers,
        total_admins=total_admins,
        pending_ngo_verifications=pending_ngos,
        approved_ngos=approved_ngos,
        rejected_ngos=rejected_ngos,
        suspended_accounts=suspended_accounts,
        recent_registrations=recent_registrations,
        recent_audit_logs=recent_audit_logs,
    )


async def list_users_paginated(
    db: AsyncIOMotorDatabase,
    *,
    page: int = 1,
    limit: int = 15,
    search: Optional[str] = None,
    role: Optional[UserRole] = None,
    account_status: Optional[AccountStatus] = None,
) -> PaginatedUsersResponse:
    query: Dict[str, Any] = {}
    if role:
        query["role"] = role.value
    if account_status:
        query["account_status"] = account_status.value
    if search and search.strip():
        pattern = re.escape(search.strip())
        query["$or"] = [
            {"full_name": {"$regex": pattern, "$options": "i"}},
            {"email": {"$regex": pattern, "$options": "i"}},
            {"phone": {"$regex": pattern, "$options": "i"}},
        ]

    total = await db[COLLECTIONS["USERS"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["USERS"]]
        .find(query, {"password_hash": 0})
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    items = [to_public_user(doc).model_dump(mode="json") async for doc in cursor]
    total_pages = max(1, math.ceil(total / limit))
    return PaginatedUsersResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


async def get_user_detail(db: AsyncIOMotorDatabase, user_id: str) -> Dict[str, Any]:
    oid = _validate_oid(user_id, "user ID")
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": oid}, {"password_hash": 0})
    if not user_doc:
        raise NotFoundException("User not found.")

    profile_doc = await load_user_profile(db, user_doc)
    audit_cursor = (
        db[COLLECTIONS["AUDIT_LOGS"]]
        .find({"$or": [{"actor_user_id": oid}, {"metadata.target_user_id": str(oid)}]})
        .sort("created_at", -1)
        .limit(15)
    )
    history = [
        {
            "id": str(item["_id"]),
            "action": item.get("action"),
            "metadata": item.get("metadata", {}),
            "created_at": item["created_at"],
        }
        async for item in audit_cursor
    ]

    return {
        "user": to_public_user(user_doc, profile_doc).model_dump(mode="json"),
        "profile": serialize_profile(profile_doc),
        "history": history,
    }


async def update_user_account_status(
    db: AsyncIOMotorDatabase,
    *,
    admin_user: Dict[str, Any],
    target_user_id: str,
    payload: AdminUserStatusUpdateRequest,
) -> Dict[str, Any]:
    target_oid = _validate_oid(target_user_id, "user ID")
    target_user = await db[COLLECTIONS["USERS"]].find_one({"_id": target_oid}, {"password_hash": 0})
    if not target_user:
        raise NotFoundException("User not found.")

    if target_oid == admin_user["_id"] and payload.account_status == AccountStatus.SUSPENDED.value:
        raise BadRequestException("Administrators cannot suspend their own active account.")

    # Guard against suspending the last active administrator.
    if (
        target_user.get("role") == UserRole.ADMIN.value
        and payload.account_status == AccountStatus.SUSPENDED.value
    ):
        other_active_admins = await db[COLLECTIONS["USERS"]].count_documents(
            {
                "_id": {"$ne": target_oid},
                "role": UserRole.ADMIN.value,
                "account_status": AccountStatus.ACTIVE.value,
            }
        )
        if other_active_admins == 0:
            raise ConflictException(
                "Cannot suspend the last active administrator account."
            )

    now = utc_now()
    new_status = payload.account_status
    user_update: Dict[str, Any] = {
        "account_status": new_status,
        "updated_at": now,
    }

    # Sync NGO verification status consistently when an NGO user is suspended or activated.
    if target_user.get("role") == UserRole.NGO.value:
        ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": target_oid})
        if ngo_profile:
            if new_status == AccountStatus.SUSPENDED.value:
                user_update["is_verified"] = False
                await db[COLLECTIONS["NGO_PROFILES"]].update_one(
                    {"_id": ngo_profile["_id"]},
                    {
                        "$set": {
                            "verification_status": NGOVerificationStatus.SUSPENDED.value,
                            "updated_at": now,
                        },
                        "$push": {
                            "verification_history": {
                                "status": NGOVerificationStatus.SUSPENDED.value,
                                "reason": (payload.reason or "Account suspended by administrator.").strip(),
                                "changed_by": admin_user["_id"],
                                "changed_by_name": admin_user["full_name"],
                                "changed_at": now,
                            }
                        },
                    },
                )
            elif new_status == AccountStatus.ACTIVE.value:
                current_ver = normalize_ngo_verification_status(
                    ngo_profile.get("verification_status")
                )
                if current_ver == NGOVerificationStatus.SUSPENDED.value:
                    user_update["is_verified"] = True
                    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
                        {"_id": ngo_profile["_id"]},
                        {
                            "$set": {
                                "verification_status": NGOVerificationStatus.APPROVED.value,
                                "updated_at": now,
                            },
                            "$push": {
                                "verification_history": {
                                    "status": NGOVerificationStatus.APPROVED.value,
                                    "reason": (payload.reason or "Account reactivated by administrator.").strip(),
                                    "changed_by": admin_user["_id"],
                                    "changed_by_name": admin_user["full_name"],
                                    "changed_at": now,
                                }
                            },
                        },
                    )

    updated_user = await db[COLLECTIONS["USERS"]].find_one_and_update(
        {"_id": target_oid},
        {"$set": user_update},
        projection={"password_hash": 0},
        return_document=ReturnDocument.AFTER,
    )

    await record_audit_event(
        db,
        actor_user_id=admin_user["_id"],
        action="USER_STATUS_UPDATED",
        metadata={
            "target_user_id": str(target_oid),
            "previous_status": target_user.get("account_status"),
            "new_status": new_status,
            "reason": (payload.reason or "").strip(),
        },
    )
    await create_notification(
        db,
        recipient_user_id=target_oid,
        title="Account status updated",
        message=f"Your EcoShare AI account status is now {new_status}.",
        category="GOVERNANCE",
    )

    profile_doc = await load_user_profile(db, updated_user)
    return to_public_user(updated_user, profile_doc).model_dump(mode="json")


async def list_ngos_paginated(
    db: AsyncIOMotorDatabase,
    *,
    page: int = 1,
    limit: int = 15,
    search: Optional[str] = None,
    verification_status: Optional[NGOVerificationStatus] = None,
    city: Optional[str] = None,
) -> PaginatedNGOsResponse:
    query: Dict[str, Any] = {}
    if verification_status:
        if verification_status == NGOVerificationStatus.PENDING:
            query["verification_status"] = {"$in": ["PENDING", "PENDING_REVIEW"]}
        else:
            query["verification_status"] = verification_status.value
    if city and city.strip():
        query["city"] = {"$regex": re.escape(city.strip()), "$options": "i"}
    if search and search.strip():
        pattern = re.escape(search.strip())
        query["$or"] = [
            {"organization_name": {"$regex": pattern, "$options": "i"}},
            {"registration_number": {"$regex": pattern, "$options": "i"}},
            {"official_email": {"$regex": pattern, "$options": "i"}},
            {"city": {"$regex": pattern, "$options": "i"}},
        ]

    total = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(query)
    skip = (page - 1) * limit
    cursor = (
        db[COLLECTIONS["NGO_PROFILES"]]
        .find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    ngo_docs = [doc async for doc in cursor]

    user_ids = [doc["user_id"] for doc in ngo_docs if doc.get("user_id")]
    users_map: Dict[ObjectId, Dict[str, Any]] = {}
    if user_ids:
        async for u in db[COLLECTIONS["USERS"]].find(
            {"_id": {"$in": user_ids}}, {"password_hash": 0}
        ):
            users_map[u["_id"]] = u

    items: List[Dict[str, Any]] = []
    for doc in ngo_docs:
        owner = users_map.get(doc.get("user_id"))
        items.append(
            {
                "ngo": serialize_profile(doc),
                "account": to_public_user(owner).model_dump(mode="json") if owner else None,
            }
        )

    total_pages = max(1, math.ceil(total / limit))
    return PaginatedNGOsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


async def get_ngo_detail(db: AsyncIOMotorDatabase, ngo_id: str) -> Dict[str, Any]:
    oid = _validate_oid(ngo_id, "NGO ID")
    ngo_doc = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": oid})
    if not ngo_doc:
        raise NotFoundException("NGO profile not found.")
    user_doc = await db[COLLECTIONS["USERS"]].find_one(
        {"_id": ngo_doc["user_id"]}, {"password_hash": 0}
    )
    return {
        "ngo": serialize_profile(ngo_doc),
        "account": to_public_user(user_doc).model_dump(mode="json") if user_doc else None,
    }


async def verify_ngo_application(
    db: AsyncIOMotorDatabase,
    *,
    admin_user: Dict[str, Any],
    ngo_id: str,
    payload: AdminNGOVerificationActionRequest,
) -> Dict[str, Any]:
    """Approve, reject, or suspend an NGO with optimistic concurrency and audit logging."""
    oid = _validate_oid(ngo_id, "NGO ID")
    ngo_doc = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"_id": oid})
    if not ngo_doc:
        raise NotFoundException("NGO profile not found.")

    current_version = ngo_doc.get("version")
    now = utc_now()
    reason_text = (payload.reason or "").strip()

    if payload.action == "APPROVE":
        target_verification = NGOVerificationStatus.APPROVED.value
        target_account_status = AccountStatus.ACTIVE.value
        is_verified = True
        rejection_reason = None
        history_reason = reason_text or "NGO registration approved by administrator."
    elif payload.action == "REJECT":
        target_verification = NGOVerificationStatus.REJECTED.value
        target_account_status = AccountStatus.PENDING_VERIFICATION.value
        is_verified = False
        rejection_reason = reason_text
        history_reason = reason_text
    else:  # SUSPEND
        target_verification = NGOVerificationStatus.SUSPENDED.value
        target_account_status = AccountStatus.SUSPENDED.value
        is_verified = False
        rejection_reason = reason_text or ngo_doc.get("rejection_reason")
        history_reason = reason_text or "NGO suspended by administrator."

    concurrency_filter: Dict[str, Any] = {"_id": oid}
    if current_version is not None:
        concurrency_filter["version"] = current_version

    updated_ngo = await db[COLLECTIONS["NGO_PROFILES"]].find_one_and_update(
        concurrency_filter,
        {
            "$set": {
                "verification_status": target_verification,
                "verified_by": admin_user["_id"],
                "verified_at": now,
                "rejection_reason": rejection_reason,
                "updated_at": now,
            },
            "$inc": {"version": 1},
            "$push": {
                "verification_history": {
                    "status": target_verification,
                    "reason": history_reason,
                    "changed_by": admin_user["_id"],
                    "changed_by_name": admin_user["full_name"],
                    "changed_at": now,
                }
            },
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated_ngo:
        raise ConflictException(
            "NGO verification state was modified concurrently. Please refresh and try again."
        )

    updated_user = await db[COLLECTIONS["USERS"]].find_one_and_update(
        {"_id": ngo_doc["user_id"]},
        {
            "$set": {
                "account_status": target_account_status,
                "is_verified": is_verified,
                "updated_at": now,
            }
        },
        projection={"password_hash": 0},
        return_document=ReturnDocument.AFTER,
    )

    await record_audit_event(
        db,
        actor_user_id=admin_user["_id"],
        action="NGO_VERIFICATION_UPDATED",
        metadata={
            "ngo_id": str(oid),
            "target_user_id": str(ngo_doc["user_id"]),
            "previous_status": normalize_ngo_verification_status(ngo_doc.get("verification_status")),
            "new_status": target_verification,
            "reason": history_reason,
        },
    )
    await create_notification(
        db,
        recipient_user_id=ngo_doc["user_id"],
        title=f"NGO Verification: {target_verification}",
        message=history_reason,
        category="VERIFICATION",
    )

    return {
        "ngo": serialize_profile(updated_ngo),
        "account": to_public_user(updated_user).model_dump(mode="json") if updated_user else None,
    }
