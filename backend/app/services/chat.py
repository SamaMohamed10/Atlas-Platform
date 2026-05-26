from __future__ import annotations

import json
import logging
import importlib
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.domain.chat import ChatRequest, ChatResponse
from app.models.experiment import Experiment

logger = logging.getLogger(__name__)


class ExperimentNotFoundError(ValueError):
    pass


class GeminiQuotaExceededError(RuntimeError):
    pass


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


async def fetch_experiment_context(session: AsyncSession, experiment_id: int | None) -> tuple[int, int, dict[str, Any]]:
    """
    Fetch an experiment with its associated pipeline and build a context dictionary.
    
    Args:
        session: AsyncSession for database queries
        experiment_id: Optional ID of the experiment to fetch
    
    Returns:
        Tuple of (experiment_id, pipeline_id, context dict with pipeline data)
    """
    if experiment_id is None:
        logger.info("No experiment ID supplied. Using general chat context.")
        return get_general_chat_context()

    stmt = (
        select(Experiment)
        .where(Experiment.id == experiment_id)
        .options(joinedload(Experiment.pipeline))
    )
    result = await session.execute(stmt)
    experiment = result.unique().scalar_one_or_none()
    
    if experiment is None:
        logger.warning(f"Experiment {experiment_id} not found. Using mock experiment context.")
        return get_mock_experiment_context(experiment_id)
    
    # Build context payload
    context = {
        "experiment_id": experiment.id,
        "experiment_type": experiment.results_type,
        "pipeline_id": experiment.pipeline_id,
        "pipeline_name": experiment.pipeline.name,
        "model_used": experiment.pipeline.model_used or "not specified",
        "hyperparameters": experiment.pipeline.hyper_parameters or {},
    }
    
    # Parse results as JSON if available
    if experiment.results:
        try:
            context["evaluation_results"] = json.loads(experiment.results)
        except json.JSONDecodeError:
            logger.warning(f"Could not parse results JSON for experiment {experiment_id}")
            context["evaluation_results"] = experiment.results
    else:
        context["evaluation_results"] = None
    
    # Get mock pipeline operations (until full Pipeline data is available)
    context["preprocessing_operations"] = get_mock_pipeline_operations(experiment.pipeline_id)
    
    return experiment.id, experiment.pipeline_id, context


def build_llm_prompt(context: dict[str, Any], user_prompt: str) -> str:
    """
    Build a comprehensive system+user prompt that includes experiment context.
    
    Args:
        context: Dictionary containing experiment and pipeline data
        user_prompt: User's question
    
    Returns:
        Formatted prompt string for the LLM
    """
    preprocessing_ops_str = ""
    for i, op in enumerate(context.get("preprocessing_operations", []), 1):
        preprocessing_ops_str += f"\n{i}. {op['operation']}: {op['description']}"
        if op.get("parameters"):
            preprocessing_ops_str += f"\n   Parameters: {json.dumps(op['parameters'], indent=4)}"
    
    evaluation_results_str = ""
    if context.get("evaluation_results"):
        if isinstance(context["evaluation_results"], dict):
            evaluation_results_str = json.dumps(context["evaluation_results"], indent=2)
        else:
            evaluation_results_str = str(context["evaluation_results"])
    else:
        evaluation_results_str = "No evaluation results available"
    
    hyperparams_str = ""
    if context.get("hyperparameters"):
        hyperparams_str = json.dumps(context["hyperparameters"], indent=2)
    else:
        hyperparams_str = "No hyperparameters specified"
    
    has_experiment_context = context.get("experiment_id") not in (None, 0)
    context_intro = (
        "You have been provided with details about an experiment run, including the preprocessing pipeline and final evaluation metrics."
        if has_experiment_context
        else "No experiment was selected, so answer the user's question using general microbiome and machine learning expertise."
    )
    task_intro = (
        "Your task is to answer questions about this experiment with scientific rigor and clarity."
        if has_experiment_context
        else "Your task is to answer the user's question clearly and helpfully, and ask for an experiment ID if specific run details are required."
    )

    system_prompt = f"""You are an expert data scientist specializing in microbiome research and machine learning.
{context_intro}

{task_intro}

=== EXPERIMENT CONTEXT ===

Experiment ID: {context['experiment_id'] if has_experiment_context else 'not provided'}
Experiment Type: {context['experiment_type']}
Pipeline ID: {context['pipeline_id']}
Pipeline Name: {context['pipeline_name']}

Model Used: {context['model_used']}

Hyperparameters:
{hyperparams_str}

Preprocessing Pipeline (Operations Queue):
{preprocessing_ops_str}

Evaluation Results:
{evaluation_results_str}

=== END CONTEXT ===

Please use the preprocessing operations and evaluation results above when they are available to answer the user's question.
Be specific, reference concrete metrics when available, and explain your reasoning scientifically."""
    
    return f"{system_prompt}\n\n---\n\nUser Question: {user_prompt}"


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
        request: ChatRequest containing experiment_id and user prompt
    
    Returns:
        ChatResponse with LLM answer
    
    Raises:
        ExperimentNotFoundError: If experiment not found
    """
    user_prompt = (request.prompt or "Give me a concise summary of the available experiment context.").strip()

    # Fetch experiment context (real if found, mock if not, or general if omitted)
    experiment_id, pipeline_id, context = await fetch_experiment_context(session, request.experiment_id)
    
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
        experiment_id=experiment_id,
        pipeline_id=pipeline_id,
    )
