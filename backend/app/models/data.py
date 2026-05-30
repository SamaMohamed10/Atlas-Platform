from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.scientist import Scientist


class Data(Base):
    __tablename__ = "data"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int] = mapped_column(ForeignKey("scientists.id"), nullable=False, index=True)
    data: Mapped[Any | None] = mapped_column(JSON, nullable=True)
    meta_data: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    data_file_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    metadata_file_blob: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    data_file_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    metadata_file_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    data_storage_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    metadata_storage_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    data_integrity_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    metadata_integrity_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    data_content_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    metadata_content_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    data_file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    metadata_file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    data_row_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    data_column_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    metadata_row_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    metadata_column_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    data_encryption: Mapped[str | None] = mapped_column(String(64), nullable=True)
    metadata_encryption: Mapped[str | None] = mapped_column(String(64), nullable=True)
    sample_id_header: Mapped[str] = mapped_column(String(128), nullable=True, index=True)
    patient_id_header: Mapped[str] = mapped_column(String(128), nullable=True, index=True)
    is_time_series: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    abundance_type: Mapped[str] = mapped_column(String(16), nullable=False, default="relative")
    abundance_join_col: Mapped[str | None] = mapped_column(String(128), nullable=True)
    metadata_join_col: Mapped[str | None] = mapped_column(String(128), nullable=True)
    abundance_prefix_add: Mapped[str | None] = mapped_column(String(128), nullable=True)
    abundance_prefix_del: Mapped[str | None] = mapped_column(String(128), nullable=True)
    abundance_suffix_add: Mapped[str | None] = mapped_column(String(128), nullable=True)
    abundance_suffix_del: Mapped[str | None] = mapped_column(String(128), nullable=True)

    scientist: Mapped[Scientist] = relationship("Scientist", back_populates="data_records")
