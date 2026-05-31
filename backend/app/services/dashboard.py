from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession
import json

from app.domain.dashboard import DashboardAllExperimentsResponse, DashboardExperimentSummary
from app.repositories.experiments import ExperimentRepository



async def list_past_experiments(
    session: AsyncSession,
    scientist_id: int,
) -> DashboardAllExperimentsResponse:
    repo = ExperimentRepository(session)
    experiments = await repo.list_by_scientist(scientist_id)

    def _status_for(exp) -> str:
        if not exp.results:
            return "running"
        try:
            payload = json.loads(exp.results)
            return str(payload.get("status", "completed"))
        except Exception:
            return "completed"

    summaries = [
        DashboardExperimentSummary(
            experiment_id=experiment.id,
            experiment_name=experiment.name or f"Experiment {experiment.id}",
            is_public=experiment.is_public,
            status=_status_for(experiment),
            model_type=experiment.model_used,
            results_type=experiment.results_type,
            results=experiment.results,
        )
        for experiment in experiments
    ]

    return DashboardAllExperimentsResponse(experiments=summaries)
