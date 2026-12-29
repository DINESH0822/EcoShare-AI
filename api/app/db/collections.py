"""Canonical MongoDB collection names and Phase 1 schema documentation metadata."""

from typing import Dict, TypedDict


class CollectionSpec(TypedDict):
    name: str
    purpose: str
    primary_references: list[str]


COLLECTIONS = {
    "USERS": "users",
    "DONOR_PROFILES": "donor_profiles",
    "NGO_PROFILES": "ngo_profiles",
    "VOLUNTEER_PROFILES": "volunteer_profiles",
    "DONATIONS": "donations",
    "DONATION_REQUESTS": "donation_requests",
    "ALLOCATIONS": "allocations",
    "VOLUNTEER_TASKS": "volunteer_tasks",
    "MESSAGES": "messages",
    "NOTIFICATIONS": "notifications",
    "DELIVERY_RECORDS": "delivery_records",
    "DELIVERY_LOCATIONS": "delivery_locations",
    "BENEFICIARIES": "beneficiaries",
    "DISTRIBUTION_RECORDS": "distribution_records",
    "DEMAND_HISTORY": "demand_history",
    "AUDIT_LOGS": "audit_logs",
    "CHAT_SESSIONS": "chat_sessions",
    "CHAT_MESSAGES": "chat_messages",
    "AGENT_ACTION_PROPOSALS": "agent_action_proposals",
    "REVOKED_TOKENS": "revoked_tokens",
}

ALL_COLLECTION_NAMES: tuple[str, ...] = tuple(COLLECTIONS.values())

COLLECTION_REGISTRY: Dict[str, CollectionSpec] = {
    "users": {
        "name": "users",
        "purpose": "Core user identity, authentication credentials, role, and account verification state.",
        "primary_references": [],
    },
    "donor_profiles": {
        "name": "donor_profiles",
        "purpose": "Role-specific donor metadata (organization/business type, pickup address, hygiene notes).",
        "primary_references": ["users._id (user_id)"],
    },
    "ngo_profiles": {
        "name": "ngo_profiles",
        "purpose": "NGO organization details, capacity, storage capabilities, and admin approval status.",
        "primary_references": ["users._id (user_id)", "users._id (verified_by)"],
    },
    "volunteer_profiles": {
        "name": "volunteer_profiles",
        "purpose": "Volunteer availability, vehicle type, service radius, and delivery readiness.",
        "primary_references": ["users._id (user_id)"],
    },
    "donations": {
        "name": "donations",
        "purpose": "Surplus food listings posted by donors including quantity, expiry, storage, and location.",
        "primary_references": ["users._id (donor_user_id)", "donor_profiles._id (donor_profile_id)"],
    },
    "donation_requests": {
        "name": "donation_requests",
        "purpose": "NGO requests or claims submitted against available food donations.",
        "primary_references": ["donations._id (donation_id)", "ngo_profiles._id (ngo_profile_id)"],
    },
    "allocations": {
        "name": "allocations",
        "purpose": "Confirmed donor-to-NGO food allocation decisions (manual or AI-assisted matching).",
        "primary_references": [
            "donations._id (donation_id)",
            "donation_requests._id (request_id)",
            "ngo_profiles._id (ngo_profile_id)",
        ],
    },
    "volunteer_tasks": {
        "name": "volunteer_tasks",
        "purpose": "Pickup and drop-off task assignments for volunteers linked to allocations.",
        "primary_references": ["allocations._id (allocation_id)", "users._id (volunteer_user_id)"],
    },
    "messages": {
        "name": "messages",
        "purpose": "Coordination messages exchanged across donors, NGOs, and volunteers per allocation/task.",
        "primary_references": ["allocations._id (allocation_id)", "users._id (sender_user_id)"],
    },
    "notifications": {
        "name": "notifications",
        "purpose": "In-app and event-driven alerts for donation matches, approvals, and task updates.",
        "primary_references": ["users._id (recipient_user_id)"],
    },
    "delivery_records": {
        "name": "delivery_records",
        "purpose": "Verified pickup/drop-off timestamps, temperature/condition checks, and proof metadata.",
        "primary_references": ["volunteer_tasks._id (task_id)", "allocations._id (allocation_id)"],
    },
    "delivery_locations": {
        "name": "delivery_locations",
        "purpose": "Bounded real-time GPS tracking telemetry points recorded during active volunteer deliveries.",
        "primary_references": ["allocations._id (allocation_id)", "users._id (volunteer_user_id)"],
    },
    "beneficiaries": {
        "name": "beneficiaries",
        "purpose": "Community groups, shelters, or recipient hubs served by NGOs.",
        "primary_references": ["ngo_profiles._id (ngo_profile_id)"],
    },
    "distribution_records": {
        "name": "distribution_records",
        "purpose": "Final last-mile distribution logs showing meals served to beneficiary groups.",
        "primary_references": ["delivery_records._id (delivery_id)", "beneficiaries._id (beneficiary_id)"],
    },
    "demand_history": {
        "name": "demand_history",
        "purpose": "Time-series food demand and surplus features used by future AI/ML forecasting models.",
        "primary_references": ["ngo_profiles._id (ngo_profile_id)"],
    },
    "audit_logs": {
        "name": "audit_logs",
        "purpose": "Immutable administrative, authentication, and approval audit trail.",
        "primary_references": ["users._id (actor_user_id)"],
    },
    "chat_sessions": {
        "name": "chat_sessions",
        "purpose": "Per-user and role-isolated conversational session state for EcoBot.",
        "primary_references": ["users._id (user_id)"],
    },
    "chat_messages": {
        "name": "chat_messages",
        "purpose": "Turn-by-turn EcoBot conversation history, tool traces, and action proposal links.",
        "primary_references": ["chat_sessions._id (session_id)", "users._id (user_id)"],
    },
    "agent_action_proposals": {
        "name": "agent_action_proposals",
        "purpose": "Confirmation-gated, TTL-bounded workflow action proposals generated by EcoBot.",
        "primary_references": ["users._id (user_id)"],
    },
    "revoked_tokens": {
        "name": "revoked_tokens",
        "purpose": "Server-side revoked JWT identifiers (jti) automatically purged at token expiry via TTL.",
        "primary_references": ["users._id (user_id)"],
    },
}
