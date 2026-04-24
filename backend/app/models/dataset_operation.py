from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import ForeignKey, Integer, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.data import Data
    from app.models.experiment import Experiment
    from app.models.scientist import Scientist


class DatasetOperation(Base):
    __tablename__ = "dataset_operations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int] = mapped_column(ForeignKey("scientists.id"), nullable=False, index=True)
    data_id: Mapped[int | None] = mapped_column(ForeignKey("data.id"), nullable=True, index=True)
    operations_array: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    data_output: Mapped[Any | None] = mapped_column(JSON, nullable=True)

    scientist: Mapped[Scientist] = relationship("Scientist", back_populates="dataset_operations")
    data: Mapped[Data | None] = relationship("Data", back_populates="dataset_operations")
    experiments: Mapped[list[Experiment]] = relationship("Experiment", back_populates="dataset_operation")
