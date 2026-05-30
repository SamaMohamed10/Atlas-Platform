from pydantic import BaseModel, ConfigDict

from app.domain.pipeline import ExperimentMetrics


class PublicExperimentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    experiment_id: int
    pipeline_id: int
    pipeline_name: str
    experiment_name: str
    owner_name: str
    is_public: bool
    status: str
    model_type: str | None = None
    model_category: str
    preprocessing_steps: list[str | dict[str, object]]
    metrics: ExperimentMetrics
    created_at: str
    duration_seconds: float | None = None


class PublicExperimentsResponse(BaseModel):
    experiments: list[PublicExperimentSummary]
    page: int
    page_size: int
    total: int
    has_more: bool