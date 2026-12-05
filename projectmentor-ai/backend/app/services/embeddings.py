import hashlib
import threading
from collections import OrderedDict
from typing import List, Optional, Tuple
import httpx
from app.config import settings

try:
    from openai import OpenAI
    HAS_OPENAI = True
except ImportError:
    HAS_OPENAI = False
    OpenAI = None

import numpy as np


class EmbeddingService:
    _client_lock = threading.Lock()
    _clients: dict = {}
    _cache_lock = threading.Lock()
    _embedding_cache: OrderedDict = OrderedDict()
    _CACHE_MAX_SIZE = 512

    @classmethod
    def _get_openai_client(cls, api_key: str, base_url: Optional[str] = None):
        if not HAS_OPENAI:
            return None
        cache_key = (api_key, base_url or "default")
        with cls._client_lock:
            client = cls._clients.get(cache_key)
            if client is None:
                http_client = httpx.Client(
                    timeout=httpx.Timeout(20.0, connect=5.0),
                    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
                )
                kwargs = {
                    "api_key": api_key,
                    "http_client": http_client,
                    "max_retries": 1,
                }
                if base_url:
                    kwargs["base_url"] = base_url
                client = OpenAI(**kwargs)
                cls._clients[cache_key] = client
            return client

    @classmethod
    def warmup(cls):
        """Pre-initialize client connections at application startup."""
        api_key = settings.EMBEDDING_API_KEY or settings.LLM_API_KEY
        provider = settings.EMBEDDING_PROVIDER.lower()
        if api_key and provider == "openrouter":
            cls._get_openai_client(api_key, "https://openrouter.ai/api/v1")
        elif api_key and provider == "openai":
            cls._get_openai_client(api_key)

    @classmethod
    def _cache_get(cls, key: Tuple[str, str, str]) -> Optional[List[float]]:
        with cls._cache_lock:
            val = cls._embedding_cache.get(key)
            if val is not None:
                cls._embedding_cache.move_to_end(key)
            return val

    @classmethod
    def _cache_set(cls, key: Tuple[str, str, str], vec: List[float]) -> None:
        with cls._cache_lock:
            cls._embedding_cache[key] = vec
            cls._embedding_cache.move_to_end(key)
            if len(cls._embedding_cache) > cls._CACHE_MAX_SIZE:
                cls._embedding_cache.popitem(last=False)

    @staticmethod
    def _generate_fallback_embedding(text: str, dim: int = 1536) -> List[float]:
        """
        Generates a deterministic 1536-dimensional normalized vector for offline/test environments.
        Uses SHA-256 hashing to map text semantics into vector space.
        """
        seed = int(hashlib.sha256(text.encode("utf-8")).hexdigest(), 16) % (2**32)
        rng = np.random.RandomState(seed)
        vec = rng.randn(dim)
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec = vec / norm
        return vec.tolist()

    @classmethod
    def get_embedding(cls, text: str) -> List[float]:
        api_key = settings.EMBEDDING_API_KEY or settings.LLM_API_KEY
        provider = settings.EMBEDDING_PROVIDER.lower()
        model = settings.EMBEDDING_MODEL or "text-embedding-3-small"
        text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
        cache_key = (provider if api_key else "fallback", model, text_hash)

        cached = cls._cache_get(cache_key)
        if cached is not None:
            return cached

        if api_key and provider in ("openrouter", "openai"):
            try:
                base_url = "https://openrouter.ai/api/v1" if provider == "openrouter" else None
                client = cls._get_openai_client(api_key, base_url)
                if client is not None:
                    response = client.embeddings.create(model=model, input=text)
                    vec = response.data[0].embedding
                    cls._cache_set(cache_key, vec)
                    return vec
            except Exception as e:
                print(f"[EmbeddingService] {provider} embedding failed ({e}), using fallback vector.")

        elif api_key and provider == "gemini":
            try:
                import google.generativeai as genai
                genai.configure(api_key=api_key)
                result = genai.embed_content(model="models/text-embedding-004", content=text)
                vec = result["embedding"]
                if len(vec) < 1536:
                    vec = vec + [0.0] * (1536 - len(vec))
                elif len(vec) > 1536:
                    vec = vec[:1536]
                cls._cache_set(cache_key, vec)
                return vec
            except Exception as e:
                print(f"[EmbeddingService] Gemini embedding failed ({e}), using fallback vector.")

        vec = cls._generate_fallback_embedding(text)
        cls._cache_set(cache_key, vec)
        return vec

    @classmethod
    def get_embeddings_batch(cls, texts: List[str], batch_size: int = 64) -> List[List[float]]:
        if not texts:
            return []

        api_key = settings.EMBEDDING_API_KEY or settings.LLM_API_KEY
        provider = settings.EMBEDDING_PROVIDER.lower()
        model = settings.EMBEDDING_MODEL or "text-embedding-3-small"

        # Check cache first and collect uncached indices
        results: List[Optional[List[float]]] = [None] * len(texts)
        uncached_indices: List[int] = []
        hashes: List[str] = []
        mode_key = provider if api_key else "fallback"

        for i, text in enumerate(texts):
            h = hashlib.sha256(text.encode("utf-8")).hexdigest()
            hashes.append(h)
            cached = cls._cache_get((mode_key, model, h))
            if cached is not None:
                results[i] = cached
            else:
                uncached_indices.append(i)

        if not uncached_indices:
            return results  # type: ignore

        if api_key and provider in ("openrouter", "openai"):
            base_url = "https://openrouter.ai/api/v1" if provider == "openrouter" else None
            client = cls._get_openai_client(api_key, base_url)
            if client is not None:
                for start in range(0, len(uncached_indices), batch_size):
                    batch_idx = uncached_indices[start : start + batch_size]
                    batch_texts = [texts[idx] for idx in batch_idx]
                    try:
                        response = client.embeddings.create(model=model, input=batch_texts)
                        # OpenAI returns items aligned by index
                        sorted_data = sorted(response.data, key=lambda d: d.index)
                        for local_i, item in enumerate(sorted_data):
                            orig_i = batch_idx[local_i]
                            vec = item.embedding
                            results[orig_i] = vec
                            cls._cache_set((mode_key, model, hashes[orig_i]), vec)
                    except Exception as e:
                        print(f"[EmbeddingService] Batch {provider} embedding failed ({e}), falling back.")
                        for orig_i in batch_idx:
                            if results[orig_i] is None:
                                vec = cls._generate_fallback_embedding(texts[orig_i])
                                results[orig_i] = vec
                                cls._cache_set((mode_key, model, hashes[orig_i]), vec)
                return results  # type: ignore

        # Gemini or offline fallback
        for orig_i in uncached_indices:
            if api_key and provider == "gemini":
                results[orig_i] = cls.get_embedding(texts[orig_i])
            else:
                vec = cls._generate_fallback_embedding(texts[orig_i])
                results[orig_i] = vec
                cls._cache_set((mode_key, model, hashes[orig_i]), vec)

        return results  # type: ignore
