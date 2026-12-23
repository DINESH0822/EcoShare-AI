"""Authentication, registration, and profile lookup services."""

import logging
from typing import Any, Dict, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.exceptions import (
    ConflictException,
    ForbiddenException,
    UnauthorizedException,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.db.collections import COLLECTIONS
from app.models.common import (
    AccountStatus,
    UserRole,
    normalize_ngo_verification_status,
    utc_now,
)
from app.models.profiles import (
    build_donor_profile_document,
    build_ngo_profile_document,
    build_volunteer_profile_document,
)
from app.models.user import build_user_document
from app.schemas.auth import AuthTokenResponse, LoginRequest, RegisterRequest, UserPublicResponse

logger = logging.getLogger(__name__)

_PROFILE_COLLECTION_BY_ROLE = {
    UserRole.DONOR.value: COLLECTIONS["DONOR_PROFILES"],
    UserRole.NGO.value: COLLECTIONS["NGO_PROFILES"],
    UserRole.VOLUNTEER.value: COLLECTIONS["VOLUNTEER_PROFILES"],
}


def _serialize_value(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, list):
        return [_serialize_value(item) for item in value]
    if isinstance(value, dict):
        return {k: _serialize_value(v) for k, v in value.items()}
    return value


def serialize_profile(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Convert MongoDB ObjectIds in a profile document to JSON-safe strings."""
    if not doc:
        return None
    serialized: Dict[str, Any] = {}
    for key, value in doc.items():
        if key == "_id":
            serialized["id"] = str(value)
        elif key == "verification_status":
            serialized[key] = normalize_ngo_verification_status(value)
        else:
            serialized[key] = _serialize_value(value)
    return serialized


def to_public_user(
    user_doc: Dict[str, Any],
    profile_doc: Optional[Dict[str, Any]] = None,
) -> UserPublicResponse:
    """Map an internal `users` document to a safe public response without secrets."""
    return UserPublicResponse(
        id=str(user_doc["_id"]),
        full_name=user_doc["full_name"],
        email=user_doc["email"],
        phone=user_doc["phone"],
        profile_image=_serialize_value(user_doc.get("profile_image")),
        role=UserRole(user_doc["role"]),
        account_status=AccountStatus(user_doc["account_status"]),
        is_verified=bool(user_doc.get("is_verified", False)),
        profile=serialize_profile(profile_doc),
        created_at=user_doc["created_at"],
        updated_at=user_doc["updated_at"],
    )


async def load_user_profile(
    db: AsyncIOMotorDatabase, user_doc: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    """Fetch the role-specific profile document linked to a user."""
    collection_name = _PROFILE_COLLECTION_BY_ROLE.get(user_doc.get("role", ""))
    if not collection_name:
        return None
    return await db[collection_name].find_one({"user_id": user_doc["_id"]})


async def _create_role_profile(
    db: AsyncIOMotorDatabase,
    user_id: ObjectId,
    payload: RegisterRequest,
) -> Optional[Dict[str, Any]]:
    """Create the initial role-specific profile document for a newly registered user."""
    if payload.role == UserRole.DONOR:
        doc = build_donor_profile_document(
            user_id=user_id,
            organization_name=payload.organization_name,
            donor_type=payload.donor_type or "INDIVIDUAL",
            address=payload.address or "",
            city=payload.city or "",
        )
        collection = db[COLLECTIONS["DONOR_PROFILES"]]
    elif payload.role == UserRole.NGO:
        doc = build_ngo_profile_document(
            user_id=user_id,
            organization_name=payload.organization_name or "",
            registration_number=payload.registration_number,
            official_email=payload.email.strip().lower(),
            contact_person=payload.full_name.strip(),
            phone_number=payload.phone.strip(),
            address=payload.address or "",
            city=payload.city or "",
        )
        collection = db[COLLECTIONS["NGO_PROFILES"]]
    elif payload.role == UserRole.VOLUNTEER:
        doc = build_volunteer_profile_document(
            user_id=user_id,
            vehicle_type=payload.vehicle_type or "NONE",
            city=payload.city or "",
        )
        collection = db[COLLECTIONS["VOLUNTEER_PROFILES"]]
    else:
        return None

    result = await collection.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def _record_auth_audit(
    db: AsyncIOMotorDatabase,
    *,
    actor_user_id: ObjectId,
    action: str,
    metadata: Dict[str, Any],
) -> None:
    """Append an audit log event without blocking auth flow on non-critical errors."""
    try:
        await db[COLLECTIONS["AUDIT_LOGS"]].insert_one(
            {
                "actor_user_id": actor_user_id,
                "action": action,
                "metadata": metadata,
                "created_at": utc_now(),
            }
        )
    except Exception as exc:
        logger.warning("Failed to record audit event '%s': %s", action, exc)


async def register_user(db: AsyncIOMotorDatabase, payload: RegisterRequest) -> AuthTokenResponse:
    """Register a new DONOR, NGO, or VOLUNTEER user with a separate role profile."""
    if payload.role == UserRole.ADMIN:
        raise ForbiddenException("Self-registration as ADMIN is not permitted.")

    normalized_email = payload.email.strip().lower()
    existing = await db[COLLECTIONS["USERS"]].find_one({"email": normalized_email}, {"_id": 1})
    if existing:
        raise ConflictException("An account with this email address already exists.")

    password_hash = hash_password(payload.password)
    user_doc = build_user_document(
        full_name=payload.full_name,
        email=normalized_email,
        phone=payload.phone,
        password_hash=password_hash,
        role=payload.role,
    )

    try:
        insert_res = await db[COLLECTIONS["USERS"]].insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise ConflictException("An account with this email address already exists.") from exc

    user_doc["_id"] = insert_res.inserted_id

    try:
        profile_doc = await _create_role_profile(db, insert_res.inserted_id, payload)
    except Exception:
        await db[COLLECTIONS["USERS"]].delete_one({"_id": insert_res.inserted_id})
        raise

    await _record_auth_audit(
        db,
        actor_user_id=insert_res.inserted_id,
        action="USER_REGISTERED",
        metadata={"role": user_doc["role"], "account_status": user_doc["account_status"]},
    )

    token, expires_in = create_access_token(
        subject=str(insert_res.inserted_id),
        role=user_doc["role"],
    )
    return AuthTokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=to_public_user(user_doc, profile_doc),
    )


async def login_user(db: AsyncIOMotorDatabase, payload: LoginRequest) -> AuthTokenResponse:
    """Authenticate an existing user with email and password and issue a JWT."""
    normalized_email = payload.email.strip().lower()
    user_doc = await db[COLLECTIONS["USERS"]].find_one({"email": normalized_email})
    if not user_doc or not verify_password(payload.password, user_doc.get("password_hash", "")):
        raise UnauthorizedException("Invalid email or password.")

    if user_doc.get("account_status") == AccountStatus.SUSPENDED.value:
        raise ForbiddenException("Your account is currently suspended. Contact an administrator.")

    if payload.expected_role is not None and user_doc.get("role") != payload.expected_role.value:
        actual_role = str(user_doc.get("role", "UNKNOWN"))
        raise ForbiddenException(
            f"This account is registered as {actual_role}, not {payload.expected_role.value}. "
            f"Please switch to the {actual_role.title()} login panel."
        )

    profile_doc = await load_user_profile(db, user_doc)

    await _record_auth_audit(
        db,
        actor_user_id=user_doc["_id"],
        action="USER_LOGGED_IN",
        metadata={"role": user_doc["role"]},
    )

    token, expires_in = create_access_token(
        subject=str(user_doc["_id"]),
        role=user_doc["role"],
    )
    return AuthTokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=to_public_user(user_doc, profile_doc),
    )
