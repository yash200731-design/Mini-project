import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export default function LandingPage() {
  const { session } = useAuth()
  const isAuthenticated = Boolean(session?.access_token)

  const features = [
    {
      title: 'Context-Aware RAG Mentor',
      badge: 'RAG Chat',
      desc: 'Retrieval-Augmented Generation that grounds AI responses strictly in your uploaded project documents, synopses, and notes with verifiable citations.',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 7v2" />
          <path d="M12 11h.01" />
        </svg>
      ),
    },
    {
      title: 'SRS Requirement Analyzer',
      badge: 'SRS Audit',
      desc: 'Automated Software Requirements Specification audit that evaluates functional, non-functional, and technical requirements while flagging missing gaps.',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      ),
    },
    {
      title: 'Research Paper Summarizer',
      badge: 'Literature',
      desc: 'Transforms IEEE, Springer, and arXiv papers into structured summaries covering methodology, key findings, constraints, and future scope.',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      ),
    },
    {
      title: 'Viva Voce Question Simulator',
      badge: 'Defense Prep',
      desc: 'Simulate college project defense panels with tiered beginner, intermediate, and advanced questions tailored to your exact project architecture.',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
    {
      title: 'GitHub Repository Analyzer',
      badge: 'Codebase',
      desc: 'Inspect any public GitHub repository to map execution flow, evaluate alignment with your academic project, and document every source file.',
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      ),
    },
  ]

  const techStack = [
    { name: 'FastAPI', role: 'High-performance Python API backend' },
    { name: 'React + Vite', role: 'Responsive single-page workspace' },
    { name: 'Supabase pgvector', role: 'Vector embeddings & semantic search' },
    { name: 'Google Gemini', role: 'Document-grounded AI reasoning' },
    { name: 'PyMuPDF & python-docx', role: 'In-memory text & PDF extraction' },
    { name: 'Row-Level Security', role: 'Private per-student project isolation' },
  ]

  return (
    <div className="min-h-screen bg-[var(--pm-bg)] text-[var(--pm-text)] flex flex-col">
      {/* Top Navigation */}
      <header className="border-b border-[var(--pm-border)] bg-[var(--pm-bg)]/95 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[var(--pm-primary)] flex items-center justify-center text-[#FAF9F6] font-heading font-bold text-xs sm:text-sm shrink-0">
              PM
            </div>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-heading text-base sm:text-lg font-bold tracking-tight text-[var(--pm-text)] whitespace-nowrap">
                ProjectMentor AI
              </span>
              <span className="hidden md:inline-flex items-center pm-lavender-pill text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap">
                Academic Suite
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="pm-btn-primary inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                Go to Dashboard
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="pm-btn-primary px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="py-16 sm:py-24 lg:py-28">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10">
            <div className="max-w-3xl mx-auto text-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full pm-lavender-pill text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--pm-lavender-ink)]" />
                Context-Aware Academic Guidance
              </div>

              <h1 className="font-heading text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[var(--pm-text)] leading-[1.1]">
                Calm, Grounded AI Mentoring for{' '}
                <span className="underline decoration-[var(--pm-lavender)] decoration-4 underline-offset-8">
                  Academic Projects
                </span>
              </h1>

              <p className="max-w-2xl mx-auto text-base sm:text-lg text-[var(--pm-text-muted)] leading-relaxed">
                ProjectMentor AI ingests your project synopses, audits SRS requirements,
                summarizes IEEE research papers, inspects GitHub repositories, and prepares
                you for university viva voce exams.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link
                  to={isAuthenticated ? '/dashboard' : '/register'}
                  className="w-full sm:w-auto pm-btn-primary inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-semibold"
                >
                  {isAuthenticated ? 'Launch Dashboard' : 'Start Your Project'}
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </Link>
                <Link
                  to={isAuthenticated ? '/projects' : '/login'}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] px-7 py-3.5 text-sm font-semibold text-[var(--pm-text)] hover:bg-[var(--pm-sage-hover)] transition-colors"
                >
                  {isAuthenticated ? 'Browse Projects' : 'Sign In to Workspace'}
                </Link>
              </div>
            </div>

            {/* Editorial Workspace Strip */}
            <div className="mt-14 sm:mt-16 pm-card p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-[var(--pm-border)]">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                    Integrated Workflow
                  </span>
                  <h2 className="font-heading text-lg font-bold text-[var(--pm-text)] mt-0.5">
                    From Synopsis Upload to Viva Defense
                  </h2>
                </div>
                <span className="pm-lavender-pill self-start sm:self-center text-[11px] font-semibold px-3 py-1 rounded-full">
                  Zero-Hallucination Grounding
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-5">
                {[
                  { step: '01', title: 'Upload Materials', desc: 'PDF, DOCX, and TXT files indexed with pgvector.' },
                  { step: '02', title: 'Audit Requirements', desc: 'Check SRS completeness and detect edge-case gaps.' },
                  { step: '03', title: 'Synthesize Papers', desc: 'Extract methodology, findings, and limitations.' },
                  { step: '04', title: 'Defend Your Work', desc: 'Practice tiered viva questions & inspect repos.' },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl bg-[var(--pm-sage)]/55 border border-[var(--pm-sage-border)] p-4 space-y-1.5"
                  >
                    <span className="text-[11px] font-bold text-[var(--pm-primary)]">{item.step}</span>
                    <div className="font-heading text-sm font-bold text-[var(--pm-text)]">{item.title}</div>
                    <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Soft Sage Feature Showcase (20% Surface) */}
        <section className="py-20 bg-[var(--pm-sage)]/70 border-y border-[var(--pm-sage-border)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs uppercase font-semibold tracking-widest text-[var(--pm-primary)]">
                Academic AI Modules
              </span>
              <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] tracking-tight">
                Engineered for Student Project Success
              </h2>
              <p className="text-sm text-[var(--pm-text-muted)] leading-relaxed">
                Every module works directly against your uploaded documents and repositories so feedback stays specific to your build.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {features.map((feat) => (
                <div
                  key={feat.title}
                  className="pm-card p-6 hover:border-[var(--pm-sage-border)] transition-all duration-200 flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] text-[var(--pm-primary)] flex items-center justify-center">
                        {feat.icon}
                      </div>
                      <span className="pm-lavender-pill text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                        {feat.badge}
                      </span>
                    </div>
                    <h3 className="font-heading text-lg font-bold text-[var(--pm-text)]">
                      {feat.title}
                    </h3>
                    <p className="text-sm text-[var(--pm-text-muted)] leading-relaxed">
                      {feat.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Tech Stack Section */}
        <section className="py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2">
                <span className="text-xs uppercase font-semibold tracking-widest text-[var(--pm-text-muted)]">
                  System Architecture
                </span>
                <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] tracking-tight">
                  Built on Reliable Academic Infrastructure
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {techStack.map((tech) => (
                <div
                  key={tech.name}
                  className="pm-card p-5 space-y-1"
                >
                  <div className="font-heading text-base font-bold text-[var(--pm-text)]">{tech.name}</div>
                  <div className="text-xs text-[var(--pm-text-muted)]">{tech.role}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--pm-border)] bg-[var(--pm-sage)]/45 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--pm-text-muted)]">
          <p>ProjectMentor AI — Academic Productivity &amp; Mentoring Workspace.</p>
          <div className="flex items-center gap-6 font-medium">
            <Link to="/login" className="hover:text-[var(--pm-text)] transition-colors">Sign In</Link>
            <Link to="/register" className="hover:text-[var(--pm-text)] transition-colors">Create Account</Link>
            <Link to="/dashboard" className="hover:text-[var(--pm-text)] transition-colors">Dashboard</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
