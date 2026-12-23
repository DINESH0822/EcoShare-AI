"""In-memory delivery-scoped WebSocket connection manager (Phase 2).

Scaling note:
This manager stores active WebSocket connections in process memory, which works
for single-instance deployments (e.g. a single Render web worker). To scale
horizontally across multiple workers/instances, replace `_rooms` broadcast
dispatch with a Redis Pub/Sub channel per `allocation_id`.
"""

import asyncio
import logging
from collections import defaultdict
from typing import Any, Dict, Set

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder

logger = logging.getLogger(__name__)


class TrackingWebSocketManager:
    """Manages authenticated WebSocket viewers scoped by `allocation_id`."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, allocation_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            self._rooms[allocation_id].add(websocket)

    async def disconnect(self, allocation_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            room = self._rooms.get(allocation_id)
            if room and websocket in room:
                room.discard(websocket)
                if not room:
                    self._rooms.pop(allocation_id, None)

    async def broadcast(self, allocation_id: str, payload: Dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._rooms.get(allocation_id, ()))

        if not targets:
            return

        safe_payload = jsonable_encoder(payload)
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(safe_payload)
            except Exception as exc:
                logger.debug("WebSocket send failed for %s: %s", allocation_id, exc)
                stale.append(ws)

        if stale:
            async with self._lock:
                room = self._rooms.get(allocation_id)
                if room:
                    for ws in stale:
                        room.discard(ws)
                    if not room:
                        self._rooms.pop(allocation_id, None)

    def active_viewer_count(self, allocation_id: str) -> int:
        return len(self._rooms.get(allocation_id, ()))


ws_manager = TrackingWebSocketManager()
