from pydantic import BaseModel, ConfigDict, Field


class ChatRequest(BaseModel):
    experiment_id: int = Field(..., gt=0, description="ID of the experiment to query")
    prompt: str = Field(..., min_length=1, max_length=2000, description="User question about the experiment")


class ChatResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    answer: str = Field(..., description="LLM-generated response based on experiment context")
    experiment_id: int = Field(..., description="ID of the experiment queried")
    pipeline_id: int = Field(..., description="ID of the associated pipeline")
