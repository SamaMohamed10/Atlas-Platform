from pydantic import BaseModel, ConfigDict


class IngestedFileInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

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


class DatasetSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    data_id: int
    data_file_name: str | None
    metadata_file_name: str | None
    row_count: int | None
    column_count: int | None
    is_time_series: bool


class DatasetListResponse(BaseModel):
    datasets: list[DatasetSummary]
