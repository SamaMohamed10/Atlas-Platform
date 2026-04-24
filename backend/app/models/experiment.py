from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.company import Company
    from app.models.dataset_operation import DatasetOperation
    from app.models.result import Result


class Experiment(Base):
    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    dataset_operation_id: Mapped[int] = mapped_column(
        ForeignKey("dataset_operations.id"),
        nullable=False,
        index=True,
    )
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id"), nullable=True, index=True)
    result_id: Mapped[int | None] = mapped_column(ForeignKey("results.id"), nullable=True, index=True)
    results: Mapped[str | None] = mapped_column(Text, nullable=True)
    model_used: Mapped[str | None] = mapped_column(String(128), nullable=True)
    hyper_parameters: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    dataset_operation: Mapped[DatasetOperation] = relationship("DatasetOperation", back_populates="experiments")
    company: Mapped[Company | None] = relationship("Company", back_populates="experiments")
    result: Mapped[Result | None] = relationship("Result", back_populates="experiments")
