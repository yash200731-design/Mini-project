from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.routers import ai_features, auth, chat, connection, documents, github_analyzer, health, projects

# Initialize the FastAPI application
app = FastAPI(
    title=settings.app_name,
    description="Backend API for ProjectMentor AI – Context-Aware Academic Project Assistance",
    version="0.1.0",
    debug=settings.debug,
)

# Allow requests from React + Vite frontend and Vercel deployments
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_origin_regex=r"https://.*\.vercel\.app|http://localhost:\d+|http://127\.0\.0\.1:\d+",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Catch unhandled server exceptions without leaking sensitive details."""
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "An unexpected internal server error occurred.",
            "path": request.url.path,
        },
    )


# Register modular routers
app.include_router(health.router)
app.include_router(connection.router)
app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(ai_features.router)
app.include_router(github_analyzer.router)


@app.get("/", tags=["Root"])
def read_root():
    """Root endpoint confirming the API server is running."""
    return {
        "message": "Welcome to ProjectMentor AI API",
        "status": "running",
    }
