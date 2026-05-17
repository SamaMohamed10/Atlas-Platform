from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


# ──────────────────────────────────────────────
# Enums
# ──────────────────────────────────────────────

class StatisticalModelType(str, Enum):
    ANCOM_BC2 = "ancom_bc2"
    ALPHA_DIVERSITY = "alpha_diversity"
    BETA_DIVERSITY = "beta_diversity"
    SPIEC_EASI = "spiec_easi"


class StatisticalAnalysisStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


# ──────────────────────────────────────────────
# Request / Response schemas
# ──────────────────────────────────────────────

class RunStatisticalAnalysisRequest(BaseModel):
    file_path: str = Field(
        ..., min_length=1,
        description="Path to a preprocessed microbiome OTU/ASV count table (CSV). "
                    "Rows = samples, columns = taxa (plus optional metadata columns).",
    )
    analysis_type: StatisticalModelType = Field(
        ..., description="Which statistical analysis to run."
    )
    # Shared optional fields
    metadata_columns: list[str] | None = Field(
        default=None,
        description=(
            "Column name(s) that contain sample metadata / covariates "
            "(e.g. ['Group', 'Age']). Used by ANCOM-BC2 and beta diversity."
        ),
    )
    group_column: str | None = Field(
        default=None,
        description="Primary grouping variable for differential abundance / diversity tests.",
    )
    parameters: dict[str, Any] | None = Field(
        default=None,
        description="Optional analysis-specific hyperparameters that override defaults.",
    )


class RunStatisticalAnalysisResponse(BaseModel):
    status: StatisticalAnalysisStatus
    analysis_type: StatisticalModelType
    file_path: str
    analysis_name: str
    message: str
    results: dict[str, Any]


class StatisticalAnalysisInfo(BaseModel):
    id: int
    analysis_name: str
    analysis_type: str
    parameters: dict[str, Any] | None
    results: dict[str, Any] | None
    status: str


class StatisticalAnalysisListResponse(BaseModel):
    analyses: list[StatisticalAnalysisInfo]
