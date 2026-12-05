"""NGO endpoint controllers orchestrating request-to-service calls."""

from typing import Any, Dict

from bson import ObjectId
from fastapi import Depends, UploadFile, File
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, get_db, require_roles
from app.core.exceptions import ForbiddenException
from app.db.collections import COLLECTIONS
from app.models.common import UserRole, utc_now
from app.schemas.phase2 import (
    AdminNGOVerificationActionRequest,
    NGODashboardResponse,
    NGOProfileUpdateRequest,
    NGOVerificationStatusResponse,
)
from app.services.ngo_service import (
    admin_ngo_verification_action_service,
    get_all_ngos_service,
    get_ngo_by_id_service,
    get_ngo_dashboard_service,
    get_ngo_profile_service,
    get_ngo_verification_status_service,
    get_pending_ngos_service,
    update_ngo_profile_service,
)
from app.services.storage_service import storage_service


async def get_ngo_profile_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Get the authenticated NGO's profile."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can access NGO profile endpoints.")

    return await get_ngo_profile_service(db, current_user["_id"])


async def put_ngo_profile_controller(
    payload: NGOProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Update the authenticated NGO's profile."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can update NGO profiles.")

    return await update_ngo_profile_service(db, current_user["_id"], payload)


async def get_ngo_dashboard_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NGODashboardResponse:
    """Get the authenticated NGO's dashboard statistics."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can access NGO dashboard.")

    return await get_ngo_dashboard_service(db, current_user["_id"], current_user)


async def get_ngo_verification_status_controller(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NGOVerificationStatusResponse:
    """Get the authenticated NGO's verification status."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can access verification status.")

    return await get_ngo_verification_status_service(db, current_user["_id"], current_user)


async def upload_ngo_logo_controller(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Upload an NGO organization logo."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can upload logos.")

    result = await storage_service.save_image(file, folder="ngo_logos")
    profile = await get_ngo_profile_service(db, current_user["_id"])

    # Delete old logo if exists
    old_logo = profile.get("logo")
    if old_logo and old_logo.get("storage_key"):
        storage_service.delete_by_key(old_logo["storage_key"])

    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": {"logo": result, "updated_at": utc_now()}},
    )

    return result


async def upload_ngo_document_controller(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Upload an NGO supporting registration document."""
    if current_user.get("role") != UserRole.NGO.value:
        raise ForbiddenException("Only NGOs can upload documents.")

    result = await storage_service.save_document(file, folder="ngo_documents")
    profile = await get_ngo_profile_service(db, current_user["_id"])

    existing_docs = profile.get("supporting_documents", [])
    existing_docs.append(result)

    await db[COLLECTIONS["NGO_PROFILES"]].update_one(
        {"user_id": current_user["_id"]},
        {"$set": {"supporting_documents": existing_docs, "updated_at": utc_now()}},
    )

    return result


# Admin-only NGO management controllers

async def admin_get_all_ngos_controller(
    page: int = 1,
    limit: int = 20,
    search: str | None = None,
    status: str | None = None,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Admin: Get paginated list of all NGOs."""
    return await get_all_ngos_service(db, page, limit, search, status)


async def admin_get_pending_ngos_controller(
    page: int = 1,
    limit: int = 20,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Admin: Get paginated list of pending NGO applications."""
    return await get_pending_ngos_service(db, page, limit)


async def admin_get_ngo_by_id_controller(
    ngo_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Admin: Get a single NGO profile by ID for review."""
    return await get_ngo_by_id_service(db, ngo_id)


async def admin_ngo_verification_action_controller(
    ngo_id: str,
    payload: AdminNGOVerificationActionRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Admin: Approve, reject, or suspend an NGO application."""
    return await admin_ngo_verification_action_service(
        db, ngo_id, current_user["_id"], current_user, payload
    )