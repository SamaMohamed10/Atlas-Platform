from pydantic import BaseModel, ConfigDict


class DashboardExperimentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    experiment_id: int
    pipeline_id: int
    pipeline_name: str
    experiment_name: str
    is_public: bool
    status: str
    model_type: str | None = None
    results_type: str
    results: str | None


class DashboardAllExperimentsResponse(BaseModel):
    experiments: list[DashboardExperimentSummary]
