from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.company import Company
    from app.models.data import Data
    from app.models.dataset_operation import DatasetOperation


class Scientist(Base):
    __tablename__ = "scientists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id"), nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(128), nullable=False)
    email: Mapped[str] = mapped_column(String(256), nullable=False, unique=True, index=True)
    password: Mapped[str] = mapped_column(String(256), nullable=False)

    company: Mapped[Company | None] = relationship("Company", back_populates="scientists")
    data_records: Mapped[list[Data]] = relationship("Data", back_populates="scientist")
    dataset_operations: Mapped[list[DatasetOperation]] = relationship("DatasetOperation", back_populates="scientist")
