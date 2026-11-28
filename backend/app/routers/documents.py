import re
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from postgrest.exceptions import APIError

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.database.supabase_client import (
    get_authenticated_supabase_client,
    get_supabase_admin_client,
)
from app.schemas import (
    DocumentDownloadResponse,
    DocumentResponse,
)
from app.services.text_extractor import TextExtractionError, extract_text

router = APIRouter(tags=["Documents"])

# Maximum upload limit: 10 MB
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

# Allowed file extensions and MIME types
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
}


def _sanitize_filename(name: str) -> str:
    """Sanitize filename to prevent directory traversal or invalid characters."""
    clean = Path(name).name
    # Keep alphanumeric, dot, dash, underscore
    clean = re.sub(r"[^a-zA-Z0-9._-]", "_", clean)
    return clean or "unnamed_document"


@router.post("/api/projects/{project_id}/documents/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    project_id: str,
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Upload a document (.pdf, .docx, .txt) to a project.
    Validates file format, restricts size to <= 10 MB, extracts text,
    stores in private Supabase Storage, and inserts metadata in `documents` table.
    """
    raw_filename = file.filename or "document.txt"
    ext = Path(raw_filename).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Only .pdf, .docx, and .txt files are allowed.",
        )

    # Read file content into memory
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )

    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of 10 MB (received {len(content) / (1024*1024):.2f} MB).",
        )

    client = get_authenticated_supabase_client(current_user.access_token)

    # 1. Verify project exists and belongs to current user
    try:
        proj_res = (
            client.table("projects")
            .select("id")
            .eq("id", project_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not proj_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found or you do not have permission to upload to it.",
            )
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error verifying project: {exc.message}",
        ) from exc

    # 2. Extract text from the document
    try:
        extracted_text = extract_text(raw_filename, content)
    except TextExtractionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Error extracting text from document: {exc}",
        ) from exc

    # 3. Secure file path structured by user ID and project ID
    safe_name = _sanitize_filename(raw_filename)
    unique_prefix = uuid.uuid4().hex[:12]
    storage_path = f"{current_user.id}/{project_id}/{unique_prefix}_{safe_name}"

    # Determine MIME content-type
    content_type = file.content_type
    if not content_type or content_type == "application/octet-stream":
        if ext == ".pdf":
            content_type = "application/pdf"
        elif ext == ".docx":
            content_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        elif ext == ".txt":
            content_type = "text/plain"

    # 4. Upload to private Supabase Storage bucket
    try:
        admin_client = get_supabase_admin_client()
        admin_client.storage.from_(settings.storage_bucket).upload(
            path=storage_path,
            file=content,
            file_options={"content-type": content_type, "upsert": "true"},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to upload document to storage: {exc}",
        ) from exc

    # 5. Insert document metadata into database
    insert_data = {
        "user_id": current_user.id,
        "project_id": project_id,
        "filename": safe_name,
        "storage_path": storage_path,
        "file_type": ext.lstrip(".").upper(),
        "status": "processed" if extracted_text else "uploaded",
    }

    try:
        doc_res = client.table("documents").insert(insert_data).execute()
        if not doc_res.data:
            # Clean up uploaded storage file if db insert fails
            admin_client.storage.from_(settings.storage_bucket).remove([storage_path])
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to record document metadata in database.",
            )
        created = doc_res.data[0]
        doc_id = str(created["id"])

        # 6. Automatic chunking & embedding pipeline (Step 7)
        chunks_count = 0
        try:
            from app.services.rag_service import index_document
            chunks_count = index_document(
                document_id=doc_id,
                project_id=project_id,
                user_id=current_user.id,
                filename=safe_name,
                file_bytes=content,
            )
        except Exception as exc:
            # Do not abort upload if indexing encountered table or API error; status reflects current state
            import logging
            logging.getLogger(__name__).warning("Document indexing deferred/failed: %s", exc)

        return DocumentResponse(
            id=doc_id,
            user_id=str(created["user_id"]),
            project_id=str(created["project_id"]),
            filename=created["filename"],
            storage_path=created["storage_path"],
            file_type=created.get("file_type") or ext.lstrip(".").upper(),
            status="indexed" if chunks_count > 0 else (created.get("status") or "processed"),
            created_at=created.get("created_at"),
            extracted_characters=len(extracted_text),
        )
    except HTTPException:
        raise
    except APIError as exc:
        # Clean up uploaded storage file
        admin_client.storage.from_(settings.storage_bucket).remove([storage_path])
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error saving document: {exc.message}",
        ) from exc
    except Exception as exc:
        admin_client.storage.from_(settings.storage_bucket).remove([storage_path])
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to record document: {exc}",
        ) from exc


@router.get("/api/projects/{project_id}/documents", response_model=list[DocumentResponse])
def list_project_documents(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    List all documents uploaded to a specific project.
    Enforces user isolation via RLS and current_user.id.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        res = (
            client.table("documents")
            .select("id, user_id, project_id, filename, storage_path, file_type, status, created_at")
            .eq("project_id", project_id)
            .eq("user_id", current_user.id)
            .order("created_at", desc=True)
            .execute()
        )
        return [
            DocumentResponse(
                id=str(d["id"]),
                user_id=str(d["user_id"]),
                project_id=str(d["project_id"]),
                filename=d["filename"],
                storage_path=d["storage_path"],
                file_type=d.get("file_type") or "UNKNOWN",
                status=d.get("status") or "uploaded",
                created_at=d.get("created_at"),
            )
            for d in (res.data or [])
        ]
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to list documents: {exc}",
        ) from exc


@router.get("/api/documents/{document_id}/download", response_model=DocumentDownloadResponse)
def get_document_download_url(
    document_id: str,
    expires_in: int = 300,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Generate a secure, time-limited signed URL to download a document.
    Enforces that only the document owner can generate download URLs.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        doc_res = (
            client.table("documents")
            .select("id, filename, storage_path")
            .eq("id", document_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not doc_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found or you do not have permission to download it.",
            )
        doc = doc_res.data[0]
        storage_path = doc["storage_path"]

        admin_client = get_supabase_admin_client()
        signed_res = admin_client.storage.from_(settings.storage_bucket).create_signed_url(
            path=storage_path,
            expires_in=expires_in,
        )

        signed_url = (
            signed_res.get("signedURL")
            or signed_res.get("signedUrl")
            or (signed_res if isinstance(signed_res, str) else None)
        )
        if not signed_url:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not generate signed download URL.",
            )

        return DocumentDownloadResponse(
            id=str(doc["id"]),
            filename=doc["filename"],
            download_url=signed_url,
            expires_in=expires_in,
        )
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate download URL: {exc}",
        ) from exc


@router.delete("/api/documents/{document_id}", status_code=status.HTTP_200_OK)
def delete_document(
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Delete a document from Supabase Storage and remove its row from the database.
    Only the document owner can delete it.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        # 1. Verify existence and ownership
        doc_res = (
            client.table("documents")
            .select("id, storage_path")
            .eq("id", document_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not doc_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found or you do not have permission to delete it.",
            )
        doc = doc_res.data[0]
        storage_path = doc["storage_path"]

        # 2. Delete file from Storage bucket
        try:
            admin_client = get_supabase_admin_client()
            admin_client.storage.from_(settings.storage_bucket).remove([storage_path])
        except Exception:
            # Proceed to delete database row even if already removed from bucket
            pass

        # 3. Delete database row
        client.table("documents").delete().eq("id", document_id).eq(
            "user_id", current_user.id
        ).execute()

        return {"message": "Document deleted successfully."}
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete document: {exc}",
        ) from exc


@router.post("/api/documents/{document_id}/reindex")
def reindex_document(
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Download a previously uploaded document from storage and run the chunking & embedding pipeline.
    """
    client = get_authenticated_supabase_client(current_user.access_token)
    doc_res = (
        client.table("documents")
        .select("id, project_id, filename, storage_path")
        .eq("id", document_id)
        .eq("user_id", current_user.id)
        .limit(1)
        .execute()
    )
    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found or you do not have permission to reindex it.",
        )
    doc = doc_res.data[0]

    admin_client = get_supabase_admin_client()
    try:
        file_bytes = admin_client.storage.from_(settings.storage_bucket).download(doc["storage_path"])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to download document from storage: {exc}",
        ) from exc

    from app.services.rag_service import TableMissingError, index_document

    try:
        count = index_document(
            document_id=doc["id"],
            project_id=doc["project_id"],
            user_id=current_user.id,
            filename=doc["filename"],
            file_bytes=file_bytes,
        )
        return {
            "document_id": doc["id"],
            "filename": doc["filename"],
            "chunks_indexed": count,
            "status": "indexed" if count > 0 else "empty",
            "message": f"Successfully indexed {count} chunks.",
        }
    except TableMissingError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to reindex document: {exc}",
        ) from exc

