from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data import Data
from app.repositories.base import BaseRepository


class DataRepository(BaseRepository[Data]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, Data)

    async def list_by_scientist(self, scientist_id: int) -> list[Data]:
        stmt = (
            select(Data)
            .where(Data.scientist_id == scientist_id)
            .order_by(Data.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_by_scientist_and_id(self, scientist_id: int, data_id: int) -> Data | None:
        return await self.get_one(Data.scientist_id == scientist_id, Data.id == data_id)