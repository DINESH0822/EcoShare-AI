"""Shared API response envelope schemas."""

from typing import Generic, Optional, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class MessageResponse(BaseModel):
    """Standard simple message payload."""

    success: bool = True
    message: str


class ApiResponse(BaseModel, Generic[T]):
    """Typed standard response envelope."""

    success: bool = True
    message: Optional[str] = None
    data: T
