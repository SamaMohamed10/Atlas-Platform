"""
statistical_inference.py
~~~~~~~~~~~~~~~~~~~~~~~~
Service layer that:
  1. Accepts a statistical analysis request
  2. Builds a unique analysis name
  3. Persists a StatisticalAnalysis record (status = queued → running → completed/failed)
  4. Dispatches to the appropriate statistical analysis runner
  5. Saves results back to the DB row
  6. Returns a response domain object
"""

from __future__ import annotations

import io
import logging
import os
import tempfile
from datetime import datetime, timezone

import pandas as pd
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.statistical_model import (
    RunStatisticalAnalysisRequest,
    RunStatisticalAnalysisResponse,
    StatisticalAnalysisInfo,
    StatisticalAnalysisListResponse,
    StatisticalAnalysisStatus,
)
from app.models.statistical_analysis import StatisticalAnalysis
from app.repositories.statistical_analyses import StatisticalAnalysisRepository
from app.services.statistical_models import run_statistical_analysis

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────


def _build_analysis_name(analysis_type: str) -> str:
    ts = datetime.now(tz=timezone.utc).strftime("%Y%m%d_%H%M%S")
    return f"{analysis_type}_{ts}"


async def _resolve_to_temp_csv(
    file_path: str, session: AsyncSession
) -> tuple[str, bool]:
    """Resolve 'database:data:<id>' to a real temp CSV. Returns (path, is_temp)."""
    if not file_path.startswith("database:data:"):
        return file_path, False

    try:
        data_id = int(file_path.split(":")[-1])
    except ValueError:
        raise ValueError(f"Malformed dataset reference: '{file_path}'")

    from sqlalchemy import select
    from app.models.data import Data

    result = await session.execute(select(Data).where(Data.id == data_id))
    record = result.scalar_one_or_none()
    if record is None:
        raise ValueError(f"Dataset id={data_id} not found.")
    if not record.data_file_blob:
        raise ValueError(f"Dataset id={data_id} has no file blob stored.")

    blob: bytes = record.data_file_blob
    fname: str = record.data_file_path or "data.csv"
    fname_lower = fname.lower()

    if fname_lower.endswith(".xlsx"):
        df = pd.read_excel(io.BytesIO(blob))
    elif fname_lower.endswith((".tsv", ".txt")):
        df = pd.read_csv(io.BytesIO(blob), sep="\t")
    else:
        try:
            df = pd.read_csv(io.BytesIO(blob))
        except Exception:
            df = pd.read_csv(io.BytesIO(blob), sep="\t")

    tmp = tempfile.NamedTemporaryFile(suffix=".csv", delete=False, mode="w")
    df.to_csv(tmp, index=False)
    tmp.close()
    logger.info("Resolved '%s' → temp CSV '%s' (%d rows)", file_path, tmp.name, len(df))
    return tmp.name, True


# ──────────────────────────────────────────────────────────────────────────────
# Core service functions
# ──────────────────────────────────────────────────────────────────────────────


async def run_statistical_analysis_service(
    request: RunStatisticalAnalysisRequest,
    session: AsyncSession,
) -> RunStatisticalAnalysisResponse:
    repo = StatisticalAnalysisRepository(session)

    analysis_name = _build_analysis_name(request.analysis_type.value)

    # ── 0. Resolve database blob reference to a real CSV path ────────────────
    resolved_path, is_temp = await _resolve_to_temp_csv(request.file_path, session)

    # ── 1. Persist initial record (queued) ───────────────────────────────────
    db_record = StatisticalAnalysis(
        analysis_name=analysis_name,
        analysis_type=request.analysis_type.value,
        parameters=request.parameters,
        dataset_path=request.file_path,  # store original reference
        group_column=request.group_column,
        metadata_columns=request.metadata_columns,
        status=StatisticalAnalysisStatus.QUEUED.value,
    )
    await repo.add(db_record)
    logger.info("Registered statistical analysis '%s' (queued)", analysis_name)

    # ── 2. Mark running ───────────────────────────────────────────────────────
    await repo.mark_running(db_record)

    # ── 3. Run analysis ───────────────────────────────────────────────────────
    try:
        result = run_statistical_analysis(
            analysis_type=request.analysis_type.value,
            file_path=resolved_path,
            group_column=request.group_column,
            metadata_columns=request.metadata_columns,
            params=request.parameters,
        )
    except Exception as exc:
        await repo.mark_failed(db_record, reason=str(exc))
        logger.exception("Statistical analysis '%s' failed: %s", analysis_name, exc)
        raise ValueError(f"Statistical analysis failed: {exc}") from exc
    finally:
        if is_temp and os.path.exists(resolved_path):
            os.unlink(resolved_path)

    # ── 4. Persist results ────────────────────────────────────────────────────
    await repo.mark_completed(db_record, results=result.results)
    logger.info("Statistical analysis '%s' complete", analysis_name)

    return RunStatisticalAnalysisResponse(
        status=StatisticalAnalysisStatus.COMPLETED,
        analysis_type=request.analysis_type,
        file_path=request.file_path,
        analysis_name=analysis_name,
        message=result.summary,
        results=result.results,
    )


async def list_all_analyses(session: AsyncSession) -> StatisticalAnalysisListResponse:
    repo = StatisticalAnalysisRepository(session)
    records = await repo.list_all()
    return StatisticalAnalysisListResponse(
        analyses=[
            StatisticalAnalysisInfo(
                id=r.id,
                analysis_name=r.analysis_name,
                analysis_type=r.analysis_type,
                parameters=r.parameters,
                results=r.results,
                status=r.status,
            )
            for r in records
        ]
    )


async def get_analysis_by_name(
    analysis_name: str,
    session: AsyncSession,
) -> StatisticalAnalysis | None:
    repo = StatisticalAnalysisRepository(session)
    return await repo.get_by_name(analysis_name)
