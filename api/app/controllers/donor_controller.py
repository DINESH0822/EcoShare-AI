"""Donor endpoint controllers orchestrating request-to-service calls."""

from datetime import datetime, timezone
from typing import Any, Dict

from bson import ObjectId
from fastapi import Depends
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, get_db
from app.core.exceptions import ForbiddenException, NotFoundException, UnauthorizedException
from app.db.collections import COLLECTIONS
from app.models.common import UserRole, utc_now
from app.schemas.auth import UserPublicResponse
from app.schemas.phase2 import (
    DonorDashboardResponse,
    DonorProfileUpdateRequest,
    PasswordChangeRequest,
    UserUpdateRequest,
)
from app.services.auth_service import load_user_profile, to_public_user, verify_password
from app.services.donor_service import (
    get_donor_dashboard_service,
    get_donor_profile_service,
    update_donor_profile_service,
    update_user_contact_service,
)
from app.core.security import hash_password


async def get_donor_profile_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Get the authenticated donor's profile."""
    if current_user.get("role") != UserRole.DONOR.value:
        raise ForbiddenException("Only donors can access donor profile endpoints.")

    return await get_donor_profile_service(db, current_user["_id"])


async def put_donor_profile_controller(
    payload: DonorProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Update the authenticated donor's profile."""
    if current_user.get("role") != UserRole.DONOR.value:
        raise ForbiddenException("Only donors can update donor profiles.")

    return await update_donor_profile_service(db, current_user["_id"], payload)


async def get_donor_dashboard_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DonorDashboardResponse:
    """Get the authenticated donor's dashboard statistics."""
    if current_user.get("role") != UserRole.DONOR.value:
        raise ForbiddenException("Only donors can access donor dashboard.")

    return await get_donor_dashboard_service(db, current_user["_id"], current_user)


async def get_current_user_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserPublicResponse:
    """Get the currently authenticated user with their role profile."""
    profile_doc = await load_user_profile(db, current_user)
    return to_public_user(current_user, profile_doc)


async def patch_current_user_controller(
    payload: UserUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Update the authenticated user's core contact fields."""
    return await update_user_contact_service(
        db,
        current_user["_id"],
        full_name=payload.full_name,
        phone=payload.phone,
    )


async def patch_current_user_password_controller(
    payload: PasswordChangeRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, str]:
    """Change the authenticated user's password after verifying current password."""
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"_id": current_user["_id"]})
    if not user_doc:
        raise NotFoundException("User not found.")

    if not verify_password(payload.current_password, user_doc.get("password_hash", "")):
        raise UnauthorizedException("Current password is incorrect.")

    new_hash = hash_password(payload.new_password)
    await db[COLLECTIONS["USERS"]].update_one(
        {"_id": current_user["_id"]},
        {"$set": {"password_hash": new_hash, "updated_at": utc_now()}},
    )

    return {"message": "Password changed successfully."}