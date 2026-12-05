"""NGO dashboard, profile, verification status, and document upload routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, File, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import require_approved_ngo, require_roles
from app.controllers import stakeholder_controller
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.schemas.phase2 import (
    NGODashboardResponse,
    NGOProfileUpdateRequest,
    NGOVerificationStatusResponse,
)
from app.schemas.redistribution import (
    NGODistributionCreatePayload,
    NGOReceiptConfirmPayload,
)
from app.services import delivery_service

router = APIRouter(prefix="/ngos", tags=["NGOs"])


@router.get("/dashboard", response_model=NGODashboardResponse, status_code=status.HTTP_200_OK)
async def get_ngo_dashboard(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NGODashboardResponse:
    return await stakeholder_controller.ngo_dashboard_controller(db, current_user)


@router.get("/profile", status_code=status.HTTP_200_OK)
async def get_ngo_profile(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.get_ngo_profile_controller(db, current_user)


@router.put("/profile", status_code=status.HTTP_200_OK)
async def update_ngo_profile(
    payload: NGOProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.update_ngo_profile_controller(db, current_user, payload)


@router.get(
    "/verification-status",
    response_model=NGOVerificationStatusResponse,
    status_code=status.HTTP_200_OK,
)
async def get_ngo_verification_status(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> NGOVerificationStatusResponse:
    return await stakeholder_controller.ngo_verification_status_controller(db, current_user)


@router.post("/documents", status_code=status.HTTP_201_CREATED)
async def upload_ngo_document(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.upload_ngo_document_controller(db, current_user, file)


@router.delete("/documents/{doc_id}", status_code=status.HTTP_200_OK)
async def delete_ngo_document(
    doc_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.delete_ngo_document_controller(db, current_user, doc_id)


@router.post("/logo", status_code=status.HTTP_200_OK)
async def upload_ngo_logo(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.NGO)),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await stakeholder_controller.upload_ngo_logo_controller(db, current_user, file)


@router.get("/operational-access", status_code=status.HTTP_200_OK)
async def check_approved_ngo_operational_access(
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
) -> Dict[str, Any]:
    """Verification-gated endpoint proving only APPROVED, ACTIVE NGOs can participate."""
    return {
        "eligible_for_operations": True,
        "user_id": str(current_user["_id"]),
        "account_status": current_user["account_status"],
    }


@router.get("/deliveries", status_code=status.HTTP_200_OK)
async def list_ngo_deliveries(
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    return await delivery_service.list_ngo_deliveries(db, current_user)


@router.post("/deliveries/{allocation_id}/confirm-receipt", status_code=status.HTTP_200_OK)
async def confirm_ngo_receipt(
    allocation_id: str,
    payload: NGOReceiptConfirmPayload,
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await delivery_service.confirm_ngo_receipt(db, current_user, allocation_id, payload)


@router.post("/deliveries/{allocation_id}/distribute", status_code=status.HTTP_201_CREATED)
async def record_ngo_distribution(
    allocation_id: str,
    payload: NGODistributionCreatePayload,
    current_user: Dict[str, Any] = Depends(require_approved_ngo),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await delivery_service.record_ngo_distribution(db, current_user, allocation_id, payload)
