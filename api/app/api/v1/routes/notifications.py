"""User notifications foundation routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db
from app.schemas.phase2 import NotificationItem, NotificationListResponse

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationListResponse, status_code=status.HTTP_200_OK)
async def list_my_notifications(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NotificationListResponse:
    return await stakeholder_controller.list_notifications_controller(db, current_user)


@router.patch(
    "/{notification_id}/read", response_model=NotificationItem, status_code=status.HTTP_200_OK
)
async def mark_my_notification_read(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NotificationItem:
    return await stakeholder_controller.mark_notification_read_controller(
        db, current_user, notification_id
    )
