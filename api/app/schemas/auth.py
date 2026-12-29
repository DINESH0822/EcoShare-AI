"""Authentication and user identity Pydantic schemas."""

import re
from datetime import datetime
from typing import Any, Dict, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.common import AccountStatus, UserRole


class RegisterRequest(BaseModel):
    """Public registration payload for DONOR, NGO, and VOLUNTEER accounts."""

    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(..., min_length=7, max_length=20)
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole = Field(default=UserRole.DONOR)

    # Optional role-specific onboarding metadata
    organization_name: Optional[str] = Field(default=None, max_length=160)
    registration_number: Optional[str] = Field(default=None, max_length=80)
    donor_type: Optional[str] = Field(default="INDIVIDUAL", max_length=40)
    vehicle_type: Optional[str] = Field(default="NONE", max_length=40)
    city: Optional[str] = Field(default="", max_length=100)
    address: Optional[str] = Field(default="", max_length=250)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        cleaned = value.strip()
        if not re.fullmatch(r"[+\d][\d\s\-()]{6,19}", cleaned):
            raise ValueError("Please enter a valid phone number.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
            raise ValueError("Password must contain at least one letter and one number.")
        return value

    @model_validator(mode="after")
    def validate_role_requirements(self) -> "RegisterRequest":
        if self.role == UserRole.NGO and not (self.organization_name and self.organization_name.strip()):
            raise ValueError("Organization name is required when registering as an NGO.")
        return self


class LoginRequest(BaseModel):
    """Email and password login payload with optional portal role enforcement."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    expected_role: Optional[UserRole] = None


class UserPublicResponse(BaseModel):
    """Safe user representation that never exposes password hashes or secrets."""

    id: str
    full_name: str
    email: EmailStr
    phone: str
    profile_image: Optional[Dict[str, Any]] = None
    role: UserRole
    account_status: AccountStatus
    is_verified: bool
    profile: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime


class AuthTokenResponse(BaseModel):
    """Login / registration authentication response."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserPublicResponse


class LogoutResponse(BaseModel):
    """Server-side JWT revocation logout confirmation."""

    message: str
    strategy: str = "server_jwt_revocation"
