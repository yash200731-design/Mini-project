# ProjectMentor AI

**AI-Powered Project Mentor for Context-Aware Academic Project Assistance**

> Current Status: **Step 4 Complete — Student Authentication System** (React + Supabase Auth + FastAPI JWT Verification + RLS-Protected `profiles`). Project management, document upload, and AI RAG features will be added in upcoming steps.

---

## Tech Stack

- **Frontend:** React.js, Vite, Tailwind CSS, Axios, React Router, `@supabase/supabase-js`
- **Backend:** Python, FastAPI, Uvicorn, Pydantic Settings, `supabase`, `httpx`, `pytest`
- **Database & Auth:** Supabase PostgreSQL, Supabase Authentication, Row Level Security (RLS)
- **Planned AI Layer:** Google Gemini API + LangChain (RAG architecture)

---

## Authentication Architecture

1. **Frontend Registration & Login (`frontend/src/context/AuthContext.jsx`):**
   - Students register at `/register` using `supabase.auth.signUp()` with `full_name` passed in user metadata.
   - An existing Supabase database trigger (`handle_new_user`) automatically inserts the student's row into `public.profiles (id, full_name)`.
   - Students sign in at `/login` using `supabase.auth.signInWithPassword()`.
   - Supabase persists the session and `AuthContext` keeps React state synchronized via `getSession()` and `onAuthStateChange()`.
2. **Protected Frontend Routes (`frontend/src/components/ProtectedRoute.jsx`):**
   - `/dashboard` is wrapped in `<ProtectedRoute>`. Unauthenticated visitors are redirected to `/login`.
3. **Backend JWT Verification (`backend/app/core/security.py` & `backend/app/routers/auth.py`):**
   - Protected FastAPI endpoints (`GET /api/auth/me`, `GET /api/auth/profile`, `POST /api/auth/logout`) require `Authorization: Bearer <access_token>`.
   - `get_current_user` verifies the access token directly against Supabase Auth (`client.auth.get_user(jwt=...)`).
   - `GET /api/auth/profile` creates a per-request Supabase client scoped to the verified user's JWT (`get_authenticated_supabase_client`) so PostgreSQL RLS (`auth.uid() = id`) enforces row ownership.
   - `POST /api/auth/logout` revokes the server-side session (`client.auth.admin.sign_out(access_token, "global")`) before the frontend clears local session storage via `supabase.auth.signOut()`.

---

## Environment Variables

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:
```env
APP_NAME=ProjectMentorAI
DEBUG=True
SUPABASE_URL=your_project_url
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
FRONTEND_URL=http://localhost:5173
```

### Frontend (`frontend/.env`)
```env
VITE_SUPABASE_URL=your_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
VITE_API_BASE_URL=http://127.0.0.1:8000
```

> **Security Rule:** Never place a Supabase secret/service-role key inside `frontend/` or commit `.env` files to Git.

---

## How to Run the Project

### 1. Start the Backend (FastAPI)
```powershell
cd backend
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```
- API Root: `http://127.0.0.1:8000/`
- Health Check: `http://127.0.0.1:8000/api/health`
- Supabase Check: `http://127.0.0.1:8000/api/connection/supabase`
- Swagger UI: `http://127.0.0.1:8000/docs`

### 2. Start the Frontend (React + Vite)
Open a **second terminal**:
```powershell
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`**.

---

## Registration & Login Instructions

1. Visit `http://localhost:5173/register` and fill in **Full Name**, **Email**, **Password** (6+ characters), and **Confirm Password**.
2. Submit the form:
   - If email confirmation is enabled in Supabase Auth, check your email inbox and click the confirmation link before logging in.
   - If email confirmation is disabled, you are signed in and redirected straight to `/dashboard`.
3. Visit `http://localhost:5173/login` to sign in with your email and password.
4. On `/dashboard`, your verified profile from `public.profiles` is fetched from `GET /api/auth/profile` and displayed. Click **Logout** to revoke both server and browser sessions.

---

## How to Test Authentication

### Backend Automated Tests (`pytest`)
```powershell
cd backend
.\venv\Scripts\python.exe -m pytest -v
```

### Frontend Lint & Build
```powershell
cd frontend
npm run lint
npm run build
```

---

## Common Errors and Solutions

- **`401 Unauthorized` on `/api/auth/me` or `/api/auth/profile`:**
  - *Cause:* Missing, expired, or invalid Bearer token in the `Authorization` header.
  - *Solution:* Sign in again at `/login` to obtain a fresh Supabase access token.
- **`Email not confirmed` during login:**
  - *Cause:* Supabase Email Confirmation is enabled and the user has not clicked the verification email link.
  - *Solution:* Confirm the email via the link sent by Supabase, or disable "Confirm email" in Supabase Auth settings for local testing.
- **`CORS` error in browser:**
  - *Cause:* Frontend origin differs from `FRONTEND_URL` in `backend/.env`.
  - *Solution:* Ensure `FRONTEND_URL=http://localhost:5173` matches the browser URL.
- **`Profile record not found` (`404`):**
  - *Cause:* User exists in `auth.users` without a matching row in `public.profiles` (e.g., created before the trigger existed).
  - *Solution:* Register a fresh test user so `handle_new_user()` creates the `public.profiles` row automatically.
