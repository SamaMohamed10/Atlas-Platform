from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.dashboard import DashboardAllExperimentsResponse
from app.models.scientist import Scientist
from app.services.dashboard import list_past_experiments

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/experiments", response_model=DashboardAllExperimentsResponse)
async def get_past_experiments(
	current_scientist: Scientist = Depends(get_current_scientist),
	db_session: AsyncSession = Depends(get_db_session),
) -> DashboardAllExperimentsResponse:
	return await list_past_experiments(db_session, current_scientist.id)