"""Volunteer dashboard and profile routes."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_roles
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.phase2 import VolunteerDashboardResponse, VolunteerProfileUpdateRequest
from app.schemas.redistribution import DeliveryStatusUpdatePayload, PaginatedItemsResponse
from app.services import delivery_service

router = APIRouter(prefix="/volunteers", tags=["Volunteers"])


@router.get(
    "/dashboard", response_model=VolunteerDashboardResponse, status_code=status.HTTP_200_OK
)
async def get_volunteer_dashboard(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> VolunteerDashboardResponse:
    return await stakeholder_controller.volunteer_dashboard_controller(db, current_user)


@router.get("/profile", status_code=status.HTTP_200_OK)
async def get_volunteer_profile(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.get_volunteer_profile_controller(db, current_user)


@router.put("/profile", status_code=status.HTTP_200_OK)
async def update_volunteer_profile(
    payload: VolunteerProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.update_volunteer_profile_controller(
        db, current_user, payload
    )


@router.get("/tasks/available", response_model=PaginatedItemsResponse, status_code=status.HTTP_200_OK)
async def list_available_tasks(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=100),
    _current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PaginatedItemsResponse:
    return await delivery_service.list_available_tasks_for_volunteer(db, page=page, limit=limit)


@router.post("/tasks/{allocation_id}/accept", status_code=status.HTTP_201_CREATED)
async def accept_available_task(
    allocation_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await delivery_service.accept_available_task(db, current_user, allocation_id)


@router.get("/tasks/my", status_code=status.HTTP_200_OK)
async def list_my_tasks(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[Dict[str, Any]]:
    return await delivery_service.list_volunteer_tasks(
        db, current_user, status_filter=status_filter
    )


@router.patch("/tasks/{task_id}/status", status_code=status.HTTP_200_OK)
async def update_my_task_status(
    task_id: str,
    payload: DeliveryStatusUpdatePayload,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await delivery_service.update_volunteer_task_status(db, current_user, task_id, payload)
