import threading
from typing import List, Dict, Any, Optional, Tuple
import numpy as np
from app.config import settings

try:
    from supabase import create_client, Client
    HAS_SUPABASE = True
except ImportError:
    HAS_SUPABASE = False
    Client = Any


class VectorSearchService:
    # Thread-safe singleton Supabase client & in-memory stores
    _supabase_lock = threading.Lock()
    _supabase_client: Optional[Any] = None
    _supabase_init_key: Optional[Tuple[str, str]] = None

    _memory_lock = threading.RLock()
    IN_MEMORY_PROJECTS: Dict[str, Dict[str, Any]] = {}
    IN_MEMORY_DOCUMENTS: Dict[str, Dict[str, Any]] = {}
    IN_MEMORY_CHUNKS: List[Dict[str, Any]] = []

    # Per-project normalized matrix cache for fast vectorized similarity search
    _project_matrix_cache: Dict[str, Tuple[np.ndarray, List[Dict[str, Any]]]] = {}
    # Per-project version counter for cache invalidation
    _project_versions: Dict[str, int] = {}

    @classmethod
    def get_supabase_client(cls) -> Optional[Any]:
        url = settings.SUPABASE_URL
        key = settings.SUPABASE_KEY
        if not (HAS_SUPABASE and url and key and "your-supabase" not in url):
            return None

        desired = (url, key)
        if cls._supabase_client is not None and cls._supabase_init_key == desired:
            return cls._supabase_client

        with cls._supabase_lock:
            if cls._supabase_client is not None and cls._supabase_init_key == desired:
                return cls._supabase_client
            try:
                cls._supabase_client = create_client(url, key)
                cls._supabase_init_key = desired
                return cls._supabase_client
            except Exception as e:
                print(f"[VectorSearch] Supabase connection error: {e}")
                return None

    @classmethod
    def bump_project_version(cls, project_id: str) -> int:
        with cls._memory_lock:
            cls._project_matrix_cache.pop(project_id, None)
            ver = cls._project_versions.get(project_id, 0) + 1
            cls._project_versions[project_id] = ver
            return ver

    @classmethod
    def get_project_version(cls, project_id: str) -> int:
        with cls._memory_lock:
            return cls._project_versions.get(project_id, 0)

    @classmethod
    def find_existing_document_by_hash(cls, project_id: str, filename: str, content_hash: str) -> Optional[Dict[str, Any]]:
        """Check in-memory store for an already-ready document with identical content hash."""
        with cls._memory_lock:
            for did, doc in cls.IN_MEMORY_DOCUMENTS.items():
                if (
                    doc.get("project_id") == project_id
                    and doc.get("status") == "ready"
                    and doc.get("content_hash") == content_hash
                    and doc.get("filename") == filename
                ):
                    chunk_cnt = sum(1 for c in cls.IN_MEMORY_CHUNKS if c.get("document_id") == did)
                    return {**doc, "chunk_count": chunk_cnt}
        return None

    @classmethod
    def save_document_memory(cls, doc_record: Dict[str, Any], chunk_records: List[Dict[str, Any]]):
        with cls._memory_lock:
            cls.IN_MEMORY_DOCUMENTS[doc_record["id"]] = doc_record
            cls.IN_MEMORY_CHUNKS.extend(chunk_records)
            cls.bump_project_version(doc_record["project_id"])

    @classmethod
    def delete_document_memory(cls, document_id: str):
        with cls._memory_lock:
            doc = cls.IN_MEMORY_DOCUMENTS.pop(document_id, None)
            cls.IN_MEMORY_CHUNKS = [c for c in cls.IN_MEMORY_CHUNKS if c.get("document_id") != document_id]
            if doc and doc.get("project_id"):
                cls.bump_project_version(doc["project_id"])
            else:
                cls._project_matrix_cache.clear()

    @classmethod
    def delete_project_memory(cls, project_id: str):
        with cls._memory_lock:
            cls.IN_MEMORY_PROJECTS.pop(project_id, None)
            doc_ids = [did for did, d in cls.IN_MEMORY_DOCUMENTS.items() if d.get("project_id") == project_id]
            for did in doc_ids:
                del cls.IN_MEMORY_DOCUMENTS[did]
            cls.IN_MEMORY_CHUNKS = [c for c in cls.IN_MEMORY_CHUNKS if c.get("project_id") != project_id]
            cls.bump_project_version(project_id)

    @classmethod
    def _get_project_matrix(cls, project_id: str, dim: int) -> Optional[Tuple[np.ndarray, List[Dict[str, Any]]]]:
        with cls._memory_lock:
            cached = cls._project_matrix_cache.get(project_id)
            if cached is not None:
                return cached

            project_chunks = [
                c for c in cls.IN_MEMORY_CHUNKS
                if c.get("project_id") == project_id and len(c.get("embedding", [])) == dim
            ]
            if not project_chunks:
                return None

            mat = np.asarray([c["embedding"] for c in project_chunks], dtype=np.float32)
            norms = np.linalg.norm(mat, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            norm_mat = mat / norms

            cls._project_matrix_cache[project_id] = (norm_mat, project_chunks)
            return norm_mat, project_chunks

    @classmethod
    def search_similar_chunks(cls, project_id: str, query_embedding: List[float], top_k: int = 5) -> List[Dict[str, Any]]:
        client = cls.get_supabase_client()
        if client:
            try:
                response = client.rpc(
                    "match_document_chunks",
                    {
                        "query_embedding": query_embedding,
                        "match_project_id": project_id,
                        "match_count": top_k,
                    },
                ).execute()

                if response.data:
                    return [
                        {
                            "id": item.get("id"),
                            "document_id": item.get("document_id"),
                            "content": item.get("content"),
                            "filename": item.get("filename", "Document"),
                            "page_number": item.get("page_number", 1),
                            "similarity": round(float(item.get("similarity", 0.0)), 4),
                            "metadata": item.get("metadata", {}),
                        }
                        for item in response.data
                    ]
            except Exception as e:
                print(f"[VectorSearch] Supabase RPC search failed ({e}), falling back to memory.")

        # Vectorized in-memory cosine similarity search
        q_vec = np.asarray(query_embedding, dtype=np.float32)
        q_norm = float(np.linalg.norm(q_vec))
        if q_norm == 0.0:
            return []
        q_unit = q_vec / q_norm

        with cls._memory_lock:
            entry = cls._get_project_matrix(project_id, len(q_unit))
            if entry is None:
                return []
            norm_mat, project_chunks = entry
            scores = norm_mat @ q_unit
            n = len(scores)
            k = min(top_k, n)
            if k == 0:
                return []

            if n > k:
                top_idx = np.argpartition(scores, -k)[-k:]
                top_idx = top_idx[np.argsort(scores[top_idx])[::-1]]
            else:
                top_idx = np.argsort(scores)[::-1]

            results = []
            for idx in top_idx:
                chunk = project_chunks[int(idx)]
                doc_info = cls.IN_MEMORY_DOCUMENTS.get(chunk.get("document_id"), {})
                sim = float(scores[int(idx)])
                results.append(
                    {
                        "id": chunk.get("id"),
                        "document_id": chunk.get("document_id"),
                        "content": chunk.get("content"),
                        "filename": doc_info.get("filename", chunk.get("metadata", {}).get("filename", "Document")),
                        "page_number": chunk.get("page_number", 1),
                        "similarity": round(max(0.0, sim), 4),
                        "metadata": chunk.get("metadata", {}),
                    }
                )
            return results
