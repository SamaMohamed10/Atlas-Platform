import os
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI

if __name__ == "__main__":
    backend_root = os.path.dirname(os.path.dirname(__file__))
    if backend_root not in sys.path:
        sys.path.append(backend_root)

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.dashboard import router as dashboard_router
from app.api.pipelines import router as pipelines_router
from app.api.ingestion import router as ingestion_router
from app.core.database import Base, engine
from app.core.db_validation import initialize_database_alembic

# Import models so SQLAlchemy metadata includes all ER entities.
# Moving this to the top level is generally cleaner, though inside the lifespan works too.
from app.models import *  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- STARTUP LOGIC ---
    print("Initializing Atlas Backend...")
    
    # Validate database state (Alembic migrations should have already run via entrypoint.sh)
    await initialize_database_alembic(engine, Base.metadata)
    
    yield  # The application runs and serves requests while yielded
    
    # --- SHUTDOWN LOGIC ---
    # You can cleanly close your async engine connections here when the container stops
    print("Shutting down and cleaning up resources...")
    await engine.dispose()


# Initialize FastAPI with the lifespan context manager
app = FastAPI(
    title="Atlas Backend", 
    version="0.1.0",
    lifespan=lifespan
)

app.include_router(auth_router)
app.include_router(chat_router)
app.include_router(dashboard_router)
app.include_router(pipelines_router)
app.include_router(ingestion_router)


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=os.getenv("APP_ENV") == "local",
    )