from fastapi import APIRouter, HTTPException, status

from app.domain.pipeline import PipelineTriggerRequest, PipelineTriggerResponse
from app.services.ai_inference import trigger_cross_sectional_pipeline

router = APIRouter(prefix="/pipelines", tags=["pipelines"])


@router.post("/trigger", response_model=PipelineTriggerResponse, status_code=status.HTTP_202_ACCEPTED)
async def trigger_pipeline(request: PipelineTriggerRequest) -> PipelineTriggerResponse:
    try:
        return await trigger_cross_sectional_pipeline(request.file_path)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc