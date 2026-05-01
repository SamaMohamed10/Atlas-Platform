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
            results_type=experiment.results_type,
            results=experiment.results,
        )
        for experiment in experiments
    ]

    return DashboardAllExperimentsResponse(experiments=summaries)