from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import ForeignKey, Integer, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.dataset_operation import DatasetOperation
    from app.models.scientist import Scientist


class Data(Base):
    __tablename__ = "data"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int | None] = mapped_column(ForeignKey("scientists.id"), nullable=True, index=True)
    data: Mapped[Any | None] = mapped_column(JSON, nullable=True)
    meta_data: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    scientist: Mapped[Scientist | None] = relationship("Scientist", back_populates="data_records")
    dataset_operations: Mapped[list[DatasetOperation]] = relationship("DatasetOperation", back_populates="data")
