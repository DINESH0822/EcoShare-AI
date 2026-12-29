"""Context-aware EcoBot assistant orchestrator with OpenAI-compatible tool calling,
MongoDB multi-turn session isolation, SSE streaming, and deterministic fallback."""

from __future__ import annotations

import json
import logging
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.core.exceptions import BadRequestException, ForbiddenException
from app.db.collections import COLLECTIONS
from app.ml import forecaster
from app.models.common import NGOVerificationStatus, UserRole, utc_now
from app.models.redistribution import (
    DeliveryLifecycleStatus,
    DonationStatus,
    RequestStatus,
)
from app.services import chatbot_actions, chatbot_tools, llm_client
from app.services.chatbot_prompts import build_system_prompt

logger = logging.getLogger(__name__)

_MAX_HISTORY_TURNS = 10
_MAX_TOOL_ROUNDS = 3

_INTENT_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("greeting", re.compile(r"^(hi|hello|hey|good morning|good afternoon|good evening)\b", re.I)),
    (
        "action_proposal",
        re.compile(
            r"(?:\b(?:set|change|update|switch|mark)\s+(?:my\s+)?availability\b"
            r"|\b(?:approve|reject|decline)\s+(?:the\s+)?(?:latest\s+|next\s+|pending\s+)?(?:ngo\s+)?request(?:\s+[a-f0-9]{24})?\b"
            r"|\b(?:accept|claim)\s+(?:the\s+|an?\s+)?(?:latest\s+|next\s+|open\s+)?(?:pickup|delivery\s+task|task)(?:\s+[a-f0-9]{24})?\b"
            r"|\b(?:submit|create)\s+(?:a\s+)?(?:food\s+)?request(?:\s+(?:for\s+)?(?:donation\s+)?[a-f0-9]{24})?\b"
            r"|\brequest\s+(?:food\s+|donation\s+)[a-f0-9]{24}\b)",
            re.I,
        ),
    ),
    ("demand_forecast", re.compile(r"\b(forecast|demand|predict(ion|ed)?|7[- ]?day|next week|stage 8)\b", re.I)),
    ("live_tracking", re.compile(r"\b(live tracking|live gps|track(ing)?|scooter|gps|eta|picker|where is)\b", re.I)),
    ("approval_help", re.compile(r"\b(who approves|how (do i|to) approve|approv(e|al) process)\b", re.I)),
    ("matching_logic", re.compile(r"\b(matching|match score|recommend(ed|ation)?|rule[- ]based|algorithm)\b", re.I)),
    ("food_safety", re.compile(r"\b(food safety|safe food|storage|refrigerat|frozen|expir(y|ing)|spoiled)\b", re.I)),
    ("verification", re.compile(r"\b(verif(y|ication)|approved ngo|pending ngo|reject)\b", re.I)),
    ("deliveries_tasks", re.compile(r"\b(deliver(y|ies)|pickup|task|tasks|volunteer|transit|route|assignment|delay(ed)?)\b", re.I)),
    ("requests_status", re.compile(r"\b(request|requests|claim|claims|allocat(e|ion)|pending)\b", re.I)),
    ("available_donations", re.compile(r"\b(available|browse|nearby|find food|surplus food|categor(y|ies))\b", re.I)),
    ("my_donations", re.compile(r"\b(my donations?|donations?|listings?|food i (posted|shared)|urgent)\b", re.I)),
    ("admin_overview", re.compile(r"\b(platform|stats|summary|users|overview|total|metrics|ngos?)\b", re.I)),
    ("workflow", re.compile(r"\b(how (do i|does|to)|workflow|lifecycle|steps|guide|help)\b", re.I)),
]

_FOLLOWUP_PATTERN = re.compile(
    r"\b(ones|them|those|that|which|more|detail|details|next|why|status|remaining)\b", re.I
)


def _classify_intent(message: str, previous_intent: Optional[str] = None) -> str:
    text = (message or "").strip()
    if not text:
        return "help"
    for intent, pattern in _INTENT_PATTERNS:
        if pattern.search(text):
            return intent
    if previous_intent and (len(text.split()) <= 6 or _FOLLOWUP_PATTERN.search(text)):
        return previous_intent
    return "help"


def _role_suggestions(role: str, intent: Optional[str] = None) -> List[str]:
    if role == UserRole.DONOR.value:
        if intent == "my_donations":
            return [
                "Which ones are urgent?",
                "What requests are pending?",
                "What should I do next?",
            ]
        return [
            "Show my donations",
            "What requests are pending?",
            "Check live GPS tracking",
        ]
    if role == UserRole.NGO.value:
        if intent == "available_donations":
            return [
                "Summarize available food by category",
                "Show my pending requests",
                "Show 7-day demand forecast",
            ]
        return [
            "Browse available food",
            "Show my pending requests",
            "Show 7-day demand forecast",
        ]
    if role == UserRole.VOLUNTEER.value:
        return [
            "Show open pickup tasks",
            "What deliveries are assigned to me?",
            "Check live GPS tracking",
        ]
    return [
        "Show platform summary",
        "How many NGOs are pending verification?",
        "Show 7-day demand forecast",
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


def _redact_sensitive_leaks(text: str) -> str:
    cfg = get_settings()
    cleaned = text or ""
    for key in cfg.llm_all_keys:
        if len(key) >= 8 and key in cleaned:
            cleaned = cleaned.replace(key, "[REDACTED]")
    cleaned = re.sub(r"mongodb(\+srv)?://[^\s`\"']+", "[REDACTED_DB_URI]", cleaned, flags=re.I)
    return cleaned.strip()


async def _resolve_session(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Get or create an active chat_session strictly scoped to (user_id, role)."""
    user_id = current_user["_id"]
    role = str(current_user.get("role") or UserRole.DONOR.value)
    now = utc_now()

    if session_id:
        if not ObjectId.is_valid(session_id):
            raise BadRequestException("Invalid chat session ID.")
        doc = await db[COLLECTIONS["CHAT_SESSIONS"]].find_one({"_id": ObjectId(session_id)})
        if doc:
            if doc.get("user_id") != user_id or doc.get("role") != role:
                raise ForbiddenException("You are not authorized to access this conversation session.")
            return doc

    active = await db[COLLECTIONS["CHAT_SESSIONS"]].find_one(
        {"user_id": user_id, "role": role, "is_active": True},
        sort=[("updated_at", -1)],
    )
    if active:
        return active

    new_doc = {
        "user_id": user_id,
        "role": role,
        "is_active": True,
        "last_intent": None,
        "created_at": now,
        "updated_at": now,
    }
    res = await db[COLLECTIONS["CHAT_SESSIONS"]].insert_one(new_doc)
    new_doc["_id"] = res.inserted_id
    return new_doc


async def _load_recent_messages(
    db: AsyncIOMotorDatabase,
    session_oid: ObjectId,
    user_id: ObjectId,
    limit: int = _MAX_HISTORY_TURNS,
) -> List[Dict[str, Any]]:
    docs = (
        await db[COLLECTIONS["CHAT_MESSAGES"]]
        .find({"session_id": session_oid, "user_id": user_id})
        .sort("created_at", -1)
        .limit(limit)
        .to_list(limit)
    )
    docs.reverse()
    return docs


async def _persist_turn(
    db: AsyncIOMotorDatabase,
    *,
    session_doc: Dict[str, Any],
    user_id: ObjectId,
    role: str,
    user_text: str,
    bot_text: str,
    intent: str,
    mode: str,
    model_name: Optional[str],
    tools_used: List[str],
    suggestions: List[str],
    quick_actions: List[Dict[str, str]],
    action_proposal: Optional[Dict[str, Any]] = None,
) -> str:
    now = utc_now()
    session_oid = session_doc["_id"]
    proposal_oid = (
        ObjectId(action_proposal["id"])
        if action_proposal and ObjectId.is_valid(str(action_proposal.get("id") or ""))
        else None
    )
    docs = [
        {
            "session_id": session_oid,
            "user_id": user_id,
            "role": role,
            "sender": "user",
            "content": user_text,
            "created_at": now,
        },
        {
            "session_id": session_oid,
            "user_id": user_id,
            "role": role,
            "sender": "assistant",
            "content": bot_text,
            "intent": intent,
            "mode": mode,
            "model": model_name,
            "tools_used": tools_used,
            "suggestions": suggestions,
            "quick_actions": quick_actions,
            "action_proposal_id": proposal_oid,
            "action_proposal": action_proposal,
            "created_at": utc_now(),
        },
    ]
    await db[COLLECTIONS["CHAT_MESSAGES"]].insert_many(docs)
    await db[COLLECTIONS["CHAT_SESSIONS"]].update_one(
        {"_id": session_oid},
        {"$set": {"last_intent": intent, "updated_at": utc_now()}},
    )
    return now.isoformat()


async def get_current_session_history(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
) -> Dict[str, Any]:
    """Return active conversation thread for the authenticated user and role."""
    session_doc = await _resolve_session(db, current_user)
    rows = await _load_recent_messages(db, session_doc["_id"], current_user["_id"], limit=30)
    prop_oids = [
        r["action_proposal_id"]
        for r in rows
        if isinstance(r.get("action_proposal_id"), ObjectId)
    ]
    live_proposals: Dict[str, Dict[str, Any]] = {}
    if prop_oids:
        async for prop in db[COLLECTIONS["AGENT_ACTION_PROPOSALS"]].find(
            {"_id": {"$in": prop_oids}, "user_id": current_user["_id"]}
        ):
            serialized = chatbot_actions.serialize_proposal(prop)
            if serialized:
                live_proposals[serialized["id"]] = serialized

    messages = []
    for r in rows:
        prop_snap = r.get("action_proposal")
        prop_id = str(r["action_proposal_id"]) if r.get("action_proposal_id") else None
        resolved_prop = live_proposals.get(prop_id) if prop_id and prop_id in live_proposals else prop_snap
        messages.append(
            {
                "id": str(r["_id"]),
                "sender": "user" if r.get("sender") == "user" else "bot",
                "text": r.get("content", ""),
                "intent": r.get("intent"),
                "mode": r.get("mode"),
                "model": r.get("model"),
                "tools_used": r.get("tools_used") or [],
                "suggestions": r.get("suggestions") or [],
                "quick_actions": r.get("quick_actions") or [],
                "action_proposal": resolved_prop,
                "timestamp": r["created_at"].isoformat() if r.get("created_at") else utc_now().isoformat(),
            }
        )
    return {
        "session_id": str(session_doc["_id"]),
        "role": str(current_user.get("role")),
        "llm_configured": llm_client.is_llm_configured(),
        "messages": messages,
    }


async def reset_chat_session(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
) -> Dict[str, Any]:
    """Deactivate current active chat session and initialize a clean session."""
    now = utc_now()
    user_id = current_user["_id"]
    role = str(current_user.get("role") or UserRole.DONOR.value)
    await db[COLLECTIONS["CHAT_SESSIONS"]].update_many(
        {"user_id": user_id, "role": role, "is_active": True},
        {"$set": {"is_active": False, "updated_at": now}},
    )
    fresh = await _resolve_session(db, current_user)
    return {
        "session_id": str(fresh["_id"]),
        "role": role,
        "llm_configured": llm_client.is_llm_configured(),
        "messages": [],
    }


async def _build_deterministic_reply(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    message: str,
    intent: str,
) -> Tuple[str, List[str], List[Dict[str, str]], List[str], Optional[Dict[str, Any]]]:
    """Role-scoped deterministic contextual engine backed by live Phase 4 data tools."""
    role = str(current_user.get("role") or UserRole.DONOR.value)
    full_name = current_user.get("full_name") or "there"
    lower_msg = message.lower()

    quick_actions = _role_quick_actions(role)
    suggestions = _role_suggestions(role, intent)
    tools_used: List[str] = []
    action_proposal: Optional[Dict[str, Any]] = None
    reply = ""

    if intent == "action_proposal":
        oid_match = re.search(r"\b([a-f0-9]{24})\b", message, re.I)
        explicit_id = oid_match.group(1) if oid_match else None

        if role == UserRole.VOLUNTEER.value and "availability" in lower_msg:
            target_avail = (
                "UNAVAILABLE"
                if "unavailable" in lower_msg
                else ("BUSY" if "busy" in lower_msg else "AVAILABLE")
            )
            res = await chatbot_tools.execute_tool_call(
                db, current_user, "propose_set_volunteer_availability", {"availability_status": target_avail}
            )
            tools_used.append("propose_set_volunteer_availability")
            action_proposal = res.get("action_proposal")
            reply = (
                f"Confirmation required: **{action_proposal['summary']}** Click **Confirm Action** below to apply."
                if action_proposal
                else str(res.get("error") or "Could not prepare availability change.")
            )
        elif role == UserRole.VOLUNTEER.value and any(w in lower_msg for w in ("accept", "claim", "pickup", "task")):
            alloc_id = explicit_id
            if not alloc_id:
                open_res = await chatbot_tools.execute_tool_call(
                    db, current_user, "list_open_pickup_tasks", {"limit": 1}
                )
                tools_used.append("list_open_pickup_tasks")
                tasks = open_res.get("open_tasks") or []
                alloc_id = tasks[0].get("allocation_id") if tasks else None
            if not alloc_id:
                reply = "There are no unassigned pickup tasks available to propose right now."
            else:
                res = await chatbot_tools.execute_tool_call(
                    db, current_user, "propose_accept_volunteer_task", {"allocation_id": alloc_id}
                )
                tools_used.append("propose_accept_volunteer_task")
                action_proposal = res.get("action_proposal")
                reply = (
                    f"Confirmation required: **{action_proposal['summary']}** Click **Confirm Action** below to claim it."
                    if action_proposal
                    else str(res.get("error") or "Could not propose task acceptance.")
                )
        elif role == UserRole.DONOR.value and any(w in lower_msg for w in ("approve", "reject", "decline")):
            is_reject = "reject" in lower_msg or "decline" in lower_msg
            req_id = explicit_id
            if not req_id:
                pending_res = await chatbot_tools.execute_tool_call(
                    db, current_user, "get_pending_ngo_requests_for_my_donations", {}
                )
                tools_used.append("get_pending_ngo_requests_for_my_donations")
                pending = pending_res.get("pending_requests") or []
                req_id = (
                    (pending[0].get("request_id") or pending[0].get("id"))
                    if pending
                    else None
                )
            if not req_id:
                reply = "You have no pending NGO food requests awaiting action right now."
            else:
                tool_name = "propose_reject_request" if is_reject else "propose_approve_request"
                res = await chatbot_tools.execute_tool_call(
                    db, current_user, tool_name, {"request_id": req_id}
                )
                tools_used.append(tool_name)
                action_proposal = res.get("action_proposal")
                reply = (
                    f"Confirmation required: **{action_proposal['summary']}** Review details below and click **Confirm Action**."
                    if action_proposal
                    else str(res.get("error") or "Could not prepare request action.")
                )
        elif role == UserRole.NGO.value and "request" in lower_msg:
            don_id = explicit_id
            if not don_id:
                avail_res = await chatbot_tools.execute_tool_call(
                    db, current_user, "browse_available_food", {"limit": 1}
                )
                tools_used.append("browse_available_food")
                if not avail_res.get("approved"):
                    reply = str(avail_res.get("message") or "Admin NGO approval is required before requesting food.")
                else:
                    donations = avail_res.get("donations") or []
                    don_id = donations[0].get("id") if donations else None
            if not reply and not don_id:
                reply = "No open surplus food donations are currently available to request."
            elif don_id:
                res = await chatbot_tools.execute_tool_call(
                    db, current_user, "propose_create_food_request", {"donation_id": don_id}
                )
                tools_used.append("propose_create_food_request")
                action_proposal = res.get("action_proposal")
                reply = (
                    f"Confirmation required: **{action_proposal['summary']}** Click **Confirm Action** below to submit."
                    if action_proposal
                    else str(res.get("error") or "Could not prepare food request.")
                )
        else:
            reply = f"That action is not permitted for your signed-in role ({role}). Use your role dashboard controls or ask what operations you can perform."

    elif intent == "demand_forecast":
        if role in {UserRole.NGO.value, UserRole.ADMIN.value}:
            try:
                tool_name = "get_ngo_demand_forecast" if role == UserRole.NGO.value else "get_platform_demand_forecast_summary"
                summary = await chatbot_tools.execute_tool_call(db, current_user, tool_name, {})
                tools_used.append(tool_name)
                if role == UserRole.NGO.value and summary.get("ngo_forecasts"):
                    item = summary["ngo_forecasts"][0]
                    reply = (
                        f"Your NGO's predicted next-7-day demand is **{item['predicted_7d_total_kg']} kg** "
                        f"(~{item['predicted_7d_total_meals']} meals), priority **{item['priority_tier']}** "
                        f"({item['priority_score']}/100), top needed category: {item['top_category'].replace('_', ' ')}. "
                        f"Data status: {item['data_availability_status'].replace('_', ' ')}."
                    )
                    quick_actions = [{"label": "NGO Dashboard", "path": "/ngo/dashboard"}]
                elif summary.get("platform_predicted_7d_total_kg") is not None:
                    top_cats = summary.get("top_needed_categories") or []
                    top_cat = top_cats[0]["label"] if top_cats else "Cooked Meals"
                    reply = (
                        f"Platform 7-day demand forecast across **{summary['total_ngos_evaluated']} NGO(s)**: "
                        f"**{summary['platform_predicted_7d_total_kg']} kg** (~{summary['platform_predicted_7d_total_meals']} meals). "
                        f"Top needed category: **{top_cat}**. High-priority NGOs: **{summary['high_priority_ngos_count']}**."
                    )
                    quick_actions = [{"label": "Admin Forecast", "path": "/admin/dashboard"}]
            except Exception:
                reply = (
                    "Stage 8 demand forecasting uses GradientBoostingRegressor trained on 27 leak-free features. "
                    "Open your NGO or Admin Dashboard to view the 7-day demand forecast and model metrics."
                )
        if not reply:
            report = forecaster.get_model_metrics_report()
            test_m = report["selected_model_test_metrics"]
            reply = (
                f"EcoShare AI forecasts 7-day NGO food demand using {report['selected_model']} "
                f"(Test MAE: {test_m['mae_kg_per_7d']} kg/7d, RMSE: {test_m['rmse_kg_per_7d']} kg/7d). "
                "Detailed per-NGO forecasts are scoped to each NGO and Platform Administrators."
            )
    elif intent == "live_tracking":
        data = await chatbot_tools.execute_tool_call(db, current_user, "get_live_delivery_tracking", {})
        tools_used.append("get_live_delivery_tracking")
        active_cnt = int(data.get("active_deliveries_count") or 0)
        if active_cnt > 0 and data.get("latest_tracking"):
            latest = data["latest_tracking"]
            reply = (
                f"You have **{active_cnt} active delivery allocation(s)** right now ({data.get('live_gps_count', 0)} streaming live GPS).\n"
                f"- Latest: **{latest.get('food_name')}** ({latest.get('allocated_quantity')} {latest.get('unit')}) for {latest.get('ngo_name')}\n"
                f"- Status: **{latest.get('delivery_status')}**"
            )
        else:
            reply = (
                "No deliveries are currently in active transit for your scope. Once a volunteer accepts a task and clicks "
                "'Start Live GPS', the scooter pin, OSRM route, ETA, and throughput appear in real time."
            )
    elif intent == "approval_help":
        guide = await chatbot_tools.execute_tool_call(db, current_user, "get_ecoshare_guidelines", {"topic": "approvals"})
        tools_used.append("get_ecoshare_guidelines")
        reply = (
            "NGO food requests are approved ONLY by the Donor who created that donation (not by Admin). "
            "The Donor signs in, opens Donations -> clicks the food listing -> scrolls to 'Incoming NGO Requests' -> clicks Approve. "
            f"Admin only approves NGO organization registration/verification. ({guide.get('guidance', '')})"
        )
    elif intent == "matching_logic":
        tools_used.append("get_ecoshare_guidelines")
        reply = (
            "EcoShare AI uses a transparent rule-based matching engine (`rule_based_v1`, not a trained ML model). "
            "It scores compatibility from 0 to 100 using geographic distance (Haversine km when latitude/longitude are saved) "
            "or city match, food category alignment, storage compatibility, NGO daily capacity, and expiry/request urgency."
        )
    elif intent == "food_safety":
        guide = await chatbot_tools.execute_tool_call(db, current_user, "get_ecoshare_guidelines", {"topic": "food_safety"})
        tools_used.append("get_ecoshare_guidelines")
        reply = guide.get("guidance", "")
    elif intent == "verification":
        if role == UserRole.NGO.value:
            info = await chatbot_tools.execute_tool_call(db, current_user, "get_ngo_profile_and_verification", {})
            tools_used.append("get_ngo_profile_and_verification")
            v_status = ((info.get("verification") or {}).get("verification_status")) or NGOVerificationStatus.PENDING.value
            reply = (
                f"Your NGO verification status in MongoDB is currently **{v_status}**. "
                "Only APPROVED NGOs can browse live donations and submit food requests."
            )
            quick_actions = [{"label": "Verification Status", "path": "/ngo/verification"}]
        elif role == UserRole.ADMIN.value:
            overview = await chatbot_tools.execute_tool_call(db, current_user, "get_admin_platform_overview", {})
            tools_used.append("get_admin_platform_overview")
            reply = (
                f"Platform verification status: **{overview.get('approved_ngos', 0)} approved NGO(s)** and "
                f"**{overview.get('pending_ngo_verifications', 0)} pending review**. "
                "Open Pending NGOs to approve or reject applications."
            )
        else:
            reply = (
                "NGO organizations are verified by Platform Administrators before accessing surplus listings. "
                "Food requests themselves are approved by each Donor."
            )
    elif intent == "my_donations" and role == UserRole.DONOR.value:
        wants_urgent = "urgent" in lower_msg or "expir" in lower_msg
        wants_pending = "pending" in lower_msg or "next" in lower_msg
        dash_data = await chatbot_tools.execute_tool_call(db, current_user, "get_donor_profile_and_summary", {})
        list_data = await chatbot_tools.execute_tool_call(
            db, current_user, "list_my_donations", {"urgent_only": wants_urgent, "limit": 5}
        )
        tools_used.extend(["get_donor_profile_and_summary", "list_my_donations"])
        summary = dash_data.get("summary") or {}
        total = int(summary.get("total_donations") or 0)
        active = int(summary.get("active_donations") or 0)
        completed = int(summary.get("completed_donations") or 0)
        donations = list_data.get("donations") or []

        if wants_urgent:
            urgent_cnt = int(list_data.get("urgent_expiring_soon_count") or 0)
            urgent_lines = ", ".join(
                f"{d.get('food_name')} ({d.get('remaining_quantity')} {d.get('unit')}, ~{d.get('hours_until_expiry')}h left)"
                for d in donations[:3]
            )
            reply = (
                f"You have **{urgent_cnt} urgent donation(s)** expiring within 6 hours"
                + (f": {urgent_lines}." if urgent_lines else " right now.")
            )
        elif wants_pending:
            reqs = await chatbot_tools.execute_tool_call(
                db, current_user, "get_pending_ngo_requests_for_my_donations", {}
            )
            tools_used.append("get_pending_ngo_requests_for_my_donations")
            reply = (
                f"Across your {total} total donation(s) ({active} active), you have **{reqs.get('pending_count', 0)} pending NGO request(s)** "
                "awaiting your approval. Open the donation listing in My Donations to approve or reject requests."
            )
        else:
            latest = donations[0] if donations else None
            latest_note = (
                f" Latest listing: '{latest['food_name']}' ({latest.get('remaining_quantity', 0)} {latest.get('unit', '')} remaining, status {latest['status']})."
                if latest
                else ""
            )
            reply = f"You have {total} total donation(s) in MongoDB: {active} active and {completed} completed.{latest_note}"
    elif intent in {"available_donations", "my_donations"} and role == UserRole.NGO.value:
        data = await chatbot_tools.execute_tool_call(db, current_user, "browse_available_food", {"limit": 5})
        tools_used.append("browse_available_food")
        if not data.get("approved"):
            reply = data.get("message", "Your NGO account requires admin approval before browsing donations.")
        else:
            open_count = int(data.get("available_count") or 0)
            open_docs = data.get("donations") or []
            cats = data.get("category_counts") or {}
            if "categor" in lower_msg and cats:
                cat_txt = ", ".join(f"{k.replace('_', ' ')}: {v}" for k, v in cats.items())
                reply = f"Across {open_count} open food donation(s), categories available are: **{cat_txt}**."
            else:
                preview = ", ".join(
                    f"{d.get('food_name')} ({d.get('remaining_quantity')} {d.get('unit')})"
                    for d in open_docs[:3]
                )
                reply = (
                    f"There are currently {open_count} open food donation(s) available for approved NGOs."
                    + (f" Latest: {preview}." if preview else "")
                )
    elif intent == "requests_status":
        if role == UserRole.DONOR.value:
            reqs = await chatbot_tools.execute_tool_call(
                db, current_user, "get_pending_ngo_requests_for_my_donations", {}
            )
            tools_used.append("get_pending_ngo_requests_for_my_donations")
            pending_list = reqs.get("pending_requests") or []
            sample_txt = (
                " Pending: "
                + ", ".join(f"{r.get('ngo_name')} ({r.get('requested_quantity')})" for r in pending_list[:3])
                + ". Open the donation listing to approve or reject."
                if pending_list
                else ""
            )
            reply = (
                f"Across your donations, you have {reqs.get('pending_count', 0)} pending NGO request(s) awaiting your approval "
                f"and {reqs.get('approved_count', 0)} approved request(s).{sample_txt}"
            )
        elif role == UserRole.NGO.value:
            reqs = await chatbot_tools.execute_tool_call(db, current_user, "list_my_food_requests", {"limit": 8})
            tools_used.append("list_my_food_requests")
            all_items = reqs.get("requests") or []
            pending_items = [r for r in all_items if r.get("status") == RequestStatus.PENDING.value]
            approved_cnt = sum(1 for r in all_items if r.get("status") == RequestStatus.APPROVED.value)
            details = [
                f"{r.get('requested_quantity')} {r.get('unit') or 'units'} of {r.get('food_name') or 'food item'}"
                for r in pending_items[:3]
            ]
            extra = (
                f" Pending: {', '.join(details)} — waiting for the Donor who posted each listing to approve it."
                if details
                else ""
            )
            reply = f"Your NGO has {len(pending_items)} pending request(s) and {approved_cnt} approved request(s).{extra}"
        elif role == UserRole.ADMIN.value:
            plat = await chatbot_tools.execute_tool_call(db, current_user, "get_platform_redistribution_summary", {})
            tools_used.append("get_platform_redistribution_summary")
            reply = (
                f"Platform-wide food requests: {plat.get('total_requests', 0)} total "
                f"({plat.get('pending_donor_approval_requests', 0)} pending donor approval)."
            )
        else:
            reply = "Request approvals happen between NGOs and Donors. Check Tasks & Deliveries for approved pickups ready to claim."
    elif intent == "deliveries_tasks":
        if role == UserRole.VOLUNTEER.value:
            open_res = await chatbot_tools.execute_tool_call(db, current_user, "list_open_pickup_tasks", {"limit": 5})
            dash = await chatbot_tools.execute_tool_call(db, current_user, "get_volunteer_profile_and_summary", {})
            tools_used.extend(["list_open_pickup_tasks", "get_volunteer_profile_and_summary"])
            summary = dash.get("dashboard") or {}
            reply = (
                f"There are {open_res.get('open_tasks_count', 0)} open pickup task(s) available to accept, "
                f"{summary.get('active_tasks', 0)} active delivery task(s) assigned to you, "
                f"and {summary.get('completed_tasks', 0)} completed delivery/deliveries."
            )
        elif role == UserRole.NGO.value:
            deliv = await chatbot_tools.execute_tool_call(db, current_user, "list_ngo_deliveries", {"limit": 10})
            tools_used.append("list_ngo_deliveries")
            awaiting = int(deliv.get("awaiting_receipt_confirmation") or 0)
            reply = (
                f"Your NGO currently has {deliv.get('total_deliveries', 0)} allocation/delivery record(s) in MongoDB"
                + (f" ({awaiting} awaiting your receipt confirmation)." if awaiting else ".")
            )
        elif role == UserRole.DONOR.value:
            allocs = await chatbot_tools.execute_tool_call(db, current_user, "list_my_allocations_and_deliveries", {})
            tools_used.append("list_my_allocations_and_deliveries")
            waiting_vol = sum(1 for a in (allocs.get("allocations") or []) if a.get("waiting_for_volunteer_claim"))
            reply = (
                f"You have {allocs.get('total_allocations', 0)} allocation/delivery record(s) linked to your donations"
                + (f" ({waiting_vol} currently waiting for a Volunteer to accept the pickup task)." if waiting_vol else ".")
            )
        else:
            plat = await chatbot_tools.execute_tool_call(db, current_user, "get_platform_redistribution_summary", {})
            tools_used.append("get_platform_redistribution_summary")
            reply = (
                f"There are {plat.get('total_allocations', 0)} food allocation(s) and "
                f"{plat.get('total_volunteer_tasks', 0)} assigned volunteer task(s) across the platform "
                f"({plat.get('allocations_waiting_volunteer', 0)} waiting for volunteer pickup acceptance)."
            )
    elif intent == "admin_overview":
        if role == UserRole.ADMIN.value:
            ov = await chatbot_tools.execute_tool_call(db, current_user, "get_admin_platform_overview", {})
            plat = await chatbot_tools.execute_tool_call(db, current_user, "get_platform_redistribution_summary", {})
            tools_used.extend(["get_admin_platform_overview", "get_platform_redistribution_summary"])
            reply = (
                f"Live platform totals: {ov.get('total_users', 0)} registered user(s), "
                f"{ov.get('pending_ngo_verifications', 0)} pending NGO application(s), "
                f"{plat.get('total_donations', 0)} donation(s), and {plat.get('total_allocations', 0)} allocation/delivery record(s)."
            )
        else:
            reply = (
                "Platform-wide user and audit statistics are restricted to Administrators. "
                "I can look up your own account's donations, requests, forecasts, or delivery tasks."
            )
    else:
        reply = (
            f"Hello {full_name}! You are signed in as {role}. "
            "I can check your live MongoDB donations, pending requests, volunteer tasks, live GPS tracking status, "
            "and 7-day AI demand forecasts, or guide you on approvals and deliveries."
        )

    return reply, suggestions, quick_actions, tools_used, action_proposal


async def _run_llm_orchestration(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    message: str,
    history_docs: List[Dict[str, Any]],
) -> Tuple[str, str, List[str], List[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """Run bounded tool-calling loop against configured OpenAI-compatible provider."""
    role = str(current_user.get("role") or UserRole.DONOR.value)
    llm_messages: List[Dict[str, Any]] = [
        {"role": "system", "content": build_system_prompt(current_user)}
    ]
    for h in history_docs:
        sender = "assistant" if h.get("sender") in {"assistant", "bot"} else "user"
        text = str(h.get("content") or "").strip()
        if text:
            llm_messages.append({"role": sender, "content": text})
    llm_messages.append({"role": "user", "content": message})

    tools = chatbot_tools.get_openai_tools_for_role(role)
    tools_used: List[str] = []
    action_proposal: Optional[Dict[str, Any]] = None

    for _ in range(_MAX_TOOL_ROUNDS):
        result = await llm_client.create_chat_completion(llm_messages, tools=tools)
        if not result.tool_calls:
            cleaned = _redact_sensitive_leaks(result.content)
            if not cleaned:
                raise llm_client.LLMClientError("Empty assistant response.")
            return cleaned, result.model, tools_used, llm_messages, action_proposal

        llm_messages.append(
            {
                "role": "assistant",
                "content": result.content or None,
                "tool_calls": [
                    {
                        "id": tc.id,
                        "type": "function",
                        "function": {"name": tc.name, "arguments": tc.arguments_json},
                    }
                    for tc in result.tool_calls
                ],
            }
        )
        for tc in result.tool_calls:
            tool_out = await chatbot_tools.execute_tool_call(
                db, current_user, tc.name, tc.arguments_json
            )
            if isinstance(tool_out, dict) and isinstance(tool_out.get("action_proposal"), dict):
                action_proposal = tool_out["action_proposal"]
            if tc.name not in tools_used:
                tools_used.append(tc.name)
            llm_messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "content": json.dumps(tool_out, ensure_ascii=False),
                }
            )

    final_res = await llm_client.create_chat_completion(llm_messages, tools=None)
    cleaned = _redact_sensitive_leaks(final_res.content)
    if not cleaned:
        raise llm_client.LLMClientError("Empty assistant response after tool execution.")
    return cleaned, final_res.model, tools_used, llm_messages, action_proposal


async def answer_chatbot_query(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    message: str,
    previous_intent: Optional[str] = None,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Answer user questions using multi-turn history, LLM + scoped tools, or deterministic fallback."""
    role = str(current_user.get("role") or UserRole.DONOR.value)
    user_id = current_user["_id"]
    clean_message = (message or "").strip()

    session_doc = await _resolve_session(db, current_user, session_id=session_id)
    effective_prev = previous_intent or session_doc.get("last_intent")
    intent = _classify_intent(clean_message, effective_prev)
    history_docs = await _load_recent_messages(db, session_doc["_id"], user_id)

    quick_actions = _role_quick_actions(role)
    suggestions = _role_suggestions(role, intent)
    tools_used: List[str] = []
    action_proposal: Optional[Dict[str, Any]] = None
    mode = "fallback"
    model_name: Optional[str] = None
    reply = ""

    if llm_client.is_llm_configured():
        try:
            reply, model_name, tools_used, _, action_proposal = await _run_llm_orchestration(
                db, current_user, message=clean_message, history_docs=history_docs
            )
            mode = "llm"
        except llm_client.LLMClientError as exc:
            logger.info("EcoBot falling back to deterministic responder (%s).", exc.reason)

    if not reply:
        reply, suggestions, quick_actions, tools_used, action_proposal = await _build_deterministic_reply(
            db, current_user, message=clean_message, intent=intent
        )
        mode = "fallback"
        model_name = None

    reply = _redact_sensitive_leaks(reply)
    ts = await _persist_turn(
        db,
        session_doc=session_doc,
        user_id=user_id,
        role=role,
        user_text=clean_message,
        bot_text=reply,
        intent=intent,
        mode=mode,
        model_name=model_name,
        tools_used=tools_used,
        suggestions=suggestions,
        quick_actions=quick_actions,
        action_proposal=action_proposal,
    )

    return {
        "reply": reply,
        "intent": intent,
        "role": role,
        "session_id": str(session_doc["_id"]),
        "mode": mode,
        "model": model_name,
        "tools_used": tools_used,
        "suggestions": suggestions,
        "quick_actions": quick_actions,
        "action_proposal": action_proposal,
        "timestamp": ts,
    }


def _sse_event(event: str, payload: Dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


async def stream_chatbot_query(
    db: AsyncIOMotorDatabase,
    current_user: Dict[str, Any],
    *,
    message: str,
    previous_intent: Optional[str] = None,
    session_id: Optional[str] = None,
) -> AsyncIterator[str]:
    """Stream EcoBot status steps, response tokens, and final metadata as Server-Sent Events."""
    role = str(current_user.get("role") or UserRole.DONOR.value)
    user_id = current_user["_id"]
    clean_message = (message or "").strip()

    session_doc = await _resolve_session(db, current_user, session_id=session_id)
    effective_prev = previous_intent or session_doc.get("last_intent")
    intent = _classify_intent(clean_message, effective_prev)
    history_docs = await _load_recent_messages(db, session_doc["_id"], user_id)

    yield _sse_event("status", {"step": "thinking", "label": "Analyzing request..."})

    quick_actions = _role_quick_actions(role)
    suggestions = _role_suggestions(role, intent)
    tools_used: List[str] = []
    action_proposal: Optional[Dict[str, Any]] = None
    mode = "fallback"
    model_name: Optional[str] = None
    reply = ""

    if llm_client.is_llm_configured():
        cfg = get_settings()
        llm_messages: List[Dict[str, Any]] = [
            {"role": "system", "content": build_system_prompt(current_user)}
        ]
        for h in history_docs:
            sender = "assistant" if h.get("sender") in {"assistant", "bot"} else "user"
            text = str(h.get("content") or "").strip()
            if text:
                llm_messages.append({"role": sender, "content": text})
        llm_messages.append({"role": "user", "content": clean_message})

        tools = chatbot_tools.get_openai_tools_for_role(role)
        try:
            used_tools_in_round = False
            for _ in range(_MAX_TOOL_ROUNDS):
                res = await llm_client.create_chat_completion(llm_messages, tools=tools)
                if not res.tool_calls:
                    reply = _redact_sensitive_leaks(res.content)
                    model_name = res.model
                    mode = "llm"
                    break
                used_tools_in_round = True
                llm_messages.append(
                    {
                        "role": "assistant",
                        "content": res.content or None,
                        "tool_calls": [
                            {
                                "id": tc.id,
                                "type": "function",
                                "function": {"name": tc.name, "arguments": tc.arguments_json},
                            }
                            for tc in res.tool_calls
                        ],
                    }
                )
                yield _sse_event(
                    "status",
                    {
                        "step": "fetching_records",
                        "label": "Checking authorized EcoShare records...",
                    },
                )
                for tc in res.tool_calls:
                    tool_out = await chatbot_tools.execute_tool_call(
                        db, current_user, tc.name, tc.arguments_json
                    )
                    if isinstance(tool_out, dict) and isinstance(tool_out.get("action_proposal"), dict):
                        action_proposal = tool_out["action_proposal"]
                    if tc.name not in tools_used:
                        tools_used.append(tc.name)
                    llm_messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": json.dumps(tool_out, ensure_ascii=False),
                        }
                    )

            if not reply and used_tools_in_round:
                chunks: List[str] = []
                async for piece in llm_client.stream_chat_completion_tokens(llm_messages):
                    safe_piece = _redact_sensitive_leaks(piece) if "mongodb" in piece.lower() else piece
                    chunks.append(safe_piece)
                    yield _sse_event("token", {"delta": safe_piece})
                reply = _redact_sensitive_leaks("".join(chunks))
                mode = "llm"
                model_name = cfg.LLM_MODEL
        except llm_client.LLMClientError as exc:
            logger.info("EcoBot stream falling back cleanly (%s).", exc.reason)
            reply = ""

    if not reply:
        yield _sse_event(
            "status",
            {"step": "fetching_records", "label": "Checking live EcoShare records..."},
        )
        reply, suggestions, quick_actions, tools_used, action_proposal = await _build_deterministic_reply(
            db, current_user, message=clean_message, intent=intent
        )
        reply = _redact_sensitive_leaks(reply)
        mode = "fallback"
        model_name = None
        for idx in range(0, len(reply), 28):
            yield _sse_event("token", {"delta": reply[idx : idx + 28]})
    elif mode == "llm" and not tools_used:
        # Non-tool direct reply already retrieved from round 1: emit cleanly
        for idx in range(0, len(reply), 28):
            yield _sse_event("token", {"delta": reply[idx : idx + 28]})

    ts = await _persist_turn(
        db,
        session_doc=session_doc,
        user_id=user_id,
        role=role,
        user_text=clean_message,
        bot_text=reply,
        intent=intent,
        mode=mode,
        model_name=model_name,
        tools_used=tools_used,
        suggestions=suggestions,
        quick_actions=quick_actions,
        action_proposal=action_proposal,
    )

    yield _sse_event(
        "done",
        {
            "reply": reply,
            "intent": intent,
            "role": role,
            "session_id": str(session_doc["_id"]),
            "mode": mode,
            "model": model_name,
            "tools_used": tools_used,
            "suggestions": suggestions,
            "quick_actions": quick_actions,
            "action_proposal": action_proposal,
            "timestamp": ts,
        },
    )
