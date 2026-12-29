"""GPS delivery tracking routes (REST + authenticated WebSocket)."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from fastapi.encoders import jsonable_encoder
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import (
    authenticate_ws_user,
    get_current_user,
    require_roles,
    safe_ws_close,
    validate_ws_handshake,
)
from app.core.exceptions import AppException
from app.db.mongodb import get_db, mongo_manager
from app.models.common import UserRole, utc_now
from app.schemas.redistribution import TrackingLocationPayload, TrackingStopPayload
from app.services import tracking_service
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/tracking", tags=["Delivery Tracking"])
ws_router = APIRouter(prefix="/ws/tracking", tags=["Delivery Tracking WebSocket"])


@router.post("/{allocation_id}/start", status_code=status.HTTP_200_OK)
async def start_delivery_tracking(
    allocation_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.start_tracking(db, current_user, allocation_id)


@router.post("/{allocation_id}/location", status_code=status.HTTP_200_OK)
async def submit_delivery_location(
    allocation_id: str,
    payload: TrackingLocationPayload,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.submit_location(db, current_user, allocation_id, payload)


@router.post("/{allocation_id}/stop", status_code=status.HTTP_200_OK)
async def stop_delivery_tracking(
    allocation_id: str,
    payload: TrackingStopPayload = TrackingStopPayload(),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.VOLUNTEER, UserRole.ADMIN)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.stop_tracking(
        db, current_user, allocation_id, reason=payload.reason
    )


@router.get("/{allocation_id}", status_code=status.HTTP_200_OK)
async def get_delivery_tracking(
    allocation_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.get_tracking_status(db, current_user, allocation_id)


@router.get("/{allocation_id}/history", status_code=status.HTTP_200_OK)
async def get_delivery_tracking_history(
    allocation_id: str,
    limit: int = Query(default=100, ge=1, le=200),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.get_tracking_history(
        db, current_user, allocation_id, limit=limit
    )


@router.get("/{allocation_id}/route", status_code=status.HTTP_200_OK)
async def get_delivery_tracking_route(
    allocation_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await tracking_service.get_delivery_route(db, current_user, allocation_id)


@ws_router.websocket("/{allocation_id}")
async def tracking_websocket(websocket: WebSocket, allocation_id: str) -> None:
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

    try:
        snapshot = await tracking_service.get_tracking_status(db, user_doc, allocation_id)
    except AppException as exc:
        close_code = 4403 if exc.status_code == 403 else 4404
        await safe_ws_close(websocket, code=close_code, reason=exc.message)
        return

    await ws_manager.connect(allocation_id, websocket)
    try:
        await websocket.send_json(jsonable_encoder({"type": "snapshot", **snapshot}))
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await websocket.send_json({"type": "pong", "timestamp": utc_now().isoformat()})
    except WebSocketDisconnect:
        pass
    finally:
        await ws_manager.disconnect(allocation_id, websocket)
