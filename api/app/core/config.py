"""FastAPI application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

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

    STORAGE_BACKEND: str = "local"
    STORAGE_LOCAL_DIR: str = "uploads"
    MAX_IMAGE_UPLOAD_BYTES: int = 2 * 1024 * 1024
    MAX_DOCUMENT_UPLOAD_BYTES: int = 5 * 1024 * 1024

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


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
