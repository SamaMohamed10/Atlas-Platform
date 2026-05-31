from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import Float, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.experiment import Experiment


class AIModel(Base):
    """Stores every supervised model ever registered / trained on this platform."""

    __tablename__ = "ai_models"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)

    # Human-readable unique name, e.g. "logistic_regression_20240501_143022"
    model_name: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)

    # One of: logistic_regression | random_forest | svm | neural_network
    model_type: Mapped[str] = mapped_column(String(128), nullable=False)

    # Hyperparameters used during training (JSON blob)
    adjustable_parameters: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    # Path to the dataset file that was used for training
    dataset_path: Mapped[str | None] = mapped_column(String(512), nullable=True)

    # Name of the target column that was predicted
    target_column: Mapped[str | None] = mapped_column(String(128), nullable=True)

    # Training lifecycle: queued | running | completed | failed
    training_status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")

    # Post-training evaluation metrics (accuracy, f1, etc.)
    metrics: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    # Accuracy shortcut column for quick queries / sorting
    accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)

    experiments: Mapped[list[Experiment]] = relationship("Experiment", back_populates="ai_model")
