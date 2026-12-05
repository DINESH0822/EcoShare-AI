"""Admin dashboard, user governance, and NGO verification routes."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_roles
from app.controllers import admin_controller
from app.db.mongodb import get_db
from app.models.common import AccountStatus, NGOVerificationStatus, UserRole
from app.schemas.phase2 import (
    AdminDashboardResponse,
    AdminNGOVerificationActionRequest,
    AdminUserStatusUpdateRequest,
    PaginatedNGOsResponse,
    PaginatedUsersResponse,
)
from app.schemas.redistribution import PaginatedItemsResponse
from app.services import admin_monitoring_service

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)


@router.get("/dashboard", response_model=AdminDashboardResponse, status_code=status.HTTP_200_OK)
async def get_admin_dashboard(
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AdminDashboardResponse:
    return await admin_controller.admin_dashboard_controller(db)


@router.get("/users", response_model=PaginatedUsersResponse, status_code=status.HTTP_200_OK)
async def list_users(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    search: Optional[str] = Query(default=None, max_length=100),
    role: Optional[UserRole] = Query(default=None),
    account_status: Optional[AccountStatus] = Query(default=None),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedUsersResponse:
    return await admin_controller.list_users_controller(
        db,
        page=page,
        limit=limit,
        search=search,
        role=role,
        account_status=account_status,
    )


@router.get("/users/{user_id}", status_code=status.HTTP_200_OK)
async def get_user_detail(
    user_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await admin_controller.get_user_detail_controller(db, user_id)


@router.patch("/users/{user_id}/status", status_code=status.HTTP_200_OK)
async def update_user_status(
    user_id: str,
    payload: AdminUserStatusUpdateRequest,
    admin_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await admin_controller.update_user_status_controller(
        db,
        admin_user=admin_user,
        user_id=user_id,
        payload=payload,
    )


@router.get("/ngos", response_model=PaginatedNGOsResponse, status_code=status.HTTP_200_OK)
async def list_ngos(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    search: Optional[str] = Query(default=None, max_length=100),
    verification_status: Optional[NGOVerificationStatus] = Query(default=None),
    city: Optional[str] = Query(default=None, max_length=100),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedNGOsResponse:
    return await admin_controller.list_ngos_controller(
        db,
        page=page,
        limit=limit,
        search=search,
        verification_status=verification_status,
        city=city,
    )


@router.get("/ngos/pending", response_model=PaginatedNGOsResponse, status_code=status.HTTP_200_OK)
async def list_pending_ngos(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    search: Optional[str] = Query(default=None, max_length=100),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedNGOsResponse:
    return await admin_controller.list_ngos_controller(
        db,
        page=page,
        limit=limit,
        search=search,
        verification_status=NGOVerificationStatus.PENDING,
        city=None,
    )


@router.get("/ngos/{ngo_id}", status_code=status.HTTP_200_OK)
async def get_ngo_detail(
    ngo_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await admin_controller.get_ngo_detail_controller(db, ngo_id)


@router.patch("/ngos/{ngo_id}/verification", status_code=status.HTTP_200_OK)
async def verify_ngo_application(
    ngo_id: str,
    payload: AdminNGOVerificationActionRequest,
    admin_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await admin_controller.verify_ngo_controller(
        db,
        admin_user=admin_user,
        ngo_id=ngo_id,
        payload=payload,
    )


@router.get("/donations", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def monitor_donations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await admin_monitoring_service.list_all_donations(
        db, page=page, limit=limit, status=status_filter
    )


@router.get("/requests", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def monitor_requests(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await admin_monitoring_service.list_all_requests(
        db, page=page, limit=limit, status=status_filter
    )


@router.get("/allocations", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def monitor_allocations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await admin_monitoring_service.list_all_allocations(
        db, page=page, limit=limit, status=status_filter
    )


@router.get("/deliveries", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def monitor_deliveries(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await admin_monitoring_service.list_all_deliveries(
        db, page=page, limit=limit, status=status_filter
    )
