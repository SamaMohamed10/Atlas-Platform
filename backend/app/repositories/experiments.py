from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.experiment import Experiment
from app.repositories.base import BaseRepository


class ExperimentRepository(BaseRepository[Experiment]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, Experiment)

    async def list_by_scientist(self, scientist_id: int) -> list[Experiment]:
        stmt = (
            select(Experiment)
            .where(Experiment.scientist_id == scientist_id)
            .order_by(Experiment.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_name(self, scientist_id: int, name: str) -> Experiment | None:
        stmt = (
            select(Experiment)
            .where(Experiment.scientist_id == scientist_id)
            .where(Experiment.name == name)
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_public(
        self,
        *,
        offset: int = 0,
        limit: int = 20,
        exclude_scientist_id: int | None = None,
    ) -> list[Experiment]:
        stmt = (
            select(Experiment)
            .options(joinedload(Experiment.scientist))
            .where(Experiment.is_public.is_(True))
            .order_by(Experiment.id.desc())
            .offset(offset)
            .limit(limit)
        )
        if exclude_scientist_id is not None:
            stmt = stmt.where(Experiment.scientist_id != exclude_scientist_id)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def count_public(self, *, exclude_scientist_id: int | None = None) -> int:
        stmt = (
            select(func.count(Experiment.id))
            .where(Experiment.is_public.is_(True))
        )
        if exclude_scientist_id is not None:
            stmt = stmt.where(Experiment.scientist_id != exclude_scientist_id)
        result = await self.session.execute(stmt)
        return int(result.scalar_one() or 0)

    async def list_by_data_id(self, data_id: int) -> list[Experiment]:
        return await self.list_filtered(Experiment.data_id == data_id, offset=0, limit=10_000)

    async def get_with_pipeline_by_ids(self, experiment_ids: list[int]) -> list[Experiment]:
        stmt = (
            select(Experiment)
            .where(Experiment.id.in_(experiment_ids))
            .options(joinedload(Experiment.scientist))
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
