# AGENTS.md – ProjectMentor AI Development Guide

This document provides instructions and conventions for AI coding assistants and contributors working on **ProjectMentor AI**.

---

## 1. Project Overview
**ProjectMentor AI** is a college mini project: an AI-powered project mentor providing context-aware academic project assistance.

### Planned Technology Stack
- **Frontend:** React.js (Vite), Tailwind CSS, Axios, React Router
- **Backend:** Python, FastAPI, Uvicorn
- **Database & Services (Future Phase):** Supabase PostgreSQL, Supabase Authentication, Supabase Storage, Supabase `pgvector`
- **AI & RAG (Future Phase):** Google Gemini API, LangChain, Retrieval-Augmented Generation (RAG)

---

## 2. Folder Structure
```text
projectmentorai/
├── backend/              # FastAPI backend application
│   ├── app/
│   │   ├── __init__.py
│   │   └── main.py       # FastAPI entry point and health endpoint
│   ├── venv/             # Local Python virtual environment (git-ignored)
│   └── requirements.txt  # Python dependencies
├── frontend/             # React + Vite frontend application
│   ├── public/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── .env.example          # Environment variable template (no real secrets)
├── .gitignore            # Git ignore rules
├── AGENTS.md             # Development instructions for agents & developers
└── README.md             # Setup and run instructions
```

---

## 3. Coding & Architecture Rules
1. **Beginner-Friendly & Modular Code:** Keep functions small, clear, and well-commented so each module is easy to understand and maintain.
2. **Never Hardcode Secrets:** Never place API keys, database URLs, or tokens directly in source code. Always load them from environment variables and document new variable names in `.env.example`.
3. **Do Not Fake AI or Data:** Never return mock/hardcoded AI responses pretending to be Gemini or RAG results. Return explicit errors or clear unconfigured states until integrations are built.
4. **Incremental Development:** Build one feature at a time (setup -> database/auth -> file upload/embeddings -> RAG mentor chat) and verify both frontend and backend after each change.
5. **Frontend / Backend Separation:** Keep all UI logic in `frontend/` and all API, database, and AI orchestration logic in `backend/`.
6. **Verify Before Reporting:** Run `npm run build` / `npm run lint` for frontend changes and test FastAPI endpoints (`GET /health`) for backend changes before concluding work.

---

## 4. Local Development Commands

### Backend (`backend/`)
- Activate virtual environment (Windows PowerShell):
  ```powershell
  .\venv\Scripts\Activate.ps1
  ```
- Install dependencies:
  ```powershell
  pip install -r requirements.txt
  ```
- Run FastAPI dev server:
  ```powershell
  uvicorn app.main:app --reload --port 8000
  ```

### Frontend (`frontend/`)
- Install dependencies:
  ```powershell
  npm install
  ```
- Run Vite dev server:
  ```powershell
  npm run dev
  ```
- Production build check:
  ```powershell
  npm run build
  ```
