"""FastAPI application configuration loaded from environment variables."""

import ipaddress
import logging
from functools import lru_cache
from typing import List, Optional, Union

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime settings for EcoShare AI FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "EcoShare AI API"
    APP_ENV: str = "development"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    HOST: str = "0.0.0.0"
    PORT: int = 8000
    LOG_LEVEL: str = "INFO"

    MONGODB_URI: str = Field(..., min_length=10)
    MONGODB_DB_NAME: str = "ecoshare_ai"
    MONGODB_MIN_POOL_SIZE: int = 1
    MONGODB_MAX_POOL_SIZE: int = 10
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: int = 5000

    JWT_SECRET_KEY: str = Field(..., min_length=32)
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    BCRYPT_ROUNDS: int = 12
    AUTH_RATE_LIMIT_REQUESTS: int = 15
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60

    CORS_ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    TRUSTED_PROXY_CIDRS: str = ""

    STORAGE_BACKEND: str = "gridfs"
    STORAGE_LOCAL_DIR: str = "uploads"
    MAX_IMAGE_UPLOAD_BYTES: int = 2 * 1024 * 1024
    MAX_DOCUMENT_UPLOAD_BYTES: int = 5 * 1024 * 1024

    # Backend-only OpenAI-compatible small-LLM settings for EcoBot
    LLM_ENABLED: bool = False
    LLM_API_BASE_URL: str = ""
    LLM_API_KEY: str = ""
    LLM_API_KEYS: str = ""
    LLM_MODEL: str = "gpt-4o-mini"
    LLM_FALLBACK_API_BASE_URL: str = ""
    LLM_FALLBACK_API_KEY: str = ""
    LLM_FALLBACK_MODEL: str = ""
    LLM_TIMEOUT_SECONDS: float = 18.0
    LLM_MAX_TOKENS: int = 550
    LLM_TEMPERATURE: float = 0.2

    @field_validator(
        "LLM_API_BASE_URL",
        "LLM_API_KEY",
        "LLM_API_KEYS",
        "LLM_MODEL",
        "LLM_FALLBACK_API_BASE_URL",
        "LLM_FALLBACK_API_KEY",
        "LLM_FALLBACK_MODEL",
        mode="before",
    )
    @classmethod
    def sanitize_llm_strings(cls, value: Optional[str]) -> str:
        return str(value or "").strip()

    @field_validator("LLM_TIMEOUT_SECONDS")
    @classmethod
    def validate_llm_timeout(cls, value: float) -> float:
        return max(3.0, min(60.0, float(value)))

    @field_validator("LLM_MAX_TOKENS")
    @classmethod
    def validate_llm_max_tokens(cls, value: int) -> int:
        return max(64, min(1600, int(value)))

    @field_validator("LLM_TEMPERATURE")
    @classmethod
    def validate_llm_temperature(cls, value: float) -> float:
        return max(0.0, min(1.0, float(value)))

    @field_validator("MONGODB_URI", mode="before")
    @classmethod
    def sanitize_mongodb_uri(cls, value: str) -> str:
        """Trim accidental whitespace, quotes, or 'MONGODB_URI=' prefix from dashboard pastes."""
        cleaned = str(value).strip()
        if cleaned.startswith("MONGODB_URI="):
            cleaned = cleaned[len("MONGODB_URI=") :].strip()
        if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
            cleaned = cleaned[1:-1].strip()
        return cleaned

    @field_validator("BCRYPT_ROUNDS")
    @classmethod
    def validate_bcrypt_rounds(cls, value: int) -> int:
        if value < 4 or value > 16:
            raise ValueError("BCRYPT_ROUNDS must be between 4 and 16")
        return value

    @property
    def llm_all_keys(self) -> List[str]:
        """Return all configured primary and backup API keys (for redaction hygiene)."""
        raw_values = [self.LLM_API_KEY, *self.LLM_API_KEYS.split(","), *self.LLM_FALLBACK_API_KEY.split(",")]
        seen: set[str] = set()
        result: List[str] = []
        for raw in raw_values:
            k = raw.strip().strip('"').strip("'")
            if k and k not in seen:
                seen.add(k)
                result.append(k)
        return result

    @property
    def llm_provider_targets(self) -> List[tuple[str, str, str]]:
        """Build ordered failover list of (base_url, api_key, model) targets."""
        targets: List[tuple[str, str, str]] = []
        seen: set[tuple[str, str, str]] = set()

        def _append_keys(base_url: str, model: str, raw_keys: List[str]) -> None:
            clean_url = base_url.strip()
            clean_model = model.strip()
            if not (clean_url.startswith(("http://", "https://")) and clean_model):
                return
            for raw in raw_keys:
                key = raw.strip().strip('"').strip("'")
                if not key:
                    continue
                item = (clean_url, key, clean_model)
                if item not in seen:
                    seen.add(item)
                    targets.append(item)

        _append_keys(
            self.LLM_API_BASE_URL,
            self.LLM_MODEL,
            [self.LLM_API_KEY, *self.LLM_API_KEYS.split(",")],
        )
        _append_keys(
            self.LLM_FALLBACK_API_BASE_URL or self.LLM_API_BASE_URL,
            self.LLM_FALLBACK_MODEL or self.LLM_MODEL,
            self.LLM_FALLBACK_API_KEY.split(","),
        )
        return targets

    @property
    def cors_origins(self) -> List[str]:
        """Parse comma-separated CORS origins and include Capacitor native app origins."""
        origins = [
            origin.strip()
            for origin in self.CORS_ALLOWED_ORIGINS.split(",")
            if origin.strip()
        ]
        for capacitor_origin in (
            "https://localhost",
            "http://localhost",
            "capacitor://localhost",
        ):
            if capacitor_origin not in origins:
                origins.append(capacitor_origin)
        return origins

    @property
    def trusted_proxy_networks(
        self,
    ) -> List[Union[ipaddress.IPv4Network, ipaddress.IPv6Network]]:
        """Return configured trusted reverse-proxy CIDRs (auto-defaults to private hops in production)."""
        raw = self.TRUSTED_PROXY_CIDRS.strip()
        entries = [item.strip() for item in raw.split(",") if item.strip()] if raw else []
        if not entries and self.APP_ENV.strip().lower() in {"production", "staging"}:
            entries = [
                "127.0.0.0/8",
                "10.0.0.0/8",
                "172.16.0.0/12",
                "192.168.0.0/16",
                "100.64.0.0/10",
                "::1/128",
                "fc00::/7",
            ]

        networks: List[Union[ipaddress.IPv4Network, ipaddress.IPv6Network]] = []
        for entry in entries:
            try:
                networks.append(ipaddress.ip_network(entry, strict=False))
            except ValueError:
                logging.getLogger(__name__).warning("Ignoring invalid TRUSTED_PROXY_CIDRS entry: %s", entry)
        return networks


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
