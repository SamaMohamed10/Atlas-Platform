from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.ingestion import DatasetListResponse, IngestionResponse
from app.models.data import Data
from app.models.scientist import Scientist
from app.services.ingestion import IngestionError, ingest_data_files, list_datasets

router = APIRouter(prefix="/ingestion", tags=["ingestion"])


@router.post("/upload", response_model=IngestionResponse, status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    data_file: UploadFile = File(...),
    metadata_file: UploadFile | None = File(None),
    sample_id_header: str | None = Form(None),
    patient_id_header: str | None = Form(None),
    is_time_series: bool = Form(False),
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> IngestionResponse:
    try:
        return await ingest_data_files(
            db_session,
            current_scientist.id,
            data_file,
            metadata_file,
            sample_id_header,
            patient_id_header,
            is_time_series,
        )
    except IngestionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/datasets", response_model=DatasetListResponse)
async def get_datasets(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> DatasetListResponse:
    return await list_datasets(db_session, current_scientist.id)


@router.get("/{data_id}/file")
async def download_ingested_file(
    data_id: int,
    kind: str = Query("data", pattern="^(data|metadata)$"),
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> Response:
    stmt = select(Data).where(
        Data.id == data_id,
        Data.scientist_id == current_scientist.id,
    )
    result = await db_session.execute(stmt)
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data record not found")

    file_bytes, file_name = _select_file(record, kind)
    if not file_bytes:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")

    file_name = file_name or f"{kind}_{data_id}"
    media_type = _guess_media_type(file_name)
    headers = {"Content-Disposition": f'attachment; filename="{file_name}"'}
    return Response(content=file_bytes, media_type=media_type, headers=headers)


def _select_file(record: Data, kind: str) -> tuple[bytes | None, str | None]:
    if kind == "metadata":
        return record.metadata_file_blob, record.metadata_file_path
    return record.data_file_blob, record.data_file_path


def _guess_media_type(file_name: str) -> str:
    lowered = file_name.lower()
    if lowered.endswith(".csv"):
        return "text/csv"
    if lowered.endswith(".tsv"):
        return "text/tab-separated-values"
    if lowered.endswith(".xlsx"):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return "application/octet-stream"
