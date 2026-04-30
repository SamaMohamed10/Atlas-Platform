from pydantic import BaseModel, Field


class PipelineTriggerRequest(BaseModel):
    file_path: str = Field(..., min_length=1, description="Path to a cross-sectional tabular dataset")


class PipelineTriggerResponse(BaseModel):
    status: str
    message: str
    file_path: str