"""Role-specific profile document builders linked to `users._id`."""

from typing import Any, Dict, List, Optional

from bson import ObjectId

from app.models.common import (
    NGOVerificationStatus,
    TransportationType,
    VolunteerAvailability,
    utc_now,
)


def build_donor_profile_document(
    *,
    user_id: ObjectId,
    organization_name: Optional[str] = None,
    donor_type: str = "INDIVIDUAL",
    address: str = "",
    city: str = "",
    state: str = "",
    pin_code: str = "",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Dict[str, Any]:
    """Create initial document for `donor_profiles` referencing `users._id`."""
    now = utc_now()
    return {
        "user_id": user_id,
        "organization_name": (organization_name or "").strip(),
        "donor_type": donor_type.strip().upper() or "INDIVIDUAL",
        "address": address.strip(),
        "city": city.strip(),
        "state": state.strip(),
        "pin_code": pin_code.strip(),
        "latitude": latitude,
        "longitude": longitude,
        "total_donations_count": 0,
        "created_at": now,
        "updated_at": now,
    }


def build_ngo_profile_document(
    *,
    user_id: ObjectId,
    organization_name: str,
    registration_number: Optional[str] = None,
    registration_type: str = "",
    official_email: str = "",
    contact_person: str = "",
    phone_number: str = "",
    address: str = "",
    city: str = "",
    state: str = "",
    pin_code: str = "",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    description: str = "",
    areas_of_operation: Optional[List[str]] = None,
    beneficiaries_served: int = 0,
    food_categories_required: Optional[List[str]] = None,
    daily_capacity_meals: int = 0,
    operating_hours: str = "",
    storage_facilities: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Create initial document for `ngo_profiles` starting in PENDING verification."""
    now = utc_now()
    return {
        "user_id": user_id,
        "organization_name": organization_name.strip(),
        "registration_number": (registration_number or "").strip() or None,
        "registration_type": registration_type.strip(),
        "official_email": official_email.strip().lower(),
        "contact_person": contact_person.strip(),
        "phone_number": phone_number.strip(),
        "address": address.strip(),
        "city": city.strip(),
        "state": state.strip(),
        "pin_code": pin_code.strip(),
        "latitude": latitude,
        "longitude": longitude,
        "description": description.strip(),
        "areas_of_operation": areas_of_operation or [],
        "beneficiaries_served": beneficiaries_served,
        "food_categories_required": food_categories_required or [],
        "daily_capacity_meals": daily_capacity_meals,
        "operating_hours": operating_hours.strip(),
        "storage_facilities": storage_facilities or [],
        "supporting_documents": [],
        "logo": None,
        "verification_status": NGOVerificationStatus.PENDING.value,
        "verified_by": None,
        "verified_at": None,
        "rejection_reason": None,
        "verification_history": [
            {
                "status": NGOVerificationStatus.PENDING.value,
                "reason": "Initial NGO registration submitted.",
                "changed_by": user_id,
                "changed_by_name": contact_person.strip() or organization_name.strip(),
                "changed_at": now,
            }
        ],
        "version": 1,
        "created_at": now,
        "updated_at": now,
    }


def build_volunteer_profile_document(
    *,
    user_id: ObjectId,
    vehicle_type: str = TransportationType.NONE.value,
    city: str = "",
    state: str = "",
    pin_code: str = "",
    address: str = "",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    areas_of_service: Optional[List[str]] = None,
    preferred_service_timings: str = "",
    vehicle_available: bool = False,
    carrying_capacity_kg: Optional[float] = None,
    emergency_contact: str = "",
    service_radius_km: float = 10.0,
) -> Dict[str, Any]:
    """Create initial document for `volunteer_profiles` referencing `users._id`."""
    now = utc_now()
    normalized_transport = vehicle_type.strip().upper() or TransportationType.NONE.value
    return {
        "user_id": user_id,
        "address": address.strip(),
        "city": city.strip(),
        "state": state.strip(),
        "pin_code": pin_code.strip(),
        "latitude": latitude,
        "longitude": longitude,
        "areas_of_service": areas_of_service or [],
        "availability_status": VolunteerAvailability.AVAILABLE.value,
        "preferred_service_timings": preferred_service_timings.strip(),
        "transportation_type": normalized_transport,
        "vehicle_type": normalized_transport,
        "vehicle_available": vehicle_available or (normalized_transport not in {"NONE", ""}),
        "carrying_capacity_kg": carrying_capacity_kg,
        "emergency_contact": emergency_contact.strip(),
        "service_radius_km": service_radius_km,
        "completed_deliveries_count": 0,
        "created_at": now,
        "updated_at": now,
    }
