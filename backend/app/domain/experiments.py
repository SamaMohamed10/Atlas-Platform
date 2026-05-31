from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class RunExperimentRequest(BaseModel):
    experiment_name: str = Field(..., min_length=1)
    data_id: int
    preprocessing_steps: list[Any] = Field(default_factory=list)
    model_category: str
    model_type: str
    is_public: bool = False
    hyperparameters: dict[str, Any] | None = None
    target_column: str | None = None
    group_column: str | None = None


class ExperimentMetrics(BaseModel):
    accuracy: float | None = None
    f1_weighted: float | None = None
    roc_auc: float | None = None
    silhouette: float | None = None
    ari: float | None = None
    nmi: float | None = None
    calinski_harabasz: float | None = None
    davies_bouldin: float | None = None
    extra: dict[str, Any] | None = None


class RunExperimentResponse(BaseModel):
    experiment_id: int
    experiment_name: str
    status: str
    model_type: str
    is_public: bool
    model_category: str
    preprocessing_steps: list[Any]
    metrics: ExperimentMetrics
    message: str
    created_at: str


class UpdateExperimentRequest(BaseModel):
    experiment_name: str | None = Field(default=None, min_length=1)
    is_public: bool | None = None


class ExperimentListItem(BaseModel):
    experiment_id: int
    experiment_name: str
    status: str
    model_type: str
    is_public: bool
    model_category: str
    preprocessing_steps: list[Any]
    metrics: ExperimentMetrics
    created_at: str
    duration_seconds: float | None = None


class ExperimentListResponse(BaseModel):
    experiments: list[ExperimentListItem]


class UpdateExperimentResponse(BaseModel):
    experiment: ExperimentListItem
    message: str
    model_hyperparameters: dict[str, Any] | None = None
