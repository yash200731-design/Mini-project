import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export default function LandingPage() {
  const { session } = useAuth()
  const isAuthenticated = Boolean(session?.access_token)

  const features = [
    {
      title: 'Context-Aware RAG Mentor',
      badge: 'Step 7 & 8',
      desc: 'Retrieval-Augmented Generation that grounds AI responses strictly in your uploaded project documents, reports, and code with verifiable citations.',
      icon: (
        <svg className="w-6 h-6 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 7v2" />
          <path d="M12 11h.01" />
        </svg>
      ),
    },
    {
      title: 'SRS Requirement Analyzer',
      badge: 'Step 9A',
      desc: 'Automated Software Requirements Specification audit that evaluates functional, non-functional, and technical requirements while flagging missing gaps.',
      icon: (
        <svg className="w-6 h-6 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      ),
    },
    {
      title: 'Research Paper Summarizer',
      badge: 'Step 9B',
      desc: 'Transforms IEEE, Springer, and arXiv papers into structured summaries covering methodology, key findings, constraints, and future scope.',
      icon: (
        <svg className="w-6 h-6 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      ),
    },
    {
      title: 'Viva Voce Question Simulator',
      badge: 'Step 9C',
      desc: 'Simulate high-stakes college project defense panels with tiered beginner, intermediate, and advanced questions tailored to your exact tech stack.',
      icon: (
        <svg className="w-6 h-6 text-purple-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
  ]

  const techStack = [
    { name: 'FastAPI', role: 'High-Performance Python Backend' },
    { name: 'React 18 + Vite', role: 'Modern Single Page Application' },
    { name: 'Supabase pgvector', role: 'Vector Embeddings & Semantic Search' },
    { name: 'Google Gemini', role: 'Multimodal AI Reasoning Engine' },
    { name: 'PyMuPDF + docx', role: 'In-Memory Text & Document Extraction' },
    { name: 'Tailwind CSS', role: 'Responsive Light/Dark UI Design' },
  ]

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Navigation Header */}
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center text-white font-black text-lg shadow-lg shadow-indigo-500/25">
              PM
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white">ProjectMentor AI</span>
              <span className="hidden sm:inline-block ml-2 text-[10px] font-semibold uppercase tracking-wider bg-indigo-950 text-indigo-400 border border-indigo-800/60 px-2 py-0.5 rounded-full">
                College Edition
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-indigo-500 transition"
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
                  className="px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white transition"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-md hover:from-indigo-500 hover:to-violet-500 transition"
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
        <section className="relative overflow-hidden pt-20 pb-24 lg:pt-28 lg:pb-32">
          {/* Background Glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-gradient-to-tr from-indigo-600/30 to-purple-600/30 blur-[120px] rounded-full pointer-events-none -z-10" />

          <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-8">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700/80 text-xs font-medium text-indigo-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Empowering College Students with Context-Aware AI Guidance
            </div>

            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-tight">
              AI-Powered Project Mentor for{' '}
              <span className="bg-gradient-to-r from-indigo-400 via-purple-300 to-pink-400 bg-clip-text text-transparent">
                Academic Excellence
              </span>
            </h1>

            <p className="max-w-3xl mx-auto text-lg sm:text-xl text-slate-300 leading-relaxed font-normal">
              Eliminate project blind spots. ProjectMentor AI ingests your college project documents,
              analyzes SRS requirements, audits research papers, and prepares you for university viva voce exams with zero hallucinations.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
              <Link
                to={isAuthenticated ? '/dashboard' : '/register'}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-600 px-8 py-3.5 text-base font-semibold text-white shadow-xl shadow-indigo-600/30 hover:opacity-95 transition"
              >
                {isAuthenticated ? 'Launch Dashboard' : 'Start Your Project Free'}
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
              <Link
                to={isAuthenticated ? '/projects' : '/login'}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800/90 border border-slate-700/80 px-8 py-3.5 text-base font-semibold text-slate-200 hover:bg-slate-800 transition"
              >
                {isAuthenticated ? 'Browse Projects' : 'Sign In to Account'}
              </Link>
            </div>
          </div>
        </section>

        {/* Feature Highlights Grid */}
        <section className="py-20 bg-slate-950/60 border-y border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="text-center space-y-3">
              <h2 className="text-xs uppercase font-bold tracking-widest text-indigo-400">
                Four Pillars of Academic Guidance
              </h2>
              <p className="text-3xl font-bold text-white tracking-tight">
                Engineered for Student Project Success
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {features.map((feat) => (
                <div
                  key={feat.title}
                  className="rounded-2xl bg-slate-900/90 border border-slate-800 p-7 hover:border-slate-700 transition space-y-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center">
                      {feat.icon}
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-slate-800 text-indigo-300 border border-slate-700">
                      {feat.badge}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold text-white tracking-tight">{feat.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Tech Stack Breakdown */}
        <section className="py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="text-center space-y-2">
              <h2 className="text-xs uppercase font-bold tracking-widest text-indigo-400">
                Enterprise & Academic Architecture
              </h2>
              <p className="text-3xl font-bold text-white tracking-tight">
                Modern Production Tech Stack
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {techStack.map((tech) => (
                <div
                  key={tech.name}
                  className="rounded-xl bg-slate-900/50 border border-slate-800/80 p-5 space-y-1"
                >
                  <div className="text-base font-bold text-indigo-300">{tech.name}</div>
                  <div className="text-xs text-slate-400">{tech.role}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-8 bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© 2025 ProjectMentor AI. Academic Mini Project Edition.</p>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-slate-300 transition">Login</Link>
            <Link to="/register" className="hover:text-slate-300 transition">Register</Link>
            <Link to="/dashboard" className="hover:text-slate-300 transition">Dashboard</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
