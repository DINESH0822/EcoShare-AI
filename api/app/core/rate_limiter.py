"""In-memory sliding-window rate limiter with trusted reverse-proxy IP extraction."""

import ipaddress
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict, Optional

from fastapi import Request

from app.core.config import Settings, get_settings
from app.core.exceptions import RateLimitException

_MAX_TRACKED_BUCKETS = 10_000
_MAX_XFF_HEADER_LEN = 1024
_MAX_XFF_HOPS = 16


def _parse_ip(raw_value: Optional[str]) -> Optional[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    if not raw_value:
        return None
    cleaned = raw_value.strip()
    if not cleaned or len(cleaned) > 64:
        return None
    try:
        return ipaddress.ip_address(cleaned)
    except ValueError:
        return None


def extract_client_ip(request: Request, settings: Optional[Settings] = None) -> str:
    """Resolve client IP safely without trusting arbitrary client-supplied X-Forwarded-For values."""
    cfg = settings or get_settings()
    raw_peer = request.client.host if request.client else None
    peer_ip = _parse_ip(raw_peer)
    peer_label = peer_ip.compressed if peer_ip else "unknown"

    trusted_nets = cfg.trusted_proxy_networks
    if not peer_ip or not trusted_nets or not any(peer_ip in net for net in trusted_nets):
        return peer_label

    forwarded_for = request.headers.get("x-forwarded-for")
    if not forwarded_for or len(forwarded_for) > _MAX_XFF_HEADER_LEN:
        return peer_label

    hops = [part.strip() for part in forwarded_for.split(",") if part.strip()][:_MAX_XFF_HOPS]
    if not hops:
        return peer_label

    # Walk right-to-left (proxy-appended order), stripping trusted proxy hops.
    # Any malformed entry stops traversal and falls back safely to peer_label.
    for raw_hop in reversed(hops):
        hop_ip = _parse_ip(raw_hop)
        if hop_ip is None:
            return peer_label
        if any(hop_ip in net for net in trusted_nets):
            continue
        return hop_ip.compressed

    return peer_label


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP and route."""

    def __init__(self) -> None:
        self._requests: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _evict_stale_buckets(self, cutoff: float) -> None:
        empty_keys = [
            k
            for k, bucket in self._requests.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for k in empty_keys:
            self._requests.pop(k, None)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            if key not in self._requests and len(self._requests) >= _MAX_TRACKED_BUCKETS:
                self._evict_stale_buckets(cutoff)
                if len(self._requests) >= _MAX_TRACKED_BUCKETS:
                    oldest_key = next(iter(self._requests))
                    self._requests.pop(oldest_key, None)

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
    client_ip = extract_client_ip(request, settings=settings)
    key = f"{client_ip}:{request.url.path}"
    auth_rate_limiter.check(
        key=key,
        max_requests=settings.AUTH_RATE_LIMIT_REQUESTS,
        window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    )
