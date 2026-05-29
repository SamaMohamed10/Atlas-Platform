from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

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
            .options(joinedload(Experiment.pipeline))
            .where(Pipeline.scientist_id == scientist_id)
            .order_by(Experiment.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_by_pipeline_id(self, pipeline_id: int) -> list[Experiment]:
        return await self.list_filtered(Experiment.pipeline_id == pipeline_id, offset=0, limit=10_000)

    async def list_by_data_id(self, data_id: int) -> list[Experiment]:
        return await self.list_filtered(Experiment.data_id == data_id, offset=0, limit=10_000)

    async def get_with_pipeline_by_ids(self, experiment_ids: list[int]) -> list[Experiment]:
        stmt = (
            select(Experiment)
            .where(Experiment.id.in_(experiment_ids))
            .options(joinedload(Experiment.pipeline))
        )
        result = await self.session.execute(stmt)
        return list(result.unique().scalars().all())
