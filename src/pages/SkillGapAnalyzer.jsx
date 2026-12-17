import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Upload, FileText, Target, ChevronRight,
  CheckCircle2, AlertCircle, Sparkles, ArrowLeft, RefreshCw, Plus,
} from "lucide-react";
import {
  parseResumeWithAI,
  analyzeSkillGap,
  loadUserResumes,
  saveSkillGapAnalysis,
} from "../services/skillGapAnalyzer";
import { getResumeById } from "../services/resumeApi";
import ResultsView from "../components/skill-gap/ResultsView";
import AppHeader from "../components/navigation/AppHeader.jsx";

// ─── Step 1: Resume Source ─────────────────────────────────────────────────────

function ResumeSourceStep({ onNext }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState("upload"); // "upload" | "saved"
  const [savedResumes, setSavedResumes] = useState([]);
  const [loadingResumes, setLoadingResumes] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedSaved, setSelectedSaved] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    if (tab === "saved") {
      setLoadingResumes(true);
      loadUserResumes().then(r => { setSavedResumes(r); setLoadingResumes(false); });
    }
  }, [tab]);

  const handleFile = (file) => {
    if (file && file.type === "application/pdf") setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  };

  const handleNext = async () => {
    if (tab === "upload" && selectedFile) {
      onNext({ type: "pdf", file: selectedFile });
    } else if (tab === "saved" && selectedSaved) {
      onNext({ type: "saved", resume: selectedSaved });
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto">
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-2 bg-orange-50 text-orange-600 px-4 py-1.5 rounded-full text-sm font-medium mb-4">
          <Sparkles className="h-4 w-4" /> Step 1 of 2
        </div>
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Choose Your Resume</h2>
        <p className="text-gray-500">Upload a PDF or use a resume you've already built here</p>
      </div>

      {/* Tab Switcher */}
      <div className="flex bg-gray-100 rounded-xl p-1 mb-6">
        <button onClick={() => setTab("upload")} className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-all ${tab === "upload" ? "bg-white shadow-sm text-gray-900" : "text-gray-500 hover:text-gray-700"}`}>
          <Upload className="h-4 w-4 inline mr-2" />Upload PDF
        </button>
        <button onClick={() => setTab("saved")} className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-all ${tab === "saved" ? "bg-white shadow-sm text-gray-900" : "text-gray-500 hover:text-gray-700"}`}>
          <FileText className="h-4 w-4 inline mr-2" />My Resumes
        </button>
      </div>

      <AnimatePresence mode="wait">
        {tab === "upload" && (
          <motion.div key="upload" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div
              onClick={() => fileRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
                dragOver ? "border-orange-400 bg-orange-50" :
                selectedFile ? "border-green-400 bg-green-50" :
                "border-gray-200 hover:border-orange-300 hover:bg-orange-50/50"
              }`}
            >
              <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={e => handleFile(e.target.files[0])} />
              {selectedFile ? (
                <>
                  <div className="w-14 h-14 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 className="h-7 w-7 text-green-500" />
                  </div>
                  <p className="font-semibold text-gray-900">{selectedFile.name}</p>
                  <p className="text-sm text-gray-400 mt-1">{(selectedFile.size / 1024).toFixed(0)} KB · Click to change</p>
                </>
              ) : (
                <>
                  <div className="w-14 h-14 bg-orange-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Upload className="h-7 w-7 text-orange-500" />
                  </div>
                  <p className="font-semibold text-gray-700">Drop your PDF here</p>
                  <p className="text-sm text-gray-400 mt-1">or click to browse files</p>
                  <p className="text-xs text-gray-300 mt-3">PDF files only · Max 10MB</p>
                </>
              )}
            </div>
          </motion.div>
        )}

        {tab === "saved" && (
          <motion.div key="saved" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {loadingResumes ? (
              <div className="text-center py-12 text-gray-400">
                <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-3" />
                <p>Loading your resumes...</p>
              </div>
            ) : savedResumes.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-2xl">
                <div className="w-14 h-14 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <FileText className="h-7 w-7 text-gray-400" />
                </div>
                <p className="font-semibold text-gray-700 mb-1">No resumes found</p>
                <p className="text-sm text-gray-400 mb-4">Build your resume first to use it here</p>
                <button onClick={() => navigate("/resume/new")} className="inline-flex items-center gap-2 bg-orange-500 text-white px-5 py-2.5 rounded-xl font-medium hover:bg-orange-600 transition-colors">
                  <Plus className="h-4 w-4" /> Build My Resume
                </button>
              </div>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {savedResumes.map(r => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedSaved(r)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                      selectedSaved?.id === r.id ? "border-orange-400 bg-orange-50" : "border-gray-200 hover:border-orange-200"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        <FileText className="h-5 w-5 text-orange-500" />
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{r.title || "Untitled Resume"}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{r.full_name || ""}{r.role ? ` · ${r.role}` : ""}</p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          Updated {new Date(r.updated_at).toLocaleDateString()}
                        </p>
                      </div>
                      {selectedSaved?.id === r.id && <CheckCircle2 className="h-5 w-5 text-orange-500 ml-auto" />}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        onClick={handleNext}
        disabled={tab === "upload" ? !selectedFile : !selectedSaved}
        className="w-full mt-6 py-3.5 bg-orange-500 hover:bg-orange-600 disabled:bg-gray-200 disabled:text-gray-400 text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2"
      >
        Continue <ChevronRight className="h-5 w-5" />
      </button>
    </motion.div>
  );
}

// ─── Step 2: Job Description ───────────────────────────────────────────────────

function JobDescriptionStep({ onBack, onAnalyze, loading }) {
  const [jd, setJd] = useState("");

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto">
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-2 bg-orange-50 text-orange-600 px-4 py-1.5 rounded-full text-sm font-medium mb-4">
          <Target className="h-4 w-4" /> Step 2 of 2
        </div>
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Paste the Job Description</h2>
        <p className="text-gray-500">We'll extract required skills and compare them with your resume</p>
      </div>

      <div className="relative">
        <textarea
          value={jd}
          onChange={e => setJd(e.target.value)}
          placeholder="Paste the full job description here...&#10;&#10;Include job title, requirements, responsibilities, and any technical skills mentioned."
          className="w-full h-72 p-4 border-2 border-gray-200 focus:border-orange-400 rounded-2xl resize-none text-sm text-gray-700 placeholder-gray-300 outline-none transition-colors"
        />
        <div className="absolute bottom-3 right-4 text-xs text-gray-300">{jd.length} chars</div>
      </div>

      <div className="flex gap-3 mt-4">
        <button onClick={onBack} className="flex items-center gap-2 px-5 py-3 border-2 border-gray-200 rounded-xl text-gray-600 font-medium hover:border-gray-300 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <button
          onClick={() => onAnalyze(jd)}
          disabled={jd.length < 50 || loading}
          className="flex-1 py-3 bg-orange-500 hover:bg-orange-600 disabled:bg-gray-200 disabled:text-gray-400 text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2"
        >
          {loading ? (
            <><RefreshCw className="h-5 w-5 animate-spin" /> Analyzing...</>
          ) : (
            <><Sparkles className="h-5 w-5" /> Analyze Skill Gap</>
          )}
        </button>
      </div>
    </motion.div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function SkillGapAnalyzer() {
  const [step, setStep] = useState(1); // 1=resume, 2=jd, 3=results
  const [resumeSource, setResumeSource] = useState(null);
  const [parsedResume, setParsedResume] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState(null);
  const [saveError, setSaveError] = useState("");

  const handleResumeNext = async (source) => {
    setResumeSource(source);
    setLoading(true);
    setError("");
    try {
      let parsed;
      if (source.type === "pdf") {
        parsed = await parseResumeWithAI(source.file);
      } else {
        // Picker loads lightweight summary items (`view=summary`); fetch complete resume before analysis
        const fullResume = await getResumeById(source.resume.id);
        if (!fullResume) {
          throw new Error("Could not load the selected resume. Please try again.");
        }
        const c = fullResume.content || {};
        parsed = {
          name:             fullResume.full_name || `${c.firstName || ""} ${c.lastName || ""}`.trim(),
          role:             fullResume.role || c.role || "",
          skills:           (c.skills || []).map(s => typeof s === "string" ? s : s.name).filter(Boolean),
          experience_years: (c.experience || []).length,
          experience:       (c.experience || []).map(e => ({ title: e.title, company: e.company, duration: "" })),
          education:        (c.education  || []).map(e => ({ degree: e.degree, institution: e.school })),
          summary:          c.summary ? c.summary.replace(/<[^>]*>/g, "") : "",
        };
      }
      setParsedResume(parsed);
      setStep(2);
    } catch (e) {
      setError(e?.message || "Failed to parse resume. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async (jd) => {
    setLoading(true);
    setError("");
    setSaveError("");
    setSavedId(null);
    try {
      const res = await analyzeSkillGap(parsedResume, jd);
      setResult(res);
      setStep(3);
      // Persist to Supabase after showing results
      try {
        const saved = await saveSkillGapAnalysis({
          resumeData: parsedResume,
          jobDescription: jd,
          result: res,
        });
        setSavedId(saved.id);
      } catch (saveErr) {
        console.error("[SkillGap] Save failed:", saveErr);
        setSaveError("Analysis complete, but couldn't save to history.");
      }
    } catch (e) {
      setError(e.message || "Analysis failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setResumeSource(null);
    setParsedResume(null);
    setResult(null);
    setError("");
    setSavedId(null);
    setSaveError("");
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        subHeader={
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Target className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-heading text-sm font-semibold text-foreground">
                Skill Gap Analyzer
              </span>
            </div>
            {/* Progress Steps */}
            <div className="flex shrink-0 items-center gap-1.5 text-xs" aria-label={`Step ${step} of 3`}>
              {[1, 2, 3].map((s) => (
                <React.Fragment key={s}>
                  <div
                    aria-current={step === s ? "step" : undefined}
                    className={`flex size-6 items-center justify-center rounded-full font-bold transition-colors motion-reduce:transition-none ${
                      step > s
                        ? "bg-success text-success-foreground"
                        : step === s
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {step > s ? "✓" : s}
                  </div>
                  {s < 3 && (
                    <div
                      className={`h-0.5 w-6 sm:w-8 ${
                        step > s ? "bg-success" : "bg-border"
                      }`}
                    />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        }
      />

      <div className="max-w-5xl mx-auto px-4 py-10">
        {error && (
          <div className="max-w-2xl mx-auto mb-6 bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}
        {savedId && (
          <div className="max-w-2xl mx-auto mb-4 bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500 flex-shrink-0" />
            <p className="text-sm text-green-700">Analysis saved to your history (ID: {savedId})</p>
          </div>
        )}
        {saveError && (
          <div className="max-w-2xl mx-auto mb-4 bg-yellow-50 border border-yellow-200 rounded-xl p-3 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-yellow-500 flex-shrink-0" />
            <p className="text-sm text-yellow-700">{saveError}</p>
          </div>
        )}

        <AnimatePresence mode="wait">
          {step === 1 && !loading && <ResumeSourceStep key="step1" onNext={handleResumeNext} />}
          {step === 1 && loading && (
            <motion.div key="loading1" className="text-center py-20">
              <div className="w-16 h-16 bg-orange-100 rounded-2xl flex items-center justify-center mx-auto mb-4 animate-pulse">
                <Sparkles className="h-8 w-8 text-orange-500" />
              </div>
              <p className="font-semibold text-gray-700">Parsing your resume with AI...</p>
              <p className="text-sm text-gray-400 mt-1">Extracting skills, experience & education</p>
            </motion.div>
          )}
          {step === 2 && <JobDescriptionStep key="step2" onBack={() => setStep(1)} onAnalyze={handleAnalyze} loading={loading} />}
          {step === 3 && result && <ResultsView key="step3" result={result} showHeader onReset={handleReset} />}
        </AnimatePresence>
      </div>
    </div>
  );
}
