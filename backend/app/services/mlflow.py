from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.mlflow import PublicExperimentSummary, PublicExperimentsResponse
from app.repositories.experiments import ExperimentRepository
import json


def parse_results(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except Exception:
        return {}


def dict_to_metrics(data: dict) -> "ExperimentMetrics":
    # Local import to avoid circular references at module import time
    from app.domain.pipeline import ExperimentMetrics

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
    extra: dict = {}
    for key, value in data.items():
        if key in named or key == "error":
            continue
        if isinstance(value, (str, int, float, bool, list, dict)) or value is None:
            extra[key] = value

    return ExperimentMetrics(
        accuracy=data.get("accuracy"),
        f1_weighted=data.get("f1_weighted"),
        roc_auc=data.get("roc_auc"),
        silhouette=data.get("silhouette"),
        ari=data.get("ari"),
        nmi=data.get("nmi"),
        calinski_harabasz=data.get("calinski_harabasz"),
        davies_bouldin=data.get("davies_bouldin"),
        extra=extra or None,
    )


async def list_public_experiments(
    session: AsyncSession,
    current_scientist_id: int,
    page: int,
    page_size: int,
) -> PublicExperimentsResponse:
    repo = ExperimentRepository(session)
    total = await repo.count_public(exclude_scientist_id=current_scientist_id)
    offset = (page - 1) * page_size
    experiments = await repo.list_public(offset=offset, limit=page_size, exclude_scientist_id=current_scientist_id)

    summaries = []
    for experiment in experiments:
        data = parse_results(experiment.results)
        pipeline = experiment.pipeline
        scientist = pipeline.scientist if pipeline and pipeline.scientist else None
        summaries.append(
            PublicExperimentSummary(
                experiment_id=experiment.id,
                pipeline_id=experiment.pipeline_id,
                pipeline_name=pipeline.name if pipeline else f"Pipeline {experiment.pipeline_id}",
                experiment_name=experiment.name or data.get("experiment_name") or f"Experiment {experiment.id}",
                owner_name=scientist.full_name if scientist else "Unknown",
                is_public=experiment.is_public,
                status=data.get("status", "unknown"),
                model_type=data.get("model_type", experiment.results_type),
                model_category=data.get("model_category", ""),
                preprocessing_steps=data.get("preprocessing_steps", []),
                metrics=dict_to_metrics(data.get("metrics", {})),
                created_at=data.get("created_at", ""),
                duration_seconds=data.get("duration_seconds"),
            )
        )

    return PublicExperimentsResponse(
        experiments=summaries,
        page=page,
        page_size=page_size,
        total=total,
        has_more=offset + len(summaries) < total,
    )