from __future__ import annotations
import logging
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password, verify_password
from app.domain.auth import AuthResponse, LoginRequest, ScientistResponse, SignUpRequest
from app.models.scientist import Scientist
from app.repositories.base import BaseRepository

logger = logging.getLogger(__name__)


class EmailAlreadyRegisteredError(ValueError):
    pass



class InvalidCredentialsError(ValueError):
    pass


def _normalize_email(email: str) -> str:
    return email.strip().lower()


async def sign_up_scientist(session: AsyncSession, request: SignUpRequest) -> AuthResponse:
    email = _normalize_email(request.email)

    repo = BaseRepository(session, Scientist)
    existing_scientist = await repo.get_one(Scientist.email == email)
    if existing_scientist is not None:
        logger.warning("Attempt to register with an email that is already in use")
        raise EmailAlreadyRegisteredError("Email is already registered")

    scientist = Scientist(
        full_name=request.full_name.strip(),
        email=email,
        password=hash_password(request.password),
    )
    await repo.add(scientist)

    token = create_access_token(str(scientist.id))
    return AuthResponse(
        access_token=token,
        scientist=ScientistResponse.model_validate(scientist),
    )


async def login_scientist(session: AsyncSession, request: LoginRequest) -> AuthResponse:
    email = _normalize_email(request.email)

    repo = BaseRepository(session, Scientist)
    scientist = await repo.get_one(Scientist.email == email)
    if scientist is None or not verify_password(request.password, scientist.password):
        logger.warning("Failed login attempt with invalid credentials")
        raise InvalidCredentialsError("Invalid email or password")

    token = create_access_token(str(scientist.id))
    return AuthResponse(
        access_token=token,
        scientist=ScientistResponse.model_validate(scientist),
    )


async def refresh_scientist_session(scientist: Scientist) -> AuthResponse:
    token = create_access_token(str(scientist.id))
    return AuthResponse(
        access_token=token,
        scientist=ScientistResponse.model_validate(scientist),
    )
