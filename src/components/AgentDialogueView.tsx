import React from 'react';
import { Bot, Terminal, ShieldAlert, Award, FileText, MessageSquareCode } from 'lucide-react';
import { Dialogue } from '../types';

interface AgentDialogueViewProps {
  dialogues: Dialogue[];
  retrievalLogs?: string;
  contradictionLogs?: string;
  rankingLogs?: string;
  verdictLogs?: string;
  isProcessing: boolean;
}

export default function AgentDialogueView({
  dialogues,
  retrievalLogs,
  contradictionLogs,
  rankingLogs,
  verdictLogs,
  isProcessing
}: AgentDialogueViewProps) {
  
  const getAgentStyle = (agentName: string) => {
    const name = agentName.toLowerCase();
    if (name.includes('retrieval')) {
      return {
        icon: FileText,
        bg: 'bg-blue-500/10 border-blue-500/20',
        text: 'text-blue-400',
        accent: 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.6)]',
        titleColor: 'text-blue-200',
        border: 'border-blue-500/20',
        logs: retrievalLogs
      };
    } else if (name.includes('contradiction') || name.includes('conflict')) {
      return {
        icon: ShieldAlert,
        bg: 'bg-red-500/10 border-red-500/20',
        text: 'text-red-400',
        accent: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
        titleColor: 'text-red-200',
        border: 'border-red-500/20',
        logs: contradictionLogs
      };
    } else if (name.includes('ranking') || name.includes('priority')) {
      return {
        icon: Award,
        bg: 'bg-amber-500/10 border-amber-500/20',
        text: 'text-amber-400',
        accent: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]',
        titleColor: 'text-amber-200',
        border: 'border-amber-500/20',
        logs: rankingLogs
      };
    } else {
      return {
        icon: Bot,
        bg: 'bg-cyan-500/10 border-cyan-500/20',
        text: 'text-cyan-400',
        accent: 'bg-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.6)]',
        titleColor: 'text-cyan-200',
        border: 'border-cyan-500/20',
        logs: verdictLogs
      };
    }
  };

  if (isProcessing) {
    return (
      <div className="p-8 text-center flex flex-col items-center justify-center gap-4 bg-black/40 border border-white/10 rounded-2xl h-[450px]" id="agents-processing-loader">
        <div className="relative">
          <div className="w-14 h-14 rounded-full border-4 border-cyan-500/10 border-t-cyan-400 animate-spin"></div>
          <Bot className="w-6 h-6 text-cyan-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        </div>
        <div>
          <h4 className="text-sm font-mono font-bold text-slate-200 tracking-wider uppercase animate-pulse">Agents Deliberating...</h4>
          <p className="text-xs text-slate-500 mt-2 max-w-[320px] mx-auto leading-relaxed">
            The multi-agent pipeline is active. Parsing semantic vectors, compiling disputes, weighting sources, and compiling resolving consensus.
          </p>
        </div>
      </div>
    );
  }

  if (dialogues.length === 0) {
    return (
      <div className="p-8 text-center flex flex-col items-center justify-center gap-3 bg-black/20 border border-white/5 border-dashed rounded-2xl h-[450px]" id="agents-empty-placeholder">
        <Terminal className="w-8 h-8 text-slate-700" />
        <div>
          <h4 className="text-xs font-mono font-bold text-slate-500 uppercase tracking-widest">Agent Deliberations Idle</h4>
          <p className="text-[11px] text-slate-600 mt-2 max-w-[280px] mx-auto leading-relaxed">
            Specify a query or load a preset and press "Run Pipeline" to watch the 4 specialized agents deliberate.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 h-[500px] overflow-y-auto pr-1" id="agent-dialogue-pipeline-view">
      {dialogues.map((dialogue, index) => {
        const style = getAgentStyle(dialogue.agent);
        const Icon = style.icon;

        return (
          <div 
            key={index} 
            className={`border rounded-2xl overflow-hidden shadow-md bg-[#080a0f]/80 animate-fade-in ${style.border}`}
            id={`agent-dialogue-block-${index}`}
            style={{ animationDelay: `${index * 150}ms` }}
          >
            {/* Agent Header */}
            <div className={`px-4 py-3 border-b flex items-center justify-between ${style.bg}`} id={`agent-dialogue-header-${index}`}>
              <div className="flex items-center gap-2.5">
                <span className={`w-2 h-2 rounded-full ${style.accent}`} />
                <Icon className={`w-4 h-4 ${style.text}`} />
                <span className={`text-xs font-mono font-bold uppercase tracking-wider ${style.titleColor}`}>
                  {dialogue.agent}
                </span>
              </div>
              <span className="text-[9px] font-mono bg-black/40 px-2 py-0.5 rounded border border-white/5 text-slate-400">
                Stage {index + 1}
              </span>
            </div>

            {/* Agent Message Content */}
            <div className="p-4 flex flex-col gap-3.5" id={`agent-dialogue-body-${index}`}>
              {/* Voice message */}
              <div className="flex gap-2.5">
                <MessageSquareCode className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <p className="text-xs text-slate-300 leading-relaxed font-sans font-medium">
                  "{dialogue.message}"
                </p>
              </div>

              {/* Collapsible Inner Logs/Thoughts */}
              {style.logs && (
                <div className="mt-1" id={`agent-dialogue-logs-${index}`}>
                  <div className="bg-black/65 rounded-xl p-3.5 border border-white/5 font-mono text-[10px] text-slate-300 leading-relaxed">
                    <div className="text-[9px] text-cyan-500/80 border-b border-white/5 pb-1.5 mb-2.5 uppercase tracking-widest flex items-center gap-1.5 font-sans font-bold">
                      <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                      Agent Thoughts / Live Trace
                    </div>
                    <p className="whitespace-pre-wrap font-mono text-slate-400">{style.logs}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
