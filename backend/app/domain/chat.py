from pydantic import BaseModel, ConfigDict, Field


class ChatRequest(BaseModel):
    experiment_id: int | None = Field(
        default=None,
        gt=0,
        description="Optional ID of the experiment to query",
    )
    experiment_ids: list[int] | None = Field(
        default=None,
        description="Optional list of experiment IDs to compare",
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
    experiment_ids: list[int] = Field(default_factory=list, description="IDs of all experiments included in the response context")
    pipeline_ids: list[int] = Field(default_factory=list, description="IDs of all pipelines included in the response context")


class ThreadListItem(BaseModel):
    id: int
    title: str | None
    summary: str | None
    updated_at: str


class ThreadCreateRequest(BaseModel):
    title: str | None = None


class MessageItem(BaseModel):
    id: int
    role: str
    content: str
    sequence: int
    metadata: dict | None = None
    created_at: str


class MessageCreateRequest(BaseModel):
    thread_id: int
    prompt: str


class ThreadMessagesResponse(BaseModel):
    messages: list[MessageItem]

