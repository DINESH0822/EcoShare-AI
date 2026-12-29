"""Authentication and role verification routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from fastapi.security import HTTPAuthorizationCredentials
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import bearer_scheme, get_current_user, require_roles
from app.controllers.auth_controller import (
    current_user_controller,
    login_controller,
    logout_controller,
    register_controller,
)
from app.core.rate_limiter import enforce_auth_rate_limit
from app.db.collections import COLLECTION_REGISTRY
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    UserPublicResponse,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_auth_rate_limit)],
    summary="Register a Donor, NGO, or Volunteer account",
)
async def register(
    payload: RegisterRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AuthTokenResponse:
    return await register_controller(db, payload)


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(enforce_auth_rate_limit)],
    summary="Authenticate user and issue JWT access token",
)
async def login(
    payload: LoginRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AuthTokenResponse:
    return await login_controller(db, payload)


@router.get(
    "/me",
    response_model=UserPublicResponse,
    status_code=status.HTTP_200_OK,
    summary="Get the currently authenticated user profile",
)
async def get_me(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserPublicResponse:
    return await current_user_controller(db, current_user)


@router.post(
    "/logout",
    response_model=LogoutResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke the active JWT session server-side",
)
async def logout(
    current_user: Dict[str, Any] = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> LogoutResponse:
    raw_token = credentials.credentials if credentials else None
    return await logout_controller(db, current_user, raw_token)


@router.get(
    "/rbac/admin-check",
    status_code=status.HTTP_200_OK,
    summary="Admin-only RBAC verification probe",
)
async def admin_rbac_check(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Protected endpoint verifying ADMIN role enforcement and database schema registry."""
    return {
        "authorized": True,
        "role": current_user["role"],
        "collections_registered": len(COLLECTION_REGISTRY),
    }


@router.get(
    "/rbac/ngo-check",
    status_code=status.HTTP_200_OK,
    summary="NGO-only RBAC verification probe",
)
async def ngo_rbac_check(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
) -> Dict[str, Any]:
    """Protected endpoint verifying NGO role enforcement."""
    return {
        "authorized": True,
        "role": current_user["role"],
        "account_status": current_user["account_status"],
    }
