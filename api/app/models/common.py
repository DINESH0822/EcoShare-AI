"""Shared enumerations and ObjectId/timestamp helpers for MongoDB documents."""

from datetime import datetime, timezone
from enum import Enum
from typing import Annotated, Any

from bson import ObjectId
from pydantic import BeforeValidator


def validate_object_id(value: Any) -> ObjectId:
    """Validate and coerce an ObjectId or 24-char hex string into bson.ObjectId."""
    if isinstance(value, ObjectId):
        return value
    if isinstance(value, str) and ObjectId.is_valid(value):
        return ObjectId(value)
    raise ValueError("Invalid MongoDB ObjectId")


PyObjectId = Annotated[ObjectId, BeforeValidator(validate_object_id)]


def utc_now() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


class UserRole(str, Enum):
    DONOR = "DONOR"
    NGO = "NGO"
    VOLUNTEER = "VOLUNTEER"
    ADMIN = "ADMIN"


# Public self-registration strictly excludes ADMIN.
PUBLIC_REGISTER_ROLES = (UserRole.DONOR, UserRole.NGO, UserRole.VOLUNTEER)


class AccountStatus(str, Enum):
    ACTIVE = "ACTIVE"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    SUSPENDED = "SUSPENDED"


class NGOVerificationStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    SUSPENDED = "SUSPENDED"


def normalize_ngo_verification_status(value: str | None) -> str:
    """Normalize legacy Phase 1 PENDING_REVIEW values to Phase 2 PENDING."""
    if not value or value == "PENDING_REVIEW":
        return NGOVerificationStatus.PENDING.value
    return value


class DonorType(str, Enum):
    INDIVIDUAL = "INDIVIDUAL"
    RESTAURANT = "RESTAURANT"
    HOTEL = "HOTEL"
    CATERING_SERVICE = "CATERING_SERVICE"
    ORGANIZATION = "ORGANIZATION"
    OTHER = "OTHER"


class VolunteerAvailability(str, Enum):
    AVAILABLE = "AVAILABLE"
    BUSY = "BUSY"
    UNAVAILABLE = "UNAVAILABLE"


class TransportationType(str, Enum):
    NONE = "NONE"
    BICYCLE = "BICYCLE"
    TWO_WHEELER = "TWO_WHEELER"
    CAR = "CAR"
    VAN = "VAN"
    OTHER = "OTHER"
