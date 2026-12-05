import asyncio
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import uuid
from datetime import datetime
from typing import List
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, status
from app.models.schemas import DocumentResponse, DocumentUploadResponse
from app.services.document_parser import DocumentParserService
from app.services.chunker import TextChunkerService
from app.services.embeddings import EmbeddingService
from app.services.vector_search import VectorSearchService

router = APIRouter(prefix="/documents", tags=["Documents"])

MAX_FILE_SIZE = 25 * 1024 * 1024  # 25 MB limit
ALLOWED_EXTENSIONS = {"pdf", "docx", "doc", "txt", "md"}

# Bounded threadpool for CPU-bound parsing/chunking and blocking IO inside async upload
_UPLOAD_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="doc-ingest")


def _process_and_store_document(
    project_id: str,
    filename: str,
    content_type: str,
    file_bytes: bytes,
) -> DocumentUploadResponse:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    content_hash = hashlib.sha256(file_bytes).hexdigest()

    # Reuse previously extracted & indexed document when unchanged
    existing = VectorSearchService.find_existing_document_by_hash(project_id, filename, content_hash)
    if existing is not None:
        return DocumentUploadResponse(
            message=f"Document '{filename}' unchanged; reused {existing['chunk_count']} existing indexed chunks.",
            document=DocumentResponse(
                id=existing["id"],
                project_id=existing["project_id"],
                filename=existing["filename"],
                file_type=existing["file_type"],
                storage_path=existing.get("storage_path"),
                status=existing["status"],
                created_at=str(existing["created_at"]),
                chunk_count=existing["chunk_count"],
            ),
        )

    document_id = str(uuid.uuid4())
    now_iso = datetime.utcnow().isoformat()
    client = VectorSearchService.get_supabase_client()

    try:
        # Step 1: Parse Document into pages (O(N) parser)
        parsed_pages = DocumentParserService.parse_document(file_bytes, filename, content_type)
        if not parsed_pages:
            raise ValueError("No extractable text content found in document.")

        # Step 2: Chunk Document pages
        chunks = TextChunkerService.chunk_pages(parsed_pages, filename)
        if not chunks:
            raise ValueError("Failed to create text chunks from document.")

        # Step 3: Generate Embeddings in batches (single/batched HTTP calls instead of N serial calls)
        chunk_texts = [c.content for c in chunks]
        embeddings = EmbeddingService.get_embeddings_batch(chunk_texts)

        # Step 4: Format records
        doc_record = {
            "id": document_id,
            "project_id": project_id,
            "filename": filename,
            "file_type": ext.upper(),
            "storage_path": f"projects/{project_id}/{document_id}_{filename}",
            "status": "ready",
            "created_at": now_iso,
        }

        chunk_records = [
            {
                "id": str(uuid.uuid4()),
                "document_id": document_id,
                "project_id": project_id,
                "content": chunk.content,
                "embedding": embeddings[i],
                "page_number": chunk.page_number,
                "chunk_index": chunk.chunk_index,
                "metadata": chunk.metadata,
                "created_at": now_iso,
            }
            for i, chunk in enumerate(chunks)
        ]

        if client:
            try:
                client.table("documents").insert(doc_record).execute()
                batch_size = 50
                for b in range(0, len(chunk_records), batch_size):
                    client.table("document_chunks").insert(chunk_records[b : b + batch_size]).execute()
                VectorSearchService.bump_project_version(project_id)
            except Exception as e:
                print(f"[Documents API] Supabase insert error ({e}). Saving to memory fallback.")
                VectorSearchService.save_document_memory({**doc_record, "content_hash": content_hash}, chunk_records)
        else:
            VectorSearchService.save_document_memory({**doc_record, "content_hash": content_hash}, chunk_records)

        response_doc = DocumentResponse(
            id=document_id,
            project_id=project_id,
            filename=filename,
            file_type=ext.upper(),
            storage_path=doc_record["storage_path"],
            status="ready",
            created_at=now_iso,
            chunk_count=len(chunks),
        )

        return DocumentUploadResponse(
            message=f"Document '{filename}' processed successfully into {len(chunks)} searchable chunks.",
            document=response_doc,
        )

    except Exception as e:
        print(f"[Documents API] Processing failed: {e}")
        failed_doc = {
            "id": document_id,
            "project_id": project_id,
            "filename": filename,
            "file_type": ext.upper(),
            "storage_path": None,
            "status": "failed",
            "created_at": now_iso,
        }
        VectorSearchService.save_document_memory(failed_doc, [])
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process document: {str(e)}",
        )


@router.post("/upload", response_model=DocumentUploadResponse)
async def upload_document(
    project_id: str = Form(...),
    file: UploadFile = File(...),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename missing")

    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Supported formats: PDF, DOCX, TXT, MD",
        )

    file_bytes = await file.read()
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File size exceeds maximum limit of 25MB")

    # Run synchronous parsing, chunking, embedding, and DB persistence in threadpool
    # so the FastAPI event loop stays responsive for concurrent requests.
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        _UPLOAD_EXECUTOR,
        _process_and_store_document,
        project_id,
        file.filename,
        file.content_type or "",
        file_bytes,
    )


@router.get("", response_model=List[DocumentResponse])
def get_documents(project_id: str):
    client = VectorSearchService.get_supabase_client()
    if client:
        try:
            # Batched 2-query approach instead of N+1 chunk count queries
            res = (
                client.table("documents")
                .select("id, project_id, filename, file_type, storage_path, status, created_at")
                .eq("project_id", project_id)
                .order("created_at", desc=True)
                .execute()
            )
            if res.data:
                chunk_counts: Counter = Counter()
                c_res = (
                    client.table("document_chunks")
                    .select("document_id")
                    .eq("project_id", project_id)
                    .execute()
                )
                if c_res.data:
                    chunk_counts.update(c["document_id"] for c in c_res.data)

                return [
                    DocumentResponse(
                        id=item["id"],
                        project_id=item["project_id"],
                        filename=item["filename"],
                        file_type=item["file_type"],
                        storage_path=item.get("storage_path"),
                        status=item["status"],
                        created_at=str(item["created_at"]),
                        chunk_count=chunk_counts.get(item["id"], 0),
                    )
                    for item in res.data
                ]
        except Exception as e:
            print(f"[Documents API] Supabase list failed ({e}).")

    # Thread-safe single-pass in-memory fallback
    with VectorSearchService._memory_lock:
        chunk_counts = Counter(
            c.get("document_id")
            for c in VectorSearchService.IN_MEMORY_CHUNKS
            if c.get("project_id") == project_id
        )
        return [
            DocumentResponse(
                id=doc["id"],
                project_id=doc["project_id"],
                filename=doc["filename"],
                file_type=doc["file_type"],
                storage_path=doc.get("storage_path"),
                status=doc["status"],
                created_at=str(doc["created_at"]),
                chunk_count=chunk_counts.get(did, 0),
            )
            for did, doc in VectorSearchService.IN_MEMORY_DOCUMENTS.items()
            if doc.get("project_id") == project_id
        ]


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: str):
    client = VectorSearchService.get_supabase_client()
    if client:
        try:
            client.table("documents").delete().eq("id", document_id).execute()
        except Exception as e:
            print(f"[Documents API] Supabase delete failed ({e}).")

    VectorSearchService.delete_document_memory(document_id)
    return None
