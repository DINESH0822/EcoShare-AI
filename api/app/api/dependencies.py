"""Authentication and role-based access control (RBAC) FastAPI dependencies."""

import asyncio
from typing import Any, Callable, Dict, Optional, Tuple

from bson import ObjectId
from fastapi import Depends, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.websockets import WebSocketState
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.core.exceptions import AppException, ForbiddenException, UnauthorizedException
from app.core.security import decode_access_token
from app.db.collections import COLLECTIONS
from app.db.mongodb import get_db
from app.models.common import (
    AccountStatus,
    NGOVerificationStatus,
    UserRole,
    normalize_ngo_verification_status,
)

bearer_scheme = HTTPBearer(auto_error=False)
_WS_MAX_CLOSE_REASON_BYTES = 120


def _bound_ws_reason(reason: str) -> str:
    raw = (reason or "Connection closed").encode("utf-8")[:_WS_MAX_CLOSE_REASON_BYTES]
    return raw.decode("utf-8", errors="ignore")


async def safe_ws_close(
    websocket: WebSocket,
    *,
    code: int = 4401,
    reason: str = "Authentication required",
) -> None:
    """Safely emit an RFC 6455 compliant close frame without raising on client disconnect."""
    if websocket.client_state == WebSocketState.DISCONNECTED:
        return
    try:
        await websocket.close(code=code, reason=_bound_ws_reason(reason))
    except Exception:
        pass


async def _is_token_active(
    db: AsyncIOMotorDatabase,
    payload: Dict[str, Any],
    user_doc: Dict[str, Any],
) -> Tuple[bool, str]:
    """Verify JWT version and per-token jti revocation against MongoDB."""
    token_tv = int(payload.get("tv") or 0)
    user_tv = int(user_doc.get("token_version") or 0)
    if token_tv != user_tv:
        return False, "Session expired after security update"

    jti = payload.get("jti")
    if isinstance(jti, str) and jti.strip():
        revoked = await db[COLLECTIONS["REVOKED_TOKENS"]].find_one(
            {"jti": jti.strip()}, {"_id": 1}
        )
        if revoked:
            return False, "Token has been revoked"

    return True, ""


async def _resolve_user_from_token(
    token: str, db: AsyncIOMotorDatabase
) -> Tuple[Optional[Dict[str, Any]], int, str]:
    """Validate Bearer JWT and resolve active user document; returns (user, close_code, reason)."""
    try:
        payload = decode_access_token(token)
    except AppException as exc:
        return None, 4401, exc.message

    subject = payload.get("sub")
    if not subject or not ObjectId.is_valid(subject):
        return None, 4401, "Invalid authentication subject"

    user_doc = await db[COLLECTIONS["USERS"]].find_one(
        {"_id": ObjectId(subject)},
        {"password_hash": 0},
    )
    if not user_doc:
        return None, 4401, "User not found"
    if payload.get("role") != user_doc.get("role"):
        return None, 4401, "Token role mismatch"

    active_ok, active_reason = await _is_token_active(db, payload, user_doc)
    if not active_ok:
        return None, 4401, active_reason

    if user_doc.get("account_status") == AccountStatus.SUSPENDED.value:
        return None, 4403, "Account suspended"

    return user_doc, 1000, ""


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Validate Bearer JWT and return the active user document (without password_hash)."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedException("Missing or invalid Authorization header.")

    payload = decode_access_token(credentials.credentials)
    subject = payload.get("sub")
    if not subject or not ObjectId.is_valid(subject):
        raise UnauthorizedException("Invalid authentication subject.")

    user_doc = await db[COLLECTIONS["USERS"]].find_one(
        {"_id": ObjectId(subject)},
        {"password_hash": 0},
    )
    if not user_doc:
        raise UnauthorizedException("Authenticated user no longer exists.")

    if payload.get("role") != user_doc.get("role"):
        raise UnauthorizedException("Token role is no longer valid.")

    active_ok, active_reason = await _is_token_active(db, payload, user_doc)
    if not active_ok:
        raise UnauthorizedException(f"{active_reason}. Please sign in again.")

    if user_doc.get("account_status") == AccountStatus.SUSPENDED.value:
        raise ForbiddenException("Account is suspended.")

    return user_doc


def require_roles(*allowed_roles: UserRole) -> Callable[..., Any]:
    """Dependency factory enforcing that the authenticated user has one of `allowed_roles`."""
    allowed_values = {role.value for role in allowed_roles}

    async def _role_guard(
        current_user: Dict[str, Any] = Depends(get_current_user),
    ) -> Dict[str, Any]:
        if current_user.get("role") not in allowed_values:
            raise ForbiddenException("You do not have permission to access this resource.")
        return current_user

    return _role_guard


async def require_approved_ngo(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    """Ensure the authenticated NGO is both ACTIVE and APPROVED by an admin."""
    if current_user.get("account_status") != AccountStatus.ACTIVE.value:
        raise ForbiddenException("NGO account is not active.")
    ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one(
        {"user_id": current_user["_id"]}
    )
    if not ngo_profile:
        raise ForbiddenException("NGO profile not found.")
    status_val = normalize_ngo_verification_status(ngo_profile.get("verification_status"))
    if status_val != NGOVerificationStatus.APPROVED.value:
        raise ForbiddenException(
            f"NGO verification status is '{status_val}'. Admin approval is required for platform operations."
        )
    return current_user


async def validate_ws_handshake(
    websocket: WebSocket, db: AsyncIOMotorDatabase
) -> Tuple[bool, Optional[Dict[str, Any]]]:
    """Validate Origin and optional Authorization header BEFORE calling websocket.accept()."""
    origin = websocket.headers.get("origin")
    if origin:
        settings = get_settings()
        allowed_origins = {o.rstrip("/").lower() for o in settings.cors_origins}
        if origin.strip().rstrip("/").lower() not in allowed_origins:
            await safe_ws_close(websocket, code=1008, reason="Origin not allowed")
            return False, None

    auth_header = websocket.headers.get("authorization")
    if auth_header is not None:
        if not auth_header.lower().startswith("bearer "):
            await safe_ws_close(websocket, code=1008, reason="Invalid Authorization header")
            return False, None
        token = auth_header.split(" ", 1)[1].strip()
        if not token:
            await safe_ws_close(websocket, code=1008, reason="Missing bearer token")
            return False, None
        user_doc, _code, reason = await _resolve_user_from_token(token, db)
        if not user_doc:
            await safe_ws_close(websocket, code=1008, reason=reason)
            return False, None
        return True, user_doc

    return True, None


async def authenticate_ws_user(
    websocket: WebSocket,
    db: AsyncIOMotorDatabase,
    preauthenticated_user: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any] | None:
    """Authenticate WebSocket via pre-validated handshake user or first-message auth frame."""
    if preauthenticated_user is not None:
        return preauthenticated_user

    try:
        first_msg = await asyncio.wait_for(websocket.receive_json(), timeout=10.0)
    except (WebSocketDisconnect, asyncio.TimeoutError):
        await safe_ws_close(websocket, code=4401, reason="Authentication required")
        return None
    except Exception:
        await safe_ws_close(websocket, code=4401, reason="Invalid authentication frame")
        return None

    if not isinstance(first_msg, dict) or first_msg.get("type") != "auth":
        await safe_ws_close(websocket, code=4401, reason="Expected auth message")
        return None

    raw_tok = first_msg.get("token")
    token = raw_tok.strip() if isinstance(raw_tok, str) else ""
    if not token:
        await safe_ws_close(websocket, code=4401, reason="Missing token")
        return None

    user_doc, close_code, reason = await _resolve_user_from_token(token, db)
    if not user_doc:
        await safe_ws_close(websocket, code=close_code, reason=reason)
        return None

    return user_doc
