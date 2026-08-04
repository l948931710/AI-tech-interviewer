import React, { useEffect, useState } from 'react';
import { Upload, FileText, Briefcase, ArrowRight, Loader2, BrainCircuit, Users, Network, ScanSearch, SlidersHorizontal, ChevronDown, Save, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { InterviewConfig, InterviewMode } from '../agent/types';
import type { PlannerInputs } from '../agent/planners';

interface SetupScreenProps {
  onStart: (mode: InterviewMode, inputs: PlannerInputs, config: InterviewConfig) => void;
  isLoading: boolean;
}

const PRESETS_STORAGE_KEY = 'aura_setup_presets';

interface SetupPreset {
  mode: InterviewMode;
  resumeText: string;
  jdText: string;
  materialText: string;
  storiesText: string;
  briefText: string;
  config: InterviewConfig;
}

function loadPresets(): Record<string, SetupPreset> {
  try {
    return JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePresets(presets: Record<string, SetupPreset>) {
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch (e) {
    console.error('Failed to save presets', e);
  }
}

const MODE_CARDS: { mode: InterviewMode; label: string; icon: React.ReactNode; blurb: string }[] = [
  { mode: 'deep_dive', label: 'Deep Dive', icon: <ScanSearch size={18} />, blurb: 'Resume claim verification' },
  { mode: 'ml_breadth', label: 'ML Breadth', icon: <BrainCircuit size={18} />, blurb: 'Theory phone screen' },
  { mode: 'behavioral', label: 'Behavioral', icon: <Users size={18} />, blurb: 'STAR story probing' },
  { mode: 'mlsd', label: 'ML System Design', icon: <Network size={18} />, blurb: 'Staged verbal design' },
];

export default function SetupScreen({ onStart, isLoading }: SetupScreenProps) {
  const [mode, setMode] = useState<InterviewMode>('deep_dive');
  const [jdText, setJdText] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [resumeFile, setResumeFile] = useState<{ data: string, mimeType: string } | null>(null);
  const [resumeFileName, setResumeFileName] = useState('');
  const [materialText, setMaterialText] = useState('');
  const [storiesText, setStoriesText] = useState('');
  const [briefText, setBriefText] = useState('');

  // Advanced config — defaults are exactly today's engine behavior.
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [durationMin, setDurationMin] = useState(40);
  const [strictness, setStrictness] = useState<'lenient' | 'standard' | 'strict'>('standard');
  const [defaultLanguage, setDefaultLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [reportLanguage, setReportLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');

  // Presets (solo quick-start): everything except uploaded files persists locally.
  const [presets, setPresets] = useState<Record<string, SetupPreset>>({});
  const [presetName, setPresetName] = useState('');
  const [activePreset, setActivePreset] = useState('');

  useEffect(() => { setPresets(loadPresets()); }, []);

  const currentPresetShape = (): SetupPreset => ({
    mode, resumeText, jdText, materialText, storiesText, briefText,
    config: { durationMin, strictness, defaultLanguage, reportLanguage },
  });

  const applyPreset = (name: string) => {
    const p = presets[name];
    if (!p) return;
    setActivePreset(name);
    setPresetName(name);
    setMode(p.mode);
    setResumeText(p.resumeText || '');
    setResumeFile(null);
    setResumeFileName('');
    setJdText(p.jdText || '');
    setMaterialText(p.materialText || '');
    setStoriesText(p.storiesText || '');
    setBriefText(p.briefText || '');
    setDurationMin(p.config?.durationMin ?? 40);
    setStrictness(p.config?.strictness ?? 'standard');
    setDefaultLanguage(p.config?.defaultLanguage ?? 'zh-CN');
    setReportLanguage(p.config?.reportLanguage ?? 'zh-CN');
  };

  const handleSavePreset = () => {
    const name = presetName.trim();
    if (!name) return;
    const next = { ...presets, [name]: currentPresetShape() };
    setPresets(next);
    savePresets(next);
    setActivePreset(name);
  };

  const handleDeletePreset = () => {
    if (!activePreset || !presets[activePreset]) return;
    const next = { ...presets };
    delete next[activePreset];
    setPresets(next);
    savePresets(next);
    setActivePreset('');
    setPresetName('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeFileName(file.name);
    setResumeText(''); // Clear text if file is uploaded

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = (event.target?.result as string).split(',')[1];
      setResumeFile({ data: base64, mimeType: file.type || 'application/pdf' });
    };
    reader.readAsDataURL(file);
  };

  const primaryMaterialValid = (() => {
    switch (mode) {
      case 'deep_dive': return !!(resumeText || resumeFile);
      case 'ml_breadth': return !!materialText.trim();
      // Only material visible in THIS mode's UI may satisfy validation —
      // hidden resume text from a previous mode switch must not count.
      case 'behavioral': return !!storiesText.trim();
      case 'mlsd': return !!briefText.trim();
    }
  })();
  const jdRequired = mode === 'deep_dive' || mode === 'behavioral';
  const canSubmit = primaryMaterialValid && (!jdRequired || !!jdText.trim()) && !isLoading;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    // Submit ONLY the inputs this mode's UI shows — stale state from a
    // previous mode switch (e.g. an uploaded resume) must not leak in.
    const inputs: PlannerInputs = {
      deep_dive: {
        resume: resumeFile ? { inlineData: resumeFile } : (resumeText || undefined),
        jd: jdText || undefined,
      },
      ml_breadth: { material: materialText || undefined, jd: jdText || undefined },
      behavioral: { stories: storiesText || undefined, jd: jdText || undefined },
      mlsd: { brief: briefText || undefined, jd: jdText || undefined },
    }[mode];
    onStart(mode, inputs, { durationMin, strictness, defaultLanguage, reportLanguage });
  };

  // Per-mode primary panel copy
  const primaryPanel = {
    deep_dive: { title: 'Candidate Profile', sub: 'Data Ingestion' },
    ml_breadth: { title: 'Topic Material', sub: 'Quiz Source' },
    behavioral: { title: 'Story Material', sub: 'Experience Bank' },
    mlsd: { title: 'Design Brief', sub: 'Case Definition' },
  }[mode];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-5xl mx-auto p-6 font-body"
    >
      <div className="text-center mb-10 relative">
        <div className="inline-flex items-center justify-center mb-4">
          <div className="w-16 h-16 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shadow-[0_0_30px_rgba(198,242,78,0.2)]">
            <Briefcase className="text-primary w-8 h-8" />
          </div>
        </div>
        <h1 className="text-5xl font-display font-bold tracking-tight text-white mb-4">
          Session Initialization
        </h1>
        <p className="text-[14px] font-light text-white/50 max-w-2xl mx-auto">
          Provide candidate context and role requirements. The Aura intelligence engine will construct a targeted, adversarial evaluation protocol based on the provided parameters.
        </p>
      </div>

      {/* Preset bar (solo quick-start) */}
      <div className="glass-panel rounded-2xl border border-white/10 p-4 mb-8 flex flex-wrap items-center gap-3">
        <span className="text-[10px] font-bold uppercase tracking-widest text-white/40">Presets</span>
        <select
          value={activePreset}
          onChange={(e) => e.target.value ? applyPreset(e.target.value) : (setActivePreset(''), setPresetName(''))}
          className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[12px] text-white/80 outline-none focus:border-primary/50 cursor-pointer"
        >
          <option value="">— select a saved preset —</option>
          {Object.keys(presets).sort().map(name => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <input
          type="text"
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          placeholder="Preset name…"
          className="flex-1 min-w-[140px] bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[12px] text-white/80 placeholder:text-white/25 outline-none focus:border-primary/50"
        />
        <button type="button" onClick={handleSavePreset} disabled={!presetName.trim()}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold uppercase tracking-wider text-white/70 hover:text-white hover:bg-white/10 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
          <Save size={13} /> Save
        </button>
        <button type="button" onClick={handleDeletePreset} disabled={!activePreset}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold uppercase tracking-wider text-white/50 hover:text-red-300 hover:bg-white/10 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
          <Trash2 size={13} /> Delete
        </button>
        <span className="w-full text-[10px] text-white/25">Presets save pasted text and settings to this browser only (uploaded files are not saved).</span>
      </div>

      {/* Mode selector */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        {MODE_CARDS.map(card => (
          <button
            key={card.mode}
            type="button"
            onClick={() => setMode(card.mode)}
            className={`text-left p-4 rounded-2xl border transition-all ${
              mode === card.mode
                ? 'border-primary/60 bg-primary/10 shadow-[0_0_20px_rgba(198,242,78,0.15)]'
                : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
            }`}
          >
            <div className={`mb-2 ${mode === card.mode ? 'text-primary' : 'text-white/50'}`}>{card.icon}</div>
            <div className="text-[13px] font-bold text-white tracking-tight">{card.label}</div>
            <div className="text-[11px] text-white/40 mt-0.5">{card.blurb}</div>
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-8 relative z-10">
        <div className="grid md:grid-cols-2 gap-8">
          {/* Primary material panel (mode-dependent) */}
          <div className="glass-panel p-8 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-white/10 relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-primary/50 to-transparent"></div>
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 bg-white/5 rounded-xl border border-white/10 text-primary shadow-[inset_0_0_15px_rgba(198,242,78,0.1)] group-hover:bg-primary/10 transition-colors">
                <FileText size={24} />
              </div>
              <div>
                <h2 className="text-xl font-display font-bold text-white tracking-tight">{primaryPanel.title}</h2>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/40 mt-1">{primaryPanel.sub}</p>
              </div>
            </div>

            {mode === 'deep_dive' && (
              <>
                <div className="mt-6">
                  <label
                    htmlFor="resume-upload"
                    className="flex flex-col items-center justify-center w-full h-48 border border-white/20 border-dashed rounded-xl cursor-pointer bg-black/40 hover:bg-black/60 hover:border-primary/50 transition-all group/upload relative overflow-hidden"
                  >
                    <div className="absolute inset-0 bg-primary/5 opacity-0 group-hover/upload:opacity-100 transition-opacity"></div>
                    <div className="flex flex-col items-center justify-center pt-5 pb-6 relative z-10">
                      <Upload className="w-8 h-8 mb-4 text-white/40 group-hover/upload:text-primary transition-colors" />
                      <p className="mb-2 text-[13px] text-white/70">
                        <span className="font-bold text-white">Click to upload</span> or drag and drop
                      </p>
                      <p className="text-[11px] uppercase tracking-wider text-white/30 font-bold">PDF, DOCX, TXT, MD</p>
                    </div>
                    <input
                      id="resume-upload"
                      type="file"
                      className="hidden"
                      accept=".txt,.md,.pdf,.docx"
                      onChange={handleFileUpload}
                    />
                  </label>
                  {resumeFileName && (
                    <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-lg text-[13px] text-primary font-medium flex items-center gap-3">
                      <FileText size={16} />
                      <span className="truncate">{resumeFileName}</span>
                      <span className="ml-auto text-[10px] font-bold uppercase tracking-wider opacity-70">Ready</span>
                    </div>
                  )}
                </div>

                <div className="mt-6">
                  <div className="flex items-center gap-4 mb-4">
                    <div className="h-[1px] flex-1 bg-white/10"></div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-white/30">Or provide manual input</div>
                    <div className="h-[1px] flex-1 bg-white/10"></div>
                  </div>
                  <textarea
                    value={resumeText}
                    onChange={(e) => {
                      setResumeText(e.target.value);
                      setResumeFile(null);
                      setResumeFileName('');
                    }}
                    className="w-full h-32 p-4 bg-black/40 border border-white/10 rounded-xl focus:ring-1 focus:ring-primary focus:border-primary transition-all resize-none text-[13px] text-white/80 placeholder:text-white/20 outline-none font-mono"
                    placeholder="Paste raw resume text here..."
                    required={!resumeFile}
                  />
                </div>
              </>
            )}

            {mode === 'ml_breadth' && (
              <textarea
                value={materialText}
                onChange={(e) => setMaterialText(e.target.value)}
                className="w-full min-h-[300px] p-4 bg-black/40 border border-white/10 rounded-xl focus:ring-1 focus:ring-primary focus:border-primary transition-all resize-none text-[13px] text-white/80 placeholder:text-white/20 outline-none font-mono leading-relaxed"
                placeholder="Paste the topic material to quiz from — a syllabus excerpt, topic list, or study notes. The 5 highest-value topics will be selected and probed one by one..."
                required
              />
            )}

            {mode === 'behavioral' && (
              <textarea
                value={storiesText}
                onChange={(e) => setStoriesText(e.target.value)}
                className="w-full min-h-[300px] p-4 bg-black/40 border border-white/10 rounded-xl focus:ring-1 focus:ring-primary focus:border-primary transition-all resize-none text-[13px] text-white/80 placeholder:text-white/20 outline-none font-mono leading-relaxed"
                placeholder="Paste story material — STAR story bank, project narratives, or resume text. 4-5 behavioral competencies will be probed against these experiences..."
                required
              />
            )}

            {mode === 'mlsd' && (
              <textarea
                value={briefText}
                onChange={(e) => setBriefText(e.target.value)}
                className="w-full min-h-[300px] p-4 bg-black/40 border border-white/10 rounded-xl focus:ring-1 focus:ring-primary focus:border-primary transition-all resize-none text-[13px] text-white/80 placeholder:text-white/20 outline-none font-mono leading-relaxed"
                placeholder="Paste the design brief — e.g. 'Design the recommendation system for a short-video app (100M DAU)'. The interview walks 6 stages: requirements → metrics → data → model → serving → monitoring..."
                required
              />
            )}
          </div>

          {/* Job Description */}
          <div className="glass-panel p-8 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-white/10 relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-[#c6f24e]/50 to-transparent"></div>
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 bg-white/5 rounded-xl border border-white/10 text-[#c6f24e] shadow-[inset_0_0_15px_rgba(198,242,78,0.1)] group-hover:bg-[#c6f24e]/10 transition-colors">
                <Briefcase size={24} />
              </div>
              <div>
                <h2 className="text-xl font-display font-bold text-white tracking-tight">Role Context</h2>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/40 mt-1">
                  Evaluation Parameters{jdRequired ? '' : ' · Optional'}
                </p>
              </div>
            </div>

            <div className="mt-6 h-[calc(100%-80px)] flex flex-col">
              <div className="text-[11px] font-bold uppercase tracking-widest text-white/50 mb-3">Target Description</div>
              <textarea
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                className="flex-1 w-full min-h-[300px] p-4 bg-black/40 border border-white/10 rounded-xl focus:ring-1 focus:ring-[#c6f24e] focus:border-[#c6f24e] transition-all resize-none text-[13px] text-white/80 placeholder:text-white/20 outline-none font-mono leading-relaxed"
                placeholder="Paste the job description, core requirements, expected competencies, and technical stack here..."
                required={jdRequired}
              />
            </div>
          </div>
        </div>

        {/* Advanced configuration */}
        <div className="glass-panel rounded-2xl border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced(v => !v)}
            className="w-full flex items-center justify-between px-6 py-4 text-left"
          >
            <span className="flex items-center gap-3 text-[12px] font-bold uppercase tracking-widest text-white/60">
              <SlidersHorizontal size={15} className="text-primary/70" />
              Interview Settings
              <span className="normal-case font-normal tracking-normal text-white/35">
                {durationMin} min · {strictness} · {defaultLanguage === 'zh-CN' ? '中文' : 'English'} · report {reportLanguage === 'zh-CN' ? '中文' : 'EN'}
              </span>
            </span>
            <ChevronDown size={16} className={`text-white/40 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>
          {showAdvanced && (
            <div className="px-6 pb-6 grid md:grid-cols-4 gap-6 border-t border-white/5 pt-5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-3">Duration · {durationMin} min</div>
                <input
                  type="range" min={20} max={40} step={5}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  className="w-full accent-[#c6f24e]"
                />
                <div className="text-[10px] text-white/30 mt-1.5">Wind-down starts 5 min before the end.</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-3">Follow-up Pressure</div>
                <div className="flex rounded-lg overflow-hidden border border-white/10">
                  {(['lenient', 'standard', 'strict'] as const).map(s => (
                    <button key={s} type="button" onClick={() => setStrictness(s)}
                      className={`flex-1 px-2 py-2 text-[11px] font-bold uppercase tracking-wider transition-all ${
                        strictness === s ? 'bg-primary/20 text-primary' : 'bg-black/30 text-white/40 hover:text-white/70'
                      }`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-3">Interview Language</div>
                <select value={defaultLanguage} onChange={(e) => setDefaultLanguage(e.target.value as any)}
                  className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[12px] text-white/80 outline-none focus:border-primary/50 cursor-pointer">
                  <option value="zh-CN">中文</option>
                  <option value="en-US">English</option>
                </select>
                <div className="text-[10px] text-white/30 mt-1.5">Pre-selected via the invite link; switchable in the portal.</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-3">Report Language</div>
                <select value={reportLanguage} onChange={(e) => setReportLanguage(e.target.value as any)}
                  className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[12px] text-white/80 outline-none focus:border-primary/50 cursor-pointer">
                  <option value="zh-CN">中文</option>
                  <option value="en-US">English</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-center mt-12">
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex items-center gap-3 px-10 py-5 aura-gradient text-background rounded-xl font-bold text-[14px] uppercase tracking-widest hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-[0_0_30px_rgba(198,242,78,0.3)] disabled:shadow-none"
          >
            {isLoading ? (
              <>
                <Loader2 className="animate-spin" size={20} />
                Initializing Engine...
              </>
            ) : (
              <>
                Generate Protocol
                <ArrowRight size={20} />
              </>
            )}
          </button>
        </div>
      </form>
    </motion.div>
  );
}
