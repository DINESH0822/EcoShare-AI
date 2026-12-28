"""Authenticated, role-aware EcoBot chatbot routes."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.dependencies import get_current_user
from app.db.mongodb import get_db
from app.schemas.redistribution import ChatbotQueryRequest
from app.services import chatbot_actions, chatbot_service

router = APIRouter(prefix="/chatbot", tags=["EcoBot Assistant"])


@router.get("/session", status_code=status.HTTP_200_OK)
async def get_ecobot_session(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await chatbot_service.get_current_session_history(db, current_user)


@router.post("/session/reset", status_code=status.HTTP_200_OK)
async def reset_ecobot_session(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await chatbot_service.reset_chat_session(db, current_user)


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
        session_id=payload.session_id,
    )


@router.post("/stream", status_code=status.HTTP_200_OK)
async def stream_ecobot(
    payload: ChatbotQueryRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> StreamingResponse:
    return StreamingResponse(
        chatbot_service.stream_chatbot_query(
            db,
            current_user,
            message=payload.message,
            previous_intent=payload.previous_intent,
            session_id=payload.session_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/actions/{proposal_id}/confirm", status_code=status.HTTP_200_OK)
async def confirm_ecobot_action(
    proposal_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await chatbot_actions.confirm_action_proposal(db, current_user, proposal_id)


@router.post("/actions/{proposal_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_ecobot_action(
    proposal_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    return await chatbot_actions.cancel_action_proposal(db, current_user, proposal_id)
