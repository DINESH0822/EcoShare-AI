"""Authentication and role-based access control (RBAC) FastAPI dependencies."""

from typing import Any, Callable, Dict

from bson import ObjectId
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.exceptions import ForbiddenException, UnauthorizedException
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
