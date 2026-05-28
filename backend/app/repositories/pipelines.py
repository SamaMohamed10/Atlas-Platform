from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.pipeline import Pipeline
from app.repositories.base import BaseRepository


class PipelineRepository(BaseRepository[Pipeline]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, Pipeline)

    async def list_by_scientist(self, scientist_id: int) -> list[Pipeline]:
        stmt = (
            select(Pipeline)
            .where(Pipeline.scientist_id == scientist_id)
            .order_by(Pipeline.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_scientist_and_name(
        self,
        scientist_id: int,
        name: str,
    ) -> Pipeline | None:
        return await self.get_one(
            Pipeline.scientist_id == scientist_id,
            Pipeline.name == name,
        )

    async def list_by_data_id(self, data_id: int) -> list[Pipeline]:
        stmt = select(Pipeline).where(Pipeline.data_id == data_id)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())