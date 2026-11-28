import logging
from typing import Any, Optional
from postgrest.exceptions import APIError

from app.core.config import settings
from app.database.supabase_client import get_supabase_admin_client
from app.services.chunker import chunk_document_pages
from app.services.gemini_service import (
    GeminiNotConfiguredError,
    generate_rag_response,
    get_batch_embeddings,
    get_embedding,
)
from app.services.text_extractor import extract_pages_text

logger = logging.getLogger(__name__)


class RAGError(Exception):
    """Base error for RAG pipeline failures."""


class TableMissingError(RAGError):
    """Raised when the document_chunks table or match_document_chunks function is missing."""


def index_document(
    document_id: str,
    project_id: str,
    user_id: str,
    filename: str,
    file_bytes: bytes,
) -> int:
    """
    Extract text, chunk with page awareness, compute embeddings via Gemini,
    and persist into the Supabase document_chunks vector table.
    Returns the total number of chunks created and indexed.
    """
    admin_client = get_supabase_admin_client()

    # 1. Extract pages from file
    try:
        pages = extract_pages_text(filename, file_bytes)
    except Exception as exc:
        admin_client.table("documents").update({"status": "extraction_failed"}).eq("id", document_id).execute()
        raise RAGError(f"Failed to extract document text: {exc}") from exc

    if not pages:
        admin_client.table("documents").update({"status": "empty"}).eq("id", document_id).execute()
        return 0

    # 2. Chunk text with page preservation
    chunks = chunk_document_pages(
        pages=pages,
        document_id=document_id,
        project_id=project_id,
        user_id=user_id,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )

    if not chunks:
        admin_client.table("documents").update({"status": "no_chunks"}).eq("id", document_id).execute()
        return 0

    # 3. If Gemini is not configured, record status as extracted
    if not settings.is_gemini_configured():
        admin_client.table("documents").update({"status": "extracted"}).eq("id", document_id).execute()
        logger.warning("Gemini API key is not configured; document text extracted but embeddings skipped.")
        return 0

    # 4. Generate embeddings in batches
    chunk_texts = [c.content for c in chunks]
    try:
        embeddings = get_batch_embeddings(chunk_texts, batch_size=50)
    except Exception as exc:
        admin_client.table("documents").update({"status": "embedding_failed"}).eq("id", document_id).execute()
        raise RAGError(f"Embedding generation failed: {exc}") from exc

    # 5. Insert chunks into document_chunks table
    records = []
    for c, emb in zip(chunks, embeddings):
        records.append(
            {
                "document_id": c.document_id,
                "project_id": c.project_id,
                "user_id": c.user_id,
                "chunk_index": c.chunk_index,
                "content": c.content,
                "page_number": c.page_number,
                "embedding": emb,
            }
        )

    try:
        # Delete existing chunks first (idempotent re-indexing)
        admin_client.table("document_chunks").delete().eq("document_id", document_id).execute()

        # Insert new chunks in batches of 50
        for i in range(0, len(records), 50):
            batch = records[i : i + 50]
            admin_client.table("document_chunks").insert(batch).execute()

        # Update document status to indexed
        admin_client.table("documents").update({"status": "indexed"}).eq("id", document_id).execute()
        return len(records)
    except APIError as exc:
        if "document_chunks" in str(exc.message):
            raise TableMissingError(
                "The 'document_chunks' table does not exist in Supabase. Please run the SQL migration script (supabase_step7_step8_rag.sql) in your Supabase SQL Editor."
            ) from exc
        raise RAGError(f"Database error while saving document chunks: {exc.message}") from exc


def search_similar_chunks(
    query: str,
    project_id: str,
    user_id: str,
    match_count: int = 5,
    similarity_threshold: float = 0.0,
) -> list[dict[str, Any]]:
    """
    Generate query embedding and perform vector cosine similarity search in Supabase
    via match_document_chunks RPC, filtered strictly by project_id and user_id.
    """
    if not settings.is_gemini_configured():
        raise GeminiNotConfiguredError("Gemini API key is required for vector search.")

    admin_client = get_supabase_admin_client()

    query_embedding = get_embedding(query)

    try:
        rpc_payload = {
            "query_embedding": query_embedding,
            "match_count": match_count,
            "filter_project_id": project_id,
            "filter_user_id": user_id,
            "similarity_threshold": similarity_threshold,
        }
        res = admin_client.rpc("match_document_chunks", rpc_payload).execute()
        chunks = res.data or []
    except APIError as exc:
        if "match_document_chunks" in str(exc.message):
            raise TableMissingError(
                "The 'match_document_chunks' vector function does not exist in Supabase. Please run supabase_step7_step8_rag.sql in your Supabase SQL Editor."
            ) from exc
        raise RAGError(f"Database vector search failed: {exc.message}") from exc

    if not chunks:
        return []

    # Enrich chunks with document filenames
    doc_ids = list({str(c["document_id"]) for c in chunks if c.get("document_id")})
    doc_names: dict[str, str] = {}
    if doc_ids:
        docs_res = admin_client.table("documents").select("id, filename").in_("id", doc_ids).execute()
        for d in docs_res.data or []:
            doc_names[str(d["id"])] = d["filename"]

    for c in chunks:
        c["filename"] = doc_names.get(str(c.get("document_id")), "Document")

    return chunks


def chat_with_mentor(
    project_id: str,
    user_id: str,
    question: str,
    chat_id: Optional[str] = None,
) -> dict[str, Any]:
    """
    Execute end-to-end RAG flow:
    1. Verify project ownership & session.
    2. Search relevant document chunks via vector similarity.
    3. Load chat history.
    4. Call Gemini with strict grounding instructions.
    5. Persist user and assistant messages in Supabase.
    6. Return response with source references.
    """
    admin_client = get_supabase_admin_client()

    # 1. Verify project existence and ownership
    proj = admin_client.table("projects").select("id, title").eq("id", project_id).eq("user_id", user_id).limit(1).execute()
    if not proj.data:
        raise RAGError("Project not found or you do not have permission to access it.")

    project_title = proj.data[0]["title"]

    # 2. Ensure chat session exists
    if not chat_id:
        import uuid
        new_chat_id = str(uuid.uuid4())
        chat_title = question.strip()[:40] + ("..." if len(question.strip()) > 40 else "")
        new_chat = admin_client.table("chats").insert({
            "id": new_chat_id,
            "user_id": user_id,
            "project_id": project_id,
            "title": chat_title or f"Chat about {project_title}",
        }).execute()
        if not new_chat.data:
            raise RAGError("Failed to initialize chat session.")
        chat_id = str(new_chat.data[0].get("id") or new_chat_id)
    else:
        # Validate chat session belongs to user and project
        chat_rec = admin_client.table("chats").select("id").eq("id", chat_id).eq("user_id", user_id).eq("project_id", project_id).limit(1).execute()
        if not chat_rec.data:
            raise RAGError("Chat session not found or does not belong to this project.")

    # 3. Retrieve relevant document chunks
    retrieved_chunks = search_similar_chunks(
        query=question,
        project_id=project_id,
        user_id=user_id,
        match_count=5,
        similarity_threshold=0.0,
    )

    # 4. Load past messages for context
    history_res = admin_client.table("messages").select("role, content").eq("chat_id", chat_id).eq("user_id", user_id).order("created_at", desc=False).limit(10).execute()
    chat_history = history_res.data or []

    # 5. Generate AI answer via Gemini
    answer_text, sources = generate_rag_response(
        query=question,
        retrieved_chunks=retrieved_chunks,
        chat_history=chat_history,
    )

    # 6. Save user question
    admin_client.table("messages").insert({
        "chat_id": chat_id,
        "user_id": user_id,
        "role": "user",
        "content": question.strip(),
    }).execute()

    # 7. Save assistant answer
    ai_msg_res = admin_client.table("messages").insert({
        "chat_id": chat_id,
        "user_id": user_id,
        "role": "assistant",
        "content": answer_text,
    }).execute()

    created_at = ai_msg_res.data[0].get("created_at") if ai_msg_res.data else None
    ai_msg_id = str(ai_msg_res.data[0].get("id")) if ai_msg_res.data else None

    return {
        "id": ai_msg_id,
        "chat_id": chat_id,
        "role": "assistant",
        "content": answer_text,
        "sources": sources,
        "created_at": created_at,
    }


def list_project_chats(project_id: str, user_id: str) -> list[dict[str, Any]]:
    """List all chat sessions belonging to a project."""
    admin_client = get_supabase_admin_client()
    res = (
        admin_client.table("chats")
        .select("id, project_id, title, created_at")
        .eq("project_id", project_id)
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


def get_chat_history(chat_id: str, project_id: str, user_id: str) -> list[dict[str, Any]]:
    """Retrieve full message history for a specific chat."""
    admin_client = get_supabase_admin_client()

    # Verify ownership
    chat_rec = admin_client.table("chats").select("id").eq("id", chat_id).eq("user_id", user_id).eq("project_id", project_id).limit(1).execute()
    if not chat_rec.data:
        raise RAGError("Chat not found.")

    res = (
        admin_client.table("messages")
        .select("id, chat_id, role, content, created_at")
        .eq("chat_id", chat_id)
        .eq("user_id", user_id)
        .order("created_at", desc=False)
        .execute()
    )
    return res.data or []


def delete_chat_session(chat_id: str, project_id: str, user_id: str) -> None:
    """Delete a chat and all its associated messages."""
    admin_client = get_supabase_admin_client()
    # Delete messages first
    admin_client.table("messages").delete().eq("chat_id", chat_id).eq("user_id", user_id).execute()
    # Delete chat
    admin_client.table("chats").delete().eq("id", chat_id).eq("project_id", project_id).eq("user_id", user_id).execute()
