from app.domain.pipeline import PipelineTriggerResponse


async def trigger_cross_sectional_pipeline(file_path: str) -> PipelineTriggerResponse:
    return PipelineTriggerResponse(
        status="queued",
        message="Cross-sectional pipeline accepted for processing.",
        file_path=file_path,
    )