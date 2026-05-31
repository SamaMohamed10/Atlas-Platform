from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.experiments import (
    ExperimentListItem,
    ExperimentListResponse,
    ExperimentMetrics,
    RunExperimentRequest,
    RunExperimentResponse,
    UpdateExperimentRequest,
    UpdateExperimentResponse,
)
from app.models.data import Data
from app.models.experiment import Experiment
from app.models.scientist import Scientist
from app.repositories.data import DataRepository
from app.repositories.experiments import ExperimentRepository
from app.services.pipeline_runner import run_experiment_pipeline

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/experiments", tags=["experiments"])


class PreprocessingPreviewRequest(BaseModel):
    data_id: int
    preprocessing_steps: list[Any]


@router.post("/preview-preprocessing")
async def preview_preprocessing(
    request: PreprocessingPreviewRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
):
    stmt = select(Data).where(Data.id == request.data_id, Data.scientist_id == current_scientist.id)
    result = await db_session.execute(stmt)
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=404, detail="Dataset not found")

    try:
        import numpy as np
        import pandas as pd

        from app.services.pipeline_runner import _join_metadata, _load_dataframe, _load_metadata
        from app.services.preprocessing_steps import PREPROCESSING_REGISTRY, split_features_and_metadata

        df = _load_dataframe(record)
        meta = _load_metadata(record)
        if meta is not None:
            df_joined = _join_metadata(
                df,
                meta,
                abundance_join_col=record.abundance_join_col,
                metadata_join_col=record.metadata_join_col,
                abundance_prefix_add=record.abundance_prefix_add,
                abundance_prefix_del=record.abundance_prefix_del,
                abundance_suffix_add=record.abundance_suffix_add,
                abundance_suffix_del=record.abundance_suffix_del,
            )
        else:
            df_joined = df.copy()

        shape_before = {"rows": len(df_joined), "cols": len(df_joined.columns)}
        feat, meta = split_features_and_metadata(df_joined.copy(), meta)

        step_stats = []
        for step in request.preprocessing_steps or []:
            if not isinstance(step, dict):
                continue
            step_id = step.get("id")
            step_type = step.get("type", "unknown")
            step_params = step.get("params", {})
            enabled = step.get("enabled", True)

            if not enabled:
                step_stats.append({"id": step_id, "type": step_type, "enabled": False, "n_before": len(feat), "n_after": len(feat), "extra": {}})
                continue

            n_before = len(feat)
            extra = {}
            error_msg = None
            try:
                step_func = PREPROCESSING_REGISTRY.get(step_type)
                if step_func:
                    feat, meta, step_extra = step_func(feat, meta, step_params, df_joined)
                    if step_extra:
                        extra.update(step_extra)
                else:
                    raise ValueError(f"Unknown step type: {step_type}")
            except Exception as exc:
                error_msg = str(exc)

            step_stats.append(
                {
                    "id": step_id,
                    "type": step_type,
                    "enabled": True,
                    "n_before": n_before,
                    "n_after": len(feat),
                    "extra": extra,
                    "error": error_msg,
                }
            )

        df_after = pd.concat([meta, feat], axis=1)
        shape_after = {"rows": len(df_after), "cols": len(df_after.columns)}

        def _get_preview(df_subset: pd.DataFrame) -> dict:
            cols = [str(c) for c in df_subset.columns]
            df_head = df_subset.head(50).copy()
            df_head = df_head.replace([np.inf, -np.inf], ["inf", "-inf"]).astype(object)
            df_head = df_head.where(df_head.notnull(), None)
            return {"columns": cols, "rows": df_head.to_dict(orient="records")}

        return {
            "before": {"shape": shape_before, "preview": _get_preview(df_joined)},
            "after": {"shape": shape_after, "preview": _get_preview(df_after)},
            "step_stats": step_stats,
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/run", response_model=RunExperimentResponse, status_code=status.HTTP_201_CREATED)
async def run_experiment(
    request: RunExperimentRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> RunExperimentResponse:
    data_repo = DataRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    data_record = await data_repo.get_by_scientist_and_id(current_scientist.id, request.data_id)
    if data_record is None:
        raise HTTPException(status_code=404, detail=f"Dataset {request.data_id} not found for this scientist.")

    existing = await experiment_repo.get_by_name(current_scientist.id, request.experiment_name)
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"Experiment name '{request.experiment_name}' already exists.")

    try:
        t0 = time.perf_counter()
        metrics_dict, model_category = await run_experiment_pipeline(
            data_record=data_record,
            preprocessing_steps=request.preprocessing_steps,
            model_category=request.model_category,
            model_type=request.model_type,
            hyperparameters=request.hyperparameters or {},
            target_column=request.target_column,
            group_column=request.group_column,
        )
        elapsed = time.perf_counter() - t0
        exp_status = "completed"
    except Exception as exc:
        logger.exception("Experiment failed: %s", exc)
        metrics_dict = {"error": str(exc)}
        model_category = request.model_category
        elapsed = 0.0
        exp_status = "failed"

    now_iso = datetime.now(tz=timezone.utc).isoformat()
    experiment = Experiment(
        scientist_id=current_scientist.id,
        data_id=data_record.id,
        ai_model_id=None,
        results_type=request.model_type,
        name=request.experiment_name,
        model_used=request.model_type,
        hyper_parameters=request.hyperparameters,
        operations_queue=request.preprocessing_steps,
        is_public=request.is_public,
        results=json.dumps(
            {
                "status": exp_status,
                "model_category": model_category,
                "model_type": request.model_type,
                "is_public": request.is_public,
                "preprocessing_steps": request.preprocessing_steps,
                "experiment_name": request.experiment_name,
                "metrics": metrics_dict,
                "duration_seconds": elapsed,
                "created_at": now_iso,
            }
        ),
    )
    await experiment_repo.add(experiment)

    return RunExperimentResponse(
        experiment_id=experiment.id,
        experiment_name=request.experiment_name,
        status=exp_status,
        model_type=request.model_type,
        is_public=request.is_public,
        model_category=model_category,
        preprocessing_steps=request.preprocessing_steps,
        metrics=_dict_to_metrics(metrics_dict),
        message=(
            f"Experiment '{request.experiment_name}' completed in {elapsed:.1f}s."
            if exp_status == "completed"
            else f"Experiment failed: {metrics_dict.get('error', 'Unknown error')}"
        ),
        created_at=now_iso,
    )


@router.get("/", response_model=ExperimentListResponse)
async def list_experiments(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> ExperimentListResponse:
    repo = ExperimentRepository(db_session)
    experiments = await repo.list_by_scientist(current_scientist.id)
    return ExperimentListResponse(experiments=[_experiment_to_item(exp) for exp in experiments])


@router.get("/{experiment_id}", response_model=ExperimentListItem)
async def get_experiment(
    experiment_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> ExperimentListItem:
    repo = ExperimentRepository(db_session)
    exp = await repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    if exp.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot access an experiment that does not belong to you.")
    return _experiment_to_item(exp)


@router.patch("/{experiment_id}", response_model=UpdateExperimentResponse, status_code=status.HTTP_201_CREATED)
async def update_experiment(
    experiment_id: int,
    request: UpdateExperimentRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> UpdateExperimentResponse:
    repo = ExperimentRepository(db_session)

    exp = await repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    if exp.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot edit an experiment that does not belong to you.")

    changed = False
    if request.experiment_name is not None:
        exp.name = request.experiment_name
        changed = True
    if request.is_public is not None:
        exp.is_public = request.is_public
        changed = True

    if changed:
        data = _parse_results(exp.results)
        if request.experiment_name is not None:
            data["experiment_name"] = request.experiment_name
        if request.is_public is not None:
            data["is_public"] = request.is_public
        exp.results = json.dumps(data)
        await db_session.commit()
        await db_session.refresh(exp)

    return UpdateExperimentResponse(experiment=_experiment_to_item(exp), message="Experiment updated.", model_hyperparameters=None)
    


@router.delete("/{experiment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_experiment(
    experiment_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> None:
    repo = ExperimentRepository(db_session)
    exp = await repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    if exp.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot delete an experiment that does not belong to you.")
    await repo.delete(exp)


def _parse_results(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _experiment_to_item(exp: Experiment) -> ExperimentListItem:
    data = _parse_results(exp.results)
    return ExperimentListItem(
        experiment_id=exp.id,
        experiment_name=exp.name or data.get("experiment_name") or f"Experiment #{exp.id}",
        status=data.get("status", "unknown"),
        model_type=data.get("model_type", exp.model_used or exp.results_type),
        is_public=exp.is_public,
        model_category=data.get("model_category", ""),
        preprocessing_steps=data.get("preprocessing_steps", exp.operations_queue or []),
        metrics=_dict_to_metrics(data.get("metrics", {})),
        created_at=data.get("created_at", ""),
        duration_seconds=data.get("duration_seconds"),
    )


def _dict_to_metrics(d: dict) -> ExperimentMetrics:
    named = {
        "accuracy",
        "f1_weighted",
        "roc_auc",
        "silhouette",
        "ari",
        "nmi",
        "calinski_harabasz",
        "davies_bouldin",
    }
    extra: dict[str, Any] = {}
    for key, value in d.items():
        if key in named or key == "error":
            continue
        if isinstance(value, (int, float, str, bool, dict, list)):
            extra[key] = value

    return ExperimentMetrics(
        accuracy=_float(d.get("accuracy")),
        f1_weighted=_float(d.get("f1_weighted")),
        roc_auc=_float(d.get("roc_auc")),
        silhouette=_float(d.get("silhouette")),
        ari=_float(d.get("ari")),
        nmi=_float(d.get("nmi")),
        calinski_harabasz=_float(d.get("calinski_harabasz")),
        davies_bouldin=_float(d.get("davies_bouldin")),
        extra=extra or None,
    )


def _float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None
