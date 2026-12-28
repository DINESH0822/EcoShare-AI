"""In-memory WebSocket connection managers for live tracking and user notifications.

Scaling note:
Connections are stored in process memory, suitable for single-worker deployments
(e.g. a single Render web worker). Multi-worker deployments should swap room
dispatch for Redis Pub/Sub.
"""

import asyncio
import logging
from collections import defaultdict
from typing import Any, Dict, Set

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder

logger = logging.getLogger(__name__)


class RoomWebSocketManager:
    """Manages authenticated WebSocket subscribers grouped by room key."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, room_key: str, websocket: WebSocket) -> None:
        async with self._lock:
            self._rooms[room_key].add(websocket)

    async def disconnect(self, room_key: str, websocket: WebSocket) -> None:
        async with self._lock:
            room = self._rooms.get(room_key)
            if room and websocket in room:
                room.discard(websocket)
                if not room:
                    self._rooms.pop(room_key, None)

    async def broadcast(self, room_key: str, payload: Dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._rooms.get(room_key, ()))

        if not targets:
            return

        safe_payload = jsonable_encoder(payload)
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(safe_payload)
            except Exception as exc:
                logger.debug("WebSocket send failed for %s: %s", room_key, exc)
                stale.append(ws)

        if stale:
            async with self._lock:
                room = self._rooms.get(room_key)
                if room:
                    for ws in stale:
                        room.discard(ws)
                    if not room:
                        self._rooms.pop(room_key, None)

    def active_viewer_count(self, room_key: str) -> int:
        return len(self._rooms.get(room_key, ()))


TrackingWebSocketManager = RoomWebSocketManager

ws_manager = RoomWebSocketManager()
notification_ws_manager = RoomWebSocketManager()
