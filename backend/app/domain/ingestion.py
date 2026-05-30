"""
domain/ingestion.py
~~~~~~~~~~~~~~~~~~~
Pydantic schemas returned by the ingestion API.
"""

from __future__ import annotations

from pydantic import BaseModel


class IngestedFileInfo(BaseModel):
    file_name: str
    storage_key: str
    storage_provider: str
    size_bytes: int
    content_hash: str
    integrity_hash: str
    row_count: int | None
    column_count: int | None
    encryption: str | None


class IngestionResponse(BaseModel):
    data_id: int
    data_file: IngestedFileInfo
    metadata_file: IngestedFileInfo | None


class DatasetItem(BaseModel):
    data_id: int
    file_name: str | None
    row_count: int | None
    column_count: int | None
    is_time_series: bool
    is_public: bool
    abundance_type: str
    is_transposed: bool
    is_metadata_transposed: bool
    sample_id_header: str | None
    patient_id_header: str | None


class DatasetSummary(BaseModel):
    data_id: int
    data_file_name: str | None
    metadata_file_name: str | None
    row_count: int | None
    column_count: int | None
    is_time_series: bool
    is_public: bool
    abundance_type: str
    is_transposed: bool
    is_metadata_transposed: bool


class DatasetListResponse(BaseModel):
    datasets: list[DatasetItem | DatasetSummary]
