"""Validated file upload storage service (magic-byte verified, GridFS & local fallback)."""

import asyncio
import logging
import mimetypes
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional, Tuple

from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorGridFSBucket

from app.core.config import get_settings
from app.core.exceptions import BadRequestException, NotFoundException
from app.db.mongodb import mongo_manager
from app.models.common import utc_now

logger = logging.getLogger(__name__)

# Magic-byte signatures mapped to canonical MIME type and safe extension
_IMAGE_SIGNATURES = {
    "jpeg": ("image/jpeg", ".jpg"),
    "png": ("image/png", ".png"),
    "webp": ("image/webp", ".webp"),
}

_DOCUMENT_SIGNATURES = {
    "pdf": ("application/pdf", ".pdf"),
    **_IMAGE_SIGNATURES,
}


def _sniff_magic_bytes(header: bytes) -> Optional[str]:
    """Identify file format strictly by leading magic bytes, ignoring client filename/MIME."""
    if header.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    if header.startswith(b"%PDF-"):
        return "pdf"
    return None


@dataclass(frozen=True)
class StoredFileMetadata:
    file_id: str
    storage_backend: str
    storage_key: str
    url: str
    content_type: str
    size_bytes: int
    original_name: str


class StorageService:
    """Stores validated uploads outside document records using durable GridFS or local disk."""

    def __init__(self) -> None:
        settings = get_settings()
        self.backend = settings.STORAGE_BACKEND.lower()
        self.bucket_name = "uploads"
        base_dir = Path(settings.STORAGE_LOCAL_DIR)
        if not base_dir.is_absolute():
            base_dir = Path(__file__).resolve().parent.parent.parent / base_dir
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _effective_backend(self) -> str:
        settings = get_settings()
        configured = settings.STORAGE_BACKEND.strip().lower()
        env = settings.APP_ENV.strip().lower()
        if configured == "local_only":
            return "local"
        if configured == "gridfs" or (env in {"production", "staging"} and configured == "local"):
            return "gridfs" if mongo_manager.db is not None else "local"
        return "local"

    def _get_gridfs_bucket(self) -> Optional[AsyncIOMotorGridFSBucket]:
        if mongo_manager.db is None:
            return None
        return AsyncIOMotorGridFSBucket(mongo_manager.db, bucket_name=self.bucket_name)

    async def save_image(self, upload: UploadFile, folder: str = "avatars") -> Dict[str, object]:
        """Validate and store a profile/logo image (JPEG, PNG, WebP up to configured limit)."""
        settings = get_settings()
        return await self._save_validated(
            upload=upload,
            folder=folder,
            allowed_formats=_IMAGE_SIGNATURES,
            max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
            allowed_label="JPEG, PNG, or WebP images",
        )

    async def save_document(
        self, upload: UploadFile, folder: str = "ngo_documents"
    ) -> Dict[str, object]:
        """Validate and store an NGO supporting document (PDF, JPEG, PNG, WebP)."""
        settings = get_settings()
        return await self._save_validated(
            upload=upload,
            folder=folder,
            allowed_formats=_DOCUMENT_SIGNATURES,
            max_bytes=settings.MAX_DOCUMENT_UPLOAD_BYTES,
            allowed_label="PDF, JPEG, PNG, or WebP documents",
        )

    async def _save_validated(
        self,
        *,
        upload: UploadFile,
        folder: str,
        allowed_formats: Dict[str, tuple[str, str]],
        max_bytes: int,
        allowed_label: str,
    ) -> Dict[str, object]:
        content = await upload.read(max_bytes + 1)
        if not content:
            raise BadRequestException("Uploaded file is empty.")
        if len(content) > max_bytes:
            max_mb = max_bytes / (1024 * 1024)
            raise BadRequestException(f"File size exceeds the {max_mb:.1f} MB limit.")

        detected_fmt = _sniff_magic_bytes(content[:32])
        if detected_fmt is None or detected_fmt not in allowed_formats:
            raise BadRequestException(
                f"Unsupported or invalid file contents. Only {allowed_label} are accepted."
            )

        content_type, safe_ext = allowed_formats[detected_fmt]
        safe_folder = "".join(ch for ch in folder if ch.isalnum() or ch in ("_", "-")) or "misc"
        file_id = uuid.uuid4().hex
        file_name = f"{file_id}{safe_ext}"
        storage_key = f"{safe_folder}/{file_name}"
        safe_original = Path(upload.filename or f"upload{safe_ext}").name[:120]

        active_backend = self._effective_backend()
        if active_backend == "gridfs":
            bucket = self._get_gridfs_bucket()
            if bucket is not None:
                await bucket.upload_from_stream(
                    storage_key,
                    content,
                    metadata={
                        "file_id": file_id,
                        "folder": safe_folder,
                        "content_type": content_type,
                        "size_bytes": len(content),
                        "original_name": safe_original,
                    },
                )
            else:
                active_backend = "local"

        if active_backend == "local":
            target_dir = (self.base_dir / safe_folder).resolve()
            if not str(target_dir).startswith(str(self.base_dir)):
                raise BadRequestException("Invalid storage path.")
            target_dir.mkdir(parents=True, exist_ok=True)
            target_path = target_dir / file_name
            target_path.write_bytes(content)

        settings = get_settings()
        return {
            "id": file_id,
            "storage_backend": active_backend,
            "storage_key": storage_key,
            "url": f"{settings.API_V1_PREFIX}/files/{safe_folder}/{file_name}",
            "content_type": content_type,
            "size_bytes": len(content),
            "original_name": safe_original,
            "uploaded_at": utc_now(),
        }

    def _validate_ref(self, folder: str, filename: str) -> Tuple[str, str, str]:
        safe_folder = "".join(ch for ch in folder if ch.isalnum() or ch in ("_", "-"))
        safe_name = Path(filename).name
        if not safe_folder or safe_name != filename or ".." in safe_name:
            raise BadRequestException("Invalid file reference.")
        return safe_folder, safe_name, f"{safe_folder}/{safe_name}"

    def resolve_local_file(self, folder: str, filename: str) -> Path:
        """Resolve a stored local file path safely without path traversal."""
        safe_folder, safe_name, _storage_key = self._validate_ref(folder, filename)
        candidate = (self.base_dir / safe_folder / safe_name).resolve()
        if not str(candidate).startswith(str(self.base_dir)):
            raise BadRequestException("Invalid file reference.")
        if not candidate.is_file():
            raise NotFoundException("Requested file does not exist.")
        return candidate

    async def resolve_file_bytes(self, folder: str, filename: str) -> Tuple[bytes, str, str]:
        """Resolve uploaded file bytes from durable GridFS or local disk fallback."""
        safe_folder, safe_name, storage_key = self._validate_ref(folder, filename)
        bucket = self._get_gridfs_bucket()
        if bucket is not None:
            grid_out = await bucket.find({"filename": storage_key}).sort("uploadDate", -1).limit(1).to_list(1)
            if grid_out:
                doc = grid_out[0]
                file_oid = doc["_id"] if isinstance(doc, dict) else doc._id
                meta = (doc.get("metadata") if isinstance(doc, dict) else doc.metadata) or {}
                stream = await bucket.open_download_stream(file_oid)
                data = await stream.read()
                media_type = str(
                    meta.get("content_type")
                    or mimetypes.guess_type(safe_name)[0]
                    or "application/octet-stream"
                )
                return data, media_type, safe_name

        local_path = self.resolve_local_file(safe_folder, safe_name)
        media_type = mimetypes.guess_type(local_path.name)[0] or "application/octet-stream"
        return local_path.read_bytes(), media_type, safe_name

    async def delete_by_key_async(self, storage_key: Optional[str]) -> None:
        """Best-effort deletion across both GridFS and local disk storage."""
        if not storage_key:
            return
        try:
            candidate = (self.base_dir / storage_key).resolve()
            if str(candidate).startswith(str(self.base_dir)) and candidate.is_file():
                candidate.unlink()
        except Exception as exc:
            logger.warning("Could not delete local file '%s': %s", storage_key, exc)

        bucket = self._get_gridfs_bucket()
        if bucket is not None:
            try:
                files = await bucket.find({"filename": storage_key}).to_list(20)
                for f in files:
                    file_oid = f["_id"] if isinstance(f, dict) else f._id
                    await bucket.delete(file_oid)
            except Exception as exc:
                logger.warning("Could not delete GridFS file '%s': %s", storage_key, exc)

    def delete_by_key(self, storage_key: Optional[str]) -> None:
        """Best-effort deletion compatible with both synchronous and async callers."""
        if not storage_key:
            return
        try:
            candidate = (self.base_dir / storage_key).resolve()
            if str(candidate).startswith(str(self.base_dir)) and candidate.is_file():
                candidate.unlink()
        except Exception as exc:
            logger.warning("Could not delete old file '%s': %s", storage_key, exc)

        try:
            loop = asyncio.get_running_loop()
            if self._get_gridfs_bucket() is not None:
                loop.create_task(self.delete_by_key_async(storage_key))
        except RuntimeError:
            pass


storage_service = StorageService()
