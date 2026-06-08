from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.chat import ChatThread, ChatMessage
from app.repositories.base import BaseRepository


class ChatRepository(BaseRepository[ChatThread]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, ChatThread)

    async def list_threads_for_scientist(self, scientist_id: int) -> list[ChatThread]:
        stmt = select(ChatThread).where(ChatThread.scientist_id == scientist_id).order_by(ChatThread.updated_at.desc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def create_thread(self, scientist_id: int | None, title: str | None = None) -> ChatThread:
        now = datetime.utcnow()
        thread = ChatThread(scientist_id=scientist_id, title=title, summary=None, created_at=now, updated_at=now)
        await self.add(thread)
        return thread

    async def delete_thread(self, thread: ChatThread) -> None:
        await self.delete(thread)
    
    # Convenience methods that operate across threads + messages
    async def get_messages(self, thread_id: int) -> list["ChatMessage"]:
        from app.repositories.chat import MessageRepository  # local import to avoid cycles
        msg_repo = MessageRepository(self.session)
        # default to first 100 messages
        return await msg_repo.list_messages_for_thread(thread_id, offset=0, limit=100)

    async def append_message(self, thread_id: int, role: str, content: str, metadata: Any | None = None):
        from app.repositories.chat import MessageRepository  # local import
        msg_repo = MessageRepository(self.session)
        return await msg_repo.create_message(thread_id, role, content, metadata=metadata)


class MessageRepository(BaseRepository[ChatMessage]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, ChatMessage)

    async def list_messages_for_thread(self, thread_id: int, offset: int = 0, limit: int = 100) -> list[ChatMessage]:
        stmt = select(ChatMessage).where(ChatMessage.thread_id == thread_id).order_by(ChatMessage.sequence.asc()).offset(offset).limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def count_messages_for_thread(self, thread_id: int) -> int:
        stmt = select(func.count(ChatMessage.id)).where(ChatMessage.thread_id == thread_id)
        result = await self.session.execute(stmt)
        return int(result.scalar_one() or 0)

    async def next_sequence(self, thread_id: int) -> int:
        stmt = select(func.max(ChatMessage.sequence)).where(ChatMessage.thread_id == thread_id)
        result = await self.session.execute(stmt)
        max_seq = result.scalar_one_or_none()
        return (max_seq or 0) + 1

    async def create_message(self, thread_id: int, role: str, content: str, metadata: Any | None = None) -> ChatMessage:
        seq = await self.next_sequence(thread_id)
        now = datetime.utcnow()
        # ChatMessage attribute is 'meta' (DB column name is 'metadata')
        msg = ChatMessage(thread_id=thread_id, role=role, content=content, sequence=seq, meta=metadata, created_at=now)
        await self.add(msg)
        return msg
