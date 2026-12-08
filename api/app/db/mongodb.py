"""MongoDB Atlas asynchronous connection lifecycle using Motor."""

import logging
from typing import Optional
from urllib.parse import urlsplit

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import PyMongoError

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailableException
from app.db.indexes import ensure_collections_and_indexes

logger = logging.getLogger(__name__)


class MongoDBManager:
    """Manages the singleton Motor client and database handle."""

    client: Optional[AsyncIOMotorClient] = None
    db: Optional[AsyncIOMotorDatabase] = None

    async def connect(self) -> None:
        """Connect to MongoDB Atlas, verify connectivity, and initialize indexes."""
        settings = get_settings()
        parsed = urlsplit(settings.MONGODB_URI)
        logger.info(
            "Connecting to MongoDB Atlas database '%s' (user='%s', host='%s')...",
            settings.MONGODB_DB_NAME,
            parsed.username or "<none>",
            parsed.hostname or "<none>",
        )

        self.client = AsyncIOMotorClient(
            settings.MONGODB_URI,
            minPoolSize=settings.MONGODB_MIN_POOL_SIZE,
            maxPoolSize=settings.MONGODB_MAX_POOL_SIZE,
            serverSelectionTimeoutMS=settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
        )
        self.db = self.client[settings.MONGODB_DB_NAME]

        # Force an actual round-trip ping to verify Atlas reachability & auth
        await self.client.admin.command("ping")
        await ensure_collections_and_indexes(self.db)
        logger.info("Connected to MongoDB Atlas successfully.")

    async def disconnect(self) -> None:
        """Close the MongoDB connection pool cleanly."""
        if self.client is not None:
            self.client.close()
            self.client = None
            self.db = None
            logger.info("MongoDB Atlas connection closed.")

    async def ping(self) -> bool:
        """Check whether MongoDB Atlas is currently reachable."""
        if self.client is None:
            return False
        try:
            await self.client.admin.command("ping")
            return True
        except PyMongoError as exc:
            logger.warning("MongoDB ping failed: %s", exc)
            return False

    def get_database(self) -> AsyncIOMotorDatabase:
        """Return the active database instance or raise 503."""
        if self.db is None:
            raise ServiceUnavailableException("Database connection is not initialized.")
        return self.db


mongo_manager = MongoDBManager()


def get_db() -> AsyncIOMotorDatabase:
    """FastAPI dependency returning the active Motor database."""
    return mongo_manager.get_database()
