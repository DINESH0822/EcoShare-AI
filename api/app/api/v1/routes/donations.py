"""Food donation routes for Donors, Approved NGOs, and Admins."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, require_approved_ngo, require_roles
from app.core.exceptions import ForbiddenException
from app.db.collections import COLLECTIONS
from app.db.mongodb import get_db
from app.models.common import (
    AccountStatus,
    NGOVerificationStatus,
    UserRole,
    normalize_ngo_verification_status,
)
from app.schemas.redistribution import (
    DonationCreateRequest,
    DonationRequestCreate,
    DonationUpdateRequest,
    PaginatedItemsResponse,
)
from app.services import allocation_service, donation_service

router = APIRouter(prefix="/donations", tags=["Donations"])


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_donation(
    payload: DonationCreateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await donation_service.create_donation(db, current_user, payload)


@router.get("/my", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def list_my_donations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await donation_service.list_donor_donations(
        db, current_user, page=page, limit=limit, status_filter=status_filter
    )


@router.get("/available", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def browse_available_donations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=100),
    search: Optional[str] = Query(default=None, max_length=100),
    food_category: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None, max_length=100),
    dietary_type: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await donation_service.browse_available_donations_for_ngo(
        db,
        current_user,
        page=page,
        limit=limit,
        search=search,
        food_category=food_category,
        city=city,
        dietary_type=dietary_type,
    )


@router.get("/{donation_id}", status_code=status.HTTP_200_OK)
async def get_donation_detail(
    donation_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    role = current_user.get("role")
    if role == UserRole.NGO.value:
        # Unapproved or suspended NGOs cannot inspect donation details
        if current_user.get("account_status") != AccountStatus.ACTIVE.value:
            raise ForbiddenException("Active, approved NGO status is required to view donation details.")
        ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": current_user["_id"]})
        ngo_status = normalize_ngo_verification_status(
            ngo_profile.get("verification_status") if ngo_profile else None
        )
        if not ngo_profile or ngo_status != NGOVerificationStatus.APPROVED.value:
            raise ForbiddenException("Approved NGO status is required to view donation details.")
    elif role not in {UserRole.DONOR.value, UserRole.ADMIN.value, UserRole.VOLUNTEER.value}:
        raise ForbiddenException("Not authorized to view this donation.")
    return await donation_service.get_donation_detail(db, current_user, donation_id)


@router.patch("/{donation_id}", status_code=status.HTTP_200_OK)
async def update_donation(
    donation_id: str,
    payload: DonationUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await donation_service.update_donation(db, current_user, donation_id, payload)


@router.post("/{donation_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_donation(
    donation_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await donation_service.cancel_donation(db, current_user, donation_id)


@router.post("/{donation_id}/images", status_code=status.HTTP_201_CREATED)
async def upload_donation_image(
    donation_id: str,
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await donation_service.upload_donation_image(db, current_user, donation_id, file)


@router.get("/{donation_id}/recommended-ngos", status_code=status.HTTP_200_OK)
async def get_recommended_ngos_for_donation(
    donation_id: str,
    limit: int = Query(default=10, ge=1, le=25),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await donation_service.get_recommended_ngos_for_donation(
        db, current_user, donation_id, limit=limit
    )


@router.get("/{donation_id}/requests", status_code=status.HTTP_200_OK)
async def list_requests_for_donation(
    donation_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[Dict[str, Any]]:
    return await allocation_service.list_requests_for_donor_donation(db, current_user, donation_id)


@router.post("/{donation_id}/requests", status_code=status.HTTP_201_CREATED)
async def submit_food_request(
    donation_id: str,
    payload: DonationRequestCreate,
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await allocation_service.submit_food_request(db, current_user, donation_id, payload)
