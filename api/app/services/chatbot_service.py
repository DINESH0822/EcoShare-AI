"""Role-aware EcoBot assistant service backed by real MongoDB Atlas queries."""

import re
from typing import Any, Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.collections import COLLECTIONS
from app.models.common import NGOVerificationStatus, UserRole, utc_now
from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DonationStatus,
    RequestStatus,
)

_INTENT_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("greeting", re.compile(r"^(hi|hello|hey|good morning|good afternoon|good evening)\b", re.I)),
    ("matching_logic", re.compile(r"\b(ai|ml|matching|match score|recommend|algorithm|rule[- ]based)\b", re.I)),
    ("food_safety", re.compile(r"\b(food safety|safe food|storage|refrigerat|frozen|expir(y|ing)|spoiled)\b", re.I)),
    ("verification", re.compile(r"\b(verif(y|ication)|approved ngo|pending ngo|reject)\b", re.I)),
    ("workflow", re.compile(r"\b(how (do i|does|to)|workflow|lifecycle|steps|guide|help)\b", re.I)),
    ("deliveries_tasks", re.compile(r"\b(deliver(y|ies)|pickup|task|tasks|volunteer|transit|route)\b", re.I)),
    ("requests_status", re.compile(r"\b(request|requests|claim|claims|allocat(e|ion)|pending)\b", re.I)),
    ("available_donations", re.compile(r"\b(available|browse|nearby|find food|surplus food)\b", re.I)),
    ("my_donations", re.compile(r"\b(my donations?|donations?|listings?|food i (posted|shared))\b", re.I)),
    ("admin_overview", re.compile(r"\b(platform|stats|summary|users|overview|total|metrics|ngos?)\b", re.I)),
]


def _classify_intent(message: str, previous_intent: Optional[str] = None) -> str:
    text = (message or "").strip()
    if not text:
        return "help"
    for intent, pattern in _INTENT_PATTERNS:
        if pattern.search(text):
            return intent
    if previous_intent and len(text.split()) <= 3:
        return previous_intent
    return "help"


def _role_suggestions(role: str) -> List[str]:
    if role == UserRole.DONOR.value:
        return [
            "Show my donations",
            "What requests are pending?",
            "How does NGO matching work?",
        ]
    if role == UserRole.NGO.value:
        return [
            "Browse available food",
            "Show my pending requests",
            "What deliveries are incoming?",
        ]
    if role == UserRole.VOLUNTEER.value:
        return [
            "Show open pickup tasks",
            "What deliveries are assigned to me?",
            "How do delivery updates work?",
        ]
    return [
        "Show platform summary",
        "How many NGOs are pending verification?",
        "How does NGO matching work?",
    ]


def _role_quick_actions(role: str) -> List[Dict[str, str]]:
    if role == UserRole.DONOR.value:
        return [
            {"label": "Create Donation", "path": "/donor/donations/new"},
            {"label": "My Donations", "path": "/donor/donations"},
        ]
    if role == UserRole.NGO.value:
        return [
            {"label": "Browse Food", "path": "/ngo/browse"},
            {"label": "My Requests", "path": "/ngo/requests"},
            {"label": "Deliveries", "path": "/ngo/deliveries"},
        ]
    if role == UserRole.VOLUNTEER.value:
        return [
            {"label": "Tasks & Deliveries", "path": "/volunteer/tasks"},
            {"label": "My Profile", "path": "/volunteer/profile"},
        ]
    return [
        {"label": "Pending NGOs", "path": "/admin/ngos/pending"},
        {"label": "Operations Monitor", "path": "/admin/operations"},
    ]


async def answer_chatbot_query(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    message: str,
    previous_intent: Optional[str] = None,
) -> Dict[str, Any]:
    """Answer user questions using real MongoDB Atlas data scoped to JWT role."""
    role = current_user.get("role", UserRole.DONOR.value)
    user_id = current_user["_id"]
    full_name = current_user.get("full_name") or "there"
    intent = _classify_intent(message, previous_intent)

    reply = ""
    quick_actions = _role_quick_actions(role)
    suggestions = _role_suggestions(role)

    if intent == "matching_logic":
        reply = (
            "EcoShare AI uses a transparent rule-based matching engine (rule_based_v1, not a trained ML model). "
            "It scores compatibility from 0 to 100 using geographic distance (Haversine km when latitude/longitude are saved) "
            "or city match, food category alignment, storage compatibility, NGO daily capacity, and expiry/request urgency."
        )
    elif intent == "food_safety":
        reply = (
            "Only safe, untouched surplus food should be listed. Donors record preparation/availability time, expiry time, "
            "and storage requirements (Ambient, Refrigerated, or Frozen). Expired donations are automatically blocked from NGO requests, "
            "and NGOs confirm received quantity and condition upon delivery."
        )
    elif intent == "verification":
        if role == UserRole.NGO.value:
            ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
            v_status = (ngo_profile or {}).get("verification_status", NGOVerificationStatus.PENDING.value)
            reply = (
                f"Your NGO verification status in MongoDB is currently {v_status}. "
                "Only APPROVED NGOs can browse live donations and submit food requests."
            )
            quick_actions = [{"label": "Verification Status", "path": "/ngo/verification"}]
        else:
            pending_ngos = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(
                {"verification_status": NGOVerificationStatus.PENDING.value}
            )
            approved_ngos = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(
                {"verification_status": NGOVerificationStatus.APPROVED.value}
            )
            reply = (
                f"Platform verification status: {approved_ngos} approved NGO(s) and {pending_ngos} pending review. "
                "Only administrators can approve, reject (with a reason), or suspend NGO accounts."
            )
    elif intent == "my_donations" and role == UserRole.DONOR.value:
        total = await db[COLLECTIONS["DONATIONS"]].count_documents({"donor_user_id": user_id})
        active = await db[COLLECTIONS["DONATIONS"]].count_documents(
            {
                "donor_user_id": user_id,
                "status": {
                    "$in": [
                        DonationStatus.AVAILABLE.value,
                        DonationStatus.REQUESTED.value,
                        DonationStatus.PARTIALLY_ALLOCATED.value,
                        DonationStatus.ALLOCATED.value,
                    ]
                },
            }
        )
        completed = await db[COLLECTIONS["DONATIONS"]].count_documents(
            {"donor_user_id": user_id, "status": DonationStatus.COMPLETED.value}
        )
        latest = await db[COLLECTIONS["DONATIONS"]].find_one(
            {"donor_user_id": user_id}, sort=[("created_at", -1)]
        )
        latest_note = (
            f" Latest listing: '{latest['food_name']}' ({latest.get('remaining_quantity', 0)} {latest.get('unit', '')} remaining, status {latest['status']})."
            if latest
            else ""
        )
        reply = (
            f"You have {total} total donation(s) in MongoDB: {active} active and {completed} completed.{latest_note}"
        )
    elif intent in {"available_donations", "my_donations"} and role == UserRole.NGO.value:
        ngo_profile = await db[COLLECTIONS["NGO_PROFILES"]].find_one({"user_id": user_id})
        v_status = (ngo_profile or {}).get("verification_status", NGOVerificationStatus.PENDING.value)
        if v_status != NGOVerificationStatus.APPROVED.value:
            reply = (
                f"Your NGO account is currently {v_status}. Once an administrator approves your organization, "
                "you can browse available surplus food and submit requests."
            )
        else:
            open_count = await db[COLLECTIONS["DONATIONS"]].count_documents(
                {
                    "status": {
                        "$in": [
                            DonationStatus.AVAILABLE.value,
                            DonationStatus.REQUESTED.value,
                            DonationStatus.PARTIALLY_ALLOCATED.value,
                        ]
                    },
                    "remaining_quantity": {"$gt": 0},
                    "expires_at": {"$gt": utc_now()},
                }
            )
            reply = f"There are currently {open_count} open food donation(s) available for approved NGOs to request."
    elif intent == "requests_status":
        if role == UserRole.DONOR.value:
            donor_donations = [
                d["_id"]
                async for d in db[COLLECTIONS["DONATIONS"]].find({"donor_user_id": user_id}, {"_id": 1})
            ]
            pending_reqs = (
                await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                    {"donation_id": {"$in": donor_donations}, "status": RequestStatus.PENDING.value}
                )
                if donor_donations
                else 0
            )
            approved_reqs = (
                await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                    {"donation_id": {"$in": donor_donations}, "status": RequestStatus.APPROVED.value}
                )
                if donor_donations
                else 0
            )
            reply = (
                f"Across your donations, you have {pending_reqs} pending NGO request(s) awaiting review and {approved_reqs} approved request(s)."
            )
        elif role == UserRole.NGO.value:
            pending_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"ngo_user_id": user_id, "status": RequestStatus.PENDING.value}
            )
            approved_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"ngo_user_id": user_id, "status": RequestStatus.APPROVED.value}
            )
            reply = f"Your NGO has {pending_reqs} pending request(s) and {approved_reqs} approved request(s)."
        else:
            total_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents({})
            pending_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"status": RequestStatus.PENDING.value}
            )
            reply = f"Platform-wide food requests: {total_reqs} total ({pending_reqs} pending)."
    elif intent == "deliveries_tasks":
        if role == UserRole.VOLUNTEER.value:
            open_pool = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
                {
                    "volunteer_user_id": None,
                    "delivery_status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
                }
            )
            my_active = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
                {
                    "volunteer_user_id": user_id,
                    "delivery_status": {
                        "$in": [
                            DeliveryLifecycleStatus.ASSIGNED.value,
                            DeliveryLifecycleStatus.ACCEPTED.value,
                            DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
                            DeliveryLifecycleStatus.PICKED_UP.value,
                            DeliveryLifecycleStatus.IN_TRANSIT.value,
                        ]
                    },
                }
            )
            my_done = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
                {
                    "volunteer_user_id": user_id,
                    "delivery_status": {
                        "$in": [
                            DeliveryLifecycleStatus.DELIVERED.value,
                            DeliveryLifecycleStatus.RECEIVED.value,
                            DeliveryLifecycleStatus.DISTRIBUTED.value,
                        ]
                    },
                }
            )
            reply = (
                f"There are {open_pool} open pickup task(s) available to accept, {my_active} active delivery task(s) assigned to you, "
                f"and {my_done} completed delivery/deliveries."
            )
        elif role == UserRole.NGO.value:
            incoming = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
                {
                    "ngo_user_id": user_id,
                    "delivery_status": {
                        "$in": [
                            DeliveryLifecycleStatus.ASSIGNED.value,
                            DeliveryLifecycleStatus.ACCEPTED.value,
                            DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
                            DeliveryLifecycleStatus.PICKED_UP.value,
                            DeliveryLifecycleStatus.IN_TRANSIT.value,
                            DeliveryLifecycleStatus.DELIVERED.value,
                        ]
                    },
                }
            )
            reply = f"Your NGO currently has {incoming} incoming or delivered shipment(s) tracked in MongoDB."
        elif role == UserRole.DONOR.value:
            active_deliveries = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents(
                {
                    "donor_user_id": user_id,
                    "delivery_status": {
                        "$nin": [
                            DeliveryLifecycleStatus.CANCELLED.value,
                            DeliveryLifecycleStatus.FAILED.value,
                        ]
                    },
                }
            )
            reply = f"You have {active_deliveries} volunteer delivery task(s) linked to your allocated donations."
        else:
            total_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents({})
            reply = f"There are {total_tasks} total volunteer delivery task(s) recorded across the platform."
    elif intent == "admin_overview":
        if role == UserRole.ADMIN.value:
            users_cnt = await db[COLLECTIONS["USERS"]].count_documents({})
            donations_cnt = await db[COLLECTIONS["DONATIONS"]].count_documents({})
            pending_ngos = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(
                {"verification_status": NGOVerificationStatus.PENDING.value}
            )
            deliveries_cnt = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents({})
            reply = (
                f"Live platform totals: {users_cnt} registered user(s), {pending_ngos} pending NGO application(s), "
                f"{donations_cnt} donation(s), and {deliveries_cnt} delivery task(s)."
            )
        else:
            reply = (
                "Platform-wide user and audit statistics are restricted to Administrators. "
                "I can look up your own account's donations, requests, or tasks."
            )
    elif intent in {"greeting", "workflow", "help"}:
        reply = (
            f"Hello {full_name}! You are signed in as {role}. "
            "I can query your live EcoShare AI records in MongoDB Atlas or explain our donation, "
            "NGO approval, rule-based matching, and volunteer delivery workflows."
        )
    else:
        reply = (
            f"I'm EcoBot, connected to your {role} workspace. "
            "Ask me about your donations, NGO requests, volunteer pickup tasks, NGO verification, or rule-based matching."
        )

    return {
        "reply": reply,
        "intent": intent,
        "role": role,
        "suggestions": suggestions,
        "quick_actions": quick_actions,
        "timestamp": utc_now().isoformat(),
    }
