"""Provider-independent async client with multi-key rotation and provider failover."""

from __future__ import annotations

import hashlib
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

# Short cooldown cache for rate-limited / auth-rejected keys: (base_url, key_sha_prefix) -> monotonic_until
_cooldown_until: Dict[Tuple[str, str], float] = {}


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


def _key_fingerprint(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:12]


def clear_llm_cooldowns() -> None:
    """Clear in-memory key cooldown states (used in tests)."""
    _cooldown_until.clear()


def _mark_cooldown(base_url: str, api_key: str, seconds: float) -> None:
    _cooldown_until[(base_url, _key_fingerprint(api_key))] = time.monotonic() + seconds


def _ordered_targets(cfg: Settings) -> List[Tuple[str, str, str]]:
    """Put healthy keys first and cooled-down keys last so failover always still has a backup."""
    targets = cfg.llm_provider_targets
    if not targets:
        return []
    now = time.monotonic()
    healthy = [t for t in targets if _cooldown_until.get((t[0], _key_fingerprint(t[1])), 0.0) <= now]
    cooling = [t for t in targets if t not in healthy]
    return [*healthy, *cooling]


def is_llm_configured(settings: Optional[Settings] = None) -> bool:
    """Return True when LLM is enabled and at least one valid provider+key target exists."""
    cfg = settings or get_settings()
    return bool(cfg.LLM_ENABLED and cfg.llm_provider_targets)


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


async def _post_completion_http(
    client: httpx.AsyncClient,
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
) -> httpx.Response:
    return await client.post(url, headers=headers, json=payload)


async def create_chat_completion(
    messages: List[Dict[str, Any]],
    *,
    tools: Optional[List[Dict[str, Any]]] = None,
    settings: Optional[Settings] = None,
) -> LLMCompletionResult:
    """Execute one OpenAI-compatible completion with automatic multi-key and backup failover."""
    cfg = settings or get_settings()
    if not is_llm_configured(cfg):
        raise LLMClientError("LLM provider is not configured.")

    targets = _ordered_targets(cfg)
    last_reason = "LLM provider unavailable."
    timeout = httpx.Timeout(cfg.LLM_TIMEOUT_SECONDS, connect=min(6.0, cfg.LLM_TIMEOUT_SECONDS))

    async with httpx.AsyncClient(timeout=timeout) as client:
        for base_url, api_key, model_name in targets:
            url = _resolve_chat_completions_url(base_url)
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            payload: Dict[str, Any] = {
                "model": model_name,
                "messages": messages,
                "max_tokens": cfg.LLM_MAX_TOKENS,
                "temperature": cfg.LLM_TEMPERATURE,
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"

            try:
                resp = await _post_completion_http(client, url, headers, payload)
            except httpx.TimeoutException:
                last_reason = "LLM provider timed out."
                logger.warning("EcoBot LLM target %s timed out after %.1fs; trying next key.", model_name, cfg.LLM_TIMEOUT_SECONDS)
                _mark_cooldown(base_url, api_key, 20.0)
                continue
            except httpx.RequestError as exc:
                last_reason = f"LLM network error ({type(exc).__name__})."
                logger.warning("EcoBot LLM network error on %s: %s; trying next key.", model_name, type(exc).__name__)
                _mark_cooldown(base_url, api_key, 20.0)
                continue

            if resp.status_code == 429:
                last_reason = "LLM provider rate limit (HTTP 429)."
                logger.warning("EcoBot key rate-limited (HTTP 429) on %s; rotating.", model_name)
                _mark_cooldown(base_url, api_key, 60.0)
                continue
            if resp.status_code in (401, 403):
                last_reason = f"LLM auth error (HTTP {resp.status_code})."
                logger.warning("EcoBot key rejected (HTTP %d) on %s; rotating.", resp.status_code, model_name)
                _mark_cooldown(base_url, api_key, 300.0)
                continue
            if resp.status_code >= 400:
                last_reason = f"LLM provider returned HTTP {resp.status_code}."
                logger.warning("EcoBot target %s returned HTTP %d; rotating.", model_name, resp.status_code)
                _mark_cooldown(base_url, api_key, 30.0)
                continue

            try:
                data = resp.json()
                if not isinstance(data, dict):
                    raise LLMClientError("LLM provider payload is not a JSON object.")
                return _parse_message_payload(data, model_name)
            except (ValueError, LLMClientError) as exc:
                last_reason = str(exc)
                logger.warning("EcoBot target %s returned invalid payload (%s); rotating.", model_name, last_reason)
                continue

    raise LLMClientError(last_reason)


async def stream_chat_completion_tokens(
    messages: List[Dict[str, Any]],
    *,
    settings: Optional[Settings] = None,
) -> AsyncIterator[str]:
    """Stream text token deltas with automatic key/provider failover prior to stream start."""
    cfg = settings or get_settings()
    if not is_llm_configured(cfg):
        raise LLMClientError("LLM provider is not configured.")

    targets = _ordered_targets(cfg)
    last_reason = "LLM stream unavailable."
    timeout = httpx.Timeout(cfg.LLM_TIMEOUT_SECONDS, connect=min(6.0, cfg.LLM_TIMEOUT_SECONDS))

    async with httpx.AsyncClient(timeout=timeout) as client:
        for base_url, api_key, model_name in targets:
            url = _resolve_chat_completions_url(base_url)
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "text/event-stream",
            }
            payload: Dict[str, Any] = {
                "model": model_name,
                "messages": messages,
                "max_tokens": cfg.LLM_MAX_TOKENS,
                "temperature": cfg.LLM_TEMPERATURE,
                "stream": True,
            }

            yielded_any = False
            try:
                async with client.stream("POST", url, headers=headers, json=payload) as resp:
                    if resp.status_code == 429:
                        last_reason = "LLM stream rate limit (HTTP 429)."
                        _mark_cooldown(base_url, api_key, 60.0)
                        continue
                    if resp.status_code in (401, 403):
                        last_reason = f"LLM stream auth error (HTTP {resp.status_code})."
                        _mark_cooldown(base_url, api_key, 300.0)
                        continue
                    if resp.status_code >= 400:
                        last_reason = f"LLM provider returned HTTP {resp.status_code}."
                        _mark_cooldown(base_url, api_key, 30.0)
                        continue

                    async for line in resp.aiter_lines():
                        raw = line.strip()
                        if not raw or not raw.startswith("data:"):
                            continue
                        data_part = raw[5:].strip()
                        if data_part == "[DONE]":
                            return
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
                            yielded_any = True
                            yield text_piece
                    return
            except httpx.TimeoutException as exc:
                last_reason = "LLM stream timed out."
                _mark_cooldown(base_url, api_key, 20.0)
                if yielded_any:
                    raise LLMClientError(last_reason) from exc
                continue
            except httpx.RequestError as exc:
                last_reason = "LLM stream network error."
                _mark_cooldown(base_url, api_key, 20.0)
                if yielded_any:
                    raise LLMClientError(last_reason) from exc
                continue

    raise LLMClientError(last_reason)
