"""User account, settings, and profile image routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, File, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db
from app.schemas.auth import UserPublicResponse
from app.schemas.phase2 import PasswordChangeRequest, UserUpdateRequest

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserPublicResponse, status_code=status.HTTP_200_OK)
async def get_my_account(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserPublicResponse:
    return await stakeholder_controller.get_me_controller(db, current_user)


@router.patch("/me", response_model=UserPublicResponse, status_code=status.HTTP_200_OK)
async def update_my_account(
    payload: UserUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserPublicResponse:
    return await stakeholder_controller.update_me_controller(db, current_user, payload)


@router.patch("/me/password", status_code=status.HTTP_200_OK)
async def change_my_password(
    payload: PasswordChangeRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, str]:
    return await stakeholder_controller.change_password_controller(db, current_user, payload)


@router.post("/me/profile-image", response_model=UserPublicResponse, status_code=status.HTTP_200_OK)
async def upload_profile_image(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> UserPublicResponse:
    return await stakeholder_controller.upload_profile_image_controller(db, current_user, file)
