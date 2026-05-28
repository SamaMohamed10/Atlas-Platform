"""
api/pipelines.py
~~~~~~~~~~~~~~~~
REST endpoints for running and listing microbiome experiments.

Routes
------
POST /pipelines/trigger          – legacy file-path trigger (backward-compat)
POST /pipelines/run-experiment   – full experiment: ingest data → preprocess → train → persist
GET  /pipelines/experiments      – list scientist's experiment runs
GET  /pipelines/experiments/{id} – single experiment detail
"""

from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.pipeline import (
    ExperimentListItem,
    ExperimentListResponse,
    ExperimentMetrics,
    PipelineTriggerRequest,
    PipelineTriggerResponse,
    RunExperimentRequest,
    RunExperimentResponse,
    UpdateExperimentRequest,
    UpdateExperimentResponse,
    SaveOrRunRequest,
    SaveOrRunResponse,
    PipelineItem,
    PipelineDetailResponse,
    UpdatePipelineRequest,
    RunFromPipelineRequest,
)
from app.models.pipeline import Pipeline
from app.models.experiment import Experiment
from app.models.data import Data
from app.models.scientist import Scientist
from app.repositories.data import DataRepository
from app.repositories.experiments import ExperimentRepository
from app.repositories.pipelines import PipelineRepository
from app.services.ai_inference import trigger_cross_sectional_pipeline
from app.services.pipeline_runner import run_experiment_pipeline

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pipelines", tags=["pipelines"])


# ── Legacy trigger ────────────────────────────────────────────────────────────


@router.post(
    "/trigger",
    response_model=PipelineTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def trigger_pipeline(request: PipelineTriggerRequest) -> PipelineTriggerResponse:
    try:
        return await trigger_cross_sectional_pipeline(request.file_path)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


from typing import Any
from pydantic import BaseModel

class PreprocessingPreviewRequest(BaseModel):
    data_id: int
    preprocessing_steps: list[Any]


@router.post("/preview-preprocessing")
async def preview_preprocessing(
    request: PreprocessingPreviewRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
):
    stmt = select(Data).where(
        Data.id == request.data_id,
        Data.scientist_id == current_scientist.id,
    )
    result = await db_session.execute(stmt)
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    try:
        from app.services.pipeline_runner import _load_dataframe, _load_metadata, _apply_preprocessing
        import pandas as pd
        import numpy as np
        import math
        
        df = _load_dataframe(record)
        meta = _load_metadata(record)
        if meta is not None:
            df_joined = meta.join(df, how="inner")
        else:
            df_joined = df.copy()

        shape_before = {"rows": len(df_joined), "cols": len(df_joined.columns)}
        
        # Apply preprocessing sequentially while collecting stats
        df_curr = df_joined.copy()
        
        _meta_numeric = {"Age", "BMI", "SSPG"}
        meta_cols = [c for c in df_curr.columns if not pd.api.types.is_numeric_dtype(df_curr[c]) or c in _meta_numeric]
        feat_cols = [c for c in df_curr.columns if pd.api.types.is_numeric_dtype(df_curr[c]) and c not in _meta_numeric]

        feat = df_curr[feat_cols].copy()
        meta = df_curr[meta_cols].copy()

        step_stats = []
        
        from app.services.pipeline_runner import (
            _clr_transform, _alr_transform, _ilr_transform, _multiplicative_replacement
        )

        for step in (request.preprocessing_steps or []):
            if not isinstance(step, dict):
                continue
            step_id = step.get("id")
            step_type = step.get("type", "unknown")
            step_params = step.get("params", {})
            enabled = step.get("enabled", True)

            if not enabled:
                step_stats.append({
                    "id": step_id,
                    "type": step_type,
                    "enabled": False,
                    "n_before": len(feat),
                    "n_after": len(feat),
                    "extra": {}
                })
                continue

            n_before = len(feat)
            extra = {}
            error_msg = None

            try:
                if step_type == "rarefaction":
                    min_reads = float(step_params.get("minReadCount", 10_000))
                    keep = feat.sum(axis=1) >= min_reads
                    feat, meta = feat[keep], meta[keep]

                elif step_type == "prevalence":
                    prev_type = step_params.get("prevalenceType", "percentage")
                    if prev_type == "percentage":
                        min_pct = float(step_params.get("minPrevalencePct", 10)) / 100.0
                        prev = (feat > 0).mean(axis=0)
                        feat = feat.loc[:, prev >= min_pct]
                    else:
                        min_count = int(step_params.get("minPrevalenceCount", 5))
                        prev_count = (feat > 0).sum(axis=0)
                        feat = feat.loc[:, prev_count >= min_count]

                elif step_type == "clr_ilr":
                    feat = _clr_transform(feat)

                elif step_type == "alr_transform":
                    ref_col = step_params.get("referenceCol")
                    feat = _alr_transform(feat, ref_col)

                elif step_type == "ilr_transform":
                    feat = _ilr_transform(feat)

                elif step_type == "zero_inflation":
                    epsilon = float(step_params.get("epsilon", 1e-6))
                    feat = feat + epsilon

                elif step_type == "multiplicative_replacement":
                    delta = float(step_params.get("delta", 1e-6))
                    feat = _multiplicative_replacement(feat, delta)

                elif step_type == "batch_correction":
                    feat = feat - feat.median(axis=0)

                elif step_type == "custom_filter":
                    col = step_params.get("column")
                    op = step_params.get("operator", "==")
                    val = step_params.get("value")
                    if col:
                        target_series = None
                        if col in feat.columns:
                            target_series = feat[col]
                        elif col in meta.columns:
                            target_series = meta[col]
                        elif col in df_joined.columns:
                            target_series = df_joined[col]

                        if target_series is not None:
                            try:
                                if pd.api.types.is_numeric_dtype(target_series):
                                    val_coerced = float(val) if val is not None and val != "" else 0.0
                                else:
                                    val_coerced = str(val)
                            except ValueError:
                                val_coerced = str(val)

                            if op == "==":
                                keep = target_series == val_coerced
                            elif op == "!=":
                                keep = target_series != val_coerced
                            elif op == "<":
                                keep = target_series < float(val_coerced)
                            elif op == ">":
                                keep = target_series > float(val_coerced)
                            elif op == "<=":
                                keep = target_series <= float(val_coerced)
                            elif op == ">=":
                                keep = target_series >= float(val_coerced)
                            elif op == "contains":
                                keep = target_series.astype(str).str.contains(str(val), case=False, na=False)
                            else:
                                keep = pd.Series(True, index=target_series.index)

                            keep = keep.reindex(feat.index, fill_value=False)
                            feat, meta = feat[keep], meta[keep]

                elif step_type == "drop_empty_samples":
                    empty_samples = (feat == 0).all(axis=1)
                    dropped_indices = list(feat.index[empty_samples])
                    extra["dropped_ids"] = [str(x) for x in dropped_indices]
                    feat = feat.loc[~empty_samples]
                    meta = meta.loc[~empty_samples]

                elif step_type == "drop_empty_features":
                    empty_features = (feat == 0).all(axis=0)
                    extra["dropped_feature_count"] = int(empty_features.sum())
                    feat = feat.loc[:, ~empty_features]

                elif step_type == "variance_filter":
                    min_var = float(step_params.get("minVariance", 1e-4))
                    var_series = feat.var(axis=0)
                    feat = feat.loc[:, var_series >= min_var]

                elif step_type == "relative_abundance":
                    row_sums = feat.sum(axis=1)
                    row_sums = np.where(row_sums == 0, 1.0, row_sums)
                    feat = feat.div(row_sums, axis=0)

                elif step_type == "log10_transform":
                    pseudo = float(step_params.get("pseudo_count", 1.0))
                    feat = np.log10(feat + pseudo)
            except Exception as e:
                error_msg = str(e)

            n_after = len(feat)
            step_stats.append({
                "id": step_id,
                "type": step_type,
                "enabled": True,
                "n_before": n_before,
                "n_after": n_after,
                "extra": extra,
                "error": error_msg
            })

        df_after = pd.concat([meta, feat], axis=1)
        shape_after = {"rows": len(df_after), "cols": len(df_after.columns)}
        
        def _get_preview(df_subset: pd.DataFrame) -> dict:
            cols = [str(c) for c in df_subset.columns]
            df_head = df_subset.head(10).copy()
            rows = df_head.to_dict(orient="records")
            cleaned_rows = []
            for row in rows:
                cleaned_row = {}
                for k, v in row.items():
                    if isinstance(v, float):
                        if math.isnan(v):
                            cleaned_row[k] = None
                        elif math.isinf(v):
                            cleaned_row[k] = "inf" if v > 0 else "-inf"
                        else:
                            cleaned_row[k] = v
                    else:
                        cleaned_row[k] = v
                cleaned_rows.append(cleaned_row)
            return {"columns": cols, "rows": cleaned_rows}

        return {
            "before": {"shape": shape_before, "preview": _get_preview(df_joined)},
            "after": {"shape": shape_after, "preview": _get_preview(df_after)},
            "step_stats": step_stats
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ── Full experiment run ───────────────────────────────────────────────────────


@router.post(
    "/run-experiment",
    response_model=RunExperimentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Run a full preprocessing + model training experiment",
)
async def run_experiment(
    request: RunExperimentRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> RunExperimentResponse:
    data_repo = DataRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    # 1. Resolve the data record
    data_record = await data_repo.get_by_scientist_and_id(current_scientist.id, request.data_id)
    if data_record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dataset {request.data_id} not found for this scientist.",
        )

    # 2. Reject duplicate experiment name for this scientist
    existing = await pipeline_repo.get_by_scientist_and_name(
        current_scientist.id,
        request.experiment_name,
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Experiment name '{request.experiment_name}' already exists.",
        )

    # 3. Create pipeline record
    pipeline = Pipeline(
        scientist_id=current_scientist.id,
        data_id=data_record.id,
        name=request.experiment_name,
        model_used=request.model_type,
        hyper_parameters=request.hyperparameters,
        operations_queue=request.preprocessing_steps,
    )
    await pipeline_repo.add(pipeline)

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

    # 4. Persist experiment result
    experiment = Experiment(
        pipeline_id=pipeline.id,
        results_type=request.model_type,
        name=request.experiment_name,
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
                "created_at": datetime.now(tz=timezone.utc).isoformat(),
            }
        ),
    )
    await experiment_repo.add(experiment)

    metrics = _dict_to_metrics(metrics_dict)

    return RunExperimentResponse(
        experiment_id=experiment.id,
        pipeline_id=pipeline.id,
        experiment_name=request.experiment_name,
        status=exp_status,
        model_type=request.model_type,
        is_public=request.is_public,
        model_category=model_category,
        preprocessing_steps=request.preprocessing_steps,
        metrics=metrics,
        message=(
            f"Experiment '{request.experiment_name}' completed in {elapsed:.1f}s."
            if exp_status == "completed"
            else f"Experiment failed: {metrics_dict.get('error', 'Unknown error')}"
        ),
        created_at=datetime.now(tz=timezone.utc).isoformat(),
    )



@router.post(
    "/save-or-run",
    response_model=SaveOrRunResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a pipeline and optionally run an experiment",
)
async def save_or_run_pipeline(
    request: SaveOrRunRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> SaveOrRunResponse:
    data_repo = DataRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    # Validation: experiment requires a pipeline name and data_id
    if request.experiment_name and not request.pipeline_name:
        raise HTTPException(status_code=400, detail="experiment_name requires pipeline_name to be provided")

    # If pipeline_name provided, check duplicate
    if request.pipeline_name:
        existing = await pipeline_repo.get_by_scientist_and_name(current_scientist.id, request.pipeline_name)
        if existing is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Pipeline name '{request.pipeline_name}' already exists.")

    data_record = None
    if request.data_id is not None:
        data_record = await data_repo.get_by_scientist_and_id(current_scientist.id, request.data_id)
        if data_record is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Dataset {request.data_id} not found for this scientist.")

    # Create pipeline (may have data_id None)
    pipeline = Pipeline(
        scientist_id=current_scientist.id,
        data_id=data_record.id if data_record is not None else None,
        name=request.pipeline_name or (request.experiment_name or ""),
        model_used=request.model_type,
        hyper_parameters=request.hyperparameters,
        operations_queue=request.preprocessing_steps,
    )
    await pipeline_repo.add(pipeline)

    pipeline_item = {
        "pipeline_id": pipeline.id,
        "name": pipeline.name,
        "model_type": pipeline.model_used,
        "hyperparameters": pipeline.hyper_parameters,
        "operations_queue": pipeline.operations_queue,
    }

    # If no experiment_name provided, return saved pipeline only
    if not request.experiment_name:
        return SaveOrRunResponse(pipeline=PipelineItem(**pipeline_item), experiment=None, message="Pipeline saved.")

    # Run experiment using same flow as run_experiment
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

    experiment = Experiment(
        pipeline_id=pipeline.id,
        name=request.experiment_name,
        results_type=request.model_type or "",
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
                "created_at": datetime.now(tz=timezone.utc).isoformat(),
            }
        ),
    )
    await experiment_repo.add(experiment)

    metrics = _dict_to_metrics(metrics_dict)

    run_resp = RunExperimentResponse(
        experiment_id=experiment.id,
        pipeline_id=pipeline.id,
        experiment_name=request.experiment_name,
        status=exp_status,
        model_type=request.model_type or "",
        is_public=request.is_public,
        model_category=model_category or "",
        preprocessing_steps=request.preprocessing_steps,
        metrics=metrics,
        message=(
            f"Experiment '{request.experiment_name}' completed in {elapsed:.1f}s."
            if exp_status == "completed"
            else f"Experiment failed: {metrics_dict.get('error', 'Unknown error')}"
        ),
        created_at=datetime.now(tz=timezone.utc).isoformat(),
    )

    return SaveOrRunResponse(pipeline=PipelineItem(**pipeline_item), experiment=run_resp, message="Pipeline saved and experiment completed.")


# ── Experiment routes (must come before /{pipeline_id}) ───────────────────────


@router.get(
    "/experiments",
    response_model=ExperimentListResponse,
    summary="List all experiment runs for the current scientist",
)
async def list_experiments(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> ExperimentListResponse:
    repo = ExperimentRepository(db_session)
    experiments = await repo.list_by_scientist(current_scientist.id)

    items: list[ExperimentListItem] = []
    for exp in experiments:
        data = _parse_results(exp.results)
        items.append(
            ExperimentListItem(
                experiment_id=exp.id,
                pipeline_id=exp.pipeline_id,
                experiment_name=data.get("experiment_name", f"Experiment #{exp.id}"),
                status=data.get("status", "unknown"),
                model_type=data.get("model_type", exp.results_type),
                is_public=exp.is_public,
                model_category=data.get("model_category", ""),
                preprocessing_steps=data.get("preprocessing_steps", []),
                metrics=_dict_to_metrics(data.get("metrics", {})),
                created_at=data.get("created_at", ""),
                duration_seconds=data.get("duration_seconds"),
            )
        )

    return ExperimentListResponse(experiments=items)


@router.get(
    "/",
    response_model=list[PipelineItem],
    summary="List saved pipelines for the current scientist",
)
async def list_pipelines(
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> list[PipelineItem]:
    pipeline_repo = PipelineRepository(db_session)
    pipelines = await pipeline_repo.list_by_scientist(current_scientist.id)
    items = [
        PipelineItem(
            pipeline_id=p.id,
            name=p.name or "",
            model_type=p.model_used,
            hyperparameters=p.hyper_parameters,
            operations_queue=p.operations_queue,
        )
        for p in pipelines
    ]
    return items


@router.get(
    "/experiments/{experiment_id}",
    response_model=ExperimentListItem,
    summary="Get a single experiment by ID",
)
async def get_experiment(
    experiment_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> ExperimentListItem:
    experiment_repo = ExperimentRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)

    exp = await experiment_repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    pipeline = await pipeline_repo.get_by_id(exp.pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Experiment pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot access an experiment that does not belong to you.")

    return _experiment_to_item(exp)


@router.patch(
    "/experiments/{experiment_id}",
    response_model=UpdateExperimentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Edit an experiment's metadata",
)
async def update_experiment(
    experiment_id: int,
    request: UpdateExperimentRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> UpdateExperimentResponse:
    experiment_repo = ExperimentRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)

    exp = await experiment_repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")

    pipeline = await pipeline_repo.get_by_id(exp.pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Experiment pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot edit an experiment that does not belong to you.")
    # Experiment-level edits only: update Experiment.name and Experiment.is_public
    changed = False
    if request.experiment_name is not None:
        exp.name = request.experiment_name
        changed = True

    if request.is_public is not None:
        exp.is_public = request.is_public
        changed = True

    if changed:
        # update results JSON for visibility/name fields
        data = _parse_results(exp.results)
        if request.experiment_name is not None:
            data["experiment_name"] = request.experiment_name
        if request.is_public is not None:
            data["is_public"] = request.is_public
        exp.results = json.dumps(data)

        await db_session.commit()
        await db_session.refresh(exp)

    item = _experiment_to_item(exp)
    return UpdateExperimentResponse(experiment=item, message="Experiment updated.", pipeline_hyperparameters=None)


@router.delete(
    "/experiments/{experiment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an experiment only",
)
async def delete_experiment(
    experiment_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> None:
    experiment_repo = ExperimentRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)

    exp = await experiment_repo.get_by_id(experiment_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")

    pipeline = await pipeline_repo.get_by_id(exp.pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Experiment pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot delete an experiment that does not belong to you.")

    await experiment_repo.delete(exp)


@router.get(
    "/{pipeline_id}",
    response_model=PipelineDetailResponse,
    summary="Get a pipeline and its experiments",
)
async def get_pipeline(
    pipeline_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> PipelineDetailResponse:
    pipeline_repo = PipelineRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    pipeline = await pipeline_repo.get_by_id(pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot access a pipeline that does not belong to you.")

    experiments = await experiment_repo.list_by_pipeline_id(pipeline.id)
    items = [
        _experiment_to_item(exp)
        for exp in experiments
    ]

    pipeline_item = PipelineItem(
        pipeline_id=pipeline.id,
        name=pipeline.name or "",
        model_type=pipeline.model_used,
        hyperparameters=pipeline.hyper_parameters,
        operations_queue=pipeline.operations_queue,
    )

    return PipelineDetailResponse(pipeline=pipeline_item, experiments=items)



@router.post(
    "/{pipeline_id}/run",
    response_model=RunExperimentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Run an experiment using an existing pipeline's configuration",
)
async def run_from_pipeline(
    pipeline_id: int,
    request: RunFromPipelineRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> RunExperimentResponse:
    data_repo = DataRepository(db_session)
    pipeline_repo = PipelineRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    pipeline = await pipeline_repo.get_by_id(pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot run an experiment on a pipeline that does not belong to you.")

    data_record = await data_repo.get_by_scientist_and_id(current_scientist.id, request.data_id)
    if data_record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Dataset {request.data_id} not found for this scientist.")

    # Reject duplicate experiment name for this scientist
    existing_experiments = await experiment_repo.list_by_scientist(current_scientist.id)
    if any((e.name or '').lower() == request.experiment_name.lower() for e in existing_experiments):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Experiment name '{request.experiment_name}' already exists.")

    # Run using pipeline's stored configuration
    try:
        t0 = time.perf_counter()
        metrics_dict, model_category = await run_experiment_pipeline(
            data_record=data_record,
            preprocessing_steps=pipeline.operations_queue or [],
            model_category="",
            model_type=pipeline.model_used or "",
            hyperparameters=pipeline.hyper_parameters or {},
            target_column=request.target_column,
            group_column=request.group_column,
        )

        elapsed = time.perf_counter() - t0
        exp_status = "completed"
    except Exception as exc:
        logger.exception("Experiment failed: %s", exc)
        metrics_dict = {"error": str(exc)}
        model_category = ""
        elapsed = 0.0
        exp_status = "failed"

    # Persist experiment result associated with existing pipeline
    experiment = Experiment(
        pipeline_id=pipeline.id,
        results_type=pipeline.model_used or "",
        name=request.experiment_name,
        is_public=request.is_public,
        results=json.dumps(
            {
                "status": exp_status,
                "model_category": model_category,
                "model_type": pipeline.model_used,
                "is_public": request.is_public,
                "preprocessing_steps": pipeline.operations_queue,
                "experiment_name": request.experiment_name,
                "metrics": metrics_dict,
                "duration_seconds": elapsed,
                "created_at": datetime.now(tz=timezone.utc).isoformat(),
            }
        ),
    )
    await experiment_repo.add(experiment)

    metrics = _dict_to_metrics(metrics_dict)

    return RunExperimentResponse(
        experiment_id=experiment.id,
        pipeline_id=pipeline.id,
        experiment_name=request.experiment_name,
        status=exp_status,
        model_type=pipeline.model_used or "",
        is_public=request.is_public,
        model_category=model_category or "",
        preprocessing_steps=pipeline.operations_queue or [],
        metrics=metrics,
        message=(
            f"Experiment '{request.experiment_name}' completed in {elapsed:.1f}s." if exp_status == "completed" else f"Experiment failed: {metrics_dict.get('error', 'Unknown error')}"
        ),
        created_at=datetime.now(tz=timezone.utc).isoformat(),
    )


@router.patch(
    "/{pipeline_id}",
    response_model=PipelineItem,
    summary="Edit a pipeline",
)
async def update_pipeline(
    pipeline_id: int,
    request: UpdatePipelineRequest,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> PipelineItem:
    pipeline_repo = PipelineRepository(db_session)

    pipeline = await pipeline_repo.get_by_id(pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot edit a pipeline that does not belong to you.")

    # pipeline name uniqueness check
    if request.pipeline_name is not None:
        duplicate = await pipeline_repo.get_by_scientist_and_name(current_scientist.id, request.pipeline_name)
        if duplicate is not None and duplicate.id != pipeline.id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Pipeline name '{request.pipeline_name}' already exists.")
        pipeline.name = request.pipeline_name

    model_changed = False
    if getattr(request, "model_type", None) is not None:
        if request.model_type != pipeline.model_used:
            model_changed = True
            pipeline.model_used = request.model_type

    if getattr(request, "hyperparameters", None) is not None:
        new_hparams = request.hyperparameters or {}
        if not model_changed:
            existing_hparams = dict(pipeline.hyper_parameters or {})
            if existing_hparams:
                allowed_keys = set(existing_hparams.keys())
                update_keys = allowed_keys & set(new_hparams.keys())
                if update_keys:
                    updated_hparams = dict(existing_hparams)
                    for k in update_keys:
                        updated_hparams[k] = new_hparams[k]
                    pipeline.hyper_parameters = updated_hparams
            else:
                pass
        else:
            pipeline.hyper_parameters = dict(new_hparams)

    if getattr(request, "operations_queue", None) is not None:
        pipeline.operations_queue = request.operations_queue

    await db_session.commit()
    await db_session.refresh(pipeline)

    return PipelineItem(
        pipeline_id=pipeline.id,
        name=pipeline.name or "",
        model_type=pipeline.model_used,
        hyperparameters=pipeline.hyper_parameters,
        operations_queue=pipeline.operations_queue,
    )


@router.delete(
    "/{pipeline_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a pipeline and all associated experiments",
)
async def delete_pipeline(
    pipeline_id: int,
    current_scientist: Scientist = Depends(get_current_scientist),
    db_session: AsyncSession = Depends(get_db_session),
) -> None:
    pipeline_repo = PipelineRepository(db_session)
    experiment_repo = ExperimentRepository(db_session)

    pipeline = await pipeline_repo.get_by_id(pipeline_id)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    if pipeline.scientist_id != current_scientist.id:
        raise HTTPException(status_code=403, detail="You cannot delete a pipeline that does not belong to you.")

    experiments = await experiment_repo.list_by_pipeline_id(pipeline.id)
    for exp in experiments:
        await experiment_repo.delete(exp, commit=False)

    await pipeline_repo.delete(pipeline, commit=False)
    await db_session.commit()


# ── Helpers ───────────────────────────────────────────────────────────────────


def _parse_results(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _experiment_to_item(exp: Experiment) -> ExperimentListItem:
    data = _parse_results(exp.results)
    name = exp.name or data.get("experiment_name") or f"Experiment #{exp.id}"
    return ExperimentListItem(
        experiment_id=exp.id,
        pipeline_id=exp.pipeline_id,
        experiment_name=name,
        status=data.get("status", "unknown"),
        model_type=data.get("model_type", exp.results_type),
        is_public=exp.is_public,
        model_category=data.get("model_category", ""),
        preprocessing_steps=data.get("preprocessing_steps", []),
        metrics=_dict_to_metrics(data.get("metrics", {})),
        created_at=data.get("created_at", ""),
        duration_seconds=data.get("duration_seconds"),
    )


def _dict_to_metrics(d: dict) -> ExperimentMetrics:
    """
    Map a flat metrics dict from pipeline_runner into the ExperimentMetrics schema.

    Named scalar fields go into their dedicated fields.
    Everything else (statistical scalars, counts, lists, dicts) goes into `extra`
    where the frontend's buildMetricRows can pick them up.
    """
    _named = {
        "accuracy",
        "f1_weighted",
        "roc_auc",
        "silhouette",
        "ari",
        "nmi",
        "calinski_harabasz",
        "davies_bouldin",
    }
    # Scalars that frontend MetricCard renders; filter out non-JSON-serialisable values
    extra: dict = {}
    for k, v in d.items():
        if k in _named or k == "error":
            continue
        # Only include JSON-safe scalar types in extra (skip nested dicts/lists for now)
        if isinstance(v, (int, float, str, bool)):
            extra[k] = v
        elif isinstance(v, dict):
            # Keep dict entries (e.g. shannon_by_group, top_variable_taxa) as-is
            extra[k] = v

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


def _float(v) -> float | None:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None
