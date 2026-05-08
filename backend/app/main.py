import os
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
from app.api.ai_models import router as ai_models_router

# Import models so SQLAlchemy metadata includes all ER entities.
# Moving this to the top level is generally cleaner, though inside the lifespan works too.
from app.models import *  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- STARTUP LOGIC ---
    print("Initializing Atlas Backend database...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    yield  # The application runs and serves requests while yielded

    # --- SHUTDOWN LOGIC ---
    # You can cleanly close your async engine connections here when the container stops
    print("Shutting down and cleaning up resources...")
    await engine.dispose()


# Initialize FastAPI with the lifespan context manager
app = FastAPI(title="Atlas Backend", version="0.1.0", lifespan=lifespan)

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOW_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(chat_router)
app.include_router(dashboard_router)
app.include_router(pipelines_router)
app.include_router(ingestion_router)
app.include_router(ai_models_router)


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
