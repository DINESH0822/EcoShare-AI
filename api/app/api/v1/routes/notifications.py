"""User notifications REST and real-time WebSocket routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, status
from fastapi.encoders import jsonable_encoder
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import (
    authenticate_ws_user,
    get_current_user,
    validate_ws_handshake,
)
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db, mongo_manager
from app.models.common import utc_now
from app.schemas.phase2 import NotificationItem, NotificationListResponse
from app.services.ws_manager import notification_ws_manager

router = APIRouter(prefix="/notifications", tags=["Notifications"])
ws_router = APIRouter(prefix="/ws/notifications", tags=["Notifications WebSocket"])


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


@ws_router.websocket("")
async def notifications_websocket(websocket: WebSocket) -> None:
    db = mongo_manager.get_database()
    ok, preauth_user = await validate_ws_handshake(websocket, db)
    if not ok:
        return

    await websocket.accept()
    user_doc = await authenticate_ws_user(
        websocket, db, preauthenticated_user=preauth_user
    )
    if user_doc is None:
        return

    user_key = str(user_doc["_id"])
    snapshot = await stakeholder_controller.list_notifications_controller(db, user_doc)
    await notification_ws_manager.connect(user_key, websocket)
    try:
        await websocket.send_json(
            jsonable_encoder(
                {
                    "type": "snapshot",
                    "unread_count": snapshot.unread_count,
                    "items": [item.model_dump(mode="json") for item in snapshot.items],
                }
            )
        )
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await websocket.send_json(
                    {"type": "pong", "timestamp": utc_now().isoformat()}
                )
    except WebSocketDisconnect:
        pass
    finally:
        await notification_ws_manager.disconnect(user_key, websocket)
