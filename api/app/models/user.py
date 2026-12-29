"""User collection document model builder."""

from datetime import datetime
from typing import Any, Dict

from app.models.common import AccountStatus, UserRole, utc_now


def build_user_document(
    *,
    full_name: str,
    email: str,
    phone: str,
    password_hash: str,
    role: UserRole,
) -> Dict[str, Any]:
    """Build a normalized MongoDB document for the `users` collection.

    Notes:
    - NGO accounts begin in PENDING_VERIFICATION with `is_verified=False` so future
      admin approval workflows can verify organization registration before full access.
    - DONOR and VOLUNTEER accounts start ACTIVE (with `is_verified=False` until
      optional identity/contact checks are added in later phases).
    """
    now: datetime = utc_now()
    account_status = (
        AccountStatus.PENDING_VERIFICATION.value
        if role == UserRole.NGO
        else AccountStatus.ACTIVE.value
    )
    return {
        "full_name": full_name.strip(),
        "email": email.strip().lower(),
        "phone": phone.strip(),
        "profile_image": None,
        "password_hash": password_hash,
        "role": role.value,
        "account_status": account_status,
        "is_verified": False,
        "token_version": 0,
        "created_at": now,
        "updated_at": now,
    }
