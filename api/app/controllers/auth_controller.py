"""Authentication endpoint controller."""

from typing import Any, Dict

from motor.motor_asyncio import AsyncIOMotorDatabase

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


async def logout_controller() -> LogoutResponse:
    """Stateless JWT logout confirmation.

    Phase 1 uses short-lived signed JWT bearer tokens without server-side token storage;
    the frontend clears the token from client state on logout. A token revocation
    blocklist can be layered in later phases without breaking this endpoint contract.
    """
    return LogoutResponse(
        message="Logged out successfully. Discard the access token on the client.",
        strategy="stateless_jwt_client_discard",
    )
