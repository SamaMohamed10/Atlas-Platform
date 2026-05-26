from pydantic import BaseModel, ConfigDict, Field


class ChatRequest(BaseModel):
    experiment_id: int | None = Field(
        default=None,
        gt=0,
        description="Optional ID of the experiment to query",
    )
    prompt: str | None = Field(
        default=None,
        min_length=1,
        max_length=2000,
        description="Optional user question about the experiment",
    )


class ChatResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    answer: str = Field(..., description="LLM-generated response based on experiment context")
    experiment_id: int = Field(..., description="ID of the experiment queried")
    pipeline_id: int = Field(..., description="ID of the associated pipeline")
