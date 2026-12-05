"""Controllers for Admin governance and NGO verification routes."""

from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.common import AccountStatus, NGOVerificationStatus, UserRole
from app.schemas.phase2 import (
    AdminDashboardResponse,
    AdminNGOVerificationActionRequest,
    AdminUserStatusUpdateRequest,
    PaginatedNGOsResponse,
    PaginatedUsersResponse,
)
from app.services import admin_service


async def admin_dashboard_controller(db: AsyncIOMotorDatabase) -> AdminDashboardResponse:
    return await admin_service.get_admin_dashboard(db)


async def list_users_controller(
    db: AsyncIOMotorDatabase,
    *,
    page: int,
    limit: int,
    search: Optional[str],
    role: Optional[UserRole],
    account_status: Optional[AccountStatus],
) -> PaginatedUsersResponse:
    return await admin_service.list_users_paginated(
        db,
        page=page,
        limit=limit,
        search=search,
        role=role,
        account_status=account_status,
    )


async def get_user_detail_controller(db: AsyncIOMotorDatabase, user_id: str) -> Dict[str, Any]:
    return await admin_service.get_user_detail(db, user_id)


async def update_user_status_controller(
    db: AsyncIOMotorDatabase,
    *,
    admin_user: Dict[str, Any],
    user_id: str,
    payload: AdminUserStatusUpdateRequest,
) -> Dict[str, Any]:
    return await admin_service.update_user_account_status(
        db,
        admin_user=admin_user,
        target_user_id=user_id,
        payload=payload,
    )


async def list_ngos_controller(
    db: AsyncIOMotorDatabase,
    *,
    page: int,
    limit: int,
    search: Optional[str],
    verification_status: Optional[NGOVerificationStatus],
    city: Optional[str],
) -> PaginatedNGOsResponse:
    return await admin_service.list_ngos_paginated(
        db,
        page=page,
        limit=limit,
        search=search,
        verification_status=verification_status,
        city=city,
    )


async def get_ngo_detail_controller(db: AsyncIOMotorDatabase, ngo_id: str) -> Dict[str, Any]:
    return await admin_service.get_ngo_detail(db, ngo_id)


async def verify_ngo_controller(
    db: AsyncIOMotorDatabase,
    *,
    admin_user: Dict[str, Any],
    ngo_id: str,
    payload: AdminNGOVerificationActionRequest,
) -> Dict[str, Any]:
    return await admin_service.verify_ngo_application(
        db,
        admin_user=admin_user,
        ngo_id=ngo_id,
        payload=payload,
    )
