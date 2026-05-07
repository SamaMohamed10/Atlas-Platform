from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


# ──────────────────────────────────────────────
# Enums
# ──────────────────────────────────────────────

class ModelType(str, Enum):
    LOGISTIC_REGRESSION = "logistic_regression"
    RANDOM_FOREST = "random_forest"
    SVM = "svm"
    NEURAL_NETWORK = "neural_network"


class TrainingStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


# ──────────────────────────────────────────────
# Request / Response schemas
# ──────────────────────────────────────────────

class TrainModelRequest(BaseModel):
    file_path: str = Field(..., min_length=1, description="Path to a preprocessed microbiome dataset (CSV)")
    model_type: ModelType = Field(..., description="Type of supervised model to train")
    target_column: str = Field(..., min_length=1, description="Name of the target/label column in the dataset")
    parameters: dict[str, Any] | None = Field(
        default=None,
        description="Optional hyperparameters that override model defaults",
    )


class TrainModelResponse(BaseModel):
    status: TrainingStatus
    message: str
    model_type: ModelType
    file_path: str
    model_name: str


class ModelListResponse(BaseModel):
    models: list[ModelInfo]


class ModelInfo(BaseModel):
    id: int
    model_name: str
    model_type: str
    adjustable_parameters: dict[str, Any] | None


ModelListResponse.model_rebuild()
