from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.domain.statistical_model import (
    RunStatisticalAnalysisRequest,
    RunStatisticalAnalysisResponse,
    StatisticalAnalysisInfo,
    StatisticalAnalysisListResponse,
)
from app.repositories.statistical_analyses import StatisticalAnalysisRepository
from app.services.statistical_inference import (
    get_analysis_by_name,
    list_all_analyses,
    run_statistical_analysis_service,
)

router = APIRouter(prefix="/statistical-models", tags=["statistical-models"])


@router.post(
    "/run",
    response_model=RunStatisticalAnalysisResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Run a statistical analysis on a microbiome dataset",
    description=(
        "Accepts a CSV file path and an analysis type "
        "(ancom_bc2 | alpha_diversity | beta_diversity | spiec_easi), "
        "runs the analysis synchronously, persists results to the database, "
        "and returns the full results payload."
    ),
)
async def run_analysis(
    request: RunStatisticalAnalysisRequest,
    session: AsyncSession = Depends(get_db_session),
) -> RunStatisticalAnalysisResponse:
    try:
        return await run_statistical_analysis_service(request, session)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


@router.get(
    "/",
    response_model=StatisticalAnalysisListResponse,
    summary="List all statistical analyses",
)
async def list_analyses(
    session: AsyncSession = Depends(get_db_session),
) -> StatisticalAnalysisListResponse:
    return await list_all_analyses(session)


@router.get(
    "/{analysis_name}",
    response_model=StatisticalAnalysisInfo,
    summary="Retrieve a single statistical analysis by its unique name",
)
async def get_analysis(
    analysis_name: str,
    session: AsyncSession = Depends(get_db_session),
) -> StatisticalAnalysisInfo:
    record = await get_analysis_by_name(analysis_name, session)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Analysis '{analysis_name}' not found.",
        )
    return StatisticalAnalysisInfo(
        id=record.id,
        analysis_name=record.analysis_name,
        analysis_type=record.analysis_type,
        parameters=record.parameters,
        results=record.results,
        status=record.status,
    )


@router.delete(
    "/{analysis_name}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a statistical analysis by name",
)
async def delete_analysis(
    analysis_name: str,
    session: AsyncSession = Depends(get_db_session),
) -> None:
    record = await get_analysis_by_name(analysis_name, session)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Analysis '{analysis_name}' not found.",
        )
    repo = StatisticalAnalysisRepository(session)
    await repo.delete(record)
