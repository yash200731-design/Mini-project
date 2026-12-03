import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'

// Public Pages (loaded eagerly for fast initial render)
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'

// Protected Pages (code-split by route)
const AIChatbotPage = lazy(() => import('./pages/AIChatbotPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const GitHubAnalyzerPage = lazy(() => import('./pages/GitHubAnalyzerPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const ProjectDetailPage = lazy(() => import('./pages/ProjectDetailPage'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'))
const RequirementAnalyzerPage = lazy(() => import('./pages/RequirementAnalyzerPage'))
const ResearchSummarizerPage = lazy(() => import('./pages/ResearchSummarizerPage'))
const VivaPrepPage = lazy(() => import('./pages/VivaPrepPage'))

function PageLoadingFallback() {
  return (
    <div className="min-h-screen bg-[var(--pm-bg)] flex items-center justify-center p-6">
      <div className="pm-card px-8 py-7 flex flex-col items-center gap-3">
        <div className="h-7 w-7 animate-spin rounded-full border-3 border-[var(--pm-accent)] border-t-transparent" />
        <p className="text-sm font-medium text-[var(--pm-text-muted)]">
          Loading workspace...
        </p>
      </div>
    </div>
  )
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Protected Core Pages */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects"
                element={
                  <ProtectedRoute>
                    <ProjectsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId"
                element={
                  <ProtectedRoute>
                    <ProjectDetailPage />
                  </ProtectedRoute>
                }
              />

              {/* Protected AI Modules (Standalone & Project-Scoped) */}
              <Route
                path="/chat"
                element={
                  <ProtectedRoute>
                    <AIChatbotPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/chat"
                element={
                  <ProtectedRoute>
                    <AIChatbotPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/analyzer"
                element={
                  <ProtectedRoute>
                    <RequirementAnalyzerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/analyzer"
                element={
                  <ProtectedRoute>
                    <RequirementAnalyzerPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/summarizer"
                element={
                  <ProtectedRoute>
                    <ResearchSummarizerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/summarizer"
                element={
                  <ProtectedRoute>
                    <ResearchSummarizerPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/viva"
                element={
                  <ProtectedRoute>
                    <VivaPrepPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/viva"
                element={
                  <ProtectedRoute>
                    <VivaPrepPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/github-analyzer"
                element={
                  <ProtectedRoute>
                    <GitHubAnalyzerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/github-analyzer"
                element={
                  <ProtectedRoute>
                    <GitHubAnalyzerPage />
                  </ProtectedRoute>
                }
              />

              {/* Profile & Settings */}
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* Fallback Catch-All */}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
