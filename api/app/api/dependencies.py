"""Authentication and role-based access control (RBAC) FastAPI dependencies."""

import asyncio
from typing import Any, Callable, Dict

from bson import ObjectId
from fastapi import Depends, WebSocket
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorDatabase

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


async def authenticate_ws_user(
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
