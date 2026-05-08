from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.auth import get_current_scientist
from app.domain.chat import ChatRequest, ChatResponse
from app.models.scientist import Scientist
from app.services.chat import (
    answer_experiment_question,
)

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/experiment", response_model=ChatResponse, status_code=status.HTTP_200_OK)
async def chat_about_experiment(
    request: ChatRequest,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
) -> ChatResponse:
    """
    Query an LLM with context from a specific experiment.
    
    The endpoint fetches the experiment's results and associated pipeline preprocessing queue,
    builds a comprehensive context prompt, and sends it to an LLM for intelligent analysis.
    
    Args:
        request: ChatRequest with experiment_id and user prompt
        db_session: Database session (dependency injection)
        current_scientist: Authenticated scientist (dependency injection)
    
    Returns:
        ChatResponse with LLM-generated answer
    """
    return await answer_experiment_question(db_session, request)
