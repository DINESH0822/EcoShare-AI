"""Idempotent MongoDB collection creation and index initialization."""

import logging

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.db.collections import ALL_COLLECTION_NAMES, COLLECTIONS

logger = logging.getLogger(__name__)


async def ensure_collections_and_indexes(db: AsyncIOMotorDatabase) -> None:
    """Create any missing collections and apply all Phase 1 indexes idempotently."""
    existing = set(await db.list_collection_names())
    for collection_name in ALL_COLLECTION_NAMES:
        if collection_name not in existing:
            await db.create_collection(collection_name)
            logger.info("Initialized MongoDB collection: %s", collection_name)

    await db[COLLECTIONS["USERS"]].create_indexes(
        [
            IndexModel([("email", ASCENDING)], unique=True, name="uq_users_email"),
            IndexModel([("role", ASCENDING), ("account_status", ASCENDING)], name="idx_users_role_status"),
            IndexModel([("created_at", DESCENDING)], name="idx_users_created_at"),
        ]
    )

    await db[COLLECTIONS["DONOR_PROFILES"]].create_indexes(
        [
            IndexModel([("user_id", ASCENDING)], unique=True, name="uq_donor_profiles_user_id"),
            IndexModel([("city", ASCENDING)], name="idx_donor_profiles_city"),
        ]
    )

    await db[COLLECTIONS["NGO_PROFILES"]].create_indexes(
        [
            IndexModel([("user_id", ASCENDING)], unique=True, name="uq_ngo_profiles_user_id"),
            IndexModel(
                [("verification_status", ASCENDING), ("city", ASCENDING)],
                name="idx_ngo_profiles_verification_city",
            ),
            IndexModel([("organization_name", ASCENDING)], name="idx_ngo_profiles_org_name"),
            IndexModel([("registration_number", ASCENDING)], sparse=True, name="idx_ngo_profiles_reg_no"),
        ]
    )

    await db[COLLECTIONS["VOLUNTEER_PROFILES"]].create_indexes(
        [
            IndexModel([("user_id", ASCENDING)], unique=True, name="uq_volunteer_profiles_user_id"),
            IndexModel(
                [("availability_status", ASCENDING), ("city", ASCENDING)],
                name="idx_volunteer_profiles_avail_city",
            ),
        ]
    )

    await db[COLLECTIONS["DONATIONS"]].create_indexes(
        [
            IndexModel([("donor_user_id", ASCENDING), ("status", ASCENDING)], name="idx_donations_donor_status"),
            IndexModel([("status", ASCENDING), ("expires_at", ASCENDING)], name="idx_donations_status_expiry"),
            IndexModel([("food_category", ASCENDING), ("pickup_city", ASCENDING)], name="idx_donations_cat_city"),
            IndexModel([("created_at", DESCENDING)], name="idx_donations_created_at"),
        ]
    )

    await db[COLLECTIONS["DONATION_REQUESTS"]].create_indexes(
        [
            IndexModel([("donation_id", ASCENDING), ("ngo_profile_id", ASCENDING)], name="idx_requests_donation_ngo"),
            IndexModel([("ngo_user_id", ASCENDING), ("status", ASCENDING)], name="idx_requests_ngo_user_status"),
            IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="idx_requests_status_created"),
        ]
    )

    await db[COLLECTIONS["ALLOCATIONS"]].create_indexes(
        [
            IndexModel([("donation_id", ASCENDING)], name="idx_allocations_donation_id"),
            IndexModel([("donor_user_id", ASCENDING), ("status", ASCENDING)], name="idx_allocations_donor_status"),
            IndexModel([("ngo_profile_id", ASCENDING), ("status", ASCENDING)], name="idx_allocations_ngo_status"),
            IndexModel([("volunteer_user_id", ASCENDING), ("status", ASCENDING)], name="idx_allocations_vol_status"),
        ]
    )

    await db[COLLECTIONS["VOLUNTEER_TASKS"]].create_indexes(
        [
            IndexModel([("allocation_id", ASCENDING)], unique=True, name="uq_tasks_allocation_id"),
            IndexModel([("volunteer_user_id", ASCENDING), ("status", ASCENDING)], name="idx_tasks_volunteer_status"),
        ]
    )

    await db[COLLECTIONS["MESSAGES"]].create_indexes(
        [
            IndexModel([("allocation_id", ASCENDING), ("created_at", ASCENDING)], name="idx_messages_allocation_time"),
            IndexModel([("sender_user_id", ASCENDING)], name="idx_messages_sender"),
        ]
    )

    await db[COLLECTIONS["NOTIFICATIONS"]].create_indexes(
        [
            IndexModel([("recipient_user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)], name="idx_notifications_recipient_unread"),
        ]
    )

    await db[COLLECTIONS["DELIVERY_RECORDS"]].create_indexes(
        [
            IndexModel([("task_id", ASCENDING)], unique=True, name="uq_delivery_records_task_id"),
            IndexModel([("allocation_id", ASCENDING)], name="idx_delivery_records_allocation_id"),
            IndexModel([("delivered_at", DESCENDING)], name="idx_delivery_records_delivered_at"),
        ]
    )

    await db[COLLECTIONS["DELIVERY_LOCATIONS"]].create_indexes(
        [
            IndexModel(
                [("allocation_id", ASCENDING), ("recorded_at", DESCENDING)],
                name="idx_delivery_loc_alloc_time",
            ),
            IndexModel(
                [("volunteer_user_id", ASCENDING), ("recorded_at", DESCENDING)],
                name="idx_delivery_loc_vol_time",
            ),
        ]
    )

    await db[COLLECTIONS["BENEFICIARIES"]].create_indexes(
        [
            IndexModel([("ngo_profile_id", ASCENDING), ("is_active", ASCENDING)], name="idx_beneficiaries_ngo_active"),
        ]
    )

    await db[COLLECTIONS["DISTRIBUTION_RECORDS"]].create_indexes(
        [
            IndexModel([("delivery_id", ASCENDING)], name="idx_distribution_delivery_id"),
            IndexModel([("beneficiary_id", ASCENDING), ("distributed_at", DESCENDING)], name="idx_distribution_beneficiary_time"),
        ]
    )

    await db[COLLECTIONS["DEMAND_HISTORY"]].create_indexes(
        [
            IndexModel([("ngo_profile_id", ASCENDING), ("period_start", DESCENDING)], name="idx_demand_ngo_period"),
            IndexModel([("region", ASCENDING), ("food_category", ASCENDING)], name="idx_demand_region_category"),
        ]
    )

    await db[COLLECTIONS["AUDIT_LOGS"]].create_indexes(
        [
            IndexModel([("actor_user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_audit_actor_time"),
            IndexModel([("action", ASCENDING), ("created_at", DESCENDING)], name="idx_audit_action_time"),
        ]
    )

    await db[COLLECTIONS["CHAT_SESSIONS"]].create_indexes(
        [
            IndexModel(
                [("user_id", ASCENDING), ("role", ASCENDING), ("is_active", ASCENDING), ("updated_at", DESCENDING)],
                name="idx_chat_sessions_user_active",
            ),
        ]
    )

    await db[COLLECTIONS["CHAT_MESSAGES"]].create_indexes(
        [
            IndexModel([("session_id", ASCENDING), ("created_at", ASCENDING)], name="idx_chat_messages_session_time"),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="idx_chat_messages_user_time"),
        ]
    )

    await db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].create_indexes(
        [
            IndexModel([("user_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)], name="idx_agent_proposals_user_status"),
            IndexModel([("expires_at", ASCENDING)], name="idx_agent_proposals_expires"),
        ]
    )

    await db[COLLECTIONS["REVOKED_TOKENS"]].create_indexes(
        [
            IndexModel([("jti", ASCENDING)], unique=True, name="uq_revoked_tokens_jti"),
            IndexModel(
                [("expires_at", ASCENDING)],
                expireAfterSeconds=0,
                name="ttl_revoked_tokens_expires_at",
            ),
        ]
    )

    logger.info("MongoDB indexes ensured across %d collections.", len(ALL_COLLECTION_NAMES))
