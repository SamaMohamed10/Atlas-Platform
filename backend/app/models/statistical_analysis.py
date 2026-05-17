from __future__ import annotations

from typing import Any

from sqlalchemy import Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class StatisticalAnalysis(Base):
    """Stores every statistical analysis run on the platform."""

    __tablename__ = "statistical_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)

    # Human-readable unique name, e.g. "ancom_bc2_20240501_143022"
    analysis_name: Mapped[str] = mapped_column(
        String(128), nullable=False, unique=True, index=True
    )

    # One of: ancom_bc2 | alpha_diversity | beta_diversity | spiec_easi
    analysis_type: Mapped[str] = mapped_column(String(64), nullable=False)

    # Hyperparameters / options used (JSON blob)
    parameters: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    # Path to the OTU/ASV dataset file
    dataset_path: Mapped[str | None] = mapped_column(String(512), nullable=True)

    # Primary grouping variable (e.g. "Disease", "Treatment")
    group_column: Mapped[str | None] = mapped_column(String(128), nullable=True)

    # Metadata columns included in the analysis
    metadata_columns: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)

    # Lifecycle: queued | running | completed | failed
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="queued"
    )

    # Full results payload (JSON blob)
    results: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
