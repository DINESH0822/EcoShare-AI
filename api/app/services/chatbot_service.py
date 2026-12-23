"""Role-aware EcoBot assistant service backed by real MongoDB Atlas queries."""

import re
from typing import Any, Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.collections import COLLECTIONS
from app.ml import forecaster
from app.models.common import NGOVerificationStatus, UserRole, utc_now
from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DonationStatus,
    RequestStatus,
)

_INTENT_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("greeting", re.compile(r"^(hi|hello|hey|good morning|good afternoon|good evening)\b", re.I)),
    ("demand_forecast", re.compile(r"\b(forecast|demand|predict(ion|ed)?|7[- ]?day|next week|stage 8)\b", re.I)),
    ("live_tracking", re.compile(r"\b(live tracking|live gps|track(ing)?|scooter|gps|eta|picker|where is)\b", re.I)),
    ("approval_help", re.compile(r"\b(who approves|how (do i|to) approve|approv(e|al) process)\b", re.I)),
    ("matching_logic", re.compile(r"\b(matching|match score|recommend(ed|ation)?|rule[- ]based|algorithm)\b", re.I)),
    ("food_safety", re.compile(r"\b(food safety|safe food|storage|refrigerat|frozen|expir(y|ing)|spoiled)\b", re.I)),
    ("verification", re.compile(r"\b(verif(y|ication)|approved ngo|pending ngo|reject)\b", re.I)),
    ("deliveries_tasks", re.compile(r"\b(deliver(y|ies)|pickup|task|tasks|volunteer|transit|route|assignment)\b", re.I)),
    ("requests_status", re.compile(r"\b(request|requests|claim|claims|allocat(e|ion)|pending)\b", re.I)),
    ("available_donations", re.compile(r"\b(available|browse|nearby|find food|surplus food)\b", re.I)),
    ("my_donations", re.compile(r"\b(my donations?|donations?|listings?|food i (posted|shared))\b", re.I)),
    ("admin_overview", re.compile(r"\b(platform|stats|summary|users|overview|total|metrics|ngos?)\b", re.I)),
    ("workflow", re.compile(r"\b(how (do i|does|to)|workflow|lifecycle|steps|guide|help)\b", re.I)),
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
            "Check live GPS tracking",
        ]
    if role == UserRole.NGO.value:
        return [
            "Show my pending requests",
            "Show 7-day demand forecast",
            "What deliveries are incoming?",
        ]
    if role == UserRole.VOLUNTEER.value:
        return [
            "Show open pickup tasks",
            "What deliveries are assigned to me?",
            "Check live GPS tracking",
        ]
    return [
        "Show platform summary",
        "Show 7-day demand forecast",
        "How many NGOs are pending verification?",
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
        {"label": "Admin Console", "path": "/admin/dashboard"},
    ]


def _role_alloc_filter(role: str, user_id: Any) -> Dict[str, Any]:
    if role == UserRole.DONOR.value:
        return {"donor_user_id": user_id}
    if role == UserRole.NGO.value:
        return {"ngo_user_id": user_id}
    if role == UserRole.VOLUNTEER.value:
        return {"volunteer_user_id": user_id}
    return {}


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

    if intent == "demand_forecast":
        if role in {UserRole.NGO.value, UserRole.ADMIN.value}:
            try:
                summary = await forecaster.forecast_summary(db, current_user)
                if role == UserRole.NGO.value and summary["ngo_forecasts"]:
                    item = summary["ngo_forecasts"][0]
                    reply = (
                        f"Your NGO's predicted next-7-day demand is {item['predicted_7d_total_kg']} kg "
                        f"(~{item['predicted_7d_total_meals']} meals), priority {item['priority_tier']} "
                        f"({item['priority_score']}/100), top needed category: {item['top_category'].replace('_', ' ')}. "
                        f"Data status: {item['data_availability_status'].replace('_', ' ')}."
                    )
                    quick_actions = [{"label": "NGO Dashboard", "path": "/ngo/dashboard"}]
                else:
                    top_cat = (
                        summary["top_needed_categories"][0]["label"]
                        if summary["top_needed_categories"]
                        else "Cooked Meals"
                    )
                    reply = (
                        f"Platform 7-day demand forecast across {summary['total_ngos_evaluated']} NGO(s): "
                        f"{summary['platform_predicted_7d_total_kg']} kg (~{summary['platform_predicted_7d_total_meals']} meals). "
                        f"Top needed category: {top_cat}. High-priority NGOs: {summary['high_priority_ngos_count']}."
                    )
                    quick_actions = [{"label": "Admin Forecast", "path": "/admin/dashboard"}]
            except Exception:
                reply = (
                    "Stage 8 demand forecasting uses GradientBoostingRegressor trained on 27 leak-free features. "
                    "Open your NGO or Admin Dashboard to view the 7-day demand forecast and model metrics."
                )
        else:
            report = forecaster.get_model_metrics_report()
            test_m = report["selected_model_test_metrics"]
            reply = (
                f"EcoShare AI forecasts 7-day NGO food demand using {report['selected_model']} "
                f"(Test MAE: {test_m['mae_kg_per_7d']} kg/7d, RMSE: {test_m['rmse_kg_per_7d']} kg/7d). "
                "Detailed per-NGO forecasts are scoped to each NGO and Platform Administrators."
            )
    elif intent == "live_tracking":
        active_statuses = [
            DeliveryLifecycleStatus.ASSIGNED.value,
            DeliveryLifecycleStatus.ACCEPTED.value,
            DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
            DeliveryLifecycleStatus.PICKED_UP.value,
            DeliveryLifecycleStatus.IN_TRANSIT.value,
        ]
        alloc_query: Dict[str, Any] = {**_role_alloc_filter(role, user_id), "status": {"$in": active_statuses}}
        active_allocs = await db[COLLECTIONS["ALLOCATIONS"]].find(alloc_query).sort("updated_at", -1).limit(5).to_list(5)
        if active_allocs:
            alloc_ids = [a["_id"] for a in active_allocs]
            live_gps_count = await db[COLLECTIONS["DELIVERY_RECORDS"]].count_documents(
                {"allocation_id": {"$in": alloc_ids}, "tracking_active": True}
            )
            sample = active_allocs[0]
            reply = (
                f"You have {len(active_allocs)} active delivery allocation(s) right now ({live_gps_count} streaming live GPS). "
                f"Latest: {sample.get('food_name')} ({sample.get('allocated_quantity')} {sample.get('unit')}) for {sample.get('ngo_name')}, "
                f"status {sample.get('status')}. Open tracking to view the live scooter marker, road route, ETA, and throughput."
            )
        else:
            reply = (
                "No deliveries are currently in active transit for your scope. Once a volunteer accepts a task and clicks "
                "'Start Live GPS', the scooter pin, OSRM route, ETA, and throughput appear in real time."
            )
    elif intent == "approval_help":
        reply = (
            "NGO food requests are approved ONLY by the Donor who created that donation (not by Admin). "
            "The Donor signs in, opens Donations -> clicks the food listing -> scrolls to 'Incoming NGO Requests' -> clicks Approve. "
            "Admin only approves NGO organization registration/verification."
        )
    elif intent == "matching_logic":
        reply = (
            "EcoShare AI uses a transparent rule-based matching engine (rule_based_v1, not a trained ML model). "
            "It scores compatibility from 0 to 100 using geographic distance (Haversine km when latitude/longitude are saved) "
            "or city match, food category alignment, storage compatibility, NGO daily capacity, and expiry/request urgency."
        )
    elif intent == "food_safety":
        reply = (
            "Only safe, untouched surplus food should be listed. Donors record preparation/availability time, expiry time, "
            "and storage requirements (Ambient, Refrigerated, Frozen, or Hot Hold). Expired donations are automatically blocked from NGO requests, "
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
                        DonationStatus.PICKUP_SCHEDULED.value,
                        DonationStatus.PICKED_UP.value,
                        DonationStatus.IN_TRANSIT.value,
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
            open_docs = await db[COLLECTIONS["DONATIONS"]].find(
                {
                    "status": {
                        "$in": [
                            DonationStatus.AVAILABLE.value,
                            DonationStatus.REQUESTED.value,
                            DonationStatus.PARTIALLY_ALLOCATED.value,
                            DonationStatus.PICKUP_SCHEDULED.value,
                            DonationStatus.PICKED_UP.value,
                            DonationStatus.IN_TRANSIT.value,
                            DonationStatus.DELIVERED.value,
                        ]
                    },
                    "remaining_quantity": {"$gt": 0},
                    "expires_at": {"$gt": utc_now()},
                }
            ).sort("created_at", -1).limit(3).to_list(3)
            open_count = await db[COLLECTIONS["DONATIONS"]].count_documents(
                {
                    "status": {
                        "$in": [
                            DonationStatus.AVAILABLE.value,
                            DonationStatus.REQUESTED.value,
                            DonationStatus.PARTIALLY_ALLOCATED.value,
                            DonationStatus.PICKUP_SCHEDULED.value,
                            DonationStatus.PICKED_UP.value,
                            DonationStatus.IN_TRANSIT.value,
                            DonationStatus.DELIVERED.value,
                        ]
                    },
                    "remaining_quantity": {"$gt": 0},
                    "expires_at": {"$gt": utc_now()},
                }
            )
            preview = ", ".join(
                f"{d.get('food_name')} ({d.get('remaining_quantity')} {d.get('unit')})"
                for d in open_docs
            )
            reply = (
                f"There are currently {open_count} open food donation(s) available for approved NGOs."
                + (f" Latest: {preview}." if preview else "")
            )
    elif intent == "requests_status":
        if role == UserRole.DONOR.value:
            donor_donations = [
                d["_id"]
                async for d in db[COLLECTIONS["DONATIONS"]].find({"donor_user_id": user_id}, {"_id": 1})
            ]
            pending_list = (
                await db[COLLECTIONS["DONATION_REQUESTS"]]
                .find({"donation_id": {"$in": donor_donations}, "status": RequestStatus.PENDING.value})
                .sort("created_at", -1)
                .limit(3)
                .to_list(3)
                if donor_donations
                else []
            )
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
            sample_txt = (
                " Pending: "
                + ", ".join(f"{r.get('ngo_name')} ({r.get('requested_quantity')})" for r in pending_list)
                + ". Open the donation listing to approve or reject."
                if pending_list
                else ""
            )
            reply = (
                f"Across your donations, you have {pending_reqs} pending NGO request(s) awaiting your approval and {approved_reqs} approved request(s).{sample_txt}"
            )
        elif role == UserRole.NGO.value:
            pending_list = (
                await db[COLLECTIONS["DONATION_REQUESTS"]]
                .find({"ngo_user_id": user_id, "status": RequestStatus.PENDING.value})
                .sort("created_at", -1)
                .limit(3)
                .to_list(3)
            )
            pending_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"ngo_user_id": user_id, "status": RequestStatus.PENDING.value}
            )
            approved_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"ngo_user_id": user_id, "status": RequestStatus.APPROVED.value}
            )
            details = []
            for r in pending_list:
                don = await db[COLLECTIONS["DONATIONS"]].find_one({"_id": r["donation_id"]}, {"food_name": 1, "unit": 1})
                fname = (don or {}).get("food_name", "food item")
                unit = (don or {}).get("unit", "units")
                details.append(f"{r.get('requested_quantity')} {unit} of {fname}")
            extra = (
                f" Pending: {', '.join(details)} — waiting for the Donor who posted each listing to approve it."
                if details
                else ""
            )
            reply = f"Your NGO has {pending_reqs} pending request(s) and {approved_reqs} approved request(s).{extra}"
        else:
            total_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents({})
            pending_reqs = await db[COLLECTIONS["DONATION_REQUESTS"]].count_documents(
                {"status": RequestStatus.PENDING.value}
            )
            reply = f"Platform-wide food requests: {total_reqs} total ({pending_reqs} pending donor approval)."
    elif intent == "deliveries_tasks":
        active_task_statuses = [
            DeliveryLifecycleStatus.ASSIGNED.value,
            DeliveryLifecycleStatus.ACCEPTED.value,
            DeliveryLifecycleStatus.PICKUP_IN_PROGRESS.value,
            DeliveryLifecycleStatus.PICKED_UP.value,
            DeliveryLifecycleStatus.IN_TRANSIT.value,
        ]
        done_task_statuses = [
            DeliveryLifecycleStatus.DELIVERED.value,
            DeliveryLifecycleStatus.RECEIVED.value,
            DeliveryLifecycleStatus.DISTRIBUTED.value,
        ]
        if role == UserRole.VOLUNTEER.value:
            open_pool = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "volunteer_user_id": None,
                    "status": DeliveryLifecycleStatus.ASSIGNMENT_PENDING.value,
                }
            )
            my_active = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "volunteer_user_id": user_id,
                    "status": {"$in": active_task_statuses},
                }
            )
            my_done = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "volunteer_user_id": user_id,
                    "status": {"$in": done_task_statuses},
                }
            )
            reply = (
                f"There are {open_pool} open pickup task(s) available to accept, {my_active} active delivery task(s) assigned to you, "
                f"and {my_done} completed delivery/deliveries."
            )
        elif role == UserRole.NGO.value:
            incoming = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "ngo_user_id": user_id,
                    "status": {"$in": active_task_statuses + [DeliveryLifecycleStatus.DELIVERED.value]},
                }
            )
            awaiting_receipt = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "ngo_user_id": user_id,
                    "status": DeliveryLifecycleStatus.DELIVERED.value,
                }
            )
            reply = (
                f"Your NGO currently has {incoming} incoming or delivered shipment(s) in MongoDB"
                + (f" ({awaiting_receipt} awaiting your receipt confirmation)." if awaiting_receipt else ".")
            )
        elif role == UserRole.DONOR.value:
            active_deliveries = await db[COLLECTIONS["ALLOCATIONS"]].count_documents(
                {
                    "donor_user_id": user_id,
                    "status": {
                        "$nin": [
                            DeliveryLifecycleStatus.CANCELLED.value,
                            DeliveryLifecycleStatus.FAILED.value,
                        ]
                    },
                }
            )
            reply = f"You have {active_deliveries} allocation/delivery record(s) linked to your donations."
        else:
            total_allocs = await db[COLLECTIONS["ALLOCATIONS"]].count_documents({})
            total_tasks = await db[COLLECTIONS["VOLUNTEER_TASKS"]].count_documents({})
            reply = f"There are {total_allocs} food allocation(s) and {total_tasks} assigned volunteer task(s) across the platform."
    elif intent == "admin_overview":
        if role == UserRole.ADMIN.value:
            users_cnt = await db[COLLECTIONS["USERS"]].count_documents({})
            donations_cnt = await db[COLLECTIONS["DONATIONS"]].count_documents({})
            pending_ngos = await db[COLLECTIONS["NGO_PROFILES"]].count_documents(
                {"verification_status": NGOVerificationStatus.PENDING.value}
            )
            allocs_cnt = await db[COLLECTIONS["ALLOCATIONS"]].count_documents({})
            reply = (
                f"Live platform totals: {users_cnt} registered user(s), {pending_ngos} pending NGO application(s), "
                f"{donations_cnt} donation(s), and {allocs_cnt} allocation/delivery record(s)."
            )
        else:
            reply = (
                "Platform-wide user and audit statistics are restricted to Administrators. "
                "I can look up your own account's donations, requests, forecasts, or delivery tasks."
            )
    elif intent in {"greeting", "workflow", "help"}:
        reply = (
            f"Hello {full_name}! You are signed in as {role}. "
            "I can check your live MongoDB donations, pending requests, volunteer tasks, live GPS tracking status, "
            "and 7-day AI demand forecasts, or guide you on approvals and deliveries."
        )
    else:
        reply = (
            f"I'm EcoBot, connected to your {role} workspace. "
            "Ask me about your donations, NGO requests, approvals, volunteer pickup tasks, live GPS tracking, or AI demand forecasts."
        )

    return {
        "reply": reply,
        "intent": intent,
        "role": role,
        "suggestions": suggestions,
        "quick_actions": quick_actions,
        "timestamp": utc_now().isoformat(),
    }
