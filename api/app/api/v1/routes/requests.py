"""Food request routes for Approved NGOs and Donor approvals/rejections."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_approved_ngo, require_roles
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.redistribution import (
    DonationRequestApprovePayload,
    DonationRequestRejectPayload,
    PaginatedItemsResponse,
)
from app.services import allocation_service

router = APIRouter(prefix="/requests", tags=["Food Requests"])


@router.get("/my", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def list_my_requests(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await allocation_service.list_ngo_requests(
        db, current_user, page=page, limit=limit, status_filter=status_filter
    )


@router.post("/{request_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_my_request(
    request_id: str,
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await allocation_service.cancel_ngo_request(db, current_user, request_id)


@router.post("/{request_id}/approve", status_code=status.HTTP_200_OK)
async def approve_request_and_allocate(
    request_id: str,
    payload: DonationRequestApprovePayload,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await allocation_service.approve_request_and_allocate(
        db, current_user, request_id, payload
    )


@router.post("/{request_id}/reject", status_code=status.HTTP_200_OK)
async def reject_request(
    request_id: str,
    payload: DonationRequestRejectPayload,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await allocation_service.reject_food_request(db, current_user, request_id, payload)
