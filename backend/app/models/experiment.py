from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.ai_model import AIModel
    from app.models.data import Data
    from app.models.scientist import Scientist


class Experiment(Base):
    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int] = mapped_column(ForeignKey("scientists.id"), nullable=False, index=True)
    data_id: Mapped[int | None] = mapped_column(ForeignKey("data.id"), nullable=True, index=True)
    ai_model_id: Mapped[int | None] = mapped_column(ForeignKey("ai_models.id"), nullable=True, index=True)
    results_type: Mapped[str] = mapped_column(String(128), nullable=False)
    name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    model_used: Mapped[str | None] = mapped_column(String(128), nullable=True)
    hyper_parameters: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    operations_queue: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    results: Mapped[str | None] = mapped_column(Text, nullable=True)

    scientist: Mapped[Scientist] = relationship("Scientist", back_populates="experiments")
    data: Mapped[Data | None] = relationship("Data")
    ai_model: Mapped[AIModel | None] = relationship("AIModel", back_populates="experiments")
