from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.experiment import Experiment
    from app.models.scientist import Scientist


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    official_company_name: Mapped[str] = mapped_column(String(256), nullable=False, unique=True, index=True)

    scientists: Mapped[list[Scientist]] = relationship("Scientist", back_populates="company")
    experiments: Mapped[list[Experiment]] = relationship("Experiment", back_populates="company")
