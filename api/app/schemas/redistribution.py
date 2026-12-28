"""Pydantic v2 schemas for Donations, Requests, Allocations, Deliveries, and Monitoring."""

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, model_validator

from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DietaryType,
    FoodCategory,
    QuantityUnit,
    RequestUrgency,
    StorageRequirement,
)


class DonationCreateRequest(BaseModel):
    food_name: str = Field(..., min_length=2, max_length=150)
    description: str = Field(default="", max_length=1500)
    food_category: FoodCategory
    quantity: float = Field(..., gt=0, le=100000)
    unit: QuantityUnit = QuantityUnit.MEALS
    available_from: datetime
    expires_at: datetime
    dietary_type: DietaryType = DietaryType.VEG
    storage_requirement: StorageRequirement = StorageRequirement.AMBIENT
    pickup_address: str = Field(..., min_length=4, max_length=300)
    pickup_city: str = Field(..., min_length=2, max_length=100)
    pickup_instructions: str = Field(default="", max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_time_window(self) -> "DonationCreateRequest":
        if self.expires_at <= self.available_from:
            raise ValueError("Expiry date/time must be later than availability date/time.")
        return self


class DonationUpdateRequest(BaseModel):
    food_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    description: Optional[str] = Field(default=None, max_length=1500)
    food_category: Optional[FoodCategory] = None
    quantity: Optional[float] = Field(default=None, gt=0, le=100000)
    unit: Optional[QuantityUnit] = None
    available_from: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    dietary_type: Optional[DietaryType] = None
    storage_requirement: Optional[StorageRequirement] = None
    pickup_address: Optional[str] = Field(default=None, min_length=4, max_length=300)
    pickup_city: Optional[str] = Field(default=None, min_length=2, max_length=100)
    pickup_instructions: Optional[str] = Field(default=None, max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)


class ChatbotQueryRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    previous_intent: Optional[str] = Field(default=None, max_length=80)
    session_id: Optional[str] = Field(default=None, min_length=24, max_length=24)


class TrackingLocationPayload(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0, le=50000)
    heading: Optional[float] = Field(default=None, ge=0, le=360)
    speed_mps: Optional[float] = Field(default=None, ge=0, le=120)
    recorded_at: Optional[datetime] = None


class TrackingStopPayload(BaseModel):
    reason: str = Field(default="Delivery tracking stopped", max_length=300)


class DonationRequestCreate(BaseModel):
    requested_quantity: float = Field(..., gt=0, le=100000)
    beneficiaries_count: int = Field(..., ge=1, le=500000)
    urgency: RequestUrgency = RequestUrgency.MEDIUM
    notes: str = Field(default="", max_length=600)


class DonationRequestApprovePayload(BaseModel):
    allocated_quantity: Optional[float] = Field(default=None, gt=0, le=100000)
    notes: str = Field(default="", max_length=500)


class DonationRequestRejectPayload(BaseModel):
    reason: str = Field(default="", max_length=500)


class VolunteerAssignPayload(BaseModel):
    volunteer_user_id: str = Field(..., min_length=24, max_length=24)
    notes: str = Field(default="", max_length=500)


class DeliveryStatusUpdatePayload(BaseModel):
    status: DeliveryLifecycleStatus
    notes: str = Field(default="", max_length=600)
    failure_reason: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_failure_reason(self) -> "DeliveryStatusUpdatePayload":
        if self.status in (
            DeliveryLifecycleStatus.FAILED,
            DeliveryLifecycleStatus.CANCELLED,
        ) and not ((self.failure_reason and self.failure_reason.strip()) or self.notes.strip()):
            raise ValueError("A reason or note is required when reporting a failed or cancelled delivery.")
        return self


class NGOReceiptConfirmPayload(BaseModel):
    received_quantity: float = Field(..., ge=0, le=100000)
    damaged_quantity: float = Field(default=0.0, ge=0, le=100000)
    discrepancy_notes: str = Field(default="", max_length=600)


class NGODistributionCreatePayload(BaseModel):
    distributed_quantity: float = Field(..., gt=0, le=100000)
    beneficiaries_served: int = Field(..., ge=1, le=500000)
    beneficiary_group_name: str = Field(default="Community Shelter", min_length=2, max_length=160)
    distribution_notes: str = Field(default="", max_length=600)


class PaginatedItemsResponse(BaseModel):
    items: List[Dict[str, Any]]
    total: int
    page: int
    limit: int
    total_pages: int
