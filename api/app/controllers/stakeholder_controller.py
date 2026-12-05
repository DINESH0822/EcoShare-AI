"""Controllers for user settings, donor, NGO, volunteer, and notification routes."""

from typing import Any, Dict

from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.schemas.auth import UserPublicResponse
from app.schemas.phase2 import (
    DonorDashboardResponse,
    DonorProfileUpdateRequest,
    NGODashboardResponse,
    NGOProfileUpdateRequest,
    NGOVerificationStatusResponse,
    NotificationItem,
    NotificationListResponse,
    PasswordChangeRequest,
    UserUpdateRequest,
    VolunteerDashboardResponse,
    VolunteerProfileUpdateRequest,
)
from app.services import stakeholder_service
from app.services.auth_service import load_user_profile, to_public_user


async def get_me_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> UserPublicResponse:
    profile = await load_user_profile(db, current_user)
    return to_public_user(current_user, profile)


async def update_me_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], payload: UserUpdateRequest
) -> UserPublicResponse:
    return await stakeholder_service.update_current_user(db, current_user, payload)


async def change_password_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], payload: PasswordChangeRequest
) -> Dict[str, str]:
    return await stakeholder_service.change_user_password(db, current_user, payload)


async def upload_profile_image_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], upload: UploadFile
) -> UserPublicResponse:
    return await stakeholder_service.upload_user_profile_image(db, current_user, upload)


async def donor_dashboard_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> DonorDashboardResponse:
    return await stakeholder_service.get_donor_dashboard(db, current_user)


async def get_donor_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    return await stakeholder_service.get_donor_profile_response(db, current_user)


async def update_donor_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], payload: DonorProfileUpdateRequest
) -> Dict[str, Any]:
    return await stakeholder_service.update_donor_profile(db, current_user, payload)


async def ngo_dashboard_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> NGODashboardResponse:
    return await stakeholder_service.get_ngo_dashboard(db, current_user)


async def get_ngo_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    return await stakeholder_service.get_ngo_profile_response(db, current_user)


async def update_ngo_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], payload: NGOProfileUpdateRequest
) -> Dict[str, Any]:
    return await stakeholder_service.update_ngo_profile(db, current_user, payload)


async def ngo_verification_status_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> NGOVerificationStatusResponse:
    return await stakeholder_service.get_ngo_verification_status(db, current_user)


async def upload_ngo_document_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], upload: UploadFile
) -> Dict[str, Any]:
    return await stakeholder_service.upload_ngo_document(db, current_user, upload)


async def delete_ngo_document_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], doc_id: str
) -> Dict[str, Any]:
    return await stakeholder_service.delete_ngo_document(db, current_user, doc_id)


async def upload_ngo_logo_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], upload: UploadFile
) -> Dict[str, Any]:
    return await stakeholder_service.upload_ngo_logo(db, current_user, upload)


async def volunteer_dashboard_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> VolunteerDashboardResponse:
    return await stakeholder_service.get_volunteer_dashboard(db, current_user)


async def get_volunteer_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> Dict[str, Any]:
    return await stakeholder_service.get_volunteer_profile_response(db, current_user)


async def update_volunteer_profile_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], payload: VolunteerProfileUpdateRequest
) -> Dict[str, Any]:
    return await stakeholder_service.update_volunteer_profile(db, current_user, payload)


async def list_notifications_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any]
) -> NotificationListResponse:
    return await stakeholder_service.list_user_notifications(db, current_user)


async def mark_notification_read_controller(
    db: AsyncIOMotorDatabase, current_user: Dict[str, Any], notification_id: str
) -> NotificationItem:
    return await stakeholder_service.mark_notification_read(db, current_user, notification_id)
