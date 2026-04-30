from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.ai_model import AIModel
    from app.models.data import Data
    from app.models.experiment import Experiment
    from app.models.scientist import Scientist


class Pipeline(Base):
    __tablename__ = "pipelines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int] = mapped_column(ForeignKey("scientists.id"), nullable=False, index=True)
    data_id: Mapped[int | None] = mapped_column(ForeignKey("data.id"), nullable=True, index=True)
    ai_model_id: Mapped[int | None] = mapped_column(ForeignKey("ai_models.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    model_used: Mapped[str | None] = mapped_column(String(128), nullable=True)
    hyper_parameters: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    operations_queue: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)

    scientist: Mapped[Scientist] = relationship("Scientist", back_populates="pipelines")
    data: Mapped[Data | None] = relationship("Data", back_populates="pipelines")
    ai_model: Mapped[AIModel | None] = relationship("AIModel", back_populates="pipelines")
    experiments: Mapped[list[Experiment]] = relationship("Experiment", back_populates="pipeline")
