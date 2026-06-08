from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import delete as sa_delete, select, func

from app.core.database import get_db_session
from app.core.auth import get_current_scientist
from app.domain.chat import ChatRequest, ChatResponse
from app.models.scientist import Scientist
from app.services.chat import (
    answer_experiment_question,
)
from app.repositories.chat import ChatRepository
from app.models.chat import ChatThread, ChatMessage
from pydantic import BaseModel
from datetime import datetime


class NewMessageRequest(BaseModel):
    thread_id: int | None = None
    prompt: str


class ThreadListItem(BaseModel):
    id: int
    title: str | None
    summary: str | None
    updated_at: datetime


class MessagesResponse(BaseModel):
    messages: list[dict]

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/experiment", response_model=ChatResponse, status_code=status.HTTP_200_OK)
async def chat_about_experiment(
    request: ChatRequest,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
) -> ChatResponse:
    """
    Query an LLM with context from a specific experiment.
    
    The endpoint fetches the experiment's results and associated pipeline preprocessing queue,
    builds a comprehensive context prompt, and sends it to an LLM for intelligent analysis.
    
    Args:
        request: ChatRequest with experiment_id and user prompt
        db_session: Database session (dependency injection)
        current_scientist: Authenticated scientist (dependency injection)
    
    Returns:
        ChatResponse with LLM-generated answer
    """
    return await answer_experiment_question(db_session, request)



@router.get("/threads", status_code=status.HTTP_200_OK)
async def list_threads(
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
):
    repo = ChatRepository(db_session)
    threads = await repo.list_threads_for_scientist(current_scientist.id)
    return [
        {
            "id": t.id,
            "title": t.title,
            "summary": t.summary,
            "updated_at": t.updated_at,
        }
        for t in threads
    ]


@router.get("/threads/{thread_id}/messages", status_code=status.HTTP_200_OK)
async def get_thread_messages(
    thread_id: int,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
    limit: int = 50,
    offset: int = 0,
):
    repo = ChatRepository(db_session)
    messages = await repo.get_messages(thread_id)
    total = await repo.session.execute(select(func.count(ChatMessage.id)).where(ChatMessage.thread_id == thread_id))
    total_count = int(total.scalar_one() or 0)
    # apply pagination
    # If query params were provided, call MessageRepository directly
    from app.repositories.chat import MessageRepository
    if limit is not None or offset is not None:
        msg_repo = MessageRepository(db_session)
        messages = await msg_repo.list_messages_for_thread(thread_id, offset=offset, limit=limit)
    return {"messages": [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "sequence": m.sequence,
            "metadata": m.meta,
            "created_at": m.created_at.isoformat() if m.created_at is not None else None,
        }
        for m in messages
    ], "total": total_count}




@router.post("/threads", status_code=status.HTTP_201_CREATED)
async def create_thread(
    payload: dict,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
):
    repo = ChatRepository(db_session)
    title = payload.get("title") if isinstance(payload, dict) else None
    thread = await repo.create_thread(current_scientist.id, title=title)
    return {"id": thread.id, "title": thread.title, "summary": thread.summary, "updated_at": thread.updated_at}



@router.delete("/threads/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_thread(
    thread_id: int,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
):
    """Delete a thread and its messages. Only the owning scientist may delete their threads."""
    # Perform explicit deletes without loading relationship collections to avoid
    # lazy-loading issues when DB schema is temporarily missing columns.
    thread = await db_session.get(ChatThread, thread_id)
    if thread is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thread not found")
    if thread.scientist_id != current_scientist.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to delete this thread")

    # Delete messages first, then the thread row. Use SQL-level DELETE to avoid
    # triggering ORM lazy loads that may reference missing columns.
    await db_session.execute(sa_delete(ChatMessage).where(ChatMessage.thread_id == thread_id))
    await db_session.execute(sa_delete(ChatThread).where(ChatThread.id == thread_id))
    await db_session.commit()
    return None


@router.post("/threads/{thread_id}/messages", status_code=status.HTTP_200_OK)
async def post_message_to_thread(
    thread_id: int,
    req: NewMessageRequest,
    db_session: AsyncSession = Depends(get_db_session),
    current_scientist: Scientist = Depends(get_current_scientist),
):
    """Create a new user message, call the LLM once, store assistant reply, and return both."""
    repo = ChatRepository(db_session)
    # create thread if needed
    if not thread_id or thread_id == 0:
        thread = await repo.create_thread(current_scientist.id, title=(req.prompt[:128] if req.prompt else 'Chat'))
        thread_id = thread.id

    # persist user message
    user_msg = await repo.append_message(thread_id, 'user', req.prompt, metadata=None)

    # Call LLM once
    from app.domain.chat import ChatRequest

    chat_req = ChatRequest(experiment_ids=None, prompt=req.prompt)
    chat_res = await answer_experiment_question(db_session, chat_req)

    # persist assistant reply
    assistant_msg = await repo.append_message(thread_id, 'assistant', chat_res.answer, metadata={
        'experiment_ids': chat_res.experiment_ids,
        'pipeline_ids': chat_res.pipeline_ids,
    })

    # update thread timestamp
    stmt = await db_session.get(ChatThread, thread_id)
    if stmt:
        stmt.updated_at = datetime.utcnow()
        await db_session.commit()

    return chat_res
