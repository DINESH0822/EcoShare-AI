"""Provider-independent async client for OpenAI-compatible small instruction LLMs."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Dict, List, Optional

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class LLMClientError(Exception):
    """Safe provider error raised on timeout, HTTP error, or malformed inference payload."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass
class LLMToolCall:
    """Normalized function tool invocation returned by the LLM."""

    id: str
    name: str
    arguments_json: str


@dataclass
class LLMCompletionResult:
    """Structured result of one OpenAI-compatible chat completion step."""

    content: str = ""
    tool_calls: List[LLMToolCall] = field(default_factory=list)
    model: str = ""
    finish_reason: str = "stop"


def is_llm_configured(settings: Optional[Settings] = None) -> bool:
    """Return True only when backend LLM credentials and endpoint are explicitly configured."""
    cfg = settings or get_settings()
    return bool(
        cfg.LLM_ENABLED
        and cfg.LLM_API_BASE_URL
        and cfg.LLM_API_KEY
        and cfg.LLM_MODEL
        and cfg.LLM_API_BASE_URL.startswith(("http://", "https://"))
    )


def _resolve_chat_completions_url(base_url: str) -> str:
    cleaned = base_url.strip().rstrip("/")
    if cleaned.endswith("/chat/completions"):
        return cleaned
    return f"{cleaned}/chat/completions"


def _parse_message_payload(data: Dict[str, Any], default_model: str) -> LLMCompletionResult:
    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise LLMClientError("Provider response missing completion choices.")

    first = choices[0] or {}
    message = first.get("message")
    if not isinstance(message, dict):
        raise LLMClientError("Provider response missing assistant message object.")

    raw_content = message.get("content")
    content = str(raw_content).strip() if isinstance(raw_content, str) else ""

    parsed_tools: List[LLMToolCall] = []
    raw_tool_calls = message.get("tool_calls")
    if isinstance(raw_tool_calls, list):
        for idx, tc in enumerate(raw_tool_calls):
            if not isinstance(tc, dict):
                continue
            fn = tc.get("function")
            if not isinstance(fn, dict):
                continue
            name = str(fn.get("name") or "").strip()
            if not name:
                continue
            raw_args = fn.get("arguments")
            args_str = raw_args if isinstance(raw_args, str) else json.dumps(raw_args or {})
            parsed_tools.append(
                LLMToolCall(
                    id=str(tc.get("id") or f"call_{idx}"),
                    name=name,
                    arguments_json=args_str,
                )
            )

    if not content and not parsed_tools:
        raise LLMClientError("Provider returned an empty assistant response.")

    return LLMCompletionResult(
        content=content,
        tool_calls=parsed_tools,
        model=str(data.get("model") or default_model),
        finish_reason=str(first.get("finish_reason") or "stop"),
    )


async def create_chat_completion(
    messages: List[Dict[str, Any]],
    *,
    tools: Optional[List[Dict[str, Any]]] = None,
    settings: Optional[Settings] = None,
) -> LLMCompletionResult:
    """Execute one non-streaming OpenAI-compatible chat completions request."""
    cfg = settings or get_settings()
    if not is_llm_configured(cfg):
        raise LLMClientError("LLM provider is not configured.")

    url = _resolve_chat_completions_url(cfg.LLM_API_BASE_URL)
    headers = {
        "Authorization": f"Bearer {cfg.LLM_API_KEY}",
        "Content-Type": "application/json",
    }
    payload: Dict[str, Any] = {
        "model": cfg.LLM_MODEL,
        "messages": messages,
        "max_tokens": cfg.LLM_MAX_TOKENS,
        "temperature": cfg.LLM_TEMPERATURE,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    timeout = httpx.Timeout(cfg.LLM_TIMEOUT_SECONDS, connect=min(6.0, cfg.LLM_TIMEOUT_SECONDS))
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        logger.warning("EcoBot LLM request timed out after %.1fs.", cfg.LLM_TIMEOUT_SECONDS)
        raise LLMClientError("LLM provider timed out.") from exc
    except httpx.RequestError as exc:
        logger.warning("EcoBot LLM network error: %s", type(exc).__name__)
        raise LLMClientError("LLM provider network error.") from exc

    if resp.status_code >= 400:
        logger.warning("EcoBot LLM provider returned HTTP %d.", resp.status_code)
        raise LLMClientError(f"LLM provider returned HTTP {resp.status_code}.")

    try:
        data = resp.json()
    except ValueError as exc:
        raise LLMClientError("LLM provider returned invalid JSON.") from exc

    if not isinstance(data, dict):
        raise LLMClientError("LLM provider payload is not a JSON object.")

    return _parse_message_payload(data, cfg.LLM_MODEL)


async def stream_chat_completion_tokens(
    messages: List[Dict[str, Any]],
    *,
    settings: Optional[Settings] = None,
) -> AsyncIterator[str]:
    """Stream text token deltas from an OpenAI-compatible SSE endpoint."""
    cfg = settings or get_settings()
    if not is_llm_configured(cfg):
        raise LLMClientError("LLM provider is not configured.")

    url = _resolve_chat_completions_url(cfg.LLM_API_BASE_URL)
    headers = {
        "Authorization": f"Bearer {cfg.LLM_API_KEY}",
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }
    payload: Dict[str, Any] = {
        "model": cfg.LLM_MODEL,
        "messages": messages,
        "max_tokens": cfg.LLM_MAX_TOKENS,
        "temperature": cfg.LLM_TEMPERATURE,
        "stream": True,
    }

    timeout = httpx.Timeout(cfg.LLM_TIMEOUT_SECONDS, connect=min(6.0, cfg.LLM_TIMEOUT_SECONDS))
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", url, headers=headers, json=payload) as resp:
                if resp.status_code >= 400:
                    logger.warning("EcoBot LLM stream returned HTTP %d.", resp.status_code)
                    raise LLMClientError(f"LLM provider returned HTTP {resp.status_code}.")

                async for line in resp.aiter_lines():
                    raw = line.strip()
                    if not raw or not raw.startswith("data:"):
                        continue
                    data_part = raw[5:].strip()
                    if data_part == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data_part)
                    except ValueError:
                        continue
                    choices = chunk.get("choices") if isinstance(chunk, dict) else None
                    if not isinstance(choices, list) or not choices:
                        continue
                    delta = (choices[0] or {}).get("delta") or {}
                    text_piece = delta.get("content")
                    if isinstance(text_piece, str) and text_piece:
                        yield text_piece
    except httpx.TimeoutException as exc:
        logger.warning("EcoBot LLM stream timed out.")
        raise LLMClientError("LLM stream timed out.") from exc
    except httpx.RequestError as exc:
        logger.warning("EcoBot LLM stream network error: %s", type(exc).__name__)
        raise LLMClientError("LLM stream network error.") from exc
