from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.dashboard import DashboardAllExperimentsResponse, DashboardExperimentSummary
from app.repositories.experiments import ExperimentRepository



async def list_past_experiments(
    session: AsyncSession,
    scientist_id: int,
) -> DashboardAllExperimentsResponse:
    repo = ExperimentRepository(session)
    experiments = await repo.list_by_scientist(scientist_id)

    summaries = [
        DashboardExperimentSummary(
            experiment_id=experiment.id,
            pipeline_id=experiment.pipeline_id,
            pipeline_name=experiment.pipeline.name if experiment.pipeline else f"Pipeline {experiment.pipeline_id}",
            experiment_name=experiment.name or f"Experiment {experiment.id}",
            is_public=experiment.is_public,
            status="completed" if experiment.results else "running",
            model_type=experiment.pipeline.model_used if experiment.pipeline else None,
            results_type=experiment.results_type,
            results=experiment.results,
        )
        for experiment in experiments
    ]

    return DashboardAllExperimentsResponse(experiments=summaries)
