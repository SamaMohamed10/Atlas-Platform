from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.mlflow import PublicExperimentsResponse
from app.models.scientist import Scientist
from app.services.mlflow import list_public_experiments

router = APIRouter(prefix="/mlflow", tags=["mlflow"])


@router.get("/public-experiments", response_model=PublicExperimentsResponse)
async def get_public_experiments(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
    page: int = Query(1, ge=1),
    page_size: int = Query(6, ge=1, le=50),
) -> PublicExperimentsResponse:
    return await list_public_experiments(db_session, current_scientist.id, page=page, page_size=page_size)