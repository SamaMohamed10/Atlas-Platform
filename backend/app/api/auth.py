from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_scientist
from app.core.database import get_db_session
from app.domain.auth import AuthResponse, LoginRequest, SignUpRequest
from app.services.auth_service import (
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
    login_scientist,
    refresh_scientist_session,
    sign_up_scientist,
)
from app.models.scientist import Scientist

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def sign_up(request: SignUpRequest, db_session: AsyncSession = Depends(get_db_session)) -> AuthResponse:
    try:
        return await sign_up_scientist(db_session, request)
    except EmailAlreadyRegisteredError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/login", response_model=AuthResponse)
async def login(request: LoginRequest, db_session: AsyncSession = Depends(get_db_session)) -> AuthResponse:
    try:
        return await login_scientist(db_session, request)
    except InvalidCredentialsError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


@router.post("/refresh", response_model=AuthResponse)
async def refresh(current_scientist: Scientist = Depends(get_current_scientist)) -> AuthResponse:
    return await refresh_scientist_session(current_scientist)
