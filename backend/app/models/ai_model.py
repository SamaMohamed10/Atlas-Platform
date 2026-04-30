from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.pipeline import Pipeline


class AIModel(Base):
    __tablename__ = "ai_models"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    model_name: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    adjustable_parameters: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    model_type: Mapped[str] = mapped_column(String(128), nullable=False)
    
    pipelines: Mapped[list[Pipeline]] = relationship("Pipeline", back_populates="ai_model")
