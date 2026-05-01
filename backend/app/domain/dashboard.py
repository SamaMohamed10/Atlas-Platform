from pydantic import BaseModel, ConfigDict


class DashboardExperimentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    experiment_id: int
    pipeline_id: int
    results_type: str
    results: str | None


class DashboardAllExperimentsResponse(BaseModel):
    experiments: list[DashboardExperimentSummary]
