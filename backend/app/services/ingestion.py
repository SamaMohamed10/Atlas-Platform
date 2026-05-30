from __future__ import annotations

import csv
import hashlib
import hmac
import os
from dataclasses import dataclass
from io import BytesIO, StringIO
from pathlib import Path
from typing import Final

from fastapi import UploadFile
from openpyxl import load_workbook
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.ingestion import DatasetListResponse, DatasetSummary, IngestedFileInfo, IngestionResponse
from app.models.data import Data
from app.repositories.data import DataRepository

ALLOWED_EXTENSIONS: Final[set[str]] = {".csv", ".tsv", ".xlsx"}
ALLOWED_CONTENT_TYPES: Final[set[str]] = {
    "text/csv",
    "text/tab-separated-values",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

DATA_HMAC_SECRET = os.getenv("DATA_HMAC_SECRET")
CHUNK_SIZE = 1024 * 1024


class IngestionError(ValueError):
    pass


@dataclass(frozen=True)
class DatasetPayload:
    data_id: int
    data_bytes: bytes
    metadata_bytes: bytes | None
    data_file_name: str | None
    metadata_file_name: str | None
    row_count: int | None
    column_count: int | None
    is_time_series: bool
    is_public: bool
    abundance_type: str
    is_transposed: bool
    is_metadata_transposed: bool


async def list_datasets(session: AsyncSession, scientist_id: int) -> DatasetListResponse:
    repo = DataRepository(session)
    records = await repo.list_by_scientist(scientist_id)
    datasets = [
        DatasetSummary(
            data_id=record.id,
            data_file_name=record.data_file_path,
            metadata_file_name=record.metadata_file_path,
            row_count=record.data_row_count,
            column_count=record.data_column_count,
            is_time_series=record.is_time_series,
            is_public=record.is_public,
            abundance_type=record.abundance_type,
            is_transposed=record.is_transposed,
            is_metadata_transposed=record.is_metadata_transposed,
        )
        for record in records
    ]
    return DatasetListResponse(datasets=datasets)


async def get_dataset_record(
    session: AsyncSession,
    scientist_id: int,
    data_id: int,
) -> Data:
    repo = DataRepository(session)
    record = await repo.get_by_scientist_and_id(scientist_id, data_id)
    if record is None:
        raise IngestionError("Dataset not found")
    return record


async def get_dataset_payload(
    session: AsyncSession,
    scientist_id: int,
    data_id: int,
) -> DatasetPayload:
    record = await get_dataset_record(session, scientist_id, data_id)
    if not record.data_file_blob:
        raise IngestionError("Dataset file not found")

    return DatasetPayload(
        data_id=record.id,
        data_bytes=record.data_file_blob,
        metadata_bytes=record.metadata_file_blob,
        data_file_name=record.data_file_path,
        metadata_file_name=record.metadata_file_path,
        row_count=record.data_row_count,
        column_count=record.data_column_count,
        is_time_series=record.is_time_series,
        is_public=record.is_public,
        abundance_type=record.abundance_type,
        is_transposed=record.is_transposed,
        is_metadata_transposed=record.is_metadata_transposed,
    )


@dataclass(frozen=True)
class UploadPayload:
    content_bytes: bytes
    size_bytes: int
    content_hash: str
    integrity_hash: str


@dataclass(frozen=True)
class ProcessedFileResult:
    file_name: str
    size_bytes: int
    content_hash: str
    integrity_hash: str
    row_count: int
    column_count: int
    file_bytes: bytes


async def ingest_data_files(
    session: AsyncSession,
    scientist_id: int,
    data_file: UploadFile,
    metadata_file: UploadFile | None,
    sample_id_header: str | None,
    patient_id_header: str | None,
    is_time_series: bool,
    is_public: bool = False,
    abundance_type: str = "relative",
    is_transposed: bool = False,
) -> IngestionResponse:
    data_result = await _process_upload(data_file)
    metadata_result: ProcessedFileResult | None = None

    if metadata_file is not None:
        metadata_result = await _process_upload(metadata_file)

    repo = DataRepository(session)
    record = Data(
        scientist_id=scientist_id,
        sample_id_header=sample_id_header,
        patient_id_header=patient_id_header,
        is_time_series=is_time_series,
        is_public=is_public,
        abundance_type=abundance_type,
        is_transposed=is_transposed,
        data_file_path=data_result.file_name,
        data_storage_provider="database",
        data_integrity_hash=data_result.integrity_hash,
        data_content_hash=data_result.content_hash,
        data_file_size_bytes=data_result.size_bytes,
        data_row_count=data_result.row_count,
        data_column_count=data_result.column_count,
        data_encryption="none",
        data_file_blob=data_result.file_bytes,
        metadata_file_path=metadata_result.file_name if metadata_result else None,
        metadata_storage_provider="database" if metadata_result else None,
        metadata_integrity_hash=metadata_result.integrity_hash if metadata_result else None,
        metadata_content_hash=metadata_result.content_hash if metadata_result else None,
        metadata_file_size_bytes=metadata_result.size_bytes if metadata_result else None,
        metadata_row_count=metadata_result.row_count if metadata_result else None,
        metadata_column_count=metadata_result.column_count if metadata_result else None,
        metadata_encryption="none" if metadata_result else None,
        metadata_file_blob=metadata_result.file_bytes if metadata_result else None,
    )
    await repo.add(record)

    return IngestionResponse(
        data_id=record.id,
        data_file=_to_response_info(data_result, f"database:data:{record.id}"),
        metadata_file=(
            _to_response_info(metadata_result, f"database:metadata:{record.id}")
            if metadata_result
            else None
        ),
    )


async def _process_upload(upload_file: UploadFile) -> ProcessedFileResult:
    _validate_upload(upload_file)

    payload = await _read_upload(upload_file)
    row_count, column_count = _count_rows_columns(payload.content_bytes, upload_file.filename)

    return ProcessedFileResult(
        file_name=upload_file.filename or "upload",
        size_bytes=payload.size_bytes,
        content_hash=payload.content_hash,
        integrity_hash=payload.integrity_hash,
        row_count=row_count,
        column_count=column_count,
        file_bytes=payload.content_bytes,
    )


def _validate_upload(upload_file: UploadFile) -> None:
    filename = upload_file.filename or ""
    extension = Path(filename).suffix.lower()
    if extension in ALLOWED_EXTENSIONS:
        return
    if upload_file.content_type in ALLOWED_CONTENT_TYPES:
        return
    raise IngestionError("Only CSV, TSV, and XLSX files are supported")


async def _read_upload(upload_file: UploadFile) -> UploadPayload:
    if not DATA_HMAC_SECRET:
        raise IngestionError("DATA_HMAC_SECRET is not set")
    hasher = hashlib.sha256()
    integrity = hmac.new(DATA_HMAC_SECRET.encode("utf-8"), digestmod=hashlib.sha256)
    size_bytes = 0
    payload = bytearray()

    try:
        while True:
            chunk = await upload_file.read(CHUNK_SIZE)
            if not chunk:
                break
            payload.extend(chunk)
            hasher.update(chunk)
            integrity.update(chunk)
            size_bytes += len(chunk)
    finally:
        await upload_file.close()

    if size_bytes == 0:
        raise IngestionError("Uploaded file is empty")

    return UploadPayload(
        content_bytes=bytes(payload),
        size_bytes=size_bytes,
        content_hash=hasher.hexdigest(),
        integrity_hash=integrity.hexdigest(),
    )


def _count_rows_columns(content_bytes: bytes, filename: str | None) -> tuple[int, int]:
    extension = Path(filename or "").suffix.lower()
    if extension == ".xlsx":
        return _count_rows_columns_xlsx(content_bytes)

    return _count_rows_columns_csv(content_bytes, filename)


def _count_rows_columns_csv(content_bytes: bytes, filename: str | None) -> tuple[int, int]:
    text = content_bytes.decode("utf-8", errors="replace")
    delimiter = _infer_delimiter(text, filename)
    reader = csv.reader(StringIO(text, newline=""), delimiter=delimiter)
    try:
        header = next(reader)
    except StopIteration:
        return 0, 0

    column_count = len(header)
    row_count = sum(1 for _ in reader)
    return row_count, column_count


def _count_rows_columns_xlsx(content_bytes: bytes) -> tuple[int, int]:
    workbook = None
    try:
        workbook = load_workbook(BytesIO(content_bytes), read_only=True, data_only=True)
        sheet = workbook.active
        rows_iter = sheet.iter_rows(values_only=True)
        try:
            header = next(rows_iter)
        except StopIteration:
            return 0, 0

        column_count = len(header) if header else 0
        row_count = sum(1 for _ in rows_iter)
        return row_count, column_count
    except Exception as exc:
        raise IngestionError("Invalid XLSX file") from exc
    finally:
        if workbook is not None:
            workbook.close()


def _infer_delimiter(text: str, filename: str | None) -> str:
    default_delimiter = "\t" if (filename or "").lower().endswith(".tsv") else ","
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample)
        return dialect.delimiter
    except csv.Error:
        return default_delimiter


def _to_response_info(result: ProcessedFileResult, storage_key: str) -> IngestedFileInfo:
    return IngestedFileInfo(
        file_name=result.file_name,
        storage_key=storage_key,
        storage_provider="database",
        size_bytes=result.size_bytes,
        content_hash=result.content_hash,
        integrity_hash=result.integrity_hash,
        row_count=result.row_count,
        column_count=result.column_count,
        encryption="none",
    )
