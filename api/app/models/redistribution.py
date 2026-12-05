"""Domain models, lifecycle state machines, and document builders for Phases 3-5."""

from datetime import datetime
from enum import Enum
from typing import Any, Dict, Optional

from bson import ObjectId

from app.models.common import utc_now


class FoodCategory(str, Enum):
    COOKED_MEALS = "COOKED_MEALS"
    BAKERY = "BAKERY"
    PRODUCE = "PRODUCE"
    DAIRY = "DAIRY"
    DRY_GRAINS = "DRY_GRAINS"
    BEVERAGES = "BEVERAGES"
    OTHER = "OTHER"


class QuantityUnit(str, Enum):
    KG = "KG"
    MEALS = "MEALS"
    TRAYS = "TRAYS"
    BOXES = "BOXES"
    LITERS = "LITERS"


class DietaryType(str, Enum):
    VEG = "VEG"
    NON_VEG = "NON_VEG"
    VEGAN = "VEGAN"
    MIXED = "MIXED"


class StorageRequirement(str, Enum):
    AMBIENT = "AMBIENT"
    REFRIGERATED = "REFRIGERATED"
    FROZEN = "FROZEN"
    HOT_HOLD = "HOT_HOLD"


class DonationStatus(str, Enum):
    AVAILABLE = "AVAILABLE"
    REQUESTED = "REQUESTED"
    PARTIALLY_ALLOCATED = "PARTIALLY_ALLOCATED"
    ALLOCATED = "ALLOCATED"
    PICKUP_SCHEDULED = "PICKUP_SCHEDULED"
    PICKED_UP = "PICKED_UP"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED = "DELIVERED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class RequestUrgency(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class RequestStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class DeliveryLifecycleStatus(str, Enum):
    ASSIGNMENT_PENDING = "ASSIGNMENT_PENDING"
    ASSIGNED = "ASSIGNED"
    ACCEPTED = "ACCEPTED"
    PICKUP_IN_PROGRESS = "PICKUP_IN_PROGRESS"
    PICKED_UP = "PICKED_UP"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED = "DELIVERED"
    RECEIVED = "RECEIVED"
    DISTRIBUTED = "DISTRIBUTED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


# Valid volunteer/delivery forward & failure transitions
VALID_DELIVERY_TRANSITIONS: Dict[str, set[str]] = {
    DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value: {
        DeliveryLifecycleStatus.ASSIGNED.value,
        DeliveryLifecycleStatus.ACCEPTED.value,
        DeliveryLifecycleStatus.CANCELLED.value,
    },
    DeliveryLifecycleStatus.ASSIGNED.value: {
        DeliveryLifecycleStatus.ACCEPTED.value,
        DeliveryLifecycleStatus.CANCELLED.value,
    },
    DeliveryLifecycleStatus.ACCEPTED.value: {
        DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
        DeliveryLifecycleStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.FAILED.value,
        DeliveryLifecycleStatus.CANCELLED.value,
    },
    DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value: {
        DeliveryLifecycleStatus.PICKED_UP.value,
        DeliveryLifecycleStatus.FAILED.value,
        DeliveryLifecycleStatus.CANCELLED.value,
    },
    DeliveryLifecycleStatus.PICKED_UP.value: {
        DeliveryLifecycleStatus.IN_TRANSIT.value,
        DeliveryLifecycleStatus.DELIVERED.value,
        DeliveryLifecycleStatus.FAILED.value,
    },
    DeliveryLifecycleStatus.IN_TRANSIT.value: {
        DeliveryLifecycleStatus.DELIVERED.value,
        DeliveryLifecycleStatus.FAILED.value,
    },
    DeliveryLifecycleStatus.DELIVERED.value: {
        DeliveryLifecycleStatus.RECEIVED.value,
    },
    DeliveryLifecycleStatus.RECEIVED.value: {
        DeliveryLifecycleStatus.DISTRIBUTED.value,
    },
    DeliveryLifecycleStatus.DISTRIBUTED.value: set(),
    DeliveryLifecycleStatus.FAILED.value: set(),
    DeliveryLifecycleStatus.CANCELLED.value: set(),
}

_KG_MULTIPLIERS: Dict[str, float] = {
    QuantityUnit.KG.value: 1.0,
    QuantityUnit.MEALS.value: 0.4,
    QuantityUnit.TRAYS.value: 2.5,
    QuantityUnit.BOXES.value: 3.0,
    QuantityUnit.LITERS.value: 1.0,
}


def estimate_quantity_kg(quantity: float, unit: str) -> float:
    """Convert donation quantity into an approximate kilogram equivalent for analytics."""
    return round(float(quantity) * _KG_MULTIPLIERS.get(unit, 1.0), 2)


def build_donation_document(
    *,
    donor_user_id: ObjectId,
    donor_profile_id: ObjectId,
    food_name: str,
    description: str,
    food_category: FoodCategory,
    quantity: float,
    unit: QuantityUnit,
    available_from: datetime,
    expires_at: datetime,
    dietary_type: DietaryType,
    storage_requirement: StorageRequirement,
    pickup_address: str,
    pickup_city: str,
    pickup_instructions: str = "",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Dict[str, Any]:
    now = utc_now()
    return {
        "donor_user_id": donor_user_id,
        "donor_profile_id": donor_profile_id,
        "food_name": food_name.strip(),
        "description": description.strip(),
        "food_category": food_category.value,
        "quantity": float(quantity),
        "remaining_quantity": float(quantity),
        "allocated_quantity": 0.0,
        "unit": unit.value,
        "quantity_kg": estimate_quantity_kg(quantity, unit.value),
        "available_from": available_from,
        "expires_at": expires_at,
        "dietary_type": dietary_type.value,
        "storage_requirement": storage_requirement.value,
        "pickup_address": pickup_address.strip(),
        "pickup_city": pickup_city.strip(),
        "pickup_instructions": pickup_instructions.strip(),
        "latitude": latitude,
        "longitude": longitude,
        "food_images": [],
        "status": DonationStatus.AVAILABLE.value,
        "created_at": now,
        "updated_at": now,
    }
