"""Authentication endpoint controller."""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.security import decode_access_token
from app.db.collections import COLLECTIONS
from app.models.common import utc_now
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    UserPublicResponse,
)
from app.services.auth_service import (
    load_user_profile,
    login_user,
    register_user,
    to_public_user,
)


async def register_controller(
    db: AsyncIOMotorDatabase,
    payload: RegisterRequest,
) -> AuthTokenResponse:
    return await register_user(db, payload)


async def login_controller(
    db: AsyncIOMotorDatabase,
    payload: LoginRequest,
) -> AuthTokenResponse:
    return await login_user(db, payload)


async def current_user_controller(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
) -> UserPublicResponse:
    profile_doc = await load_user_profile(db, current_user)
    return to_public_user(current_user, profile_doc)


async def logout_controller(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    raw_token: Optional[str],
) -> LogoutResponse:
    """Revoke the active bearer JWT identifier (jti) server-side until its natural expiry."""
    if raw_token:
        payload = decode_access_token(raw_token)
        jti = payload.get("jti")
        exp = payload.get("exp")
        if isinstance(jti, str) and jti.strip():
            expires_at = (
                datetime.fromtimestamp(int(exp), tz=timezone.utc)
                if exp is not None
                else utc_now() + timedelta(hours=2)
            )
            await db[COLLECTIONS["REVOKED_TOKENS"]].update_one(
                {"jti": jti.strip()},
                {
                    "$setOnInsert": {
                        "jti": jti.strip(),
                        "user_id": current_user["_id"],
                        "revoked_at": utc_now(),
                        "expires_at": expires_at,
                    }
                },
                upsert=True,
            )

    return LogoutResponse(
        message="Logged out successfully and access token revoked.",
        strategy="server_jwt_revocation",
    )
