"""Authenticated, role-aware EcoBot chatbot routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user
from app.db.mongodb import get_db
from app.schemas.redistribution import ChatbotQueryRequest
from app.services import chatbot_service

router = APIRouter(prefix="/chatbot", tags=["EcoBot Assistant"])


@router.post("/query", status_code=status.HTTP_200_OK)
async def query_ecobot(
    payload: ChatbotQueryRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await chatbot_service.answer_chatbot_query(
        db,
        current_user,
        message=payload.message,
        previous_intent=payload.previous_intent,
    )
