import threading
from collections import OrderedDict
from typing import Dict, Any, List, Tuple
from app.services.embeddings import EmbeddingService
from app.services.vector_search import VectorSearchService
from app.services.llm import LLMService

SYSTEM_PROMPT = """You are ProjectMentor AI, an academic project mentor.
Your task is to answer questions about a student's project using the provided project context.

Rules:
1. Use the retrieved project context for project-specific claims.
2. Do not invent information about the project.
3. If the requested information is not available in the retrieved context, explicitly say that it was not found in the project's knowledge base.
4. You may provide general technical explanations when useful, but clearly distinguish them from information found in the student's documents.
5. When possible, reference the relevant source document and page.
6. Give clear, educational answers suitable for a B.Tech student.
7. Never claim that something exists in the project documentation unless the retrieved context supports it."""


class RAGService:
    _cache_lock = threading.Lock()
    _answer_cache: OrderedDict = OrderedDict()
    _CACHE_MAX_SIZE = 128

    @classmethod
    def answer_question(cls, project_id: str, question: str) -> Dict[str, Any]:
        normalized_q = " ".join(question.strip().lower().split())
        project_version = VectorSearchService.get_project_version(project_id)
        cache_key: Tuple[str, int, str] = (project_id, project_version, normalized_q)

        with cls._cache_lock:
            cached = cls._answer_cache.get(cache_key)
            if cached is not None:
                cls._answer_cache.move_to_end(cache_key)
                return cached

        # Step 1: Generate query embedding (LRU cached)
        query_embedding = EmbeddingService.get_embedding(question)

        # Step 2: Retrieve relevant document chunks (top 5)
        relevant_chunks = VectorSearchService.search_similar_chunks(
            project_id=project_id,
            query_embedding=query_embedding,
            top_k=5,
        )

        # Step 3: Construct context block
        if not relevant_chunks:
            context_str = "No relevant project context found in the uploaded documents."
        else:
            context_blocks = [
                f"--- Document: {chunk.get('filename', 'Document')} (Page {chunk.get('page_number', 1)}) ---\n{chunk.get('content', '')}"
                for chunk in relevant_chunks
            ]
            context_str = "\n\n".join(context_blocks)

        user_prompt = f"Question: {question}\n\nCONTEXT:\n{context_str}"

        # Step 4: Call LLM using pooled HTTP client
        answer = LLMService.generate_completion(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )

        # Step 5: Format source documents output
        sources: List[Dict[str, Any]] = [
            {
                "document_id": chunk.get("document_id", ""),
                "filename": chunk.get("filename", "Document"),
                "page_number": chunk.get("page_number", 1),
                "similarity": chunk.get("similarity", 0.0),
                "content_snippet": chunk.get("content", "")[:150] + "...",
            }
            for chunk in relevant_chunks
        ]

        result = {"answer": answer, "sources": sources}

        with cls._cache_lock:
            cls._answer_cache[cache_key] = result
            cls._answer_cache.move_to_end(cache_key)
            if len(cls._answer_cache) > cls._CACHE_MAX_SIZE:
                cls._answer_cache.popitem(last=False)

        return result
