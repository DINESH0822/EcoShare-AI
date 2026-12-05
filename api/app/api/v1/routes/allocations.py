"""Allocation and volunteer assignment routes."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_roles
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.redistribution import VolunteerAssignPayload
from app.services import allocation_service, delivery_service

router = APIRouter(prefix="/allocations", tags=["Allocations"])


@router.get("/my", status_code=status.HTTP_200_OK)
async def list_my_allocations(
    donation_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[Dict[str, Any]]:
    return await allocation_service.list_donor_allocations(
        db, current_user, donation_id=donation_id
    )


@router.get("/volunteers/available", status_code=status.HTTP_200_OK)
async def list_available_volunteers(
    _current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[Dict[str, Any]]:
    return await delivery_service.list_active_volunteers(db)


@router.post("/{allocation_id}/assign-volunteer", status_code=status.HTTP_200_OK)
async def assign_volunteer(
    allocation_id: str,
    payload: VolunteerAssignPayload,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DONOR, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await delivery_service.assign_volunteer_to_allocation(
        db, current_user, allocation_id, payload
    )
