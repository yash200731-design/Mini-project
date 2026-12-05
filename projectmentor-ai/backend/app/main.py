from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from app.config import settings
from app.models.schemas import HealthResponse
from app.api import projects, documents, chat, viva, requirements, review
from app.services.embeddings import EmbeddingService
from app.services.llm import LLMService
from app.services.vector_search import VectorSearchService


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize shared connections once at startup instead of per-request
    VectorSearchService.get_supabase_client()
    EmbeddingService.warmup()
    LLMService.warmup()
    yield


app = FastAPI(
    title="ProjectMentor AI API",
    description="Backend RAG service for academic project mentorship, document retrieval, viva generation, requirement analysis, and document review.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Compress larger JSON payloads
app.add_middleware(GZipMiddleware, minimum_size=1000)

# CORS Middleware Configuration (Allows Localhost & Vercel / Render Deployments)
origins = [
    settings.FRONTEND_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if settings.FRONTEND_URL == "http://localhost:3000" else origins + [settings.FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check():
    return HealthResponse(
        status="healthy",
        service="ProjectMentor AI",
    )


# Register API Routers
app.include_router(projects.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(viva.router)
app.include_router(requirements.router)
app.include_router(review.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
