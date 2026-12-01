import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'

// Pages
import AIChatbotPage from './pages/AIChatbotPage'
import DashboardPage from './pages/DashboardPage'
import GitHubAnalyzerPage from './pages/GitHubAnalyzerPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import ProfilePage from './pages/ProfilePage'
import ProjectDetailPage from './pages/ProjectDetailPage'
import ProjectsPage from './pages/ProjectsPage'
import RegisterPage from './pages/RegisterPage'
import RequirementAnalyzerPage from './pages/RequirementAnalyzerPage'
import ResearchSummarizerPage from './pages/ResearchSummarizerPage'
import VivaPrepPage from './pages/VivaPrepPage'

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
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
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
