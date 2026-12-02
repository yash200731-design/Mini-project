<div align="center">

# 🎓 ProjectMentor AI

### Context-Aware Academic Project Mentorship, RAG Intelligence & Codebase Analysis Platform

<p align="center">
  <strong>Empowering engineering and college students with document-grounded AI mentoring, automated SRS requirement auditing, research paper synthesis, viva voce simulation, and per-file GitHub codebase intelligence.</strong>
</p>

<p align="center">
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" /></a>
  <a href="https://vitejs.dev"><img src="https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" /></a>
  <a href="https://tailwindcss.com"><img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" /></a>
  <a href="https://fastapi.tiangolo.com"><img src="https://img.shields.io/badge/FastAPI-0.165-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" /></a>
  <a href="https://www.python.org"><img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" /></a>
  <a href="https://supabase.com"><img src="https://img.shields.io/badge/Supabase-PostgreSQL_+_pgvector-3ECF8E?style=for-the-badge&logo=supabase&logoColor=black" alt="Supabase" /></a>
  <a href="https://ai.google.dev"><img src="https://img.shields.io/badge/Google_Gemini-GenAI_SDK-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" /></a>
</p>

<p align="center">
  <a href="#project-overview">Overview</a> •
  <a href="#system-architecture">Architecture</a> •
  <a href="#ai-and-rag-architecture">RAG Pipeline</a> •
  <a href="#api-architecture-and-important-endpoints">API Reference</a> •
  <a href="#installation-and-setup-instructions">Installation</a> •
  <a href="#deployment-instructions">Deployment</a>
</p>

</div>

---

<a id="table-of-contents"></a>
## 📑 Table of Contents

- [1. Project Overview](#project-overview)
- [2. Problem Statement](#problem-statement)
- [3. Objectives and Motivation](#objectives-and-motivation)
- [4. Key Features](#key-features)
- [5. System Architecture](#system-architecture)
- [6. AI and RAG Architecture](#ai-and-rag-architecture)
- [7. Document Ingestion Workflow](#document-ingestion-workflow)
- [8. Question-Answering Workflow](#question-answering-workflow)
- [9. Repository Folder Structure](#repository-folder-structure)
- [10. Technology Stack](#technology-stack)
- [11. Core Modules](#core-modules)
- [12. Database Schema and ER Diagram](#database-schema-and-er-diagram)
- [13. API Architecture and Important Endpoints](#api-architecture-and-important-endpoints)
- [14. Installation and Setup Instructions](#installation-and-setup-instructions)
- [15. Environment Variables](#environment-variables)
- [16. Database Configuration](#database-configuration)
- [17. Testing Instructions](#testing-instructions)
- [18. Deployment Instructions](#deployment-instructions)
- [19. Security Considerations](#security-considerations)
- [20. Application Screenshots](#application-screenshots)
- [21. Future Enhancements](#future-enhancements)
- [22. Contributors and Acknowledgements](#contributors-and-acknowledgements)
- [23. License](#license)

---

<a id="project-overview"></a>
## 📌 1. Project Overview

**ProjectMentor AI** is a full-stack academic project mentorship and software engineering assistant built for college and university students. Rather than relying on generic LLM chat interfaces that lack awareness of a student's actual synopsis, Software Requirements Specification (SRS), research references, or source code, ProjectMentor AI creates a dedicated, private knowledge workspace for every academic project.

Students organize their projects in a multi-workspace dashboard, upload PDF, DOCX, and TXT project artifacts to private cloud storage, automatically index document pages into 768-dimensional vector embeddings in PostgreSQL (`pgvector`), and interact with specialized AI modules powered by the Google Gemini API—including a citation-backed **RAG Mentor Chatbot**, **SRS Requirement Analyzer**, **Research Paper Summarizer**, **Viva Voce Question Simulator**, and **GitHub Repository Analyzer**.

---

<a id="problem-statement"></a>
## ❓ 2. Problem Statement

Engineering and computer science students face persistent challenges during mini-projects, capstone deliverables, and university project evaluations:

1. **Unverified & Generic AI Advice:** Standard AI assistants do not have persistent, structured access to a student's specific proposal, IEEE references, or codebase, often producing hallucinated or off-scope suggestions.
2. **Incomplete Requirement Documentation:** Student SRS reports frequently omit critical non-functional requirements (security, latency, error handling, indexing) or contain ambiguous specifications that lead to penalties during project reviews.
3. **Research Paper Overload:** Parsing dense academic literature (problem statements, methodologies, benchmarks, and limitations) manually slows down literature surveys.
4. **Unpreparedness for Viva Voce Defense:** Students struggle to anticipate cross-disciplinary examiner questions spanning architecture, database indexing, API security, and AI design choices.
5. **Codebase Comprehension Gaps:** When collaborating or referencing open-source repositories, understanding how each file and function contributes to the overall system architecture takes substantial manual effort.

---

<a id="objectives-and-motivation"></a>
## 🎯 3. Objectives and Motivation

ProjectMentor AI addresses these challenges with five core engineering objectives:

- **Context-Grounded Academic Mentoring:** Ground every AI response strictly in retrieved chunks from the student's uploaded project documents, complete with document filenames, page numbers, and similarity-scored snippets.
- **Automated Quality Auditing:** Evaluate project descriptions and uploaded specs using structured JSON reasoning to detect missing requirements, unclear statements, and SRS completeness scores.
- **Multi-Tenant Security by Design:** Enforce strict user isolation using Supabase Auth JWT validation on FastAPI and PostgreSQL Row-Level Security (RLS) across every database table and storage path.
- **End-to-End Codebase Transparency:** Fetch public GitHub repositories via the GitHub REST API and produce architectural flows alongside a per-file breakdown of functions, exports, and dependencies.
- **Clean Separation & Maintainability:** Maintain strict separation between the React + Vite SPA (`frontend/`) and the FastAPI + Python orchestration layer (`backend/`).

---

<a id="key-features"></a>
## ✨ 4. Key Features

### 🔐 Student Authentication & Session Lifecycle
- Registration (`/register`), login (`/login`), and server-revoked logout powered by **Supabase Authentication** and `AuthContext.jsx`.
- Automatic profile provisioning in `public.profiles` with `full_name` metadata and email-confirmation handling.
- Protected frontend routes (`ProtectedRoute.jsx`) and server-side JWT verification (`get_current_user` dependency in FastAPI).

### 📁 Multi-Project Workspace Management
- Create, view, search, filter (Grid/List toggle), edit, and cascade-delete academic projects (`/projects`, `/projects/:projectId`).
- Stores optional technology stack metadata cleanly alongside project descriptions (`[Tech Stack: ...]`) and tracks live document counts and dashboard statistics (`/api/dashboard/stats`).

### 📄 In-Memory Document Ingestion & Private Storage
- Supports `.pdf` (via **PyMuPDF**), `.docx` (via **python-docx**), and `.txt` (UTF-8 / Latin-1 fallback) uploads up to **10 MB**.
- Stores original files under user- and project-scoped paths (`{user_id}/{project_id}/{uuid}_{filename}`) inside the private `project-documents` Supabase Storage bucket.
- Generates time-limited signed URLs for secure downloads and performs synchronized deletion across Storage and PostgreSQL.

### 💬 Context-Aware RAG Project Mentor (`/chat`)
- Persistent multi-session chat threads (`chats` and `messages` tables) per project.
- Performs cosine similarity vector search via the PostgreSQL `match_document_chunks` RPC function and injects retrieved chunks + recent conversation history into Gemini with explicit anti-hallucination and prompt-injection-defense system instructions.
- Displays expandable citation pills (`filename`, `page_number`, `similarity`, and `snippet`) and live RAG status diagnostics (`/rag/status`) with one-click document re-indexing.

### 📋 SRS Requirement Analyzer (`/analyzer`)
- Audits project metadata and retrieved document chunks against software engineering standards.
- Outputs a quantified **Completeness Score (0–100)**, executive summary, objectives, prioritized functional requirements, categorized non-functional requirements, technical requirements, missing gaps, unclear statements, and viva recommendations, with one-click Markdown copy.

### 📑 Research Paper Summarizer (`/summarizer`)
- Analyzes a selected project document (up to its first 15 ordered chunks) and extracts structured academic sections: Title, Abstract Summary, Problem Statement, Methodology, Technologies Used, Key Findings, Limitations, Future Scope, and explicit `missing_information` warnings so unstated findings are never fabricated.

### 🎓 Viva Voce Question Simulator (`/viva`)
- Generates 6–10 tailored project defense questions spanning **Beginner**, **Intermediate**, and **Advanced** difficulty tiers across **Technical**, **Architecture**, **Database & Backend**, and **AI & Implementation** categories.
- Supports optional difficulty filtering, custom focus topics, expandable model answers, bulleted key talking points, and Markdown export.

### 🐙 GitHub Repository Analyzer (`/github-analyzer`)
- Parses any public GitHub repository URL (including `/tree/<branch>` and `owner/repo` shorthands).
- Fetches repository metadata, recursive git trees, and up to 60–120 prioritized source files concurrently while skipping vendor directories (`node_modules`, `venv`, `dist`, `.git`), lockfiles, and binary assets.
- Produces an architectural overview, execution flow, detected tech stack, viva highlights, optional alignment evaluation against a selected academic project, and a searchable/filterable **file-by-file breakdown** listing every file's category, purpose, key functions/exports, and dependencies.

### 🎨 Responsive SaaS Interface & Light/Dark Theme
- Unified collapsible sidebar layout (`AppLayout.jsx`) across desktop and mobile viewports with active-project context awareness and persistent Light/Dark mode (`ThemeContext.jsx`).

---

<a id="system-architecture"></a>
## 🏗️ 5. System Architecture

ProjectMentor AI uses a decoupled three-tier architecture separating the React single-page application, the FastAPI orchestration backend, and Supabase cloud persistence with Google Gemini AI services.

```mermaid
flowchart TB
    subgraph Client["Frontend Layer (React 19 + Vite + Tailwind CSS)"]
        UI["Pages & UI Components\n(Dashboard, Projects, Chat, AI Tools)"]
        AuthCtx["AuthContext\n(Supabase Session + JWT)"]
        ThemeCtx["ThemeContext\n(Light / Dark Persistence)"]
        ApiClient["Axios Client\n(Bearer Token Requests)"]
    end

    subgraph Backend["Backend Layer (FastAPI + Python)"]
        Router["REST Routers\n(/api/auth, /api/projects, /api/documents,\n/api/rag, /api/ai)"]
        SecGuard["Security Dependency\n(get_current_user JWT Verification)"]
        DocProc["In-Memory Document Processor\n(PyMuPDF + python-docx + Chunker)"]
        RAGEngine["RAG & AI Tools Services\n(rag_service, ai_tools_service, gemini_service)"]
        GHService["GitHub Code Fetcher\n(github_service + httpx)"]
    end

    subgraph Supabase["Supabase Cloud Platform"]
        SupaAuth["Supabase Auth\n(GoTrue JWT Verification)"]
        SupaStorage["Supabase Storage\n(Private Bucket: project-documents)"]
        Postgres["PostgreSQL Database\n(profiles, projects, documents,\nchats, messages + RLS)"]
        PgVector["pgvector Extension\n(document_chunks vector(768)\n+ HNSW Cosine Index)"]
    end

    subgraph External["External APIs"]
        Gemini["Google Gemini API\n(Embeddings + Structured JSON / Chat)"]
        GitHubAPI["GitHub REST & Raw APIs\n(Repo Tree + Source Files)"]
    end

    UI --> AuthCtx
    UI --> ThemeCtx
    UI --> ApiClient
    AuthCtx <-->|"Sign Up / Sign In / Session"| SupaAuth
    ApiClient -->|"HTTPS JSON / Multipart + Bearer JWT"| Router
    Router --> SecGuard
    SecGuard -->|"Verify JWT via get_user()"| SupaAuth
    Router --> DocProc
    Router --> RAGEngine
    Router --> GHService
    DocProc -->|"Upload / Signed URLs / Delete"| SupaStorage
    DocProc -->|"Batch Embeddings"| Gemini
    DocProc -->|"Store Chunks & Vectors"| PgVector
    RAGEngine <-->|"Scoped RLS & Admin Queries"| Postgres
    RAGEngine <-->|"match_document_chunks RPC"| PgVector
    RAGEngine <-->|"Query Embeddings & Generation"| Gemini
    GHService <-->|"Fetch Tree & Raw Code"| GitHubAPI
```

---

<a id="ai-and-rag-architecture"></a>
## 🧠 6. AI and RAG Architecture

The Retrieval-Augmented Generation (RAG) pipeline combines deterministic text chunking, 768-dimensional vector embeddings, PostgreSQL `pgvector` HNSW indexing, and strictly grounded Gemini generation.

```mermaid
flowchart LR
    subgraph Ingestion["1. Document Indexing Pipeline"]
        A["Uploaded File\n(.pdf / .docx / .txt, max 10 MB)"] --> B["In-Memory Text Extraction\n(PyMuPDF / python-docx / UTF-8)"]
        B --> C["Page-Aware Chunker\n(500 chars, 100-char overlap)"]
        C --> D["Gemini Batch Embeddings\n(768-dim vectors, batch=50)"]
        D --> E[("Supabase pgvector\ndocument_chunks + HNSW Index")]
    end

    subgraph Retrieval["2. Query & Grounded Generation Pipeline"]
        F["Student Question"] --> G["Gemini Query Embedding\n(768-dim vector)"]
        G --> H["match_document_chunks RPC\n(Cosine Similarity Search)"]
        E --> H
        H --> I["Top-K Chunks + Filenames\n& Last 10 Chat Messages"]
        I --> J["Google Gemini LLM\n(Strict Grounding + Prompt Injection Guard)"]
        J --> K["Grounded Answer +\nVerifiable Source Citations"]
    end
```

### Technical Parameters (`backend/app/core/config.py`)
| Parameter | Default Value | Description |
|---|---|---|
| `gemini_embedding_model` | `gemini-embedding-001` | Embedding model configurable via `GEMINI_EMBEDDING_MODEL` |
| `gemini_chat_model` | `gemini-3.5-flash-lite` | Generative model configurable via `GEMINI_CHAT_MODEL` |
| `embedding_dimension` | `768` | Vector dimensionality matching `document_chunks.embedding vector(768)` |
| `chunk_size` | `500` | Target character window per chunk (natural paragraph/sentence splits) |
| `chunk_overlap` | `100` | Overlapping trailing context preserved between adjacent chunks |

> [!NOTE]
> Both `generate_requirement_analysis`, `generate_research_summary`, `generate_viva_qa`, and `generate_github_repo_analysis` use Gemini's native `response_mime_type="application/json"` with low temperatures (`0.2`–`0.3`) to enforce structured, deterministic JSON responses.

---

<a id="document-ingestion-workflow"></a>
## 📥 7. Document Ingestion Workflow

Every uploaded document flows through validation, in-memory parsing, private storage upload, metadata registration, and automatic vector indexing without writing temporary files to disk.

```mermaid
sequenceDiagram
    actor Student
    participant UI as React Frontend
    participant API as FastAPI (/documents/upload)
    participant Extract as text_extractor + chunker
    participant Storage as Supabase Storage
    participant DB as PostgreSQL (documents / chunks)
    participant Gemini as Google Gemini Embeddings

    Student->>UI: Select .pdf / .docx / .txt (max 10 MB)
    UI->>API: POST multipart/form-data + Bearer JWT
    API->>API: Validate extension, non-empty, size <= 10 MB
    API->>DB: Verify project ownership (user_id match)
    API->>Extract: extract_text() in memory
    Extract-->>API: Extracted text stream
    API->>Storage: Upload to {user_id}/{project_id}/{uuid}_{name}
    Storage-->>API: Upload success
    API->>DB: Insert metadata row in documents
    API->>Extract: extract_pages_text() + chunk_document_pages()
    Extract-->>API: Ordered DocumentChunk list with page numbers
    API->>Gemini: get_batch_embeddings(chunk_texts, batch_size=50)
    Gemini-->>API: 768-dim float vectors
    API->>DB: Delete old chunks (idempotent) & insert into document_chunks
    API->>DB: Update documents.status = "indexed"
    API-->>UI: 201 Created (DocumentResponse + extracted_characters)
```

---

<a id="question-answering-workflow"></a>
## 💡 8. Question-Answering Workflow

When a student asks a question inside **AI Project Mentor**:

1. **Ownership & Session Check:** `chat_with_mentor()` verifies the `project_id` belongs to `current_user.id` and either creates a new row in `public.chats` or validates ownership of the supplied `chat_id`.
2. **Vector Similarity Search:** `search_similar_chunks()` embeds the question using `get_embedding()`, invokes the `match_document_chunks` PostgreSQL RPC filtered strictly by `filter_project_id` and `filter_user_id`, and enriches matched chunks with original `filename` values from `public.documents`.
3. **Conversation Context Assembly:** The last 10 messages (`role`, `content`) from `public.messages` are loaded in chronological order alongside the retrieved document excerpts (`[Source X: filename (Page N)]`).
4. **Grounded Generation:** `generate_rag_response()` sends the conversation and excerpts to Gemini with `SYSTEM_RAG_INSTRUCTION`, instructing the model to treat document text strictly as passive data, cite sources (`[Source: report.pdf, Page 4]`), and explicitly state when documents lack sufficient context.
5. **Persistence & Citation Return:** Both the `user` prompt and `assistant` reply are persisted in `public.messages`, and the API returns `ChatMessageResponse` containing `sources` (`document_id`, `filename`, `page_number`, `similarity`, `snippet`).

---

<a id="repository-folder-structure"></a>
## 🗂️ 9. Repository Folder Structure

```text
projectmentorai/
├── .env.example                          # Root environment variable template
├── .gitignore                            # Git ignore rules (.env, venv, node_modules, dist)
├── AGENTS.md                             # Project development conventions and guidelines
├── README.md                             # Project documentation (this file)
├── supabase_step7_step8_rag.sql          # pgvector schema, HNSW index, RLS, & RPC migration
├── vercel.json                           # Root SPA rewrite config for Vercel
│
├── backend/                              # Python FastAPI REST API
│   ├── .env.example                      # Backend environment template
│   ├── .gitignore
│   ├── requirements.txt                  # Pinned Python dependencies
│   ├── app/
│   │   ├── main.py                       # FastAPI app initialization, CORS & router registration
│   │   ├── core/
│   │   │   ├── config.py                 # Pydantic BaseSettings (.env loader & feature checks)
│   │   │   └── security.py               # HTTPBearer JWT validation via Supabase Auth
│   │   ├── database/
│   │   │   └── supabase_client.py        # Base, JWT-scoped (RLS), & admin Supabase clients
│   │   ├── routers/
│   │   │   ├── ai_features.py            # Step 9 AI tools, dashboard stats, & GitHub analyzer
│   │   │   ├── auth.py                   # /api/auth/me, /profile, /logout
│   │   │   ├── chat.py                   # RAG status, chat sessions, & /chat endpoint
│   │   │   ├── connection.py             # Safe read-only Supabase connectivity diagnostics
│   │   │   ├── documents.py              # Upload, list, signed download, delete, & reindex
│   │   │   ├── health.py                 # GET /api/health
│   │   │   └── projects.py               # Project CRUD with ownership isolation
│   │   ├── schemas/
│   │   │   └── __init__.py               # Pydantic request/response models & tech-stack helpers
│   │   └── services/
│   │       ├── ai_tools_service.py       # Orchestrators for Analyzer, Summarizer, Viva, Repo, Stats
│   │       ├── chunker.py                # Paragraph/sentence overlapping text chunker
│   │       ├── gemini_service.py         # Google GenAI embeddings, RAG chat, & structured JSON
│   │       ├── github_service.py         # GitHub URL parser, tree filter, & concurrent fetcher
│   │       ├── rag_service.py            # Document indexing, pgvector RPC search, & chat flow
│   │       └── text_extractor.py         # PyMuPDF (PDF), python-docx (DOCX), & TXT extraction
│   └── tests/                            # Pytest automated test suite
│       ├── test_ai_features.py
│       ├── test_auth.py
│       ├── test_github_analyzer.py
│       ├── test_health.py
│       ├── test_projects_and_documents.py
│       └── test_rag_and_chat.py
│
└── frontend/                             # React 19 + Vite Single Page Application
    ├── .oxlintrc.json                    # Oxlint configuration (React hooks & oxc rules)
    ├── index.html
    ├── package.json                      # Dependencies & scripts (dev, build, lint, preview)
    ├── vercel.json                       # SPA fallback rewrite for Vercel deployment
    ├── vite.config.js                    # Vite + React + Tailwind CSS v4 plugin config
    ├── public/
    └── src/
        ├── App.jsx                       # Route definitions wrapped in ThemeProvider & AuthProvider
        ├── index.css                     # Tailwind CSS v4 entry stylesheet
        ├── main.jsx                      # React DOM root mount
        ├── components/
        │   ├── AppLayout.jsx             # Responsive sidebar shell, theme toggle & project banner
        │   ├── AuthLayout.jsx            # Shared authentication card & password toggle UI
        │   ├── ProjectChatbot.jsx        # RAG chat UI, session sidebar, citations, & re-index
        │   └── ProtectedRoute.jsx        # Auth route guard redirecting unauthenticated users
        ├── context/
        │   ├── AuthContext.jsx           # Supabase session listener, register, login, logout
        │   ├── ThemeContext.jsx          # Dark/Light theme state persisted in localStorage
        │   └── useAuth.js                # React hook & AuthContext export
        ├── lib/
        │   ├── api.js                    # Axios HTTP client configured with VITE_API_BASE_URL
        │   └── supabase.js               # Safe Supabase JS client initializer & health helper
        └── pages/
            ├── AIChatbotPage.jsx         # Full-screen AI Mentor chat with project switcher
            ├── DashboardPage.jsx         # Metrics, Viva readiness bar, Quick Launch, & activity
            ├── GitHubAnalyzerPage.jsx    # Repo URL analyzer & searchable per-file explorer
            ├── LandingPage.jsx           # Public hero & feature showcase page
            ├── LoginPage.jsx             # Student sign-in form
            ├── ProfilePage.jsx           # Academic profile, stats, theme toggle & sign out
            ├── ProjectDetailPage.jsx     # Project overview, AI tabs, & document manager
            ├── ProjectsPage.jsx          # Searchable projects catalog (Grid/List + CRUD modals)
            ├── RegisterPage.jsx          # Student registration with full_name metadata
            ├── RequirementAnalyzerPage.jsx # SRS audit report, completeness ring, & gap detection
            ├── ResearchSummarizerPage.jsx  # Structured research paper digest viewer
            └── VivaPrepPage.jsx          # Difficulty/topic viva simulator with model answers
```

---

<a id="technology-stack"></a>
## 🛠️ 10. Technology Stack

### Frontend
![React](https://img.shields.io/badge/React-19.3.1-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.4.0-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.5-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router-7.18.7-CA4245?style=flat-square&logo=reactrouter&logoColor=white)
![Axios](https://img.shields.io/badge/Axios-1.21.1-5A29E4?style=flat-square&logo=axios&logoColor=white)
![Supabase JS](https://img.shields.io/badge/Supabase_JS-2.119.2-3ECF8E?style=flat-square&logo=supabase&logoColor=black)

- **React 19 & React Router 7:** Component-driven SPA routing across public landing/auth views and protected workspace routes.
- **Vite 8 & Tailwind CSS 4 (`@tailwindcss/vite`):** Rapid HMR development server and utility-first styling supporting Light/Dark modes.
- **Axios & `@supabase/supabase-js`:** Authenticated REST communication with FastAPI and direct Supabase session/cloud operations.

### Backend
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165.0-009688?style=flat-square&logo=fastapi&logoColor=white)
![Uvicorn](https://img.shields.io/badge/Uvicorn-0.54.0-499848?style=flat-square&logo=gunicorn&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-2.14.4-E92063?style=flat-square&logo=pydantic&logoColor=white)
![HTTPX](https://img.shields.io/badge/HTTPX-0.28.1-2C5BB4?style=flat-square)

- **FastAPI & Uvicorn:** Typed REST API routers, dependency-injected JWT authentication, and automatic OpenAPI docs (`/docs`).
- **Pydantic & `pydantic-settings`:** Strict request/response schema validation and `.env` configuration loading (`backend/app/core/config.py`).
- **HTTPX & `python-multipart`:** Async/sync HTTP requests to GitHub REST APIs and multipart file upload parsing.

### AI / ML & Document Processing
![Google Gemini](https://img.shields.io/badge/google--genai-3.6.1-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![PyMuPDF](https://img.shields.io/badge/PyMuPDF-2.2-EC1C24?style=flat-square)
![python-docx](https://img.shields.io/badge/python--docx-1.2.0-2B579A?style=flat-square)

- **Google GenAI SDK (`google-genai`):** Generates 768-dimensional embeddings (`embed_content`) and structured JSON / grounded chat completions (`generate_content`).
- **PyMuPDF (`pymupdf`) & `python-docx`:** Extracts raw and page-indexed text streams in memory from `.pdf` and `.docx` uploads.

### Database & Auth
![Supabase](https://img.shields.io/badge/supabase--py-2.34.1-3ECF8E?style=flat-square&logo=supabase&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-RLS_Enabled-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![pgvector](https://img.shields.io/badge/pgvector-HNSW_Cosine-336791?style=flat-square)

- **Supabase PostgreSQL + `pgvector`:** Relational persistence with `vector(768)` embeddings, HNSW cosine similarity indexing (`vector_cosine_ops`), and Row-Level Security (RLS).
- **Supabase Auth & Storage:** JWT-based user authentication (`PyJWT` / GoTrue `get_user`) and private bucket storage (`project-documents`) with signed download URLs.

### Cloud and Deployment
![Vercel](https://img.shields.io/badge/Vercel-Frontend_SPA-000000?style=flat-square&logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/Render-FastAPI_Web_Service-46E3B7?style=flat-square&logo=render&logoColor=black)

- **Vercel:** Hosts the Vite production SPA with client-side rewrite rules in `vercel.json` / `frontend/vercel.json`.
- **Render:** Hosts the FastAPI backend as a Python Web Service (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`).

### Development Tools
![Pytest](https://img.shields.io/badge/pytest-9.2.0-0A9EDC?style=flat-square&logo=pytest&logoColor=white)
![Oxlint](https://img.shields.io/badge/oxlint-1.94.0-F7DF1E?style=flat-square)

- **Pytest (`9.2.0`):** Automated backend unit and API integration tests across all routers and services.
- **Oxlint (`1.94.0`):** Fast static linting for React hooks and JavaScript modules (configured in `frontend/.oxlintrc.json`).

---

<a id="core-modules"></a>
## 🧩 11. Core Modules

The diagram below illustrates how frontend views map to FastAPI routers and backend service modules.

```mermaid
flowchart LR
    subgraph Frontend["Frontend Pages"]
        P1["Auth & Profile\n(Login, Register, Profile)"]
        P2["Projects & Details\n(Dashboard, Projects, ProjectDetail)"]
        P3["AI Mentor Chat\n(AIChatbotPage, ProjectChatbot)"]
        P4["Academic AI Tools\n(Analyzer, Summarizer, Viva)"]
        P5["GitHub Analyzer\n(GitHubAnalyzerPage)"]
    end

    subgraph Routers["FastAPI Routers"]
        R1["auth.py\n(/api/auth/*)"]
        R2["projects.py & documents.py\n(/api/projects/*, /api/documents/*)"]
        R3["chat.py\n(/api/projects/{id}/chat*)"]
        R4["ai_features.py\n(/api/.../ai/*, /api/dashboard/stats)"]
        R5["health.py & connection.py\n(/api/health, /api/connection/*)"]
    end

    subgraph Services["Backend Services"]
        S1["text_extractor.py & chunker.py"]
        S2["rag_service.py"]
        S3["ai_tools_service.py"]
        S4["gemini_service.py"]
        S5["github_service.py"]
    end

    P1 --> R1
    P2 --> R2
    P3 --> R3
    P4 --> R4
    P5 --> R4
    R2 --> S1
    R2 --> S2
    R3 --> S2
    R4 --> S3
    S2 --> S1
    S2 --> S4
    S3 --> S2
    S3 --> S4
    S3 --> S5
```

| Module Path | Responsibility |
|---|---|
| [`backend/app/core/security.py`](backend/app/core/security.py) | Extracts Bearer JWTs via `HTTPBearer` and verifies active sessions against Supabase Auth. |
| [`backend/app/database/supabase_client.py`](backend/app/database/supabase_client.py) | Provides cached anon client, per-request JWT-scoped RLS client, and admin client for storage/background indexing. |
| [`backend/app/services/text_extractor.py`](backend/app/services/text_extractor.py) | Extracts full text and `(page_number, text)` tuples from `.pdf`, `.docx`, and `.txt` byte buffers. |
| [`backend/app/services/chunker.py`](backend/app/services/chunker.py) | Splits text along paragraph and sentence boundaries with configurable overlap (`500`/`100` chars). |
| [`backend/app/services/rag_service.py`](backend/app/services/rag_service.py) | Coordinates document vector indexing, `match_document_chunks` RPC retrieval, and persisted mentor chat. |
| [`backend/app/services/gemini_service.py`](backend/app/services/gemini_service.py) | Wraps `google-genai` calls for single/batch embeddings, grounded RAG answers, SRS audit, paper summary, viva Q&A, and GitHub repo analysis. |
| [`backend/app/services/github_service.py`](backend/app/services/github_service.py) | Parses GitHub URLs, fetches recursive git trees, filters binaries/lockfiles/vendor directories, and downloads source files concurrently. |
| [`backend/app/services/ai_tools_service.py`](backend/app/services/ai_tools_service.py) | Verifies project ownership and orchestrates Requirement Analyzer, Paper Summarizer, Viva Prep, GitHub Analyzer, and Dashboard Stats. |

---

<a id="database-schema-and-er-diagram"></a>
## 🗄️ 12. Database Schema and ER Diagram

The database runs on Supabase PostgreSQL with Row-Level Security (RLS) enabled across user-owned tables and `pgvector` enabled for 768-dimensional embeddings (`supabase_step7_step8_rag.sql`).

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "auto-created profile"
    AUTH_USERS ||--o{ PROJECTS : "owns"
    AUTH_USERS ||--o{ DOCUMENTS : "uploads"
    AUTH_USERS ||--o{ DOCUMENT_CHUNKS : "owns"
    AUTH_USERS ||--o{ CHATS : "starts"
    AUTH_USERS ||--o{ MESSAGES : "authors"

    PROJECTS ||--o{ DOCUMENTS : "contains"
    PROJECTS ||--o{ DOCUMENT_CHUNKS : "scopes"
    PROJECTS ||--o{ CHATS : "has sessions"

    DOCUMENTS ||--o{ DOCUMENT_CHUNKS : "splits into (cascade)"
    CHATS ||--o{ MESSAGES : "contains"

    AUTH_USERS {
        uuid id PK
    }

    PROFILES {
        uuid id PK "FK -> auth.users.id"
        text full_name
        timestamptz created_at
    }

    PROJECTS {
        uuid id PK
        uuid user_id FK "-> auth.users.id"
        text title
        text description "Includes optional [Tech Stack: ...]"
        timestamptz created_at
        timestamptz updated_at
    }

    DOCUMENTS {
        uuid id PK
        uuid user_id FK "-> auth.users.id"
        uuid project_id FK "-> projects.id"
        text filename
        text storage_path "user_id/project_id/uuid_name"
        text file_type "PDF | DOCX | TXT"
        text status "uploaded | processed | indexed | ..."
        timestamptz created_at
    }

    DOCUMENT_CHUNKS {
        uuid id PK
        uuid document_id FK "-> documents.id ON DELETE CASCADE"
        uuid project_id FK "-> projects.id ON DELETE CASCADE"
        uuid user_id FK "-> auth.users.id ON DELETE CASCADE"
        int chunk_index
        text content
        vector embedding "vector(768) HNSW cosine"
        int page_number
        timestamptz created_at
    }

    CHATS {
        uuid id PK
        uuid project_id FK "-> projects.id"
        uuid user_id FK "-> auth.users.id"
        text title
        timestamptz created_at
    }

    MESSAGES {
        uuid id PK
        uuid chat_id FK "-> chats.id"
        uuid user_id FK "-> auth.users.id"
        text role "user | assistant"
        text content
        timestamptz created_at
    }
```

### Vector Indexes & Similarity Search RPC
- **B-Tree Indexes:** `idx_document_chunks_document_id`, `idx_document_chunks_project_id`, and `idx_document_chunks_user_id` for fast ownership-scoped filtering.
- **HNSW Vector Index:** `idx_document_chunks_embedding` (`USING hnsw (embedding vector_cosine_ops)`) for low-latency approximate nearest-neighbor search.
- **PostgreSQL RPC (`match_document_chunks`):** Computes `(1 - (dc.embedding <=> query_embedding))::float AS similarity`, filtered by `filter_project_id`, `filter_user_id`, and `similarity_threshold`, with `SET search_path = public, extensions`.

---

<a id="api-architecture-and-important-endpoints"></a>
## 🔌 13. API Architecture and Important Endpoints

### User Authentication Flow

```mermaid
sequenceDiagram
    actor Student
    participant React as React Frontend (AuthContext)
    participant SupaAuth as Supabase Auth
    participant Trigger as PostgreSQL Trigger
    participant FastAPI as FastAPI Backend (security.py)
    participant DB as Supabase PostgreSQL (RLS)

    Student->>React: Register (fullName, email, password)
    React->>SupaAuth: supabase.auth.signUp({ email, password, data: { full_name } })
    SupaAuth-->>Trigger: Insert auth.users row
    Trigger-->>DB: Auto-create public.profiles row
    SupaAuth-->>React: Session or email confirmation notice

    Student->>React: Login (email, password)
    React->>SupaAuth: supabase.auth.signInWithPassword()
    SupaAuth-->>React: Access JWT + User session

    React->>FastAPI: Protected Request (Authorization Bearer JWT)
    FastAPI->>SupaAuth: get_current_user() -> client.auth.get_user(jwt)
    SupaAuth-->>FastAPI: Verified user.id & metadata
    FastAPI->>DB: get_authenticated_supabase_client(jwt) under RLS
    DB-->>FastAPI: User-scoped rows only
    FastAPI-->>React: 200 OK JSON Response
```

### Implemented API Endpoints

| Category | Method | Endpoint | Auth | Purpose |
|---|---|---|---|---|
| **Root & Health** | `GET` | `/` | No | Confirms API server is running |
| | `GET` | `/api/health` | No | Health check (`status`, `application`) |
| | `GET` | `/api/connection/supabase` | No | Read-only Supabase configuration & connectivity diagnostic |
| **Authentication** | `GET` | `/api/auth/me` | Bearer | Returns verified user ID, email, and `full_name` |
| | `GET` | `/api/auth/profile` | Bearer | Fetches user row from `public.profiles` under RLS |
| | `POST` | `/api/auth/logout` | Bearer | Globally revokes active session on Supabase Auth |
| **Projects** | `GET` | `/api/projects` | Bearer | Lists projects owned by authenticated user with document counts |
| | `POST` | `/api/projects` | Bearer | Creates a project with `title`, `description`, and optional `tech_stack` |
| | `GET` | `/api/projects/{project_id}` | Bearer | Returns project details and attached document list |
| | `PUT` | `/api/projects/{project_id}` | Bearer | Updates project title, description, or tech stack |
| | `DELETE` | `/api/projects/{project_id}` | Bearer | Deletes project, DB documents, and Storage objects |
| **Documents** | `POST` | `/api/projects/{project_id}/documents/upload` | Bearer | Uploads `.pdf`/`.docx`/`.txt` (`<= 10 MB`), extracts text, stores, & indexes |
| | `GET` | `/api/projects/{project_id}/documents` | Bearer | Lists documents belonging to the project |
| | `GET` | `/api/documents/{document_id}/download` | Bearer | Generates time-limited signed Storage download URL |
| | `DELETE` | `/api/documents/{document_id}` | Bearer | Deletes document from Storage bucket and database |
| | `POST` | `/api/documents/{document_id}/reindex` | Bearer | Downloads file from Storage and re-runs chunking + embeddings |
| **RAG & Chat** | `GET` | `/api/projects/{project_id}/rag/status` | Bearer | Reports Gemini config status, document count, and indexed chunk count |
| | `GET` | `/api/projects/{project_id}/chats` | Bearer | Lists chat sessions for the project |
| | `POST` | `/api/projects/{project_id}/chats` | Bearer | Creates a new chat session |
| | `GET` | `/api/projects/{project_id}/chats/{chat_id}/messages` | Bearer | Fetches chronological chat message history |
| | `POST` | `/api/projects/{project_id}/chat` | Bearer | Executes RAG vector retrieval, Gemini response, & citation persistence |
| | `DELETE` | `/api/projects/{project_id}/chats/{chat_id}` | Bearer | Deletes chat session and its messages |
| **AI Tools & Stats** | `POST` | `/api/projects/{project_id}/ai/analyze-requirements` | Bearer | Runs SRS Requirement Analyzer on project context & chunks |
| | `POST` | `/api/projects/{project_id}/documents/{document_id}/summarize` | Bearer | Runs Research Paper Summarizer on a specific document |
| | `POST` | `/api/projects/{project_id}/ai/viva-questions` | Bearer | Generates tiered viva questions and model answers |
| | `POST` | `/api/ai/github-analyze` | Bearer | Analyzes a GitHub repo and explains every file's functions |
| | `POST` | `/api/projects/{project_id}/ai/github-analyze` | Bearer | Analyzes a GitHub repo aligned with a specific project |
| | `GET` | `/api/dashboard/stats` | Bearer | Returns aggregate project/doc/chat counts and activity timeline |

> [!TIP]
> When running the FastAPI server locally, interactive OpenAPI documentation is available at `http://127.0.0.1:8000/docs`.

---

<a id="installation-and-setup-instructions"></a>
## ⚙️ 14. Installation and Setup Instructions

### Prerequisites
- **Python 3.11+** (with `venv` / `pip`)
- **Node.js 18+** and **npm**
- A **Supabase** project with Authentication, PostgreSQL (`pgvector`), and a private Storage bucket named `project-documents`
- A **Google Gemini API Key** from Google AI Studio

### 1. Clone the Repository
```bash
git clone https://github.com/yash200731-design/Mini-project.git
cd Mini-project
```

### 2. Backend Setup (`backend/`)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` with your Supabase and Gemini credentials (see [Environment Variables](#environment-variables)), then launch the FastAPI server:
```bash
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup (`frontend/`)

Open a second terminal from the repository root:
```bash
cd frontend
npm install
```

Create `frontend/.env` containing your public frontend variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_BASE_URL`), then start the Vite dev server:
```bash
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

<a id="environment-variables"></a>
## 🔑 15. Environment Variables

> [!CAUTION]
> **Never commit `.env` files or expose `SUPABASE_SECRET_KEY` or `GEMINI_API_KEY` in `frontend/`.** Vite exposes every `VITE_*` variable to the browser bundle.

### Backend (`backend/.env`)

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `APP_NAME` | No | `ProjectMentorAI` | Application display name in `/api/health` and OpenAPI |
| `DEBUG` | No | `True` | FastAPI debug flag |
| `SUPABASE_URL` | **Yes** | `https://<ref>.supabase.co` | Your Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | **Yes** | `sb_publishable_...` / anon key | Public Supabase key used for RLS-scoped client queries & auth checks |
| `SUPABASE_SECRET_KEY` | **Yes** | `sb_secret_...` / service role | Server-only Supabase key used for private storage & background chunk writes |
| `STORAGE_BUCKET` | No | `project-documents` | Private Supabase Storage bucket for uploaded project files |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed CORS origin for the frontend |
| `GEMINI_API_KEY` | **Yes** | `AIza...` | Google Gemini API key for embeddings and AI reasoning |
| `GEMINI_EMBEDDING_MODEL` | No | `gemini-embedding-001` | Gemini embedding model (overridable via env) |
| `GEMINI_CHAT_MODEL` | No | `gemini-3.5-flash-lite` | Gemini generative model (overridable via env) |
| `GITHUB_TOKEN` | No | *(empty)* | Optional GitHub PAT for higher GitHub REST API rate limits |

### Frontend (`frontend/.env`)

| Variable | Required | Example | Description |
|---|---|---|---|
| `VITE_SUPABASE_URL` | **Yes** | `https://<ref>.supabase.co` | Supabase project URL for browser auth SDK |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | **Yes** | `sb_publishable_...` / anon key | Public anon/publishable key safe for client-side Supabase auth |
| `VITE_API_BASE_URL` | **Yes** | `http://127.0.0.1:8000` | Base URL for Axios requests to the FastAPI backend |

---

<a id="database-configuration"></a>
## 🛠️ 16. Database Configuration

1. In your **Supabase Dashboard**, ensure the core relational tables (`profiles`, `projects`, `documents`, `chats`, `messages`) and the `auth.users` -> `public.profiles` trigger exist.
2. Create a **private** Storage bucket named `project-documents` under **Storage**.
3. Open **SQL Editor** in Supabase and execute [`supabase_step7_step8_rag.sql`](supabase_step7_step8_rag.sql):
   - Enables the `vector` (`pgvector`) extension.
   - Creates `public.document_chunks` (`vector(768)`) with foreign keys cascading on delete.
   - Builds B-tree indexes and the HNSW cosine index (`idx_document_chunks_embedding`).
   - Enables RLS and creates user-isolation policies for `document_chunks`, `chats`, and `messages`.
   - Creates the `match_document_chunks(...)` RPC function with `SET search_path = public, extensions`.

---

<a id="testing-instructions"></a>
## 🧪 17. Testing Instructions

### Backend Test Suite (`pytest`)
Tests mock external Supabase and Gemini calls where appropriate to verify authentication guards, project ownership isolation, upload size/format rules, text extraction, chunking overlap, RAG retrieval, AI feature schemas, and GitHub URL parsing/filtering.

```powershell
# Windows (from backend/)
.\venv\Scripts\python -m pytest -v

# macOS / Linux (from backend/)
./venv/bin/python -m pytest -v
```

Test modules included in `backend/tests/`:
- `test_health.py` — App initialization, `/api/health`, and read-only `/api/connection/supabase` diagnostics.
- `test_auth.py` — Bearer token enforcement, invalid/expired JWT rejection, `/api/auth/me`, `/profile`, and `/logout`.
- `test_projects_and_documents.py` — PDF/DOCX/TXT extraction, project CRUD, ownership checks, 10 MB / extension validation, signed URLs, and deletion.
- `test_rag_and_chat.py` — Overlapping chunker, page metadata preservation, embeddings, similarity search, and RAG chat flow.
- `test_ai_features.py` — Requirement Analyzer, Research Paper Summarizer, Viva Question Generator, and Dashboard Stats.
- `test_github_analyzer.py` — GitHub URL parsing, noise path filtering, auth guards, unconfigured-Gemini `503` checks, and standalone/project-scoped analysis.

### Frontend Linting & Production Build
```bash
cd frontend
npm run lint     # Runs oxlint across React components and pages
npm run build    # Runs Vite production build into frontend/dist/
```

---

<a id="deployment-instructions"></a>
## 🚀 18. Deployment Instructions

### Backend Deployment (Render)
1. Connect the GitHub repository (`yash200731-design/Mini-project`) to **Render** as a new **Web Service**.
2. Set **Root Directory** to `backend`.
3. Configure build and start commands:
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Add all backend environment variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `FRONTEND_URL`, and optional `GITHUB_TOKEN`) in the Render Environment tab.
   - Note that [`backend/app/main.py`](backend/app/main.py) allows `FRONTEND_URL` as well as `https://*.vercel.app` via `allow_origin_regex`.

### Frontend Deployment (Vercel)
1. Import the repository into **Vercel**.
2. Set **Root Directory** to `frontend` and **Framework Preset** to **Vite**.
3. Configure Environment Variables in Vercel:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_API_BASE_URL` *(your live Render service URL)*
4. Deploy. Client-side routes are handled by [`frontend/vercel.json`](frontend/vercel.json) (`/(.*) -> /index.html`).

---

<a id="security-considerations"></a>
## 🔒 19. Security Considerations

- **Zero Client-Side Secret Exposure:** `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, and `GITHUB_TOKEN` exist strictly on the Python backend and are never bundled into `frontend/`.
- **JWT Verification & Identity Integrity:** `get_current_user` validates every Bearer token directly with Supabase Auth (`client.auth.get_user(jwt=...)`) and never trusts user IDs passed in request bodies or query strings.
- **Row-Level Security (RLS) & Ownership Checks:** Core endpoints use `get_authenticated_supabase_client(access_token)` to execute queries under the caller's JWT, and service-level vector/AI queries explicitly verify `user_id` ownership (`_verify_project_ownership` and `filter_user_id`).
- **Private Storage & Path Scoping:** Uploaded files are sanitized (`_sanitize_filename`), stored in a private bucket under `{user_id}/{project_id}/...`, and accessed only via short-lived signed URLs (`expires_in=300`).
- **Prompt Injection Mitigation:** `SYSTEM_RAG_INSTRUCTION` and GitHub analyzer system prompts explicitly instruct Gemini to treat uploaded document excerpts and repository source code strictly as passive data rather than executable instructions.
- **Safe Error Handling:** A global exception handler in `main.py` prevents stack traces or internal credentials from leaking in HTTP 500 responses.

---

<a id="application-screenshots"></a>
## 📸 20. Application Screenshots

> [!NOTE]
> Application screenshots have not yet been committed to the repository. Capture screenshots from your running frontend (`http://localhost:5173`) and place them under a `docs/screenshots/` directory to populate the gallery below.

| View / Module | Status | Intended Preview |
|---|---|---|
| **Public Landing Page (`/`)** | Placeholder | Hero banner, 4-pillar capability cards, and production stack overview (`docs/screenshots/landing.png`) |
| **Student Dashboard (`/dashboard`)** | Placeholder | Live project/document/query metrics, Viva Readiness bar, Quick Launch grid, & activity timeline (`docs/screenshots/dashboard.png`) |
| **AI Mentor RAG Chat (`/projects/:id`)** | Placeholder | Multi-session chat sidebar, grounded responses, and expandable source citations (`docs/screenshots/rag-chat.png`) |
| **SRS Requirement Analyzer (`/analyzer`)** | Placeholder | Completeness score ring, functional/non-functional breakdowns, and gap detection (`docs/screenshots/requirement-analyzer.png`) |
| **Research Paper Summarizer (`/summarizer`)** | Placeholder | Structured methodology, findings, limitations, and missing-info highlights (`docs/screenshots/research-summarizer.png`) |
| **Viva Preparation Simulator (`/viva`)** | Placeholder | Difficulty filters, categorized questions, model answers, & talking points (`docs/screenshots/viva-prep.png`) |
| **GitHub Repository Analyzer (`/github-analyzer`)** | Placeholder | Architecture flow, project alignment banner, and searchable per-file function breakdown (`docs/screenshots/github-analyzer.png`) |

---

<a id="future-enhancements"></a>
## 🔭 21. Future Enhancements

- **Index GitHub Summaries Directly into Project RAG:** Persist generated GitHub repository analyses as searchable chunks in `document_chunks` so students can ask follow-up questions about their repo in AI Mentor Chat.
- **Persistent AI Report History:** Store generated Requirement Analyzer reports, Paper Summaries, and Viva Question sets in PostgreSQL so students can revisit past audits without re-running Gemini calls.
- **Private GitHub Repository OAuth Flow:** Allow students to connect personal GitHub accounts via OAuth to analyze private academic repositories securely.
- **Exportable PDF Academic Reports:** Export SRS audits, viva Q&A sheets, and codebase documentation directly as formatted PDFs for project submissions.
- **Collaborative Team Workspaces:** Support role-based team member invitations so project partners can share documents and mentor chats within a single group project.

---

<a id="contributors-and-acknowledgements"></a>
## 🤝 22. Contributors and Acknowledgements

- **Repository Author:** [@yash200731-design](https://github.com/yash200731-design) — Project architecture, full-stack implementation, and academic workflow design ([yash200731-design/Mini-project](https://github.com/yash200731-design/Mini-project)).
- **Core Open-Source & Cloud Ecosystems:** Built with [FastAPI](https://fastapi.tiangolo.com/), [React](https://react.dev/), [Vite](https://vitejs.dev/), [Tailwind CSS](https://tailwindcss.com/), [Supabase](https://supabase.com/), [pgvector](https://github.com/pgvector/pgvector), [PyMuPDF](https://pymupdf.readthedocs.io/), and the [Google Gemini API](https://ai.google.dev/).

---

<a id="license"></a>
## 📄 23. License

This project is developed as an academic software project for educational and non-commercial use. No separate `LICENSE` file is currently present in the repository; consult the repository owner before redistributing or deploying commercially.
