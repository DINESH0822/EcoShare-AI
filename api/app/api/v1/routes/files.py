"""File retrieval endpoint enforcing owner/Admin RBAC on private NGO documents."""

from fastapi import APIRouter, Depends, Response
from fastapi.security import HTTPAuthorizationCredentials
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import bearer_scheme, get_current_user
from app.core.exceptions import ForbiddenException
from app.db.collections import COLLECTIONS
from app.db.mongodb import get_db
from app.models.common import UserRole
from app.services.storage_service import storage_service

router = APIRouter(prefix="/files", tags=["Files"])

_PRIVATE_FOLDERS = {"ngo_documents"}


@router.get("/{folder}/{filename}")
async def serve_uploaded_file(
    folder: str,
    filename: str,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Response:
    """Serve validated files; enforce authenticated owner/Admin access for `ngo_documents`."""
    is_private = folder in _PRIVATE_FOLDERS
    if is_private:
        current_user = await get_current_user(credentials=credentials, db=db)
        role = current_user.get("role")
        if role == UserRole.ADMIN.value:
            pass
        elif role == UserRole.NGO.value:
            owns_doc = await db[COLLECTIONS["NGO_PROFILES"]].find_one(
                {
                    "user_id": current_user["_id"],
                    "supporting_documents.storage_key": f"{folder}/{filename}",
                },
                {"_id": 1},
            )
            if not owns_doc:
                raise ForbiddenException("You do not have permission to access this NGO document.")
        else:
            raise ForbiddenException("You do not have permission to access NGO documents.")

    file_bytes, media_type, safe_name = await storage_service.resolve_file_bytes(folder, filename)
    headers = {
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f'inline; filename="{safe_name}"',
        "Cache-Control": "private, no-store" if is_private else "public, max-age=3600",
    }
    return Response(content=file_bytes, media_type=media_type, headers=headers)
