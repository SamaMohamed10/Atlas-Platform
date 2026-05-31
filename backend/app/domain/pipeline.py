"""
domain/pipeline.py
~~~~~~~~~~~~~~~~~~
Pydantic schemas for pipeline trigger and full experiment run endpoints.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

# ── Legacy trigger (kept for backward-compat) ─────────────────────────────────


class PipelineTriggerRequest(BaseModel):
    file_path: str = Field(..., min_length=1)


class PipelineTriggerResponse(BaseModel):
    status: str
    message: str
    file_path: str


# ── Full experiment run ───────────────────────────────────────────────────────


class RunExperimentRequest(BaseModel):
    experiment_name: str = Field(
        ..., min_length=1, description="Unique display name for this run"
    )
    data_id: int = Field(..., description="ID returned by /ingestion/upload")
    preprocessing_steps: list[Any] = Field(
        default_factory=list,
        description="Ordered list of step configs (either strings or dictionaries)",
    )
    model_category: str = Field(
        ...,
        description="supervised | unsupervised | self_supervised | statistical",
    )
    model_type: str = Field(
        ...,
        description="Specific algorithm, e.g. random_forest / kmeans / simclr / ancom_bc2",
    )
    is_public: bool = Field(
        default=False,
        description="Whether the experiment should be visible to others",
    )
    hyperparameters: dict[str, Any] | None = Field(default=None)
    target_column: str | None = Field(
        default=None,
        description="Required when model_category = supervised",
    )
    group_column: str | None = Field(
        default=None,
        description="Required when model_category = statistical",
    )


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
    pipeline_id: int
    experiment_name: str
    status: str
    model_type: str
    is_public: bool
    model_category: str
    preprocessing_steps: list[Any]
    metrics: ExperimentMetrics
    message: str
    created_at: str


class RunFromPipelineRequest(BaseModel):
    experiment_name: str = Field(..., min_length=1)
    data_id: int = Field(...)
    is_public: bool = Field(default=False)
    target_column: str | None = Field(default=None)
    group_column: str | None = Field(default=None)


class UpdateExperimentRequest(BaseModel):
    experiment_name: str | None = Field(
        default=None,
        min_length=1,
        description="Optional new display name for the experiment.",
    )
    is_public: bool | None = Field(
        default=None,
        description="Optional new visibility flag for the experiment.",
    )
    # Experiment-level edits only; pipeline-level fields moved to UpdatePipelineRequest


class UpdatePipelineRequest(BaseModel):
    pipeline_name: str | None = Field(
        default=None,
        min_length=1,
        description="Optional new display name for the pipeline.",
    )
    model_type: str | None = Field(
        default=None,
        description="Optional new model type to use for this pipeline (e.g. random_forest).",
    )
    hyperparameters: dict[str, Any] | None = Field(
        default=None,
        description="Optional hyperparameter updates. When `model_type` is omitted or unchanged, only existing keys will be updated.",
    )
    operations_queue: list[str] | None = Field(
        default=None,
        description="Optional new preprocessing operations queue to apply for this pipeline.",
    )


# ── Listing ───────────────────────────────────────────────────────────────────


class ExperimentListItem(BaseModel):
    experiment_id: int
    pipeline_id: int
    experiment_name: str
    status: str
    model_type: str
    is_public: bool
    model_category: str
    preprocessing_steps: list[Any]
    metrics: ExperimentMetrics
    created_at: str
    duration_seconds: float | None = None
    data_id: int | None = None


class ExperimentListResponse(BaseModel):
    experiments: list[ExperimentListItem]


class UpdateExperimentResponse(BaseModel):
    experiment: ExperimentListItem
    message: str
    pipeline_hyperparameters: dict[str, Any] | None = None


class PipelineItem(BaseModel):
    pipeline_id: int
    name: str
    model_type: str | None = None
    hyperparameters: dict[str, Any] | None = None
    operations_queue: list[str] | None = None


class SaveOrRunRequest(BaseModel):
    pipeline_name: str | None = Field(
        default=None,
        min_length=1,
        description="Optional name to save the pipeline under.",
    )
    experiment_name: str | None = Field(
        default=None,
        min_length=1,
        description="Optional name for the experiment to run. Requires `pipeline_name` and `data_id` to run.",
    )
    data_id: int | None = Field(default=None)
    preprocessing_steps: list[str] = Field(default_factory=list)
    model_category: str | None = Field(default=None)
    model_type: str | None = Field(default=None)
    is_public: bool = Field(default=False)
    hyperparameters: dict[str, Any] | None = Field(default=None)
    target_column: str | None = Field(default=None)
    group_column: str | None = Field(default=None)


class SaveOrRunResponse(BaseModel):
    pipeline: PipelineItem
    experiment: RunExperimentResponse | None = None
    message: str


class PipelineDetailResponse(BaseModel):
    pipeline: PipelineItem
    experiments: list[ExperimentListItem]
