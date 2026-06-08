from __future__ import annotations

from typing import TYPE_CHECKING, Any

from datetime import datetime
from sqlalchemy import Integer, ForeignKey, String, DateTime, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.scientist import Scientist


class ChatThread(Base):
    __tablename__ = "chat_threads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scientist_id: Mapped[int | None] = mapped_column(ForeignKey("scientists.id"), nullable=True, index=True)
    title: Mapped[str | None] = mapped_column(String(256), nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    scientist: Mapped[Scientist | None] = relationship("Scientist")
    messages: Mapped[list["ChatMessage"]] = relationship("ChatMessage", back_populates="thread", cascade="all, delete-orphan", order_by="ChatMessage.sequence")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    thread_id: Mapped[int] = mapped_column(ForeignKey("chat_threads.id"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    # 'metadata' is a reserved attribute name on Declarative Base. Use attribute 'meta'
    # but store it in the DB column named 'metadata' for compatibility with the API.
    meta: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True, name="metadata")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    thread: Mapped[ChatThread] = relationship("ChatThread", back_populates="messages")
