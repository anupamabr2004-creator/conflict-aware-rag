import React from 'react';
import { AlertTriangle, ShieldAlert, Award, FileText, CheckCircle2, Star, Calendar } from 'lucide-react';
import { Conflict, Ranking, Chunk } from '../types';

interface EvidenceMatrixProps {
  conflicts: Conflict[];
  rankings: Ranking[];
  chunks: Chunk[];
  hasConflicts: boolean;
  verdictExplanation?: string;
}

export default function EvidenceMatrix({
  conflicts,
  rankings,
  chunks,
  hasConflicts,
  verdictExplanation
}: EvidenceMatrixProps) {

  const getScoreColor = (score: number) => {
    if (score >= 8.5) return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
    if (score >= 6.0) return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    return 'text-red-400 bg-red-500/10 border-red-500/20';
  };

  return (
    <div className="flex flex-col gap-6" id="evidence-matrix-container">
      {/* 1. Contradiction Map Panel */}
      <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md" id="contradiction-map-panel">
        <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2 mb-4">
          <ShieldAlert className="w-4 h-4 text-red-400" />
          Contradiction Analysis Map
        </h3>

        {!hasConflicts || conflicts.length === 0 ? (
          <div className="p-4 bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 rounded-xl flex gap-3 items-center text-xs" id="no-conflicts-notice">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <p className="font-semibold">No logical contradictions or numerical disputes were found across active sources. Documents appear in complete alignment.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4" id="conflicts-discrepancy-list">
            {conflicts.map((conflict, index) => (
              <div 
                key={index}
                className="border border-red-500/20 bg-red-500/[0.02] rounded-xl overflow-hidden animate-fade-in"
                id={`conflict-block-${index}`}
              >
                {/* Header Topic */}
                <div className="px-4 py-2.5 bg-red-500/10 border-b border-red-500/20 flex items-center justify-between">
                  <span className="text-xs font-bold text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                    Conflict Topic: {conflict.topic}
                  </span>
                  <span className="text-[9px] font-mono bg-red-500/20 text-red-300 font-bold px-2 py-0.5 rounded-full border border-red-500/30">Dispute #{index + 1}</span>
                </div>

                {/* Conflict Side-by-Side Claims */}
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 border-b border-red-500/10 bg-black/20">
                  <div className="bg-black/40 p-3.5 rounded-xl border border-white/5 flex flex-col justify-between" id={`conflict-${index}-claim-a`}>
                    <div>
                      <span className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider">Claim A</span>
                      <p className="text-xs text-slate-200 font-medium mt-1 leading-relaxed">"{conflict.claimA}"</p>
                    </div>
                    <span className="text-[9px] font-mono text-slate-400 truncate mt-3.5 shrink-0 bg-white/5 px-2.5 py-1 rounded border border-white/5">
                      📄 {conflict.sourceA}
                    </span>
                  </div>

                  <div className="bg-black/40 p-3.5 rounded-xl border border-white/5 flex flex-col justify-between" id={`conflict-${index}-claim-b`}>
                    <div>
                      <span className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider">Claim B</span>
                      <p className="text-xs text-slate-200 font-medium mt-1 leading-relaxed">"{conflict.claimB}"</p>
                    </div>
                    <span className="text-[9px] font-mono text-slate-400 truncate mt-3.5 shrink-0 bg-white/5 px-2.5 py-1 rounded border border-white/5">
                      📄 {conflict.sourceB}
                    </span>
                  </div>
                </div>

                {/* Conflict Semantic Analysis */}
                <div className="p-4 bg-red-500/[0.05] text-xs border-t border-red-500/10" id={`conflict-${index}-analysis-box`}>
                  <p className="font-mono font-bold text-[9px] text-red-300 uppercase tracking-[0.1em] mb-1.5">Contradiction Analyzer Log:</p>
                  <p className="text-[11px] text-slate-300 leading-relaxed font-medium">{conflict.analysis}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Evidence Source Rankings */}
      <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md" id="evidence-source-rankings-panel">
        <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2 mb-4">
          <Award className="w-4 h-4 text-amber-400" />
          Evidence Source Priority Rankings
        </h3>

        {rankings.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-white/5 rounded-xl bg-black/20" id="rankings-empty-state">
            <p className="text-xs text-slate-500 font-mono">Execute a query to compute source reliability ranks.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3" id="rankings-list">
            {rankings.map((ranking, index) => (
              <div 
                key={index}
                className="p-3.5 bg-black/30 rounded-xl border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-white/10 hover:bg-white/[0.01] transition-all animate-fade-in"
                id={`ranking-row-${index}`}
                style={{ animationDelay: `${index * 100}ms` }}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 mt-0.5 text-xs font-mono font-bold text-cyan-400 shadow-[0_0_8px_rgba(6,182,212,0.1)]">
                    {index + 1}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-200 truncate" title={ranking.docTitle}>{ranking.docTitle}</h4>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{ranking.reasoning}</p>
                  </div>
                </div>

                <div className={`px-3 py-1.5 rounded-xl text-center border shrink-0 flex flex-col justify-center items-center min-w-[90px] ${getScoreColor(ranking.compositeScore)}`} id={`ranking-score-${index}`}>
                  <span className="text-[8px] font-mono uppercase tracking-widest text-slate-500">RELIABILITY</span>
                  <span className="text-xs font-black tracking-tight flex items-center gap-1 mt-0.5">
                    <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                    {ranking.compositeScore.toFixed(1)}/10
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Retrieved Vector Chunks Detail */}
      {chunks.length > 0 && (
        <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md" id="retrieved-vector-chunks-panel">
          <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2 mb-4">
            <FileText className="w-4 h-4 text-blue-400" />
            Retrieved Evidence Chunks (Semantic Matches)
          </h3>
          <div className="flex flex-col gap-3 max-h-[350px] overflow-y-auto pr-1" id="semantic-chunks-list">
            {chunks.map((chunk, idx) => (
              <div 
                key={idx}
                className="p-3.5 bg-black/30 rounded-xl border border-white/5 flex flex-col gap-2.5 hover:border-white/10 hover:bg-white/[0.01] transition-all text-xs"
                id={`chunk-item-${idx}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2">
                  <span className="font-bold text-slate-300 truncate max-w-[220px]">📄 {chunk.docTitle}</span>
                  <div className="flex items-center gap-2 flex-wrap text-[9px] font-mono">
                    <span className="font-bold bg-blue-500/10 text-blue-400 px-1.5 py-0.2 rounded border border-blue-500/20">
                      Match: {(chunk.score * 100).toFixed(0)}%
                    </span>
                    <span className="uppercase bg-white/10 text-slate-400 px-1.5 py-0.2 rounded font-bold border border-white/5">
                      {chunk.priority} priority
                    </span>
                    <span className="flex items-center gap-1 text-slate-500">
                      <Calendar className="w-2.5 h-2.5 text-slate-600" />
                      {chunk.publishDate}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed font-sans italic">
                  "...{chunk.text}..."
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
