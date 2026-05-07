"""
ai_inference.py
~~~~~~~~~~~~~~~
Service layer that:
  1. Accepts a training request
  2. Builds a unique model name
  3. Persists an AIModel record (status = queued → running → completed/failed)
  4. Runs the appropriate supervised-learning trainer
  5. Saves metrics back to the DB row
  6. Returns a response domain object
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.ai_model import ModelInfo, ModelListResponse, TrainModelRequest, TrainModelResponse, TrainingStatus
from app.domain.pipeline import PipelineTriggerResponse
from app.models.ai_model import AIModel
from app.repositories.ai_models import AIModelRepository
from app.services.supervised_models import run_supervised_training

logger = logging.getLogger(__name__)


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
# AI Model training
# ──────────────────────────────────────────────────────────────────────────────

def _build_model_name(model_type: str) -> str:
    ts = datetime.now(tz=timezone.utc).strftime("%Y%m%d_%H%M%S")
    return f"{model_type}_{ts}"


async def train_supervised_model(
    request: TrainModelRequest,
    session: AsyncSession,
) -> TrainModelResponse:
    repo = AIModelRepository(session)

    model_name = _build_model_name(request.model_type.value)

    # ── 1. Persist initial record (status = queued) ──────────────────────────
    db_model = AIModel(
        model_name=model_name,
        model_type=request.model_type.value,
        adjustable_parameters=request.parameters,
        dataset_path=request.file_path,
        target_column=request.target_column,
        training_status=TrainingStatus.QUEUED.value,
    )
    await repo.add(db_model)
    logger.info("Registered model '%s' in DB (queued)", model_name)

    # ── 2. Mark as running ───────────────────────────────────────────────────
    await repo.mark_running(db_model)

    # ── 3. Train ─────────────────────────────────────────────────────────────
    try:
        result = run_supervised_training(
            model_type=request.model_type.value,
            file_path=request.file_path,
            target_column=request.target_column,
            params=request.parameters,
        )
    except Exception as exc:
        await repo.mark_failed(db_model, reason=str(exc))
        logger.exception("Training failed for '%s': %s", model_name, exc)
        raise ValueError(f"Model training failed: {exc}") from exc

    # ── 4. Persist metrics ───────────────────────────────────────────────────
    await repo.mark_completed(db_model, metrics=result.metrics, accuracy=result.accuracy)
    logger.info("Model '%s' training complete | accuracy=%.4f", model_name, result.accuracy)

    return TrainModelResponse(
        status=TrainingStatus.COMPLETED,
        message=(
            f"{request.model_type.value} model trained successfully. "
            f"Accuracy: {result.accuracy:.4f}"
        ),
        model_type=request.model_type,
        file_path=request.file_path,
        model_name=model_name,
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
