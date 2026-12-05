"""Validated file upload storage service (magic-byte verified, non-DB storage)."""

import logging
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.exceptions import BadRequestException, NotFoundException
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
    """Stores validated uploads outside MongoDB and persists only file references."""

    def __init__(self) -> None:
        settings = get_settings()
        self.backend = settings.STORAGE_BACKEND.lower()
        base_dir = Path(settings.STORAGE_LOCAL_DIR)
        if not base_dir.is_absolute():
            base_dir = Path(__file__).resolve().parent.parent.parent / base_dir
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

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

        target_dir = (self.base_dir / safe_folder).resolve()
        if not str(target_dir).startswith(str(self.base_dir)):
            raise BadRequestException("Invalid storage path.")
        target_dir.mkdir(parents=True, exist_ok=True)
        target_path = target_dir / file_name
        target_path.write_bytes(content)

        safe_original = Path(upload.filename or f"upload{safe_ext}").name[:120]
        settings = get_settings()
        return {
            "id": file_id,
            "storage_backend": self.backend,
            "storage_key": storage_key,
            "url": f"{settings.API_V1_PREFIX}/files/{safe_folder}/{file_name}",
            "content_type": content_type,
            "size_bytes": len(content),
            "original_name": safe_original,
            "uploaded_at": utc_now(),
        }

    def resolve_local_file(self, folder: str, filename: str) -> Path:
        """Resolve a stored file path safely without path traversal."""
        safe_folder = "".join(ch for ch in folder if ch.isalnum() or ch in ("_", "-"))
        safe_name = Path(filename).name
        if not safe_folder or safe_name != filename:
            raise BadRequestException("Invalid file reference.")
        candidate = (self.base_dir / safe_folder / safe_name).resolve()
        if not str(candidate).startswith(str(self.base_dir)):
            raise BadRequestException("Invalid file reference.")
        if not candidate.is_file():
            raise NotFoundException("Requested file does not exist.")
        return candidate

    def delete_by_key(self, storage_key: Optional[str]) -> None:
        """Best-effort deletion of a replaced or removed local file."""
        if not storage_key:
            return
        try:
            candidate = (self.base_dir / storage_key).resolve()
            if str(candidate).startswith(str(self.base_dir)) and candidate.is_file():
                candidate.unlink()
        except Exception as exc:
            logger.warning("Could not delete old file '%s': %s", storage_key, exc)


storage_service = StorageService()
