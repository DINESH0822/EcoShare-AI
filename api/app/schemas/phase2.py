"""Pydantic schemas for Phase 2 stakeholder profiles, dashboards, uploads, and admin APIs."""

import re
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.common import (
    AccountStatus,
    DonorType,
    NGOVerificationStatus,
    TransportationType,
    UserRole,
    VolunteerAvailability,
)


def _validate_phone_str(value: str) -> str:
    cleaned = value.strip()
    if not re.fullmatch(r"[+\d][\d\s\-()]{6,19}", cleaned):
        raise ValueError("Please enter a valid phone number.")
    return cleaned


def _validate_pin_code(value: str) -> str:
    cleaned = value.strip()
    if cleaned and not re.fullmatch(r"[A-Za-z0-9\-\s]{3,12}", cleaned):
        raise ValueError("Please enter a valid PIN / postal code.")
    return cleaned


def _validate_password_strength(value: str) -> str:
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must contain at least one letter and one number.")
    return value


class UserUpdateRequest(BaseModel):
    """Update core contact fields on the authenticated user account."""

    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=20)

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_phone_str(value)


class PasswordChangeRequest(BaseModel):
    """Secure password change payload requiring current password verification."""

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _validate_password_strength(value)

    @model_validator(mode="after")
    def check_different(self) -> "PasswordChangeRequest":
        if self.current_password == self.new_password:
            raise ValueError("New password must be different from your current password.")
        return self


class ProfileCompletionSummary(BaseModel):
    percentage: int
    completed_fields: int
    total_fields: int
    missing_fields: List[str]


class ActivityItem(BaseModel):
    id: str
    action: str
    description: str
    created_at: datetime


class DonorProfileUpdateRequest(BaseModel):
    """Donor profile and contact update payload."""

    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=20)
    donor_type: DonorType = DonorType.INDIVIDUAL
    organization_name: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=250)
    city: str = Field(default="", max_length=100)
    state: str = Field(default="", max_length=100)
    pin_code: str = Field(default="", max_length=12)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_phone_str(value)

    @field_validator("pin_code")
    @classmethod
    def check_pin(cls, value: str) -> str:
        return _validate_pin_code(value)


class DonorDashboardResponse(BaseModel):
    total_donations: int
    active_donations: int
    completed_donations: int
    pending_donations: int
    total_food_quantity_kg: float
    account_status: AccountStatus
    profile_completion: ProfileCompletionSummary
    recent_activity: List[ActivityItem]


class NGOProfileUpdateRequest(BaseModel):
    """NGO organization profile update payload."""

    organization_name: str = Field(..., min_length=2, max_length=160)
    registration_number: Optional[str] = Field(default=None, max_length=80)
    registration_type: str = Field(default="", max_length=80)
    official_email: Optional[EmailStr] = None
    contact_person: str = Field(default="", max_length=120)
    phone_number: Optional[str] = Field(default=None, min_length=7, max_length=20)
    address: str = Field(default="", max_length=250)
    city: str = Field(default="", max_length=100)
    state: str = Field(default="", max_length=100)
    pin_code: str = Field(default="", max_length=12)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    description: str = Field(default="", max_length=1500)
    areas_of_operation: List[str] = Field(default_factory=list, max_length=30)
    beneficiaries_served: int = Field(default=0, ge=0, le=1000000)
    food_categories_required: List[str] = Field(default_factory=list, max_length=30)
    daily_capacity_meals: int = Field(default=0, ge=0, le=1000000)
    operating_hours: str = Field(default="", max_length=120)
    storage_facilities: List[str] = Field(default_factory=list, max_length=20)

    @field_validator("phone_number")
    @classmethod
    def check_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return value
        return _validate_phone_str(value)

    @field_validator("pin_code")
    @classmethod
    def check_pin(cls, value: str) -> str:
        return _validate_pin_code(value)


class NGOVerificationStatusResponse(BaseModel):
    ngo_id: str
    organization_name: str
    verification_status: NGOVerificationStatus
    account_status: AccountStatus
    rejection_reason: Optional[str] = None
    verified_at: Optional[datetime] = None
    verification_history: List[Dict[str, Any]] = Field(default_factory=list)


class NGODashboardResponse(BaseModel):
    verification_status: NGOVerificationStatus
    account_status: AccountStatus
    rejection_reason: Optional[str] = None
    total_donations_received: int
    active_requests: int
    completed_distributions: int
    total_food_received_kg: float
    beneficiary_count: int
    profile_completion: ProfileCompletionSummary
    recent_activity: List[ActivityItem]


class VolunteerProfileUpdateRequest(BaseModel):
    """Volunteer profile update payload."""

    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=20)
    address: str = Field(default="", max_length=250)
    city: str = Field(default="", max_length=100)
    state: str = Field(default="", max_length=100)
    pin_code: str = Field(default="", max_length=12)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    areas_of_service: List[str] = Field(default_factory=list, max_length=30)
    availability_status: VolunteerAvailability = VolunteerAvailability.AVAILABLE
    preferred_service_timings: str = Field(default="", max_length=120)
    transportation_type: TransportationType = TransportationType.NONE
    vehicle_available: bool = False
    carrying_capacity_kg: Optional[float] = Field(default=None, ge=0, le=5000)
    emergency_contact: str = Field(default="", max_length=60)
    service_radius_km: float = Field(default=10.0, ge=1, le=250)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_phone_str(value)

    @field_validator("pin_code")
    @classmethod
    def check_pin(cls, value: str) -> str:
        return _validate_pin_code(value)


class VolunteerDashboardResponse(BaseModel):
    total_assigned_tasks: int
    active_tasks: int
    completed_tasks: int
    cancelled_tasks: int
    availability_status: VolunteerAvailability
    account_status: AccountStatus
    profile_completion: ProfileCompletionSummary
    recent_activity: List[ActivityItem]


class AdminUserStatusUpdateRequest(BaseModel):
    account_status: Literal["ACTIVE", "SUSPENDED"]
    reason: Optional[str] = Field(default=None, max_length=400)


class AdminNGOVerificationActionRequest(BaseModel):
    action: Literal["APPROVE", "REJECT", "SUSPEND"]
    reason: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def require_reason_for_reject(self) -> "AdminNGOVerificationActionRequest":
        if self.action == "REJECT" and not (self.reason and self.reason.strip()):
            raise ValueError("A rejection reason is mandatory when rejecting an NGO application.")
        return self


class AdminDashboardResponse(BaseModel):
    total_users: int
    total_donors: int
    total_ngos: int
    total_volunteers: int
    total_admins: int
    pending_ngo_verifications: int
    approved_ngos: int
    rejected_ngos: int
    suspended_accounts: int
    recent_registrations: List[Dict[str, Any]]
    recent_audit_logs: List[Dict[str, Any]]


class NotificationItem(BaseModel):
    id: str
    title: str
    message: str
    category: str
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    unread_count: int
    items: List[NotificationItem]


class PaginatedUsersResponse(BaseModel):
    items: List[Dict[str, Any]]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedNGOsResponse(BaseModel):
    items: List[Dict[str, Any]]
    total: int
    page: int
    limit: int
    total_pages: int
