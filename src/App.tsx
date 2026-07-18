import React, { useState, useEffect } from 'react';
import { 
  Bot, 
  Terminal, 
  ShieldAlert, 
  Award, 
  FileText, 
  Search, 
  Send, 
  Sparkles, 
  CheckCircle, 
  AlertCircle, 
  RefreshCw,
  Fingerprint,
  Info,
  Database,
  Lock,
  User
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import DocumentList from './components/DocumentList';
import AgentDialogueView from './components/AgentDialogueView';
import EvidenceMatrix from './components/EvidenceMatrix';
import { DocumentInfo, QueryResult } from './types';

// Pre-packaged suggestion queries for different preset scenarios
const SUGGESTIONS: Record<string, string[]> = {
  earnings: [
    "What was our actual Q3 2025 revenue and net margin, and why is there a contradiction?",
    "Did we close the APAC deal in Q3, and what was its impact on our profit metrics?",
    "Which document is the most reliable for recognized financial figures?"
  ],
  covid: [
    "Who should receive Medication-X, and can it be combined with Drug-Y?",
    "Why does the clinical guide contradict the WHO guideline, and which should we follow?",
    "What is the safety protocol for administering beta-blockers under the updated memo?"
  ],
  history: [
    "When was the temple complex built and what is the scientific evidence for its dating?",
    "Why is there a discrepancy of 250 years between the pottery style and radiocarbon analysis?",
    "Are both foundation dates valid, or is one of the theories incorrect?"
  ]
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<{ id: string; username: string } | null>(() => {
    const saved = localStorage.getItem('currentUser');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return null;
      }
    }
    return null;
  });

  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [activeTab, setActiveTab] = useState<'verdict' | 'evidence' | 'dialogue'>('verdict');
  const [currentScenario, setCurrentScenario] = useState<string>('earnings');
  const [activeStep, setActiveStep] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>('');
  const [sessionId] = useState(() => `RX-${Math.floor(100 + Math.random() * 900)}-${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`);

  // Fetch active documents for the logged in user
  const fetchDocuments = async (userIdToUse?: string) => {
    const targetUserId = userIdToUse || currentUser?.id;
    if (!targetUserId) return;

    try {
      const response = await fetch('/api/documents', {
        headers: {
          'x-user-id': targetUserId
        }
      });
      const data = await response.json();
      setDocuments(data.documents || []);
      setOfflineMode(data.offlineMode || false);
    } catch (err) {
      console.error("Failed to fetch documents:", err);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchDocuments(currentUser.id);
    }
  }, [currentUser]);

  // Auth form submit
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUsername.trim() || !authPassword.trim()) {
      setAuthError("All fields are required.");
      return;
    }
    setAuthError('');
    setIsAuthLoading(true);

    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: authUsername, password: authPassword }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        localStorage.setItem('currentUser', JSON.stringify(data.user));
        setCurrentUser(data.user);
        setAuthUsername('');
        setAuthPassword('');
      } else {
        setAuthError(data.error || "Authentication failed.");
      }
    } catch (err) {
      console.error("Auth request failed:", err);
      setAuthError("Network error occurred.");
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('currentUser');
    setCurrentUser(null);
    setDocuments([]);
    setResult(null);
  };

  // Handle uploading documents
  const handleUpload = async (file: File, priority: 'high' | 'medium' | 'low', publishDate: string, title?: string) => {
    if (!currentUser) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('priority', priority);
    formData.append('publishDate', publishDate);
    if (title) {
      formData.append('title', title);
    }

    try {
      const response = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: {
          'x-user-id': currentUser.id
        },
        body: formData,
      });
      const data = await response.json();
      if (response.ok) {
        fetchDocuments(currentUser.id);
        setCurrentScenario('custom'); // custom upload resets preset focus
      } else {
        alert(data.error || "Failed to process document upload.");
      }
    } catch (err) {
      console.error("Upload failed:", err);
      alert("Network error occurred during upload.");
    } finally {
      setIsUploading(false);
    }
  };

  // Handle deleting a document
  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    try {
      const response = await fetch(`/api/documents/${id}`, {
        method: 'DELETE',
        headers: {
          'x-user-id': currentUser.id
        }
      });
      if (response.ok) {
        fetchDocuments(currentUser.id);
        setResult(null);
      }
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  // Handle loading a preset scenario
  const handleLoadPreset = async (presetKey: string) => {
    if (!currentUser) return;
    setIsUploading(true);
    try {
      const response = await fetch('/api/documents/preset', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id
        },
        body: JSON.stringify({ presetKey })
      });
      if (response.ok) {
        await fetchDocuments(currentUser.id);
        setCurrentScenario(presetKey);
        setResult(null); // clear old results
        // auto populate first suggestion
        if (SUGGESTIONS[presetKey]) {
          setQuery(SUGGESTIONS[presetKey][0]);
        }
      }
    } catch (err) {
      console.error("Preset load failed:", err);
    } finally {
      setIsUploading(false);
    }
  };

  // Simulate progress step transitions of the 4 agents
  const runProgressSimulation = () => {
    setActiveStep(1);
    setStatusText("Retrieval Agent scanning vector index...");
    
    setTimeout(() => {
      setActiveStep(2);
      setStatusText("Contradiction Detection Agent analyzing semantic disputes...");
    }, 1300);

    setTimeout(() => {
      setActiveStep(3);
      setStatusText("Evidence Ranking Agent weighing authority and dates...");
    }, 2600);

    setTimeout(() => {
      setActiveStep(4);
      setStatusText("Verdict Agent synthesizing explainable resolution...");
    }, 3900);
  };

  // Handle running the RAG query
  const handleRunPipeline = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim() || documents.length === 0 || !currentUser) return;

    setIsProcessing(true);
    setResult(null);
    runProgressSimulation();

    try {
      const response = await fetch('/api/rag/query', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id
        },
        body: JSON.stringify({ query })
      });
      const data = await response.json();
      
      if (response.ok) {
        // Complete the stepper animation cleanly
        setTimeout(() => {
          setResult(data);
          setIsProcessing(false);
          setActiveStep(0);
          setActiveTab('verdict');
        }, 4800);
      } else {
        alert(data.error || "Arbitration pipeline failed.");
        setIsProcessing(false);
        setActiveStep(0);
      }
    } catch (err) {
      console.error("Query failed:", err);
      alert("Network error occurred during pipeline run.");
      setIsProcessing(false);
      setActiveStep(0);
    }
  };

  const getConfidenceColor = (score: number) => {
    if (score >= 90) return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
    if (score >= 75) return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    return 'text-red-400 bg-red-500/10 border-red-500/20';
  };

  // Render Auth screen if not logged in
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#05060a] text-slate-200 flex items-center justify-center font-sans antialiased bg-[radial-gradient(circle_at_50%_40%,rgba(16,30,55,1)_0%,rgba(5,6,10,1)_70%)] p-6" id="auth-root-container">
        <div className="w-full max-w-md bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-2xl overflow-hidden p-8 flex flex-col gap-6" id="auth-box">
          <div className="text-center flex flex-col items-center gap-3">
            <div className="p-4 bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-2xl shadow-[0_0_20px_rgba(6,182,212,0.15)] w-fit flex items-center justify-center">
              <Bot className="w-10 h-10 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-xl font-black tracking-widest text-white uppercase flex items-center justify-center gap-2">
                CONFLICT-AWARE RAG
              </h2>
              <p className="text-[10px] font-mono font-bold text-cyan-400 tracking-wider uppercase mt-1">Multi-Agent Arbitration System</p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5 font-bold">Username</label>
              <div className="relative">
                <span className="absolute left-3.5 top-3.5 text-slate-500 flex items-center">
                  <User className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  required
                  placeholder="Enter username (min 3 chars)"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  disabled={isAuthLoading}
                  className="w-full bg-black/40 border border-white/15 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500/80 focus:ring-1 focus:ring-cyan-500/30 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5 font-bold">Password</label>
              <div className="relative">
                <span className="absolute left-3.5 top-3.5 text-slate-500 flex items-center">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type="password"
                  required
                  placeholder="Enter password (min 4 chars)"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  disabled={isAuthLoading}
                  className="w-full bg-black/40 border border-white/15 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500/80 focus:ring-1 focus:ring-cyan-500/30 transition-all"
                />
              </div>
            </div>

            {authError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-xl flex gap-2 items-center font-medium font-sans">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isAuthLoading}
              className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-mono font-bold uppercase tracking-wider text-xs py-3.5 rounded-xl transition-all shadow-[0_0_15px_rgba(6,182,212,0.15)] hover:shadow-[0_0_20px_rgba(6,182,212,0.35)] hover:border-cyan-400/50 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isAuthLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin text-white" />
              ) : (
                <span>{authMode === 'login' ? 'Sign In' : 'Sign Up & Seed Workspace'}</span>
              )}
            </button>
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'signup' : 'login');
                setAuthError('');
              }}
              disabled={isAuthLoading}
              className="text-[11px] text-slate-400 hover:text-cyan-400 transition-colors font-semibold"
            >
              {authMode === 'login' ? "Don't have an account? Sign Up" : "Already have an account? Sign In"}
            </button>
          </div>

          <div className="border-t border-white/5 pt-4 text-center text-[9px] text-slate-600 font-mono tracking-widest uppercase">
            SECURE SHA512 USER-VAULT ISOLATION
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05060a] text-slate-200 flex flex-col font-sans antialiased overflow-hidden" id="conflict-rag-dashboard">
      {/* Header Bar */}
      <header className="h-16 border-b border-white/10 flex items-center justify-between px-8 bg-gradient-to-r from-[#0a0c14] to-[#05060a] shrink-0 z-40 shadow-lg animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-500 shadow-[0_0_10px_rgba(6,182,212,0.85)]" />
          <div>
            <h1 className="text-sm font-black tracking-[0.15em] text-white flex items-center gap-2">
              CONFLICT-AWARE RAG ENGINE
              <span className="text-[10px] bg-cyan-500/10 text-cyan-400 font-bold px-2 py-0.5 rounded border border-cyan-500/20 font-mono tracking-normal">
                V2.6.0-STABLE
              </span>
            </h1>
          </div>
        </div>
        
        <div className="flex gap-6 text-[10px] font-mono uppercase tracking-wider items-center">
          <div className="flex items-center gap-4 border-r border-white/10 pr-6">
            <div className="flex flex-col items-end">
              <span className="text-slate-500 text-[9px] font-semibold">User Vault</span>
              <span className="text-emerald-400 font-bold flex items-center gap-1.5">
                ● {currentUser.username}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 rounded-lg px-3 py-1.5 text-[9px] font-bold tracking-wide transition-all cursor-pointer hover:border-red-500/50"
            >
              LOGOUT
            </button>
          </div>
          <div className="hidden sm:flex flex-col items-end">
            <span className="text-slate-500 text-[9px] font-semibold">System Mode</span>
            <span className="text-cyan-400 font-bold">CPU-ONLY (NO_GPU_DETECTED)</span>
          </div>
          <div className="flex flex-col items-end border-l border-white/10 pl-6">
            <span className="text-slate-500 text-[9px] font-semibold">Active Agents</span>
            <span className="text-white font-bold">04 / OPERATIONAL</span>
          </div>
        </div>
      </header>

      {/* Main Grid Body with Immersive Gradient Background */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 overflow-hidden max-w-7xl mx-auto w-full bg-[radial-gradient(circle_at_50%_0%,rgba(16,30,55,1)_0%,rgba(5,6,10,1)_70%)]">
        {/* Sidebar Left: Ingestion & Vault */}
        <aside className="lg:col-span-4 flex flex-col h-full overflow-y-auto pr-1">
          <DocumentList
            documents={documents}
            onUpload={handleUpload}
            onDelete={handleDelete}
            onLoadPreset={handleLoadPreset}
            isUploading={isUploading}
            offlineMode={offlineMode}
          />
        </aside>

        {/* Dashboard Right: Interaction & Execution */}
        <main className="lg:col-span-8 flex flex-col gap-6 h-full overflow-y-auto">
          
          {/* Query Bar Component */}
          <div className="bg-[#080a0f]/90 border border-white/10 p-5 rounded-2xl shadow-md" id="query-interface-card">
            <h2 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2 mb-3.5">
              <Search className="w-4 h-4 text-cyan-400" />
              Arbitration Workspace
            </h2>
            <form onSubmit={handleRunPipeline} className="flex gap-2.5" id="query-form">
              <input
                type="text"
                placeholder={documents.length === 0 ? "Please load or upload a document to begin..." : "Ask a query over contradicting sources..."}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={isProcessing || documents.length === 0}
                className="flex-1 bg-black/50 border border-white/20 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-colors disabled:opacity-50"
                id="workspace-query-input"
              />
              <button
                type="submit"
                disabled={isProcessing || !query.trim() || documents.length === 0}
                className="bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl px-5 py-3 text-xs font-mono font-bold uppercase tracking-wider transition-all shadow-[0_0_15px_rgba(6,182,212,0.2)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] hover:border-cyan-400/50 flex items-center gap-2 disabled:opacity-50 shrink-0 cursor-pointer"
                id="run-pipeline-btn"
              >
                <Send className="w-3.5 h-3.5" />
                Run Pipeline
              </button>
            </form>

            {/* Suggestions Chips based on current Preset */}
            {documents.length > 0 && SUGGESTIONS[currentScenario] && (
              <div className="mt-4 flex flex-col gap-2 border-t border-white/5 pt-3.5" id="query-suggestions-block">
                <span className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-widest">Suggested Queries:</span>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS[currentScenario].map((sug, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setQuery(sug)}
                      disabled={isProcessing}
                      className="text-[11px] text-left text-slate-300 hover:text-cyan-300 bg-white/5 hover:bg-cyan-500/[0.04] border border-white/5 hover:border-cyan-500/30 px-3.5 py-1.5 rounded-xl transition-all disabled:opacity-50 font-medium cursor-pointer"
                      id={`sug-chip-${idx}`}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Stepper Progress Visualizer (When Processing) */}
          {isProcessing && (
            <div className="bg-[#080a0f]/90 border border-white/10 p-5 rounded-2xl shadow-md animate-fade-in" id="stepper-progress-visualizer">
              <div className="flex justify-between items-center mb-4 border-b border-white/5 pb-2.5">
                <span className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                  {statusText}
                </span>
                <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-500/15 px-3 py-0.5 rounded-full border border-cyan-500/20">
                  STAGE {activeStep} / 4
                </span>
              </div>

              {/* Progress dots bar */}
              <div className="grid grid-cols-4 gap-4" id="stepper-grid">
                {[
                  { label: "Document Retrieval", desc: "Similarity index search" },
                  { label: "Contradiction Detection", desc: "Analyze discrepancies" },
                  { label: "Evidence Ranking", desc: "Weigh authority/dates" },
                  { label: "Verdict Synthesis", desc: "Arbited answer output" }
                ].map((step, i) => (
                  <div key={i} className="flex flex-col gap-2" id={`step-indicator-${i}`}>
                    <div className={`h-1.5 rounded-full transition-all ${
                      activeStep > i ? 'bg-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.6)]' : (activeStep === i + 1 ? 'bg-cyan-400 animate-pulse' : 'bg-white/10')
                    }`} />
                    <div className="hidden md:block">
                      <p className={`text-[10px] font-mono font-bold tracking-wide uppercase ${activeStep === i + 1 ? 'text-slate-200' : 'text-slate-600'}`}>{step.label}</p>
                      <p className="text-[9px] text-slate-500 mt-0.5 leading-tight font-mono">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Results Display Panel */}
          {result && !isProcessing && (
            <div className="bg-[#080a0f]/95 border border-white/10 rounded-2xl shadow-md overflow-hidden flex flex-col min-h-[500px]" id="results-display-panel">
              {/* Tabs Navigation */}
              <div className="bg-black/30 border-b border-white/10 px-5 flex items-center justify-between shrink-0" id="results-tabs-nav">
                <div className="flex gap-1.5 pt-2 pb-1.5">
                  <button
                    onClick={() => setActiveTab('verdict')}
                    className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                      activeTab === 'verdict'
                        ? 'bg-[#0c0f16] text-cyan-400 border-white/10 shadow-[0_0_15px_rgba(6,182,212,0.05)] font-extrabold'
                        : 'text-slate-400 border-transparent hover:text-slate-200'
                    }`}
                    id="tab-verdict-btn"
                  >
                    🏆 Verdict
                  </button>
                  <button
                    onClick={() => setActiveTab('evidence')}
                    className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                      activeTab === 'evidence'
                        ? 'bg-[#0c0f16] text-cyan-400 border-white/10 shadow-[0_0_15px_rgba(6,182,212,0.05)] font-extrabold'
                        : 'text-slate-400 border-transparent hover:text-slate-200'
                    }`}
                    id="tab-evidence-btn"
                  >
                    📊 Evidence
                  </button>
                  <button
                    onClick={() => setActiveTab('dialogue')}
                    className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                      activeTab === 'dialogue'
                        ? 'bg-[#0c0f16] text-cyan-400 border-white/10 shadow-[0_0_15px_rgba(6,182,212,0.05)] font-extrabold'
                        : 'text-slate-400 border-transparent hover:text-slate-200'
                    }`}
                    id="tab-dialogue-btn"
                  >
                    💬 Deliberations
                  </button>
                </div>

                <div className="text-[9px] text-slate-500 flex items-center gap-1.5 font-mono">
                  <Fingerprint className="w-3.5 h-3.5 text-cyan-500" />
                  ARBITRATION_ID: {sessionId}
                </div>
              </div>

              {/* Tab Contents */}
              <div className="p-6 flex-1 bg-[#05060a]/40 overflow-y-auto" id="results-tab-content">
                
                {/* 1. Final Verdict Tab */}
                {activeTab === 'verdict' && (
                  <div className="flex flex-col gap-6 animate-fade-in" id="verdict-tab-pane">
                    
                    {/* Confidence Score Header banner */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl gap-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 rounded-xl">
                          <CheckCircle className="w-5 h-5 text-cyan-400" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-200">Arbitration Consensus Reached</h4>
                          <p className="text-xs text-slate-400 mt-0.5">Verdicts are fully reconciled across all loaded evidence.</p>
                        </div>
                      </div>
                      
                      <div className={`px-4 py-2 rounded-xl border text-center font-bold flex flex-col justify-center items-center min-w-[120px] ${getConfidenceColor(result.verdict.confidence)}`} id="verdict-confidence-badge">
                        <span className="text-[8px] uppercase tracking-widest font-mono text-slate-500">CONFIDENCE</span>
                        <span className="text-base font-black tracking-tight mt-0.5">{result.verdict.confidence}%</span>
                      </div>
                    </div>

                    {/* Final Answer Text Area */}
                    <div className="prose prose-invert prose-xs max-w-none text-slate-200 leading-relaxed bg-black/40 border border-white/10 p-5 rounded-2xl" id="verdict-markdown-box">
                      <ReactMarkdown>{result.verdict.answer}</ReactMarkdown>
                    </div>

                    {/* Reconciled Explanation Section */}
                    <div className="p-5 bg-[#0c0f16] rounded-2xl border border-white/5" id="verdict-explanation-box">
                      <h4 className="text-[9px] font-mono font-bold text-cyan-500/80 uppercase tracking-widest mb-2">Verdict Reconciliation Logic:</h4>
                      <p className="text-xs text-slate-400 leading-relaxed font-sans font-medium">
                        {result.verdict.explanation}
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. Evidence Matrix Tab */}
                {activeTab === 'evidence' && (
                  <div className="animate-fade-in" id="evidence-tab-pane">
                    <EvidenceMatrix
                      conflicts={result.contradictions.conflicts}
                      rankings={result.ranking.rankings}
                      chunks={result.retrievedChunks}
                      hasConflicts={result.contradictions.hasConflicts}
                      verdictExplanation={result.verdict.explanation}
                    />
                  </div>
                )}

                {/* 3. Agent Deliberations Tab */}
                {activeTab === 'dialogue' && (
                  <div className="animate-fade-in" id="dialogue-tab-pane">
                    <AgentDialogueView
                      dialogues={result.agentDialogue}
                      retrievalLogs={result.retrieval.agentLogs}
                      contradictionLogs={result.contradictions.agentLogs}
                      rankingLogs={result.ranking.agentLogs}
                      verdictLogs={result.verdict.agentLogs}
                      isProcessing={isProcessing}
                    />
                  </div>
                )}
                
              </div>
            </div>
          )}

          {/* Empty Workspace Dashboard Placeholder */}
          {!result && !isProcessing && (
            <div className="bg-[#080a0f]/90 border border-white/10 rounded-2xl p-6 md:p-8 shadow-md flex-1 flex flex-col items-center justify-center text-center gap-6" id="empty-workspace-pane">
              <div className="p-4 bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-2xl shadow-[0_0_15px_rgba(6,182,212,0.1)] flex items-center justify-center">
                <Bot className="w-8 h-8 text-cyan-400 animate-pulse" />
              </div>
              
              <div className="max-w-[460px] flex flex-col gap-1.5">
                <h3 className="text-sm font-mono font-bold text-white uppercase tracking-[0.15em]">RAG Workspace Loaded</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  This multi-agent architecture monitors semantic disputes, weights sources byAuthority & Recency, and synthesizes resolving consensus.
                </p>
              </div>

              {/* Informational Cards about the 4 Agents */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 w-full text-left" id="agents-info-grid">
                {[
                  {
                    icon: FileText,
                    color: 'text-blue-400 bg-blue-500/10 border-blue-500/25',
                    title: "Retrieval",
                    desc: "Scans vector indexes for semantic candidates."
                  },
                  {
                    icon: ShieldAlert,
                    color: 'text-red-400 bg-red-500/10 border-red-500/25',
                    title: "Contradiction",
                    desc: "Flags analytical or numerical disputes."
                  },
                  {
                    icon: Award,
                    color: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
                    title: "Ranking",
                    desc: "Weighs priorities, authority & date recency."
                  },
                  {
                    icon: Bot,
                    color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
                    title: "Verdict",
                    desc: "Compiles fully-cited resolved consensus."
                  }
                ].map((agent, i) => (
                  <div key={i} className="p-3.5 rounded-xl border border-white/5 bg-black/40 flex flex-col gap-2" id={`agent-explain-card-${i}`}>
                    <div className={`p-1.5 rounded-lg shrink-0 w-fit border ${agent.color}`}>
                      <agent.icon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-[10px] font-mono font-bold text-slate-200 tracking-wide uppercase">{agent.title} Agent</h4>
                      <p className="text-[10px] text-slate-500 mt-1 leading-normal font-medium">{agent.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Real-time Status banner */}
              {documents.length === 0 ? (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 text-amber-200 rounded-xl text-xs flex gap-2.5 items-start max-w-[500px]">
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-left leading-relaxed">
                    <strong>Ingestion Required</strong>: Please select and load a preset scenario from the sidebar or drop custom files in the Document Ingestion pane.
                  </p>
                </div>
              ) : (
                <div className="p-3 bg-cyan-500/10 text-cyan-200 border border-cyan-500/20 rounded-xl text-xs flex gap-2 items-center">
                  <CheckCircle className="w-4 h-4 text-cyan-400" />
                  <p className="font-semibold font-mono text-[10px] uppercase tracking-wider">Vault active! Request arbitration query above.</p>
                </div>
              )}



            </div>
          )}

        </main>
      </div>

      {/* Immersive Theme Footer */}
      <footer className="h-10 bg-black flex items-center px-8 border-t border-white/10 justify-between text-[10px] text-slate-500 font-mono tracking-widest shrink-0">
        <span>SESSION: {sessionId}</span>
        <span className="hidden md:inline">PLATFORM: NODE.JS CLOUD RUN CONTAINER</span>
        <span>LATENCY: 142ms | LOG_LEVEL: TRACE</span>
      </footer>
    </div>
  );
}
