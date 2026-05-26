"""
ai_inference.py
~~~~~~~~~~~~~~~
Service layer that:
  1. Accepts a training request (supervised, unsupervised, or self-supervised)
  2. Builds a unique model name
  3. Persists an AIModel record (status = queued → running → completed/failed)
  4. Runs the appropriate trainer
  5. Saves metrics back to the DB row
  6. Returns a response domain object
"""

from __future__ import annotations

import io
import logging
import os
import tempfile
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

import pandas as pd
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.ai_model import (
    ModelInfo,
    ModelListResponse,
    TrainModelRequest,
    TrainModelResponse,
    TrainSelfSupervisedModelRequest,
    TrainUnsupervisedModelRequest,
    TrainingStatus,
    is_self_supervised,
    is_unsupervised,
)
from app.domain.pipeline import PipelineTriggerResponse
from app.models.ai_model import AIModel
from app.repositories.ai_models import AIModelRepository
from app.services.self_supervised_models import run_self_supervised_training
from app.services.supervised_models import run_supervised_training
from app.services.unsupervised_models import run_unsupervised_training

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Helpers: resolve "database:data:N" paths to real temp CSV files
# ──────────────────────────────────────────────────────────────────────────────


async def _resolve_to_temp_csv(
    file_path: str, session: AsyncSession
) -> tuple[str, bool]:
    """
    If file_path looks like "database:data:<id>", fetch the blob from the DB
    and write it to a temp CSV file.  Returns (resolved_path, is_temp).
    The caller is responsible for deleting the temp file when is_temp=True.
    """
    if not file_path.startswith("database:data:"):
        # Plain filesystem path — use as-is (legacy behaviour)
        return file_path, False

    try:
        data_id = int(file_path.split(":")[-1])
    except ValueError:
        raise ValueError(f"Malformed dataset reference: '{file_path}'")

    from sqlalchemy import select
    from app.models.data import Data

    result = await session.execute(select(Data).where(Data.id == data_id))
    record = result.scalar_one_or_none()
    if record is None:
        raise ValueError(f"Dataset id={data_id} not found in the database.")
    if not record.data_file_blob:
        raise ValueError(f"Dataset id={data_id} has no file blob stored.")

    blob: bytes = record.data_file_blob
    fname: str = record.data_file_path or "data.csv"

    # Parse the blob to a DataFrame so we can always write a clean CSV
    fname_lower = fname.lower()
    if fname_lower.endswith(".xlsx"):
        df = pd.read_excel(io.BytesIO(blob))
    elif fname_lower.endswith((".tsv", ".txt")):
        df = pd.read_csv(io.BytesIO(blob), sep="\t")
    else:
        try:
            df = pd.read_csv(io.BytesIO(blob))
        except Exception:
            df = pd.read_csv(io.BytesIO(blob), sep="\t")

    tmp = tempfile.NamedTemporaryFile(suffix=".csv", delete=False, mode="w")
    df.to_csv(tmp, index=False)
    tmp.close()
    logger.info("Resolved '%s' → temp CSV '%s' (%d rows)", file_path, tmp.name, len(df))
    return tmp.name, True


# ──────────────────────────────────────────────────────────────────────────────
# Original pipeline trigger (kept for backward compatibility)
# ──────────────────────────────────────────────────────────────────────────────


async def trigger_cross_sectional_pipeline(file_path: str) -> PipelineTriggerResponse:
    return PipelineTriggerResponse(
        status="queued",
        message="Cross-sectional pipeline accepted for processing.",
        file_path=file_path,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Shared lifecycle helper
# ──────────────────────────────────────────────────────────────────────────────


def _build_model_name(model_type: str) -> str:
    ts = datetime.now(tz=timezone.utc).strftime("%Y%m%d_%H%M%S")
    return f"{model_type}_{ts}"


async def _persist_and_run(
    repo: AIModelRepository,
    model_name: str,
    model_type: str,
    file_path: str,
    target_column: str | None,
    parameters: dict[str, Any] | None,
    run_fn,
    run_kwargs: dict[str, Any],
    session: AsyncSession,
) -> TrainModelResponse:
    """Shared lifecycle: persist → mark running → train → persist metrics.

    Resolves 'database:data:<id>' references to a real temp CSV before
    dispatching to the (synchronous) sklearn trainers.
    """
    # ── Resolve database blob reference to a real file path ──────────────────
    resolved_path, is_temp = await _resolve_to_temp_csv(file_path, session)

    # Patch file_path inside run_kwargs so the trainer gets the real CSV path
    if "file_path" in run_kwargs:
        run_kwargs = {**run_kwargs, "file_path": resolved_path}

    db_model = AIModel(
        model_name=model_name,
        model_type=model_type,
        adjustable_parameters=parameters,
        dataset_path=file_path,  # store original reference, not the temp path
        target_column=target_column,
        training_status=TrainingStatus.QUEUED.value,
    )
    await repo.add(db_model)
    logger.info("Registered model '%s' in DB (queued)", model_name)

    await repo.mark_running(db_model)

    try:
        result = run_fn(**run_kwargs)
    except Exception as exc:
        await repo.mark_failed(db_model, reason=str(exc))
        logger.exception("Training failed for '%s': %s", model_name, exc)
        raise ValueError(f"Model training failed: {exc}") from exc
    finally:
        if is_temp and os.path.exists(resolved_path):
            os.unlink(resolved_path)

    await repo.mark_completed(
        db_model, metrics=result.metrics, accuracy=result.accuracy
    )
    logger.info(
        "Model '%s' training complete | accuracy=%.4f", model_name, result.accuracy
    )

    return TrainModelResponse(
        status=TrainingStatus.COMPLETED,
        message=(
            f"{model_type} model trained successfully. "
            f"Accuracy: {result.accuracy:.4f}"
        ),
        model_type=model_type,
        file_path=file_path,
        model_name=model_name,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Supervised
# ──────────────────────────────────────────────────────────────────────────────


async def train_supervised_model(
    request: TrainModelRequest,
    session: AsyncSession,
) -> TrainModelResponse:
    repo = AIModelRepository(session)
    model_name = _build_model_name(request.model_type.value)

    return await _persist_and_run(
        repo=repo,
        model_name=model_name,
        model_type=request.model_type.value,
        file_path=request.file_path,
        target_column=request.target_column,
        parameters=request.parameters,
        run_fn=run_supervised_training,
        run_kwargs=dict(
            model_type=request.model_type.value,
            file_path=request.file_path,
            target_column=request.target_column,
            params=request.parameters,
        ),
        session=session,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Unsupervised
# ──────────────────────────────────────────────────────────────────────────────


async def train_unsupervised_model(
    request: TrainUnsupervisedModelRequest,
    session: AsyncSession,
) -> TrainModelResponse:
    if not is_unsupervised(request.model_type):
        raise ValueError(
            f"'{request.model_type.value}' is not an unsupervised model type. "
            "Use POST /ai-models/train-supervised for supervised models or "
            "POST /ai-models/train-self-supervised for self-supervised models."
        )

    repo = AIModelRepository(session)
    model_name = _build_model_name(request.model_type.value)

    return await _persist_and_run(
        repo=repo,
        model_name=model_name,
        model_type=request.model_type.value,
        file_path=request.file_path,
        target_column=None,
        parameters=request.parameters,
        run_fn=run_unsupervised_training,
        run_kwargs=dict(
            model_type=request.model_type.value,
            file_path=request.file_path,
            params=request.parameters,
        ),
        session=session,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Self-supervised
# ──────────────────────────────────────────────────────────────────────────────


async def train_self_supervised_model(
    request: TrainSelfSupervisedModelRequest,
    session: AsyncSession,
) -> TrainModelResponse:
    if not is_self_supervised(request.model_type):
        raise ValueError(
            f"'{request.model_type.value}' is not a self-supervised model type. "
            "Supported: simclr, byol, mae, ts2vec, cpc."
        )

    repo = AIModelRepository(session)
    model_name = _build_model_name(request.model_type.value)

    return await _persist_and_run(
        repo=repo,
        model_name=model_name,
        model_type=request.model_type.value,
        file_path=request.file_path,
        target_column=None,
        parameters=request.parameters,
        run_fn=run_self_supervised_training,
        run_kwargs=dict(
            model_type=request.model_type.value,
            file_path=request.file_path,
            params=request.parameters,
        ),
        session=session,
    )


# ──────────────────────────────────────────────────────────────────────────────
# List helpers
# ──────────────────────────────────────────────────────────────────────────────


async def list_all_models(session: AsyncSession) -> ModelListResponse:
    repo = AIModelRepository(session)
    models = await repo.list_all()
    return ModelListResponse(
        models=[
            ModelInfo(
                id=m.id,
                model_name=m.model_name,
                model_type=m.model_type,
                adjustable_parameters=m.adjustable_parameters,
            )
            for m in models
        ]
    )


async def get_model_by_name(model_name: str, session: AsyncSession) -> AIModel | None:
    repo = AIModelRepository(session)
    return await repo.get_by_name(model_name)
