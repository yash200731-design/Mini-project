import logging
from fastapi import APIRouter, Depends, HTTPException, status
from postgrest.exceptions import APIError

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.database.supabase_client import get_authenticated_supabase_client, get_supabase_admin_client
from app.schemas import (
    ChatMessageRequest,
    ChatMessageResponse,
    ChatSessionCreate,
    ChatSessionResponse,
    ChatSourceItem,
    RAGStatusResponse,
)
from app.services.gemini_service import (
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiServiceError,
)
from app.services.rag_service import (
    RAGError,
    TableMissingError,
    chat_with_mentor,
    delete_chat_session,
    get_chat_history,
    list_project_chats,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/projects/{project_id}", tags=["AI Project Mentor Chat"])


@router.get("/rag/status", response_model=RAGStatusResponse)
def get_rag_status(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Check the operational status of the RAG pipeline for this project.
    Reports whether Gemini is configured, document count, and indexed chunk count.
    """
    client = get_authenticated_supabase_client(current_user.access_token)

    # Verify project
    proj = client.table("projects").select("id").eq("id", project_id).eq("user_id", current_user.id).limit(1).execute()
    if not proj.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have permission to access it.",
        )

    # Document count
    docs_res = client.table("documents").select("id").eq("project_id", project_id).eq("user_id", current_user.id).execute()
    docs_count = len(docs_res.data or [])

    # Chunks count
    admin_client = get_supabase_admin_client()
    chunks_count = 0
    try:
        chunks_res = admin_client.table("document_chunks").select("id").eq("project_id", project_id).eq("user_id", current_user.id).execute()
        chunks_count = len(chunks_res.data or [])
    except Exception:
        # Table might not exist yet before migration
        pass

    is_configured = settings.is_gemini_configured()
    if not is_configured:
        msg = "Gemini API key is not configured. Add GEMINI_API_KEY in backend/.env to enable AI mentoring."
    elif docs_count == 0:
        msg = "No documents uploaded yet. Upload project reports or notes to enable context-aware mentoring."
    elif chunks_count == 0:
        msg = "Documents uploaded but not yet indexed into vectors. Click 'Index Documents' to prepare AI context."
    else:
        msg = f"RAG pipeline active: {docs_count} documents ({chunks_count} indexed chunks) ready for mentoring."

    return RAGStatusResponse(
        is_ai_configured=is_configured,
        documents_total=docs_count,
        chunks_total=chunks_count,
        message=msg,
    )


@router.get("/chats", response_model=list[ChatSessionResponse])
def get_project_chats(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """List all chat conversations for this project."""
    try:
        chats = list_project_chats(project_id, current_user.id)
        return [
            ChatSessionResponse(
                id=str(c["id"]),
                project_id=str(c["project_id"]),
                title=c.get("title") or "Mentor Chat",
                created_at=c.get("created_at"),
            )
            for c in chats
        ]
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to list chats: {exc}",
        ) from exc


@router.post("/chats", response_model=ChatSessionResponse, status_code=status.HTTP_201_CREATED)
def create_chat_session(
    project_id: str,
    payload: ChatSessionCreate = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Start a new chat conversation for this project."""
    client = get_authenticated_supabase_client(current_user.access_token)

    # Verify project
    proj = client.table("projects").select("id, title").eq("id", project_id).eq("user_id", current_user.id).limit(1).execute()
    if not proj.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have permission to access it.",
        )

    title = (payload.title.strip() if payload and payload.title else None) or f"New Chat - {proj.data[0]['title']}"
    try:
        res = client.table("chats").insert({
            "project_id": project_id,
            "user_id": current_user.id,
            "title": title,
        }).execute()
        if not res.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to create chat session.",
            )
        created = res.data[0]
        return ChatSessionResponse(
            id=str(created["id"]),
            project_id=str(created["project_id"]),
            title=created["title"],
            created_at=created.get("created_at"),
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error creating chat: {exc.message}",
        ) from exc


@router.get("/chats/{chat_id}/messages")
def get_chat_messages(
    project_id: str,
    chat_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Retrieve full message history for a specific chat session."""
    try:
        messages = get_chat_history(chat_id, project_id, current_user.id)
        return messages
    except RAGError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load chat history: {exc}",
        ) from exc


@router.post("/chat", response_model=ChatMessageResponse)
def ask_mentor(
    project_id: str,
    payload: ChatMessageRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Core RAG Chat endpoint:
    Receives user question, searches relevant vector chunks, queries Gemini with strict grounding,
    persists dialogue in database, and returns the answer with verifiable source citations.
    """
    question = payload.message.strip()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question message cannot be empty.",
        )

    try:
        result = chat_with_mentor(
            project_id=project_id,
            user_id=current_user.id,
            question=question,
            chat_id=payload.chat_id,
        )
        sources_models = [ChatSourceItem(**s) for s in result.get("sources", [])]
        return ChatMessageResponse(
            id=result.get("id"),
            chat_id=result["chat_id"],
            role="assistant",
            content=result["content"],
            created_at=result.get("created_at"),
            sources=sources_models,
        )
    except GeminiNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiQuotaError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Gemini API rate limit or quota exceeded. Please wait a moment and try again.",
        ) from exc
    except TableMissingError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except RAGError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except GeminiServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI Mentor service error: {exc}",
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error in /chat: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Internal server error while processing question: {exc}",
        ) from exc


@router.delete("/chats/{chat_id}", status_code=status.HTTP_200_OK)
def delete_chat(
    project_id: str,
    chat_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Delete a chat session and its history."""
    try:
        delete_chat_session(chat_id, project_id, current_user.id)
        return {"message": "Chat session deleted successfully."}
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete chat: {exc}",
        ) from exc
