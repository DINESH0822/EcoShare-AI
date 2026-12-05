"""Admin operational monitoring services across donations, requests, allocations, and deliveries."""

import math
from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.collections import COLLECTIONS
from app.schemas.redistribution import PaginatedItemsResponse
from app.services.auth_service import serialize_profile


async def _paginate_collection(
    db: AsyncIOMotorDatabase,
    collection_name: str,
    *,
    page: int,
    limit: int,
    status_filter: Optional[str] = None,
) -> PaginatedItemsResponse:
    query: Dict[str, Any] = {}
    if status_filter:
        query["status"] = status_filter
    total = await db[collection_name].count_documents(query)
    skip = (page - 1) * limit
    cursor = db[collection_name].find(query).sort("created_at", -1).skip(skip).limit(limit)
    items = [serialize_profile(doc) or {} async for doc in cursor]
    return PaginatedItemsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)),
    )


async def list_all_donations(
    db: AsyncIOMotorDatabase, *, page: int = 1, limit: int = 15, status: Optional[str] = None
) -> PaginatedItemsResponse:
    return await _paginate_collection(
        db, COLLECTIONS["DONATIONS"], page=page, limit=limit, status_filter=status
    )


async def list_all_requests(
    db: AsyncIOMotorDatabase, *, page: int = 1, limit: int = 15, status: Optional[str] = None
) -> PaginatedItemsResponse:
    return await _paginate_collection(
        db, COLLECTIONS["DONATION_REQUESTS"], page=page, limit=limit, status_filter=status
    )


async def list_all_allocations(
    db: AsyncIOMotorDatabase, *, page: int = 1, limit: int = 15, status: Optional[str] = None
) -> PaginatedItemsResponse:
    return await _paginate_collection(
        db, COLLECTIONS["ALLOCATIONS"], page=page, limit=limit, status_filter=status
    )


async def list_all_deliveries(
    db: AsyncIOMotorDatabase, *, page: int = 1, limit: int = 15, status: Optional[str] = None
) -> PaginatedItemsResponse:
    return await _paginate_collection(
        db, COLLECTIONS["VOLUNTEER_TASKS"], page=page, limit=limit, status_filter=status
    )
