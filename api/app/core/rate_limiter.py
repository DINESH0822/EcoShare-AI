"""In-memory sliding-window rate limiter for authentication endpoints."""

import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict

from fastapi import Request

from app.core.config import get_settings
from app.core.exceptions import RateLimitException


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP and route."""

    def __init__(self) -> None:
        self._requests: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            bucket = self._requests[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                raise RateLimitException(
                    f"Rate limit exceeded ({max_requests} requests per {window_seconds}s). Please wait."
                )

            bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded request buckets (useful in test isolation)."""
        with self._lock:
            self._requests.clear()


auth_rate_limiter = SlidingWindowRateLimiter()


async def enforce_auth_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing rate limits on auth endpoints."""
    settings = get_settings()
    client_host = request.client.host if request.client else "unknown"
    forwarded_for = request.headers.get("x-forwarded-for")
    client_ip = forwarded_for.split(",")[0].strip() if forwarded_for else client_host
    key = f"{client_ip}:{request.url.path}"
    auth_rate_limiter.check(
        key=key,
        max_requests=settings.AUTH_RATE_LIMIT_REQUESTS,
        window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    )
