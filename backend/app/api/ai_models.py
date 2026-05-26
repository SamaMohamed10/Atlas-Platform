from fastapi import APIRouter, Depends, HTTPException, status
from app.repositories.ai_models import AIModelRepository
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.domain.ai_model import (
    ModelInfo,
    ModelListResponse,
    TrainModelRequest,
    TrainModelResponse,
    TrainSelfSupervisedModelRequest,
    TrainUnsupervisedModelRequest,
)
from app.services.ai_inference import (
    get_model_by_name,
    list_all_models,
    train_self_supervised_model,
    train_supervised_model,
    train_unsupervised_model,
)

router = APIRouter(prefix="/ai-models", tags=["ai-models"])


@router.post(
    "/train-supervised",
    response_model=TrainModelResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Train a supervised ML model on a microbiome dataset",
    description=(
        "Accepts a CSV file path and a model type "
        "(logistic_regression | random_forest | svm | neural_network), "
        "trains the model synchronously, persists it to the database, "
        "and returns evaluation metrics."
    ),
)
async def train_supervised(
    request: TrainModelRequest,
    session: AsyncSession = Depends(get_db_session),
) -> TrainModelResponse:
    try:
        return await train_supervised_model(request, session)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


@router.post(
    "/train-unsupervised",
    response_model=TrainModelResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Train an unsupervised ML model on a microbiome dataset",
    description=(
        "Accepts a CSV file path and a model type "
        "(kmeans | dbscan | hierarchical | pca | umap | autoencoder), "
        "fits the model synchronously, persists it to the database, "
        "and returns algorithm-specific quality metrics. "
        "No target column is required."
    ),
)
async def train_unsupervised(
    request: TrainUnsupervisedModelRequest,
    session: AsyncSession = Depends(get_db_session),
) -> TrainModelResponse:
    try:
        return await train_unsupervised_model(request, session)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


@router.post(
    "/train-self-supervised",
    response_model=TrainModelResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Train a self-supervised representation learning model on a microbiome dataset",
    description=(
        "Accepts a CSV file path and a model type "
        "(simclr | byol | mae | ts2vec | cpc | tstcc | cdcc), "
        "learns representations without labels, persists results to the database, "
        "and returns model-specific quality metrics including silhouette score. "
        "Pass 'label_column' in parameters to enable a linear probe evaluation. "
        "TS2Vec, CPC, TS-TCC, and CDCC also accept 'time_column' and 'subject_column' for "
        "longitudinal microbiome datasets."
    ),
)
async def train_self_supervised(
    request: TrainSelfSupervisedModelRequest,
    session: AsyncSession = Depends(get_db_session),
) -> TrainModelResponse:
    try:
        return await train_self_supervised_model(request, session)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


@router.get(
    "/",
    response_model=ModelListResponse,
    summary="List all trained AI models",
)
async def list_models(
    session: AsyncSession = Depends(get_db_session),
) -> ModelListResponse:
    return await list_all_models(session)


@router.get(
    "/{model_name}",
    response_model=ModelInfo,
    summary="Retrieve a single AI model by its unique name",
)
async def get_model(
    model_name: str,
    session: AsyncSession = Depends(get_db_session),
) -> ModelInfo:
    model = await get_model_by_name(model_name, session)
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_name}' not found.",
        )
    return ModelInfo(
        id=model.id,
        model_name=model.model_name,
        model_type=model.model_type,
        adjustable_parameters=model.adjustable_parameters,
    )


@router.delete(
    "/{model_name}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a trained AI model by name",
)
async def delete_model(
    model_name: str,
    session: AsyncSession = Depends(get_db_session),
) -> None:
    model = await get_model_by_name(model_name, session)
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_name}' not found.",
        )
    repo = AIModelRepository(session)
    await repo.delete(model)
