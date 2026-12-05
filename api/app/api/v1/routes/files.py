"""Safe local file retrieval endpoint for uploaded avatars, logos, and NGO documents."""

from fastapi import APIRouter
from fastapi.responses import FileResponse

from app.services.storage_service import storage_service

router = APIRouter(prefix="/files", tags=["Files"])


@router.get("/{folder}/{filename}")
async def serve_uploaded_file(folder: str, filename: str) -> FileResponse:
    """Serve validated files stored via StorageService with path-traversal protection."""
    file_path = storage_service.resolve_local_file(folder, filename)
    return FileResponse(path=str(file_path))
