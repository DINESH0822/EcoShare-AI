"""GPS delivery tracking routes (REST + authenticated WebSocket)."""

import asyncio
from typing import Any, Dict

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from fastapi.encoders import jsonable_encoder
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user, require_roles
from app.core.exceptions import AppException
from app.core.security import decode_access_token
from app.db.collections import COLLECTIONS
from app.db.mongodb import get_db, mongo_manager
from app.models.common import AccountStatus, UserRole, utc_now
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


async def _authenticate_ws_user(
    websocket: WebSocket, db: AsyncIOMotorDatabase
) -> Dict[str, Any] | None:
    """Authenticate WebSocket via Authorization header or first-message auth frame (no URL tokens)."""
    token: str | None = None
    auth_header = websocket.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()

    if not token:
        try:
            first_msg = await asyncio.wait_for(websocket.receive_json(), timeout=10.0)
        except Exception:
            await websocket.close(code=4401, reason="Authentication required")
            return None
        if not isinstance(first_msg, dict) or first_msg.get("type") != "auth":
            await websocket.close(code=4401, reason="Expected auth message")
            return None
        raw_tok = first_msg.get("token")
        token = raw_tok.strip() if isinstance(raw_tok, str) else None

    if not token:
        await websocket.close(code=4401, reason="Missing token")
        return None

    try:
        payload = decode_access_token(token)
        subject = payload.get("sub")
        if not subject or not ObjectId.is_valid(subject):
            await websocket.close(code=4401, reason="Invalid authentication subject")
            return None
        user_doc = await db[COLLECTIONS["USERS"]].find_one(
            {"_id": ObjectId(subject)}, {"password_hash": 0}
        )
        if not user_doc or user_doc.get("account_status") == AccountStatus.SUSPENDED.value:
            await websocket.close(code=4403, reason="User not active")
            return None
        return user_doc
    except AppException:
        await websocket.close(code=4401, reason="Invalid or expired token")
        return None


@ws_router.websocket("/{allocation_id}")
async def tracking_websocket(websocket: WebSocket, allocation_id: str) -> None:
    await websocket.accept()
    db = mongo_manager.get_database()
    user_doc = await _authenticate_ws_user(websocket, db)
    if user_doc is None:
        return

    try:
        snapshot = await tracking_service.get_tracking_status(db, user_doc, allocation_id)
    except AppException as exc:
        close_code = 4403 if exc.status_code == 403 else 4404
        await websocket.close(code=close_code, reason=exc.message)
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
