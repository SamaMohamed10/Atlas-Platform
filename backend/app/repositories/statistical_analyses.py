from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.statistical_analysis import StatisticalAnalysis
from app.repositories.base import BaseRepository


class StatisticalAnalysisRepository(BaseRepository[StatisticalAnalysis]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, StatisticalAnalysis)

    # ── Lookups ───────────────────────────────────────────────────────────────

    async def get_by_name(self, analysis_name: str) -> StatisticalAnalysis | None:
        return await self.get_one(StatisticalAnalysis.analysis_name == analysis_name)

    async def list_by_type(self, analysis_type: str) -> list[StatisticalAnalysis]:
        stmt = (
            select(StatisticalAnalysis)
            .where(StatisticalAnalysis.analysis_type == analysis_type)
            .order_by(StatisticalAnalysis.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_by_status(self, status: str) -> list[StatisticalAnalysis]:
        stmt = (
            select(StatisticalAnalysis)
            .where(StatisticalAnalysis.status == status)
            .order_by(StatisticalAnalysis.id.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_completed(self) -> list[StatisticalAnalysis]:
        return await self.list_by_status("completed")

    # ── Status transitions ────────────────────────────────────────────────────

    async def mark_running(self, record: StatisticalAnalysis) -> StatisticalAnalysis:
        record.status = "running"
        return await self.update(record)

    async def mark_completed(
        self,
        record: StatisticalAnalysis,
        results: dict,
    ) -> StatisticalAnalysis:
        record.status = "completed"
        record.results = results
        return await self.update(record)

    async def mark_failed(
        self,
        record: StatisticalAnalysis,
        reason: str,
    ) -> StatisticalAnalysis:
        record.status = "failed"
        record.results = {"error": reason}
        return await self.update(record)
