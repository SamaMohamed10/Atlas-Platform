from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.pipeline import Pipeline
    from app.models.scientist import Scientist


class Data(Base):
    __tablename__ = "data"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int] = mapped_column(ForeignKey("scientists.id"), nullable=False, index=True)
    data: Mapped[Any | None] = mapped_column(JSON, nullable=True)
    meta_data: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    sample_id_header: Mapped[str] = mapped_column(String(128), nullable=True, index=True)
    patient_id_header: Mapped[str] = mapped_column(String(128), nullable=True, index=True)
    is_time_series: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    scientist: Mapped[Scientist] = relationship("Scientist", back_populates="data_records")
    pipelines: Mapped[list[Pipeline]] = relationship("Pipeline", back_populates="data")
