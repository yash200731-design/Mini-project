import threading
from typing import Optional
import httpx
from app.config import settings

try:
    from openai import OpenAI
    HAS_OPENAI = True
except ImportError:
    HAS_OPENAI = False
    OpenAI = None


class LLMService:
    _client_lock = threading.Lock()
    _clients: dict = {}
    _gemini_configured_key: Optional[str] = None

    @classmethod
    def _get_openai_client(cls, api_key: str, base_url: Optional[str] = None, headers: Optional[dict] = None):
        if not HAS_OPENAI:
            return None
        cache_key = (api_key, base_url or "default")
        with cls._client_lock:
            client = cls._clients.get(cache_key)
            if client is None:
                http_client = httpx.Client(
                    timeout=httpx.Timeout(30.0, connect=5.0),
                    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
                )
                kwargs = {
                    "api_key": api_key,
                    "http_client": http_client,
                    "max_retries": 1,
                }
                if base_url:
                    kwargs["base_url"] = base_url
                if headers:
                    kwargs["default_headers"] = headers
                client = OpenAI(**kwargs)
                cls._clients[cache_key] = client
            return client

    @classmethod
    def warmup(cls):
        """Pre-initialize LLM client connections at startup."""
        api_key = settings.LLM_API_KEY
        provider = settings.LLM_PROVIDER.lower()
        if api_key and provider == "openrouter":
            cls._get_openai_client(
                api_key,
                "https://openrouter.ai/api/v1",
                {"HTTP-Referer": "http://localhost:3000", "X-Title": "ProjectMentor AI"},
            )
        elif api_key and provider == "openai":
            cls._get_openai_client(api_key)

    @classmethod
    def generate_completion(cls, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> str:
        api_key = settings.LLM_API_KEY
        provider = settings.LLM_PROVIDER.lower()

        if api_key and provider == "openrouter":
            try:
                client = cls._get_openai_client(
                    api_key,
                    "https://openrouter.ai/api/v1",
                    {"HTTP-Referer": "http://localhost:3000", "X-Title": "ProjectMentor AI"},
                )
                if client is not None:
                    response = client.chat.completions.create(
                        model=settings.LLM_MODEL or "openai/gpt-4o-mini",
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=temperature,
                    )
                    return response.choices[0].message.content.strip()
            except Exception as e:
                print(f"[LLMService] OpenRouter completion failed ({e}). Returning fallback response.")
                return cls._generate_fallback_response(user_prompt)

        elif api_key and provider == "openai":
            try:
                client = cls._get_openai_client(api_key)
                if client is not None:
                    response = client.chat.completions.create(
                        model=settings.LLM_MODEL or "gpt-4o-mini",
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=temperature,
                    )
                    return response.choices[0].message.content.strip()
            except Exception as e:
                print(f"[LLMService] OpenAI completion failed ({e}). Returning fallback response.")
                return cls._generate_fallback_response(user_prompt)

        elif api_key and provider == "gemini":
            try:
                import google.generativeai as genai
                with cls._client_lock:
                    if cls._gemini_configured_key != api_key:
                        genai.configure(api_key=api_key)
                        cls._gemini_configured_key = api_key
                model = genai.GenerativeModel(settings.LLM_MODEL or "gemini-1.5-flash")
                full_prompt = f"System: {system_prompt}\n\nUser: {user_prompt}"
                response = model.generate_content(full_prompt)
                return response.text.strip()
            except Exception as e:
                print(f"[LLMService] Gemini completion failed ({e}). Returning fallback response.")
                return cls._generate_fallback_response(user_prompt)

        return cls._generate_fallback_response(user_prompt)

    @staticmethod
    def _generate_fallback_response(user_prompt: str) -> str:
        """
        Grounded response logic when third-party LLM API calls fail or offline.
        Provides synthesis based on the retrieved project context.
        """
        if "CONTEXT:" in user_prompt:
            parts = user_prompt.split("CONTEXT:")
            context_part = parts[1] if len(parts) > 1 else ""

            if not context_part.strip() or "No relevant project context found" in context_part:
                return "I couldn't find this information in your project's uploaded knowledge base."

            lines = [l.strip() for l in context_part.split("\n") if l.strip() and not l.startswith("--- Document:")]
            extracted_info = "\n".join(lines[:6])

            return (
                f"Based on your uploaded project documentation:\n\n"
                f"{extracted_info}\n\n"
                f"*Note: Synthesized directly from retrieved project chunks.*"
            )

        return "I could not locate specific details matching your question in the project knowledge base."
