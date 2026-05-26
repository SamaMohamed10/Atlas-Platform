from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field

# ──────────────────────────────────────────────
# Enums
# ──────────────────────────────────────────────


class ModelType(str, Enum):
    # Supervised
    LOGISTIC_REGRESSION = "logistic_regression"
    RANDOM_FOREST = "random_forest"
    SVM = "svm"
    NEURAL_NETWORK = "neural_network"
    # Unsupervised
    KMEANS = "kmeans"
    DBSCAN = "dbscan"
    HIERARCHICAL = "hierarchical"
    PCA = "pca"
    UMAP = "umap"
    AUTOENCODER = "autoencoder"
    # Self-supervised
    SIMCLR = "simclr"
    BYOL = "byol"
    MAE = "mae"
    TS2VEC = "ts2vec"
    CPC = "cpc"
    TSTCC = "tstcc"
    CDCC = "cdcc"


_SUPERVISED_TYPES: frozenset[str] = frozenset(
    {
        ModelType.LOGISTIC_REGRESSION,
        ModelType.RANDOM_FOREST,
        ModelType.SVM,
        ModelType.NEURAL_NETWORK,
    }
)

_UNSUPERVISED_TYPES: frozenset[str] = frozenset(
    {
        ModelType.KMEANS,
        ModelType.DBSCAN,
        ModelType.HIERARCHICAL,
        ModelType.PCA,
        ModelType.UMAP,
        ModelType.AUTOENCODER,
    }
)

_SELF_SUPERVISED_TYPES: frozenset[str] = frozenset(
    {
        ModelType.SIMCLR,
        ModelType.BYOL,
        ModelType.MAE,
        ModelType.TS2VEC,
        ModelType.CPC,
        ModelType.TSTCC,
        ModelType.CDCC,
    }
)


def is_supervised(model_type: ModelType | str) -> bool:
    return str(model_type) in _SUPERVISED_TYPES or model_type in _SUPERVISED_TYPES


def is_unsupervised(model_type: ModelType | str) -> bool:
    return str(model_type) in _UNSUPERVISED_TYPES or model_type in _UNSUPERVISED_TYPES


def is_self_supervised(model_type: ModelType | str) -> bool:
    return (
        str(model_type) in _SELF_SUPERVISED_TYPES
        or model_type in _SELF_SUPERVISED_TYPES
    )


class TrainingStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


# ──────────────────────────────────────────────
# Request / Response schemas
# ──────────────────────────────────────────────


class TrainModelRequest(BaseModel):
    file_path: str = Field(
        ..., min_length=1, description="Path to a preprocessed microbiome dataset (CSV)"
    )
    model_type: ModelType = Field(..., description="Type of supervised model to train")
    target_column: str = Field(
        ..., min_length=1, description="Name of the target/label column in the dataset"
    )
    parameters: dict[str, Any] | None = Field(
        default=None,
        description="Optional hyperparameters that override model defaults",
    )


class TrainUnsupervisedModelRequest(BaseModel):
    file_path: str = Field(
        ..., min_length=1, description="Path to a preprocessed microbiome dataset (CSV)"
    )
    model_type: ModelType = Field(
        ..., description="Type of unsupervised model to train"
    )
    parameters: dict[str, Any] | None = Field(
        default=None,
        description="Optional hyperparameters that override model defaults",
    )


class TrainSelfSupervisedModelRequest(BaseModel):
    file_path: str = Field(
        ..., min_length=1, description="Path to a preprocessed microbiome dataset (CSV)"
    )
    model_type: ModelType = Field(
        ...,
        description=(
            "Type of self-supervised model to train "
            "(simclr | byol | mae | ts2vec | cpc | tstcc | cdcc)"
        ),
    )
    parameters: dict[str, Any] | None = Field(
        default=None,
        description=(
            "Optional hyperparameters. "
            "Pass 'label_column' to enable a linear probe evaluation. "
            "TS2Vec, CPC, TS-TCC, and CDCC also accept 'time_column' and 'subject_column'."
        ),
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
