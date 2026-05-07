from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_model import AIModel
from app.repositories.base import BaseRepository


class AIModelRepository(BaseRepository[AIModel]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, AIModel)

    # ── lookups ──────────────────────────────────────────────────────────────

    async def get_by_name(self, model_name: str) -> AIModel | None:
        return await self.get_one(AIModel.model_name == model_name)

    async def list_by_type(self, model_type: str) -> list[AIModel]:
        stmt = (
            select(AIModel)
            .where(AIModel.model_type == model_type)
            .order_by(AIModel.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_by_status(self, status: str) -> list[AIModel]:
        stmt = (
            select(AIModel)
            .where(AIModel.training_status == status)
            .order_by(AIModel.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_completed(self) -> list[AIModel]:
        return await self.list_by_status("completed")

    # ── status transitions ────────────────────────────────────────────────────

    async def mark_running(self, model: AIModel) -> AIModel:
        model.training_status = "running"
        return await self.update(model)

    async def mark_completed(
        self,
        model: AIModel,
        metrics: dict,
        accuracy: float | None = None,
    ) -> AIModel:
        model.training_status = "completed"
        model.metrics = metrics
        model.accuracy = accuracy
        return await self.update(model)

    async def mark_failed(self, model: AIModel, reason: str) -> AIModel:
        model.training_status = "failed"
        model.metrics = {"error": reason}
        return await self.update(model)
