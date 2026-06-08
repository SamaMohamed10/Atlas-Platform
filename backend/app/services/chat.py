from __future__ import annotations

import json
import logging
import importlib
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.chat import ChatRequest, ChatResponse
from app.models.experiment import Experiment
from app.repositories.experiments import ExperimentRepository

logger = logging.getLogger(__name__)


class ExperimentNotFoundError(ValueError):
    pass


class GeminiQuotaExceededError(RuntimeError):
    pass


def _unique_positive_ints(values: list[int] | None) -> list[int]:
    seen: set[int] = set()
    normalized: list[int] = []
    for value in values or []:
        if not isinstance(value, int) or value <= 0 or value in seen:
            continue
        seen.add(value)
        normalized.append(value)
    return normalized


def get_mock_pipeline_operations(pipeline_id: int) -> list[dict[str, Any]]:
    """
    Temporary mock function that returns a fake queue of pre-processing operations.
    This is used until the Pipeline.operations_queue is fully implemented and populated.
    
    Args:
        pipeline_id: The pipeline ID (used for context)
    
    Returns:
        A list of mock pre-processing operation dictionaries
    """
    return [
        {
            "operation": "normalize",
            "description": "Normalize microbiome abundance data using CLR transformation",
            "parameters": {"method": "clr", "pseudocount": 1e-6},
        },
        {
            "operation": "filter",
            "description": "Filter out low-abundance features",
            "parameters": {"min_abundance_threshold": 0.001},
        },
        {
            "operation": "batch_correct",
            "description": "Correct for batch effects using ComBat",
            "parameters": {"method": "ComBat", "batch_column": "sequencing_batch"},
        },
        {
            "operation": "feature_selection",
            "description": "Select top features by variance",
            "parameters": {"n_features": 100, "method": "variance"},
        },
    ]


def get_mock_experiment_context(experiment_id: int) -> tuple[int, int, dict[str, Any]]:
    """
    Build a mock experiment context when the requested experiment does not exist.

    Args:
        experiment_id: Requested experiment ID

    Returns:
        Tuple of (experiment_id, pipeline_id, context)
    """
    mock_pipeline_id = 9999
    context = {
        "experiment_id": experiment_id,
        "experiment_type": "cross_sectional (mock)",
        "pipeline_id": mock_pipeline_id,
        "pipeline_name": "Mock Microbiome Pipeline",
        "model_used": "RandomForestClassifier",
        "hyperparameters": {
            "n_estimators": 200,
            "max_depth": 12,
            "random_state": 42,
        },
        "evaluation_results": {
            "accuracy": 0.89,
            "f1_score": 0.87,
            "roc_auc": 0.91,
            "precision": 0.85,
            "recall": 0.88,
            "note": "These are mock results because the requested experiment was not found.",
        },
        "preprocessing_operations": get_mock_pipeline_operations(mock_pipeline_id),
    }
    return experiment_id, mock_pipeline_id, context


def get_general_chat_context() -> tuple[int, int, dict[str, Any]]:
    """
    Build a neutral context when the client does not provide an experiment ID.

    Returns:
        Tuple of (experiment_id, pipeline_id, context)
    """
    context = {
        "experiment_id": 0,
        "experiment_type": "general chat",
        "pipeline_id": 0,
        "pipeline_name": "No experiment selected",
        "model_used": "general assistant",
        "hyperparameters": {},
        "evaluation_results": None,
        "preprocessing_operations": [],
    }
    return 0, 0, context


def _experiment_context_payload(experiment: Experiment) -> dict[str, Any]:
    context = {
        "experiment_id": experiment.id,
        "experiment_type": experiment.results_type,
        "pipeline_id": experiment.pipeline_id,
        "pipeline_name": experiment.pipeline.name,
        "model_used": experiment.pipeline.model_used or "not specified",
        "hyperparameters": experiment.pipeline.hyper_parameters or {},
    }

    if experiment.results:
        try:
            context["evaluation_results"] = json.loads(experiment.results)
        except json.JSONDecodeError:
            logger.warning("Could not parse results JSON for experiment %s", experiment.id)
            context["evaluation_results"] = experiment.results
    else:
        context["evaluation_results"] = None

    # Try to load actual operations queue if present
    actual_ops = []
    if experiment.pipeline and experiment.pipeline.operations_queue:
        for idx, op in enumerate(experiment.pipeline.operations_queue):
            if isinstance(op, dict):
                actual_ops.append({
                    "operation": op.get("type", "unknown"),
                    "description": f"Custom step {idx + 1}: {op.get('type')}",
                    "parameters": op.get("params", {})
                })
            else:
                actual_ops.append({
                    "operation": str(op),
                    "description": f"Step {idx + 1}: {op}",
                    "parameters": {}
                })
    if actual_ops:
        context["preprocessing_operations"] = actual_ops
    else:
        context["preprocessing_operations"] = get_mock_pipeline_operations(experiment.pipeline_id)
    return context


def _render_preprocessing_ops(operations: list[dict[str, Any]]) -> str:
    if not operations:
        return "No preprocessing operations available"

    lines: list[str] = []
    for index, op in enumerate(operations, 1):
        lines.append(f"{index}. {op['operation']}: {op['description']}")
        if op.get("parameters"):
            lines.append(f"   Parameters: {json.dumps(op['parameters'], indent=4)}")
    return "\n".join(lines)


def _render_evaluation_results(evaluation_results: Any) -> str:
    if not evaluation_results:
        return "No evaluation results available"
    if isinstance(evaluation_results, dict):
        return json.dumps(evaluation_results, indent=2)
    return str(evaluation_results)


def _render_hyperparameters(hyperparameters: Any) -> str:
    if not hyperparameters:
        return "No hyperparameters specified"
    return json.dumps(hyperparameters, indent=2)


def _build_comparison_table(experiment_contexts: list[dict[str, Any]]) -> str:
    if len(experiment_contexts) <= 1:
        return ""

    metric_keys = ["accuracy", "f1_weighted", "roc_auc", "ari", "nmi", "silhouette"]
    lines = [
        "Experiment | Status | Model | Pipeline | " + " | ".join(metric_keys),
        "--- | --- | --- | --- | " + " | ".join("---" for _ in metric_keys),
    ]

    for context in experiment_contexts:
        evaluation_results = context.get("evaluation_results")
        metrics = evaluation_results.get("metrics", {}) if isinstance(evaluation_results, dict) else {}
        status = evaluation_results.get("status", "unknown") if isinstance(evaluation_results, dict) else "unknown"
        row = [
            f"#{context.get('experiment_id', 'n/a')}",
            str(status),
            str(context.get("model_used", "not specified")),
            str(context.get("pipeline_name", "not specified")),
        ]
        for metric_key in metric_keys:
            value = metrics.get(metric_key)
            row.append("--" if value is None else str(value))
        lines.append(" | ".join(row))

    return "\n".join(lines)


async def fetch_experiment_context(session: AsyncSession, experiment_ids: list[int] | None) -> tuple[list[int], list[int], dict[str, Any]]:
    """
    Fetch one or more experiments with their associated pipelines and build a context dictionary.

    Args:
        session: AsyncSession for database queries
        experiment_ids: Optional IDs of the experiments to fetch

    Returns:
        Tuple of (experiment_ids, pipeline_ids, context dict with pipeline data)
    """
    normalized_experiment_ids = _unique_positive_ints(experiment_ids)
    if not normalized_experiment_ids:
        logger.info("No experiment ID supplied. Using general chat context.")
        return [0], [0], get_general_chat_context()[2]

    repo = ExperimentRepository(session)
    experiments = await repo.get_with_pipeline_by_ids(normalized_experiment_ids)
    experiments_by_id = {experiment.id: experiment for experiment in experiments}

    experiment_contexts: list[dict[str, Any]] = []
    experiment_id_list: list[int] = []
    pipeline_id_list: list[int] = []
    missing_experiment_ids: list[int] = []

    for experiment_id in normalized_experiment_ids:
        experiment = experiments_by_id.get(experiment_id)
        if experiment is None:
            missing_experiment_ids.append(experiment_id)
            experiment_id_list.append(experiment_id)
            pipeline_id_list.append(0)
            _, _, mock_context = get_mock_experiment_context(experiment_id)
            experiment_contexts.append(mock_context)
            continue

        experiment_id_list.append(experiment.id)
        pipeline_id_list.append(experiment.pipeline_id)
        experiment_contexts.append(_experiment_context_payload(experiment))

    context = {
        "comparison_mode": len(experiment_contexts) > 1,
        "experiment_count": len(experiment_contexts),
        "requested_experiment_ids": normalized_experiment_ids,
        "missing_experiment_ids": missing_experiment_ids,
        "experiments": experiment_contexts,
        "experiment_id": experiment_contexts[0]["experiment_id"],
        "experiment_type": experiment_contexts[0]["experiment_type"],
        "pipeline_id": experiment_contexts[0]["pipeline_id"],
        "pipeline_name": experiment_contexts[0]["pipeline_name"],
        "model_used": experiment_contexts[0]["model_used"],
        "hyperparameters": experiment_contexts[0]["hyperparameters"],
        "evaluation_results": experiment_contexts[0]["evaluation_results"],
        "preprocessing_operations": experiment_contexts[0]["preprocessing_operations"],
        "comparison_table": _build_comparison_table(experiment_contexts),
    }

    return experiment_id_list, pipeline_id_list, context


def build_llm_prompt(context: dict[str, Any], user_prompt: str) -> str:
    """
    Build a comprehensive system+user prompt that includes experiment context.
    
    Args:
        context: Dictionary containing experiment and pipeline data
        user_prompt: User's question
    
    Returns:
        Formatted prompt string for the LLM
    """
    experiments = context.get("experiments") if isinstance(context.get("experiments"), list) else []
    is_comparison = len(experiments) > 1
    has_single_experiment = context.get("experiment_id") not in (None, 0) and not is_comparison

    context_intro = (
        "You have been provided with details about multiple experiment runs, including preprocessing pipelines and final evaluation metrics."
        if is_comparison
        else "You have been provided with details about an experiment run, including the preprocessing pipeline and final evaluation metrics."
        if has_single_experiment
        else "No experiment was selected, so answer the user's question using general microbiome and machine learning expertise."
    )
    task_intro = (
        "Your task is to compare the supplied experiments, highlight meaningful differences, and answer with scientific rigor and clarity."
        if is_comparison
        else "Your task is to answer questions about this experiment with scientific rigor and clarity."
        if has_single_experiment
        else "Your task is to answer the user's question clearly and helpfully, and ask for an experiment ID if specific run details are required."
    )

    experiment_sections: list[str] = []
    if is_comparison:
        for item in experiments:
            experiment_sections.append(
                f"""Experiment ID: {item.get('experiment_id', 'not provided')}
Experiment Type: {item.get('experiment_type', 'unknown')}
Pipeline ID: {item.get('pipeline_id', 'not provided')}
Pipeline Name: {item.get('pipeline_name', 'not provided')}
Model Used: {item.get('model_used', 'not specified')}

Hyperparameters:
{_render_hyperparameters(item.get('hyperparameters'))}

Preprocessing Pipeline:
{_render_preprocessing_ops(item.get('preprocessing_operations', []))}

Evaluation Results:
{_render_evaluation_results(item.get('evaluation_results'))}"""
            )

    system_prompt = f"""You are an expert data scientist specializing in microbiome research and machine learning.
{context_intro}

{task_intro}

=== EXPERIMENT CONTEXT ===

Requested Experiment IDs: {context.get('requested_experiment_ids', [context['experiment_id']]) if has_single_experiment or is_comparison else 'not provided'}
Experiment Count: {context.get('experiment_count', 1) if has_single_experiment or is_comparison else '0'}
Experiment ID: {context['experiment_id'] if has_single_experiment else 'not provided'}
Experiment Type: {context['experiment_type']}
Pipeline ID: {context['pipeline_id']}
Pipeline Name: {context['pipeline_name']}

Model Used: {context['model_used']}

Hyperparameters:
{_render_hyperparameters(context.get('hyperparameters'))}

Preprocessing Pipeline (Operations Queue):
{_render_preprocessing_ops(context.get('preprocessing_operations', []))}

Evaluation Results:
{_render_evaluation_results(context.get('evaluation_results'))}

Comparison Table:
{context.get('comparison_table') or 'No comparison table available'}

Multiple Experiment Details:
{chr(10).join(experiment_sections) if experiment_sections else 'Not a multi-experiment request'}

=== END CONTEXT ===

Please use the preprocessing operations and evaluation results above when they are available to answer the user's question.
If multiple experiments are supplied, compare them directly and call out the strongest and weakest runs where the evidence supports it.
Be specific, reference concrete metrics when available, and explain your reasoning scientifically."""

    # Simplified output format instructions (no required 'Summary:' line)
    output_instructions = """
OUTPUT FORMAT INSTRUCTIONS:
- Be concise and focused; avoid filler.
- Use Markdown (GFM). Prefer bullet points for key findings.
- Use a 'Recommendations:' heading for actionable items when appropriate.
- Present metrics as short bullets or a compact markdown table; highlight the most important metric first.
- Use code blocks for short example commands or snippets.
- Keep main bullet list to ~6 items; place further detail under a 'Details:' section.
- If you need clarification, ask one short question at the end.
"""

    return f"{system_prompt}\n\n{output_instructions}\n---\n\nUser Question: {user_prompt}"


async def query_llm(prompt: str) -> str:
    """
    Send the prompt to Google Gemini and retrieve the response.
    
    Requires GEMINI_API_KEY environment variable to be set.
    
    Args:
        prompt: Full prompt string (system + user)
    
    Returns:
        LLM-generated response string
    
    Raises:
        ValueError: If GEMINI_API_KEY is not set
    """
    import os
    
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        logger.error("GEMINI_API_KEY environment variable not set")
        raise ValueError("GEMINI_API_KEY environment variable is required")
    
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    model_candidates = [model_name]
    for fallback_model in (
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
        "gemini-1.5-flash-latest",
        "gemini-1.5-flash",
    ):
        if fallback_model not in model_candidates:
            model_candidates.append(fallback_model)

    def _is_quota_error(exc: Exception) -> bool:
        message = str(exc).lower()
        return any(
            token in message
            for token in (
                "quota",
                "resourceexhausted",
                "rate limit",
                "too many requests",
                "429",
                "free tier",
                "retry_delay",
            )
        )
    
    try:
        last_error: Exception | None = None
        genai_client = None
        genai_module = None
        try:
            genai_module = importlib.import_module("google.genai")
            genai_client = genai_module.Client(api_key=api_key)
        except ModuleNotFoundError:
            genai_module = importlib.import_module("google.generativeai")
            genai_module.configure(api_key=api_key)

        for candidate in model_candidates:
            try:
                if genai_client is not None:
                    response = genai_client.models.generate_content(model=candidate, contents=prompt)
                else:
                    response = genai_module.GenerativeModel(candidate).generate_content(prompt)
                return response.text or "No response text was returned by the model."
            except Exception as exc:
                last_error = exc
                message = str(exc).lower()
                if _is_quota_error(exc):
                    raise GeminiQuotaExceededError(str(exc)) from exc
                if "404" in message or "not found" in message or "not supported" in message:
                    logger.warning("Gemini model %s is unavailable; trying the next configured model.", candidate)
                    continue
                raise

        if last_error is not None:
            raise last_error
        raise RuntimeError("No Gemini model candidates were available")
    except Exception as e:
        logger.error(f"Error calling Gemini API: {str(e)}")
        raise


def build_fallback_answer(context: dict[str, Any], user_prompt: str) -> str:
    """
    Build a deterministic fallback response when the LLM provider is unavailable.
    """
    metrics = context.get("evaluation_results")
    metric_summary = "No evaluation metrics available."
    if isinstance(metrics, dict) and metrics:
        metric_parts = []
        for key in ("accuracy", "f1_score", "roc_auc", "precision", "recall"):
            if key in metrics:
                metric_parts.append(f"{key}={metrics[key]}")
        if metric_parts:
            metric_summary = ", ".join(metric_parts)

    ops = context.get("preprocessing_operations", [])
    op_summary = ", ".join(op.get("operation", "unknown") for op in ops) if ops else "no operations listed"

    if context.get("comparison_mode") or len(context.get("experiments", [])) > 1:
        experiment_count = len(context.get("experiments", []))
        return f"LLM provider unavailable. {experiment_count} experiments supplied. Question: {user_prompt}."

    if context.get("experiment_id") in (None, 0):
        return f"LLM provider unavailable. No experiment selected. Question: {user_prompt}."

    return f"LLM provider unavailable. Preprocessing: {op_summary}. Evaluation: {metric_summary}. Question: {user_prompt}."
    ops = context.get("preprocessing_operations", [])
    op_summary = ", ".join(op.get("operation", "unknown") for op in ops) if ops else "no operations listed"
    if context.get("comparison_mode") or len(context.get("experiments", [])) > 1:
        experiment_count = len(context.get("experiments", []))
        return (
            "LLM provider is temporarily unavailable, so this is a local fallback summary. "
            f"{experiment_count} experiments were supplied for comparison. "
            f"Question received: {user_prompt}."
        )
    if context.get("experiment_id") in (None, 0):
        return (
            "LLM provider is temporarily unavailable, so this is a local fallback summary. "
            "No experiment was selected, so I can only provide a general answer. "
            f"Question received: {user_prompt}."
        )

    return (
        "LLM provider is temporarily unavailable, so this is a local fallback summary. "
        f"Preprocessing queue: {op_summary}. "
        f"Evaluation summary: {metric_summary}. "
        f"Question received: {user_prompt}."
    )


async def answer_experiment_question(
    session: AsyncSession, request: ChatRequest
) -> ChatResponse:
    """
    Main service function: fetch experiment context, build prompt, query LLM, return response.
    
    Args:
        session: AsyncSession for database queries
        request: ChatRequest containing experiment_id(s) and user prompt
    
    Returns:
        ChatResponse with LLM answer
    
    Raises:
        ExperimentNotFoundError: If experiment not found
    """
    user_prompt = (request.prompt or "Give me a concise summary of the available experiment context.").strip()
    requested_experiment_ids = _unique_positive_ints(request.experiment_ids)
    if not requested_experiment_ids and request.experiment_id is not None:
        requested_experiment_ids = [request.experiment_id]

    # Fetch experiment context (real if found, mock if not, or general if omitted)
    experiment_ids, pipeline_ids, context = await fetch_experiment_context(session, requested_experiment_ids)
    
    # Build full prompt with context
    full_prompt = build_llm_prompt(context, user_prompt)
    
    # Query LLM with graceful fallback to avoid hard 500s on provider errors
    try:
        answer = await query_llm(full_prompt)
    except GeminiQuotaExceededError:
        logger.warning("Gemini quota exhausted; returning local fallback answer instead.")
        answer = build_fallback_answer(context, user_prompt)
    except Exception:
        logger.exception("Falling back to local answer because Gemini request failed")
        answer = build_fallback_answer(context, user_prompt)
    
    # Return response
    return ChatResponse(
        answer=answer,
        experiment_id=experiment_ids[0] if experiment_ids else 0,
        pipeline_id=pipeline_ids[0] if pipeline_ids else 0,
        experiment_ids=experiment_ids,
        pipeline_ids=pipeline_ids,
    )
