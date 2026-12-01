# ProjectMentor AI

**AI-Powered Project Mentor for Context-Aware Academic Project Assistance**

[![FastAPI](https://img.shields.io/badge/FastAPI-0.134.0-009688.svg?logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.3.1-61DAFB.svg?logo=react)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8.4.0-646CFF.svg?logo=vite)](https://vitejs.dev)
[![Supabase](https://img.shields.io/badge/Supabase-pgvector-3ECF8E.svg?logo=supabase)](https://supabase.com)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-3.5_Flash_Lite-4285F4.svg?logo=google)](https://ai.google.dev)
[![Tests](https://img.shields.io/badge/pytest-42_passed-success.svg)](https://pytest.org)

---

## 1. Project Overview

**ProjectMentor AI** is a comprehensive academic project mentorship platform engineered specifically for university and college engineering students. Unlike generic chatbots that hallucinate or provide generic responses, ProjectMentor AI ingests students' uploaded project proposals, SRS documents, research papers, and codebases, creating a private vector database for every academic project. 

The system leverages **Retrieval-Augmented Generation (RAG)** via **Google Gemini** and **Supabase `pgvector`** to deliver strictly grounded project guidance, automated Software Requirements Specification (SRS) audits, research paper summarization, and interactive viva voce defense simulations.

---

## 2. System Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend (React 19 + Vite + Tailwind CSS)"]
        UI["Modern Responsive UI\n(Dark/Light Theme)"]
        Nav["Sidebar Navigation\n12 Core Views"]
        AuthContext["Supabase Auth Session\nJWT Bearer Token"]
    end

    subgraph Backend ["Backend (FastAPI + Python 3.14)"]
        Router["FastAPI REST Routers\n/api/auth | /api/projects | /api/documents\n/api/rag | /api/ai"]
        Extractor["Document Text Extractor\nPyMuPDF (PDF) | python-docx (DOCX) | UTF-8 (TXT)"]
        Chunker["Semantic Text Chunker\nParagraphs + Sliding Window Overlap"]
        RAG["RAG Orchestrator & Grounding Engine"]
        AITools["AI Tools Engine\nSRS Analyzer | Paper Summarizer | Viva Prep"]
    end

    subgraph Cloud ["Supabase Cloud Infrastructure"]
        SupaAuth["Supabase Authentication\n(GoTrue JWT)"]
        SupaStorage["Supabase Storage\n(project-documents bucket)"]
        Postgres["PostgreSQL Database\nprofiles | projects | documents | chats | messages"]
        PgVector["pgvector Extension\ndocument_chunks table (768-dim)\nmatch_document_chunks RPC"]
    end

    subgraph AI ["Google Gemini Cloud API"]
        EmbeddingModel["Embedding Model\ngemini-embedding-exp-0825 (768-dim)"]
        ReasoningModel["LLM Reasoning Model\ngemini-3.5-flash-lite"]
    end

    UI -->|HTTPS / Axios| Router
    AuthContext -->|Verify Session| SupaAuth
    Router -->|Bearer JWT Verification| SupaAuth
    Router -->|Upload / Download Docs| SupaStorage
    Extractor -->|Raw Text Stream| Chunker
    Chunker -->|Generate Embeddings| EmbeddingModel
    EmbeddingModel -->|Vector Store| PgVector
    RAG -->|Similarity Search (Cosine <=>)| PgVector
    PgVector -->|Context Chunks| RAG
    RAG -->|Context + Prompt| ReasoningModel
    AITools -->|Structured JSON Prompt| ReasoningModel
    ReasoningModel -->|Grounding + Structured Citations| Router
    Router -->|JSON Responses| UI
```

---

## 3. Technology Stack Breakdown

| Layer | Technologies Used | Key Responsibilities |
|---|---|---|
| **Frontend UI** | React 19, Vite 8, Tailwind CSS 4, React Router 7 | Responsive single-page application with sidebar navigation, Dark/Light mode, interactive modals, tabs, and real-time markdown streaming. |
| **Frontend State & API** | Axios, `@supabase/supabase-js`, Context API | Session persistence, token management, secure multipart file uploads, and graceful Supabase cloud fallback. |
| **Backend API** | Python 3.14, FastAPI, Uvicorn, Pydantic V2 | High-performance asynchronous REST endpoints, JWT verification, and strict schema validation. |
| **Document Processing** | PyMuPDF (`fitz`), `python-docx`, Python stdlib | In-memory extraction of text and page numbers from PDF, DOCX, and TXT files up to 10 MB. |
| **Vector Database** | Supabase PostgreSQL, `pgvector`, HNSW / IVFFlat | 768-dimensional vector storage, cosine distance (`<=>`), and Row-Level Security (RLS) chunk isolation. |
| **AI & LLM Services** | Google Gemini API (`google-genai` SDK) | `gemini-embedding-exp-0825` for document chunk embeddings; `gemini-3.5-flash-lite` for RAG responses, SRS audits, paper digests, and viva generation. |
| **Quality & Verification** | `pytest`, `oxlint`, Vite Production Build | 42 passing backend automated tests; 0 errors frontend linter; production bundle minification. |

---

## 4. Complete Implementation Journey (Steps 1 – 10)

### Steps 1 – 3: Architecture & Health Foundation
- Established modular full-stack repository structure (`frontend/` and `backend/`).
- Implemented FastAPI application entry point, CORS middleware, and `/api/health` diagnostics.

### Step 4: Authentication System
- Supabase Authentication with GoTrue JWTs and automatic profile triggers (`public.profiles`).
- Registration at `/register` with full name metadata, login at `/login`, and secure server-side logout.
- Backend dependency `get_current_user` verifying JWT signatures directly against Supabase Auth.

### Step 5: Project Management
- Complete project CRUD with title, description, and technology stack categorization.
- Multi-project isolation enforcing PostgreSQL Row-Level Security (RLS) (`user_id = auth.uid()`).
- Responsive project cards, search filter, and list/grid layout toggle.

### Step 6: In-Memory Document Ingestion & Extraction
- Secure uploads for PDF, DOCX, and TXT files up to 10 MB to private Supabase Storage (`project-documents`).
- In-memory text extraction using **PyMuPDF** (`fitz`) with page number tracking and **python-docx**.
- Signed download URLs and cascade deletion from database and storage bucket.

### Step 7: Document Chunking & Vector Search (`pgvector`)
- Intelligent chunking combining paragraph boundaries and overlapping sliding windows (500–800 chars, 100-char overlap).
- Embeddings generated via `gemini-embedding-exp-0825` (768 dimensions).
- Custom PostgreSQL RPC function `match_document_chunks` using cosine distance with strict project/user ownership checks.

### Step 8: Context-Aware RAG AI Chatbot
- Academic project mentor with zero-hallucination prompt engineering.
- Verifiable document citations referencing exact filenames, page numbers, and snippet previews.
- Full session management with persistent chat histories and re-index triggers.

### Step 9: Advanced Academic AI Modules
- **9A. Requirement Analyzer (SRS Audit):** Automated extraction of project objectives, functional, non-functional, and technical requirements; gap detection; unclear statement flags; and structured recommendations.
- **9B. Research Paper Summarizer:** Structured analysis of research papers covering title, abstract, problem statement, methodology, key findings, limitations, future scope, and missing elements.
- **9C. Viva Voce Question Simulator:** Simulates university project examination panels with Beginner, Intermediate, and Advanced questions across Architecture, Database, AI/ML, and Technical modules with expandable model answers.
- **9D. GitHub Repository Analyzer:** Accepts any public GitHub repository URL (optionally aligned with a project), scans source files via GitHub REST API, maps overall architecture/tech stack/flow, and generates a searchable **file-by-file breakdown of every file's purpose and key functions**.

### Step 10: Complete Full-Stack Integration
- Unified responsive sidebar navigation across all views:
  1. `LandingPage.jsx` (`/`)
  2. `LoginPage.jsx` (`/login`)
  3. `RegisterPage.jsx` (`/register`)
  4. `DashboardPage.jsx` (`/dashboard`)
  5. `ProjectsPage.jsx` (`/projects`)
  6. `ProjectDetailPage.jsx` (`/projects/:projectId`)
  7. `AIChatbotPage.jsx` (`/chat` & `/projects/:projectId/chat`)
  8. `RequirementAnalyzerPage.jsx` (`/analyzer` & `/projects/:projectId/analyzer`)
  9. `ResearchSummarizerPage.jsx` (`/summarizer` & `/projects/:projectId/summarizer`)
  10. `VivaPrepPage.jsx` (`/viva` & `/projects/:projectId/viva`)
  11. `GitHubAnalyzerPage.jsx` (`/github-analyzer` & `/projects/:projectId/github-analyzer`)
  12. `ProfilePage.jsx` (`/profile`)
  13. Document Management & File Viewer (Integrated within Project Detail)
- System-wide **Dark Mode / Light Mode** toggle powered by `ThemeContext` with localStorage persistence.
- Complete automated verification: **49/49 backend tests passing**, frontend oxlint clean, and Vite production build verified.

---

## 5. Local Setup & Execution Guide

### Prerequisites
- Node.js (v18 or higher)
- Python (v3.11 or higher)
- Free Supabase project with PostgreSQL & Storage
- Google Gemini API Key

### Backend Setup (`backend/`)

1. Open PowerShell and navigate to the backend directory:
   ```powershell
   cd backend
   ```
2. Create and activate a Python virtual environment:
   ```powershell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```
3. Install dependencies:
   ```powershell
   pip install -r requirements.txt
   ```
4. Create `backend/.env` (refer to `backend/.env.example`):
   ```env
   APP_NAME=ProjectMentorAI
   DEBUG=True
   SUPABASE_URL=https://your-supabase-project.supabase.co
   SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
   GEMINI_API_KEY=your-gemini-api-key
   FRONTEND_URL=http://localhost:5173
   ```
5. Run database migrations:
   - Run `supabase_step4_auth.sql` in your Supabase SQL Editor.
   - Run `supabase_step5_step6.sql` in your Supabase SQL Editor.
   - Run `supabase_step7_step8_rag.sql` in your Supabase SQL Editor.
6. Run the FastAPI development server:
   ```powershell
   uvicorn app.main:app --reload --port 8000
   ```
   - Swagger Documentation: `http://127.0.0.1:8000/docs`
   - Health Diagnostic: `http://127.0.0.1:8000/api/health`

### Frontend Setup (`frontend/`)

1. Open a second PowerShell terminal and navigate to `frontend/`:
   ```powershell
   cd frontend
   ```
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Create `frontend/.env` (refer to `frontend/.env.example`):
   ```env
   VITE_SUPABASE_URL=https://your-supabase-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-key
   VITE_API_BASE_URL=http://127.0.0.1:8000
   ```
4. Start the Vite development server:
   ```powershell
   npm run dev
   ```
5. Open your browser at `http://localhost:5173`.

---

## 6. Testing & Quality Verification

### Run Backend Tests (pytest)
```powershell
cd backend
.\venv\Scripts\python -m pytest -v
```
*Expected Result:* `42 passed in ~14s` across authentication, project CRUD, text extraction, RAG chunking, vector embeddings, and Step 9 AI tools.

### Run Frontend Linting & Build
```powershell
cd frontend
npm run lint    # oxlint: 0 errors
npm run build   # Vite: production build in ~1.2s
```

---

## 7. Cloud Deployment Guide

### A. Deploy Backend to Render (Free Tier)
1. Link your GitHub repository (`yash200731-design/Mini-project`) to [Render](https://render.com).
2. Create a new **Web Service**:
   - **Root Directory:** `backend`
   - **Environment:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
3. Add Environment Variables in the Render Dashboard:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `FRONTEND_URL` (Set to your Vercel URL, e.g. `https://projectmentorai.vercel.app`)

### B. Deploy Frontend to Vercel
1. Link your GitHub repository to [Vercel](https://vercel.com).
2. Configure project settings:
   - **Framework Preset:** Vite
   - **Root Directory:** `frontend`
3. Add Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_API_BASE_URL` (Set to your Render backend URL, e.g. `https://projectmentorai-api.onrender.com`)
4. Deploy! Vercel will build and serve your production SPA.

---

## 8. College Viva Voce Defense & Evaluation Guide

When presenting this project to internal faculty guides, external evaluators, or department heads, use the following architectural insights:

### Q1: What makes ProjectMentor AI different from standard ChatGPT or Google Gemini?
> **Answer:** Standard LLMs suffer from domain hallucination because they lack knowledge of a student's specific project report, code implementation, and university requirements. ProjectMentor AI implements **Retrieval-Augmented Generation (RAG)**: when a student asks a question, the system queries a private Supabase `pgvector` store using cosine similarity, retrieves the exact relevant paragraphs from the student's uploaded documents, and injects them as verified ground truth into the prompt. Answers cite exact filenames and page numbers.

### Q2: How is data privacy and isolation maintained between students?
> **Answer:** We enforce defense-in-depth across 3 layers:
> 1. **Supabase Auth:** Students authenticate with encrypted passwords; all backend calls require an authenticated JWT Bearer token.
> 2. **PostgreSQL Row-Level Security (RLS):** Every database table (`projects`, `documents`, `document_chunks`, `chats`, `messages`) has RLS policies enforcing `user_id = auth.uid()`.
> 3. **Isolated Vector Search:** The `match_document_chunks` stored procedure explicitly filters chunks by `p_project_id` and verifies that the calling user owns the project. No student can access another student's documents or embeddings.

### Q3: What embedding model and vector dimension did you use, and why?
> **Answer:** We used Google's `gemini-embedding-exp-0825` model configured to **768 dimensions**. This matches our `document_chunks.embedding vector(768)` PostgreSQL column. 768 dimensions offer an optimal balance between semantic capture quality, memory footprint, and low-latency vector similarity calculations using the cosine distance operator (`<=>`).

### Q4: How are large documents processed without running out of server memory?
> **Answer:** Documents are processed in-memory as byte streams without writing unmanaged temporary files to disk. PDF pages are parsed page-by-page using PyMuPDF (`fitz`), while DOCX files are extracted via XML tree traversal using `python-docx`. The text is then broken down into overlapping chunks of 500–800 characters with a 100-character overlap window. This overlap guarantees that phrases spanning chunk boundaries do not lose semantic context during embedding generation.

### Q5: How does the Requirement Analyzer (Step 9A) work?
> **Answer:** The Requirement Analyzer inspects all extracted text from the project's documentation and sends a structured prompt requesting native JSON output (`response_mime_type="application/json"`). The model evaluates the Software Requirements Specification against standard IEEE 830 standards, dividing requirements into Functional, Non-Functional, and Technical categories, while identifying critical missing gaps (e.g., missing authentication, lack of caching, absent database indexes) and computing a quantifiable SRS Completeness Score.

---

## 9. License & Academic Attribution
Developed as an Academic College Mini Project. Free for educational and non-commercial usage.
