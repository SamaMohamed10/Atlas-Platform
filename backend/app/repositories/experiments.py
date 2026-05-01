from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.experiment import Experiment
from app.models.pipeline import Pipeline
from app.repositories.base import BaseRepository


class ExperimentRepository(BaseRepository[Experiment]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, Experiment)

    async def list_by_scientist(self, scientist_id: int) -> list[Experiment]:
        stmt = (
            select(Experiment)
            .join(Pipeline, Experiment.pipeline_id == Pipeline.id)
            .where(Pipeline.scientist_id == scientist_id)
            .order_by(Experiment.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
