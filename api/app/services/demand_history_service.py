"""Automatic NGO daily `demand_history` aggregation hooks for ML demand calibration."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.collections import COLLECTIONS
from app.models.common import utc_now

logger = logging.getLogger(__name__)


def _utc_day_start(dt: datetime) -> datetime:
    normalized = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    utc_dt = normalized.astimezone(timezone.utc)
    return datetime(utc_dt.year, utc_dt.month, utc_dt.day, tzinfo=timezone.utc)


async def record_demand_signal(
    db: AsyncIOMotorDatabase,
    *,
    ngo_profile_id: Optional[ObjectId],
    ngo_user_id: Optional[ObjectId],
    region: str,
    food_category: str,
    inc_fields: Dict[str, float | int],
    occurred_at: Optional[datetime] = None,
) -> None:
    """Atomically accumulate real funnel quantities into `demand_history` by UTC day and category."""
    if not ngo_profile_id or not inc_fields:
        return

    now = occurred_at or utc_now()
    period_start = _utc_day_start(now)
    normalized_region = (region or "UNKNOWN").strip() or "UNKNOWN"
    normalized_cat = (food_category or "OTHER").strip().upper() or "OTHER"

    try:
        await db[COLLECTIONS["DEMAND_HISTORY"]].update_one(
            {
                "ngo_profile_id": ngo_profile_id,
                "period_start": period_start,
                "food_category": normalized_cat,
            },
            {
                "$inc": {k: v for k, v in inc_fields.items() if v},
                "$set": {
                    "region": normalized_region,
                    "updated_at": now,
                },
                "$setOnInsert": {
                    "ngo_profile_id": ngo_profile_id,
                    "ngo_user_id": ngo_user_id,
                    "period_start": period_start,
                    "food_category": normalized_cat,
                    "created_at": now,
                },
            },
            upsert=True,
        )
    except Exception as exc:
        logger.warning("Non-fatal demand_history update failed: %s", exc)
