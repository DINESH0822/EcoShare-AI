"""Administrative and development account provisioning CLI for EcoShare AI."""

import argparse
import asyncio
import secrets
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parent.parent
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.core.security import hash_password  # noqa: E402
from app.db.collections import COLLECTIONS  # noqa: E402
from app.db.mongodb import mongo_manager  # noqa: E402
from app.models.common import AccountStatus, UserRole, utc_now  # noqa: E402
from app.models.profiles import (  # noqa: E402
    build_donor_profile_document,
    build_ngo_profile_document,
    build_volunteer_profile_document,
)
from app.models.user import build_user_document  # noqa: E402


async def upsert_user_account(
    *,
    email: str,
    password: str,
    full_name: str,
    phone: str,
    role: UserRole,
    organization_name: str | None = None,
) -> None:
    """Create or update a real bcrypt-hashed user and linked role profile in MongoDB Atlas."""
    db = mongo_manager.get_database()
    normalized_email = email.strip().lower()
    now = utc_now()
    password_hash = hash_password(password)

    existing = await db[COLLECTIONS["USERS"]].find_one({"email": normalized_email})
    if existing:
        await db[COLLECTIONS["USERS"]].update_one(
            {"_id": existing["_id"]},
            {
                "$set": {
                    "full_name": full_name.strip(),
                    "phone": phone.strip(),
                    "password_hash": password_hash,
                    "role": role.value,
                    "account_status": (
                        AccountStatus.PENDING_VERIFICATION.value
                        if role == UserRole.NGO
                        else AccountStatus.ACTIVE.value
                    ),
                    "is_verified": role == UserRole.ADMIN,
                    "updated_at": now,
                }
            },
        )
        print(f"Updated {role.value} account: {normalized_email}")
        return

    if role == UserRole.ADMIN:
        user_doc = {
            "full_name": full_name.strip(),
            "email": normalized_email,
            "phone": phone.strip(),
            "profile_image": None,
            "password_hash": password_hash,
            "role": UserRole.ADMIN.value,
            "account_status": AccountStatus.ACTIVE.value,
            "is_verified": True,
            "created_at": now,
            "updated_at": now,
        }
    else:
        user_doc = build_user_document(
            full_name=full_name,
            email=normalized_email,
            phone=phone,
            password_hash=password_hash,
            role=role,
        )

    res = await db[COLLECTIONS["USERS"]].insert_one(user_doc)
    user_id = res.inserted_id

    if role == UserRole.DONOR:
        profile = build_donor_profile_document(
            user_id=user_id,
            organization_name=organization_name or "EcoShare Partner Kitchen",
            donor_type="RESTAURANT",
            city="Bengaluru",
        )
        await db[COLLECTIONS["DONOR_PROFILES"]].insert_one(profile)
    elif role == UserRole.NGO:
        profile = build_ngo_profile_document(
            user_id=user_id,
            organization_name=organization_name or "Community Food Relief Trust",
            official_email=normalized_email,
            contact_person=full_name,
            phone_number=phone,
            city="Bengaluru",
        )
        await db[COLLECTIONS["NGO_PROFILES"]].insert_one(profile)
    elif role == UserRole.VOLUNTEER:
        profile = build_volunteer_profile_document(
            user_id=user_id,
            vehicle_type="TWO_WHEELER",
            city="Bengaluru",
        )
        await db[COLLECTIONS["VOLUNTEER_PROFILES"]].insert_one(profile)

    print(f"Created {role.value} account: {normalized_email}")


async def main() -> None:
    parser = argparse.ArgumentParser(description="Provision EcoShare AI user accounts.")
    parser.add_argument("--email", required=True, help="Account email address")
    parser.add_argument(
        "--password",
        default=None,
        help="Account password (if omitted, a strong random password is generated and printed)",
    )
    parser.add_argument(
        "--role",
        required=True,
        choices=["ADMIN", "DONOR", "NGO", "VOLUNTEER"],
        help="Account role",
    )
    parser.add_argument("--full-name", required=True, help="Full display name")
    parser.add_argument("--phone", default="+91 9876543210", help="Phone number")
    parser.add_argument("--organization-name", default=None, help="Organization name (NGO/Donor)")
    args = parser.parse_args()

    password = args.password or f"Eco@{secrets.token_urlsafe(9)}1"

    await mongo_manager.connect()
    try:
        await upsert_user_account(
            email=args.email,
            password=password,
            full_name=args.full_name,
            phone=args.phone,
            role=UserRole(args.role),
            organization_name=args.organization_name,
        )
        if not args.password:
            print(f"Generated password for {args.email}: {password}")
    finally:
        await mongo_manager.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
