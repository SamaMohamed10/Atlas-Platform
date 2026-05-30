"""
api/ingestion.py
~~~~~~~~~~~~~~~~
Handles dataset uploads and listing.

Accepted abundance file formats: .csv  .tsv  .txt (treated as TSV)  .xlsx
Metadata formats:                 .csv  .tsv  .xlsx
"""

from __future__ import annotations

import hashlib
import io
import logging
import os

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.ingestion import (
    DatasetItem,
    DatasetListResponse,
    IngestedFileInfo,
    IngestionResponse,
)
from app.models.data import Data
from app.models.scientist import Scientist
from app.repositories.data import DataRepository
from app.repositories.experiments import ExperimentRepository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ingestion", tags=["ingestion"])

_ALLOWED_ABUNDANCE_EXTS = {".csv", ".tsv", ".txt", ".xlsx"}
_ALLOWED_METADATA_EXTS = {".csv", ".tsv", ".xlsx"}

def _apply_prefix_del(keys, prefix):
    if not prefix:
        return keys
    import re
    has_regex = any(c in prefix for c in r"[\^$.|?*+()") or r"\d" in prefix or r"\w" in prefix or r"\s" in prefix
    if has_regex:
        try:
            rx = re.compile(r"^" + prefix)
            def _sub_all(k):
                val = str(k)
                prev = None
                while val != prev:
                    prev = val
                    val = rx.sub("", val)
                return val
            return keys.apply(_sub_all)
        except Exception:
            pass
            
    def _sub_literal(k):
        val = str(k)
        while val.startswith(prefix):
            val = val[len(prefix):]
        return val
    return keys.apply(_sub_literal)

def _apply_suffix_del(keys, suffix):
    if not suffix:
        return keys
    import re
    has_regex = any(c in suffix for c in r"[\^$.|?*+()") or r"\d" in suffix or r"\w" in suffix or r"\s" in suffix
    if has_regex:
        try:
            rx = re.compile(suffix + r"$")
            def _sub_all(k):
                val = str(k)
                prev = None
                while val != prev:
                    prev = val
                    val = rx.sub("", val)
                return val
            return keys.apply(_sub_all)
        except Exception:
            pass
            
    def _sub_literal(k):
        val = str(k)
        while val.endswith(suffix):
            val = val[:-len(suffix)]
        return val
    return keys.apply(_sub_literal)


# ── Upload ────────────────────────────────────────────────────────────────────


@router.post(
    "/upload",
    response_model=IngestionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_dataset(
    data_file: UploadFile = File(...),
    metadata_file: UploadFile | None = File(None),
    sample_id_header: str | None = Form(None),
    patient_id_header: str | None = Form(None),
    is_time_series: bool = Form(False),
    is_public: bool = Form(False),
    abundance_type: str = Form("relative"),
    abundance_join_col: str | None = Form(None),
    metadata_join_col: str | None = Form(None),
    abundance_prefix_add: str | None = Form(None),
    abundance_prefix_del: str | None = Form(None),
    abundance_suffix_add: str | None = Form(None),
    abundance_suffix_del: str | None = Form(None),
    is_transposed: bool = Form(False),
    is_metadata_transposed: bool = Form(False),
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> IngestionResponse:
    if abundance_type not in {"relative", "absolute"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="abundance_type must be 'relative' or 'absolute'.")

    # Validate abundance file extension
    data_ext = _ext(data_file.filename or "")
    if data_ext not in _ALLOWED_ABUNDANCE_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Abundance file must be one of {sorted(_ALLOWED_ABUNDANCE_EXTS)}. Got '{data_ext}'.",
        )

    # Read, transpose, and automatically deduplicate abundance
    data_bytes = await data_file.read()
    abund_df = _parse_bytes_local(data_bytes, data_file.filename or "data.csv")
    if not abund_df.empty:
        if is_transposed:
            first_col = abund_df.columns[0]
            abund_df = abund_df.set_index(first_col).T.reset_index()
            abund_df = abund_df.rename(columns={"index": first_col})

        join_col = abundance_join_col or (abund_df.columns[0] if len(abund_df.columns) > 0 else "")
        if join_col in abund_df.columns:
            abund_df = abund_df.drop_duplicates(subset=[join_col], keep="first")
        
        import io
        ext = _ext(data_file.filename or "")
        if ext == ".xlsx":
            out_buf = io.BytesIO()
            abund_df.to_excel(out_buf, index=False)
            data_bytes = out_buf.getvalue()
        elif ext in (".tsv", ".txt"):
            data_bytes = abund_df.to_csv(index=False, sep="\t").encode("utf-8")
        else:
            data_bytes = abund_df.to_csv(index=False).encode("utf-8")

    data_info = _file_info(data_file.filename or "data", data_bytes)

    metadata_bytes: bytes | None = None
    metadata_info: IngestedFileInfo | None = None
    if metadata_file and metadata_file.filename:
        meta_ext = _ext(metadata_file.filename)
        if meta_ext not in _ALLOWED_METADATA_EXTS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Metadata file must be one of {sorted(_ALLOWED_METADATA_EXTS)}. Got '{meta_ext}'.",
            )
        metadata_bytes = await metadata_file.read()
        meta_df = _parse_bytes_local(metadata_bytes, metadata_file.filename)
        if not meta_df.empty:
            if is_metadata_transposed:
                first_col = meta_df.columns[0]
                meta_df = meta_df.set_index(first_col).T.reset_index()
                meta_df = meta_df.rename(columns={"index": first_col})

            right_key = metadata_join_col or (meta_df.columns[0] if len(meta_df.columns) > 0 else "")
            if right_key in meta_df.columns:
                meta_df = meta_df.drop_duplicates(subset=[right_key], keep="first")
            
            import io
            if meta_ext == ".xlsx":
                out_buf = io.BytesIO()
                meta_df.to_excel(out_buf, index=False)
                metadata_bytes = out_buf.getvalue()
            elif meta_ext in (".tsv", ".txt"):
                metadata_bytes = meta_df.to_csv(index=False, sep="\t").encode("utf-8")
            else:
                metadata_bytes = meta_df.to_csv(index=False).encode("utf-8")
        
        metadata_info = _file_info(metadata_file.filename, metadata_bytes)

    # Count rows / columns
    data_rows, data_cols = _count_shape(data_bytes, data_file.filename or "")
    data_info = IngestedFileInfo(
        **{**data_info.model_dump(), "row_count": data_rows, "column_count": data_cols}
    )

    if metadata_bytes:
        meta_rows, meta_cols = _count_shape(metadata_bytes, metadata_file.filename or "")
        metadata_info = IngestedFileInfo(
            **{
                **metadata_info.model_dump(),
                "row_count": meta_rows,
                "column_count": meta_cols,
            }
        )

    # Persist to DB
    record = Data(
        scientist_id=current_scientist.id,
        data_file_blob=data_bytes,
        metadata_file_blob=metadata_bytes,
        data_file_path=data_file.filename,
        metadata_file_path=metadata_file.filename if metadata_file else None,
        data_storage_provider="database",
        metadata_storage_provider="database" if metadata_bytes else None,
        data_integrity_hash=data_info.integrity_hash,
        metadata_integrity_hash=metadata_info.integrity_hash if metadata_info else None,
        data_content_hash=data_info.content_hash,
        metadata_content_hash=metadata_info.content_hash if metadata_info else None,
        data_file_size_bytes=len(data_bytes),
        metadata_file_size_bytes=len(metadata_bytes) if metadata_bytes else None,
        data_row_count=data_rows,
        data_column_count=data_cols,
        metadata_row_count=metadata_info.row_count if metadata_info else None,
        metadata_column_count=metadata_info.column_count if metadata_info else None,
        sample_id_header=sample_id_header or "SampleID",
        patient_id_header=patient_id_header or "SubjectID",
        is_time_series=is_time_series,
        is_public=is_public,
        abundance_type=abundance_type,
        abundance_join_col=abundance_join_col,
        metadata_join_col=metadata_join_col,
        abundance_prefix_add=abundance_prefix_add,
        abundance_prefix_del=abundance_prefix_del,
        abundance_suffix_add=abundance_suffix_add,
        abundance_suffix_del=abundance_suffix_del,
    )
    await DataRepository(db_session).add(record)

    return IngestionResponse(
        data_id=record.id,
        data_file=data_info,
        metadata_file=metadata_info,
    )



@router.post("/preview")
async def preview_dataset(
    data_file: UploadFile = File(...),
    metadata_file: UploadFile | None = File(None),
    abundance_join_col: str | None = Form(None),
    metadata_join_col: str | None = Form(None),
    abundance_prefix_add: str | None = Form(None),
    abundance_prefix_del: str | None = Form(None),
    abundance_suffix_add: str | None = Form(None),
    abundance_suffix_del: str | None = Form(None),
    is_transposed: bool = Form(False),
    is_metadata_transposed: bool = Form(False),
    current_scientist: Scientist = Depends(get_current_scientist),
):
    try:
        import pandas as pd
        import numpy as np

        # Parse abundance file
        data_bytes = await data_file.read()
        abund_df = _parse_bytes_local(data_bytes, data_file.filename or "data.csv")

        # Apply transposition if requested
        if is_transposed and not abund_df.empty:
            first_col = abund_df.columns[0]
            abund_df = abund_df.set_index(first_col).T.reset_index()
            abund_df = abund_df.rename(columns={"index": first_col})

        # Apply prefix/suffix transformations to abundance keys if specified
        join_col = abundance_join_col or (abund_df.columns[0] if len(abund_df.columns) > 0 else "")

        if join_col and join_col in abund_df.columns:
            abund_df = abund_df.drop_duplicates(subset=[join_col], keep="first")

        abund_shape = {"rows": len(abund_df), "cols": len(abund_df.columns)}
        abund_preview = _get_preview_local(abund_df)

        meta_shape = None
        meta_preview = None
        combined_shape = None
        combined_preview = None
        meta_df = None

        if metadata_file and metadata_file.filename:
            meta_bytes = await metadata_file.read()
            meta_df = _parse_bytes_local(meta_bytes, metadata_file.filename)

            if is_metadata_transposed and not meta_df.empty:
                first_col = meta_df.columns[0]
                meta_df = meta_df.set_index(first_col).T.reset_index()
                meta_df = meta_df.rename(columns={"index": first_col})

            right_key = metadata_join_col or (meta_df.columns[0] if len(meta_df.columns) > 0 else "")
            if right_key and right_key in meta_df.columns:
                meta_df = meta_df.drop_duplicates(subset=[right_key], keep="first")

            meta_shape = {"rows": len(meta_df), "cols": len(meta_df.columns)}
            meta_preview = _get_preview_local(meta_df)

        # Build combined (joined) table when both files present
        if meta_df is not None and not abund_df.empty and not meta_df.empty:
            try:
                left_key = join_col
                right_key = metadata_join_col or (meta_df.columns[0] if len(meta_df.columns) > 0 else "")

                if left_key and right_key and left_key in abund_df.columns and right_key in meta_df.columns:
                    abund_for_join = abund_df.copy()
                    meta_for_join = meta_df.copy()

                    # Apply prefix/suffix transformations to temporary abundance keys for matching
                    left_keys = abund_for_join[left_key].astype(str)
                    if abundance_prefix_del:
                        left_keys = _apply_prefix_del(left_keys, abundance_prefix_del)
                    if abundance_prefix_add:
                        left_keys = left_keys.apply(lambda k: abundance_prefix_add + k)
                    if abundance_suffix_del:
                        left_keys = _apply_suffix_del(left_keys, abundance_suffix_del)
                    if abundance_suffix_add:
                        left_keys = left_keys.apply(lambda k: k + abundance_suffix_add)
                    abund_for_join["_join_key_temp"] = left_keys
                    meta_for_join["_join_key_temp"] = meta_for_join[right_key].astype(str)

                    # Avoid duplicate columns by suffixing metadata-only cols
                    meta_cols_to_add = [c for c in meta_for_join.columns if c not in {right_key, "_join_key_temp"}]
                    # Rename conflicting columns in metadata to avoid collision
                    rename_map = {c: f"{c}_meta" for c in meta_cols_to_add if c in abund_for_join.columns}
                    meta_for_join = meta_for_join.rename(columns=rename_map)

                    # Drop duplicates on the metadata join key to avoid row duplication
                    meta_for_join = meta_for_join.drop_duplicates(subset=["_join_key_temp"])

                    # Rename original left_key to "Sample_ID" so it is preserved
                    abund_for_join = abund_for_join.rename(columns={left_key: "Sample_ID"})

                    combined = abund_for_join.merge(
                        meta_for_join,
                        on="_join_key_temp",
                        how="left",  # Keep all abundance rows
                    )

                    if "_join_key_temp" in combined.columns:
                        combined = combined.drop(columns=["_join_key_temp"])

                    # Column order: metadata first, then abundance
                    renamed_meta_cols = [rename_map.get(c, c) for c in meta_cols_to_add]
                    abund_cols = [c for c in combined.columns if c != "Sample_ID" and c not in renamed_meta_cols]
                    ordered = ["Sample_ID"] + renamed_meta_cols + abund_cols
                    combined = combined[[c for c in ordered if c in combined.columns]]

                    combined_shape = {"rows": len(combined), "cols": len(combined.columns)}
                    combined_preview = _get_preview_local(combined)
            except Exception as join_exc:
                logger.warning("Combined preview join failed: %s", join_exc)

        return {
            "abundance": {
                "shape": abund_shape,
                "preview": abund_preview,
            },
            "metadata": {
                "shape": meta_shape,
                "preview": meta_preview,
            } if meta_df is not None else None,
            "combined": {
                "shape": combined_shape,
                "preview": combined_preview
            } if combined_preview is not None else None,
        }
    except Exception as exc:
        logger.exception("Ingestion preview failed")
        raise HTTPException(status_code=400, detail=str(exc))



def _parse_bytes_local(raw: bytes, name: str) -> pd.DataFrame:
    import pandas as pd
    n = name.lower()
    if n.endswith(".xlsx"):
        return pd.read_excel(io.BytesIO(raw))
    if n.endswith((".tsv", ".txt")):
        return pd.read_csv(io.BytesIO(raw), sep="\t")
    try:
        return pd.read_csv(io.BytesIO(raw))
    except Exception:
        return pd.read_csv(io.BytesIO(raw), sep="\t")


def _get_preview_local(df_subset: pd.DataFrame) -> dict:
    import numpy as np
    cols = [str(c) for c in df_subset.columns]
    df_head = df_subset.head(50).copy()
    df_head = df_head.replace([np.inf, -np.inf], ["inf", "-inf"]).astype(object)
    df_head = df_head.where(df_head.notnull(), None)
    rows = df_head.to_dict(orient="records")
    return {"columns": cols, "rows": rows}


# ── List datasets ─────────────────────────────────────────────────────────────


@router.get("/datasets", response_model=DatasetListResponse)
async def get_datasets(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> DatasetListResponse:
    repo = DataRepository(db_session)
    records = await repo.list_by_scientist(current_scientist.id)

    return DatasetListResponse(
        datasets=[
            DatasetItem(
                data_id=r.id,
                file_name=r.data_file_path,
                row_count=r.data_row_count,
                column_count=r.data_column_count,
                is_time_series=r.is_time_series,
                is_public=r.is_public,
                abundance_type=r.abundance_type,
                abundance_join_col=r.abundance_join_col,
                metadata_join_col=r.metadata_join_col,
                abundance_prefix_add=r.abundance_prefix_add,
                abundance_prefix_del=r.abundance_prefix_del,
                abundance_suffix_add=r.abundance_suffix_add,
                abundance_suffix_del=r.abundance_suffix_del,
                sample_id_header=r.sample_id_header,
                patient_id_header=r.patient_id_header,
            )
            for r in records
        ]
    )


@router.delete(
    "/{data_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an uploaded dataset and dependent experiments",
)
async def delete_dataset(
    data_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> None:
    data_repo = DataRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    record = await data_repo.get_by_id(data_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Data record not found")
    if record.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot delete a dataset that does not belong to you.")

    experiments = await experiment_repo.list_by_data_id(record.id)
    for experiment in experiments:
        await experiment_repo.delete(experiment)

    await data_repo.delete(record)


# ── Download raw file ─────────────────────────────────────────────────────────


@router.get("/{data_id}/file")
async def download_ingested_file(
    data_id: int,
    kind: str = Query("data", pattern="^(data|metadata)$"),
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> Response:
    repo = DataRepository(db_session)
    record = await repo.get_by_id(data_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Data record not found")
    if record.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot access a dataset that does not belong to you.")

    file_bytes = (
        record.metadata_file_blob if kind == "metadata" else record.data_file_blob
    )
    file_name = (
        record.metadata_file_path if kind == "metadata" else record.data_file_path
    )

    if not file_bytes:
        raise HTTPException(status_code=404, detail="File not found")

    file_name = file_name or f"{kind}_{data_id}"
    return Response(
        content=file_bytes,
        media_type=_guess_media_type(file_name),
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )


@router.get("/{data_id}/columns")
@router.get("/datasets/{data_id}/columns")
async def get_dataset_columns(
    data_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
):
    stmt = select(Data).where(Data.id == data_id, Data.scientist_id == current_scientist.id)
    result = await db_session.execute(stmt)
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=404, detail="Data record not found")
    try:
        import pandas as pd
        from app.services.pipeline_runner import _load_dataframe, _load_metadata
        df = _load_dataframe(record)
        meta = _load_metadata(record)
        columns_info = []
        
        for c in df.columns:
            is_num = pd.api.types.is_numeric_dtype(df[c])
            columns_info.append({
                "name": str(c),
                "type": "numeric" if is_num else "string",
                "category": "abundance" if is_num else "metadata"
            })
            
        if meta is not None:
            for c in meta.columns:
                is_num = pd.api.types.is_numeric_dtype(meta[c])
                existing = next((x for x in columns_info if x["name"] == str(c)), None)
                if existing:
                    existing["category"] = "metadata"
                else:
                    columns_info.append({
                        "name": str(c),
                        "type": "numeric" if is_num else "string",
                        "category": "metadata"
                    })
        return {"columns": columns_info}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to parse columns: {str(exc)}")


@router.get("/datasets/{data_id}/preview")
async def get_dataset_preview(
    data_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
):
    repo = DataRepository(db_session)
    record = await repo.get_by_id(data_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Data record not found")
    if record.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot access a dataset that does not belong to you.")
        
    try:
        from app.services.pipeline_runner import _load_dataframe, _load_metadata
        abund_df = _load_dataframe(record)
        meta_df = _load_metadata(record)
        
        # Apply saved prefix/suffix to show user the transformed keys in the preview (we no longer overwrite abund_df, keeping it intact)
        abund_shape = {"rows": len(abund_df), "cols": len(abund_df.columns)}
        abund_preview = _get_preview_local(abund_df)
        
        meta_shape = None
        meta_preview = None
        combined_shape = None
        combined_preview = None
        if meta_df is not None:
            meta_shape = {"rows": len(meta_df), "cols": len(meta_df.columns)}
            meta_preview = _get_preview_local(meta_df)

            # Build combined (joined) table using saved join column config
            try:
                left_key = record.abundance_join_col or (abund_df.columns[0] if len(abund_df.columns) > 0 else "")
                right_key = record.metadata_join_col or (meta_df.columns[0] if len(meta_df.columns) > 0 else "")

                if left_key and right_key and left_key in abund_df.columns and right_key in meta_df.columns:
                    abund_for_join = abund_df.copy()
                    meta_for_join = meta_df.copy()

                    # Apply prefix/suffix transformations to temporary abundance keys for matching
                    left_keys = abund_for_join[left_key].astype(str)
                    if record.abundance_prefix_del:
                        left_keys = _apply_prefix_del(left_keys, record.abundance_prefix_del)
                    if record.abundance_prefix_add:
                        prefix_add = record.abundance_prefix_add
                        left_keys = left_keys.apply(lambda k: prefix_add + k)
                    if record.abundance_suffix_del:
                        left_keys = _apply_suffix_del(left_keys, record.abundance_suffix_del)
                    if record.abundance_suffix_add:
                        suffix_add = record.abundance_suffix_add
                        left_keys = left_keys.apply(lambda k: k + suffix_add)
                    abund_for_join["_join_key_temp"] = left_keys
                    meta_for_join["_join_key_temp"] = meta_for_join[right_key].astype(str)

                    # Avoid duplicate columns by suffixing metadata-only cols
                    meta_cols_to_add = [c for c in meta_for_join.columns if c not in {right_key, "_join_key_temp"}]
                    rename_map = {c: f"{c}_meta" for c in meta_cols_to_add if c in abund_for_join.columns}
                    meta_for_join = meta_for_join.rename(columns=rename_map)

                    # Drop duplicates on the metadata join key to avoid row duplication
                    meta_for_join = meta_for_join.drop_duplicates(subset=["_join_key_temp"])

                    # Rename original left_key to "Sample_ID" so it is preserved
                    abund_for_join = abund_for_join.rename(columns={left_key: "Sample_ID"})

                    combined = abund_for_join.merge(
                        meta_for_join,
                        on="_join_key_temp",
                        how="left",  # Keep all abundance rows
                    )

                    if "_join_key_temp" in combined.columns:
                        combined = combined.drop(columns=["_join_key_temp"])

                    # Column order: metadata first, then abundance
                    renamed_meta_cols = [rename_map.get(c, c) for c in meta_cols_to_add]
                    abund_cols = [c for c in combined.columns if c != "Sample_ID" and c not in renamed_meta_cols]
                    ordered = ["Sample_ID"] + renamed_meta_cols + abund_cols
                    combined = combined[[c for c in ordered if c in combined.columns]]

                    combined_shape = {"rows": len(combined), "cols": len(combined.columns)}
                    combined_preview = _get_preview_local(combined)
            except Exception as join_exc:
                logger.warning("Combined dataset preview join failed: %s", join_exc)

        return {
            "abundance": {
                "shape": abund_shape,
                "preview": abund_preview
            },
            "metadata": {
                "shape": meta_shape,
                "preview": meta_preview
            } if meta_df is not None else None,
            "combined": {
                "shape": combined_shape,
                "preview": combined_preview
            } if combined_preview is not None else None,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))



# ── Helpers ───────────────────────────────────────────────────────────────────


def _ext(filename: str) -> str:
    _, ext = os.path.splitext(filename.lower())
    return ext


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _file_info(filename: str, data: bytes) -> IngestedFileInfo:
    h = _sha256(data)
    return IngestedFileInfo(
        file_name=filename,
        storage_key=filename,
        storage_provider="database",
        size_bytes=len(data),
        content_hash=h,
        integrity_hash=h,
        row_count=None,
        column_count=None,
        encryption=None,
    )


def _count_shape(data: bytes, filename: str) -> tuple[int | None, int | None]:
    try:
        import pandas as pd

        ext = _ext(filename)
        if ext == ".xlsx":
            df = pd.read_excel(io.BytesIO(data), nrows=10_000)
        elif ext in (".tsv", ".txt"):
            df = pd.read_csv(io.BytesIO(data), sep="\t", nrows=10_000)
        else:
            df = pd.read_csv(io.BytesIO(data), nrows=10_000)

        return len(df), len(df.columns)
    except Exception as exc:
        logger.warning("Could not count shape for %s: %s", filename, exc)
        return None, None


def _guess_media_type(file_name: str) -> str:
    lowered = file_name.lower()
    if lowered.endswith(".csv"):
        return "text/csv"
    if lowered.endswith((".tsv", ".txt")):
        return "text/tab-separated-values"
    if lowered.endswith(".xlsx"):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return "application/octet-stream"
