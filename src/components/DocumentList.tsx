import React, { useState, useRef } from 'react';
import { Upload, FileText, Trash2, Database, Calendar, Sparkles, Info } from 'lucide-react';
import { DocumentInfo } from '../types';

interface DocumentListProps {
  documents: DocumentInfo[];
  onUpload: (file: File, priority: 'high' | 'medium' | 'low', publishDate: string, title?: string) => void;
  onDelete: (id: string) => void;
  onLoadPreset: (presetKey: string) => void;
  isUploading: boolean;
  offlineMode: boolean;
}

export default function DocumentList({
  documents,
  onUpload,
  onDelete,
  onLoadPreset,
  isUploading,
  offlineMode
}: DocumentListProps) {
  const [dragActive, setDragActive] = useState(false);
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [publishDate, setPublishDate] = useState(new Date().toISOString().split('T')[0]);
  const [customTitle, setCustomTitle] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelected(e.target.files[0]);
    }
  };

  const handleFileSelected = (file: File) => {
    onUpload(file, priority, publishDate, customTitle || undefined);
    setCustomTitle('');
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="flex flex-col gap-6" id="document-manager-section">
      {/* Offline Alert */}
      {offlineMode && (
        <div className="p-4 bg-amber-500/10 text-amber-200 border border-amber-500/30 rounded-xl flex gap-3 items-start text-xs shadow-[0_0_15px_rgba(245,158,11,0.05)]" id="offline-mode-banner">
          <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-300 font-mono tracking-wider uppercase text-[10px]">Offline Simulation Mode</p>
            <p className="text-slate-300 mt-1 leading-relaxed">
              No <code className="bg-black/40 px-1 py-0.5 rounded text-amber-400 font-mono text-[10px]">GEMINI_API_KEY</code> detected. 
              Calculations will execute using an optimized local simulation engine.
            </p>
          </div>
        </div>
      )}

      {/* Preset Scenarios Card */}
      <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md" id="preset-scenarios-card">
        <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
          Arbitration Presets
        </h3>
        <p className="text-[11px] text-slate-400 mb-4 leading-relaxed">
          Instantly simulate a multi-agent conflict arbitration by loading pre-designed conflicting source papers:
        </p>
        <div className="flex flex-col gap-2.5">
          <button
            onClick={() => onLoadPreset('earnings')}
            className="w-full text-left p-3.5 rounded-xl bg-black/30 border border-white/5 hover:border-cyan-500/50 hover:bg-cyan-500/[0.03] hover:shadow-[0_0_15px_rgba(6,182,212,0.1)] transition-all group flex items-start justify-between cursor-pointer"
            id="preset-earnings-btn"
          >
            <div>
              <p className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 transition-colors">Corporate Earnings Discrepancy</p>
              <p className="text-[10px] text-slate-500 mt-1 font-mono">Press Draft ($48.5M) vs. Audited Balance ($45.2M)</p>
            </div>
            <span className="text-[9px] bg-amber-500/10 text-amber-400 font-bold px-2 py-0.5 rounded border border-amber-500/20 font-mono uppercase shrink-0 ml-2">Financial</span>
          </button>
          
          <button
            onClick={() => onLoadPreset('covid')}
            className="w-full text-left p-3.5 rounded-xl bg-black/30 border border-white/5 hover:border-cyan-500/50 hover:bg-cyan-500/[0.03] hover:shadow-[0_0_15px_rgba(6,182,212,0.1)] transition-all group flex items-start justify-between cursor-pointer"
            id="preset-covid-btn"
          >
            <div>
              <p className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 transition-colors">Antiviral Clinic Protocols</p>
              <p className="text-[10px] text-slate-500 mt-1 font-mono">Regional Clinic (Jan 23) vs. WHO Consensus (Dec 24)</p>
            </div>
            <span className="text-[9px] bg-cyan-500/10 text-cyan-400 font-bold px-2 py-0.5 rounded border border-cyan-500/20 font-mono uppercase shrink-0 ml-2">Clinical</span>
          </button>

          <button
            onClick={() => onLoadPreset('history')}
            className="w-full text-left p-3.5 rounded-xl bg-black/30 border border-white/5 hover:border-cyan-500/50 hover:bg-cyan-500/[0.03] hover:shadow-[0_0_15px_rgba(6,182,212,0.1)] transition-all group flex items-start justify-between cursor-pointer"
            id="preset-history-btn"
          >
            <div>
              <p className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 transition-colors">Apollo Sanctuary Excavation</p>
              <p className="text-[10px] text-slate-500 mt-1 font-mono">Pottery Typology (1200 BCE) vs. Carbon-14 (1450 BCE)</p>
            </div>
            <span className="text-[9px] bg-purple-500/10 text-purple-400 font-bold px-2 py-0.5 rounded border border-purple-500/20 font-mono uppercase shrink-0 ml-2">Archaeology</span>
          </button>
        </div>
      </div>

      {/* Upload Panel */}
      <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md flex flex-col gap-4" id="document-upload-panel">
        <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2">
          <Database className="w-4 h-4 text-cyan-400" />
          Document Ingestion
        </h3>
        
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider">Priority Level</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as any)}
              className="bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500 transition-colors cursor-pointer"
              id="upload-priority-select"
            >
              <option value="high">High (Audited/Consensus)</option>
              <option value="medium">Medium (Draft/Regional)</option>
              <option value="low">Low (Opinion/Secondary)</option>
            </select>
          </div>
          
          <div className="flex flex-col gap-1">
            <label className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider">Publication Date</label>
            <input
              type="date"
              value={publishDate}
              onChange={(e) => setPublishDate(e.target.value)}
              className="bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500 transition-colors"
              id="upload-date-input"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider">Custom Title (Optional)</label>
          <input
            type="text"
            placeholder="e.g. Q3 Verified Ledger"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            className="bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-colors"
            id="upload-title-input"
          />
        </div>

        {/* Drag and Drop Zone */}
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={triggerFileInput}
          className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2.5 ${
            dragActive 
              ? 'border-cyan-500 bg-cyan-500/10 shadow-[0_0_15px_rgba(6,182,212,0.15)]' 
              : 'border-white/10 hover:border-cyan-500/50 bg-white/5 hover:bg-white/[0.08]'
          }`}
          id="upload-dropzone"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileInputChange}
            accept=".pdf,.docx,.txt,.md,.json"
            className="hidden"
          />
          {isUploading ? (
            <div className="flex flex-col items-center gap-2">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-cyan-400 border-t-transparent"></div>
              <p className="text-[11px] text-cyan-400 font-mono tracking-wider uppercase">Processing file stream...</p>
            </div>
          ) : (
            <>
              <Upload className="w-6 h-6 text-slate-400 group-hover:text-cyan-400 transition-colors" />
              <div>
                <p className="text-xs font-bold text-slate-200">Drop PDF / DOCX / TXT</p>
                <p className="text-[10px] text-slate-500 mt-1 font-mono">Maximum size 5MB</p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Loaded Source Documents list */}
      <div className="p-5 bg-[#080a0f]/90 border border-white/10 rounded-2xl shadow-md flex flex-col gap-3" id="active-documents-card">
        <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
          <h3 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-[0.15em] flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-400" />
            Active Vault
          </h3>
          <span className="text-[9px] font-mono bg-white/10 text-slate-300 font-bold px-2 py-0.5 rounded border border-white/5" id="doc-counter">
            {documents.length} SECURED
          </span>
        </div>
        
        {documents.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-white/5 rounded-xl bg-black/20" id="no-documents-placeholder">
            <Database className="w-6 h-6 text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500 font-mono uppercase tracking-wider">Vault Empty</p>
            <p className="text-[10px] text-slate-600 mt-1">Load a preset scenario or ingest a source file.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 max-h-[350px] overflow-y-auto pr-1" id="active-documents-list">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="p-3 bg-black/40 rounded-xl border border-white/5 flex items-center justify-between hover:border-white/20 hover:bg-white/[0.03] transition-all"
                id={`doc-item-${doc.id}`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                    doc.type === 'pdf' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                    doc.type === 'docx' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' : 
                    'bg-slate-500/10 text-slate-400 border border-slate-500/20'
                  }`}>
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-200 truncate" title={doc.title}>{doc.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded font-mono uppercase ${
                        doc.priority === 'high' ? 'bg-red-500/15 text-red-400 border border-red-500/20' :
                        doc.priority === 'medium' ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20' :
                        'bg-slate-500/15 text-slate-400 border border-slate-500/20'
                      }`}>
                        {doc.priority}
                      </span>
                      <span className="text-[9px] text-slate-500 flex items-center gap-1 font-mono">
                        <Calendar className="w-2.5 h-2.5 text-slate-600" />
                        {doc.publishDate}
                      </span>
                      <span className="text-[9px] text-slate-500 font-mono">
                        ({doc.chunksCount} chunks)
                      </span>
                    </div>
                  </div>
                </div>
                
                <button
                  onClick={() => onDelete(doc.id)}
                  className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 rounded-lg transition-all shrink-0 cursor-pointer"
                  id={`delete-btn-${doc.id}`}
                  title="Remove document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
