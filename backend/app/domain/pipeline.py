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
    preprocessing_steps: list[str] = Field(
        default_factory=list,
        description="Ordered list of step IDs: clr_ilr | zero_inflation | batch_correction | rarefaction | prevalence | phylogenetic_ilr",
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
    preprocessing_steps: list[str]
    metrics: ExperimentMetrics
    message: str
    created_at: str


# ── Listing ───────────────────────────────────────────────────────────────────


class ExperimentListItem(BaseModel):
    experiment_id: int
    pipeline_id: int
    experiment_name: str
    status: str
    model_type: str
    is_public: bool
    model_category: str
    preprocessing_steps: list[str]
    metrics: ExperimentMetrics
    created_at: str
    duration_seconds: float | None = None


class ExperimentListResponse(BaseModel):
    experiments: list[ExperimentListItem]
