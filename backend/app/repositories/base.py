from __future__ import annotations

from typing import Generic, TypeVar

from sqlalchemy import literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import Base

TModel = TypeVar("TModel", bound=Base)


class BaseRepository(Generic[TModel]):
    def __init__(self, session: AsyncSession, model: type[TModel]) -> None:
        self.session = session
        self.model = model

    async def get_by_id(self, entity_id: int) -> TModel | None:
        return await self.session.get(self.model, entity_id)

    async def get_one(self, *filters) -> TModel | None:
        stmt = select(self.model).where(*filters).limit(1)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_all(self) -> list[TModel]:
        result = await self.session.execute(select(self.model))
        return list(result.scalars().all())

    async def list_filtered(
        self,
        *filters,
        offset: int = 0,
        limit: int = 100,
    ) -> list[TModel]:
        stmt = select(self.model).where(*filters).offset(offset).limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def exists(self, *filters) -> bool:
        stmt = select(literal(1)).select_from(self.model).where(*filters).limit(1)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def add(
        self, entity: TModel, *, commit: bool = True, refresh: bool = True
    ) -> TModel:
        self.session.add(entity)
        if commit:
            await self.session.commit()
            if refresh:
                await self.session.refresh(entity)
        return entity

    async def update(
        self, entity: TModel, *, commit: bool = True, refresh: bool = True
    ) -> TModel:
        if commit:
            await self.session.commit()
            if refresh:
                await self.session.refresh(entity)
        return entity

    async def delete(self, entity: TModel, *, commit: bool = True) -> None:
        await self.session.delete(entity)
        if commit:
            await self.session.commit()
