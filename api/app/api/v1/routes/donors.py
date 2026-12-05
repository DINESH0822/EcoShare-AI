"""Donor dashboard and profile routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_roles
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.phase2 import DonorDashboardResponse, DonorProfileUpdateRequest

router = APIRouter(prefix="/donors", tags=["Donors"])


@router.get("/dashboard", response_model=DonorDashboardResponse, status_code=status.HTTP_200_OK)
async def get_donor_dashboard(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DonorDashboardResponse:
    return await stakeholder_controller.donor_dashboard_controller(db, current_user)


@router.get("/profile", status_code=status.HTTP_200_OK)
async def get_donor_profile(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.get_donor_profile_controller(db, current_user)


@router.put("/profile", status_code=status.HTTP_200_OK)
async def update_donor_profile(
    payload: DonorProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.update_donor_profile_controller(db, current_user, payload)
