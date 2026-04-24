from fastapi import FastAPI

from app.api.pipelines import router as pipelines_router
from app.core.database import Base, engine

app = FastAPI(title="Atlas Backend", version="0.1.0")

app.include_router(pipelines_router)


@app.on_event("startup")
async def create_tables() -> None:
    # Import models so SQLAlchemy metadata includes all ER entities.
    from app import models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}